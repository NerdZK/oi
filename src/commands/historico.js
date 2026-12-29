'use strict';

const { SlashCommandBuilder } = require('discord.js');
const { buildUserSummary } = require('../lib/moderation');
const { baseEmbed } = require('../lib/utils');
const { FLAGS } = require('../lib/target');

module.exports = {
  category: 'moderação',
  data: new SlashCommandBuilder()
    .setName('historico')
    .setDescription('Mostra strikes e casos de um usuário.')
    .addUserOption((o) => o.setName('usuario').setDescription('Usuário consultado').setRequired(true))
    .setDefaultMemberPermissions(FLAGS.ModerateMembers)
    .setDMPermission(false),

  async execute(context, interaction) {
    const user = interaction.options.getUser('usuario', true);
    const guildId = interaction.guild.id;

    const embed = baseEmbed(context.config.color)
      .setTitle(`Histórico de ${user.tag}`)
      .setThumbnail(user.displayAvatarURL({ size: 128 }))
      .setDescription(buildUserSummary(context.store, guildId, user.id));

    const ban = await interaction.guild.bans.fetch(user.id).catch(() => null);
    if (ban) embed.addFields({ name: 'Banimento', value: `Ativo — ${ban.reason || 'sem motivo'}`, inline: true });

    return interaction.reply({ embeds: [embed], flags: 64 });
  },
};
