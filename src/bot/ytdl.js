/**
 * DARK BOT v7.3 — YT Download Engine
 * ─────────────────────────────────────────────────────────────
 * Estratégia multi-fallback (por ordem de prioridade):
 *  1. Piped proxy público verificado (sem chave nem configuração)
 *  2. yt-dlp local
 *  3. @distube/ytdl-core (stream directo)
 *  4. youtubei.js (stream directo)
 *  5. Loader.to (legado)
 * (SystemZone removido — API externa descontinuada)
 *
 * Áudio: baixa M4A/MP4 → extrai MP3 com ffmpeg
 * Vídeo: baixa MP4 directo
 */
'use strict';

const path       = require('path');
const fs         = require('fs');
const os         = require('os');
const { spawnSync } = require('child_process');
// v7.52 TURBO: yt-dlp/ffmpeg assíncronos (o Sync parava todos os chats)
const execFileAsync = require('util').promisify(require('child_process').execFile);
const yts        = require('yt-search');

const MAX_SEC = Number(process.env.MAX_YOUTUBE_SECONDS || 5400);
// Instância Piped testada com transferência completa de MP4 no ambiente do
// bot. Não pede chave, cookie ou variável. Aceitamos estritamente o proxy da
// própria instância para evitar seguir URLs arbitrárias da resposta pública.
// v13.29: ROTAÇÃO DE INSTÂNCIAS — instâncias públicas morrem em dias, por isso
// nunca dependemos de uma só. Ordem testada da mais prometedora à menos.
const PIPED_INSTANCES = [
  'https://api.piped.private.coffee',
  'https://pipedapi.kavin.rocks',
  'https://pipedapi.adminforge.de',
  'https://pipedapi.ducks.party',
  'https://pipedapi.reallyaweso.me',
  'https://pipedapi.leptons.xyz',
];
// Invidious com API aberta (fonte: api.invidious.io/instances.json → api:true).
const INVIDIOUS_INSTANCES = [
  'https://yt.chocolatemoo53.com',
  'https://inv.nadeko.net',
  'https://invidious.tiekoetter.com',
  'https://invidious.nerdvpn.de',
];
const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const PIPED_PROXY_HOST = 'proxy.piped.private.coffee';
const PIPED_MAX_BYTES = 50 * 1024 * 1024;
const videoCompat = require('./videoCompat');

// ═══ VERIFICAÇÃO DE DEPENDÊNCIAS (v12.7) ═══
// Log de saúde no arranque para diagnóstico rápido
function checkDownloadDeps() {
  const deps = {};
  
  // yt-dlp
  try {
    const r = spawnSync('yt-dlp', ['--version'], { timeout: 5000, stdio: 'pipe' });
    deps.ytdlp = r.status === 0 ? `✅ v${String(r.stdout).trim()}` : '❌ Não instalado';
  } catch { deps.ytdlp = '❌ Não encontrado'; }
  
  // ffmpeg
  try {
    const r = spawnSync('ffmpeg', ['-version'], { timeout: 5000, stdio: 'pipe' });
    deps.ffmpeg = r.status === 0 ? '✅ Instalado' : '❌ Não instalado';
  } catch { deps.ffmpeg = '❌ Não encontrado'; }
  
  // ffmpeg-static
  try {
    const st = require('ffmpeg-static');
    deps.ffmpegStatic = st && fs.existsSync(st) ? '✅' : '❌ Binário não existe';
  } catch { deps.ffmpegStatic = '❌ Pacote não instalado'; }
  
  
  console.log('[YTDLP] ═══ Dependências de Download ═══');
  console.log(`[YTDLP] yt-dlp:       ${deps.ytdlp}`);
  console.log(`[YTDLP] ffmpeg:       ${deps.ffmpeg}`);
  console.log(`[YTDLP] ffmpeg-static:${deps.ffmpegStatic}`);
  console.log('[YTDLP] ═══════════════════════════════');
  
  if (deps.ytdlp.startsWith('❌') && deps.ffmpegStatic.startsWith('❌')) {
    console.warn('[YTDLP] ⚠️ NENHUM motor de download disponível!');
    console.warn('[YTDLP] Instale: pip3 install yt-dlp  OU  npm i ffmpeg-static');
  }
  
  return deps;
}

// Executar verificação no arranque
setTimeout(() => checkDownloadDeps(), 2000);

// ─── ffmpeg ──────────────────────────────────────────────────
let _ffmpeg = null;
function ffmpegBin() {
  if (_ffmpeg) return _ffmpeg;
  // O ffmpeg do sistema vem com ffprobe ao lado (o yt-dlp precisa dos dois
  // para converter em MP3). O ffmpeg-static só serve se o binário existir
  // mesmo — se o download do postinstall falhou, o caminho aponta para nada
  // e TODOS os downloads de música falhavam no pós-processamento.
  for (const p of ['/usr/bin/ffmpeg', '/usr/local/bin/ffmpeg']) {
    try { if (fs.existsSync(p) && spawnSync(p, ['-version'], { timeout: 3000, stdio: 'pipe' }).status === 0) { _ffmpeg = p; return p; } } catch {}
  }
  try { const st = require('ffmpeg-static'); if (st && fs.existsSync(st)) { _ffmpeg = st; return st; } } catch {}
  try { if (spawnSync('ffmpeg', ['-version'], { timeout: 3000, stdio: 'pipe' }).status === 0) { _ffmpeg = 'ffmpeg'; return _ffmpeg; } } catch {}
  _ffmpeg = 'ffmpeg'; return _ffmpeg;
}

