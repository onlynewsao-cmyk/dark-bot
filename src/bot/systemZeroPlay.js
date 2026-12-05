/**
 * ╔══════════════════════════════════════════════╗
 * ║   DARK BOT — Play Engine (local-only) 🎵     ║
 * ║   Só motores locais com buffer real          ║
 * ╚══════════════════════════════════════════════╝
 *
 * Busca:   yt-search (npm)
 * Áudio:   yt-dlp → @distube/ytdl-core → youtubei.js
 * Vídeo:   yt-dlp → @distube/ytdl-core → youtubei.js
 *
 * TUDO devolve BUFFER real → WhatsApp recebe mídia garantida.
 * Sem APIs externas que devolvem URL expirada.
 */

'use strict';

const mediaHandler = require('./mediaHandler');
const config = require('../config');
const { profile } = require('../../mediaQuality');

// Cache de metadados para botões (o clique só carrega a URL)
const _videoMeta = new Map();
const META_TTL = 15 * 60 * 1000;
const META_MAX = 120;
function _videoKey(value) {
  const s = String(value || '');
  return s.match(/[?&]v=([\w-]{11})|youtu\.be\/([\w-]{11})|\/shorts\/([\w-]{11})/)?.slice(1).find(Boolean) || s;
}
function _rememberVideos(results) {
  const list = Array.isArray(results) ? results : [];
  if (_videoMeta.size >= META_MAX) _videoMeta.clear();
  for (const item of list) {
    const key = _videoKey(item?.youtube_url || item?.url);
    if (key) _videoMeta.set(key, { ...item, at: Date.now() });
  }
  return list;
}
function _rememberedVideo(value) {
  const entry = _videoMeta.get(_videoKey(value));
  return entry && Date.now() - entry.at < META_TTL ? entry : null;
}

// ─────────────────────────────────────────────
// BUSCA LOCAL — yt-search (npm)
// ─────────────────────────────────────────────
let _ytSearchLib = null;
async function localYtSearch(query) {
  if (!_ytSearchLib) _ytSearchLib = require('yt-search');
  const r = await _ytSearchLib(query);
  return (r.videos || []).map(v => ({
    title: v.title,
    youtube_url: v.url,
    author: v.author?.name,
    duration: v.timestamp,
    thumbnail: v.thumbnail,
    views: v.views,
  }));
}

// ─────────────────────────────────────────────
// ytsearch — apenas local (sem SystemZone)
// ─────────────────────────────────────────────
async function ytsearch(text) {
  console.log('[PLAY] Busca local:', text);
  const results = await localYtSearch(text);
  return { resultados: _rememberVideos(results) };
}

// ─────────────────────────────────────────────
// ytAudio — MOTOR LOCAL (devolve BUFFER)
// Ordem: yt-dlp → @distube/ytdl-core → youtubei.js
// ─────────────────────────────────────────────
async function ytAudio(urlOrQuery, quality = '128k') {
  const q = profile(quality, '720');

  // Lazy load ytdl (pesado — só quando necessário)
  const ytdl = require('./ytdl');

  console.log(`[PLAY AUDIO] ${urlOrQuery.slice(0, 60)}... quality=${q.audio}`);

  const result = await ytdl.getAudio(urlOrQuery, q.audio);

  if (!result?.buffer || result.buffer.length < 1024) {
    throw new Error('motor local não entregou buffer válido');
  }

  console.log(`[PLAY AUDIO] OK source=${result.source} bytes=${result.buffer.length} title=${result.title?.slice(0, 40)}`);

  return {
    buffer: result.buffer,
    title: result.title || 'Áudio',
    author: result.author || '',
    duration: result.duration || '',
    thumbnail: result.thumbnail || '',
    mimetype: 'audio/mpeg',
    quality: q.audio,
    source: result.source || 'local',
  };
}

// ─────────────────────────────────────────────
// ytVideo — MOTOR LOCAL (devolve BUFFER)
// ─────────────────────────────────────────────
async function ytVideo(urlOrQuery, quality = '720') {
  const q = profile(quality, '720');
  const ytdl = require('./ytdl');

  console.log(`[PLAY VIDEO] ${urlOrQuery.slice(0, 60)}... quality=${q.video}`);

  const result = await ytdl.getVideo(urlOrQuery, q.video);

  if (!result?.buffer || result.buffer.length < 1024) {
    throw new Error('motor local não entregou buffer de vídeo');
  }

  console.log(`[PLAY VIDEO] OK source=${result.source} bytes=${result.buffer.length}`);

  return {
    buffer: result.buffer,
    title: result.title || 'Vídeo',
    author: result.author || '',
    duration: result.duration || '',
    thumbnail: result.thumbnail || '',
    quality: q.video,
    source: result.source || 'local',
  };
}

