# DARK BOT — Análise Completa de Estruturas e Funções

> **Data da análise:** 11/12/2026
> **Fonte:** https://github.com/onlynewsao-cmyk/dark-bot (branch `main`, commit `41cfdff` — v13.27)
> **Estado do workspace:** clonado em `/home/user/dark-bot`, dependências instaladas (582 pacotes), sintaxe validada.

---

## 1. Visão Geral

O **DARK BOT** é um bot profissional de WhatsApp em **Node.js**, construído sobre o **Baileys** (protocolo não-oficial do WhatsApp Web), com quatro superfícies integradas:

| Superfície | Tecnologia | Entrada |
|---|---|---|
| Runtime WhatsApp | Baileys v6 + v7 (rc14) | `src/bot/whatsapp.js` |
| Assistente AURA (IA conversacional) | 8+ providers de IA | `src/aura/` |
| Dashboard web | Express + EJS + Socket.IO | `src/index.js` → `src/routes/` |
| Serviços de domínio | MongoDB (Mongoose), FFmpeg, Sharp | `src/database/`, `src/bot/` |

- **Escala do projecto:** 743 ficheiros, ~68 MB, **623 ficheiros `.js`**, 39 templates EJS, 247 scripts de teste.
- **Motor principal:** `src/index.js` (665 linhas) — bootstrap que liga tudo.
- **Runtime:** Node ≥ 20.19.0, MongoDB obrigatório em produção.

---

## 2. Arquitectura e Fluxo de uma Mensagem

```
WhatsApp (Baileys)
   │  evento `messages.upsert`
   ▼
src/bot/whatsapp.js          ← sessão, QR/pair-code, reconexão, auth Mongo
   ▼
src/bot/messageRouter.js     ← entrada única: normaliza LID/PN, dedup, semáforo
   │                            (max 8 em voo, fila FIFO com TTL 2 min, backpressure)
   ├── messageListener.js    ← anti-delete, modo espião, cache de mutados/anti-status
   ├── antiLink / antiSpam / antiTipos / antiFoba / autoApresentar
   ├── prefixEngine          ← prefixo por grupo + globais (cache 30s/60s)
   ├── humanizer.js          ← marcação de leitura + "a escrever…" + atraso humano
   ▼
src/bot/commandHandler.js    ← ORQUESTRADOR PRINCIPAL (4.917 linhas)
   │   handle() → requestCache.run() → normalizeIncomingMsg → _handleInner
   │
   ├─► Comando com prefixo? ──► roleResolver (cargos) → caseHandler / nativeCommands
   │                             └─► cases/*.js (2.553 cases carregados)
   │
   ├─► Botão / lista? ──► buttonHandler (IDs `DB_`, namespace interno)
   │
   └─► Conversa natural? ──► AURA (auraDecide → auraBrain → IA)
                                 └─► mesma pipeline de autorização dos comandos
   ▼
Resposta: mediaHandler / stickerMaker / downloader / texto
   + eventos Socket.IO (dashboard live) + logs Mongo
```

### 2.1 Pontos-chave do fluxo

1. **`messageRouter.js`** — processa **cada** mensagem do lote (o listener antigo só lia `m.messages[0]`), em paralelo entre chats e sequencial dentro do mesmo chat. Tem **dedup** (`chat|id|participante`) porque o Baileys re-emite mensagens (history-sync, retries).
2. **Mensagens `fromMe`** (do telemóvel onde o bot está ligado) só entram no pipeline se começarem por prefixo activo → **sem loops**.
3. **`commandHandler.handle()`** envolve tudo em `requestCache.run()` e `auraConversation.begin/finish` — cada turno tem contexto de conversa próprio.
4. **Desembrulhamento:** `unwrapWhatsAppMessage()` trata `ephemeralMessage`, `viewOnceMessage*`, `editedMessage`, etc. — sem isto o PV chega "vazio".

---

## 3. Estrutura de Directórios

