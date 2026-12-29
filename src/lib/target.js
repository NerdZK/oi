'use strict';

/** Resolve alvo e valida hierarquia/permissões de forma padronizada. */

const { PermissionFlagsBits } = require('discord.js');
const { hierarchyError, botCan, errorEmbed } = require('./utils');
const { fetchMember } = require('./moderation');

const FLAGS = PermissionFlagsBits;

/** Pega o usuário do comando e (se houver) o membro no servidor. */
async function resolveTarget(interaction) {
  const user = interaction.options.getUser('usuario', true);
  const member = await fetchMember(interaction.guild, user.id);
  return { user, member };
}

/**
 * Valida se o moderador pode agir. Retorna { error } ou { user, member }.
 * `needMember` = exige que o alvo esteja no servidor.
 */
async function validateTarget(interaction, { needMember = true } = {}) {
  const { user, member } = await resolveTarget(interaction);

  if (needMember && !member) {
    return { error: errorEmbed('Membro não encontrado', 'Esse usuário não está no servidor.') };
  }
  if (user.bot && needMember && !member) {
    return { error: errorEmbed('Membro não encontrado', 'Esse bot não está no servidor.') };
  }
  if (member) {
    const problem = hierarchyError(interaction.guild, interaction.member, member);
    if (problem) return { error: errorEmbed('Não posso fazer isso', problem) };
  }
  return { user, member };
}

/** Checa permissões do bot e devolve um embed de erro quando faltar. */
function checkBotPermissions(guild, flags, actionLabel) {
  if (botCan(guild, ...flags)) return null;
  return errorEmbed(
    'Permissão faltando',
    `Preciso da permissão de **${actionLabel}** para fazer isso. Ajuste as permissões do meu cargo.`,
  );
}

/** Resposta padrão de ação concluída. */
function buildResultEmbed({ color, title, description, fields = [] }) {
  const { EmbedBuilder } = require('discord.js');
  const embed = new EmbedBuilder().setColor(color).setTitle(title).setDescription(description || null);
  for (const field of fields) {
    if (field?.value) embed.addFields({ name: field.name, value: String(field.value), inline: !!field.inline });
  }
  return embed;
}

module.exports = { FLAGS, resolveTarget, validateTarget, checkBotPermissions, buildResultEmbed };
