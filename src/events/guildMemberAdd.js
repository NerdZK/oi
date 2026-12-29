'use strict';

const { Events } = require('discord.js');
const { resolveLogChannel } = require('../lib/logger');
const { baseEmbed, fullDate } = require('../lib/utils');

module.exports = {
  name: Events.GuildMemberAdd,
  async execute(context, member) {
    const settings = context.store.settings(member.guild.id);
    if (!settings.logs.members) return;

    const channel = resolveLogChannel(member.guild, settings, 'member');
    if (!channel) return;

    const ageDays = Math.floor((Date.now() - member.user.createdTimestamp) / 86_400_000);
    const embed = baseEmbed(ageDays < 7 ? '#FEE75C' : '#57F287')
      .setTitle('Membro entrou')
      .setDescription(`<@${member.id}> entrou no servidor.`)
      .addFields(
        { name: 'Conta criada', value: fullDate(member.user.createdTimestamp), inline: true },
        { name: 'Idade da conta', value: `${ageDays} dia(s)`, inline: true },
        { name: 'Membros agora', value: `${member.guild.memberCount}`, inline: true },
      )
      .setThumbnail(member.user.displayAvatarURL({ size: 128 }));

    channel.send({ embeds: [embed] }).catch(() => {});
  },
};
