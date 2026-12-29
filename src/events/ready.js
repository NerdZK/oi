'use strict';

const { Events } = require('discord.js');
const { deployCommands } = require('../lib/deploy');

module.exports = {
  name: Events.ClientReady,
  once: true,
  async execute(context, client) {
    console.log(`\n✅ Conectado como ${client.user.tag}`);
    console.log(`   Servidores: ${client.guilds.cache.size}`);
    console.log(`   Comandos carregados: ${context.client.commands.size}`);

    if (context.config.autoDeploy !== false) {
      try {
        const result = await deployCommands(client, context.config, client.commands);
        if (result.deployed) {
          console.log(`   Comandos registrados: ${result.count} (${context.config.guildId ? `servidor ${context.config.guildId}` : 'global'})`);
        } else {
          console.log('   Comandos já estavam atualizados.');
        }
      } catch (err) {
        console.error(`   ⚠️  Falha ao registrar comandos: ${err.message}`);
        console.error('   Verifique se o bot foi convidado com o escopo applications.commands.');
      }
    }

    for (const guild of client.guilds.cache.values()) {
      context.store.expireCases(guild.id);
    }
    console.log('   Pronto para moderar.\n');
  },
};
