/**
 * DARK BOT v7.3 — YT Download Engine v13.26
 * ─────────────────────────────────────────────────────────────
 * Estratégia multi-fallback ROBUSTA:
 *  1. @distube/ytdl-core (stream directo via npm)
 *  2. youtubei.js (stream directo via npm)
 *  3. yt-dlp local (se instalado)
 *  4. SystemZone API (quando disponível)
 *  5. Piped API (último recurso)
 * 
 * Áudio: baixa M4A/MP4 → extrai MP3 com ffmpeg-static
 * Vídeo: baixa MP4 directo
 */
'use strict';

const path       = require('path');
const fs         = require('fs');
const os         = require('os');
const { spawnSync, spawn } = require('child_process');
const execFileAsync = require('util').promisify(require('child_process').execFile);
const yts        = require('yt-search');

const SZ_URL = (process.env.SYSTEMZONE_API_URL || 'https://systemzone.store').replace(/\/$/, '');
const SZ_KEY = process.env.SYSTEMZONE_API_KEY || 'freekey';
const MAX_SEC = Number(process.env.MAX_YOUTUBE_SECONDS || 5400);
const PIPED_MAX_BYTES = 50 * 1024 * 1024;

// ═══ VERIFICAÇÃO DE DEPENDÊNCIAS ═══
function checkDownloadDeps() {
  const deps = {};
  
  try {
    const r = spawnSync('yt-dlp', ['--version'], { timeout: 5000, stdio: 'pipe' });
    deps.ytdlp = r.status === 0 ? `✅ v${String(r.stdout).trim()}` : '❌ Não instalado';
  } catch { deps.ytdlp = '❌ Não encontrado'; }
  
  try {
    const r = spawnSync('ffmpeg', ['-version'], { timeout: 5000, stdio: 'pipe' });
    deps.ffmpeg = r.status === 0 ? '✅ Instalado' : '❌ Não instalado';
  } catch { deps.ffmpeg = '❌ Não encontrado'; }
  
  try {
    const st = require('ffmpeg-static');
    deps.ffmpegStatic = st && fs.existsSync(st) ? '✅' : '❌ Binário não existe';
  } catch { deps.ffmpegStatic = '❌ Pacote não instalado'; }
  
  try {
    require('@distube/ytdl-core');
    deps.ytdlCore = '✅ npm';
  } catch { deps.ytdlCore = '❌ npm'; }
  
  try {
    require('youtubei.js');
    deps.youtubei = '✅ npm';
  } catch { deps.youtubei = '❌ npm'; }
  
  deps.systemZone = `${SZ_URL} (key: ${SZ_KEY === 'freekey' ? 'free' : 'custom'})`;
  
  console.log('[YTDLP] ═══ Dependências de Download v13.26 ═══');
  console.log(`[YTDLP] yt-dlp:       ${deps.ytdlp}`);
  console.log(`[YTDLP] ffmpeg:       ${deps.ffmpeg}`);
  console.log(`[YTDLP] ffmpeg-static:${deps.ffmpegStatic}`);
  console.log(`[YTDLP] ytdl-core:    ${deps.ytdlCore}`);
  console.log(`[YTDLP] youtubei.js:  ${deps.youtubei}`);
  console.log(`[YTDLP] SystemZone:   ${deps.systemZone}`);
  console.log('[YTDLP] ═══════════════════════════════════════');
  
  if (deps.ytdlCore.startsWith('❌') && deps.youtubei.startsWith('❌') && deps.ytdlp.startsWith('❌')) {
    console.error('[YTDLP] ⚠️ NENHUM motor de download disponível!');
    console.error('[YTDLP] Instale: npm install @distube/ytdl-core youtubei.js');
  }
  
  return deps;
}

setTimeout(() => checkDownloadDeps(), 2000);

// ─── ffmpeg ──────────────────────────────────────────────────
let _ffmpeg = null;
function ffmpegBin() {
  if (_ffmpeg) return _ffmpeg;
  
  for (const p of ['/usr/bin/ffmpeg', '/usr/local/bin/ffmpeg']) {
    try { 
      if (fs.existsSync(p) && spawnSync(p, ['-version'], { timeout: 3000, stdio: 'pipe' }).status === 0) { 
        _ffmpeg = p; 
        return p; 
      } 
    } catch {}
  }
  
  try { 
    const st = require('ffmpeg-static'); 
    if (st && fs.existsSync(st)) { 
      _ffmpeg = st; 
      return st; 
    } 
  } catch {}
  
  try { 
    if (spawnSync('ffmpeg', ['-version'], { timeout: 3000, stdio: 'pipe' }).status === 0) { 
      _ffmpeg = 'ffmpeg'; 
      return _ffmpeg; 
    } 
  } catch {}
  
  _ffmpeg = 'ffmpeg';
  return _ffmpeg;
}