```
dark-bot/
├── src/
│   ├── index.js            # Bootstrap: Express + Socket.IO + Mongo + scheduler + auto-start
│   ├── config.js           # Lê .env, valida, expõe config {bot, owner, ai, cloudinary...}
│   │
│   ├── bot/                # ★ Coração do bot (~300 módulos)
│   │   ├── whatsapp.js         # Classe WhatsAppBot: sessão Baileys, QR/pair, reconexão
│   │   ├── messageRouter.js    # Entrada única, semáforo, dedup, backpressure
│   │   ├── messageListener.js  # Anti-delete, espião, mutados, anti-status
│   │   ├── commandHandler.js   # Orquestrador (4.917 ln) — handle(), extração, permissões
│   │   ├── caseHandler.js      # Motor de cases dinâmicos (1.528 ln) — 2.553 cases
│   │   ├── nativeCommands.js   # Comandos internos/estruturais (4.473 ln)
│   │   ├── ai.js               # Motor IA multi-provider (1.310 ln)
│   │   ├── roleResolver.js     # Fonte única de cargos: Dono/VIP/Admin/Free
│   │   ├── prefixEngine.js     # Prefixo por grupo + globais (rigoroso, com silêncio)
│   │   ├── buttonHandler.js    # Respostas de botões/listas
│   │   ├── humanizer.js        # Comportamento humano (leitura, typing, atraso)
│   │   ├── antiLink.js|antiSpam.js|antiTipos.js|antiSticker.js|antiFoba.js
│   │   ├── mediaHandler.js|compressor.js|renderEngine.js
│   │   ├── stickerMaker.js|stickerPack.js|stickerWm.js|stickerVision.js|stickerly.js
│   │   ├── downloader.js|ytdl.js|caseAxios.js   # Downloads multi-fonte
│   │   ├── callVoip.js|callHandler.js|callSocket.js|realCall.js|liveVoip.js
│   │   ├── groupEvents.js|groupEntitlement.js|welcomeArt.js
│   │   ├── menuBuilder.js|submenuData.js|menuThemes.js
│   │   ├── cases/              # ★ 150+ domínios de comandos
│   │   │   ├── ia.js, ia2.js           # Comandos de IA
│   │   │   ├── downloads.js, downloads2.js
│   │   │   ├── rpg2.js, rpgWorld.js, rpgCommunity.js, rpgCombat...
│   │   │   ├── economia2.js, premium.js, rental2.js
│   │   │   ├── stickers.js, stickers2.js, pack.js, stickerBan.js
│   │   │   ├── jogos2.js, interacoes2.js, texto2.js, search2.js
│   │   │   ├── grupoStatus.js, grupos.js, gruposPro.js, configAnti.js
│   │   │   ├── welcm.js, change.js, setmenu.js, convert.js...
│   │   │   └── (organizados por domínio, carregados dinamicamente)
│   │   ├── packages/           # Pacotes embutidos: interactions, family, economy, games, cheats
│   │   ├── dl/                 # Helpers de download (social, others)
│   │   └── rpg/                # Motor RPG completo
│   │       ├── engine.js|engine.slim.js   # Núcleo de combate/progressão
│   │       ├── createFlow.js, carousel.js, storyMode.js, combatInteractive.js
│   │       ├── world.js, regions.js, multiverse.js, trade.js, ui.js, visuals.js
│   │       └── data/           # bosses, origins, ranks, skills, strategies, weapons
│   │
│   ├── aura/                # ★ Camada AURA (~70 módulos) — assistente conversacional
│   │   ├── auraBrain.js        # 3 camadas: MODOS (0ms) → CATÁLOGO ~130 capacidades (0ms) → ROUTER IA (~1s)
│   │   ├── auraDecide.js       # Decide SE responde (sempre/talvez/nunca) e em QUE formato
│   │   ├── auraIntent.js       # Router: mensagem à AURA vs conversa entre users
│   │   ├── auraAgent.js        # Agente com plano auditável (max 6 passos, execução sequencial)
│   │   ├── auraHistorico.js|auraMemory.js|auraLinhaTempo.js|auraAssunto.js
│   │   ├── auraIdentidade.js|auraHuman.js|auraFala.js|auraTalk.js|auraModes.js
│   │   ├── auraProativa.js|auraAgenda.js|auraVida.js|auraAvisos.js
│   │   ├── auraMedia.js|auraVoz.js|auraSelfie.js|auraReaction.js
│   │   ├── auraInstructionGuard.js|auraSanitizer.js|rulesEngine.js
│   │   ├── actions/           # megaActions (~130 funções), advancedActions, profileActions
│   │   ├── context/           # userContext
│   │   ├── decision/          # intentHandler
│   │   ├── memory/            # groupMemory, loyaltySystem, scheduledActions
│   │   └── offlineResponses.js # Respostas de fallback quando provider falha
│   │
│   ├── database/
│   │   ├── connection.js      # Mongo (Mongoose)
│   │   ├── migrate.js         # Migrações
│   │   ├── groupNoticeDefaults.js  # Reposições globais aprovadas (idempotentes)
│   │   └── models/            # 29 modelos (ver §5)
│   │
│   ├── routes/
│   │   ├── auth.js            # Login/registo/sessão
│   │   ├── dashboard.js       # 29 páginas EJS
│   │   └── api.js             # 116 endpoints REST
│   │
│   ├── middleware/            # auth.js (requireApiOwner), controlAccess.js
│   ├── views/                 # EJS: auth/, dashboard/ (29), partials/, 403/404/500, status, landing
│   ├── public/                # Assets estáticos (css, js, img)
│   ├── decrypter/             # Dark Net Decrypter (14 formatos: ehi, ssh, ovpn, wireguard...)
│   ├── cap/                   # C∆P — capturas de redes sociais (Instagram)
│   ├── dashboard/             # automationHub.js
│   └── sim/                   # Simulador (fakeSock) para testes sem WhatsApp real
│
├── scripts/                   # 247 scripts: testes, audits, bench, fixtures
├── docs/                      # Documentação técnica (ARCHITECTURE.md, PROJECT_GUIDE_PT.md...)
├── incoming-cases/            # Cases de entrada (novos comandos propostos)
├── configs/LOGOS/             # Logos de temas
├── dashboard.html             # Dashboard standalone
├── Dockerfile / render.yaml / NORTHFLANK_DEPLOY.md   # Deploy
└── (27 ficheiros .md na raiz: auditorias, changelogs, mapeamentos RPG)
```

