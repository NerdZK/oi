'use strict';

/** Utilitários compartilhados: duração, embeds, permissões e hierarquia. */

const { EmbedBuilder, PermissionsBitField } = require('discord.js');

const DEFAULT_COLORS = {
  primary: '#5865F2',
  error: '#ED4245',
  success: '#57F287',
  warn: '#FEE75C',
  info: '#5865F2',
};

const UNITS = {
  s: 1000,
  seg: 1000,
  segundos: 1000,
  m: 60 * 1000,
  min: 60 * 1000,
  minutos: 60 * 1000,
  h: 60 * 60 * 1000,
  hora: 60 * 60 * 1000,
  horas: 60 * 60 * 1000,
  d: 24 * 60 * 60 * 1000,
  dia: 24 * 60 * 60 * 1000,
  dias: 24 * 60 * 60 * 1000,
  w: 7 * 24 * 60 * 60 * 1000,
  sem: 7 * 24 * 60 * 60 * 1000,
  semana: 7 * 24 * 60 * 60 * 1000,
  semanas: 7 * 24 * 60 * 60 * 1000,
};

const MAX_TIMEOUT_MS = 28 * 24 * 60 * 60 * 1000; // limite do Discord: 28 dias

/**
 * Converte "10m", "2h30m", "7d" ou "permanente" em milissegundos.
 * Retorna null para "perm"/"permanente" e 0 quando o texto é inválido.
 */
function parseDuration(input) {
  if (input === undefined || input === null) return 0;
  const text = String(input).trim().toLowerCase().replace(/\s+/g, '');
  if (!text) return 0;
  if (['perm', 'permanente', 'permanently', 'infinito', 'inf'].includes(text)) return null;

  const regex = /(\d+(?:[.,]\d+)?)([a-zç]+)/g;
  let total = 0;
  let matched = false;
  let lastIndex = 0;
  let match;
  while ((match = regex.exec(text)) !== null) {
    if (match.index !== lastIndex) return 0; // texto solto entre números
    lastIndex = match.index + match[0].length;
    const amount = parseFloat(match[1].replace(',', '.'));
    const unit = UNITS[match[2]];
    if (!unit) return 0;
    total += amount * unit;
    matched = true;
  }
  if (!matched || lastIndex !== text.length) return 0;
  return Math.round(total);
}

/** "1h 30m" a partir de milissegundos. */
function formatDuration(ms) {
  if (ms === null || ms === undefined) return 'permanente';
  if (ms <= 0) return '0s';
  const parts = [];
  let rest = ms;
  const days = Math.floor(rest / 86_400_000);
  rest -= days * 86_400_000;
  const hours = Math.floor(rest / 3_600_000);
  rest -= hours * 3_600_000;
  const minutes = Math.floor(rest / 60_000);
  rest -= minutes * 60_000;
  const seconds = Math.floor(rest / 1000);
  if (days) parts.push(`${days}d`);
  if (hours) parts.push(`${hours}h`);
  if (minutes) parts.push(`${minutes}m`);
  if (seconds && parts.length < 2) parts.push(`${seconds}s`);
  return parts.join(' ') || '0s';
}

/** Duração de timeout válida para o Discord (28 dias no máximo). */
function timeoutMs(ms) {
  if (!ms || ms <= 0) return 60_000;
  return Math.min(ms, MAX_TIMEOUT_MS);
}

/** Marca de tempo do Discord, ex: <t:1700000000:R>. */
function relative(ms) {
  return `<t:${Math.floor(ms / 1000)}:R>`;
}

function fullDate(ms) {
  return `<t:${Math.floor(ms / 1000)}:f>`;
}

function truncate(text, max = 1000) {
  if (!text) return '';
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function code(text) {
  return `\`${String(text).replace(/`/g, 'ˋ')}\``;
}

/** Remove acentos, deixa minúsculo e desfaz leetspeak básico. */
function normalizeText(text) {
  return String(text)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[0]/g, 'o')
    .replace(/[1!|]/g, 'i')
    .replace(/[3]/g, 'e')
    .replace(/[4@]/g, 'a')
    .replace(/[5$]/g, 's')
    .replace(/[7]/g, 't')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Achata repetições: "puuuuta" → "puta". */
function collapseRepeats(text) {
  return text.replace(/(.)\1{2,}/g, '$1');
}

