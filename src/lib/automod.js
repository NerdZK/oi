'use strict';

/**
 * Automod: filtro de palavras, anti-link/convite, anti-flood,
 * anti-menção em massa, anti-caps e mensagens repetidas.
 *
 * Cada violação pode apagar a mensagem, aplicar timeout e/ou
 * gerar um strike (que dispara os castigos progressivos).
 */

const { PermissionFlagsBits } = require('discord.js');
const {
  normalizeText,
  collapseRepeats,
  hasInvite,
  extractDomains,
  domainAllowed,
  timeoutMs,
  formatDuration,
  truncate,
  mentionUser,
  parseDuration,
} = require('./utils');
const { sendLog } = require('./logger');
const { registerStrike, actionLabel } = require('./moderation');

const VIOLATION_COOLDOWN_MS = 10_000;
const WARN_MESSAGE_TTL_MS = 6_000;

const LABELS = {
  words: 'palavra proibida',
  links: 'link não permitido',
  flood: 'flood de mensagens',
  mentions: 'menções em massa',
  duplicates: 'mensagens repetidas',
  caps: 'excesso de maiúsculas',
};

/** Procura uma palavra da lista no texto (com tolerância a acentos/leetspeak). */
function findBadWord(text, list = []) {
  const normalized = normalizeText(text);
  if (!normalized) return null;
  const words = normalized.split(' ');
  const compact = collapseRepeats(normalized.replace(/[^a-z0-9]/g, ''));
  if (!compact) return null;

  for (const raw of list) {
    const word = normalizeText(raw);
    if (!word) continue;
    const compactWord = collapseRepeats(word.replace(/[^a-z0-9]/g, ''));
    if (!compactWord) continue;

    if (word.includes(' ') || compactWord.length > 3) {
      if (compact.includes(compactWord)) return raw;
    } else if (words.includes(compactWord)) {
      return raw;
    }
  }
  return null;
}

/** Verifica se a mensagem é "gritada" (maioria maiúsculas e texto longo). */
function isShouting(content, { minLength = 12, percent = 70 } = {}) {
  const letters = content.replace(/[^\p{L}]/gu, '');
  if (letters.length < minLength) return false;
  const upper = content.replace(/[^\p{Lu}]/gu, '').length;
  return (upper / letters.length) * 100 >= percent;
}

class AutomodEngine {
  constructor(context) {
    this.context = context;
    this.store = context.store;
    this.flood = new Map();      // guild:user -> [timestamps]
    this.duplicates = new Map(); // guild:user -> { hash, count, at }
    this.cooldowns = new Map();  // guild:user:type -> timestamp
    this.cleanup = setInterval(() => this.sweep(), 5 * 60 * 1000);
    this.cleanup.unref?.();
  }

  stop() {
    clearInterval(this.cleanup);
  }

  sweep() {
    const cutoff = Date.now() - 10 * 60 * 1000;
    for (const [key, list] of this.flood) {
      const kept = list.filter((t) => t >= cutoff);
      if (kept.length) this.flood.set(key, kept);
      else this.flood.delete(key);
    }
    for (const [key, value] of this.cooldowns) {
      if (value < cutoff) this.cooldowns.delete(key);
    }
    for (const [key, value] of this.duplicates) {
      if (value.at < cutoff) this.duplicates.delete(key);
    }
  }

  /** O usuário está fora do alcance do automod? */
  isExempt(message, settings) {
    const automod = settings.automod;
    if (!automod?.enabled) return true;
    if (!message.guild || !message.member) return true;
    if (message.author.bot || message.system || message.webhookId) return true;

    const member = message.member;
    if (member.id === message.guild.ownerId) return true;
    if (member.permissions.has(PermissionFlagsBits.Administrator) || member.permissions.has(PermissionFlagsBits.ManageGuild)) {
      return true;
    }

    const ignoredChannels = automod.ignoredChannels || [];
    const parentId = message.channel?.parentId || message.channel?.parent?.id || null;
    if (ignoredChannels.includes(message.channelId) || (parentId && ignoredChannels.includes(parentId))) {
      return true;
    }

    if ((automod.ignoredRoles || []).some((roleId) => member.roles.cache.has(roleId))) return true;
    if ((automod.ignoredUsers || []).includes(member.id)) return true;

    return false;
  }