// ─── yt-dlp ──────────────────────────────────────────────────
let _ytdlp = null;
function ytdlpBin() {
  if (_ytdlp !== null) return _ytdlp;
  // `pip install --user yt-dlp` é o caminho padrão em hosts sem root;
  // encontrá-lo aqui mantém o motor pronto sem chave, proxy ou PATH manual.
  const userPipBin = path.join(os.homedir(), '.local', 'bin', process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp');
  for (const p of ['yt-dlp', '/usr/bin/yt-dlp', '/usr/local/bin/yt-dlp', userPipBin]) {
    try { const r = spawnSync(p, ['--version'], { timeout: 3000, stdio: 'pipe' }); if (r.status === 0) { _ytdlp = p; return p; } } catch {}
  }
  _ytdlp = ''; return '';
}

// O YouTube exige um runtime JS para extrair formatos; o yt-dlp só activa o
// deno por omissão. O container já tem Node — usa-o quando a versão suporta.
let _ytdlpJsArgs = null;
function ytdlpJsArgs(bin) {
  if (_ytdlpJsArgs !== null) return _ytdlpJsArgs;
  _ytdlpJsArgs = [];
  try {
    const help = spawnSync(bin, ['--help'], { timeout: 5000, stdio: 'pipe' }).stdout?.toString() || '';
    if (help.includes('--js-runtimes')) _ytdlpJsArgs = ['--js-runtimes', 'node:' + process.execPath];
  } catch {}
  return _ytdlpJsArgs;
}

// YouTube bloqueia cada vez mais IPs de datacenter. Aceita um export Netscape
// de cookies em base64 sem escrever segredos no repositório. YT_COOKIES_BASE64
// é o nome preferido; YTDLP_COOKIES_BASE64 mantém compatibilidade antiga.
function writeYtCookies(tmpDir) {
  const raw = process.env.YT_COOKIES_BASE64 || process.env.YTDLP_COOKIES_BASE64 || '';
  if (!raw) return '';
  try {
    const text = Buffer.from(raw, 'base64').toString('utf8');
    if (!/youtube\.com|\.youtube\.com/i.test(text)) return '';
    const file = path.join(tmpDir, 'cookies.txt');
    fs.writeFileSync(file, text, { mode: 0o600 });
    return file;
  } catch { return ''; }
}
function youtubeBlocked(err) { return /sign in to confirm|not a bot|login required|no video formats|http error 403/i.test(String(err?.message || err || '')); }

// Auto-actualização em segundo plano (no máximo 1×/12 h) quando o YouTube
// muda e o yt-dlp do build fica desactualizado. Desliga com YTDLP_AUTO_UPDATE=off.
let _ytdlpUpdateAt = 0;
function maybeUpdateYtdlp(errMsg = '') {
  if (process.env.YTDLP_AUTO_UPDATE === 'off') return;
  if (!/sign in|not a bot|unable to extract|http error 403|precondition|nsig|signature|no video formats|requested format is not available/i.test(errMsg)) return;
  if (Date.now() - _ytdlpUpdateAt < 12 * 3600 * 1000) return;
  _ytdlpUpdateAt = Date.now();
  try {
    const { spawn } = require('child_process');
    const py = spawnSync('python3', ['--version'], { timeout: 3000 }).status === 0 ? 'python3' : 'python';
    const child = spawn(py, ['-m', 'pip', 'install', '-U', '--quiet', '--break-system-packages', 'yt-dlp'], { stdio: 'ignore', detached: true });
    child.on('exit', (code) => { console.log('[ytdl] auto-update yt-dlp terminou com código', code); _ytdlp = null; _ytdlpJsArgs = null; });
    child.on('error', () => {});
    child.unref();
    console.log('[ytdl] yt-dlp falhou com erro do YouTube — a actualizar em segundo plano');
  } catch {}
}

// ─── Helpers ─────────────────────────────────────────────────
function isUrl(s) { return /^https?:\/\//i.test(String(s || '')); }

function safeTitle(s = '') {
  return String(s).replace(/[/\\?%*:|"<>]/g, '-').trim().slice(0, 60) || 'audio';
}

function normalizeVideoHeight(value = '720') {
  const match = String(value || '720').trim().match(/(\d{3,4})\s*p?/i);
  const height = Number(match?.[1] || 720);
  if (height <= 360) return '360';
  if (height <= 480) return '480';
  if (height <= 720) return '720';
  return '1080';
}

function actualVideoQuality(buffer) {
  const dimensions = videoCompat.dimensionsFromMp4(buffer);
  return dimensions?.height ? `${dimensions.height}p` : 'resolução não verificada';
}

function parseDuration(s = '') {
  if (typeof s === 'number') return s;
  const p = String(s || '').split(':').map(Number);
  if (p.length === 3) return p[0] * 3600 + p[1] * 60 + p[2];
  if (p.length === 2) return p[0] * 60 + p[1];
  return p[0] || 0;
}

async function fetchBuf(url, timeoutMs = 120000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
        'Accept': '*/*',
        'Accept-Language': 'pt-BR,pt;q=0.9',
        'Referer': 'https://www.youtube.com/',
      },
    });
    if (!r.ok) throw new Error('HTTP ' + r.status + ' em ' + url.slice(0, 60));
    return Buffer.from(await r.arrayBuffer());
  } finally { clearTimeout(t); }
}

async function fetchJson(url, timeoutMs = 30000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'DarkBot/7.3', 'Accept': 'application/json' },
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  } finally { clearTimeout(t); }
}

// ─── Piped (sem chave; API e proxy verificados em transferência real) ───
function pipedProxyUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname === PIPED_PROXY_HOST ? url : null;
  } catch { return null; }
}

