/**
 * SUNO AI DOWNLOADER v13.26 — VERSÃO FINAL
 * Comandos: !suno <url> | !sunodl <url> | !sunomusic <url>
 * 
 * Baixa músicas do Suno.ai a partir de links públicos
 * Usa exactamente o mesmo padrão do downloads.js (!play) que funciona.
 */

'use strict';

const { spawn } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const os = require('os');
const sunoCard = require('../sunoCard');

function normalizarUrlSuno(input) {
  const raw = String(input || '').trim();
  const match = raw.match(/(?:^|[\s<(])((?:https?:\/\/)?(?:www\.)?suno\.com\/(?:s|song)\/[a-z0-9_-]+(?:\?[^\s<>()]*)?)/i);
  if (!match) return '';

  const candidate = match[1].replace(/[),.;!?]+$/, '');
  let parsed;
  try { parsed = new URL(/^https?:\/\//i.test(candidate) ? candidate : `https://${candidate}`); } catch { return ''; }
  if (!['suno.com', 'www.suno.com'].includes(parsed.hostname.toLowerCase())) return '';
  if (!/^\/(?:s|song)\/[a-z0-9_-]+$/i.test(parsed.pathname)) return '';
  if (parsed.protocol === 'http:') parsed.protocol = 'https:';
  if (parsed.protocol !== 'https:') return '';
  parsed.hash = '';
  return parsed.toString();
}

module.exports = function (registerCase) {

  // Log que também entra no buffer do bot → visível em GET /api/bot/status
  // (recentLogs). Sem isto, os erros do !suno só iam para a consola do Render.
  function logSuno(level, msg) {
    try {
      const b = require('../whatsapp').getBot?.();
      if (b && typeof b.log === 'function') { b.log(level, msg); return; } // já escreve na consola
    } catch {}
    const fn = level === 'error' ? console.error : console.log;
    fn(msg);
  }

  // ═══ HELPERS INTERNOS ═══

  async function extractClipId(url) {
    const parsed = new URL(url);
    if (parsed.pathname.startsWith('/s/')) {
      const shareCode = parsed.pathname.match(/^\/s\/([a-zA-Z0-9_-]+)/)?.[1];
      if (!shareCode) throw new Error('Link share inválido');

      const resp = await fetch(parsed.toString(), {
        redirect: 'follow',
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
        signal: AbortSignal.timeout(15000),
      });

      const finalUrl = resp.url || '';
      let finalPath = '';
      let clipId = null;
      try {
        const final = new URL(finalUrl);
        finalPath = final.pathname.startsWith('/song/') ? '/song/[clip]' : final.pathname;
        clipId = final.pathname.match(/^\/song\/([a-f0-9-]+)/i)?.[1] || null;
      } catch {}
      if (!resp.ok || !clipId) throw new Error(`redirect não lido (status=${resp.status} → ${finalPath || 'sem url'})`);
      return { clipId, songUrl: finalUrl };
    }

    const clipId = parsed.pathname.match(/^\/song\/([a-f0-9-]+)/i)?.[1];
    if (!clipId) throw new Error('Link inválido');
    return { clipId, songUrl: parsed.toString() };
  }

  async function fetchMetadata(clipIdOrUrl) {
    const reference = String(clipIdOrUrl || '');
    const pageUrl = /^https?:\/\//i.test(reference)
      ? normalizarUrlSuno(reference)
      : `https://suno.com/song/${encodeURIComponent(reference)}`;
    if (!pageUrl) throw new Error('Link Suno inválido');
    const resp = await fetch(pageUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
      signal: AbortSignal.timeout(15000),
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const html = await resp.text();

    const ogTitle = html.match(/<meta property="og:title" content="([^"]+)"/)?.[1];
    const ogImage = html.match(/<meta property="og:image" content="([^"]+)"/)?.[1];
    // v13.28: <title> real tem "Título by artista | Suno" — og:description é
    // texto genérico de marketing e dava artista errado.
    const pageTitle = html.match(/<title>([^<]+)<\/title>/)?.[1] || '';

    // Música removida/devolvida devolve HTTP 200 com "Page Not Found".
    if (/page not found/i.test(ogTitle || '') || /page not found/i.test(pageTitle)) {
      throw new Error('404: música não encontrada ou removida');
    }

    let title = (ogTitle && !/suno \| ai music generator/i.test(ogTitle)) ? ogTitle : '';
    let artist = 'Autor não identificado';
    const m = pageTitle.match(/^(.+?)\s+by\s+(.+?)\s*\|\s*Suno/i);
    if (m) {
      if (!title) title = m[1].trim();
      artist = m[2].trim();
    }
    if (!title) title = 'Suno Music';

    return { title, artist, imageUrl: ogImage || null, durationSeconds: sunoCard.duracaoDoHtml(html) };
  }

  async function trySunodl(clipId) {
    return new Promise((resolve) => {
      // aceita clip_id OU link share directo → nome de ficheiro sempre seguro
      const tag = String(clipId).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || 'x';
      const outFile = path.join(os.tmpdir(), `suno-${tag}-${Date.now()}.m4a`);
      const sunodlPath = path.join(process.cwd(), 'node_modules', 'sunodl', 'bin', 'sunodl.js');
      
      if (!fs.existsSync(sunodlPath)) {
        console.log('[SUNO] sunodl não instalado');
        return resolve(null);
      }
      
      const proc = spawn(process.execPath, [sunodlPath, clipId, '-o', outFile], {
        cwd: process.cwd(), timeout: 30000
      });
      
      let stderr = '';
      proc.stderr.on('data', (d) => { stderr += d.toString(); });
      
      proc.on('close', (code) => {
        if (code === 0 && fs.existsSync(outFile)) {
          const stat = fs.statSync(outFile);
          if (stat.size > 100000) {
            const buffer = fs.readFileSync(outFile);
            try { fs.unlinkSync(outFile); } catch {}
            resolve({ buffer, source: 'sunodl', ext: 'm4a' });
            return;
          }
        }
        try { fs.unlinkSync(outFile); } catch {}
        resolve(null);
      });
      
      proc.on('error', () => { try { fs.unlinkSync(outFile); } catch {}; resolve(null); });
    });
  }

  async function tryEncryptedApi(clipId) {
    try {
      const resp = await fetch('https://studio-api.suno.ai/api/mango/rights', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          'Accept': 'application/json',
          'Origin': 'https://suno.com',
          'Referer': `https://suno.com/song/${clipId}`
        },
        body: JSON.stringify({ clip_id: clipId })
      });
      
      if (!resp.ok) return null;
      const rights = await resp.json();
      if (!rights.key || !rights.iv || !rights.glt) return null;
      
      const masterKey = crypto.createHash('sha256').update(rights.glt).digest();
      const keyBuf = Buffer.from(rights.key, 'base64');
      const ivBuf = Buffer.from(rights.iv, 'base64');
      
      const unwrappedKey = Buffer.alloc(16);
      for (let i = 0; i < 16; i++) unwrappedKey[i] = keyBuf[i] ^ masterKey[i];
      
      const audioResp = await fetch(`https://cdn1.suno.ai/${clipId}.m4a`, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }
      });
      
      if (!audioResp.ok) return null;
      const encrypted = Buffer.from(await audioResp.arrayBuffer());
      const decipher = crypto.createDecipheriv('aes-128-ctr', unwrappedKey, ivBuf.slice(0, 16));
      const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
      
      if (decrypted.length < 100000) return null;
      return { buffer: decrypted, source: 'encrypted', ext: 'm4a' };
    } catch { return null; }
  }

  async function convertToMp3(buffer) {
    let ffmpegPath;
    try { ffmpegPath = require('ffmpeg-static'); } catch { return { buffer: null, durationSeconds: null }; }

    const tmpIn = path.join(os.tmpdir(), `suno-in-${Date.now()}.m4a`);
    const tmpOut = path.join(os.tmpdir(), `suno-out-${Date.now()}.mp3`);
    try { fs.writeFileSync(tmpIn, buffer); } catch { return { buffer: null, durationSeconds: null }; }

    return new Promise((resolve) => {
      let stderr = '';
      let finished = false;
      const cleanup = () => {
        try { fs.unlinkSync(tmpIn); } catch {}
        try { fs.unlinkSync(tmpOut); } catch {}
      };
      const finish = (mp3) => {
        if (finished) return;
        finished = true;
        const durationSeconds = sunoCard.duracaoDoFfmpeg(stderr);
        cleanup();
        resolve({ buffer: mp3, durationSeconds });
      };

      let proc;
      try {
        proc = spawn(ffmpegPath, ['-hide_banner', '-i', tmpIn, '-vn', '-ab', '192k', '-ar', '48000', '-y', tmpOut], { timeout: 30000 });
      } catch { finish(null); return; }
      proc.stderr?.on('data', (chunk) => {
        if (stderr.length < 12000) stderr += chunk.toString().slice(0, 12000 - stderr.length);
      });
      proc.on('close', (code) => {
        if (code === 0 && fs.existsSync(tmpOut)) {
          try {
            const mp3 = fs.readFileSync(tmpOut);
            finish(mp3.length > 10000 ? mp3 : null);
          } catch { finish(null); }
        } else finish(null);
      });
      proc.on('error', () => finish(null));
    });
  }

  // ═══ !suno COMMAND ═══
  // Usa EXACTAMENTE a mesma assinatura do downloads.js (que funciona)
  registerCase(['suno', 'sunodl', 'sunomusic', 'sunoai', 'sunodownload'], async ({
    sock, m, msg, ctx, text, args, prefix, reply, react, from, isOwner
  }) => {

    const input = ((text || '') + ' ' + (args || []).join(' ')).trim();
    const url = normalizarUrlSuno(input);

    if (!input) {
      return reply(
        '🎵 *SUNO AI DOWNLOADER*\n\n' +
        '`!suno <link>`\n\n' +
        '🔗 `!suno https://suno.com/s/abc123`\n' +
        '🔗 `!suno https://suno.com/song/uuid`\n\n' +
        '💡 M4A → MP3 192kbps automático'
      );
    }

    if (!url) {
      return reply('❌ Link inválido. Usa um link suno.com/s/... ou suno.com/song/...');
    }

    // React usando m.react (mesmo padrão do !play)
    sock.sendMessage(from, { react: { text: '⏳', key: m.key } });

    try {
      // 1. Clip ID — Opcional. A página do Suno pode bloquear o IP do servidor
      //    (Cloudflare); nesse caso seguimos com o link directo (o sunodl aceita
      //    /s/ e /song/ — testado). Nunca matamos o pedido por causa disto.
      let clipId = null;
      try {
        const ex = await extractClipId(url);
        clipId = ex.clipId;
        logSuno('info', `[SUNO] clipId=${clipId}`);
      } catch (e) {
        if (!url.includes('/s/') && !url.includes('/song/')) throw e;
        logSuno('warn', `[SUNO] clipId não lido (${e.message}) — a tentar sunodl com o link directo`);
      }

      // 2. Download (clip_id → link directo → API encriptada) + metadados
      //    opcionais em paralelo (página bloqueada não derruba o download)
      const downloadP = (async () => {
        let result = clipId ? await trySunodl(clipId) : null;
        if (!result) result = await trySunodl(url);
        if (result) return result;
        if (clipId) {
          result = await tryEncryptedApi(clipId);
          if (result) return result;
        }
        throw new Error('download_failed');
      })();
      const metadataP = fetchMetadata(clipId || url).catch(() => null);
      const [meta0, audio] = await Promise.all([metadataP, downloadP]);
      if (!meta0) logSuno('warn', '[SUNO] metadados indisponíveis; cartão seguirá sem capa e autor identificado');
      const metadata = meta0 || { title: 'Música do Suno', artist: 'Autor não identificado', imageUrl: null, durationSeconds: null };

      logSuno('info', `[SUNO] download=${audio.buffer.length} bytes source=${audio.source}`);

      // 3. Converter M4A → MP3 e obter a duração do cabeçalho do áudio.
      let finalBuffer = audio.buffer;
      let finalMime = audio.ext === 'm4a' ? 'audio/mp4' : 'audio/mpeg';
      let durationSeconds = metadata.durationSeconds || null;

      if (audio.ext === 'm4a') {
        const converted = await convertToMp3(audio.buffer);
        durationSeconds = converted?.durationSeconds || durationSeconds;
        if (converted?.buffer && converted.buffer.length > 10000) {
          finalBuffer = converted.buffer;
          finalMime = 'audio/mpeg';
          logSuno('info', `[SUNO] convertido ${audio.buffer.length}→${converted.buffer.length} bytes`);
        }
      }

      // 4. Capa + cartão de metadados da faixa.
      let coverBuffer = null;
      if (metadata.imageUrl) {
        try {
          const coverResp = await fetch(metadata.imageUrl, {
            headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
            signal: AbortSignal.timeout(10000),
          });
          const contentLength = Number(coverResp.headers.get('content-length') || 0);
          if (coverResp.ok && (!contentLength || contentLength <= 15 * 1024 * 1024)) {
            const candidate = Buffer.from(await coverResp.arrayBuffer());
            if (candidate.length <= 15 * 1024 * 1024) coverBuffer = candidate;
          }
        } catch {}
      }

      const cardInfo = { title: metadata.title, artist: metadata.artist, durationSeconds };
      const cardCaption = sunoCard.legenda(cardInfo);
      const cardImage = coverBuffer ? await sunoCard.criarImagem(coverBuffer, cardInfo) : null;
      let cardSent = false;
      if (cardImage) {
        try {
          await sock.sendMessage(from, {
            image: cardImage, mimetype: 'image/jpeg', fileName: 'dark-net-suno-card.jpg', caption: cardCaption,
          }, { quoted: msg });
          cardSent = true;
        } catch (e) {
          logSuno('warn', `[SUNO] cartão personalizado falhou (${String(e?.message || e).slice(0, 60)})`);
        }
      }
      if (!cardSent && coverBuffer) {
        try {
          await sock.sendMessage(from, { image: coverBuffer, caption: cardCaption }, { quoted: msg });
          cardSent = true;
        } catch {}
      }
      if (!cardSent) {
        try { await sock.sendMessage(from, { text: cardCaption }, { quoted: msg }); } catch {}
      }

      // 5. Enviar áudio — padrão robusto com múltiplos fallbacks
      const safeTitle = metadata.title.replace(/[/\\?%*:|"<>\n]/g, '-').slice(0, 60);
      const fileName = `${safeTitle}.${finalMime === 'audio/mpeg' ? 'mp3' : 'm4a'}`;

      const tryAudio = async () => sock.sendMessage(from, {
        audio: finalBuffer, mimetype: finalMime, fileName, ptt: false,
      }, { quoted: msg });

      const tryDoc = async (mime) => sock.sendMessage(from, {
        document: finalBuffer, mimetype: mime, fileName,
        caption: `🎵 ${metadata.title}\n👤 ${metadata.artist}`,
      }, { quoted: msg });

      try {
        await tryAudio();
        logSuno('info', '[SUNO] áudio inline enviado');
      } catch (audioErr) {
        console.warn('[SUNO] áudio falhou:', audioErr.message?.slice(0, 80));
        try {
          await tryDoc(finalMime);
          console.log('[SUNO] entregue como documento');
        } catch (docErr) {
          console.warn('[SUNO] documento falhou:', docErr.message?.slice(0, 60));
          try {
            await tryDoc('application/octet-stream');
            console.log('[SUNO] entregue como octet-stream');
          } catch (octErr) {
            console.error('[SUNO] octet-stream falhou:', octErr.message?.slice(0, 60));
            throw new Error('não foi possível entregar a mídia');
          }
        }
      }

      // React final
      sock.sendMessage(from, { react: { text: '✅', key: m.key } });

    } catch (e) {
      logSuno('error', `[SUNO ERROR] ${e.message}`);
      sock.sendMessage(from, { react: { text: '❌', key: m.key } });

      let errMsg = '❌ ';
      if (e.message === 'download_failed') {
        errMsg += 'Suno encriptado. Instala sunodl no servidor.';
      } else if (e.message.includes('Link')) {
        errMsg += 'Link inválido — formato: suno.com/s/CODIGO ou suno.com/song/uuid';
      } else if (e.message.includes('404')) {
        errMsg += 'Música não encontrada.';
      } else {
        errMsg += e.message?.slice(0, 60) || 'Erro.';
      }
      await reply(errMsg);
    }
  });
};

module.exports.normalizarUrlSuno = normalizarUrlSuno;