  /** Retorna a primeira violação encontrada ou null. */
  detect(message, settings) {
    const automod = settings.automod;
    const content = message.content || '';
    const now = Date.now();
    const key = `${message.guild.id}:${message.author.id}`;

    // 1) convites e links
    if (automod.links?.enabled) {
      const invite = hasInvite(content);
      const domains = extractDomains(content);
      const allowlist = automod.links.allowlist || [];
      const blockedDomain = domains.find((domain) => !domainAllowed(domain, allowlist));
      if (invite && automod.links.blockInvites) {
        return {
          type: 'links',
          reason: 'Convite de servidor não permitido',
          action: automod.links.action,
          duration: automod.links.duration,
          strike: automod.links.strike,
        };
      }
      if (automod.links.blockAll && blockedDomain) {
        return {
          type: 'links',
          reason: `Link não permitido (${truncate(blockedDomain, 80)})`,
          action: automod.links.action,
          duration: automod.links.duration,
          strike: automod.links.strike,
        };
      }
    }

    // 2) palavras proibidas
    if (automod.words?.enabled) {
      const bad = findBadWord(content, automod.words.list || []);
      if (bad) {
        return {
          type: 'words',
          reason: `Palavra proibida: ${bad}`,
          action: automod.words.action,
          duration: automod.words.duration,
          strike: automod.words.strike,
        };
      }
    }

    // 3) menções em massa
    if (automod.mentions?.enabled) {
      const count = message.mentions?.users?.size || 0;
      if (count > (automod.mentions.max || 5)) {
        return {
          type: 'mentions',
          reason: `${count} menções na mesma mensagem`,
          action: automod.mentions.action,
          duration: automod.mentions.duration,
          strike: false,
        };
      }
    }

    // 4) flood
    if (automod.flood?.enabled) {
      const windowMs = (automod.flood.seconds || 8) * 1000;
      const history = (this.flood.get(key) || []).filter((t) => now - t <= windowMs);
      history.push(now);
      this.flood.set(key, history);
      if (history.length > (automod.flood.messages || 6)) {
        this.flood.set(key, []);
        return {
          type: 'flood',
          reason: `${history.length} mensagens em ${automod.flood.seconds}s`,
          action: automod.flood.action,
          duration: automod.flood.duration,
          strike: false,
        };
      }
    }

    // 5) mensagens repetidas
    if (automod.duplicates?.enabled) {
      const text = content.trim().toLowerCase();
      if (text.length >= 4) {
        const windowMs = (automod.duplicates.seconds || 30) * 1000;
        const previous = this.duplicates.get(key);
        if (previous && previous.hash === text && now - previous.at <= windowMs) {
          previous.count += 1;
          previous.at = now;
          if (previous.count >= (automod.duplicates.max || 3)) {
            this.duplicates.delete(key);
            return {
              type: 'duplicates',
              reason: `${previous.count + 1} mensagens iguais`,
              action: automod.duplicates.action,
              duration: null,
              strike: false,
            };
          }
        } else {
          this.duplicates.set(key, { hash: text, count: 1, at: now });
        }
      }
    }

    // 6) caps
    if (automod.caps?.enabled && isShouting(content, automod.caps)) {
      return {
        type: 'caps',
        reason: 'Excesso de maiúsculas',
        action: automod.caps.action,
        duration: null,
        strike: false,
      };
    }

    return null;
  }