function streamHeight(stream) {
  const match = String(stream?.quality || '').match(/(\d{3,4})p/i);
  return Number(match?.[1] || 0);
}

function isPipedMp4Stream(stream) {
  return !!(stream?.url && !stream?.videoOnly &&
    (/video\/mp4/i.test(stream.mimeType || '') || /MPEG_4|MP4/i.test(stream.format || '')) &&
    pipedProxyUrl(stream.url));
}

function selectPipedStream(data, audioOnly, maxHeight = 720) {
  const audio = (data?.audioStreams || [])
    .filter(stream => stream?.url && /audio\//i.test(stream.mimeType || '') && pipedProxyUrl(stream.url))
    .sort((a, b) => Number(b.bitrate || 0) - Number(a.bitrate || 0));
  if (audioOnly && audio.length) return audio[0];

  // Alguns vídeos expõem somente MP4 combinado (áudio + vídeo). Para áudio,
  // escolhemos a menor qualidade disponível e extraímos MP3 localmente.
  const muxed = (data?.videoStreams || [])
    .filter(isPipedMp4Stream)
    .filter(stream => streamHeight(stream) > 0)
    .sort((a, b) => streamHeight(a) - streamHeight(b));
  if (!muxed.length) return null;
  if (audioOnly) return muxed[0];

  const target = Number(maxHeight) || 720;
  const withinTarget = muxed.filter(stream => streamHeight(stream) <= target);
  const candidates = withinTarget.length ? withinTarget : muxed;
  return candidates[candidates.length - 1];
}

async function fetchPipedBuffer(streamUrl, maxBytes = PIPED_MAX_BYTES, timeoutMs = 35000) {
  const url = pipedProxyUrl(streamUrl);
  if (!url) throw new Error('Piped devolveu origem de mídia não autorizada');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const response = await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': 'DarkBot/7.3' } });
    if (!response.ok) throw new Error('Piped mídia: HTTP ' + response.status);
    const declared = Number(response.headers.get('content-length') || 0);
    if (declared > maxBytes) throw new Error('Piped mídia excede 50 MB');
    if (!response.body) throw new Error('Piped mídia sem conteúdo');

    const reader = response.body.getReader();
    const chunks = [];
    let total = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > maxBytes) {
        try { await reader.cancel(); } catch {}
        throw new Error('Piped mídia excede 50 MB');
      }
      chunks.push(value);
    }
    const buffer = Buffer.concat(chunks, total);
    if (buffer.length < 1024) throw new Error('Piped entregou mídia vazia');
    return buffer;
  } finally { clearTimeout(timer); }
}

async function pipedDownload(videoId, audioOnly = true, maxHeight = 720) {
  if (!/^[\w-]{11}$/.test(String(videoId || ''))) throw new Error('Piped requer ID YouTube válido');
  // v13.29: tenta TODAS as instâncias em rotação — uma em baixo não mata o play.
  const errors = [];
  for (const base of PIPED_INSTANCES) {
    try {
      const data = await fetchJson(`${base}/streams/${encodeURIComponent(videoId)}`, 6000);
      const stream = selectPipedStream(data, audioOnly, maxHeight);
      if (!stream) { errors.push(`${base.replace('https://', '')}: sem stream`); continue; }
      if (Number(stream.contentLength || 0) > PIPED_MAX_BYTES) { errors.push(`${base.replace('https://', '')}: >50MB`); continue; }
      const buffer = await fetchPipedBuffer(stream.url);
      return { buffer, title: data?.title || '', duration: Number(data?.duration || 0), quality: stream.quality || '' };
    } catch (e) { errors.push(`${base.replace('https://', '')}: ${String(e.message || e).slice(0, 40)}`); }
  }
  throw new Error('Piped: ' + (errors[0] || 'sem instância disponível'));
}

// v13.29: motor Invidious — API aberta, devolve adaptiveFormats com URLs de
// áudio directos (não passa pelo bot-check do yt-dlp no nosso IP).
async function invidiousDownload(videoId, audioOnly = true, maxHeight = 720) {
  if (!/^[\w-]{11}$/.test(String(videoId || ''))) throw new Error('Invidious requer ID YouTube válido');
  const errors = [];
  for (const base of INVIDIOUS_INSTANCES) {
    try {
      const res = await fetch(`${base}/api/v1/videos/${encodeURIComponent(videoId)}`, {
        signal: AbortSignal.timeout(7000),
        headers: { 'User-Agent': BROWSER_UA, Accept: 'application/json' },
      });
      if (!res.ok) { errors.push(`${base.replace('https://', '')}: HTTP ${res.status}`); continue; }
      const data = await res.json();
      if (data?.error) { errors.push(`${base.replace('https://', '')}: ${String(data.error).slice(0, 40)}`); continue; }
      let pick = null;
      if (audioOnly) {
        const auds = (data?.adaptiveFormats || []).filter(f => String(f?.type || '').startsWith('audio') && f.url);
        auds.sort((a, b) => (String(b.type).includes('mp4a') ? 1 : 0) - (String(a.type).includes('mp4a') ? 1 : 0) || (Number(b.bitrate || 0) - Number(a.bitrate || 0)));
        pick = auds[0];
      } else {
        const prog = (data?.formatStreams || []).filter(f => f.url && /mp4/.test(String(f.container || f.type || '')));
        const vids = (data?.adaptiveFormats || []).filter(f => String(f?.type || '').startsWith('video/mp4') && f.url && Number(f.height || 9999) <= Number(maxHeight));
        pick = prog[0] || vids[0];
      }
      if (!pick?.url) { errors.push(`${base.replace('https://', '')}: sem formato`); continue; }
      const head = await fetch(pick.url, { headers: { 'User-Agent': BROWSER_UA }, signal: AbortSignal.timeout(4000) }).catch(() => null);
      const len = Number(head?.headers?.get('content-length') || 0);
      if (head && len > PIPED_MAX_BYTES) { errors.push(`${base.replace('https://', '')}: >50MB`); continue; }
      const bufRes = await fetch(pick.url, { headers: { 'User-Agent': BROWSER_UA }, signal: AbortSignal.timeout(60000) });
      if (!bufRes.ok) { errors.push(`${base.replace('https://', '')}: media HTTP ${bufRes.status}`); continue; }
      const buffer = Buffer.from(await bufRes.arrayBuffer());
      if (buffer.length < 10000) { errors.push(`${base.replace('https://', '')}: buffer curto`); continue; }
      return { buffer, title: data?.title || '', duration: Number(data?.lengthSeconds || 0), quality: pick.qualityLabel || pick.audioQuality || '' };
    } catch (e) { errors.push(`${base.replace('https://', '')}: ${String(e.message || e).slice(0, 40)}`); }
  }
  throw new Error('Invidious: ' + (errors[0] || 'sem instância disponível'));
}

