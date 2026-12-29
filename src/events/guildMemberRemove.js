'use strict';

const { Events } = require('discord.js');
const { resolveLogChannel } = require('../lib/logger');
const { baseEmbed, fullDate } = require('../lib/utils');

module.exports = {
  name: Events.GuildMemberRemove,
  async execute(context, member) {
    const settings = context.store.settings(member.guild.id);
    if (!settings.logs.members) return;

    const channel = resolveLogChannel(member.guild, settings, 'member');
    if (!channel) return;

    const embed = baseEmbed('#ED4245')
      .setTitle('Membro saiu')
      .setDescription(`**${member.user.tag}** (\`${member.id}\`) saiu do servidor.`)
      .addFields(
        { name: 'Entrou em', value: member.joinedTimestamp ? fullDate(member.joinedTimestamp) : 'desconhecido', inline: true },
        { name: 'Membros agora', value: `${member.guild.memberCount}`, inline: true },
      )
      .setThumbnail(member.user.displayAvatarURL({ size: 128 }));

    channel.send({ embeds: [embed] }).catch(() => {});
  },
};