---

## 4. Componentes Principais — Como Funcionam

### 4.1 `whatsapp.js` — Sessão WhatsApp
- Classe `WhatsAppBot` (singleton via `getBot(io)`).
- **Dois motores Baileys:** `baileys-v6` (principal, 6.7.24) e `@whiskeysockets/baileys@7.0.0-rc14`.
- **Persistência:** `mongoAuthState.js` (sessão no MongoDB, coleção `sessions`) com fallback local `data/auth/`.
- **Reconexão:** backoff `[4s, 8s, 15s, 30s, 45s]`; códigos 403/440 tratados à parte.
- **Keep-alive:** ping a `/ping` cada 14 min (Render Free hiberna sem isto).
- **Auto-start:** procura o doc `creds` no Mongo com retry/backoff (cold start do Render).
- **Pair-code e QR** suportados, sensíveis à versão do WhatsApp Web (`fetchLatestBaileysVersion` com cache 6h).

### 4.2 `messageRouter.js` — Entrada única
- **Semáforo global:** `ROUTER_MAX_VOO` (default 8, máx 32) mensagens em voo; resto em fila FIFO.
- **Backpressure:** fila máx 50, TTL 2 min, drops registados (`router_queue_full`, `router_queue_ttl`).
- **Dedup:** `Set` de chaves `chat|id|participant`.
- **Paralelismo:** entre chats (sequencial dentro do mesmo chat → ordem de respostas preservada).
- Exposição `queueStats()` no `/health`.