// ─────────────────────────────────────────────
// HELPERS para o card de play
// ─────────────────────────────────────────────
function formatDuration(sec) {
  if (!sec) return '?';
  const s = Number(sec);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}

function formatViews(n) {
  if (!n) return '';
  const num = Number(n);
  if (num >= 1e9) return (num / 1e9).toFixed(1) + 'B';
  if (num >= 1e6) return (num / 1e6).toFixed(1) + 'M';
  if (num >= 1e3) return (num / 1e3).toFixed(1) + 'K';
  return String(num);
}

// ─────────────────────────────────────────────
// sendPlayCard — card com 2 botões (Áudio / Vídeo)
// ─────────────────────────────────────────────
async function sendPlayCard(sock, jid, video, prefix, Q, bodyExtra, footer, options = {}) {
  if (options.videoOnly) {
    // Só vídeo — envia directo (usado por !play)
    try {
      const r = await ytVideo(video.youtube_url, Q.video);
      await sock.sendMessage(jid, {
        video: r.buffer,
        caption: video.title + '\n\n' + footer,
        mimetype: 'video/mp4',
      });
    } catch (e) {
      console.warn('[PLAY VIDEO] falhou:', e.message?.slice(0, 80));
      await sock.sendMessage(jid, { text: '❌ Vídeo falhou. Tenta !gyt <url>' });
    }
    return;
  }

  // Card com botões Áudio / Vídeo
  const thumbUrl = video.thumbnail || '';
  const dur = formatDuration(video.durationSecs || 0);
  const views = formatViews(video.views || 0);

  const caption = [
    `🎵 *${video.title}*`,
    video.author ? `👤 ${video.author}` : '',
    dur && dur !== '?' ? `⏱️ ${dur}` : '',
    views ? `👁️ ${views}` : '',
    bodyExtra ? `\n${bodyExtra}` : '',
    '',
    footer || '',
  ].filter(Boolean).join('\n');

  try {
    await sock.sendMessage(jid, {
      image: thumbUrl ? { url: thumbUrl } : undefined,
      caption,
      contextInfo: {
        externalAdReply: {
          title: video.title,
          body: video.author || '',
          thumbnailUrl: thumbUrl || undefined,
          mediaType: 1,
          sourceUrl: video.youtube_url,
        },
      },
    });
  } catch (e) {
    console.warn('[PLAY CARD] imagem falhou, fallback texto:', e.message?.slice(0, 60));
    await sock.sendMessage(jid, { text: caption });
  }
}

// ─────────────────────────────────────────────
// sendAudioCard — envia áudio com metadados
// ─────────────────────────────────────────────
async function sendAudioCard(sock, jid, quoted, r) {
  if (!r?.buffer) throw new Error('sendAudioCard sem buffer');

  const title = r.title || 'Áudio';
  const ext = (r.mimetype || '').includes('mp4') ? 'm4a' : 'mp3';
  const fileName = `${title.replace(/[/\\?%*:|"<>\n]/g, '-').slice(0, 60)}.${ext}`;

  console.log(`[AUDIO SEND] ${fileName} bytes=${r.buffer.length} mime=${r.mimetype || 'audio/mpeg'}`);

  try {
    await sock.sendMessage(jid, {
      audio: r.buffer,
      mimetype: r.mimetype || 'audio/mpeg',
      fileName,
      ptt: false,
    }, { quoted });
    console.log('[AUDIO SEND] ✅ entregue');
  } catch (err) {
    console.warn('[AUDIO SEND] áudio recusado, fallback documento:', err.message?.slice(0, 60));
    await sock.sendMessage(jid, {
      document: r.buffer,
      mimetype: r.mimetype || 'audio/mpeg',
      fileName,
      caption: `🎵 ${title}`,
    }, { quoted });
    console.log('[AUDIO SEND] ✅ entregue como documento');
  }
}

// ─────────────────────────────────────────────
// EXPORTS
// ─────────────────────────────────────────────
module.exports = {
  ytsearch,
  ytAudio,
  ytVideo,
  sendPlayCard,
  sendAudioCard,
  _rememberedVideo,
};
