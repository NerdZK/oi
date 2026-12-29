'use strict';

/**
 * Bot de moderação — ponto de entrada.
 *
 * Carrega configuração, comandos e eventos, conecta no Discord
 * e mantém o automod ativo enquanto o processo estiver rodando.
 *
 *   npm start
 */

const fs = require('node:fs');
const path = require('node:path');
const { Client, GatewayIntentBits, Partials, Collection, Events, ActivityType } = require('discord.js');

const { loadConfig, ROOT } = require('./src/config');
const { GuildStore } = require('./src/store');
const { AutomodEngine } = require('./src/lib/automod');

const COMMANDS_DIR = path.join(__dirname, 'src', 'commands');
const EVENTS_DIR = path.join(__dirname, 'src', 'events');

/** Lê a pasta de comandos e registra cada módulo no client. */
function loadCommands(client) {
  const files = fs.readdirSync(COMMANDS_DIR).filter((file) => file.endsWith('.js'));
  for (const file of files) {
    const filePath = path.join(COMMANDS_DIR, file);
    try {
      const command = require(filePath);
      if (!command?.data?.name || typeof command.execute !== 'function') {
        console.warn(`⚠️  Comando ignorado (formato inválido): ${file}`);
        continue;
      }
      client.commands.set(command.data.name, command);
    } catch (err) {
      console.error(`❌ Falha ao carregar o comando ${file}: ${err.stack || err.message}`);
    }
  }
  console.log(`📦 Comandos carregados: ${client.commands.size}`);
}

/** Lê a pasta de eventos e amarra o contexto do bot em cada handler. */
function loadEvents(context) {
  const files = fs.readdirSync(EVENTS_DIR).filter((file) => file.endsWith('.js'));
  let loaded = 0;
  for (const file of files) {
    const filePath = path.join(EVENTS_DIR, file);
    try {
      const event = require(filePath);
      if (!event?.name || typeof event.execute !== 'function') {
        console.warn(`⚠️  Evento ignorado (formato inválido): ${file}`);
        continue;
      }
      if (event.once) {
        context.client.once(event.name, (...args) => event.execute(context, ...args));
      } else {
        context.client.on(event.name, (...args) => event.execute(context, ...args));
      }
      loaded += 1;
    } catch (err) {
      console.error(`❌ Falha ao carregar o evento ${file}: ${err.stack || err.message}`);
    }
  }
  console.log(`📡 Eventos carregados: ${loaded}`);
}

function buildClient(config) {
  return new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMembers,
      GatewayIntentBits.GuildModeration,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.MessageContent,
    ],
    partials: [Partials.Channel, Partials.Message, Partials.GuildMember],
    presence: {
      status: 'online',
      activities: [{ name: config.presence || 'o servidor', type: ActivityType.Watching }],
    },
    allowedMentions: { parse: ['users'], repliedUser: false },
  });
}

async function main() {
  const config = loadConfig();
  const store = new GuildStore();

  const client = buildClient(config);
  client.commands = new Collection();

  const context = { client, config, store, automod: null, root: ROOT };
  context.automod = new AutomodEngine(context);

  loadCommands(client);
  loadEvents(context);

  client.on(Events.Error, (err) => console.error(`[client] ${err.stack || err.message}`));
  client.on(Events.Warn, (msg) => console.warn(`[client] ${msg}`));
  client.on(Events.GuildCreate, (guild) => {
    store.get(guild.id); // já cria o arquivo de configuração do servidor
    console.log(`➕ Entrei em: ${guild.name} (${guild.id})`);
  });

  let shuttingDown = false;
  const shutdown = (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`\n⏹  ${signal} recebido — salvando dados e desconectando...`);
    try {
      context.automod.stop();
      store.flush();
    } catch (err) {
      console.error(`Falha ao salvar dados: ${err.message}`);
    }
    client.destroy();
    process.exit(0);
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  process.on('unhandledRejection', (err) => {
    console.error('[unhandledRejection]', err?.stack || err);
  });
  process.on('uncaughtException', (err) => {
    console.error('[uncaughtException]', err?.stack || err);
  });

  try {
    await client.login(config.token);
  } catch (err) {
    console.error('\n❌ Não consegui conectar no Discord.');
    if (/invalid token|tokeninvalid|improper token/i.test(err.message || '')) {
      console.error('   O token do config.json parece inválido ou foi resetado.');
      console.error('   Pegue um novo em Discord Developer Portal → Bot → Reset Token.\n');
    } else if (/disallowed intents/i.test(err.message || '')) {
      console.error('   Ative "Message Content Intent" e "Server Members Intent"');
      console.error('   em Developer Portal → Bot → Privileged Gateway Intents.\n');
    } else {
      console.error(`   ${err.message}\n`);
    }
    process.exit(1);
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error('Erro fatal:', err);
    process.exit(1);
  });
}

module.exports = { main, loadCommands, loadEvents, buildClient };