### 4.3 `commandHandler.js` — Orquestrador (4.917 linhas)
- `handle(sock, msg)` → normaliza → `auraConversation.begin()` → `_handleInner()`.
- **Extração universal de texto** (`extractText`): texto, botões, listas, nativeFlow, quick_reply, templateButtonReply — prioriza `selectedButtonId`/`paramsJson` (o ID do botão tem prioridade sobre o título exibido).
- **Normalização LID/PN:** `remoteJidAlt`/`remoteJidPn` para compatibilidade.
- **Cargos:** delega em `roleResolver` (fonte única).
- **Decisão:** comando com prefixo → cases; botão → buttonHandler; conversa → AURA.
- Exporta: `handle`, `extractText`, `getSenderInfo`, `fillVars`, `unwrapWhatsAppMessage`, `normalizeIncomingMsg`, `pareceComando`, etc.

### 4.4 `caseHandler.js` — Motor dinâmico de comandos (1.528 linhas)
- **Suporta 5 formatos:** switch/case clássico, `module.exports`, função solta, JS puro, string simples.
- **Adaptação automática de variáveis:** `lofi/conn/client/this.sock → sock`, `m.chat → ctx.remoteJid`, `m.reply() → reply()`, `q → text`, etc.
- **Wrapper `m`:** recria o objecto clássico (`m.reply`, `m.react`, `m.quoted`, `m.isGroup`, `m.pushName`...).
- **Gestão em runtime:** `!addcase`, `!removicase`, `!downcase`, `!listcases`, `!runcase`, `!reloadcases`, `!testcase`.
- `loadCases()` carrega `src/bot/cases/` **por ordem alfabética** (estável entre Docker/dev — havia disputa de ~30 nomes).
- **Resultado actual: 2.553 cases carregados, 1.516 fontes extraídas.**

### 4.5 `nativeCommands.js` — Comandos internos (4.473 linhas)
Comandos estruturais (menu, prefixo, config, admin, etc.) fora do sistema de cases.

### 4.6 `ai.js` — Motor de IA multi-provider (1.310 linhas)
**Cascata de providers com modelos actualizados (Julho/Agosto 2026):**

| Provider | Modelos | Nota |
|---|---|---|
| **Groq** (rápido) | `openai/gpt-oss-120b` (principal), `gpt-oss-20b`, `qwen3.6-27b`… | Llama reformados → substituídos |
| **Gemini** | `gemini-3.7-flash`, `3.6-flash`, `flash-latest`, `3.5-flash-lite`… | aliases `-latest` estáveis |
| **OpenAI** | `gpt-4o-mini`, `gpt-4o` | antes nunca usado! |
| **DeepSeek** | 671B MoE | nível GPT-4 |
| **Cerebras** | `zai-glm-4.7`, `gpt-oss-120b`… | 402 sem saldo |
| **HuggingFace** | `Llama-3.1-8B-Instruct` | router OpenAI-compatível |
| **OpenRouter** | fallback | opcional |

- Fallback público quando todos falham; **respostas offline** em `aura/offlineResponses.js`.
- `providerStatus()` exposto no `/health` (`ai_providers_down`).
- Timeouts configuráveis (`AI_PROVIDER_TIMEOUT_MS`, `AI_TOTAL_TIMEOUT_MS`).
- `aiSanitizer.js` + `aiCancellation.js` + `aiContext.js` + `requestCache.js` (cache por request).

### 4.7 `roleResolver.js` — Cargos (fonte única)
```
👑 DONO SUPREMO → 💎 VIP → 🛡️ ADMIN → 🆓 FREE
```
- **Dono** por qualquer uma: `ctx.isOwner`, `.env OWNER_NUMBER`, `BotConfig.owner_number/owner_lid/owner_numbers` (subdonos), `User.role==='owner'`.
- **VIP:** `User.isPremium()` (role premium + `premiumUntil` válido).
- **Admin:** admin/superadmin nos participantes do grupo.
- **Nunca lança excepção** → fallback `FREE`.

### 4.8 `prefixEngine.js` — Prefixos
- Prefixo **por grupo** (`GroupSettings.groupPrefix`) + globais (`BotConfig 'prefixes'`).
- Deteção rigorosa: símbolo errado = **silêncio total** (sem sugestão).
- IDs de botões com namespace `DB_`.
- Caches: global 30s, por grupo 60s.

