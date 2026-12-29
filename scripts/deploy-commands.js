'use strict';

/**
 * Registra os comandos de barra manualmente (opcional).
 * O bot já faz isso sozinho na inicialização quando autoDeploy = true.
 *
 *   npm run deploy           # normal
 *   npm run deploy -- --force  # força o reenvio de todos
 */

const path = require('node:path');
const { Client, GatewayIntentBits, Collection } = require('discord.js');
const fs = require('node:fs');

const { loadConfig } = require('../src/config');
const { deployCommands } = require('../src/lib/deploy');

async function main() {
  const config = loadConfig();
  const client = new Client({ intents: [GatewayIntentBits.Guilds] });
  client.commands = new Collection();

  const dir = path.join(__dirname, '..', 'src', 'commands');
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.js'))) {
    const command = require(path.join(dir, file));
    client.commands.set(command.data.name, command);
  }

  await client.login(config.token);
  const force = process.argv.includes('--force');

  try {
    const result = await deployCommands(client, config, client.commands, { force });
    console.log(
      result.deployed
        ? `✅ ${result.count} comando(s) registrados ${config.guildId ? `no servidor ${config.guildId}` : 'globalmente'}.`
        : `ℹ️  Nada mudou desde o último registro (${result.count} comandos). Use --force para reenviar.`,
    );
  } finally {
    client.destroy();
  }
}

main().catch((err) => {
  console.error('❌ Falha ao registrar comandos:', err.message);
  process.exit(1);
});
