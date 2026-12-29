'use strict';

const { SlashCommandBuilder } = require('discord.js');
const { applyPunishment } = require('../lib/moderation');
const { errorEmbed, mentionUser } = require('../lib/utils');
const { FLAGS, checkBotPermissions, buildResultEmbed } = require('../lib/target');

module.exports = {
  category: 'moderação',
  data: new SlashCommandBuilder()
    .setName('unban')
    .setDescription('Remove o banimento de um usuário pelo ID.')
    .addStringOption((o) => o.setName('id').setDescription('ID do usuário banido').setRequired(true))
    .addStringOption((o) => o.setName('motivo').setDescription('Motivo').setMaxLength(500))
    .setDefaultMemberPermissions(FLAGS.BanMembers)
    .setDMPermission(false),

  async execute(context, interaction) {
    const { config } = context;
    const missing = checkBotPermissions(interaction.guild, [FLAGS.BanMembers], 'Banir Membros');
    if (missing) return interaction.reply({ embeds: [missing], flags: 64 });

    const userId = interaction.options.getString('id', true).trim();
    if (!/^\d{17,20}$/.test(userId)) {
      return interaction.reply({
        embeds: [errorEmbed('ID inválido', 'Informe o ID numérico do usuário (17 a 20 dígitos).')],
        flags: 64,
      });
    }

    const ban = await interaction.guild.bans.fetch(userId).catch(() => null);
    if (!ban) {
      return interaction.reply({
        embeds: [errorEmbed('Não está banido', 'Esse usuário não possui banimento ativo neste servidor.')],
        flags: 64,
      });
    }

    const reason = interaction.options.getString('motivo') || 'Não informado';
    const result = await applyPunishment(context, {
      guild: interaction.guild,
      userId,
      action: 'unban',
      moderatorId: interaction.user.id,
      reason,
    });

    if (!result.ok) {
      return interaction.reply({ embeds: [errorEmbed('Não consegui remover o ban', result.error)], flags: 64 });
    }

    return interaction.reply({
      embeds: [
        buildResultEmbed({
          color: config.successColor,
          title: 'Banimento removido',
          description: `${mentionUser(userId)} pode voltar ao servidor.`,
          fields: [
            { name: 'Caso', value: `#${result.case.id}`, inline: true },
            { name: 'Motivo', value: reason },
          ],
        }),
      ],
    });
  },
};
