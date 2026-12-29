'use strict';

const { Events, MessageFlags } = require('discord.js');
const { errorEmbed } = require('../lib/utils');

module.exports = {
  name: Events.InteractionCreate,
  async execute(context, interaction) {
    try {
      if (interaction.isAutocomplete()) {
        const command = context.client.commands.get(interaction.commandName);
        if (command?.autocomplete) {
          await command.autocomplete(context, interaction);
        } else {
          await interaction.respond([]).catch(() => {});
        }
        return;
      }

      if (!interaction.isChatInputCommand()) return;

      const command = context.client.commands.get(interaction.commandName);
      if (!command) {
        console.warn(`[comando] desconhecido: ${interaction.commandName}`);
        return interaction.reply({
          embeds: [errorEmbed('Comando indisponível', 'Esse comando não está carregado. Avise um administrador.')],
          flags: MessageFlags.Ephemeral,
        }).catch(() => {});
      }

      if (!interaction.guild) {
        return interaction.reply({
          embeds: [errorEmbed('Só em servidores', 'Os comandos de moderação funcionam apenas dentro de servidores.')],
          flags: MessageFlags.Ephemeral,
        }).catch(() => {});
      }

      await command.execute(context, interaction);
    } catch (err) {
      console.error(`[interação] ${err.stack || err.message}`);
      try {
        const payload = {
          embeds: [errorEmbed('Erro interno', 'Algo deu errado ao executar o comando. Tente novamente.')],
          flags: MessageFlags.Ephemeral,
        };
        if (interaction.deferred || interaction.replied) {
          await interaction.followUp(payload);
        } else if (interaction.isRepliable()) {
          await interaction.reply(payload);
        }
      } catch {
        // Interação expirada — nada a fazer.
      }
    }
  },
};
