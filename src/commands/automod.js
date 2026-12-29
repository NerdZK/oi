'use strict';

const { SlashCommandBuilder } = require('discord.js');
const {
  baseEmbed,
  successEmbed,
  errorEmbed,
  parseDuration,
  formatDuration,
  truncate,
} = require('../lib/utils');
const { FLAGS } = require('../lib/target');

const ACTIONS = [
  { name: 'Apagar mensagem', value: 'delete' },
  { name: 'Apagar + timeout', value: 'timeout' },
];

/** Liga/desliga todos os filtros de uma vez. */
function setAll(automod, enabled) {
  automod.enabled = enabled;
  for (const key of ['words', 'links', 'flood', 'mentions', 'caps', 'duplicates']) {
    if (automod[key]) automod[key].enabled = enabled;
  }
}

function statusEmbed(settings, color) {
  const automod = settings.automod;
  const mark = (value) => (value ? '🟢' : '🔴');
  const words = automod.words;
  const links = automod.links;
  const flood = automod.flood;
  const mentions = automod.mentions;
  const caps = automod.caps;
  const duplicates = automod.duplicates;

  return baseEmbed(color)
    .setTitle('Automod')
    .setDescription(automod.enabled ? '**Status geral:** 🟢 ativo' : '**Status geral:** 🔴 desativado')
    .addFields(
      {
        name: `${mark(words.enabled)} Palavras`,
        value: `${words.list.length} palavra(s) na lista · ação: ${words.action}${words.strike ? ' + strike' : ''}`,
        inline: true,
      },
      {
        name: `${mark(links.enabled)} Links`,
        value: `convites: ${links.blockInvites ? 'bloqueados' : 'liberados'} · todos os links: ${links.blockAll ? 'bloqueados' : 'liberados'}${links.strike ? '\nstrike: sim' : ''}`,
        inline: true,
      },
      {
        name: `${mark(flood.enabled)} Flood`,
        value: `> ${flood.messages} msgs em ${flood.seconds}s → ${flood.action}${flood.action === 'timeout' ? ` (${flood.duration})` : ''}`,
        inline: true,
      },
      {
        name: `${mark(mentions.enabled)} Menções`,
        value: `> ${mentions.max} menções → ${mentions.action}${mentions.action === 'timeout' ? ` (${mentions.duration})` : ''}`,
        inline: true,
      },
      {
        name: `${mark(caps.enabled)} Caps`,
        value: `≥ ${caps.percent}% maiúsculas e ${caps.minLength}+ letras → ${caps.action}`,
        inline: true,
      },
      {
        name: `${mark(duplicates.enabled)} Repetidas`,
        value: `${duplicates.max}+ iguais em ${duplicates.seconds}s → ${duplicates.action}`,
        inline: true,
      },
      {
        name: 'Ignorados',
        value: `${automod.ignoredChannels.length} canal(is) · ${automod.ignoredRoles.length} cargo(s) · ${automod.ignoredUsers.length} usuário(s)`,
      },
      {
        name: 'Dicas',
        value: '`/automod palavras adicionar` · `/automod flood configurar` · `/config ignorar`',
      },
    );
}