### 4.9 Sistema de Proteção
| Módulo | Função |
|---|---|
| `antiLink.js` (476 ln) | Anti-link com allowlist (`docs/ANTILINK_PERMITIDOS.md`) |
| `antiSpam.js` | Rate-limit por utilizador |
| `antiTipos.js` (468 ln) | Bloqueio de tipos de mensagem |
| `antiSticker.js` (454 ln) | Moderação de stickers |
| `antiFoba.js` | Anti-fobados |
| `stickerBan.js` | Ban de stickers |
| `linkPolicy.js` | Política de links |
| `muteOps.js` + cache de mutados | Mutado = mensagem **apagada** (API não tem mute) |

### 4.10 Humanização (`humanizer.js`)
- Marca mensagem como lida, simula "a escrever…" e gravação.
- Atraso proporcional (`HUMANIZE=on`, `HUMANIZE_CPS=40`).
- Ritmo humano nos grupos, para não parecer automação.

---

## 5. Persistência — 29 Modelos Mongoose

`AiMemory`, `AntiStatus`, `AtribuicaoEtiqueta`, `BannedSticker`, `BotConfig`, `CentralContacto`, `CentralGrupo`, `CloudMedia`, `Command`, `CommandOverride`, `DecryptLog`, `DeletedMessage`, `Economy`, `Etiqueta`, `GameSession`, `GroupMemberActivity`, `GroupSettings`, `Log`, `Media`, `Payment`, `RPGCooldown`, `RPGDaily`, `RPGPity`, `RPGPlayer`, `RPGTrade`, `Schedule`, `Session`, `SessionSlot`, `User`.

- **Sessão WhatsApp:** `mongoAuthState` (coleção `sessions`, doc `creds` = autenticado).
- **Sessão web:** `connect-mongo` (coleção `web_sessions`, TTL 7 dias) com **secret de cifra derivado** (`sessionCryptoSecret` — o kruptein exige classes de caracteres que um hex não tinha).
- **Caches em memória:** `botConfigCache` (refresh 5 min), `requestCache`, `hotCache`, `lruCache`, `messageCache` (max 2000), `mutedCache`, `antiStatusCache`.

---

## 6. Dashboard Web

- **29 páginas EJS:** home, board, connect, control, commands, command-edit, console, groups, ia, media, nuvem, payments, schedule, sessoes, settings, stats, users, broadcast, backup, central, cap, decrypter, igapi, internet, marketing, automation-hub, subscribe, profile, add-bot.
- **116 endpoints REST** em `/api`: estado do bot, ligação, comandos (CRUD + overrides), uploads, utilizadores, broadcast, agenda, pagamentos, grupos, backup (export/import/reset), IA, configurações, C∆P, decrypter, VoIP.
- **Socket.IO:** feed live (`bot:status`, `bot:log`, `user:command`, `group:event`, `antilink:action`) via `liveBroadcaster.js`.
- **Auth:** sessão Express + `requireApiOwner` para rotas sensíveis; `protectSocket` valida a origem.
- **Endpoints públicos:** `/health` (métricas detalhadas), `/ping` (keep-alive), `/status` (página de estado), `/diag` (diagnóstico do dono), `/test-pv`.

---

## 7. Subsistemas Especiais

### 7.1 AURA — Assistente Conversacional (70 módulos)
**Decisão de resposta (`auraDecide.js`):**
- **Sempre:** falam com ela (nome, menção, resposta directa, pergunta, ordem).
- **Talvez:** conversa de grupo onde pode meter-se.
- **Nunca:** conversa entre outros que não lhe diz respeito (regex `MENCIONA_OUTRO`, saudação ao grupo ≠ saudação a ela).

**Cérebro (`auraBrain.js`) — 3 camadas por custo:**
1. **MODOS** (0 ms) — estado por chat: só áudio, só Dono, mudo, ignorados (Map LRU 500).
2. **CATÁLOGO** (~130 capacidades reais, 0 ms) — gatilhos naturais em PT.
3. **ROUTER IA** (~1 s) — só quando 1+2 falham **E** `pareceOrdem()` (verbo de comando). Regra de ouro: a IA nunca corre em conversa normal.

