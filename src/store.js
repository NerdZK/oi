'use strict';

/**
 * Persistência simples em JSON, uma pasta por servidor:
 *   data/guilds/<guildId>.json
 *
 * - leitura síncrona na primeira vez que o servidor é usado
 * - gravação assíncrona com debounce + escrita atômica (tmp → rename)
 */

const fs = require('node:fs');
const path = require('node:path');
const { DEFAULT_SETTINGS, deepMerge, clone, ROOT } = require('./config');

const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.join(ROOT, 'data');
const GUILD_DIR = path.join(DATA_DIR, 'guilds');

const MAX_CASES = 5000;
const SAVE_DEBOUNCE_MS = 400;

function emptyGuildData() {
  return {
    settings: clone(DEFAULT_SETTINGS),
    cases: [],
    counter: 0,
    users: {},
    stats: { automod: 0, actions: 0, lastReset: Date.now() },
  };
}

class GuildStore {
  constructor() {
    this.cache = new Map();
    this.timers = new Map();
    fs.mkdirSync(GUILD_DIR, { recursive: true });
  }

  file(guildId) {
    return path.join(GUILD_DIR, `${guildId}.json`);
  }

  /** Dados do servidor (carrega do disco na primeira chamada). */
  get(guildId) {
    if (this.cache.has(guildId)) return this.cache.get(guildId);

    let data = emptyGuildData();
    const file = this.file(guildId);
    if (fs.existsSync(file)) {
      try {
        const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
        data = {
          ...data,
          ...raw,
          settings: deepMerge(DEFAULT_SETTINGS, raw.settings || {}),
          cases: Array.isArray(raw.cases) ? raw.cases : [],
          users: raw.users && typeof raw.users === 'object' ? raw.users : {},
          stats: { ...data.stats, ...(raw.stats || {}) },
        };
      } catch (err) {
        console.error(`⚠️  Falha ao ler ${file} (${err.message}). Começando com dados vazios.`);
      }
    }
    this.cache.set(guildId, data);
    return data;
  }

  settings(guildId) {
    return this.get(guildId).settings;
  }

  users(guildId) {
    return this.get(guildId).users;
  }

  user(guildId, userId) {
    const users = this.users(guildId);
    if (!users[userId]) {
      users[userId] = { strikes: [], appliedTiers: [], notes: [], updatedAt: Date.now() };
    }
    return users[userId];
  }

  /** Agenda a gravação do servidor (várias alterações = 1 escrita). */
  save(guildId) {
    clearTimeout(this.timers.get(guildId));
    const timer = setTimeout(() => {
      this.timers.delete(guildId);
      this.writeNow(guildId);
    }, SAVE_DEBOUNCE_MS);
    this.timers.set(guildId, timer);
    return this;
  }

  writeNow(guildId) {
    const data = this.cache.get(guildId);
    if (!data) return;
    clearTimeout(this.timers.get(guildId));
    this.timers.delete(guildId);
    if (data.cases.length > MAX_CASES) {
      data.cases = data.cases.slice(-MAX_CASES);
    }
    const file = this.file(guildId);
    const tmp = `${file}.tmp`;
    try {
      fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
      fs.renameSync(tmp, file);
    } catch (err) {
      console.error(`⚠️  Não foi possível salvar ${file}: ${err.message}`);
    }
  }

  /** Grava tudo o que estiver pendente (usado no shutdown). */
  flush() {
    for (const guildId of this.cache.keys()) this.writeNow(guildId);
  }

  // ---------------------------------------------------------------- casos

  /** Cria um caso numerado e devolve o objeto salvo. */
  createCase(guildId, data) {
    const store = this.get(guildId);
    store.counter += 1;
    const entry = {
      id: store.counter,
      type: data.type,
      userId: data.userId,
      moderatorId: data.moderatorId || null,
      reason: data.reason || 'Não informado',
      duration: data.duration || null,
      expiresAt: data.expiresAt || null,
      active: data.active !== false,
      source: data.source || 'manual', // manual | automod
      createdAt: Date.now(),
      meta: data.meta || {},
    };
    store.cases.push(entry);
    store.stats.actions += 1;
    this.save(guildId);
    return entry;
  }

  getCase(guildId, id) {
    return this.get(guildId).cases.find((c) => c.id === Number(id)) || null;
  }

  casesOf(guildId, userId) {
    return this.get(guildId).cases.filter((c) => c.userId === userId);
  }

  deleteCase(guildId, id) {
    const store = this.get(guildId);
    const index = store.cases.findIndex((c) => c.id === Number(id));
    if (index === -1) return null;
    const [removed] = store.cases.splice(index, 1);
    this.save(guildId);
    return removed;
  }

  expireCases(guildId) {
    const store = this.get(guildId);
    const now = Date.now();
    let changed = false;
    for (const entry of store.cases) {
      if (entry.active && entry.expiresAt && entry.expiresAt <= now) {
        entry.active = false;
        changed = true;
      }
    }
    if (changed) this.save(guildId);
    return changed;
  }

  // -------------------------------------------------------------- strikes

  /** Remove strikes expirados e devolve a lista atual. */
  strikes(guildId, userId) {
    const user = this.user(guildId, userId);
    const settings = this.settings(guildId);
    const days = Number(settings.moderation?.strikeDecayDays) || 0;
    if (days > 0 && user.strikes.length) {
      const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
      const kept = user.strikes.filter((s) => (s.at || 0) >= cutoff);
      if (kept.length !== user.strikes.length) {
        user.strikes = kept;
        user.appliedTiers = (user.appliedTiers || []).filter((t) => t <= kept.length);
        user.updatedAt = Date.now();
        this.save(guildId);
      }
    }
    return user.strikes;
  }

  /** Registra um strike e retorna o total atual. */
  addStrike(guildId, userId, strike) {
    const user = this.user(guildId, userId);
    user.strikes.push({ at: Date.now(), ...strike });
    user.updatedAt = Date.now();
    this.save(guildId);
    return user.strikes.length;
  }

  clearStrikes(guildId, userId) {
    const user = this.user(guildId, userId);
    user.strikes = [];
    user.appliedTiers = [];
    user.updatedAt = Date.now();
    this.save(guildId);
    return user;
  }
}

module.exports = { GuildStore, DATA_DIR, GUILD_DIR };
