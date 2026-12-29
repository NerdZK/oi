'use strict';

const { SlashCommandBuilder, ChannelType } = require('discord.js');
const { errorEmbed, successEmbed, truncate } = require('../lib/utils');
const { FLAGS, checkBotPermissions } = require('../lib/target');
const { sendLog } = require('../lib/logger');

module.exports = {
  category: 'moderação',
  data: new SlashCommandBuilder()
    .setName('purge')
    .setDescription('Apaga mensagens de um canal.')
    .addIntegerOption((o) =>
      o.setName('quantidade').setDescription('Quantas mensagens apagar (1-100)').setRequired(true).setMinValue(1).setMaxValue(100))
    .addUserOption((o) => o.setName('usuario').setDescription('Apagar só as mensagens deste usuário'))
    .addStringOption((o) => o.setName('contem').setDescription('Apagar só mensagens que contenham este texto').setMaxLength(100))
    .addChannelOption((o) =>
      o.setName('canal').setDescription('Canal alvo (padrão: canal atual)')
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement))
    .setDefaultMemberPermissions(FLAGS.ManageMessages)
    .setDMPermission(false),

  async execute(context, interaction) {
    const missing = checkBotPermissions(interaction.guild, [FLAGS.ManageMessages], 'Gerenciar Mensagens');
    if (missing) return interaction.reply({ embeds: [missing], flags: 64 });

    const quantity = interaction.options.getInteger('quantidade', true);
    const user = interaction.options.getUser('usuario');
    const filterText = interaction.options.getString('contem');
    const channel = interaction.options.getChannel('canal') || interaction.channel;

    if (!channel?.isTextBased?.()) {
      return interaction.reply({ embeds: [errorEmbed('Canal inválido', 'Só posso apagar mensagens em canais de texto.')], flags: 64 });
    }

    await interaction.deferReply({ flags: 64 });

    let messages;
    try {
      messages = await channel.messages.fetch({ limit: Math.min(quantity + (user || filterText ? 50 : 0), 100) });
    } catch (err) {
      return interaction.editReply({ embeds: [errorEmbed('Falha ao buscar mensagens', err.message)] });
    }

    let targets = [...messages.values()];
    if (user) targets = targets.filter((m) => m.author.id === user.id);
    if (filterText) {
      const needle = filterText.toLowerCase();
      targets = targets.filter((m) => m.content.toLowerCase().includes(needle));
    }
    targets = targets.slice(0, quantity);

    if (!targets.length) {
      return interaction.editReply({ embeds: [errorEmbed('Nada para apagar', 'Nenhuma mensagem corresponde ao filtro.')] });
    }

    let deleted = 0;
    if (!user && !filterText) {
      try {
        const bulk = await channel.bulkDelete(targets, true);
        deleted = bulk.size;
      } catch {
        deleted = 0;
      }
    }
    if (!deleted) {
      for (const message of targets) {
        const ok = await message.delete().then(() => true).catch(() => false);
        if (ok) deleted += 1;
      }
    }

    const remaining = targets.length - deleted;
    const settings = context.store.settings(interaction.guild.id);
    context.store.createCase(interaction.guild.id, {
      type: 'purge',
      userId: interaction.user.id,
      moderatorId: interaction.user.id,
      reason: `Limpou ${deleted} mensagem(ns) em #${channel.name}${user ? ` (autor ${user.tag})` : ''}${filterText ? ` (contém "${truncate(filterText, 50)}")` : ''}`,
      source: 'manual',
    });
    sendLog(interaction.guild, settings, {
      type: 'purge',
      moderator: interaction.user.id,
      target: user?.id,
      reason: `**Canal:** <#${channel.id}>\n**Apagadas:** ${deleted}${remaining ? `\n**Não apagadas (muito antigas):** ${remaining}` : ''}`,
    });

    return interaction.editReply({
      embeds: [
        successEmbed(
          'Mensagens apagadas',
          `${deleted} mensagem(ns) removida(s) em <#${channel.id}>.${remaining ? `\n${remaining} não puderam ser apagadas (mais de 14 dias).` : ''}`,
          context.config.successColor,
        ),
      ],
    });
  },
};
