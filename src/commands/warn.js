'use strict';

const { SlashCommandBuilder } = require('discord.js');
const { applyPunishment, registerStrike, describeTier } = require('../lib/moderation');
const { errorEmbed, mentionUser } = require('../lib/utils');
const { FLAGS, validateTarget, buildResultEmbed } = require('../lib/target');

module.exports = {
  category: 'moderação',
  data: new SlashCommandBuilder()
    .setName('warn')
    .setDescription('Adverte um membro, registra um caso e conta um strike.')
    .addUserOption((o) => o.setName('usuario').setDescription('Quem será advertido').setRequired(true))
    .addStringOption((o) => o.setName('motivo').setDescription('Motivo da advertência').setRequired(true).setMaxLength(500))
    .addBooleanOption((o) => o.setName('avisar_por_dm').setDescription('Enviar DM para o membro? (padrão: sim)'))
    .setDefaultMemberPermissions(FLAGS.ModerateMembers)
    .setDMPermission(false),

  async execute(context, interaction) {
    const { config } = context;
    const target = await validateTarget(interaction);
    if (target.error) return interaction.reply({ embeds: [target.error], flags: 64 });

    const { user, member } = target;
    const reason = interaction.options.getString('motivo', true);
    const dm = interaction.options.getBoolean('avisar_por_dm') ?? true;

    const result = await applyPunishment(context, {
      guild: interaction.guild,
      userId: user.id,
      action: 'warn',
      moderatorId: interaction.user.id,
      reason,
      source: 'manual',
      silent: !dm,
    });

    if (!result.ok) {
      return interaction.reply({ embeds: [errorEmbed('Não consegui advertir', result.error)], flags: 64 });
    }

    const strike = await registerStrike(context, {
      guild: interaction.guild,
      userId: user.id,
      reason,
      moderatorId: interaction.user.id,
      source: 'manual',
      caseId: result.case.id,
    });

    const tierText = describeTier(strike.tier, strike.total);
    const embed = buildResultEmbed({
      color: config.warnColor,
      title: 'Advertência registrada',
      description: `${mentionUser(user.id)} foi advertido.${member ? '' : ' (usuário fora do servidor)'}`,
      fields: [
        { name: 'Caso', value: `#${result.case.id}`, inline: true },
        { name: 'Strikes', value: `${strike.total}`, inline: true },
        { name: 'Motivo', value: reason },
        tierText ? { name: 'Castigo automático', value: tierText } : null,
      ].filter(Boolean),
    });

    return interaction.reply({ embeds: [embed] });
  },
};
