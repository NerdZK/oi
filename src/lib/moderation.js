'use strict';

/**
 * Núcleo de moderação: executa a punição no Discord, cria o caso,
 * registra no canal de logs, avisa o usuário por DM e aplica os
 * castigos progressivos (strikes).
 */

const { parseDuration, timeoutMs, formatDuration, truncate, fullDate, mentionUser } = require('./utils');
const { sendLog } = require('./logger');

const ACTION_LABEL = {
  warn: 'advertência',
  mute: 'silenciamento',
  kick: 'expulsão',
  ban: 'banimento',
  unban: 'remoção de banimento',
  unmute: 'remoção de silenciamento',
  automod: 'automod',
  purge: 'limpeza',
  lock: 'canal trancado',
  unlock: 'canal destrancado',
};

function actionLabel(action) {
  return ACTION_LABEL[action] || action;
}

/** Busca o membro (do cache ou da API) sem estourar erro. */
async function fetchMember(guild, userId) {
  if (!guild) return null;
  return guild.members.cache.get(userId) || guild.members.fetch(userId).catch(() => null);
}

/** Executa a punição no Discord. Lança erro em caso de falha. */
async function performAction(guild, userId, action, durationMs, reason, options = {}) {
  switch (action) {
    case 'ban': {
      await guild.bans.create(userId, {
        reason,
        deleteMessageSeconds: Math.max(0, Math.min(Number(options.deleteMessageSeconds) || 0, 7 * 24 * 60 * 60)),
      });
      return { duration: null };
    }
    case 'unban': {
      await guild.bans.remove(userId, reason);
      return { duration: null };
    }
    case 'kick': {
      const member = await fetchMember(guild, userId);
      if (!member) throw new Error('Membro não está no servidor.');
      await member.kick(reason);
      return { duration: null };
    }
    case 'mute': {
      const member = await fetchMember(guild, userId);
      if (!member) throw new Error('Membro não está no servidor.');
      const ms = timeoutMs(durationMs);
      await member.timeout(ms, reason);
      return { duration: ms };
    }
    case 'unmute': {
      const member = await fetchMember(guild, userId);
      if (!member) throw new Error('Membro não está no servidor.');
      await member.timeout(null, reason);
      return { duration: null };
    }
    case 'warn':
    case 'note':
      return { duration: null };
    default:
      throw new Error(`Ação desconhecida: ${action}`);
  }
}

/** Envia uma DM explicando a punição. */
async function notifyUser(client, guild, userId, { action, reason, durationMs, caseId }) {
  try {
    const user = await client.users.fetch(userId).catch(() => null);
    if (!user) return;
    const lines = [
      `Você recebeu uma **${actionLabel(action)}** em **${guild.name}**.`,
      '',
      `**Motivo:** ${truncate(reason, 900)}`,
    ];
    if (durationMs) lines.push(`**Duração:** ${formatDuration(durationMs)}`);
    if (caseId) lines.push(`**Caso:** #${caseId}`);
    await user.send({ content: lines.join('\n') });
  } catch {
    // DM fechada — ignorar.
  }
}

/**
 * Aplica uma punição completa: Discord + caso + log + DM.
 * @returns {Promise<{ok: boolean, error?: string, case?: object, durationMs?: number}>}
 */
async function applyPunishment(context, options) {
  const {
    guild,
    userId,
    action,
    moderatorId = null,
    reason = 'Não informado',
    durationMs = null,
    source = 'manual',
    silent = false,
    deleteMessageSeconds = 0,
  } = options;

  const settings = context.store.settings(guild.id);
  const cleanReason = truncate(reason || settings.moderation.defaultReason, 900);

  let performed;
  try {
    performed = await performAction(guild, userId, action, durationMs, cleanReason, { deleteMessageSeconds });
  } catch (err) {
    return { ok: false, error: err.message };
  }

  const effectiveDuration = performed.duration ?? null;
  const expiresAt = effectiveDuration ? Date.now() + effectiveDuration : null;

  const entry = context.store.createCase(guild.id, {
    type: action,
    userId,
    moderatorId,
    reason: cleanReason,
    duration: effectiveDuration,
    expiresAt,
    source,
  });

  sendLog(guild, settings, {
    type: action,
    caseId: entry.id,
    target: userId,
    moderator: moderatorId,
    reason: cleanReason,
    duration: effectiveDuration,
    source,
    createdAt: entry.createdAt,
  });

  if (settings.moderation.dmOnPunish && !silent && ['ban', 'kick', 'mute', 'warn'].includes(action)) {
    notifyUser(context.client, guild, userId, {
      action,
      reason: cleanReason,
      durationMs: effectiveDuration,
      caseId: entry.id,
    });
  }

  return { ok: true, case: entry, durationMs: effectiveDuration };
}

