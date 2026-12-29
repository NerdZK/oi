'use strict';

/** Tranca/destranca um canal negando SendMessages para @everyone. */

const { sendLog } = require('./logger');

async function setChannelLock(context, { guild, channel, moderatorId, locked, reason }) {
  const everyone = guild.roles.everyone;
  await channel.permissionOverwrites.edit(
    everyone,
    { SendMessages: locked ? false : null },
    { reason: `${locked ? 'Trancado' : 'Destrancado'} por ${reason}` },
  );

  const settings = context.store.settings(guild.id);
  context.store.createCase(guild.id, {
    type: locked ? 'lock' : 'unlock',
    userId: null,
    moderatorId,
    reason: `#${channel.name} — ${reason}`,
    source: 'manual',
  });

  sendLog(guild, settings, {
    type: locked ? 'lock' : 'unlock',
    moderator: moderatorId,
    reason: `**Canal:** <#${channel.id}>\n**Motivo:** ${reason}`,
  });

  return true;
}

module.exports = { setChannelLock };
