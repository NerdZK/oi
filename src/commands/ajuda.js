'use strict';

const { SlashCommandBuilder } = require('discord.js');
const { baseEmbed } = require('../lib/utils');

const GROUPS = [
  {
    name: 'Punições',
    value: [
      '`/warn` — adverte e conta strike',
      '`/mute` `/unmute` — timeout de 1s a 28d',
      '`/kick` — expulsa',
      '`/ban` `/unban` — bane pelo ID ou membro',
    ].join('\n'),
  },
  {
    name: 'Histórico e casos',
    value: [
      '`/historico` — strikes e casos de um usuário',
      '`/strikes ver|adicionar|remover|resetar`',
      '`/caso ver|listar|remover`',
    ].join('\n'),
  },
  {
    name: 'Canal',
    value: [
      '`/purge` — apaga mensagens (com filtros)',
      '`/slowmode` — modo lento',
      '`/lock` `/unlock` — tranca/destranca o canal',
    ].join('\n'),
  },
  {
    name: 'Configuração',
    value: [
      '`/automod status|ativar|desativar`',
      '`/automod palavras|links|flood|mencoes|caps|duplicadas`',
      '`/config ver|logs|castigos|ignorar|resetar`',
    ].join('\n'),
  },
];

module.exports = {
  category: 'geral',
  data: new SlashCommandBuilder()
    .setName('ajuda')
    .setDescription('Lista os comandos de moderação disponíveis.')
    .setDMPermission(false),

  async execute(context, interaction) {
    const { client, config, store } = context;
    const settings = store.settings(interaction.guild.id);
    const enabled = settings.automod.enabled ? '🟢 ativo' : '🔴 desativado';

    const embed = baseEmbed(config.color)
      .setTitle('Comandos de moderação')
      .setDescription(`Automod neste servidor: **${enabled}**`)
      .addFields(GROUPS)
      .setFooter({ text: `${client.user.username} · use /config para ajustar` });

    return interaction.reply({ embeds: [embed], flags: 64 });
  },
};