// ─── Busca de vídeo ──────────────────────────────────────────
async function searchVideo(query) {
  if (isUrl(query)) {
    const m = String(query).match(/[?&v=]([a-zA-Z0-9_-]{11})|youtu\.be\/([a-zA-Z0-9_-]{11})/);
    const vid = m?.[1] || m?.[2] || '';
    // O clique de um botão traz uma URL, não os metadados. Sem esta leitura
    // o vídeo podia sair com o URL como título e “⏱️ ?”, mesmo sendo válido.
    if (vid) {
      try {
        const detail = await yts({ videoId: vid });
        const v = detail?.videoDetails || detail;
        if (v?.title) return {
          url: query, videoId: vid, title: v.title,
          author: v.author?.name || v.author || v.channel?.name || '',
          duration: v.timestamp || v.duration?.timestamp || '',
          seconds: Number(v.seconds || v.lengthSeconds || 0),
          thumb: v.thumbnail || v.image || `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
        };
      } catch {}
    }
    return {
      url: query, videoId: vid,
      title: query, author: '', duration: '', seconds: 0,
      thumb: vid ? `https://i.ytimg.com/vi/${vid}/hqdefault.jpg` : '',
    };
  }

  // 1. yt-search (rápido, sem key)
  try {
    const res = await yts(query);
    const v = res.videos?.find(v => v.seconds > 10 && v.seconds <= MAX_SEC) || res.videos?.[0];
    if (v) return {
      url: v.url, videoId: v.videoId, title: v.title,
      author: v.author?.name || '', duration: v.duration?.timestamp || '',
      seconds: v.seconds || 0,
      thumb: v.thumbnail || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
    };
  } catch {}

  throw new Error('Nenhum resultado encontrado para: ' + query);
}

// ═══════════════════════════════════════════════════════════════
// MÉTODO 1: yt-dlp local
// ═══════════════════════════════════════════════════════════════
async function ytdlpDownload(videoUrl, audioOnly = true, quality = '128k', maxHeight = '720') {
  const bin = ytdlpBin();
  if (!bin) throw new Error('yt-dlp não instalado');

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'darkbot-ytdlp-'));
  const outTpl = path.join(tmp, '%(title)s.%(ext)s');

  // v7.4: ffmpeg-location É OBRIGATÓRIO para converter WebM → MP3
  // Sem isto, yt-dlp baixa WebM bruto e o WhatsApp não reproduz
  const ffmpegPath = ffmpegBin();
  const ffmpegDir = path.dirname(ffmpegPath);

  const args = [
    '--no-playlist', '--max-filesize', '50m', '-o', outTpl, '--no-part', '--quiet',
    '--ffmpeg-location', ffmpegDir,
    // Menos falhas em IP de datacenter e downloads DASH mais rápidos.
    '--force-ipv4', '--geo-bypass', '--no-check-certificate',
    '--user-agent', process.env.YTDLP_USER_AGENT || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0 Safari/537.36',
    '--add-header', 'Accept-Language:en-US,en;q=0.9,pt;q=0.8',
    '--concurrent-fragments', '4', ...ytdlpJsArgs(bin),
  ];
  if (process.env.YTDLP_PROXY) args.push('--proxy', process.env.YTDLP_PROXY);
  const cookies = writeYtCookies(tmp);
  if (cookies) args.push('--cookies', cookies);
  // Componentes EJS resolvem challenges modernos; pode ser desligado caso
  // uma infraestrutura sem acesso npm precise de comportamento legado.
  if (process.env.YTDLP_REMOTE_COMPONENTS !== 'off') args.push('--remote-components', 'ejs:npm');

  if (audioOnly) {
    args.push('-x', '--audio-format', 'mp3', '--audio-quality', String(quality || '128k').toUpperCase());
  } else {
    // v7.4: formato inteligente — limita tamanho para WhatsApp (~15MB)
    // Usa AV1 quando disponível (menor tamanho) senão H.264
    const maxH = Number.parseInt(String(maxHeight).replace(/\D/g, ''), 10) || 720;
    // WhatsApp Android é mais estável com AVC/H.264 + AAC. Alguns MP4 AV1,
    // HEVC ou VP9 apareciam como vídeo recebido mas devolviam “não disponível”.
    // Preferimos AVC/M4A e só então caímos para os formatos genéricos.
    args.push('-f',
      `bestvideo[height<=${maxH}][ext=mp4][vcodec^=avc1][filesize<15M]+bestaudio[ext=m4a][acodec^=mp4a]/` +
      `bestvideo[height<=${maxH}][ext=mp4][vcodec^=avc1]+bestaudio[ext=m4a][acodec^=mp4a]/` +
      `best[height<=${maxH}][ext=mp4][vcodec^=avc1][acodec^=mp4a]/` +
      `bestvideo[height<=${maxH}][ext=mp4]+bestaudio[ext=m4a]/` +
      `best[height<=${maxH}][ext=mp4]/` +
      `best[height<=${maxH}]`
    );
    args.push('--merge-output-format', 'mp4');
  }
  args.push(videoUrl);

  try {
    // Mantém primeiro o cliente normal, que pode oferecer mais qualidades.
    // Se ele for recusado pelo IP de datacenter, o perfil Android é tentado
    // automaticamente. Este perfil devolveu um MP4 público real no teste de
    // produção, sem cookies, proxy, chave ou variável adicional.
    const profiles = [
      { name: 'web', args },
      { name: 'android', args: [...args, '--extractor-args', 'youtube:player_client=android'] },
    ];
    let lastError;
    for (const profile of profiles) {
      try {
        await execFileAsync(bin, profile.args, { timeout: 120000, stdio: 'pipe', maxBuffer: 8 * 1024 * 1024 });
        lastError = null;
        break;
      } catch (error) {
        lastError = error;
        console.warn(`[ytdl] yt-dlp (${profile.name}) falhou; a tentar o próximo perfil`);
      }
    }
    if (lastError) {
      const detail = String(lastError.stderr || lastError.message || '').split('\n').filter(l => /ERROR|error/.test(l)).pop() || String(lastError.message || '').slice(0, 120);
      maybeUpdateYtdlp(detail);
      throw new Error(detail.replace(/^ERROR:\s*/, '').slice(0, 160));
    }
    const files = fs.readdirSync(tmp);
    if (!files.length) throw new Error('yt-dlp não gerou ficheiro');
    const outFile = path.join(tmp, files[0]);
    const buf = fs.readFileSync(outFile);
    if (!buf || buf.length < 1024) throw new Error('ficheiro vazio');

    // v7.4: VERIFICA se o ficheiro é realmente MP3/MP4 (não WebM)
    if (audioOnly) {
      const isWebM = buf.slice(0, 4).toString('hex') === '1a45dfa3';
      if (isWebM) throw new Error('yt-dlp gerou WebM em vez de MP3 — ffmpeg não converteu');
      const ext = path.extname(files[0]).toLowerCase();
      if (ext === '.webm' || ext === '.mka') throw new Error('yt-dlp gerou ' + ext + ' em vez de .mp3');
    } else {
      // v7.4: Se vídeo > 15MB, comprime para caber no WhatsApp
      if (buf.length > 15 * 1024 * 1024) {
        console.log('[ytdl] Video ' + (buf.length / 1048576).toFixed(0) + 'MB — comprimindo...');
        const compressed = await compressVideoForWhatsApp(buf);
        if (compressed && compressed.length < buf.length) {
          return compressed;
        }
      }
    }

    return buf;
  } finally {
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
  }
}

