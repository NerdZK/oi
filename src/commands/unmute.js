'use strict';

const { SlashCommandBuilder } = require('discord.js');
const { applyPunishment } = require('../lib/moderation');
const { errorEmbed, mentionUser } = require('../lib/utils');
const { FLAGS, validateTarget, checkBotPermissions, buildResultEmbed } = require('../lib/target');

module.exports = {
  category: 'moderação',
  data: new SlashCommandBuilder()
    .setName('unmute')
    .setDescription('Remove o silenciamento (timeout) de um membro.')
    .addUserOption((o) => o.setName('usuario').setDescription('Quem será liberado').setRequired(true))
    .addStringOption((o) => o.setName('motivo').setDescription('Motivo').setMaxLength(500)),
  async execute(context, interaction) {
    const { config } = context;
    const missing = checkBotPermissions(interaction.guild, [FLAGS.ModerateMembers], 'Moderar Membros');
    if (missing) return interaction.reply({ embeds: [missing], flags: 64 });

    const target = await validateTarget(interaction);
    if (target.error) return interaction.reply({ embeds: [target.error], flags: 64 });

    if (!target.member.isCommunicationDisabled?.()) {
      return interaction.reply({
        embeds: [errorEmbed('Nada a fazer', 'Esse membro não está silenciado.')],
        flags: 64,
      });
    }

    const reason = interaction.options.getString('motivo') || 'Não informado';
    const result = await applyPunishment(context, {
      guild: interaction.guild,
      userId: target.user.id,
      action: 'unmute',
      moderatorId: interaction.user.id,
      reason,
    });

    if (!result.ok) {
      return interaction.reply({ embeds: [errorEmbed('Não consegui remover o castigo', result.error)], flags: 64 });
    }

    return interaction.reply({
      embeds: [
        buildResultEmbed({
          color: config.successColor,
          title: 'Silenciamento removido',
          description: `${mentionUser(target.user.id)} pode falar novamente.`,
          fields: [
            { name: 'Caso', value: `#${result.case.id}`, inline: true },
            { name: 'Motivo', value: reason },
          ],
        }),
      ],
    });
  },
};
