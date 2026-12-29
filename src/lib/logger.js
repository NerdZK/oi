'use strict';

/** Registro de ações no canal de logs configurado no servidor. */

const { baseEmbed, formatDuration, truncate, fullDate } = require('./utils');

const LABELS = {
  ban: { label: 'Banimento', color: '#ED4245' },
  unban: { label: 'Banimento removido', color: '#57F287' },
  kick: { label: 'Expulsão', color: '#EB459E' },
  mute: { label: 'Silenciamento (timeout)', color: '#FEE75C' },
  unmute: { label: 'Silenciamento removido', color: '#57F287' },
  warn: { label: 'Advertência', color: '#FEE75C' },
  automod: { label: 'Automod', color: '#9B59B6' },
  purge: { label: 'Mensagens apagadas', color: '#7289DA' },
  lock: { label: 'Canal trancado', color: '#ED4245' },
  unlock: { label: 'Canal destrancado', color: '#57F287' },
  slowmode: { label: 'Modo lento', color: '#7289DA' },
  caseDelete: { label: 'Caso removido', color: '#99AAB5' },
  memberAdd: { label: 'Membro entrou', color: '#57F287' },
  memberRemove: { label: 'Membro saiu', color: '#ED4245' },
  config: { label: 'Configuração alterada', color: '#7289DA' },
};

/** Busca o canal de logs do servidor (ou do tipo membros). */
function resolveLogChannel(guild, settings, kind = 'mod') {
  const logs = settings.logs || {};
  if (kind === 'member' && logs.memberChannelId) {
    const memberChannel = guild.channels.cache.get(logs.memberChannelId);
    if (memberChannel) return memberChannel;
  }
  if (!logs.channelId) return null;
  return guild.channels.cache.get(logs.channelId) || null;
}

/**
 * Envia um embed de log. Nunca lança: log é acessório.
 * @param {import('discord.js').Guild} guild
 * @param {object} settings configurações do servidor
 * @param {object} entry { type, caseId, target, moderator, reason, duration, extra, kind }
 */
async function sendLog(guild, settings, entry) {
  try {
    const channel = resolveLogChannel(guild, settings, entry.kind || 'mod');
    if (!channel) return null;

    const meta = LABELS[entry.type] || { label: entry.type, color: '#99AAB5' };
    const embed = baseEmbed(entry.color || meta.color).setTitle(meta.label);

    const lines = [];
    if (entry.caseId) lines.push(`**Caso:** #${entry.caseId}`);
    if (entry.target) lines.push(`**Usuário:** <@${entry.target}> (\`${entry.target}\`)`);
    if (entry.moderator) lines.push(`**Moderador:** <@${entry.moderator}> (\`${entry.moderator}\`)`);
    if (entry.duration !== undefined && entry.duration !== null) {
      lines.push(`**Duração:** ${formatDuration(entry.duration)}`);
    }
    if (entry.reason) lines.push(`**Motivo:** ${truncate(entry.reason, 900)}`);
    if (entry.extra) lines.push(entry.extra);
    if (entry.source === 'automod') lines.push('**Origem:** automod');

    embed.setDescription(lines.join('\n') || '—');
    embed.setFooter({ text: `Servidor: ${guild.name}` });
    if (entry.createdAt) embed.addFields({ name: 'Quando', value: fullDate(entry.createdAt), inline: true });

    return await channel.send({ embeds: [embed] });
  } catch (err) {
    console.warn(`[log] falha ao enviar log (${entry.type}): ${err.message}`);
    return null;
  }
}

module.exports = { sendLog, resolveLogChannel, LABELS };
