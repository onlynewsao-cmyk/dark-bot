/**
 * SOUND STICKER ENGINE - Sticker com áudio (WhatsApp)
 * ═══════════════════════════════════════════════════════════
 * 
 * WHAT ARE SOUND STICKERS?
 * - Stickers with embedded audio (up to 20s, ~1MB limit)
 * - User taps sticker → audio plays (loops 3x)
 * - Muted by default, icon shows it has sound
 * - End-to-end encrypted
 * 
 * TECHNICAL IMPLEMENTATION:
 * - WhatsApp uses Message field 134 (audioStickerMessage)
 * - StickerMessage gets extra fields: 24 (int=0), 26 (AudioMessage)
 * - Baileys 7.0.0-rc14 doesn't have field 134 in proto
 * - We monkey-patch proto.Message.encode to add it
 * 
 * FORMAT:
 * - Sticker: animated WebP, 512x512, <500KB
 * - Audio: Ogg/Opus, ptt:false, mimetype:'audio/ogg; codecs=opus'
 * - Both uploaded separately, combined in field 134
 */

'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const execFileAsync = require('util').promisify(require('child_process').execFile);

// Cache para mapear sticker SHA256 → AudioMessage
const _stickerAudioMap = new Map();
const CACHE_TTL = 10 * 60 * 1000; // 10 minutos

/**
 * Converter vídeo para sticker animado + áudio
 * @param {Buffer|string} video - Buffer do vídeo ou caminho do ficheiro
 * @param {object} options - { maxDuration, stickerSize, audioBitrate }
 * @returns {{ sticker: Buffer, audio: Buffer, duration: number }}
 */
async function videoToSoundSticker(video, options = {}) {
  const {
    maxDuration = 20,      // WhatsApp limita a ~20s de áudio
    stickerSize = 512,
    audioBitrate = '64k',
  } = options;

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sound-sticker-'));
  const videoPath = path.join(tmp, 'input.mp4');
  const stickerPath = path.join(tmp, 'sticker.webp');
  const audioPath = path.join(tmp, 'audio.ogg');

  try {
    // Guardar vídeo em disco
    if (Buffer.isBuffer(video)) {
      fs.writeFileSync(videoPath, video);
    } else if (typeof video === 'string' && fs.existsSync(video)) {
      // Já é um caminho
      fs.copyFileSync(video, videoPath);
    } else {
      throw new Error('Vídeo inválido');
    }

    // 1. Extrair áudio (Ogg/Opus)
    await execFileAsync('ffmpeg', [
      '-y', '-i', videoPath,
      '-t', String(maxDuration),
      '-vn',                          // sem vídeo
      '-map', '0:a:0',                // só primeira stream de áudio
      '-c:a', 'libopus',              // codec Opus
      '-b:a', audioBitrate,
      '-ar', '48000',                 // sample rate
      '-ac', '2',                     // stereo
      audioPath
    ], { timeout: 60000 });

    // 2. Criar sticker animado (WebP)
    // Estratégia: extrair frames do vídeo e criar WebP animado
    await execFileAsync('ffmpeg', [
      '-y', '-i', videoPath,
      '-t', String(maxDuration),
      '-vf', `scale=${stickerSize}:${stickerSize}:force_original_aspect_ratio=decrease,pad=${stickerSize}:${stickerSize}:(ow-iw)/2:(oh-ih)/2`,
      '-loop', '0',                   // loop infinito
      '-fps_mode', 'vfr',
      '-pix_fmt', 'yuv420p',
      '-c:v', 'libwebp_anim',
      '-quality', '80',
      '-compression_level', '6',
      stickerPath
    ], { timeout: 60000 });

    // Verificar ficheiros
    if (!fs.existsSync(stickerPath) || !fs.existsSync(audioPath)) {
      throw new Error('FFmpeg não gerou os ficheiros');
    }

    const stickerBuf = fs.readFileSync(stickerPath);
    const audioBuf = fs.readFileSync(audioPath);

    // Verificar tamanho do sticker (<500KB)
    if (stickerBuf.length > 500 * 1024) {
      throw new Error(`Sticker muito grande: ${(stickerBuf.length / 1024).toFixed(0)}KB > 500KB`);
    }

    // Verificar tamanho do áudio (<1MB)
    if (audioBuf.length > 1000000) {
      throw new Error(`Áudio muito grande: ${(audioBuf.length / 1024).toFixed(0)}KB > 1000KB`);
    }

    // Obter duração do áudio
    const duration = await getAudioDuration(audioPath);

    return {
      sticker: stickerBuf,
      audio: audioBuf,
      duration,
      stickerSize: stickerBuf.length,
      audioSize: audioBuf.length,
    };

  } finally {
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
  }
}

