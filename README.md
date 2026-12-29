# Bot de moderação (Discord)

Bot completo de moderação para Discord, em Node.js com `discord.js` v14:

- **Punições**: `/warn`, `/mute`, `/unmute`, `/kick`, `/ban`, `/unban`
- **Strikes progressivos**: ao acumular advertências o bot aplica punições automáticas
  (ex.: 3 strikes → 1h de mute, 7 → kick, 10 → ban), com expiração configurável
- **Casos e histórico**: todo comando gera um caso numerado, consultável em `/caso`
  e `/historico`, com logs em canal de auditoria
- **Automod**: filtro de palavras, anti-convite/anti-link, anti-flood, anti-menção em
  massa, anti-CAPS e mensagens repetidas
- **Ferramentas de canal**: `/purge` (com filtros), `/slowmode`, `/lock`, `/unlock`
- **Painel de configuração**: `/automod` e `/config`, tudo salvo por servidor
- **Aviso por DM** ao punir, log de entradas/saídas de membros

---

## 1. Requisitos

- Node.js **18 ou superior**
- Uma aplicação no [Discord Developer Portal](https://discord.com/developers/applications)

## 2. Criar a aplicação e o bot

1. Acesse o Developer Portal → **New Application** → dê um nome.
2. Aba **Bot** → **Reset Token** → copie o token (aparece uma única vez).
3. Ainda em **Bot**, ative os *Privileged Gateway Intents*:
   - ✅ **Message Content Intent** (necessário para o automod)
   - ✅ **Server Members Intent** (necessário para membros/logs)
4. Aba **OAuth2 → General**, copie o **Application ID**.
5. Aba **OAuth2 → URL Generator**, marque:
   - Scopes: `bot` + `applications.commands`
   - Bot Permissions: `View Channels`, `Send Messages`, `Embed Links`,
     `Read Message History`, `Manage Messages`, `Manage Channels`,
     `Kick Members`, `Ban Members`, `Moderate Members`
6. Copie a URL gerada e convide o bot no seu servidor.

> O cargo do bot precisa ficar **acima** dos cargos dos membros que ele vai moderar.

## 3. Instalar

```bash
npm install
cp config.example.json config.json
```

Edite o `config.json`:

```json
{
  "token": "SEU_TOKEN",
  "clientId": "ID_DA_APLICACAO",
  "guildId": "ID_DO_SERVIDOR",
  "autoDeploy": true
}
```

| Campo | O que é |
|---|---|
| `token` | Token do bot (nunca compartilhe nem comite) |
| `clientId` | Application ID |
| `guildId` | Opcional. Se preenchido, os comandos aparecem **na hora** só nesse servidor. Vazio = global (pode levar até 1h) |
| `autoDeploy` | Registra os comandos automaticamente ao iniciar (padrão `true`) |
| `color`, `errorColor`, `successColor`, `warnColor` | Cores dos embeds |
| `presence` | Texto do status ("assistindo ...") |

O `config.json` já está no `.gitignore`. Em hospedagens, também dá para usar as
variáveis `DISCORD_TOKEN`, `DISCORD_CLIENT_ID` e `DISCORD_GUILD_ID`.

## 4. Rodar

```bash
npm start
```

Ao iniciar, o bot registra os comandos de barra e já começa a moderar. No Discord,
digite `/ajuda` para ver a lista.

Comandos úteis de manutenção:

```bash
npm run check           # valida comandos, limites da API e lógica do automod
npm run deploy          # registra os comandos manualmente
npm run deploy -- --force  # força o reenvio
```

---

## Comandos

| Comando | Permissão necessária | O que faz |
|---|---|---|
| `/warn usuario motivo` | Moderar Membros | Adverte, cria caso e conta strike |
| `/mute usuario duracao motivo` | Moderar Membros | Timeout de 1s a 28 dias |
| `/unmute usuario` | Moderar Membros | Remove o timeout |
| `/kick usuario motivo` | Expulsar Membros | Expulsa |
| `/ban usuario motivo [apagar_mensagens]` | Banir Membros | Bane (funciona por ID, mesmo fora do servidor) |
| `/unban id` | Banir Membros | Remove banimento |
| `/historico usuario` | Moderar Membros | Strikes + casos recentes |
| `/strikes ver\|adicionar\|remover\|resetar` | Moderar Membros | Gerencia strikes |
| `/caso ver\|listar\|remover` | Moderar Membros | Consulta o histórico |
| `/purge quantidade [usuario] [contem] [canal]` | Gerenciar Mensagens | Apaga mensagens |
| `/slowmode segundos [canal]` | Gerenciar Canais | Modo lento |
| `/lock`, `/unlock` | Gerenciar Canais | Tranca/destranca o canal |
| `/automod ...` | Gerenciar Servidor | Configura os filtros |
| `/config ...` | Administrador | Logs, castigos, expiração, ignorados |
| `/ajuda` | — | Lista os comandos |

### `/automod`

```
/automod status
/automod ativar | /automod desativar
/automod palavras listar | adicionar | remover | limpar | punicao
/automod links listar | configurar | permitir | bloquear
/automod flood      ativo, mensagens, segundos, acao, duracao
/automod mencoes    ativo, maximo, acao, duracao
/automod caps       ativo, minimo, porcentagem
/automod duplicadas ativo, maximo, segundos
```

Ações possíveis: `Apagar mensagem` (delete) ou `Apagar + timeout`.

O filtro de palavras ignora acentos, maiúsculas, leetspeak básico (`1d10t4`) e
letras repetidas (`idiiiota`).

### `/config`

```
/config ver
/config logs canal:#logs canal_membros:#entradas
/config logs desativar:true
/config castigos listar | adicionar | remover | limpar
/config ignorar acao:<adicionar|remover|listar> canal/cargo/usuario
/config expiracao dias:30      # 0 = strikes nunca expiram
/config dm ativo:true          # avisar por DM ao punir
/config resetar confirmar:true
```

Exemplo de castigos progressivos (padrão):

| Strikes | Punição |
|---|---|
| 3 | mute de 1h |
| 5 | mute de 1 dia |
| 7 | kick |
| 10 | ban de 7 dias |

Cada limite é aplicado **uma vez** por usuário; depois de kick/ban os strikes são zerados.

---

## Estrutura

```
bot.js                    # ponto de entrada: client, carregamento, shutdown
config.example.json       # modelo de configuração (copie para config.json)
src/
  config.js               # leitura/validação do config.json + padrões do servidor
  store.js                # persistência em JSON (data/guilds/<id>.json)
  lib/
    utils.js              # duração, embeds, hierarquia, normalização de texto
    moderation.js         # aplicar punição, casos, strikes progressivos
    automod.js            # detecção e punição dos filtros
    logger.js             # logs de auditoria
    target.js             # validação de alvo/permissões dos comandos
    channelLock.js        # lock/unlock de canal
    deploy.js             # registro dos comandos de barra
  commands/               # 16 comandos
  events/                 # ready, interactionCreate, messageCreate, membros
scripts/
  check.js                # validação sem conectar no Discord
  deploy-commands.js      # registro manual dos comandos
data/guilds/<id>.json     # configurações, casos e strikes (ignorado pelo git)
```

## Cuidados

- **Nunca comite o `config.json`** — ele tem o token. Se vazar, resete o token.
- O bot nunca pune o dono do servidor, a si mesmo, e respeita a hierarquia de cargos.
- Administradores e o dono do servidor são **isentos** do automod.
- Canais/cargos/usuários podem ser ignorados com `/config ignorar`.
- Mensagens com mais de 14 dias não podem ser apagadas em massa pelo Discord;
  `/purge` apaga essas individualmente (quando possível).
- Os dados ficam em `data/` — faça backup dessa pasta se quiser manter o histórico.

## Hospedagem

```bash
npm install -g pm2
pm2 start bot.js --name mod-bot
pm2 save && pm2 startup
```

O processo trata `SIGINT`/`SIGTERM` salvando os dados antes de sair.