const URL_REGEX = /\bhttps?:\/\/[^\s<>()]+/gi;
const INVITE_REGEX = /(?:discord\.(?:gg|com\/invite|me)\/)([a-z0-9-]+)/i;
const DOMAIN_REGEX = /\b(?:https?:\/\/)?(?:www\.)?([a-z0-9-]+(?:\.[a-z0-9-]+)+)/gi;

function extractUrls(text) {
  return String(text).match(URL_REGEX) || [];
}

function extractDomains(text) {
  const domains = new Set();
  const source = String(text);
  let match;
  DOMAIN_REGEX.lastIndex = 0;
  while ((match = DOMAIN_REGEX.exec(source)) !== null) {
    domains.add(match[1].toLowerCase());
  }
  return [...domains];
}

function hasInvite(text) {
  return INVITE_REGEX.test(String(text));
}

function domainAllowed(domain, allowlist = []) {
  return allowlist.some((entry) => {
    const clean = String(entry).toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    return domain === clean || domain.endsWith(`.${clean}`);
  });
}

// ------------------------------------------------------------------ embeds

function baseEmbed(color) {
  return new EmbedBuilder().setColor(color || DEFAULT_COLORS.primary).setTimestamp();
}

function successEmbed(title, description, color) {
  return baseEmbed(color || DEFAULT_COLORS.success).setTitle(`✅ ${title}`).setDescription(description || null);
}

function errorEmbed(title, description, color) {
  return baseEmbed(color || DEFAULT_COLORS.error).setTitle(`❌ ${title}`).setDescription(description || null);
}

function infoEmbed(title, description, color) {
  return baseEmbed(color || DEFAULT_COLORS.info).setTitle(`ℹ️ ${title}`).setDescription(description || null);
}

function warnEmbed(title, description, color) {
  return baseEmbed(color || DEFAULT_COLORS.warn).setTitle(`⚠️ ${title}`).setDescription(description || null);
}

// ------------------------------------------------------------- permissões

function isGuildOwner(member) {
  return member?.guild?.ownerId === member?.id;
}

function isAdmin(member) {
  if (!member) return false;
  if (isGuildOwner(member)) return true;
  return member.permissions?.has(PermissionsBitField.Flags.Administrator) === true;
}

/**
 * Checa se o moderador pode agir sobre o alvo.
 * Retorna uma mensagem de erro ou null quando permitido.
 */
function hierarchyError(guild, moderatorMember, targetMember) {
  if (!targetMember) return 'Membro não encontrado no servidor.';
  if (targetMember.id === guild.ownerId) return 'Não posso moderar o dono do servidor.';
  if (targetMember.id === moderatorMember.id) return 'Você não pode aplicar isso em si mesmo.';

  const me = guild.members.me;
  if (me && targetMember.id === me.id) return 'Não posso aplicar isso em mim mesmo.';

  if (me && targetMember.roles.highest.comparePositionTo(me.roles.highest) >= 0) {
    return 'Meu cargo está abaixo (ou no mesmo nível) do cargo desse membro.';
  }
  const moderatorIsOwner = isGuildOwner(moderatorMember) || isAdmin(moderatorMember);
  if (!moderatorIsOwner && targetMember.roles.highest.comparePositionTo(moderatorMember.roles.highest) >= 0) {
    return 'Esse membro tem cargo igual ou superior ao seu.';
  }
  return null;
}

/** Verifica se o bot tem uma permissão específica no servidor. */
function botCan(guild, ...flags) {
  if (!guild) return false;
  return flags.every((flag) => guild.members.me?.permissions.has(flag));
}

/** Responde com embed de erro sem estourar se já interagiu. */
async function replyError(interaction, title, description, color) {
  const payload = { embeds: [errorEmbed(title, description, color)] };
  if (interaction.deferred || interaction.replied) {
    return interaction.followUp({ ...payload, flags: 64 }).catch(() => {});
  }
  return interaction.reply({ ...payload, flags: 64 }).catch(() => {});
}

function mentionUser(id) {
  return id ? `<@${id}>` : 'desconhecido';
}

module.exports = {
  DEFAULT_COLORS,
  MAX_TIMEOUT_MS,
  parseDuration,
  formatDuration,
  timeoutMs,
  relative,
  fullDate,
  truncate,
  code,
  normalizeText,
  collapseRepeats,
  extractUrls,
  extractDomains,
  hasInvite,
  domainAllowed,
  baseEmbed,
  successEmbed,
  errorEmbed,
  infoEmbed,
  warnEmbed,
  isGuildOwner,
  isAdmin,
  hierarchyError,
  botCan,
  replyError,
  mentionUser,
};