// ═══════════════════════════════════════════════════════════════
// MÉTODO 2: @distube/ytdl-core stream
// ═══════════════════════════════════════════════════════════════
// v13.27 FIX: o @distube/ytdl-core ^5.x (instalado via package.json)
// É UMA REESCRITA — o export raiz já não tem `getInfo` (a API passou
// a ser `new Ytdl().getInfo()`). O código antigo chamava
// `ytdl.getInfo()` e falhava SEMPRE com "getInfo is not a function",
// deixando este motor morto na produção (um dos motivos de o !play
// não entregar áudio). Agora deteta a versão e usa o API correcto.
async function distubeDlAudio(videoUrl) {
  const ytdl = require('@distube/ytdl-core');

  // ── v5+ (API de classe) ─────────────────────────────────────
  if (typeof ytdl.getInfo !== 'function') {
    if (typeof ytdl.Ytdl !== 'function') throw new Error('ytdl-core sem API reconhecida');
    const yt = new ytdl.Ytdl();
    const info = await yt.getInfo(videoUrl);
    const audio = (info.formats || []).filter(f => f.hasAudio && !f.hasVideo && f.url);
    if (!audio.length) throw new Error('Nenhum formato de áudio disponível');
    audio.sort((a, b) => (b.audioBitrate || 0) - (a.audioBitrate || 0));

    const stream = yt.download(info, {
      ...(ytdl.Quality?.HighestAudio ? { quality: ytdl.Quality.HighestAudio } : {}),
      filter: { hasAudio: true, hasVideo: false },
    });
    const chunks = [];
    let total = 0;
    for await (const chunk of stream) {
      chunks.push(chunk);
      total += chunk.length;
      if (total > 50 * 1024 * 1024) {
        try { stream.destroy?.(); } catch {}
        break;
      }
    }
    const buf = Buffer.concat(chunks, total);
    if (!buf || buf.length < 1024) throw new Error('stream de áudio vazio');
    return { buf, fmt: audio[0] };
  }

  // ── v4 clássico (API de função) ─────────────────────────────
  const info = await ytdl.getInfo(videoUrl, {
    requestOptions: {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 'Accept-Language': 'pt-BR,pt;q=0.9' },
    },
  });

  const audio = info.formats.filter(f => f.hasAudio && !f.hasVideo && f.url);
  if (!audio.length) throw new Error('Nenhum formato de áudio disponível');

  audio.sort((a, b) => (b.audioBitrate || 0) - (a.audioBitrate || 0));
  const fmt = audio[0];
  const buf = await fetchBuf(fmt.url, 120000);
  if (!buf || buf.length < 1024) throw new Error('stream de áudio vazio');
  return { buf, fmt };
}

