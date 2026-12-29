'use strict';

/** Registro dos comandos de barra (só reenvia quando algo muda). */

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { REST, Routes } = require('discord.js');
const { DATA_DIR } = require('../store');

const HASH_FILE = path.join(DATA_DIR, 'commands.hash');

function hashCommands(commands) {
  const body = [...commands.values()].map((command) => command.data.toJSON());
  const sorted = body.sort((a, b) => a.name.localeCompare(b.name));
  return crypto.createHash('sha256').update(JSON.stringify(sorted)).digest('hex');
}

/**
 * Registra os comandos globalmente ou no servidor definido em config.guildId.
 * @returns {Promise<{deployed: boolean, count: number}>}
 */
async function deployCommands(client, config, commands, { force = false } = {}) {
  const body = [...commands.values()].map((command) => command.data.toJSON());
  const hash = hashCommands(commands);

  if (!force && fs.existsSync(HASH_FILE) && fs.readFileSync(HASH_FILE, 'utf8').trim() === hash) {
    return { deployed: false, count: body.length };
  }

  const rest = new REST().setToken(config.token);
  const applicationId = config.clientId || client.application?.id;
  const route = config.guildId
    ? Routes.applicationGuildCommands(applicationId, config.guildId)
    : Routes.applicationCommands(applicationId);

  await rest.put(route, { body });

  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(HASH_FILE, hash);
  } catch {
    // Sem cache: na próxima inicialização registra de novo.
  }

  return { deployed: true, count: body.length };
}

module.exports = { deployCommands, hashCommands };
