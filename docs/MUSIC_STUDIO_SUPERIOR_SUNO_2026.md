# DARK BOT — Estratégia DarkMusic Studio (Superar o Suno em 2026)

> Análise técnica e roadmap baseado em benchmarks, APIs e testes reais realizados em **dezembro de 2026**.

---

## 1. Como fazer o DARK BOT superar o Suno v6 (Arquitetura Híbrida)

O Suno v6 é forte em conveniência, mas em **dezembro de 2026** tem limites claros:
- **Sem API pública self-serve** (developer platform apenas em beta por convite).
- **Limites severos de download** (7 vitalícios no Free, 20/mês no Pro, 60/mês no Premier).
- **Fluxo "caixa-preta"**: difícil editar partitura, BPM, tom, ou re-gravar só um verso.

O **DarkMusic Studio** implementado em `src/bot/musicGen.js` + `src/bot/cases/musicGen.js` vence combinando **4 camadas**:

1. **Produtor IA gratuito antes do áudio (`planejarComposicao`)**:
   - Usa as chaves grátis já existentes do bot (`GROQ_API_KEY`, `GEMINI_API_KEY`, `DEEPSEEK_API_KEY`).
   - Converte uma ideia curta em **título + estilo técnico + BPM + tom + tags + letra estruturada (`[Intro]`, `[Verse]`, `[Chorus]`, `[Bridge]`, `[Outro]`) + prompt negativo**.
2. **Roteador Multi-Motor (Grátis + Pago)**:
   - Troca automaticamente entre modelos open-source (sem limite de download!) e APIs comerciais quando configuradas.
   - Permite escolher por comando: `!criar <ideia> --engine=fal_acestep --bpm=112 --dur=90`.
3. **Masterização de Estúdio Local (`ffmpeg`, grátis)**:
   - High-pass 32 Hz, EQ de presença/ar, normalização **EBU R128 (`-14 LUFS`, `-1.0 dBTP`)** e export MP3 **320 kbps** com tags ID3.
4. **Música Editável & Transparência**:
   - Guarda plano de composição e suporta fluxo de partitura/MIDI (`exports/noite-em-luanda.mid`).
   - Mostra sempre qual motor gerou a faixa, o custo estimado e a licença.

---

## 2. Comparativo 2026 — Ferramentas GRÁTIS (Open-Source)

| Modelo | Qualidade / Destaque | Vocais & Idiomas | VRAM (Local) | Licença | Como usar no `dark-bot` |
| --- | --- | --- | --- | --- | --- |
| **YuE2-3B** (m-a-p, set/2026) | **6.96** WildSongBench (best-of-8) / **6.73** std vs **Suno v6 6.56**; gera partitura ABC editável + covers zero-shot | EN, ZH (48 kHz stereo) | ~24 GB oficial | CC BY-NC 4.0 (criadores individuais OK; empresas precisam licença) | `HF_TOKEN` (`yue2_hf`) ou servidor próprio |
| **ACE-Step 1.5 / XL (4B)** | Qualidade entre Suno v4.5 e v5; covers, repaint/edição parcial, stems, LoRA com ~8 faixas | **50+ idiomas (incl. Português!)**, até 10 min | <4 GB (base) / 12–24 GB (XL) | **MIT (comercial totalmente livre)** | `ACESTEP_API_URL` (`acestep_local`) |
| **ACE Music V1 Flash** | #1 no ranking vocal da Artificial Analysis (à frente do Suno v6); streaming + partitura editável | 30 idiomas (incl. PT), até 10 min | ~13 GB disco (GPU local) | Community (demo livre; SaaS exige licença) | `HF_TOKEN` (`acemusic_hf`) |
| **HeartMuLa-oss-3B** | **6.25** SongBench Avg (AudioBox PQ **8.29**); geração ~tempo real | Multilíngue, até 4 min | GPU dedicada | **Apache 2.0 (comercial livre)** | `HF_TOKEN` (`heartmula_hf`) |
| **DiffRhythm 1.2 / 2** | Geração ultrarrápida até 4:45 com letras LRC temporizadas | Multilíngue | ~8 GB (chunked) | **Apache 2.0 (comercial livre)** | HF Space / self-host |