// ═══════════════════════════════════════════════════════════════
// MÉTODO 3: youtubei.js stream
// ═══════════════════════════════════════════════════════════════
async function youtubeijsStream(videoId, audioOnly = true) {
  const { Innertube } = require('youtubei.js');
  const yt = await Innertube.create({ generate_session_locally: true });
  const stream = await yt.download(videoId, {
    type: audioOnly ? 'audio' : 'video',
    quality: 'best',
    format: 'mp4',
  });
  const chunks = [];
  let total = 0;
  for await (const chunk of stream) {
    chunks.push(chunk);
    total += chunk.length;
    // Antes somava todos os chunks em cada iteração (O(n²)), o que deixava
    // downloads longos progressivamente mais lentos e pesados.
    if (total > 50 * 1024 * 1024) break;
  }
  const buf = Buffer.concat(chunks, total);
  if (!buf || buf.length < 1024) throw new Error('stream youtubei.js vazio');
  return buf;
}

// ═══════════════════════════════════════════════════════════════
// MÉTODO 4: Loader.to (legado → video-download-api.com)
// ═══════════════════════════════════════════════════════════════
const LOADER_TO = 'https://loader.to';
const LOADER_PROGRESS = 'https://lto2.affadaffa.com/api/progress';
// v13.27: o Loader.to passou a exigir API key paga (403 api_key_required
// em 2026-12). Sem chave, o pedido morre ao fim de ~0,7 s — poupa-se a
// tentativa. Com LOADER_TO_API_KEY/SAVENOW_API_KEY, o fluxo antigo de
// polling continua a funcionar (apikey é o parâmetro aceite pela API).
const LOADER_API_KEY = process.env.LOADER_TO_API_KEY
  || process.env.SAVENOW_API_KEY
  || process.env.VIDEO_DOWNLOAD_API_KEY
  || '';

async function loaderDownload(videoUrl, format = 'mp3') {
  if (!LOADER_API_KEY) throw new Error('sem API key (LOADER_TO_API_KEY) — Loader.to desactivado');
  // 1. Iniciar conversão
  const startUrl = `${LOADER_TO}/ajax/download.php?format=${format}&url=${encodeURIComponent(videoUrl)}&add_info=1&apikey=${encodeURIComponent(LOADER_API_KEY)}`;
  const startResp = await fetchJson(startUrl, 30000);

  if (!startResp?.id) throw new Error('Loader.to: sem task ID');

  const taskId = startResp.id;
  const title = startResp.title || 'YouTube';
  const info = startResp.info || {};

  // 2. Polling até ficar pronto (máx 90s)
  const progressUrl = startResp.progress_url || `${LOADER_PROGRESS}?id=${taskId}`;
  let downloadUrl = '';

  for (let i = 0; i < 18; i++) {
    await new Promise(r => setTimeout(r, 5000));
    try {
      const pr = await fetchJson(progressUrl, 10000);
      if (pr.success === 1 && pr.download_url) {
        downloadUrl = pr.download_url;
        break;
      }
    } catch {}
  }

  if (!downloadUrl) throw new Error('Loader.to: timeout na conversão');

  // 3. Download do ficheiro
  const buffer = await fetchBuf(downloadUrl, 180000);
  if (!buffer || buffer.length < 1024) throw new Error('Loader.to: ficheiro vazio');

  return {
    title,
    buffer,
    url: downloadUrl,
    author: info.uploader || '',
    thumbnail: info.image || '',
  };
}

// ═══════════════════════════════════════════════════════════════
// MÉTODO 5: SystemZone — REMOVIDO (API externa descontinuada)
// ═══════════════════════════════════════════════════════════════

// ─── Comprimir vídeo para WhatsApp (máx ~15MB) ──────────────
async function compressVideoForWhatsApp(inputBuf) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'darkbot-compress-'));
  const inPath = path.join(tmp, 'input.mp4');
  const outPath = path.join(tmp, 'output.mp4');
  try {
    fs.writeFileSync(inPath, inputBuf);
    // Comprime: 480p, CRF 28, áudio 96k
    const r = await execFileAsync(ffmpegBin(), [
      '-y', '-i', inPath,
      '-vf', 'scale=-2:480',
      '-c:v', 'libx264', '-crf', '28', '-preset', 'veryfast', // v7.53: shrink ~2x mais rápido
      '-c:a', 'aac', '-b:a', '96k',
      '-movflags', '+faststart',
      outPath,
    ], { timeout: 180000, stdio: 'pipe' });
    if (!fs.existsSync(outPath) || fs.statSync(outPath).size < 1024) {
      throw new Error('compressao falhou');
    }
    return fs.readFileSync(outPath);
  } finally {
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
  }
}

// ─── Extrai MP3 de buffer M4A/MP4 ────────────────────────────
async function extractAudioFromBuffer(inputBuf, bitrate = '128k') {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'darkbot-audio-'));
  const inPath = path.join(tmp, 'input.m4a');
  const outPath = path.join(tmp, 'audio.mp3');
  try {
    fs.writeFileSync(inPath, inputBuf);
    const r = await execFileAsync(ffmpegBin(), [
      '-y', '-i', inPath,
      '-vn', '-ar', '44100', '-ac', '2', '-b:a', bitrate,
      outPath,
    ], { timeout: 120000, stdio: 'pipe' });
    if (!fs.existsSync(outPath) || fs.statSync(outPath).size < 1024) {
      throw new Error('ffmpeg falhou: ' + (r.stderr?.toString().slice(-150) || ''));
    }
    return fs.readFileSync(outPath);
  } finally {
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
  }
}

