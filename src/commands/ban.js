'use strict';

const { SlashCommandBuilder } = require('discord.js');
const { applyPunishment } = require('../lib/moderation');
const { errorEmbed } = require('../lib/utils');
const { FLAGS, validateTarget, checkBotPermissions, buildResultEmbed } = require('../lib/target');

module.exports = {
  category: 'moderação',
  data: new SlashCommandBuilder()
    .setName('ban')
    .setDescription('Bane um usuário (funciona mesmo se ele não estiver no servidor).')
    .addUserOption((o) => o.setName('usuario').setDescription('Quem será banido').setRequired(true))
    .addStringOption((o) => o.setName('motivo').setDescription('Motivo do banimento').setRequired(true).setMaxLength(500))
    .addIntegerOption((o) =>
      o.setName('apagar_mensagens')
        .setDescription('Apagar mensagens dos últimos N dias (0-7)')
        .setMinValue(0)
        .setMaxValue(7))
    .setDefaultMemberPermissions(FLAGS.BanMembers)
    .setDMPermission(false),

  async execute(context, interaction) {
    const { config } = context;
    const missing = checkBotPermissions(interaction.guild, [FLAGS.BanMembers], 'Banir Membros');
    if (missing) return interaction.reply({ embeds: [missing], flags: 64 });

    const target = await validateTarget(interaction, { needMember: false });
    if (target.error) return interaction.reply({ embeds: [target.error], flags: 64 });

    const reason = interaction.options.getString('motivo', true);
    const days = interaction.options.getInteger('apagar_mensagens') || 0;
    const deleteMessageSeconds = Math.min(days, 7) * 24 * 60 * 60;

    const result = await applyPunishment(context, {
      guild: interaction.guild,
      userId: target.user.id,
      action: 'ban',
      moderatorId: interaction.user.id,
      reason,
      deleteMessageSeconds,
    });

    if (!result.ok) {
      return interaction.reply({ embeds: [errorEmbed('Não consegui banir', result.error)], flags: 64 });
    }

    return interaction.reply({
      embeds: [
        buildResultEmbed({
          color: config.errorColor,
          title: 'Usuário banido',
          description: `**${target.user.tag}** (\`${target.user.id}\`) foi banido.`,
          fields: [
            { name: 'Caso', value: `#${result.case.id}`, inline: true },
            { name: 'Motivo', value: reason },
            deleteMessageSeconds ? { name: 'Mensagens apagadas', value: `${days} dia(s)` } : null,
          ].filter(Boolean),
        }),
      ],
    });
  },
};