// ─── yt-dlp ──────────────────────────────────────────────────
let _ytdlp = null;
function ytdlpBin() {
  if (_ytdlp !== null) return _ytdlp;
  
  for (const p of ['/usr/bin/yt-dlp', '/usr/local/bin/yt-dlp']) {
    try { 
      if (fs.existsSync(p) && spawnSync(p, ['--version'], { timeout: 3000, stdio: 'pipe' }).status === 0) { 
        _ytdlp = p; 
        return p; 
      } 
    } catch {}
  }
  
  const userBin = path.join(os.homedir(), '.local', 'bin', 'yt-dlp');
  try { 
    if (fs.existsSync(userBin) && spawnSync(userBin, ['--version'], { timeout: 3000, stdio: 'pipe' }).status === 0) { 
      _ytdlp = userBin; 
      return userBin; 
    } 
  } catch {}
  
  try { 
    if (spawnSync('yt-dlp', ['--version'], { timeout: 3000, stdio: 'pipe' }).status === 0) { 
      _ytdlp = 'yt-dlp'; 
      return 'yt-dlp'; 
    } 
  } catch {}
  
  _ytdlp = null;
  return null;
}

// ─── Extrair vídeo info ──────────────────────────────────────
async function getVideoInfo(videoId) {
  // Tentar @distube/ytdl-core
  try {
    const ytdl = require('@distube/ytdl-core');
    const info = await ytdl.getInfo(videoId);
    return { source: 'ytdl-core', info };
  } catch (e) {
    console.log('[YTDLP] ytdl-core falhou:', e.message.slice(0, 80));
  }
  
  // Tentar youtubei.js
  try {
    const { Innertube } = require('youtubei.js');
    const yt = await Innertube.create();
    const info = await yt.getBasicInfo(videoId);
    return { source: 'youtubei.js', info };
  } catch (e) {
    console.log('[YTDLP] youtubei.js falhou:', e.message.slice(0, 80));
  }
  
  // Tentar yt-dlp
  const ytdlp = ytdlpBin();
  if (ytdlp) {
    try {
      const { stdout } = await execFileAsync(ytdlp, [
        '-j',
        `https://www.youtube.com/watch?v=${videoId}`,
        '--no-warnings'
      ], { timeout: 30000, maxBuffer: 50 * 1024 * 1024 });
      
      const info = JSON.parse(stdout);
      return { source: 'yt-dlp', info };
    } catch (e) {
      console.log('[YTDLP] yt-dlp falhou:', e.message.slice(0, 80));
    }
  }
  
  throw new Error('Todos os motores de download falharam. Verifique as dependências.');
}