/** Escolhe o próximo castigo que ainda não foi aplicado. */
function nextTier(settings, strikeCount, appliedTiers = []) {
  const tiers = [...(settings.moderation.tiers || [])]
    .map((tier) => ({ ...tier, strikes: Number(tier.strikes) || 0 }))
    .filter((tier) => tier.strikes > 0)
    .sort((a, b) => a.strikes - b.strikes);
  const applied = new Set(appliedTiers.map(Number));
  return tiers.find((tier) => tier.strikes <= strikeCount && !applied.has(tier.strikes)) || null;
}

/**
 * Registra um strike e, se atingir um limite, aplica o castigo progressivo.
 * @returns {Promise<{total: number, tier: object|null, result: object|null}>}
 */
async function registerStrike(context, options) {
  const { guild, userId, reason, moderatorId = null, source = 'manual', caseId = null } = options;
  const settings = context.store.settings(guild.id);

  const total = context.store.addStrike(guild.id, userId, {
    reason: truncate(reason, 300),
    by: moderatorId,
    caseId,
    source,
  });

  const user = context.store.user(guild.id, userId);
  user.appliedTiers = user.appliedTiers || [];
  const tier = nextTier(settings, total, user.appliedTiers);

  if (!tier) {
    context.store.save(guild.id);
    return { total, tier: null, result: null };
  }

  const durationMs = tier.duration ? parseDuration(tier.duration) : null;
  const tierReason = tier.reason || settings.moderation.defaultReason;

  const result = await applyPunishment(context, {
    guild,
    userId,
    action: tier.action,
    moderatorId: context.client.user.id,
    reason: `[automático] ${tierReason} (${total} strikes)`,
    durationMs,
    source: 'automod',
    silent: false,
  });

  if (result.ok) {
    user.appliedTiers.push(tier.strikes);
    if (['ban', 'kick'].includes(tier.action)) {
      user.strikes = [];
      user.appliedTiers = [];
    }
    context.store.save(guild.id);
  } else {
    console.warn(`[strikes] não consegui aplicar ${tier.action} em ${userId}: ${result.error}`);
  }

  return { total, tier, result };
}

/** Texto curto com o resumo do castigo automático. */
function describeTier(tier, total) {
  if (!tier) return null;
  const duration = tier.duration ? ` por ${tier.duration}` : '';
  return `**${total} strikes** → ${actionLabel(tier.action)}${duration} automático.`;
}

/** Retrato do usuário: strikes ativos, casos e datas. */
function buildUserSummary(store, guildId, userId) {
  const strikes = store.strikes(guildId, userId);
  const cases = store.casesOf(guildId, userId).slice(-15).reverse();
  const settings = store.settings(guildId);
  const lines = [
    `**Usuário:** ${mentionUser(userId)} (\`${userId}\`)`,
    `**Strikes ativos:** ${strikes.length}${settings.moderation.strikeDecayDays ? ` (expira em ${settings.moderation.strikeDecayDays}d)` : ''}`,
    `**Casos registrados:** ${store.casesOf(guildId, userId).length}`,
  ];
  if (strikes.length) {
    const dates = strikes
      .slice(-5)
      .map((s) => `${fullDate(s.at)} — ${truncate(s.reason, 80)}`)
      .join('\n');
    lines.push('', '**Últimos strikes:**', dates);
  }
  if (cases.length) {
    const recent = cases
      .slice(0, 8)
      .map((c) => `#${c.id} · ${actionLabel(c.type)} · ${fullDate(c.createdAt)} · ${truncate(c.reason, 60)}`)
      .join('\n');
    lines.push('', '**Casos recentes:**', recent);
  }
  return lines.join('\n');
}

module.exports = {
  ACTION_LABEL,
  actionLabel,
  fetchMember,
  performAction,
  applyPunishment,
  nextTier,
  registerStrike,
  describeTier,
  buildUserSummary,
  notifyUser,
};
