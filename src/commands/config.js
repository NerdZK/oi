'use strict';

const { SlashCommandBuilder, ChannelType } = require('discord.js');
const {
  baseEmbed,
  successEmbed,
  errorEmbed,
  parseDuration,
  formatDuration,
} = require('../lib/utils');
const { FLAGS } = require('../lib/target');
const { DEFAULT_SETTINGS, clone } = require('../config');

const PUNISHMENTS = [
  { name: 'Silenciar (timeout)', value: 'mute' },
  { name: 'Expulsar', value: 'kick' },
  { name: 'Banir', value: 'ban' },
];

function tierText(tiers, color) {
  const lines = (tiers || [])
    .slice()
    .sort((a, b) => Number(a.strikes) - Number(b.strikes))
    .map((t) => `**${t.strikes} strikes** → ${t.action}${t.duration ? ` por ${t.duration}` : ''} _(${t.reason || 'sem motivo'})_`);
  return baseEmbed(color)
    .setTitle('Castigos progressivos')
    .setDescription(lines.length ? lines.join('\n') : 'Nenhum castigo automático configurado.')
    .setFooter({ text: 'Ajuste com /config castigos adicionar' });
}

module.exports = {
  category: 'configuração',
  data: new SlashCommandBuilder()
    .setName('config')
    .setDescription('Configurações de moderação do servidor.')
    .addSubcommand((sub) => sub.setName('ver').setDescription('Resumo das configurações atuais'))
    .addSubcommand((sub) =>
      sub.setName('logs').setDescription('Define o canal de logs de moderação')
        .addChannelOption((o) =>
          o.setName('canal').setDescription('Canal de logs (ações de moderação)')
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement))
        .addChannelOption((o) =>
          o.setName('canal_membros').setDescription('Canal de entradas/saídas')
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement))
        .addBooleanOption((o) => o.setName('desativar').setDescription('Desligar todos os logs')))
    .addSubcommandGroup((group) =>
      group.setName('castigos').setDescription('Castigos progressivos por strikes')
        .addSubcommand((sub) => sub.setName('listar').setDescription('Mostra os castigos configurados'))
        .addSubcommand((sub) =>
          sub.setName('adicionar').setDescription('Cria/atualiza um castigo por quantidade de strikes')
            .addIntegerOption((o) => o.setName('strikes').setDescription('A partir de quantos strikes').setRequired(true).setMinValue(1).setMaxValue(50))
            .addStringOption((o) => o.setName('acao').setDescription('Punição').setRequired(true).addChoices(...PUNISHMENTS))
            .addStringOption((o) => o.setName('duracao').setDescription('Duração do timeout (ex: 1h)'))
            .addStringOption((o) => o.setName('motivo').setDescription('Motivo mostrado ao usuário').setMaxLength(200)))
        .addSubcommand((sub) =>
          sub.setName('remover').setDescription('Remove o castigo de um limite')
            .addIntegerOption((o) => o.setName('strikes').setDescription('Limite a remover').setRequired(true).setMinValue(1).setMaxValue(50)))
        .addSubcommand((sub) => sub.setName('limpar').setDescription('Remove todos os castigos automáticos'))
    )
    .addSubcommand((sub) =>
      sub.setName('ignorar').setDescription('Canais/cargos/usuários que o automod ignora')
        .addStringOption((o) => o.setName('acao').setDescription('Adicionar ou remover').setRequired(true)
          .addChoices({ name: 'Adicionar', value: 'add' }, { name: 'Remover', value: 'remove' }, { name: 'Listar', value: 'list' }))
        .addChannelOption((o) =>
          o.setName('canal').setDescription('Canal a ignorar')
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildVoice, ChannelType.GuildCategory))
        .addRoleOption((o) => o.setName('cargo').setDescription('Cargo a ignorar'))
        .addUserOption((o) => o.setName('usuario').setDescription('Usuário a ignorar')))
    .addSubcommand((sub) =>
      sub.setName('expiracao').setDescription('Dias até os strikes expirarem (0 = nunca)')
        .addIntegerOption((o) => o.setName('dias').setDescription('Dias').setRequired(true).setMinValue(0).setMaxValue(365)))
    .addSubcommand((sub) =>
      sub.setName('dm').setDescription('Avisar o usuário por DM ao punir?')
        .addBooleanOption((o) => o.setName('ativo').setDescription('Ligado/desligado').setRequired(true)))
    .addSubcommand((sub) =>
      sub.setName('resetar').setDescription('Volta todas as configurações do servidor ao padrão')
        .addBooleanOption((o) => o.setName('confirmar').setDescription('Marque para confirmar').setRequired(true)))
    .setDefaultMemberPermissions(FLAGS.Administrator)
    .setDMPermission(false),

  async execute(context, interaction) {
    const { config, store } = context;
    const guild = interaction.guild;
    const data = store.get(guild.id);
    const settings = data.settings;
    const sub = interaction.options.getSubcommand();
    const group = interaction.options.getSubcommandGroup(false);
    const save = () => store.save(guild.id);
    const ok = (title, description) => interaction.reply({
      embeds: [successEmbed(title, description, config.successColor)],
      flags: 64,
    });

    // ------------------------------------------------------------- castigos
    if (group === 'castigos') {
      if (sub === 'listar') {
        return interaction.reply({ embeds: [tierText(settings.moderation.tiers, config.color)], flags: 64 });
      }
      if (sub === 'limpar') {
        settings.moderation.tiers = [];
        save();
        return ok('Castigos removidos', 'Nenhuma punição automática será aplicada por strikes.');
      }
      const strikes = interaction.options.getInteger('strikes', true);

      if (sub === 'remover') {
        const before = settings.moderation.tiers.length;
        settings.moderation.tiers = settings.moderation.tiers.filter((t) => Number(t.strikes) !== strikes);
        if (settings.moderation.tiers.length === before) {
          return interaction.reply({ embeds: [errorEmbed('Não encontrado', `Não existe castigo para ${strikes} strikes.`)], flags: 64 });
        }
        save();
        return ok('Castigo removido', `O limite de **${strikes} strikes** foi removido.`);
      }

      // adicionar
      const action = interaction.options.getString('acao', true);
      const duration = interaction.options.getString('duracao');
      const reason = interaction.options.getString('motivo') || 'Acúmulo de advertências';

      if (action === 'mute' && !duration) {
        return interaction.reply({ embeds: [errorEmbed('Duração obrigatória', 'Para silenciar, informe `duracao` (ex: `1h`).')], flags: 64 });
      }
      if (duration && parseDuration(duration) === 0) {
        return interaction.reply({ embeds: [errorEmbed('Duração inválida', 'Use `30m`, `1h`, `1d`...')], flags: 64 });
      }

      settings.moderation.tiers = settings.moderation.tiers.filter((t) => Number(t.strikes) !== strikes);
      settings.moderation.tiers.push({
        strikes,
        action,
        duration: action === 'mute' ? duration : null,
        reason,
      });
      save();
      return ok('Castigo salvo', `${strikes} strikes → **${action}**${action === 'mute' ? ` por ${formatDuration(parseDuration(duration))}` : ''}.`);
    }

    // ------------------------------------------------------------------ ver
    if (sub === 'ver') {
      const mod = settings.moderation;
      const logs = settings.logs;
      const automod = settings.automod;
      const channels = [
        logs.channelId ? `<#${logs.channelId}>` : 'desativado',
        logs.memberChannelId ? `<#${logs.memberChannelId}>` : 'mesmo canal',
      ];
      return interaction.reply({
        embeds: [
          baseEmbed(config.color)
            .setTitle(`Configuração — ${guild.name}`)
            .addFields(
              { name: 'Logs', value: `Ações: ${channels[0]}\nMembros: ${channels[1]}`, inline: true },
              { name: 'Automod', value: automod.enabled ? '🟢 ativo' : '🔴 desativado', inline: true },
              { name: 'DM ao punir', value: mod.dmOnPunish ? 'sim' : 'não', inline: true },
              { name: 'Expiração de strikes', value: mod.strikeDecayDays ? `${mod.strikeDecayDays} dias` : 'nunca', inline: true },
              { name: 'Castigos', value: `${mod.tiers.length} limite(s) — veja /config castigos listar`, inline: true },
              { name: 'Palavras filtradas', value: `${automod.words.list.length}`, inline: true },
              { name: 'Ignorados', value: `${automod.ignoredChannels.length} canal(is) · ${automod.ignoredRoles.length} cargo(s) · ${automod.ignoredUsers.length} usuário(s)` },
              { name: 'Casos registrados', value: `${data.cases.length}`, inline: true },
            ),
        ],
        flags: 64,
      });
    }

    // ----------------------------------------------------------------- logs
    if (sub === 'logs') {
      const channel = interaction.options.getChannel('canal');
      const memberChannel = interaction.options.getChannel('canal_membros');
      const disable = interaction.options.getBoolean('desativar');

      if (disable) {
        settings.logs.channelId = null;
        settings.logs.memberChannelId = null;
        settings.logs.members = false;
        save();
        return ok('Logs desativados', 'Nenhuma ação será registrada em canais.');
      }
      if (!channel && !memberChannel) {
        return interaction.reply({
          embeds: [errorEmbed('Nada para alterar', 'Informe `canal` ou `canal_membros`.')],
          flags: 64,
        });
      }
      if (channel) settings.logs.channelId = channel.id;
      if (memberChannel) settings.logs.memberChannelId = memberChannel.id;
      save();
      return ok(
        'Logs atualizados',
        [
          channel ? `Ações de moderação: <#${channel.id}>` : null,
          memberChannel ? `Entradas/saídas: <#${memberChannel.id}>` : null,
        ].filter(Boolean).join('\n'),
      );
    }

    // -------------------------------------------------------------- ignorar
    if (sub === 'ignorar') {
      const action = interaction.options.getString('acao', true);
      const channel = interaction.options.getChannel('canal');
      const role = interaction.options.getRole('cargo');
      const user = interaction.options.getUser('usuario');
      const automod = settings.automod;

      const entries = [
        channel && { list: 'ignoredChannels', id: channel.id, label: `<#${channel.id}>` },
        role && { list: 'ignoredRoles', id: role.id, label: `@${role.name}` },
        user && { list: 'ignoredUsers', id: user.id, label: user.tag },
      ].filter(Boolean);

      if (action === 'list') {
        const format = (ids, prefix) => (ids.length ? ids.map((id) => prefix(id)).join(', ') : 'nenhum');
        return interaction.reply({
          embeds: [
            baseEmbed(config.color)
              .setTitle('Ignorados pelo automod')
              .addFields(
                { name: 'Canais', value: format(automod.ignoredChannels, (id) => `<#${id}>`) },
                { name: 'Cargos', value: format(automod.ignoredRoles, (id) => `<@&${id}>`) },
                { name: 'Usuários', value: format(automod.ignoredUsers, (id) => `<@${id}>`) },
              ),
          ],
          flags: 64,
        });
      }

      if (!entries.length) {
        return interaction.reply({
          embeds: [errorEmbed('Escolha um alvo', 'Informe `canal`, `cargo` ou `usuario`.')],
          flags: 64,
        });
      }

      const changed = [];
      for (const entry of entries) {
        const list = automod[entry.list];
        if (action === 'add') {
          if (!list.includes(entry.id)) {
            list.push(entry.id);
            changed.push(entry.label);
          }
        } else {
          const index = list.indexOf(entry.id);
          if (index !== -1) {
            list.splice(index, 1);
            changed.push(entry.label);
          }
        }
      }
      save();
      if (!changed.length) {
        return interaction.reply({
          embeds: [errorEmbed('Sem alterações', action === 'add' ? 'Já estava na lista.' : 'Não estava na lista.')],
          flags: 64,
        });
      }
      return ok(
        action === 'add' ? 'Adicionado aos ignorados' : 'Removido dos ignorados',
        changed.join(', '),
      );
    }

    // ------------------------------------------------------------- expiração
    if (sub === 'expiracao') {
      const days = interaction.options.getInteger('dias', true);
      settings.moderation.strikeDecayDays = days;
      save();
      return ok(
        'Expiração atualizada',
        days ? `Strikes expiram após **${days}** dia(s).` : 'Strikes nunca expiram automaticamente.',
      );
    }

    // -------------------------------------------------------------------- dm
    if (sub === 'dm') {
      const active = interaction.options.getBoolean('ativo', true);
      settings.moderation.dmOnPunish = active;
      save();
      return ok('Preferência salva', active ? 'Vou avisar por DM ao punir.' : 'Não vou enviar DM ao punir.');
    }

    // --------------------------------------------------------------- resetar
    if (sub === 'resetar') {
      const confirm = interaction.options.getBoolean('confirmar', true);
      if (!confirm) {
        return interaction.reply({ embeds: [errorEmbed('Cancelado', 'Marque `confirmar` para resetar.')], flags: 64 });
      }
      data.settings = clone(DEFAULT_SETTINGS);
      save();
      return ok('Configurações restauradas', 'Tudo voltou ao padrão. Os casos e strikes foram mantidos.');
    }

    return interaction.reply({ embeds: [errorEmbed('Comando não reconhecido', 'Tente `/config ver`.')], flags: 64 });
  },
};