  /** Executa a punição de uma violação. */
  async punish(message, settings, violation) {
    const guild = message.guild;
    const member = message.member;
    const automod = settings.automod;
    const cooldownKey = `${guild.id}:${member.id}:${violation.type}`;
    const now = Date.now();

    if (now - (this.cooldowns.get(cooldownKey) || 0) < VIOLATION_COOLDOWN_MS) return;
    this.cooldowns.set(cooldownKey, now);

    const deleted = await message.delete().then(() => true).catch(() => false);

    let timeoutMsApplied = null;
    if (violation.action === 'timeout') {
      const ms = timeoutMs(parseDuration(violation.duration));
      const applied = await member
        .timeout(ms, `Automod: ${violation.reason}`)
        .then(() => ms)
        .catch((err) => {
          console.warn(`[automod] timeout falhou: ${err.message}`);
          return null;
        });
      timeoutMsApplied = applied;
    }

    let strikes = null;
    if (violation.strike) {
      try {
        strikes = await registerStrike(this.context, {
          guild,
          userId: member.id,
          reason: `Automod: ${violation.reason}`,
          moderatorId: this.context.client.user.id,
          source: 'automod',
        });
      } catch (err) {
        console.warn(`[automod] strike falhou: ${err.message}`);
      }
    }

    // Avisa no canal e apaga o aviso depois de alguns segundos.
    const notes = [`${mentionUser(member.id)}, **${LABELS[violation.type] || violation.type}** não é permitido aqui.`];
    if (violation.reason) notes.push(`-# ${truncate(violation.reason, 120)}`);
    if (deleted) notes.push('-# Sua mensagem foi removida.');
    if (timeoutMsApplied) notes.push(`-# Você ficou de castigo por ${formatDuration(timeoutMsApplied)}.`);
    if (strikes?.total) notes.push(`-# Strikes: ${strikes.total}`);

    const warning = await message.channel
      .send({ content: notes.join('\n'), allowedMentions: { users: [member.id] } })
      .catch(() => null);
    if (warning) setTimeout(() => warning.delete().catch(() => {}), WARN_MESSAGE_TTL_MS);

    // Log da ação automática.
    const store = this.context.store;
    const data = store.get(guild.id);
    data.stats.automod += 1;
    const entry = store.createCase(guild.id, {
      type: 'automod',
      userId: member.id,
      moderatorId: this.context.client.user.id,
      reason: `[${LABELS[violation.type] || violation.type}] ${violation.reason}`,
      duration: timeoutMsApplied,
      expiresAt: timeoutMsApplied ? Date.now() + timeoutMsApplied : null,
      source: 'automod',
      meta: {
        violation: violation.type,
        channelId: message.channelId,
        messageId: message.id,
        content: truncate(message.content, 500),
      },
    });

    sendLog(guild, settings, {
      type: 'automod',
      caseId: entry.id,
      target: member.id,
      reason: entry.reason,
      duration: timeoutMsApplied,
      source: 'automod',
      createdAt: entry.createdAt,
      extra: [
        `**Canal:** <#${message.channelId}>`,
        `**Conteúdo:** ${truncate(message.content, 400) || '—'}`,
        strikes?.total ? `**Strikes:** ${strikes.total}` : null,
      ].filter(Boolean).join('\n'),
    });

    if (strikes?.tier) {
      const tierLabel = actionLabel(strikes.tier.action);
      sendLog(guild, settings, {
        type: 'automod',
        caseId: strikes.result?.case?.id,
        target: member.id,
        reason: `Castigo progressivo: ${strikes.total} strikes → ${tierLabel}`,
        duration: strikes.result?.durationMs || null,
        source: 'automod',
        extra: `**Limite atingido:** ${strikes.tier.strikes} strikes`,
      });
    }

    store.save(guild.id);
  }

  /** Ponto de entrada do evento messageCreate. */
  async handle(message, settings) {
    if (this.isExempt(message, settings)) return;
    const violation = this.detect(message, settings);
    if (!violation) return;
    await this.punish(message, settings, violation).catch((err) => {
      console.error(`[automod] erro ao punir: ${err.stack || err.message}`);
    });
  }
}

module.exports = { AutomodEngine, findBadWord, isShouting, LABELS };
