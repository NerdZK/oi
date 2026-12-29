'use strict';

/**
 * Validação rápida (sem conectar no Discord):
 *   npm run check
 *
 * - carrega todos os comandos e eventos
 * - confere limites da API (nome/descrição/opções)
 * - testa conversão de duração e o filtro de palavras
 */

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const errors = [];
const warnings = [];

function checkCommand(command, file) {
  if (!command?.data?.name) {
    errors.push(`${file}: falta "data.name"`);
    return;
  }
  const json = command.data.toJSON();
  if (json.name.length > 32) errors.push(`${file}: nome com mais de 32 caracteres`);
  if (!json.description || json.description.length > 100) {
    errors.push(`${file}: descrição ausente ou maior que 100 caracteres`);
  }
  if ((json.options || []).length > 25) errors.push(`${file}: mais de 25 opções`);
  for (const option of json.options || []) {
    if (option.name.length > 32) errors.push(`${file}: opção "${option.name}" com nome longo`);
    if ((option.description || '').length > 100) warnings.push(`${file}: descrição da opção "${option.name}" longa`);
    if (['SUBCOMMAND', 'SUBCOMMAND_GROUP'].includes(option.type)) {
      for (const sub of option.options || []) {
        if (sub.name.length > 32) errors.push(`${file}: subcomando "${sub.name}" com nome longo`);
        if ((sub.description || '').length > 100) errors.push(`${file}: descrição de "${sub.name}" longa`);
        for (const inner of sub.options || []) {
          if (inner.name.length > 32) errors.push(`${file}: opção "${inner.name}" com nome longo`);
          if ((inner.description || '').length > 100) errors.push(`${file}: descrição de "${inner.name}" longa`);
        }
      }
    }
  }
  if (typeof command.execute !== 'function') errors.push(`${file}: falta execute()`);
}

function main() {
  console.log('🔍 Validando bot...\n');

  if (!fs.existsSync(path.join(ROOT, 'config.json'))) {
    warnings.push('config.json não existe ainda — copie de config.example.json para rodar o bot');
  }

  const commandsDir = path.join(ROOT, 'src', 'commands');
  const files = fs.readdirSync(commandsDir).filter((f) => f.endsWith('.js'));
  const names = new Set();
  for (const file of files) {
    try {
      const command = require(path.join(commandsDir, file));
      checkCommand(command, file);
      if (command?.data?.name) {
        if (names.has(command.data.name)) errors.push(`${file}: comando duplicado "${command.data.name}"`);
        names.add(command.data.name);
      }
    } catch (err) {
      errors.push(`${file}: ${err.message}`);
    }
  }
  console.log(`   Comandos: ${files.length}`);

  const eventsDir = path.join(ROOT, 'src', 'events');
  const eventFiles = fs.readdirSync(eventsDir).filter((f) => f.endsWith('.js'));
  for (const file of eventFiles) {
    try {
      const event = require(path.join(eventsDir, file));
      if (!event?.name) errors.push(`events/${file}: falta "name"`);
      if (typeof event.execute !== 'function') errors.push(`events/${file}: falta execute()`);
    } catch (err) {
      errors.push(`events/${file}: ${err.message}`);
    }
  }
  console.log(`   Eventos: ${eventFiles.length}`);

  // Testes rápidos de lógica pura
  const { parseDuration, formatDuration, hasInvite, extractDomains } = require('../src/lib/utils');
  const { findBadWord, isShouting } = require('../src/lib/automod');

  const durationCases = [
    ['10m', 600000],
    ['2h', 7200000],
    ['1d', 86400000],
    ['1h30m', 5400000],
    ['permanente', null],
    ['abc', 0],
  ];
  for (const [input, expected] of durationCases) {
    const got = parseDuration(input);
    if (got !== expected) errors.push(`parseDuration("${input}") = ${got}, esperado ${expected}`);
  }
  if (formatDuration(5400000) !== '1h 30m') errors.push('formatDuration(1h30m) errado');

  if (findBadWord('seu IDIOTA', ['idiota']) === null) errors.push('filtro de palavras não pegou "IDIOTA"');
  if (findBadWord('idiiiota', ['idiota']) === null) errors.push('filtro de palavras não pegou repetição');
  if (findBadWord('bom dia pessoal', ['idiota']) !== null) errors.push('filtro de palavras com falso positivo');
  if (!hasInvite('entra aí discord.gg/abc123')) errors.push('não detectou convite');
  if (!isShouting('OLHA QUE COISA ISSO AQUI')) errors.push('não detectou CAPS');
  if (isShouting('Olá, tudo bem com você?')) errors.push('falso positivo em CAPS');

  const domains = extractDomains('veja https://www.youtube.com/watch?v=1 e example.com');
  if (!domains.includes('youtube.com') || !domains.includes('example.com')) {
    errors.push(`extractDomains retornou ${JSON.stringify(domains)}`);
  }

  console.log('\n' + '─'.repeat(50));
  for (const warning of warnings) console.log(`⚠️  ${warning}`);
  if (errors.length) {
    for (const error of errors) console.log(`❌ ${error}`);
    console.log(`\n${errors.length} problema(s) encontrado(s).`);
    process.exit(1);
  }
  console.log('✅ Tudo certo. Pode rodar `npm start`.');
}

main();