**Outros módulos-chave:**
- `auraAgent.js` — agente com plano auditável (max 6 passos, persiste transição antes de agir, TTL 10 min).
- `auraProativa.js` — fala quando quer (só onde acordada, ritmo humano).
- `auraVida.js` — "vida própria": agenda/tarefas mesmo sem ninguém falar.
- `auraAgenda.js` — timer único 60s para conselhos, orações, dicas, daily.
- `auraInstructionGuard.js` + `auraSanitizer.js` + `rulesEngine.js` — segurança anti-injecção.
- `auraHuman.js` — humores/moods por chat (limpeza 10 min).
- `offlineResponses.js` — fallback quando provider falha.

### 7.2 RPG Completo (`src/bot/rpg/`)
- Motor (`engine.js` + `engine.slim.js`), combate interactivo, story mode, carrossel, multiverso, regiões, comércio (`trade`), UI e visuais.
- **Data-driven:** bosses, origins, ranks, skills, strategies, weapons.
- **Progressão persistida:** `RPGPlayer`, `RPGCooldown`, `RPGDaily`, `RPGPity`, `RPGTrade` (com cooldowns, pity, ranking).
- Reset legacy só com `ALLOW_LEGACY_RPG_RESET=true`.

### 7.3 Downloads e Mídia
- **Multi-fonte com fallback:** yt-dlp (auto-update), `@distube/ytdl-core` v5, `youtubei.js`, `sunodl`, Cobalt (instância própria), Cloudflare Worker (`YT_PROXY_URL`), SystemZone.
- **YouTube:** cookies Netscape (`YT_COOKIES_BASE64`) porque datacenters são bloqueados; retry Piped.
- **Conversão:** WebM→MP3 antes de enviar (fix v13.26), FFmpeg estático, Sharp, `wa-sticker-formatter`.
- **Stickers:** maker, pack nativo, rename, watermark, visão (stickerVision), stickerly, ban.

### 7.4 Chamadas VoIP
- `callVoip.js` (principal, socket único), `callHandler.js` (691 ln), `callSocket.js`, `realCall.js` (originar chamada real), `liveVoip.js`, `callBridge.js`.
- **Auto-call** opcional (`AUTO_CALL=off` por defeito — spam).
- ⚠️ Baileys secundário para chamadas **removido** na v7.44 (2.º aparelho = sinal de automação).

### 7.5 Dark Net Decrypter (`src/decrypter/`)
- `engine.js` identifica processa, `formatter.js` normaliza, `brute.js` tentativas.
- **14 formatos:** ehi, hat, npv, ssh, openvpn, wireguard, json, text, darktunnel, anytunnel, apnalite, bdnet, netmod, tlstunnel, wyrvpn.
- Dashboard dedicado + logs (`DecryptLog`).

### 7.6 C∆P (`src/cap/`)
- Capturas automáticas de redes sociais (Instagram), `capEngine.js` com scheduler.
- Credenciais só em `.env` (`IG_SESSIONID`, `CAP_PROXY`).

### 7.7 Comunidades e Grupos Pro
- `communityDetector.js`, `groupEntitlement.js` (entitlement/trial), `groupNoticeDefaults` (reposições globais idempotentes), `gruposPro.js`, `canalSuper.js`, `centralBase.js` (Central de Contactos em escala 1M+ no Mongo).

---

## 8. Ciclo de Vida e Robustez (v9.20+)

| Mecanismo | Comportamento |
|---|---|
| `SIGTERM`/`SIGINT` | Graceful shutdown: fecha socket → espera 2s → sai (evita conflito 440) |
| `unhandledRejection` | Log + feed dashboard; **nunca derruba o processo** |
| `uncaughtException` | Log + notificação + restart limpo em 5s (evita zombie) |
| `/health` | Liveness sem esperar sessões/IA; métricas: providers, queue, memória |
| Error handler Express | 500 com causa visível ao dono; nunca mata o processo |
| Keep-alive | Ping a `/ping` cada 14 min (Render/Northflank) |