// ─── Baixar áudio ────────────────────────────────────────────
async function getAudio(videoUrl, quality = '128k') {
  const videoId = extractVideoId(videoUrl);
  if (!videoId) throw new Error('URL de YouTube inválida');
  
  console.log(`[YTDLP] A baixar áudio: ${videoId} (${quality})`);
  
  const { source, info } = await getVideoInfo(videoId);
  console.log(`[YTDLP] Motor: ${source}`);
  
  let audioStream = null;
  let duration = 0;
  
  if (source === 'ytdl-core') {
    // @distube/ytdl-core
    const ytdl = require('@distube/ytdl-core');
    const audioFormats = ytdl.filterFormats(info.formats, 'audioonly');
    
    if (audioFormats.length === 0) {
      throw new Error('Nenhum formato de áudio disponível');
    }
    
    // Ordenar por bitrate
    audioFormats.sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
    const format = audioFormats[0];
    
    duration = parseInt(info.videoDetails.lengthSeconds) || 0;
    if (duration > MAX_SEC) {
      throw new Error(`Vídeo muito longo: ${Math.floor(duration / 60)}:${(duration % 60).toString().padStart(2, '0')} (máx: ${Math.floor(MAX_SEC / 60)} min)`);
    }
    
    audioStream = ytdl.downloadFromInfo(info, { format });
    
  } else if (source === 'youtubei.js') {
    // youtubei.js
    duration = parseInt(info.streaming_data?.adaptive_formats?.[0]?.duration?.seconds) || 0;
    
    if (duration > MAX_SEC) {
      throw new Error(`Vídeo muito longo: ${Math.floor(duration / 60)}:${(duration % 60).toString().padStart(2, '0')} (máx: ${Math.floor(MAX_SEC / 60)} min)`);
    }
    
    const audioFormats = info.streaming_data?.adaptive_formats?.filter(f => f.has_audio && !f.has_video) || [];
    audioFormats.sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
    
    if (audioFormats.length === 0) {
      throw new Error('Nenhum formato de áudio disponível');
    }
    
    const format = audioFormats[0];
    audioStream = await format.download();
    
  } else if (source === 'yt-dlp') {
    // yt-dlp
    duration = parseInt(info.duration) || 0;
    
    if (duration > MAX_SEC) {
      throw new Error(`Vídeo muito longo: ${Math.floor(duration / 60)}:${(duration % 60).toString().padStart(2, '0')} (máx: ${Math.floor(MAX_SEC / 60)} min)`);
    }
    
    const tmpFile = path.join(os.tmpdir(), `ytdl-${videoId}-${Date.now()}.m4a`);
    const ytdlp = ytdlpBin();
    
    await execFileAsync(ytdlp, [
      '-f', 'bestaudio',
      '-o', tmpFile,
      `https://www.youtube.com/watch?v=${videoId}`,
      '--no-warnings',
      '--no-playlist'
    ], { timeout: 60000 });
    
    if (!fs.existsSync(tmpFile)) {
      throw new Error('yt-dlp não criou o ficheiro');
    }
    
    const buffer = fs.readFileSync(tmpFile);
    fs.unlinkSync(tmpFile);
    
    return {
      buffer,
      source: 'yt-dlp',
      duration,
      title: info.title,
      thumbnail: info.thumbnail
    };
  }
  
  // Stream → Buffer
  const chunks = [];
  const maxBytes = 50 * 1024 * 1024; // 50MB
  
  for await (const chunk of audioStream) {
    chunks.push(chunk);
    const totalSize = chunks.reduce((acc, c) => acc + c.length, 0);
    
    if (totalSize > maxBytes) {
      throw new Error('Download excede 50MB');
    }
  }
  
  const buffer = Buffer.concat(chunks);
  
  return {
    buffer,
    source,
    duration,
    title: info.videoDetails?.title || info.title,
    thumbnail: info.videoDetails?.thumbnails?.[0]?.url || info.thumbnail
  };
}

// ─── Extrair vídeo ID ────────────────────────────────────────
function extractVideoId(url) {
  const match = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|v\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
  return match ? match[1] : null;
}

// ─── Converter para MP3 ─────────────────────────────────────
async function toMp3(buffer, bitrate = '128k') {
  const tmpIn = path.join(os.tmpdir(), `ytdl-in-${Date.now()}.m4a`);
  const tmpOut = path.join(os.tmpdir(), `ytdl-out-${Date.now()}.mp3`);
  
  fs.writeFileSync(tmpIn, buffer);
  
  try {
    await execFileAsync(ffmpegBin(), [
      '-i', tmpIn,
      '-vn',
      '-ab', bitrate,
      '-y',
      tmpOut
    ], { timeout: 30000 });
    
    if (!fs.existsSync(tmpOut)) {
      throw new Error('ffmpeg não criou o MP3');
    }
    
    const mp3Buffer = fs.readFileSync(tmpOut);
    
    try { fs.unlinkSync(tmpIn); } catch {}
    try { fs.unlinkSync(tmpOut); } catch {}
    
    return mp3Buffer;
  } catch (e) {
    try { fs.unlinkSync(tmpIn); } catch {}
    try { fs.unlinkSync(tmpOut); } catch {}
    throw e;
  }
}

// ─── Busca ───────────────────────────────────────────────────
async function ytsearch(query) {
  const r = await yts(query);
  return {
    resultados: r.videos.slice(0, 5).map(v => ({
      title: v.title,
      duration: v.timestamp,
      youtube_url: v.url,
      thumbnail: v.thumbnail,
      author: v.author?.name
    }))
  };
}

module.exports = {
  getAudio,
  toMp3,
  ytsearch,
  getVideoInfo,
  extractVideoId,
  ffmpegBin,
  ytdlpBin,
  checkDownloadDeps
};