> **Dica de custo $0:** cria uma conta grátis no Hugging Face, gera um `HF_TOKEN` em `huggingface.co/settings/tokens` e adiciona no servidor (`Northflank`/`Render`). Isso desbloqueia imediatamente **ACE Music V1 Flash**, **YuE2-3B** e **HeartMuLa**!

---

## 3. Comparativo 2026 — APIs PAGAS (Melhor Confiabilidade & Resultado Comercial)

| API / Provedor | Preço 2026 | Pontos Fortes | Idiomas / Duração | Env no `dark-bot` |
| --- | --- | --- | --- | --- |
| **fal.ai — ACE-Step 1.5** *(melhor custo-benefício)* | **~$0.0002/seg** (~**$0.036** por 3 min!) | Comercial livre (MIT), rápido, sem GPU própria | 50+ idiomas (incl. PT), até 4–10 min | `FAL_KEY` |
| **Google Lyria 3.5 / 3 Pro** (Gemini API) | **$0.08 / música** (~2 min); Clip 30s **$0.04** | Vocais + letra com `[Verse]`/`[Chorus]`, 44.1 kHz stereo MP3/WAV | Multilíngue (marca SynthID) | `GEMINI_API_KEY` + `MUSIC_ENABLE_LYRIA=true` |
| **Mureka V9.5 API** | **~$0.02 / música** (plano Pro $10/mês) | Suporta **Português**, stems, MIDI e sessão DAW (Premier) | PT, EN, ES, ZH, JA, KO (até 5m30) | `MUREKA_API_KEY` |
| **ElevenLabs Music v2.5** *(melhor controlo de estúdio)* | **$0.15 / min** (~$0.45 / 3 min) | Edição por secção (inpainting), referência de áudio, stems, WAV lossless, direitos p/ Spotify/Apple | Multilíngue (até 5–10 min) | `ELEVENLABS_API_KEY` |
| **Stability Stable Audio 3.0** | **$0.08 / faixa** | Beats, trilhas e loops 100% licenciados | Instrumental (até 6 min) | `STABILITY_API_KEY` |

> **Recomendação prática:**
> - **Para começar grátis hoje:** `GROQ_API_KEY` (letra/plano grátis) + `HF_TOKEN` (ACE Music V1 Flash / YuE2).
> - **Para produção barata em grupos de WhatsApp:** `FAL_KEY` (~$0.036 por música de 3 min — **$5 dá ~138 músicas inteiras!**) ou `GEMINI_API_KEY` + `MUSIC_ENABLE_LYRIA=true` ($0.08/música).
> - **Para qualidade comercial / lançar no Spotify:** **ElevenLabs Music v2.5** (Creator/Pro) ou **ACE-Step 1.5 XL** numa GPU própria (RunPod/Vast.ai RTX 3090 ~$0.20/h = centenas de músicas!).

---

## 4. Porque o download do `!play` NÃO vinha do resultado directo do YouTube (Corrigido!)

Foram identificados **4 bugs reais** em `src/bot/ytdl.js` e `src/bot/systemZeroPlay.js`:

1. **`PIPED_PROXY_HOST` fixo num único domínio (`proxy.piped.private.coffee`)**: as outras 5 instâncias Piped eram sempre rejeitadas antes mesmo de baixar! → **Corrigido** com validação dinâmica segura por instância (`pipedProxyUrl(url, instanceBase)`).
2. **Fallback silencioso para SoundCloud (`scsearch4`)**: nos testes ao vivo, todas as 6 instâncias Piped devolveram `audioStreams: 0` ou erro HTTP `410/502/521`, e as 4 Invidious devolveram `403`. Quando o `yt-dlp` falhava em IP de datacenter, o bot saltava para `scsearch4:<título>`, ignorava faixas com DRM e devolvia **um remix/cover/música diferente disfarçado com o título e capa do YouTube!** → **Corrigido**: `ALLOW_SOUNDCLOUD_FALLBACK` agora é **`false` por omissão**; mesmo se activado, exige match estrito de título + duração (±8 s) e avisa o utilizador com transparência.
3. **Regex bugado em `searchVideo()`**: `[?&v=]([a-zA-Z0-9_-]{11})` era uma classe de caracteres que casava qualquer letra `v`! → **Corrigido** com `extractYoutubeId()`.
4. **Sem pontuação de relevância**: `searchVideo()` e `localYtSearch()` devolviam o primeiro resultado sem priorizar áudio oficial nem penalizar covers/remix/slowed/karaoke/shorts! → **Corrigido** com `scoreVideoMatch()` e `rankVideos()`.