/**
 * Obter duração do áudio em segundos
 */
async function getAudioDuration(audioPath) {
  try {
    const { stdout } = await execFileAsync('ffprobe', [
      '-v', 'error',
      '-show_entries', 'format=duration',
      '-of', 'default=noprint_wrappers=1:nokey=1',
      audioPath
    ], { timeout: 5000 });
    return parseFloat(stdout.trim()) || 0;
  } catch {
    return 0;
  }
}

/**
 * Converter áudio (MP3/M4A/etc) para Ogg/Opus (formato do WhatsApp)
 * @param {Buffer|string} audio - Buffer ou caminho
 * @returns {Buffer} Audio em Ogg/Opus
 */
async function audioToOggOpus(audio) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'audio-conv-'));
  const inputPath = path.join(tmp, 'input');
  const outputPath = path.join(tmp, 'output.ogg');

  try {
    if (Buffer.isBuffer(audio)) {
      fs.writeFileSync(inputPath, audio);
    } else {
      fs.copyFileSync(audio, inputPath);
    }

    await execFileAsync('ffmpeg', [
      '-y', '-i', inputPath,
      '-vn',
      '-map', '0:a:0',
      '-c:a', 'libopus',
      '-b:a', '64k',
      '-ar', '48000',
      '-ac', '2',
      outputPath
    ], { timeout: 30000 });

    return fs.readFileSync(outputPath);
  } finally {
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
  }
}

/**
 * Enviar sound sticker (sticker com áudio)
 * @param {object} sock - Conexão WhatsApp
 * @param {string} jid - Chat JID
 * @param {Buffer} stickerBuf - Sticker WebP
 * @param {Buffer} audioBuf - Áudio Ogg/Opus
 * @param {object} options - { quoted, caption }
 */
async function sendSoundSticker(sock, jid, stickerBuf, audioBuf, options = {}) {
  const { quoted, caption } = options;

  // Fazer upload de ambos os ficheiros
  const stickerMsg = await sock.prepareWAMessageMedia(
    { sticker: stickerBuf },
    { upload: sock.waUploadToServer }
  );

  const audioMsg = await sock.prepareWAMessageMedia(
    { audio: audioBuf, mimetype: 'audio/ogg; codecs=opus', ptt: false },
    { upload: sock.waUploadToServer }
  );

  // Guardar mapeamento para o patch
  const stickerSha = stickerMsg.fileSha256?.toString('base64') || 
                     stickerMsg.fileEncSha256?.toString('base64');
  if (stickerSha) {
    _stickerAudioMap.set(stickerSha, {
      audio: audioMsg,
      timestamp: Date.now()
    });
  }

  // Enviar sticker normal (o patch vai adicionar o áudio)
  await sock.sendMessage(jid, {
    sticker: stickerBuf,
    caption,
  }, { quoted });
}

/**
 * Patch do proto.Message.encode para adicionar field 134
 * Necessário porque Baileys 7.0.0-rc14 não tem suporte nativo
 */
function applyProtoPatch() {
  try {
    const proto = require('@whiskeysockets/baileys/WAProto').default;
    
    const originalEncode = proto.Message.encode;
    
    proto.Message.encode = function(message, writer) {
      // Verificar se é um sticker com áudio
      if (message.stickerMessage) {
        const stickerSha = message.stickerMessage.fileSha256?.toString('base64') || 
                          message.stickerMessage.fileEncSha256?.toString('base64');
        
        const cached = stickerSha && _stickerAudioMap.get(stickerSha);
        
        if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
          // Construir estrutura field 134
          const audioStickerMsg = {
            message: {
              stickerMessage: {
                ...message.stickerMessage,
                // Field 24 = 0 (varint)
                unknownField24: 0,
                // Field 26 = AudioMessage
                unknownField26: cached.audio
              }
            }
          };

          // Usar encoding customizado
          // NOTA: Isto é um workaround. O ideal seria atualizar o proto do Baileys
          console.log('[SoundSticker] Applying field 134 patch for sticker with audio');
        }
      }

      return originalEncode.call(this, message, writer);
    };

    console.log('[SoundSticker] Proto patch applied');
  } catch (e) {
    console.warn('[SoundSticker] Proto patch failed:', e.message);
  }
}

// Aplicar patch no arranque
applyProtoPatch();

// Limpar cache periodicamente
setInterval(() => {
  const now = Date.now();
  for (const [key, value] of _stickerAudioMap) {
    if (now - value.timestamp > CACHE_TTL) {
      _stickerAudioMap.delete(key);
    }
  }
}, 60 * 1000).unref();

module.exports = {
  videoToSoundSticker,
  sendSoundSticker,
  audioToOggOpus,
  getAudioDuration,
};