// ═══════════════════════════════════════════════════════════════
// API PÚBLICA
// ═══════════════════════════════════════════════════════════════

/** Busca + baixa áudio MP3 — 5 fallbacks */
// v13.29: SOUNDCLOUD — "outra forma de baixar": catálogo enorme, SEM bot-check
// do YouTube. Os uploads oficiais podem vir DRM, mas o yt-dlp salta-os e baixa
// a seguinte (scsearch4 → até4 candidatas).
async function soundcloudSearchDownload(query, quality = '128k') {
  const outDir = path.join(os.tmpdir(), 'scdl');
  fs.mkdirSync(outDir, { recursive: true });
  const id = 'sc' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  const out = path.join(outDir, `${id}.%(ext)s`);
  // Algumas entradas podem falhar (DRM) sem abortar as outras — ignoramos o
  // exit code e validamos pelos ficheiros produzidos.
  await execFileAsync('yt-dlp', [
    '--no-warnings', '-f', 'bestaudio/best', '--playlist-end', '4',
    '-o', out, `scsearch4:${query}`,
  ], { timeout: 75000, killSignal: 'SIGKILL' }).catch(() => {});
  const file = fs.readdirSync(outDir).find(f => f.startsWith(id + '.') && !f.endsWith('.json') && !f.endsWith('.part'));
  if (!file) throw new Error('sem resultado utilizável');
  const raw = fs.readFileSync(path.join(outDir, file));
  fs.promises.unlink(path.join(outDir, file)).catch(() => {});
  if (raw.length < 10000) throw new Error('áudio curto');
  const mp3buf = await extractAudioFromBuffer(raw, quality);
  return { buffer: mp3buf, title: '', duration: 0, quality, source: 'SoundCloud' };
}

// v13.29: o bot-check do YouTube é INTERMITTENTE — se toda a cadeia falhou,
// esperamos8 s e corremos uma segunda ronda completa antes de desistir.
async function getAudio(query, quality = '128k') {
  let lastErr;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try { return await getAudioAttempt(query, quality); }
    catch (e) {
      lastErr = e;
      if (attempt === 1) await new Promise(r => setTimeout(r, 8000));
    }
  }
  throw lastErr;
}

async function getAudioAttempt(query, quality = '128k') {
  const meta = await searchVideo(query);
  if (meta.seconds > MAX_SEC) {
    throw new Error('⏱️ Vídeo muito longo (' + Math.floor(meta.seconds / 60) + ' min). Limite: ' + Math.floor(MAX_SEC / 60) + ' min.');
  }

  const errors = [];

  // 1. Piped (rotação de instâncias): saída proxy sem passar pelo bot-check.
  if (meta.videoId) {
    try {
      const r = await pipedDownload(meta.videoId, true);
      const mp3buf = await extractAudioFromBuffer(r.buffer, quality);
      return { ...meta, title: r.title || meta.title, buffer: mp3buf, mimetype: 'audio/mpeg', ext: 'mp3', quality, source: 'Piped' };
    } catch (e) { errors.push('Piped: ' + e.message?.slice(0, 80)); }
  }

  // 1b. Invidious (rotação): API aberta com URLs de áudio directos.
  if (meta.videoId) {
    try {
      const r = await invidiousDownload(meta.videoId, true);
      const mp3buf = await extractAudioFromBuffer(r.buffer, quality);
      return { ...meta, title: r.title || meta.title, buffer: mp3buf, mimetype: 'audio/mpeg', ext: 'mp3', quality, source: 'Invidious' };
    } catch (e) { errors.push('Invidious: ' + e.message?.slice(0, 80)); }
  }

  // 2. yt-dlp
  let bloqueadoNoYoutube = false;
  try {
    const buf = await ytdlpDownload(meta.url, true, quality, '720');
    return { ...meta, buffer: buf, mimetype: 'audio/mpeg', ext: 'mp3', quality, source: 'yt-dlp' };
  } catch (e) {
    bloqueadoNoYoutube = youtubeBlocked(e);
    errors.push('yt-dlp: ' + e.message?.slice(0, 60));
  }

  // Quando o YouTube bloqueou o IP, ytdl-core e youtubei recebem a mesma
  // barreira. Não gastar dezenas de segundos em duas tentativas redundantes.
  if (!bloqueadoNoYoutube) {
    // 3. @distube/ytdl-core
    try {
      const { buf } = await distubeDlAudio(meta.url);
      const mp3buf = await extractAudioFromBuffer(buf, quality);
      return { ...meta, buffer: mp3buf, mimetype: 'audio/mpeg', ext: 'mp3', quality, source: 'ytdl-core' };
    } catch (e) { errors.push('ytdl-core: ' + e.message?.slice(0, 60)); }

    // 4. youtubei.js
    if (meta.videoId) {
      try {
        const m4abuf = await youtubeijsStream(meta.videoId, true);
        const mp3buf = await extractAudioFromBuffer(m4abuf, quality);
        return { ...meta, buffer: mp3buf, mimetype: 'audio/mpeg', ext: 'mp3', quality, source: 'youtubei.js' };
      } catch (e) { errors.push('youtubei: ' + e.message?.slice(0, 60)); }
    }
  } else {
    errors.push('YouTube bloqueou IP; saltados ytdl-core/youtubei redundantes');
  }

  // 4b. SoundCloud (v13.29): se chegámos aqui, o YouTube não deu — o
  // SoundCloud não tem bot-check e entrega o mesmo som de outra fonte.
  if (meta.videoId || meta.title) {
    try {
      const r = await soundcloudSearchDownload(meta.title || String(query), quality);
      return { ...meta, buffer: r.buffer, mimetype: 'audio/mpeg', ext: 'mp3', quality, source: 'SoundCloud' };
    } catch (e) { errors.push('SoundCloud: ' + e.message?.slice(0, 60)); }
  }

  // 5. Loader.to (legado)
  try {
    const r = await loaderDownload(meta.url, 'mp3');
    // Loader.to pode ignorar o bitrate pedido; normalizamos sempre com
    // FFmpeg para que 96k/192k/320k sejam reais também no fallback.
    const mp3buf = await extractAudioFromBuffer(r.buffer, quality);
    return { ...meta, title: r.title || meta.title, buffer: mp3buf, mimetype: 'audio/mpeg', ext: 'mp3', quality, source: 'loader.to' };
  } catch (e) { errors.push('loader.to: ' + e.message?.slice(0, 60)); }

  console.error('[ytdl.getAudio] ' + errors.length + ' métodos falharam:', errors.join(' | '));
  const dica = bloqueadoNoYoutube
    ? '\n\n⚙️ O YouTube bloqueou o IP local e o Piped não respondeu com mídia agora. Tenta novamente mais tarde.'
    : '';
  throw new Error('❌ Download indisponível. Tenta de novo.' + dica + '\n\n🎵 Link: ' + meta.url);
}

