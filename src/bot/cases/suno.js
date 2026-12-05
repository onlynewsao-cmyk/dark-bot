/**
 * SUNO AI DOWNLOADER v13.26 - CORRIGIDO
 * Comandos: !suno <url> | !sunodl <url> | !sunomusic <url>
 * 
 * Baixa músicas do Suno.ai a partir de links públicos
 * Estratégia simplificada e robusta
 */

'use strict';

const { spawn } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const os = require('os');

module.exports = function (registerCase) {

  /**
   * Extrai o clip ID de qualquer URL do Suno
   */
  async function extractClipId(url) {
    if (url.includes('/s/')) {
      const shareCode = url.match(/\/s\/([a-zA-Z0-9]+)/)?.[1];
      if (!shareCode) throw new Error('Link share inválido');
      
      const resp = await fetch(url, { 
        redirect: 'follow',
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' }
      });
      
      const finalUrl = resp.url;
      const clipId = finalUrl.match(/\/song\/([a-f0-9-]+)/)?.[1];
      if (!clipId) throw new Error('Não consegui encontrar a música');
      return { clipId, shareCode, songUrl: finalUrl };
    }
    
    const clipId = url.match(/\/song\/([a-f0-9-]+)/)?.[1];
    if (!clipId) throw new Error('Link inválido. Use suno.com/song/UUID ou suno.com/s/CODE');
    return { clipId, songUrl: `https://suno.com/song/${clipId}` };
  }

  /**
   * Busca metadados (título, artista, capa)
   */
  async function fetchMetadata(clipId) {
    const url = `https://suno.com/song/${clipId}`;
    const resp = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' }
    });
    
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const html = await resp.text();
    
    const ogTitle = html.match(/<meta property="og:title" content="([^"]+)"/)?.[1];
    const ogImage = html.match(/<meta property="og:image" content="([^"]+)"/)?.[1];
    const ogDesc = html.match(/<meta property="og:description" content="([^"]+)"/)?.[1];
    
    return {
      title: ogTitle || 'Suno Music',
      artist: ogDesc?.split(' - ')[0] || 'Suno AI',
      description: ogDesc || '',
      imageUrl: ogImage || null
    };
  }

  /**
   * Método 1: Usar sunodl CLI (desencripta áudio)
   */
  async function trySunodl(clipId) {
    return new Promise((resolve) => {
      const tmpDir = os.tmpdir();
      const outFile = path.join(tmpDir, `suno-${clipId}-${Date.now()}.m4a`);
      
      const sunodlPath = path.join(process.cwd(), 'node_modules', 'sunodl', 'bin', 'sunodl.js');
      const nodePath = process.execPath;
      
      if (!fs.existsSync(sunodlPath)) {
        console.log('[SUNO] sunodl não instalado');
        return resolve(null);
      }
      
      console.log(`[SUNO] Tentando sunodl CLI...`);
      
      const proc = spawn(nodePath, [sunodlPath, clipId, '-o', outFile], {
        cwd: process.cwd(),
        timeout: 30000
      });
      
      let stdout = '', stderr = '';
      
      proc.stdout.on('data', (data) => { stdout += data.toString(); });
      proc.stderr.on('data', (data) => { stderr += data.toString(); });
      
      proc.on('close', (code) => {
        if (code === 0 && fs.existsSync(outFile)) {
          const stat = fs.statSync(outFile);
          if (stat.size > 100000) {
            const buffer = fs.readFileSync(outFile);
            console.log(`[SUNO] sunodl OK: ${buffer.length} bytes`);
            try { fs.unlinkSync(outFile); } catch {}
            resolve({ buffer, source: 'sunodl', ext: 'm4a' });
          } else {
            console.log(`[SUNO] sunodl: ficheiro muito pequeno (${stat.size} bytes)`);
            try { fs.unlinkSync(outFile); } catch {}
            resolve(null);
          }
        } else {
          console.log(`[SUNO] sunodl falhou: code=${code}`);
          resolve(null);
        }
      });
      
      proc.on('error', (err) => {
        console.log(`[SUNO] sunodl erro: ${err.message}`);
        resolve(null);
      });
    });
  }

  /**
   * Método 2: CDN directa (músicas antigas não encriptadas)
   */
  async function tryCdnDirect(clipId) {
    const cdnUrls = [
      `https://cdn1.suno.ai/${clipId}.mp3`,
      `https://cdn2.suno.ai/${clipId}.mp3`,
      `https://cdn1.suno.ai/${clipId}.m4a`,
    ];
    
    for (const cdnUrl of cdnUrls) {
      try {
        const resp = await fetch(cdnUrl, { 
          method: 'HEAD',
          redirect: 'follow',
          headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }
        });
        
        if (resp.ok && resp.status === 200) {
          const contentLength = parseInt(resp.headers.get('content-length') || '0');
          if (contentLength > 100000) {
            console.log(`[SUNO] CDN directa OK: ${cdnUrl} (${(contentLength / 1024).toFixed(0)}KB)`);
            const audioResp = await fetch(cdnUrl, {
              headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }
            });
            const buffer = Buffer.from(await audioResp.arrayBuffer());
            const ext = cdnUrl.endsWith('.mp3') ? 'mp3' : 'm4a';
            return { buffer, source: 'cdn', ext };
          }
        }
      } catch (e) {
        continue;
      }
    }
    
    return null;
  }

  /**
   * Método 3: API interna do Suno (músicas encriptadas)
   */
  async function tryEncryptedApi(clipId) {
    try {
      console.log('[SUNO] Tentando API encriptada...');
      
      const rightsResp = await fetch('https://studio-api.suno.ai/api/mango/rights', {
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
      
      if (!rightsResp.ok) {
        console.log(`[SUNO] /api/mango/rights status: ${rightsResp.status}`);
        return null;
      }
      
      const rights = await rightsResp.json();
      
      if (!rights.key || !rights.iv || !rights.glt) {
        return null;
      }
      
      const { key: wrappedKey, iv: wrappedIv, glt } = rights;
      const masterKey = crypto.createHash('sha256').update(glt).digest();
      
      const keyBuf = Buffer.from(wrappedKey, 'base64');
      const ivBuf = Buffer.from(wrappedIv, 'base64');
      
      const unwrappedKey = Buffer.alloc(16);
      for (let i = 0; i < 16; i++) {
        unwrappedKey[i] = keyBuf[i] ^ masterKey[i];
      }
      
      const audioUrl = `https://cdn1.suno.ai/${clipId}.m4a`;
      const audioResp = await fetch(audioUrl, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }
      });
      
      if (!audioResp.ok) return null;
      
      const encrypted = Buffer.from(await audioResp.arrayBuffer());
      
      const decipher = crypto.createDecipheriv('aes-128-ctr', unwrappedKey, ivBuf.slice(0, 16));
      const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
      
      console.log(`[SUNO] Desencriptado: ${decrypted.length} bytes`);
      return { buffer: decrypted, source: 'encrypted', ext: 'm4a' };
      
    } catch (e) {
      console.log('[SUNO] Erro em tryEncryptedApi:', e.message);
      return null;
    }
  }

  /**
   * Converte M4A → MP3 usando ffmpeg-static
   */
  async function convertToMp3(inputBuffer) {
    return new Promise((resolve, reject) => {
      let ffmpegPath;
      try {
        ffmpegPath = require('ffmpeg-static');
      } catch (e) {
        return reject(new Error('ffmpeg-static não instalado'));
      }
      
      const tmpIn = path.join(os.tmpdir(), `suno-convert-${Date.now()}.m4a`);
      const tmpOut = path.join(os.tmpdir(), `suno-convert-${Date.now()}.mp3`);
      
      fs.writeFileSync(tmpIn, inputBuffer);
      
      const proc = spawn(ffmpegPath, [
        '-i', tmpIn,
        '-vn',
        '-ab', '192k',
        '-ar', '48000',
        '-y',
        tmpOut
      ], { timeout: 30000 });
      
      let stderr = '';
      proc.stderr.on('data', (data) => { stderr += data.toString(); });
      
      proc.on('close', (code) => {
        if (code === 0 && fs.existsSync(tmpOut)) {
          const mp3Buffer = fs.readFileSync(tmpOut);
          try { fs.unlinkSync(tmpIn); } catch {}
          try { fs.unlinkSync(tmpOut); } catch {}
          resolve(mp3Buffer);
        } else {
          try { fs.unlinkSync(tmpIn); } catch {}
          try { fs.unlinkSync(tmpOut); } catch {}
          reject(new Error(`ffmpeg exit ${code}`));
        }
      });
      
      proc.on('error', (err) => {
        try { fs.unlinkSync(tmpIn); } catch {}
        try { fs.unlinkSync(tmpOut); } catch {}
        reject(err);
      });
    });
  }

  /**
   * Download principal — tenta todos os métodos
   */
  async function downloadSunoAudio(clipId) {
    console.log(`[SUNO] A baixar: ${clipId}`);
    
    const sunodlResult = await trySunodl(clipId);
    if (sunodlResult) {
      console.log('[SUNO] ✅ sunodl funcionou');
      return sunodlResult;
    }
    
    const cdnResult = await tryCdnDirect(clipId);
    if (cdnResult) {
      console.log('[SUNO] ✅ CDN funcionou');
      return cdnResult;
    }
    
    const encResult = await tryEncryptedApi(clipId);
    if (encResult) {
      console.log('[SUNO] ✅ API encriptada funcionou');
      return encResult;
    }
    
    throw new Error('Não consegui baixar o áudio. O Suno protege com encriptação.');
  }

  // ═══ !suno <url> ═══
  registerCase(['suno', 'sunodl', 'sunomusic', 'sunoai', 'sunodownload'], async ({ sock, msg, ctx, args, prefix, reply, react, chat }) => {
    const url = (args || []).join(' ').trim();
    
    if (!url) {
      return reply(
        '🎵 *SUNO AI DOWNLOADER*\n\n' +
        'Baixe músicas do Suno.ai\n\n' +
        '📝 *Como usar:*\n' +
        '`!suno <link>`\n\n' +
        '🔗 *Exemplos:*\n' +
        '• `!suno https://suno.com/s/abc123`\n' +
        '• `!suno https://suno.com/song/uuid-aqui`\n\n' +
        '💡 *Conversão automática:*\n' +
        '• M4A → MP3 192kbps\n' +
        '• Requer: ffmpeg-static (já incluído)'
      );
    }
    
    if (!url.includes('suno.com')) {
      return reply('❌ Link inválido. Deve ser do suno.com');
    }
    
    react('⏳');
    
    try {
      await reply('🔍 A processar link...');
      const { clipId, songUrl } = await extractClipId(url);
      
      await reply('📥 A baixar música...');
      const [metadata, audio] = await Promise.all([
        fetchMetadata(clipId),
        downloadSunoAudio(clipId)
      ]);
      
      console.log(`[SUNO] Baixado: ${audio.buffer.length} bytes (${audio.source})`);
      
      let finalBuffer = audio.buffer;
      let finalMime = 'audio/mpeg';
      
      if (audio.ext === 'm4a') {
        await reply('🔄 A converter para MP3...');
        try {
          finalBuffer = await convertToMp3(audio.buffer);
          finalMime = 'audio/mpeg';
          console.log(`[SUNO] Convertido M4A→MP3: ${audio.buffer.length} → ${finalBuffer.length} bytes`);
        } catch (e) {
          console.log(`[SUNO] Conversão falhou: ${e.message}, a enviar M4A original`);
          finalMime = 'audio/mp4';
        }
      }
      
      let coverBuffer = null;
      if (metadata.imageUrl) {
        try {
          const coverResp = await fetch(metadata.imageUrl, {
            headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }
          });
          if (coverResp.ok) {
            coverBuffer = Buffer.from(await coverResp.arrayBuffer());
          }
        } catch (e) {
          console.error('[SUNO] Erro capa:', e.message);
        }
      }
      
      console.log(`[SUNO] A enviar áudio para ${chat}...`);
      
      await sock.sendMessage(chat, {
        audio: finalBuffer,
        mimetype: finalMime,
        ptt: false,
        contextInfo: {
          externalAdReply: {
            title: metadata.title,
            body: metadata.artist,
            thumbnail: coverBuffer,
            mediaType: 1,
            mediaUrl: songUrl,
            sourceUrl: songUrl,
            showAdAttribution: false
          }
        }
      }, { quoted: msg });
      
      if (coverBuffer) {
        await sock.sendMessage(chat, {
          image: coverBuffer,
          caption: `🖼️ *${metadata.title}*\n👤 ${metadata.artist}\n\n🎵 Feito com Suno AI`
        }, { quoted: msg });
      }
      
      react('✅');
      
    } catch (e) {
      console.error('[SUNO ERROR]', e);
      react('❌');
      
      let errMsg = '❌ *Erro ao baixar do Suno*\n\n';
      
      if (e.message.includes('Link') || e.message.includes('inválido')) {
        errMsg += '🔗 Link inválido\n\n';
        errMsg += '💡 *Exemplo:*\n`!suno https://suno.com/s/abc123`';
      } else if (e.message.includes('encriptação')) {
        errMsg += '🔒 Áudio encriptado\n\n';
        errMsg += '💡 *Solução:*\n';
        errMsg += 'No servidor do bot:\n';
        errMsg += '`npm install sunodl @codevico/sunodl-linux-x64`\n\n';
        errMsg += 'Depois tenta novamente.';
      } else if (e.message.includes('HTTP 404')) {
        errMsg += '🔍 Música não encontrada';
      } else {
        errMsg += '⚠️ ' + e.message.slice(0, 150);
      }
      
      await reply(errMsg);
    }
  });
};
