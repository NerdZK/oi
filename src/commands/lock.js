'use strict';

const { SlashCommandBuilder, ChannelType } = require('discord.js');
const { errorEmbed, successEmbed } = require('../lib/utils');
const { FLAGS, checkBotPermissions } = require('../lib/target');
const { setChannelLock } = require('../lib/channelLock');

module.exports = {
  category: 'moderação',
  data: new SlashCommandBuilder()
    .setName('lock').setDescription('Tranca o canal (ninguém envia mensagens).')
    .addChannelOption((o) =>
      o.setName('canal').setDescription('Canal alvo (padrão: canal atual)')
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildForum))
    .addStringOption((o) => o.setName('motivo').setDescription('Motivo').setMaxLength(300))
    .setDefaultMemberPermissions(FLAGS.ManageChannels)
    .setDMPermission(false),

  async execute(context, interaction) {
    const missing = checkBotPermissions(interaction.guild, [FLAGS.ManageChannels], 'Gerenciar Canais');
    if (missing) return interaction.reply({ embeds: [missing], flags: 64 });

    const channel = interaction.options.getChannel('canal') || interaction.channel;
    if (!channel?.isTextBased?.() || !channel.permissionOverwrites) {
      return interaction.reply({ embeds: [errorEmbed('Canal inválido', 'Esse canal não pode ser trancado.')], flags: 64 });
    }

    const reason = interaction.options.getString('motivo') || 'Não informado';
    try {
      await setChannelLock(context, {
        guild: interaction.guild,
        channel,
        moderatorId: interaction.user.id,
        locked: true,
        reason,
      });
    } catch (err) {
      return interaction.reply({ embeds: [errorEmbed('Não consegui trancar', err.message)], flags: 64 });
    }

    return interaction.reply({
      embeds: [successEmbed('Canal trancado', `🔒 <#${channel.id}> foi trancado.\n**Motivo:** ${reason}`, context.config.warnColor)],
    });
  },
};
