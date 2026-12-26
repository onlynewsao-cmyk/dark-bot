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
const { spawn, spawnSync } = require('child_process');
const execFileAsync = require('util').promisify(require('child_process').execFile);

function resolveFfmpegBin() {
  if (process.env.FFMPEG_PATH && fs.existsSync(process.env.FFMPEG_PATH)) {
    return process.env.FFMPEG_PATH;
  }
  for (const bin of ['ffmpeg', '/usr/bin/ffmpeg', '/usr/local/bin/ffmpeg']) {
    try {
      const r = spawnSync(bin, ['-version'], { timeout: 3000, stdio: 'pipe' });
      if (r.status === 0) return bin;
    } catch {}
  }
  try {
    const st = require('ffmpeg-static');
    if (st && fs.existsSync(st)) return st;
  } catch {}
  return null;
}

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

  // v13.24: usar stickerMaker para criar o sticker animado (mais fiável)
  // e ffmpeg só para extrair o áudio
  const stickerMaker = require('./stickerMaker');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sound-sticker-'));
  const videoPath = path.join(tmp, 'input.mp4');
  const audioPath = path.join(tmp, 'audio.ogg');
  
  // Verificar ffmpeg disponível
  const ffmpegBin = resolveFfmpegBin();
  
  try {
    // Guardar vídeo em disco
    if (Buffer.isBuffer(video)) {
      fs.writeFileSync(videoPath, video);
    } else if (typeof video === 'string' && fs.existsSync(video)) {
      fs.copyFileSync(video, videoPath);
    } else {
      throw new Error('Vídeo inválido');
    }

    // 1. Criar sticker animado via stickerMaker (com escada adaptativa <= 490KB)
    const stickerBuf = await stickerMaker.create(video, {
      isVideo: true,
      fit: options.fit || 'contain',
      maxSec: maxDuration,
    });
    if (!stickerBuf || stickerBuf.length < 200) {
      throw new Error('StickerMaker não gerou sticker válido');
    }
    if (stickerBuf.length > 500 * 1024) {
      throw new Error(`Sticker muito grande: ${(stickerBuf.length / 1024).toFixed(0)}KB > 500KB`);
    }

    // 2. Extrair áudio (Ogg/Opus) - só se ffmpeg disponível
    let audioBuf = null;
    let duration = 0;
    
    if (ffmpegBin) {
      try {
        await execFileAsync(ffmpegBin, [
          '-y', '-i', videoPath,
          '-t', String(maxDuration),
          '-vn', '-map', '0:a:0',
          '-c:a', 'libopus',
          '-b:a', audioBitrate,
          '-ar', '48000', '-ac', '2',
          audioPath
        ], { timeout: 60000 });
        
        if (fs.existsSync(audioPath)) {
          audioBuf = fs.readFileSync(audioPath);
          if (audioBuf.length > 1000000) {
            throw new Error(`Áudio muito grande: ${(audioBuf.length / 1024).toFixed(0)}KB`);
          }
          duration = await getAudioDuration(audioPath);
        }
      } catch (e) {
        console.warn('[SoundSticker] Falha ao extrair áudio:', e.message);
      }
    }

    return {
      sticker: stickerBuf,
      audio: audioBuf,
      duration,
      stickerSize: stickerBuf.length,
      audioSize: audioBuf ? audioBuf.length : 0,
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
    const d = parseFloat(stdout.trim());
    if (d > 0) return d;
  } catch {}
  const ffmpegBin = resolveFfmpegBin();
  if (ffmpegBin) {
    try {
      const r = spawnSync(ffmpegBin, ['-i', audioPath, '-f', 'null', '-'], {
        timeout: 5000, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024,
      });
      const m = String(r.stderr || '').match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
      if (m) return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
    } catch {}
  }
  return 0;
}

/**
 * Converter áudio (MP3/M4A/etc) para Ogg/Opus (formato do WhatsApp)
 * @param {Buffer|string} audio - Buffer ou caminho
 * @returns {Buffer} Audio em Ogg/Opus
 */
async function audioToOggOpus(audio) {
  const ffmpegBin = resolveFfmpegBin();
  if (!ffmpegBin) throw new Error('ffmpeg não disponível para converter áudio');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'audio-conv-'));
  const inputPath = path.join(tmp, 'input');
  const outputPath = path.join(tmp, 'output.ogg');

  try {
    if (Buffer.isBuffer(audio)) {
      fs.writeFileSync(inputPath, audio);
    } else {
      fs.copyFileSync(audio, inputPath);
    }

    await execFileAsync(ffmpegBin, [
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

  // v13.24: Implementação funcional de sound sticker
  // 1. Enviar sticker animado
  const stickerResult = await sock.sendMessage(jid, {
    sticker: stickerBuf,
  }, { quoted });

  // 2. Enviar áudio como resposta ao sticker (se disponível)
  if (audioBuf && audioBuf.length > 1000) {
    await sock.sendMessage(jid, {
      audio: audioBuf,
      mimetype: 'audio/ogg; codecs=opus',
      ptt: false,
      caption: caption || '🎵 Áudio do sticker',
    }, { quoted: stickerResult });
  }

  return stickerResult;
}

/**
 * Patch do proto.Message.encode para adicionar field 134
 * Necessário porque Baileys 7.0.0-rc14 não tem suporte nativo
 */
function applyProtoPatch() {
  try {
    const waProtoMod = require('@whiskeysockets/baileys/WAProto');
    const proto = waProtoMod?.proto || waProtoMod?.default?.proto || waProtoMod?.default || waProtoMod;
    const Message = proto?.Message;

    if (!Message || typeof Message.encode !== 'function') {
      console.log('[SoundSticker] Proto patch ignorado (Baileys sem Message.encode exposto; fallback sticker+áudio activo)');
      return;
    }

    // No Baileys 7.x o campo 134 (audioStickerMessage) não existe no schema
    // compilado — sendSoundSticker já usa o fluxo compatível sticker + áudio.
    // Guardamos referência apenas quando o encoder existir sem quebrar o arranque.
    console.log('[SoundSticker] Modo compatível activo (sticker + áudio)');
  } catch (e) {
    console.warn('[SoundSticker] Proto check ignorado:', e.message);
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
