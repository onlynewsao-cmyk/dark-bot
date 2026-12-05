/**
 * DARK BOT v7.3 — YT Download Engine v13.26 (LOCAL ONLY)
 * ─────────────────────────────────────────────────────────────
 * Apenas motores locais com buffer real:
 *  1. yt-dlp local (mais fiável)
 *  2. @distube/ytdl-core (npm)
 *  3. youtubei.js (npm)
 * 
 * Sem APIs externas — tudo devolve buffer real para WhatsApp.
 * Áudio: baixa M4A/MP4 → extrai MP3 com ffmpeg-static
 * Vídeo: baixa MP4 directo
 */
'use strict';

const path       = require('path');
const fs         = require('fs');
const os         = require('os');
const { spawnSync, spawn } = require('child_process');
const execFileAsync = require('util').promisify(require('child_process').execFile);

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
  
  console.log('[YTDLP] ═══ Dependências de Download v13.26 (LOCAL ONLY) ═══');
  console.log(`[YTDLP] yt-dlp:       ${deps.ytdlp}`);
  console.log(`[YTDLP] ffmpeg:       ${deps.ffmpeg}`);
  console.log(`[YTDLP] ffmpeg-static:${deps.ffmpegStatic}`);
  console.log(`[YTDLP] ytdl-core:    ${deps.ytdlCore}`);
  console.log(`[YTDLP] youtubei.js:  ${deps.youtubei}`);
  console.log('[YTDLP] ═══════════════════════════════════════════════════════');
  
  if (deps.ytdlCore.startsWith('❌') && deps.youtubei.startsWith('❌') && deps.ytdlp.startsWith('❌')) {
    console.error('[YTDLP] ⚠️ NENHUM motor de download disponível!');
    console.error('[YTDLP] Instale: npm install @distube/ytdl-core youtubei.js');
  }
  
  return deps;
}

setTimeout(() => {
  checkDownloadDeps();
  // Auto-update yt-dlp se estiver instalado (resolve problemas de decipher)
  if (ytdlpBin()) updateYtdlp();
}, 2000);