**Ordem corrigida em `getAudioAttempt()`:**
`yt-dlp` (perfis `web`, `android_vr`, `android`, `ios`, `tv_embedded` + suporte a `YT_COOKIES_BASE64` e `YTDLP_PO_TOKEN`) → `@distube/ytdl-core` → `youtubei.js` → `Piped` → `Invidious` → `Loader.to` → *(opcional e estritamente verificado)* `SoundCloud`.

---

## 5. Comando Spotify v2 (`!spotify`, `!sp`, `!spotipreview`)

**Realidade técnica/legal (2026):** os streams completos do Spotify usam DRM (Widevine/Ogg encriptado) — nenhuma API oficial oferece download de música inteira em MP3. Falsificar com YouTube não é "música do Spotify".

**O que foi confirmado AO VIVO e implementado:**
- As páginas públicas de embed (`https://open.spotify.com/embed/track/<id>`, `/album/<id>`, `/playlist/<id>`) devolvem `__NEXT_DATA__` real do Spotify contendo:
  - Título, artistas, duração, data de lançamento, flag explícita, capa em alta resolução (`image-cdn-fa.spotifycdn.com`)
  - **`audioPreview.url` (`https://p.scdn.co/mp3-preview/...`)** — **MP3 real de 30 segundos servido directamente pelo CDN oficial do Spotify** (testado ao vivo: `HTTP 200 OK`, `360 KB`!).
- Novos recursos implementados:
  - Resolução de links curtos oficiais (`spotify.link`, `spoti.fi`)
  - Busca por nome na **Spotify Web API oficial** quando `SPOTIFY_CLIENT_ID` e `SPOTIFY_CLIENT_SECRET` estiverem configurados (inclui álbum e ISRC!)
  - Cartão visual **1200×1200** (`src/bot/spotifyCard.js`) em verde Spotify + marca DARK NET
  - Envio automático da **prévia oficial MP3 de 30s (`p.scdn.co`)** com validação estrita anti-SSRF!
  - Mantida separação total: **zero YouTube, zero SoundCloud, zero scrapers de terceiros.**

---

## 6. Música de demonstração gerada neste workspace

Para provar o pipeline de ponta a ponta **sem depender de chaves pagas**, foi composta, renderizada e masterizada uma faixa original completa:
- **Áudio Master:** `exports/noite-em-luanda-master.mp3` (104.8 s · 320 kbps stereo · `-12.7 LUFS` · `LRA 6.9 LU` · Peak `-0.7 dBFS`)
- **Partitura MIDI editável:** `exports/noite-em-luanda.mid`
- **Plano + Letra PT para motores neurais (YuE2 / ACE-Step / Lyria / ElevenLabs):** `exports/noite-em-luanda-plan.json`
- **Script gerador:** `scripts/compose-noite-em-luanda.py`

> *Transparência:* Trata-se de um **instrumental** produzido localmente com **GeneralUser-GS.sf2 + TinySoundFont + masterização FFmpeg**, porque os Spaces gratuitos ZeroGPU exigem `HF_TOKEN` e as APIs neurais com voz exigem chaves próprias (`FAL_KEY`, `GEMINI_API_KEY`, `ELEVENLABS_API_KEY`). Assim que definires uma dessas variáveis no `dark-bot`, `!criar` gera **músicas completas com voz em português** directamente pelo WhatsApp!