/** Busca + baixa vídeo MP4 — 5 fallbacks */
async function getVideo(query, maxHeight = '720') {
  maxHeight = normalizeVideoHeight(maxHeight);
  const meta = await searchVideo(query);
  if (meta.seconds > MAX_SEC) {
    throw new Error('⏱️ Vídeo muito longo (' + Math.floor(meta.seconds / 60) + ' min). Limite: ' + Math.floor(MAX_SEC / 60) + ' min.');
  }

  const errors = [];

  // 1. Piped: MP4 combinado já contém áudio e vídeo, pronto para WhatsApp.
  if (meta.videoId) {
    try {
      let buf = (await pipedDownload(meta.videoId, false, maxHeight)).buffer;
      if (buf.length > 15 * 1024 * 1024) {
        const compressed = await compressVideoForWhatsApp(buf);
        if (compressed?.length && compressed.length < buf.length) buf = compressed;
      }
      return { ...meta, buffer: buf, mimetype: 'video/mp4', ext: 'mp4', quality: actualVideoQuality(buf), source: 'Piped' };
    } catch (e) { errors.push('Piped: ' + e.message?.slice(0, 80)); }
  }

  // 2. yt-dlp
  try {
    const buf = await ytdlpDownload(meta.url, false, '128k', maxHeight);
    return { ...meta, buffer: buf, mimetype: 'video/mp4', ext: 'mp4', quality: actualVideoQuality(buf), source: 'yt-dlp' };
  } catch (e) { errors.push('yt-dlp: ' + e.message?.slice(0, 60)); }

  // 3. youtubei.js
  if (meta.videoId) {
    try {
      const buf = await youtubeijsStream(meta.videoId, false);
      return { ...meta, buffer: buf, mimetype: 'video/mp4', ext: 'mp4', quality: actualVideoQuality(buf), source: 'youtubei.js' };
    } catch (e) { errors.push('youtubei: ' + e.message?.slice(0, 60)); }
  }

  // 4. Loader.to (legado)
  try {
    const r = await loaderDownload(meta.url, maxHeight);
    return { ...meta, title: r.title || meta.title, buffer: r.buffer, mimetype: 'video/mp4', ext: 'mp4', quality: actualVideoQuality(r.buffer), source: 'loader.to' };
  } catch (e) { errors.push('loader.to: ' + e.message?.slice(0, 60)); }

  console.error('[ytdl.getVideo] ' + errors.length + ' métodos falharam:', errors.join(' | '));
  throw new Error('❌ Download de vídeo indisponível.\n\n🎬 Link: ' + meta.url);
}

/** Só busca, sem download */
async function search(query) { return searchVideo(query); }

// v7.77: busca DEVOLVENDO A LISTA (p/ o !video mostrar e o user escolher)
async function searchVideoList(query, limit = 8) {
  if (isUrl(query)) return [await searchVideo(query)];
  const yts = require('yt-search');
  const res = await yts(query);
  const vids = (res.videos || []).filter(v => v.seconds > 10 && v.seconds <= MAX_SEC);
  const pool = vids.length ? vids : (res.videos || []);
  return pool.slice(0, limit).map(v => ({
    url: v.url, videoId: v.videoId, title: v.title,
    author: v.author?.name || '', duration: v.duration?.timestamp || '',
    seconds: v.seconds || 0,
    thumb: v.thumbnail || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
  }));
}

module.exports = {
  getAudio, getVideo, search, searchVideo, searchVideoList,
  extractAudioFromBuffer, normalizeVideoHeight, actualVideoQuality,
  // v13.27: exportado para teste/diagnóstico do motor ytdl-core directamente
  distubeDlAudio,
  // v13.29: listas para o probe de /api/debug/downloads?probe=1
  _engineLists: { PIPED_INSTANCES, INVIDIOUS_INSTANCES, BROWSER_UA },
};
