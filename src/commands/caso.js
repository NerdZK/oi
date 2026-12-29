'use strict';

const { SlashCommandBuilder } = require('discord.js');
const { baseEmbed, errorEmbed, successEmbed, fullDate, truncate, mentionUser, formatDuration } = require('../lib/utils');
const { ACTION_LABEL, actionLabel } = require('../lib/moderation');
const { FLAGS } = require('../lib/target');

const TYPE_CHOICES = Object.keys(ACTION_LABEL).map((type) => ({ name: type, value: type }));

module.exports = {
  category: 'moderação',
  data: new SlashCommandBuilder()
    .setName('caso')
    .setDescription('Consulta e gerencia os casos de moderação.')
    .addSubcommand((sub) =>
      sub.setName('ver').setDescription('Ver detalhes de um caso')
        .addIntegerOption((o) => o.setName('id').setDescription('Número do caso').setRequired(true).setMinValue(1)))
    .addSubcommand((sub) =>
      sub.setName('listar').setDescription('Listar casos recentes')
        .addUserOption((o) => o.setName('usuario').setDescription('Filtrar por usuário'))
        .addStringOption((o) => o.setName('tipo').setDescription('Filtrar por tipo').addChoices(...TYPE_CHOICES))
        .addIntegerOption((o) => o.setName('quantidade').setDescription('Quantos mostrar (padrão 10)').setMinValue(1).setMaxValue(25)))
    .addSubcommand((sub) =>
      sub.setName('remover').setDescription('Apagar um caso do histórico')
        .addIntegerOption((o) => o.setName('id').setDescription('Número do caso').setRequired(true).setMinValue(1))
        .addStringOption((o) => o.setName('motivo').setDescription('Motivo da remoção').setMaxLength(300)))
    .setDefaultMemberPermissions(FLAGS.ModerateMembers)
    .setDMPermission(false),

  async execute(context, interaction) {
    const { color, successColor } = context.config;
    const sub = interaction.options.getSubcommand();
    const guildId = interaction.guild.id;

    if (sub === 'ver') {
      const id = interaction.options.getInteger('id', true);
      const entry = context.store.getCase(guildId, id);
      if (!entry) {
        return interaction.reply({ embeds: [errorEmbed('Caso não encontrado', `Não existe caso #${id}.`)], flags: 64 });
      }
      const embed = baseEmbed(color)
        .setTitle(`Caso #${entry.id} — ${actionLabel(entry.type)}`)
        .addFields(
          { name: 'Usuário', value: entry.userId ? `<@${entry.userId}> (\`${entry.userId}\`)` : '—', inline: true },
          { name: 'Moderador', value: entry.moderatorId ? `<@${entry.moderatorId}>` : 'Sistema', inline: true },
          { name: 'Origem', value: entry.source === 'automod' ? 'automod' : 'manual', inline: true },
          { name: 'Data', value: fullDate(entry.createdAt), inline: true },
          { name: 'Status', value: entry.active ? 'ativo' : 'encerrado', inline: true },
          { name: 'Duração', value: entry.duration ? formatDuration(entry.duration) : '—', inline: true },
          { name: 'Motivo', value: truncate(entry.reason, 1000) || '—' },
        );
      if (entry.expiresAt) embed.addFields({ name: 'Expira', value: fullDate(entry.expiresAt), inline: true });
      if (entry.meta?.content) embed.addFields({ name: 'Mensagem original', value: truncate(entry.meta.content, 900) });
      return interaction.reply({ embeds: [embed], flags: 64 });
    }

    if (sub === 'listar') {
      const user = interaction.options.getUser('usuario');
      const type = interaction.options.getString('tipo');
      const limit = interaction.options.getInteger('quantidade') || 10;

      let cases = context.store.get(guildId).cases;
      if (user) cases = cases.filter((c) => c.userId === user.id);
      if (type) cases = cases.filter((c) => c.type === type);
      const recent = cases.slice(-limit).reverse();

      if (!recent.length) {
        return interaction.reply({ embeds: [errorEmbed('Nenhum caso', 'Não encontrei casos com esses filtros.')], flags: 64 });
      }
      const lines = recent.map((c) => {
        const who = c.userId ? mentionUser(c.userId) : '#canal';
        return `**#${c.id}** · ${actionLabel(c.type)} · ${who} · ${fullDate(c.createdAt)}\n-# ${truncate(c.reason, 100)}`;
      });
      return interaction.reply({
        embeds: [
          baseEmbed(color)
            .setTitle('Casos recentes')
            .setDescription(truncate(lines.join('\n'), 4000))
            .setFooter({ text: `${cases.length} caso(s) no total` }),
        ],
        flags: 64,
      });
    }

    // remover
    const id = interaction.options.getInteger('id', true);
    const reason = interaction.options.getString('motivo') || 'Não informado';
    const removed = context.store.deleteCase(guildId, id);
    if (!removed) {
      return interaction.reply({ embeds: [errorEmbed('Caso não encontrado', `Não existe caso #${id}.`)], flags: 64 });
    }
    const { sendLog } = require('../lib/logger');
    sendLog(interaction.guild, context.store.settings(guildId), {
      type: 'caseDelete',
      caseId: removed.id,
      target: removed.userId,
      moderator: interaction.user.id,
      reason: `Caso #${removed.id} removido. Motivo: ${reason}`,
    });
    return interaction.reply({ embeds: [successEmbed('Caso removido', `O caso #${id} foi apagado do histórico.`, successColor)], flags: 64 });
  },
};
