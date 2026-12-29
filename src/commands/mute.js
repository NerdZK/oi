'use strict';

const { SlashCommandBuilder } = require('discord.js');
const { applyPunishment } = require('../lib/moderation');
const { parseDuration, formatDuration, errorEmbed, mentionUser } = require('../lib/utils');
const { FLAGS, validateTarget, checkBotPermissions, buildResultEmbed } = require('../lib/target');

module.exports = {
  category: 'moderação',
  data: new SlashCommandBuilder()
    .setName('mute')
    .setDescription('Silencia um membro por um tempo (timeout).')
    .addUserOption((o) => o.setName('usuario').setDescription('Quem será silenciado').setRequired(true))
    .addStringOption((o) => o.setName('duracao').setDescription('Ex: 10m, 2h, 7d (máx. 28d)').setRequired(true))
    .addStringOption((o) => o.setName('motivo').setDescription('Motivo do silenciamento').setMaxLength(500)),
  async execute(context, interaction) {
    const { config } = context;
    const missing = checkBotPermissions(interaction.guild, [FLAGS.ModerateMembers], 'Moderar Membros');
    if (missing) return interaction.reply({ embeds: [missing], flags: 64 });

    const target = await validateTarget(interaction);
    if (target.error) return interaction.reply({ embeds: [target.error], flags: 64 });

    const durationMs = parseDuration(interaction.options.getString('duracao', true));
    if (!durationMs) {
      return interaction.reply({
        embeds: [errorEmbed('Duração inválida', 'Use formatos como `10m`, `2h`, `7d` (máximo 28 dias).')],
        flags: 64,
      });
    }
    if (durationMs > 28 * 24 * 60 * 60 * 1000) {
      return interaction.reply({
        embeds: [errorEmbed('Duração muito longa', 'O Discord limita o timeout a 28 dias.')],
        flags: 64,
      });
    }

    const reason = interaction.options.getString('motivo') || 'Não informado';
    const result = await applyPunishment(context, {
      guild: interaction.guild,
      userId: target.user.id,
      action: 'mute',
      moderatorId: interaction.user.id,
      reason,
      durationMs,
    });

    if (!result.ok) {
      return interaction.reply({ embeds: [errorEmbed('Não consegui silenciar', result.error)], flags: 64 });
    }

    return interaction.reply({
      embeds: [
        buildResultEmbed({
          color: config.warnColor,
          title: 'Membro silenciado',
          description: `${mentionUser(target.user.id)} ficou de castigo por **${formatDuration(result.durationMs)}**.`,
          fields: [
            { name: 'Caso', value: `#${result.case.id}`, inline: true },
            { name: 'Até', value: `<t:${Math.floor(result.case.expiresAt / 1000)}:f>`, inline: true },
            { name: 'Motivo', value: reason },
          ],
        }),
      ],
    });
  },
};
