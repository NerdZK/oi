'use strict';

/**
 * Carregamento e validação do config.json.
 *
 * O config.json guarda o token e os padrões globais do bot.
 * Cada servidor tem suas próprias configurações em data/guilds/<id>.json,
 * criadas a partir de DEFAULT_SETTINGS.
 */

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const CONFIG_PATH = process.env.CONFIG_PATH
  ? path.resolve(process.env.CONFIG_PATH)
  : path.join(ROOT, 'config.json');

/** Configurações iniciais de cada servidor (editáveis via /config e /automod). */
const DEFAULT_SETTINGS = {
  logs: {
    // Canal onde as ações de moderação são registradas (null = desativado).
    channelId: null,
    // Canal de entrada/saída de membros (null = usa o mesmo de logs).
    memberChannelId: null,
    members: true,
  },
  automod: {
    enabled: true,
    ignoredChannels: [],
    ignoredRoles: [],
    ignoredUsers: [],
    words: {
      enabled: true,
      list: [
        'idiota', 'otario', 'burro', 'imbecil', 'retardado', 'escroto',
        'arrombado', 'fdp', 'vsf', 'vtnc', 'merda', 'puta',
      ],
      action: 'delete', // delete | timeout
      strike: true,     // conta strike para o usuário
      duration: '10m',  // usado quando action = timeout
    },
    links: {
      enabled: true,
      blockInvites: true,
      blockAll: false,
      allowlist: [
        'discord.com', 'discord.gg', 'youtube.com', 'youtu.be',
        'tenor.com', 'tenor.co', 'giphy.com', 'twitch.tv', 'github.com',
      ],
      action: 'delete',
      strike: true,
      duration: '10m',
    },
    flood: {
      enabled: true,
      messages: 6,
      seconds: 8,
      action: 'timeout',
      duration: '5m',
    },
    mentions: {
      enabled: true,
      max: 5,
      action: 'timeout',
      duration: '10m',
    },
    caps: {
      enabled: true,
      minLength: 12,
      percent: 70,
      action: 'delete',
    },
    duplicates: {
      enabled: true,
      max: 3,
      seconds: 30,
      action: 'delete',
    },
  },
  moderation: {
    defaultReason: 'Não informado',
    // Dias até uma advertência/strike expirar (0 = nunca).
    strikeDecayDays: 30,
    dmOnPunish: true,
    // Castigos progressivos por quantidade de strikes.
    tiers: [
      { strikes: 3, action: 'mute', duration: '1h', reason: 'Acúmulo de advertências' },
      { strikes: 5, action: 'mute', duration: '1d', reason: 'Acúmulo de advertências' },
      { strikes: 7, action: 'kick', duration: null, reason: 'Acúmulo de advertências' },
      { strikes: 10, action: 'ban', duration: '7d', reason: 'Acúmulo de advertências' },
    ],
  },
};

const DEFAULT_CONFIG = {
  token: '',
  clientId: '',
  // Se preenchido, os comandos são registrados só neste servidor (instantâneo).
  guildId: '',
  // Registra os comandos de barra automaticamente ao ligar (recomendado).
  autoDeploy: true,
  color: '#5865F2',
  errorColor: '#ED4245',
  successColor: '#57F287',
  warnColor: '#FEE75C',
  presence: 'vigiar o servidor',
};

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Mescla profundamente `override` sobre `base` (arrays são substituídos). */
function deepMerge(base, override) {
  if (!isPlainObject(base) || !isPlainObject(override)) {
    return override === undefined ? base : override;
  }
  const out = { ...base };
  for (const [key, value] of Object.entries(override)) {
    out[key] = isPlainObject(value) && isPlainObject(base[key])
      ? deepMerge(base[key], value)
      : value;
  }
  return out;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    if (fallback !== undefined) return fallback;
    throw err;
  }
}

function loadConfig() {
  let raw;
  try {
    raw = readJson(CONFIG_PATH);
  } catch (err) {
    console.error('\n❌ Não consegui ler o config.json.');
    console.error(`   Caminho esperado: ${CONFIG_PATH}`);
    console.error('   Copie o modelo e preencha o token:');
    console.error('     cp config.example.json config.json\n');
    process.exit(1);
  }

  const config = deepMerge(DEFAULT_CONFIG, raw);
  // Variáveis de ambiente têm prioridade (útil em hospedagens).
  config.token = process.env.DISCORD_TOKEN || config.token;
  config.clientId = process.env.DISCORD_CLIENT_ID || config.clientId;
  config.guildId = process.env.DISCORD_GUILD_ID || config.guildId;

  if (!config.token || /SEU_TOKEN|COLE_AQUI/i.test(config.token)) {
    console.error('\n❌ Token ausente ou inválido no config.json (campo "token").');
    console.error('   Discord Developer Portal → sua aplicação → Bot → Reset Token.\n');
    process.exit(1);
  }
  if (!config.clientId || !/^\d{17,20}$/.test(String(config.clientId))) {
    console.error('\n❌ "clientId" ausente ou inválido no config.json.');
    console.error('   É o ID da aplicação no Discord Developer Portal.\n');
    process.exit(1);
  }
  if (config.guildId && !/^\d{17,20}$/.test(String(config.guildId))) {
    console.warn('⚠️  "guildId" inválido no config.json — registrarei os comandos globalmente.');
    config.guildId = '';
  }

  return config;
}

module.exports = {
  ROOT,
  CONFIG_PATH,
  DEFAULT_CONFIG,
  DEFAULT_SETTINGS,
  deepMerge,
  clone,
  loadConfig,
};