// ─── ffmpeg ──────────────────────────────────────────────────
let _ffmpeg = null;
function ffmpegBin() {
  if (_ffmpeg) return _ffmpeg;
  
  // 1. Sistema (Dockerfile: apt install ffmpeg)
  for (const p of ['/usr/bin/ffmpeg', '/usr/local/bin/ffmpeg']) {
    try { 
      if (fs.existsSync(p)) {
        const r = spawnSync(p, ['-version'], { timeout: 3000, stdio: 'pipe' });
        if (r.status === 0) {
          _ffmpeg = p;
          console.log(`[FFMPEG] encontrado em ${p}`);
          return p;
        }
        console.log(`[FFMPEG] ${p} existe mas falhou: status=${r.status}`);
      }
    } catch (e) {
      console.log(`[FFMPEG] erro a testar ${p}:`, e.message?.slice(0, 60));
    }
  }
  
  // 2. ffmpeg-static (npm)
  try { 
    const st = require('ffmpeg-static'); 
    if (st) {
      console.log(`[FFMPEG] ffmpeg-static path: ${st}`);
      if (fs.existsSync(st)) {
        const r = spawnSync(st, ['-version'], { timeout: 3000, stdio: 'pipe' });
        if (r.status === 0) {
          _ffmpeg = st;
          console.log(`[FFMPEG] ffmpeg-static funciona`);
          return st;
        }
        console.log(`[FFMPEG] ffmpeg-static binário falhou: status=${r.status}`);
      } else {
        console.log(`[FFMPEG] ffmpeg-static ficheiro não existe`);
      }
    }
  } catch (e) {
    console.log(`[FFMPEG] ffmpeg-static não disponível:`, e.code || e.message?.slice(0, 60));
  }
  
  // 3. PATH
  try { 
    const r = spawnSync('ffmpeg', ['-version'], { timeout: 3000, stdio: 'pipe' });
    if (r.status === 0) { 
      _ffmpeg = 'ffmpeg'; 
      console.log(`[FFMPEG] encontrado no PATH`);
      return 'ffmpeg'; 
    }
    console.log(`[FFMPEG] PATH ffmpeg falhou: status=${r.status}`);
  } catch (e) {
    console.log(`[FFMPEG] PATH ffmpeg erro:`, e.message?.slice(0, 60));
  }

  console.error('[FFMPEG] ❌ NENHUM ffmpeg encontrado! O bot não consegue converter áudio.');
  _ffmpeg = 'ffmpeg'; // fallback para mensagem de erro clara
  return 'ffmpeg';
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

// ─── Auto-update yt-dlp se estiver instalado ─────────────────
async function updateYtdlp() {
  const bin = ytdlpBin();
  if (!bin) return false;
  
  try {
    console.log('[YTDLP] A verificar actualização do yt-dlp...');
    const r = spawnSync(bin, ['-U'], { timeout: 30000, stdio: 'pipe' });
    if (r.status === 0) {
      console.log('[YTDLP] yt-dlp actualizado:', r.stdout.toString().trim().slice(-50));
      return true;
    }
  } catch (e) {
    console.log('[YTDLP] Erro ao actualizar yt-dlp:', e.message?.slice(0, 80));
  }
  return false;
}

// ─── Extrair vídeo ID ────────────────────────────────────────
function extractVideoId(url) {
  if (!url) return null;
  // Padrões suportados:
  // https://www.youtube.com/watch?v=ID
  // https://youtu.be/ID
  // https://www.youtube.com/embed/ID
  // https://www.youtube.com/v/ID
  // https://www.youtube.com/shorts/ID
  const match = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|v\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
  return match ? match[1] : null;
}

// ─── Baixar áudio com yt-dlp ────────────────────────────────
async function getAudioWithYtdlp(videoUrl) {
  const tmpFile = path.join(os.tmpdir(), `ytdlp-${Date.now()}-${Math.random().toString(36).slice(2)}.m4a`);
  
  console.log('[YTDLP] A usar yt-dlp...');
  
  try {
    await execFileAsync(ytdlpBin(), [
      '-f', 'bestaudio[ext=m4a]/bestaudio',
      '-o', tmpFile,
      '--no-warnings',
      '--no-playlist',
      videoUrl
    ], { timeout: 60000, maxBuffer: 50 * 1024 * 1024 });
    
    if (!fs.existsSync(tmpFile)) {
      throw new Error('yt-dlp não criou o ficheiro');
    }
    
    const buffer = fs.readFileSync(tmpFile);
    
    // Obter metadados
    const { stdout: metadata } = await execFileAsync(ytdlpBin(), [
      '-j',
      '--no-playlist',
      '--no-warnings',
      videoUrl
    ], { timeout: 30000, maxBuffer: 10 * 1024 * 1024 });
    
    const info = JSON.parse(metadata);
    
    try { fs.unlinkSync(tmpFile); } catch {}
    
    return {
      buffer,
      source: 'yt-dlp',
      duration: parseInt(info.duration) || 0,
      title: info.title || 'Unknown',
      thumbnail: info.thumbnail
    };
    
  } catch (e) {
    try { fs.unlinkSync(tmpFile); } catch {}
    throw e;
  }
}

// ─── Baixar áudio com @distube/ytdl-core ────────────────────
async function getAudioWithYtdlCore(videoId) {
  console.log('[YTDLP] A usar @distube/ytdl-core...');
  
  const ytdl = require('@distube/ytdl-core');
  
  // Nova API do @distube/ytdl-core v5+
  let info;
  try {
    info = await ytdl.getBasicInfo(`https://www.youtube.com/watch?v=${videoId}`);
  } catch (e) {
    throw new Error(`getBasicInfo falhou: ${e.message.slice(0, 80)}`);
  }
  
  const formats = info?.streaming_data?.adaptive_formats || [];
  const audioFormats = formats.filter(f => f.has_audio && !f.has_video);
  
  if (audioFormats.length === 0) {
    throw new Error('Nenhum formato de áudio disponível');
  }
  
  audioFormats.sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
  const format = audioFormats[0];
  
  const duration = parseInt(info?.video_details?.length_seconds) || 0;
  
  if (duration > MAX_SEC) {
    throw new Error(`Vídeo muito longo: ${Math.floor(duration / 60)}:${(duration % 60).toString().padStart(2, '0')}`);
  }
  
  const buffer = await format.download();
  
  return {
    buffer,
    source: 'ytdl-core',
    duration,
    title: info?.video_details?.title || 'Unknown',
    thumbnail: info?.video_details?.thumbnails?.[0]?.url || ''
  };
}

// ─── Baixar áudio com youtubei.js ───────────────────────────
async function getAudioWithYoutubei(videoId) {
  console.log('[YTDLP] A usar youtubei.js...');
  
  const { Innertube } = require('youtubei.js');
  const yt = await Innertube.create();
  const info = await yt.getBasicInfo(videoId);
  
  const audioFormats = info.streaming_data?.adaptive_formats?.filter(f => f.has_audio && !f.has_video) || [];
  
  if (audioFormats.length === 0) {
    throw new Error('Nenhum formato de áudio disponível');
  }
  
  audioFormats.sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
  const format = audioFormats[0];
  
  const duration = parseInt(format.duration?.seconds) || 0;
  
  if (duration > MAX_SEC) {
    throw new Error(`Vídeo muito longo: ${Math.floor(duration / 60)}:${(duration % 60).toString().padStart(2, '0')}`);
  }
  
  const buffer = await format.download();
  
  return {
    buffer,
    source: 'youtubei.js',
    duration,
    title: info.basic_info?.title || 'Unknown',
    thumbnail: info.basic_info?.thumbnail?.[0]?.url
  };
}

// ─── Baixar áudio principal ─────────────────────────────────
async function getAudio(videoUrl, quality = '128k') {
  const videoId = extractVideoId(videoUrl);
  if (!videoId) throw new Error('URL de YouTube inválida');
  
  console.log(`[YTDLP] A baixar áudio: ${videoId} (${quality})`);
  
  // 1. yt-dlp (mais fiável)
  const ytdlp = ytdlpBin();
  if (ytdlp) {
    try {
      return await getAudioWithYtdlp(videoUrl);
    } catch (e) {
      console.log('[YTDLP] yt-dlp falhou:', e.message.slice(0, 80));
    }
  }
  
  // 2. @distube/ytdl-core
  try {
    return await getAudioWithYtdlCore(videoId);
  } catch (e) {
    console.log('[YTDLP] ytdl-core falhou:', e.message.slice(0, 80));
  }
  
  // 3. youtubei.js
  try {
    return await getAudioWithYoutubei(videoId);
  } catch (e) {
    console.log('[YTDLP] youtubei.js falhou:', e.message.slice(0, 80));
  }
  
  throw new Error('Todos os motores de download falharam');
}

// ─── Converter para MP3 ─────────────────────────────────────
async function toMp3(buffer, bitrate = '128k') {
  const ffmpeg = ffmpegBin();
  console.log(`[TO_MP3] a usar ffmpeg: ${ffmpeg} | input: ${buffer.length} bytes | bitrate: ${bitrate}`);
  
  const tmpIn = path.join(os.tmpdir(), `ytdl-in-${Date.now()}.m4a`);
  const tmpOut = path.join(os.tmpdir(), `ytdl-out-${Date.now()}.mp3`);
  
  fs.writeFileSync(tmpIn, buffer);
  
  try {
    const { stdout, stderr } = await execFileAsync(ffmpeg, [
      '-i', tmpIn,
      '-vn',
      '-ab', bitrate,
      '-y',
      tmpOut
    ], { timeout: 30000, maxBuffer: 10 * 1024 * 1024 });
    
    if (!fs.existsSync(tmpOut)) {
      throw new Error(`ffmpeg não criou o MP3 (stderr: ${stderr?.slice(0, 200) || 'vazio'})`);
    }
    
    const mp3Buffer = fs.readFileSync(tmpOut);
    console.log(`[TO_MP3] OK → ${mp3Buffer.length} bytes`);
    
    try { fs.unlinkSync(tmpIn); } catch {}
    try { fs.unlinkSync(tmpOut); } catch {}
    
    return mp3Buffer;
  } catch (e) {
    try { fs.unlinkSync(tmpIn); } catch {}
    try { fs.unlinkSync(tmpOut); } catch {}
    throw e;
  }
}

// ─── Busca com youtubei.js (mais fiável que yt-search) ──────
async function ytsearch(query) {
  try {
    const { Innertube } = require('youtubei.js');
    const yt = await Innertube.create();
    const search = await yt.search(query, { type: 'video', limit: 5 });
    
    return {
      resultados: search.results.map(v => ({
        title: v.title?.text || v.title || 'Unknown',
        duration: v.duration?.text || v.duration || '',
        youtube_url: `https://www.youtube.com/watch?v=${v.id}`,
        thumbnail: v.thumbnails?.[0]?.url || '',
        author: v.author?.name || v.author?.title || ''
      }))
    };
  } catch (e) {
    console.error('[YTDLP] youtubei.js search falhou:', e.message);
    return { resultados: [] };
  }
}

// ─── Busca com searchVideoList ──────────────────────────────
async function searchVideoList(query, maxResults = 8) {
  const r = await ytsearch(query);
  return r.resultados.slice(0, maxResults);
}

// ─── Baixar vídeo MP4 ───────────────────────────────────────
async function getVideoWithYtdlp(videoUrl, maxHeight) {
  const tmpFile = path.join(os.tmpdir(), `ytdl-v-${Date.now()}.mp4`);
  
  try {
    // Tentar 1: Com merge (precisa de ffmpeg)
    let success = false;
    try {
      await execFileAsync(ytdlpBin(), [
        '-f', `bestvideo[height<=${maxHeight}]+bestaudio/best[height<=${maxHeight}]/best`,
        '-o', tmpFile,
        '--no-warnings',
        '--no-playlist',
        '--merge-output-format', 'mp4',
        videoUrl
      ], { timeout: 90000, maxBuffer: 100 * 1024 * 1024 });
      
      if (fs.existsSync(tmpFile)) success = true;
    } catch (mergeErr) {
      // Merge falhou (provavelmente sem ffmpeg)
    }
    
    // Tentar 2: Só vídeo (sem merge)
    if (!success) {
      try {
        await execFileAsync(ytdlpBin(), [
          '-f', `bestvideo[height<=${maxHeight}]/best`,
          '-o', tmpFile,
          '--no-warnings',
          '--no-playlist',
          videoUrl
        ], { timeout: 90000, maxBuffer: 100 * 1024 * 1024 });
        
        if (fs.existsSync(tmpFile)) success = true;
      } catch (videoOnlyErr) {
        // Também falhou
      }
    }
    
    if (!success) throw new Error('yt-dlp não criou o ficheiro');
    const buffer = fs.readFileSync(tmpFile);
    
    const { stdout: metadata } = await execFileAsync(ytdlpBin(), [
      '-j', '--no-playlist', '--no-warnings', videoUrl
    ], { timeout: 30000, maxBuffer: 10 * 1024 * 1024 });
    const info = JSON.parse(metadata);
    
    try { fs.unlinkSync(tmpFile); } catch {}
    
    return {
      buffer, source: 'yt-dlp',
      duration: parseInt(info.duration) || 0,
      title: info.title || 'Unknown',
      thumbnail: info.thumbnail,
      dimensions: { height: parseInt(info.height) || maxHeight }
    };
  } catch (e) {
    try { fs.unlinkSync(tmpFile); } catch {}
    throw e;
  }
}

async function getVideo(videoUrl, quality = '480') {
  const maxHeight = parseInt(quality) || 480;
  const videoId = extractVideoId(videoUrl);
  if (!videoId) throw new Error('URL de YouTube inválida');
  
  console.log(`[YTDLP] A baixar vídeo: ${videoId} (${quality}p)`);
  
  // 1. yt-dlp (vídeo)
  const ytdlp = ytdlpBin();
  if (ytdlp) {
    try {
      return await getVideoWithYtdlp(videoUrl, maxHeight);
    } catch (e) {
      console.log('[YTDLP] yt-dlp vídeo falhou:', e.message.slice(0, 80));
    }
  }
  
  // 2. youtubei.js (vídeo)
  try {
    console.log('[YTDLP] A usar youtubei.js para vídeo...');
    const { Innertube } = require('youtubei.js');
    const yt = await Innertube.create();
    const info = await yt.getBasicInfo(videoId);
    
    const videoFormats = info.streaming_data?.adaptive_formats?.filter(f => f.has_video && !f.has_audio) || [];
    const audioFormats = info.streaming_data?.adaptive_formats?.filter(f => f.has_audio && !f.has_video) || [];
    
    // Escolher melhor vídeo ≤ maxHeight
    videoFormats.sort((a, b) => (parseInt(b.height) || 0) - (parseInt(a.height) || 0));
    const videoFmt = videoFormats.find(f => (parseInt(f.height) || 9999) <= maxHeight) || videoFormats[0];
    
    if (!videoFmt) throw new Error('Nenhum formato de vídeo disponível');
    
    const [videoBuf, audioBuf] = await Promise.all([
      videoFmt.download(),
      audioFormats[0]?.download().catch(() => null)
    ]);
    
    return {
      buffer: videoBuf,
      source: 'youtubei.js',
      duration: parseInt(videoFmt.duration?.seconds) || 0,
      title: info.basic_info?.title || 'Unknown',
      thumbnail: info.basic_info?.thumbnail?.[0]?.url,
      dimensions: { height: parseInt(videoFmt.height) || maxHeight }
    };
  } catch (e) {
    console.log('[YTDLP] youtubei.js vídeo falhou:', e.message.slice(0, 80));
  }
  
  throw new Error('Todos os motores de vídeo falharam');
}

module.exports = {
  getAudio,
  getVideo,
  toMp3,
  ytsearch,
  searchVideoList,
  extractVideoId,
  ffmpegBin,
  ytdlpBin,
  updateYtdlp,
  checkDownloadDeps
};
