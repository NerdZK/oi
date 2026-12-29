'use strict';

const { SlashCommandBuilder } = require('discord.js');
const { applyPunishment } = require('../lib/moderation');
const { errorEmbed } = require('../lib/utils');
const { FLAGS, validateTarget, checkBotPermissions, buildResultEmbed } = require('../lib/target');

module.exports = {
  category: 'moderação',
  data: new SlashCommandBuilder()
    .setName('kick')
    .setDescription('Expulsa um membro do servidor.')
    .addUserOption((o) => o.setName('usuario').setDescription('Quem será expulso').setRequired(true))
    .addStringOption((o) => o.setName('motivo').setDescription('Motivo da expulsão').setRequired(true).setMaxLength(500)),
  async execute(context, interaction) {
    const { config } = context;
    const missing = checkBotPermissions(interaction.guild, [FLAGS.KickMembers], 'Expulsar Membros');
    if (missing) return interaction.reply({ embeds: [missing], flags: 64 });

    const target = await validateTarget(interaction);
    if (target.error) return interaction.reply({ embeds: [target.error], flags: 64 });

    const reason = interaction.options.getString('motivo', true);
    const result = await applyPunishment(context, {
      guild: interaction.guild,
      userId: target.user.id,
      action: 'kick',
      moderatorId: interaction.user.id,
      reason,
    });

    if (!result.ok) {
      return interaction.reply({ embeds: [errorEmbed('Não consegui expulsar', result.error)], flags: 64 });
    }

    return interaction.reply({
      embeds: [
        buildResultEmbed({
          color: config.errorColor,
          title: 'Membro expulso',
          description: `**${target.user.tag}** foi expulso do servidor.`,
          fields: [
            { name: 'Caso', value: `#${result.case.id}`, inline: true },
            { name: 'Motivo', value: reason },
          ],
        }),
      ],
    });
  },
};
