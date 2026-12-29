'use strict';

const { SlashCommandBuilder } = require('discord.js');
const { registerStrike, describeTier } = require('../lib/moderation');
const { baseEmbed, successEmbed, mentionUser, relative } = require('../lib/utils');
const { FLAGS } = require('../lib/target');

module.exports = {
  category: 'moderação',
  data: new SlashCommandBuilder()
    .setName('strikes')
    .setDescription('Gerencia os strikes (pontos de advertência) de um usuário.')
    .addSubcommand((sub) =>
      sub.setName('ver').setDescription('Ver strikes ativos de um usuário')
        .addUserOption((o) => o.setName('usuario').setDescription('Usuário').setRequired(true)))
    .addSubcommand((sub) =>
      sub.setName('adicionar').setDescription('Adicionar um strike manualmente')
        .addUserOption((o) => o.setName('usuario').setDescription('Usuário').setRequired(true))
        .addStringOption((o) => o.setName('motivo').setDescription('Motivo').setRequired(true).setMaxLength(300)))
    .addSubcommand((sub) =>
      sub.setName('remover').setDescription('Remover os strike(s) mais recentes')
        .addUserOption((o) => o.setName('usuario').setDescription('Usuário').setRequired(true))
        .addIntegerOption((o) => o.setName('quantidade').setDescription('Quantos remover (padrão: 1)').setMinValue(1).setMaxValue(20)))
    .addSubcommand((sub) =>
      sub.setName('resetar').setDescription('Zerar todos os strikes de um usuário')
        .addUserOption((o) => o.setName('usuario').setDescription('Usuário').setRequired(true)))
    .setDefaultMemberPermissions(FLAGS.ModerateMembers)
    .setDMPermission(false),

  async execute(context, interaction) {
    const { color, successColor, warnColor } = context.config;
    const sub = interaction.options.getSubcommand();
    const user = interaction.options.getUser('usuario', true);
    const guild = interaction.guild;
    const settings = context.store.settings(guild.id);

    if (sub === 'ver') {
      const strikes = context.store.strikes(guild.id, user.id);
      const lines = strikes.length
        ? strikes.map((s, i) => `**${i + 1}.** ${s.reason || 'sem motivo'} — ${relative(s.at)}`).join('\n')
        : 'Nenhum strike ativo.';
      const nextTier = (settings.moderation.tiers || [])
        .map((t) => ({ ...t, strikes: Number(t.strikes) }))
        .filter((t) => t.strikes > strikes.length)
        .sort((a, b) => a.strikes - b.strikes)[0];

      const embed = baseEmbed(color)
        .setTitle(`Strikes de ${user.tag}`)
        .setDescription(lines)
        .addFields({ name: 'Total', value: `${strikes.length}`, inline: true });
      if (nextTier) {
        embed.addFields({ name: 'Próximo castigo', value: `${nextTier.strikes} strikes → ${nextTier.action}${nextTier.duration ? ` por ${nextTier.duration}` : ''}`, inline: true });
      }
      return interaction.reply({ embeds: [embed], flags: 64 });
    }

    if (sub === 'adicionar') {
      const reason = interaction.options.getString('motivo', true);
      const result = await registerStrike(context, {
        guild,
        userId: user.id,
        reason,
        moderatorId: interaction.user.id,
        source: 'manual',
      });
      const tierText = describeTier(result.tier, result.total);
      return interaction.reply({
        embeds: [
          successEmbed(
            'Strike adicionado',
            `${mentionUser(user.id)} agora tem **${result.total}** strike(s).${tierText ? `\n${tierText}` : ''}`,
            tierText ? warnColor : successColor,
          ),
        ],
      });
    }

    if (sub === 'remover') {
      const quantity = interaction.options.getInteger('quantidade') || 1;
      const userData = context.store.user(guild.id, user.id);
      const before = context.store.strikes(guild.id, user.id).length;
      userData.strikes = userData.strikes.slice(0, Math.max(0, userData.strikes.length - quantity));
      userData.appliedTiers = (userData.appliedTiers || []).filter((t) => t <= userData.strikes.length);
      context.store.save(guild.id);
      return interaction.reply({
        embeds: [
          successEmbed('Strikes removidos', `${quantity} strike(s) removido(s). Antes: ${before} · Agora: ${userData.strikes.length}`),
        ],
        flags: 64,
      });
    }

    // resetar
    context.store.clearStrikes(guild.id, user.id);
    return interaction.reply({
      embeds: [successEmbed('Strikes zerados', `Todos os strikes de ${mentionUser(user.id)} foram removidos.`)],
      flags: 64,
    });
  },
};
