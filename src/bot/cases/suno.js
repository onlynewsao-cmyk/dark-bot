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
    if (url.includes('/s/')) {
      const shareCode = url.match(/\/s\/([a-zA-Z0-9]+)/)?.[1];
      if (!shareCode) throw new Error('Link share inválido');
      
      const resp = await fetch(url, { 
        redirect: 'follow',
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' }
      });
      
      const finalUrl = resp.url || '';
      const clipId = finalUrl.match(/\/song\/([a-f0-9-]+)/)?.[1];
      if (!clipId) throw new Error(`redirect não lido (status=${resp.status} → ${finalUrl.slice(0, 80) || 'sem url'})`);
      return { clipId, songUrl: finalUrl };
    }
    
    const clipId = url.match(/\/song\/([a-f0-9-]+)/)?.[1];
    if (!clipId) throw new Error('Link inválido');
    return { clipId, songUrl: `https://suno.com/song/${clipId}` };
  }

  async function fetchMetadata(clipId) {
    const resp = await fetch(`https://suno.com/song/${clipId}`, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' }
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
    let artist = 'Suno AI';
    const m = pageTitle.match(/^(.+?)\s+by\s+(.+?)\s*\|\s*Suno/i);
    if (m) {
      if (!title) title = m[1].trim();
      artist = m[2].trim();
    }
    if (!title) title = 'Suno Music';

    return { title, artist, imageUrl: ogImage || null };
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
    try { ffmpegPath = require('ffmpeg-static'); } catch { return null; }
    
    const tmpIn = path.join(os.tmpdir(), `suno-in-${Date.now()}.m4a`);
    const tmpOut = path.join(os.tmpdir(), `suno-out-${Date.now()}.mp3`);
    
    fs.writeFileSync(tmpIn, buffer);
    
    return new Promise((resolve, reject) => {
      const proc = spawn(ffmpegPath, ['-i', tmpIn, '-vn', '-ab', '192k', '-ar', '48000', '-y', tmpOut], { timeout: 30000 });
      
      proc.on('close', (code) => {
        if (code === 0 && fs.existsSync(tmpOut)) {
          const mp3 = fs.readFileSync(tmpOut);
          try { fs.unlinkSync(tmpIn); } catch {}
          try { fs.unlinkSync(tmpOut); } catch {}
          resolve(mp3);
        } else {
          try { fs.unlinkSync(tmpIn); } catch {}
          try { fs.unlinkSync(tmpOut); } catch {}
          resolve(null);
        }
      });
      proc.on('error', () => {
        try { fs.unlinkSync(tmpIn); } catch {}
        try { fs.unlinkSync(tmpOut); } catch {}
        resolve(null);
      });
    });
  }

  // ═══ !suno COMMAND ═══
  // Usa EXACTAMENTE a mesma assinatura do downloads.js (que funciona)
  registerCase(['suno', 'sunodl', 'sunomusic', 'sunoai', 'sunodownload'], async ({
    sock, m, msg, ctx, text, args, prefix, reply, react, from, isOwner
  }) => {

    const url = ((text || '') + ' ' + (args || []).join(' ')).trim();

    if (!url) {
      return reply(
        '🎵 *SUNO AI DOWNLOADER*\n\n' +
        '`!suno <link>`\n\n' +
        '🔗 `!suno https://suno.com/s/abc123`\n' +
        '🔗 `!suno https://suno.com/song/uuid`\n\n' +
        '💡 M4A → MP3 192kbps automático'
      );
    }

    if (!url.includes('suno.com')) {
      return reply('❌ Link inválido. Deve ser do suno.com');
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
      const metadataP = clipId ? fetchMetadata(clipId).catch(() => null) : Promise.resolve(null);
      const [meta0, audio] = await Promise.all([metadataP, downloadP]);
      const metadata = meta0 || { title: 'suno-audio', artist: 'Suno AI', imageUrl: null };

      logSuno('info', `[SUNO] download=${audio.buffer.length} bytes source=${audio.source}`);

      // 3. Converter M4A → MP3
      let finalBuffer = audio.buffer;
      let finalMime = 'audio/mpeg';

      if (audio.ext === 'm4a') {
        const mp3 = await convertToMp3(audio.buffer);
        if (mp3 && mp3.length > 10000) {
          finalBuffer = mp3;
          logSuno('info', `[SUNO] convertido ${audio.buffer.length}→${mp3.length} bytes`);
        }
      }

      // 4. Capa
      let coverBuffer = null;
      if (metadata.imageUrl) {
        try {
          const coverResp = await fetch(metadata.imageUrl, {
            headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }
          });
          if (coverResp.ok) coverBuffer = Buffer.from(await coverResp.arrayBuffer());
        } catch {}
      }

      // 5. Enviar áudio — padrão robusto com múltiplos fallbacks
      const safeTitle = metadata.title.replace(/[/\\?%*:|"<>\n]/g, '-').slice(0, 60);
      const fileName = `${safeTitle}.mp3`;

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

      // 6. Capa separada
      if (coverBuffer) {
        try {
          await sock.sendMessage(from, {
            image: coverBuffer,
            caption: `🖼️ *${metadata.title}*\n👤 ${metadata.artist}\n\n🎵 Suno AI`
          }, { quoted: msg });
        } catch {}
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
