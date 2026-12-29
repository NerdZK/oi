'use strict';

const { SlashCommandBuilder, ChannelType } = require('discord.js');
const { errorEmbed, successEmbed, formatDuration } = require('../lib/utils');
const { FLAGS, checkBotPermissions } = require('../lib/target');
const { sendLog } = require('../lib/logger');

module.exports = {
  category: 'moderação',
  data: new SlashCommandBuilder()
    .setName('slowmode')
    .setDescription('Define o modo lento de um canal (0 = desligar).')
    .addIntegerOption((o) =>
      o.setName('segundos').setDescription('Intervalo entre mensagens (0-21600)').setRequired(true).setMinValue(0).setMaxValue(21600))
    .addChannelOption((o) =>
      o.setName('canal').setDescription('Canal alvo (padrão: canal atual)')
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement))
    .setDefaultMemberPermissions(FLAGS.ManageChannels)
    .setDMPermission(false),

  async execute(context, interaction) {
    const missing = checkBotPermissions(interaction.guild, [FLAGS.ManageChannels], 'Gerenciar Canais');
    if (missing) return interaction.reply({ embeds: [missing], flags: 64 });

    const seconds = interaction.options.getInteger('segundos', true);
    const channel = interaction.options.getChannel('canal') || interaction.channel;

    if (!channel?.isTextBased?.() || typeof channel.setRateLimitPerUser !== 'function') {
      return interaction.reply({
        embeds: [errorEmbed('Canal inválido', 'Esse canal não suporta modo lento.')],
        flags: 64,
      });
    }

    try {
      await channel.setRateLimitPerUser(seconds, `Por ${interaction.user.tag}`);
    } catch (err) {
      return interaction.reply({ embeds: [errorEmbed('Não consegui alterar', err.message)], flags: 64 });
    }

    const settings = context.store.settings(interaction.guild.id);
    sendLog(interaction.guild, settings, {
      type: 'slowmode',
      moderator: interaction.user.id,
      reason: `**Canal:** <#${channel.id}>\n**Modo lento:** ${seconds ? formatDuration(seconds * 1000) : 'desligado'}`,
    });

    return interaction.reply({
      embeds: [
        successEmbed(
          seconds ? 'Modo lento ativado' : 'Modo lento desligado',
          seconds
            ? `Agora é ${formatDuration(seconds * 1000)} entre mensagens em <#${channel.id}>.`
            : `O modo lento foi desligado em <#${channel.id}>.`,
          context.config.successColor,
        ),
      ],
    });
  },
};