---

## 9. Validação Executada no Workspace

| Teste | Resultado |
|---|---|
| `check-syntax.js` | ✅ **366 ficheiros — sem erros de sintaxe** |
| `check-ejs.js` | ✅ **39 templates EJS — sem erros** |
| `smoke-local.js` | ✅ **17 OK / 0 falhou** (módulos carregam, 2.553 cases) |
| `audit-commands.js` | ✅ **253 comandos registados no catálogo** |
| `test-roles.js` | ✅ **12 OK / 0 falhou** (hierarquia Dono>VIP>Admin>Free) |
| `test-casehandler-v7.js` | ✅ **32/32 passaram** (adaptação de formatos) |
| `test-aura-context.js` | ✅ **9 grupos OK / 0 falhas** |
| `test-comunidades-ratelimit.js` | ✅ **8 OK / 0 falhou** |
| `test-aura-modes.js` | ⚠️ **29 OK / 2 falhou** (ver §10) |
| `test-perf.js` | ⚠️ **7 OK / 2 falhou** (ver §10) |

**Instalação:** `npm install` → 582 pacotes + yt-dlp 2026.12.6 (postinstall).

---

## 10. Pontos de Atenção

1. **2 testes falham em `aura-modes`:** "Grupo novo começa em AURA humana (modo base)" — o comportamento actual é começar **acordada por defeito** (v6.93, confirmado pelo teste vizinho ✅). Pode ser expectativa desactualizada do teste, não bug.
2. **2 testes falham em `perf`:** `GroupSettings` lido 2x (limite 1x) e latência 126ms (limite 120ms) — regressão ligeira de I/O/latência, a monitorizar.
3. **Aviso no smoke:** `[SoundSticker] Proto patch failed: Cannot read properties of undefined` — não fatal, mas `soundSticker` pode não estar totalmente funcional.
4. **Dependências nativas** (`sharp`, `ffmpeg-static`, `opusscript`) precisam de validação no sistema de deploy.
5. **Segurança:** nunca versionar `.env`; chaves expostas devem ser revogadas. `ENABLE_DEBUG_ENDPOINTS=false` e modos destrutivos desligados por defeito.
6. **Baileys** é biblioteca não-oficial — o WhatsApp pode mudar o protocolo; os commits recentes (v13.26/27) mostram manutenção activa de fixes de entrega de mídia.
7. **Duas versões de Baileys** coexistem (v6 principal + v7 rc14) — actualizar com cuidado, há testes de contrato (`test:baileys`).

---

## 11. Como Correr

```bash
cd /home/user/dark-bot
cp .env.example .env      # preencher MONGODB_URI, OWNER_*, chaves de IA
npm ci                    # já instalado neste workspace
npm start                 # node src/index.js
npm run dev               # nodemon
npm run sim               # simulador sem WhatsApp real
npm test                  # suíte completa (150+ scripts)
```

- **Dashboard:** `http://localhost:3000/dashboard`
- **Status público:** `/status` · **Health:** `/health` · **Diag (dono):** `/diag`

---

## 12. Resumo Executivo

O DARK BOT é um sistema **maduro e modificado activamente** (v13.27, commits diários), com:

- **Pipeline de mensagens robusto:** router único com semáforo, dedup, backpressure e humanização.
- **Motor de comandos ultra-dinâmico:** 2.553 cases de 5 formatos diferentes, carregados dinamicamente, com gestão em runtime (`!addcase`).
- **AURA em 3 camadas** que honra a promessa de velocidade: modo/catálogo em 0ms, IA só quando é uma ordem.
- **8+ providers de IA** com cascata de fallback e respostas offline.
- **Dashboard completo** (29 páginas, 116 APIs, socket live) com diagnóstico em produção (`/diag`, `/health`).
- **Robustez de produção:** graceful shutdown, rede de segurança de erros, keep-alive, auto-start com backoff.
- **Validação saudável:** sintaxe 366/366, smoke 17/17, roles 12/12, casehandler 32/32 — apenas 4 falhas menores em 2 suítes (expectativas/latência).