module.exports = {
  category: 'configuração',
  data: new SlashCommandBuilder()
    .setName('automod')
    .setDescription('Configura o automod do servidor.')
    .addSubcommand((sub) => sub.setName('status').setDescription('Mostra a configuração atual do automod'))
    .addSubcommand((sub) => sub.setName('ativar').setDescription('Liga o automod e todos os filtros'))
    .addSubcommand((sub) => sub.setName('desativar').setDescription('Desliga o automod'))
    .addSubcommandGroup((group) =>
      group.setName('palavras').setDescription('Filtro de palavras proibidas')
        .addSubcommand((sub) => sub.setName('listar').setDescription('Lista as palavras cadastradas'))
        .addSubcommand((sub) =>
          sub.setName('adicionar').setDescription('Adiciona uma palavra à lista')
            .addStringOption((o) => o.setName('palavra').setDescription('Palavra ou expressão').setRequired(true).setMaxLength(60)))
        .addSubcommand((sub) =>
          sub.setName('remover').setDescription('Remove uma palavra da lista')
            .addStringOption((o) => o.setName('palavra').setDescription('Palavra cadastrada').setRequired(true).setMaxLength(60)
              .setAutocomplete(true)))
        .addSubcommand((sub) => sub.setName('limpar').setDescription('Esvazia a lista de palavras'))
        .addSubcommand((sub) =>
          sub.setName('punicao').setDescription('Define a punição do filtro de palavras')
            .addStringOption((o) => o.setName('acao').setDescription('Ação').addChoices(...ACTIONS))
            .addStringOption((o) => o.setName('duracao').setDescription('Duração do timeout (ex: 10m)'))
            .addBooleanOption((o) => o.setName('strike').setDescription('Contar strike?')))
    )
    .addSubcommandGroup((group) =>
      group.setName('links').setDescription('Filtro de links e convites')
        .addSubcommand((sub) => sub.setName('listar').setDescription('Mostra domínios permitidos'))
        .addSubcommand((sub) =>
          sub.setName('configurar').setDescription('Ajusta o filtro de links')
            .addBooleanOption((o) => o.setName('bloquear_convites').setDescription('Bloquear convites discord.gg'))
            .addBooleanOption((o) => o.setName('bloquear_todos').setDescription('Bloquear qualquer link fora da lista'))
            .addStringOption((o) => o.setName('acao').setDescription('Ação').addChoices(...ACTIONS))
            .addStringOption((o) => o.setName('duracao').setDescription('Duração do timeout (ex: 10m)'))
            .addBooleanOption((o) => o.setName('strike').setDescription('Contar strike?')))
        .addSubcommand((sub) =>
          sub.setName('permitir').setDescription('Adiciona um domínio à lista de permitidos')
            .addStringOption((o) => o.setName('dominio').setDescription('Ex: youtube.com').setRequired(true).setMaxLength(100)))
        .addSubcommand((sub) =>
          sub.setName('bloquear').setDescription('Remove um domínio da lista de permitidos')
            .addStringOption((o) => o.setName('dominio').setDescription('Ex: youtube.com').setRequired(true).setMaxLength(100)))
    )
    .addSubcommand((sub) =>
      sub.setName('flood').setDescription('Ajusta o anti-flood')
        .addBooleanOption((o) => o.setName('ativo').setDescription('Ligar/desligar'))
        .addIntegerOption((o) => o.setName('mensagens').setDescription('Mensagens permitidas na janela').setMinValue(2).setMaxValue(30))
        .addIntegerOption((o) => o.setName('segundos').setDescription('Tamanho da janela em segundos').setMinValue(2).setMaxValue(120))
        .addStringOption((o) => o.setName('acao').setDescription('Ação').addChoices(...ACTIONS))
        .addStringOption((o) => o.setName('duracao').setDescription('Duração do timeout (ex: 5m)')))
    .addSubcommand((sub) =>
      sub.setName('mencoes').setDescription('Ajusta o anti-menção em massa')
        .addBooleanOption((o) => o.setName('ativo').setDescription('Ligar/desligar'))
        .addIntegerOption((o) => o.setName('maximo').setDescription('Máximo de menções por mensagem').setMinValue(1).setMaxValue(30))
        .addStringOption((o) => o.setName('acao').setDescription('Ação').addChoices(...ACTIONS))
        .addStringOption((o) => o.setName('duracao').setDescription('Duração do timeout (ex: 10m)')))
    .addSubcommand((sub) =>
      sub.setName('caps').setDescription('Ajusta o anti-CAPS')
        .addBooleanOption((o) => o.setName('ativo').setDescription('Ligar/desligar'))
        .addIntegerOption((o) => o.setName('minimo').setDescription('Mínimo de letras para checar').setMinValue(5).setMaxValue(100))
        .addIntegerOption((o) => o.setName('porcentagem').setDescription('% de maiúsculas para punir').setMinValue(30).setMaxValue(100)))
    .addSubcommand((sub) =>
      sub.setName('duplicadas').setDescription('Ajusta o filtro de mensagens repetidas')
        .addBooleanOption((o) => o.setName('ativo').setDescription('Ligar/desligar'))
        .addIntegerOption((o) => o.setName('maximo').setDescription('Mensagens iguais para punir').setMinValue(2).setMaxValue(10))
        .addIntegerOption((o) => o.setName('segundos').setDescription('Janela em segundos').setMinValue(5).setMaxValue(300)))
    .setDefaultMemberPermissions(FLAGS.ManageGuild)
    .setDMPermission(false),

  async execute(context, interaction) {
    const { config, store } = context;
    const guild = interaction.guild;
    const settings = store.settings(guild.id);
    const automod = settings.automod;
    const group = interaction.options.getSubcommandGroup(false);
    const sub = interaction.options.getSubcommand();

    const save = () => store.save(guild.id);
    const ok = (title, description) => interaction.reply({
      embeds: [successEmbed(title, description, config.successColor)],
      flags: 64,
    });

    // ---------------------------------------------------------- grupos
    if (group === 'palavras') {
      if (sub === 'listar') {
        return interaction.reply({
          embeds: [
            baseEmbed(config.color)
              .setTitle('Palavras filtradas')
              .setDescription(
                automod.words.list.length
                  ? automod.words.list.map((w) => `\`${w}\``).join(', ')
                  : 'A lista está vazia.',
              )
              .setFooter({ text: `${automod.words.list.length} palavra(s)` }),
          ],
          flags: 64,
        });
      }
      if (sub === 'adicionar') {
        const word = interaction.options.getString('palavra', true).trim().toLowerCase();
        if (automod.words.list.includes(word)) {
          return interaction.reply({ embeds: [errorEmbed('Já existe', `\`${word}\` já está na lista.`)], flags: 64 });
        }
        automod.words.list.push(word);
        save();
        return ok('Palavra adicionada', `\`${word}\` agora é filtrada.`);
      }
      if (sub === 'remover') {
        const word = interaction.options.getString('palavra', true).trim().toLowerCase();
        const index = automod.words.list.indexOf(word);
        if (index === -1) {
          return interaction.reply({ embeds: [errorEmbed('Não encontrada', `\`${word}\` não está na lista.`)], flags: 64 });
        }
        automod.words.list.splice(index, 1);
        save();
        return ok('Palavra removida', `\`${word}\` não é mais filtrada.`);
      }
      if (sub === 'limpar') {
        automod.words.list = [];
        save();
        return ok('Lista limpa', 'Todas as palavras foram removidas.');
      }
      // punicao
      const action = interaction.options.getString('acao');
      const duration = interaction.options.getString('duracao');
      const strike = interaction.options.getBoolean('strike');
      if (action) automod.words.action = action;
      if (duration) {
        if (parseDuration(duration) === 0) {
          return interaction.reply({ embeds: [errorEmbed('Duração inválida', 'Use `10m`, `1h`, `1d`...')], flags: 64 });
        }
        automod.words.duration = duration;
      }
      if (strike !== null) automod.words.strike = strike;
      save();
      return ok('Punição atualizada', `Ação: **${automod.words.action}** · timeout: ${automod.words.duration} · strike: ${automod.words.strike ? 'sim' : 'não'}`);
    }

    if (group === 'links') {
      if (sub === 'listar') {
        return interaction.reply({
          embeds: [
            baseEmbed(config.color)
              .setTitle('Domínios permitidos')
              .setDescription(
                automod.links.allowlist.length
                  ? automod.links.allowlist.map((d) => `\`${d}\``).join(', ')
                  : 'Nenhum domínio liberado.',
              )
              .addFields(
                { name: 'Convites', value: automod.links.blockInvites ? 'bloqueados' : 'liberados', inline: true },
                { name: 'Links desconhecidos', value: automod.links.blockAll ? 'bloqueados' : 'liberados', inline: true },
              ),
          ],
          flags: 64,
        });
      }
      if (sub === 'permitir' || sub === 'bloquear') {
        const domain = interaction.options.getString('dominio', true)
          .toLowerCase()
          .replace(/^https?:\/\//, '')
          .replace(/^www\./, '')
          .replace(/\/.*$/, '');
        if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain)) {
          return interaction.reply({ embeds: [errorEmbed('Domínio inválido', 'Use algo como `youtube.com`.')], flags: 64 });
        }
        const exists = automod.links.allowlist.includes(domain);
        if (sub === 'permitir') {
          if (exists) return ok('Já permitido', `\`${domain}\` já está na lista.`);
          automod.links.allowlist.push(domain);
          save();
          return ok('Domínio permitido', `\`${domain}\` não será mais removido.`);
        }
        if (!exists) return ok('Já bloqueado', `\`${domain}\` não está na lista de permitidos.`);
        automod.links.allowlist.splice(automod.links.allowlist.indexOf(domain), 1);
        save();
        return ok('Domínio bloqueado', `\`${domain}\` saiu da lista de permitidos.`);
      }
      // configurar
      const invites = interaction.options.getBoolean('bloquear_convites');
      const all = interaction.options.getBoolean('bloquear_todos');
      const action = interaction.options.getString('acao');
      const duration = interaction.options.getString('duracao');
      const strike = interaction.options.getBoolean('strike');
      if (invites !== null) automod.links.blockInvites = invites;
      if (all !== null) automod.links.blockAll = all;
      if (action) automod.links.action = action;
      if (duration) {
        if (parseDuration(duration) === 0) {
          return interaction.reply({ embeds: [errorEmbed('Duração inválida', 'Use `10m`, `1h`, `1d`...')], flags: 64 });
        }
        automod.links.duration = duration;
      }
      if (strike !== null) automod.links.strike = strike;
      save();
      return ok(
        'Filtro de links atualizado',
        `Convites: ${automod.links.blockInvites ? 'bloqueados' : 'liberados'} · links desconhecidos: ${automod.links.blockAll ? 'bloqueados' : 'liberados'} · ação: ${automod.links.action}`,
      );
    }

    // -------------------------------------------------------- simples
    if (sub === 'status') {
      return interaction.reply({ embeds: [statusEmbed(settings, config.color)], flags: 64 });
    }
    if (sub === 'ativar') {
      setAll(automod, true);
      save();
      return ok('Automod ativado', 'Todos os filtros estão ativos.');
    }
    if (sub === 'desativar') {
      automod.enabled = false;
      for (const key of ['words', 'links', 'flood', 'mentions', 'caps', 'duplicates']) automod[key].enabled = false;
      save();
      return ok('Automod desativado', 'Nenhum filtro vai agir até ser reativado.');
    }

    if (sub === 'flood') {
      const active = interaction.options.getBoolean('ativo');
      const messages = interaction.options.getInteger('mensagens');
      const seconds = interaction.options.getInteger('segundos');
      const action = interaction.options.getString('acao');
      const duration = interaction.options.getString('duracao');
      if (active !== null) automod.flood.enabled = active;
      if (messages !== null) automod.flood.messages = messages;
      if (seconds !== null) automod.flood.seconds = seconds;
      if (action) automod.flood.action = action;
      if (duration) {
        if (parseDuration(duration) === 0) {
          return interaction.reply({ embeds: [errorEmbed('Duração inválida', 'Use `5m`, `1h`...')], flags: 64 });
        }
        automod.flood.duration = duration;
      }
      save();
      return ok('Anti-flood atualizado', `> ${automod.flood.messages} msgs em ${automod.flood.seconds}s → **${automod.flood.action}**${automod.flood.action === 'timeout' ? ` por ${formatDuration(parseDuration(automod.flood.duration))}` : ''}`);
    }

    if (sub === 'mencoes') {
      const active = interaction.options.getBoolean('ativo');
      const max = interaction.options.getInteger('maximo');
      const action = interaction.options.getString('acao');
      const duration = interaction.options.getString('duracao');
      if (active !== null) automod.mentions.enabled = active;
      if (max !== null) automod.mentions.max = max;
      if (action) automod.mentions.action = action;
      if (duration) {
        if (parseDuration(duration) === 0) {
          return interaction.reply({ embeds: [errorEmbed('Duração inválida', 'Use `10m`, `1h`...')], flags: 64 });
        }
        automod.mentions.duration = duration;
      }
      save();
      return ok('Anti-menção atualizado', `Máximo: **${automod.mentions.max}** menções → **${automod.mentions.action}**`);
    }

    if (sub === 'caps') {
      const active = interaction.options.getBoolean('ativo');
      const min = interaction.options.getInteger('minimo');
      const percent = interaction.options.getInteger('porcentagem');
      if (active !== null) automod.caps.enabled = active;
      if (min !== null) automod.caps.minLength = min;
      if (percent !== null) automod.caps.percent = percent;
      save();
      return ok('Anti-CAPS atualizado', `${automod.caps.enabled ? 'Ativo' : 'Desativado'} · mínimo ${automod.caps.minLength} letras · ${automod.caps.percent}%`);
    }

    if (sub === 'duplicadas') {
      const active = interaction.options.getBoolean('ativo');
      const max = interaction.options.getInteger('maximo');
      const seconds = interaction.options.getInteger('segundos');
      if (active !== null) automod.duplicates.enabled = active;
      if (max !== null) automod.duplicates.max = max;
      if (seconds !== null) automod.duplicates.seconds = seconds;
      save();
      return ok('Filtro de repetidas atualizado', `**${automod.duplicates.max}** iguais em ${automod.duplicates.seconds}s`);
    }

    return interaction.reply({ embeds: [errorEmbed('Comando não reconhecido', 'Tente `/automod status`.')], flags: 64 });
  },

  /** Autocomplete da lista de palavras em /automod palavras remover. */
  async autocomplete(context, interaction) {
    const focused = interaction.options.getFocused(true);
    if (focused.name !== 'palavra') return interaction.respond([]);
    const settings = context.store.settings(interaction.guild.id);
    const query = String(focused.value || '').toLowerCase();
    const matches = settings.automod.words.list
      .filter((word) => word.includes(query))
      .slice(0, 25)
      .map((word) => ({ name: truncate(word, 90), value: word }));
    return interaction.respond(matches);
  },
};
