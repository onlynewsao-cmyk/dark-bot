/**
 * FIGURINHAS COM ÁUDIO — setaudio / figaudio
 * ═══════════════════════════════════════════════════════════
 * Adaptado de figurinhas-com-audio-e-o-setaudio.js (integração v13.28).
 *
 *  !setaudio  (dono)   → responde a um ÁUDIO: guarda o som global.
 *  !figaudio  (todos)  → responde a uma FIGURINHA: ela volta com esse som
 *                        (áudio embutido no campo 26 da StickerMessage).
 *
 * Notas de integração:
 *  - usa @whiskeysockets/baileys (v7) para o proto-patch de campo 26;
 *  - converte o áudio com ffmpeg-static (sem depender de ffmpeg do sistema);
 *  - sem require('../gon/nucleo') (não existe neste projecto);
 *  - fallback: se o proto-patch não estiver disponível, envia sticker + áudio
 *    como mensagem separada (mesmo comportamento de soundSticker.js).
 */
'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { spawn } = require('child_process');

const PASTA = path.join(__dirname, '..', '..', '..', 'data');
const BIN = path.join(PASTA, 'figaudio.ogg');
const META = path.join(PASTA, 'figaudio.json');
const B = () => require('@whiskeysockets/baileys');
const FF = (() => {
  if (process.env.FFMPEG_PATH && fs.existsSync(process.env.FFMPEG_PATH)) return process.env.FFMPEG_PATH;
  try { return require('ffmpeg-static') || 'ffmpeg'; } catch { return 'ffmpeg'; }
})();

// ── patch do encoder: acrescenta o AudioMessage (campo 26) à StickerMessage ──
function aplicarPatch(proto) {
  const S = proto && proto.Message && proto.Message.StickerMessage;
  if (!S || typeof S.encode !== 'function') throw new Error('esta versão do Baileys não expõe StickerMessage.encode');
  if (S.__figaudio) return;
  const original = S.encode;
  S.encode = function (mensagem, writer) {
    const r = original.call(this, mensagem, writer);
    const audio = mensagem && mensagem.__figaudio;
    if (!audio) return r;
    return r.uint32(210).bytes(audio); // (26 << 3) | 2
  };
  Object.defineProperty(S, '__figaudio', { value: true });
}

const desembrulhar = (m, prof = 0) => {
  if (!m || prof > 5) return m;
  const i = m.ephemeralMessage?.message || m.viewOnceMessage?.message || m.viewOnceMessageV2?.message || m.documentWithCaptionMessage?.message;
  return i ? desembrulhar(i, prof + 1) : m;
};

function citada(msg) {
  const m = desembrulhar(msg.message) || {};
  const ci = (m.extendedTextMessage || m.imageMessage || m.videoMessage || m.stickerMessage || {}).contextInfo;
  return { ci, q: desembrulhar(ci?.quotedMessage) };
}

function baixar(sock, jid, ci, conteudo) {
  return B().downloadMediaMessage(
    { key: { remoteJid: jid, id: ci.stanzaId, participant: ci.participant }, message: conteudo }, 'buffer', {},
    { logger: { level: 'silent', info() {}, error() {}, warn() {}, debug() {}, trace() {}, child() { return this; } }, reuploadRequest: sock.updateMediaMessage }
  );
}

function ffmpegConv(entrada, args) {
  return new Promise((resolve, reject) => {
    const tmp = path.join(os.tmpdir(), 'figaudio-' + crypto.randomBytes(5).toString('hex'));
    fs.writeFileSync(tmp + '.in', entrada);
    const ff = spawn(FF, ['-y', '-i', tmp + '.in', ...args, tmp + '.out']);
    let err = '';
    ff.stderr.on('data', (d) => { err += d; });
    ff.on('error', () => reject(new Error('ffmpeg indisponível')));
    ff.on('close', (code) => {
      try {
        const out = code === 0 ? fs.readFileSync(tmp + '.out') : null;
        fs.rmSync(tmp + '.in', { force: true });
        fs.rmSync(tmp + '.out', { force: true });
        out ? resolve(out) : reject(new Error('falha ao converter o áudio: ' + err.slice(-120)));
      } catch (e) { reject(e); }
    });
  });
}

const lerAudio = () => {
  try { return { buffer: fs.readFileSync(BIN), ...JSON.parse(fs.readFileSync(META, 'utf8')) }; }
  catch { return null; }
};

// marca única no WebP (cada figurinha com som é "nova" para o WhatsApp)
async function marcar(webp) {
  try {
    const { Image } = require('node-webpmux');
    const img = new Image();
    await img.load(webp);
    const json = { 'sticker-pack-id': crypto.randomBytes(16).toString('hex'), 'sticker-pack-name': 'DARK BOT', 'sticker-pack-publisher': 'DARK BOT', emojis: ['🔊'] };
    const cab = Buffer.from([0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00, 0x00, 0x00, 0x00, 0x16, 0x00, 0x00, 0x00]);
    const j = Buffer.from(JSON.stringify(json), 'utf8');
    const exif = Buffer.concat([cab, j]);
    exif.writeUIntLE(j.length, 14, 4);
    img.exif = exif;
    return await img.save(null);
  } catch (e) {
    console.log('[figaudio] sem marca única:', e && e.message);
    return webp;
  }
}

module.exports = function registerFigAudioCases(registerCase) {

  // ═══ !setaudio — dono define o som global das figurinhas ═══
  registerCase(['setaudio', 'setsom', 'defaudio'], async ({ sock, msg, ctx, prefix, reply, react, isOwner }) => {
    if (!isOwner) return reply('🚫 Só o dono pode definir o áudio das figurinhas.');
    const { ci, q } = citada(msg);
    const a = q && q.audioMessage;
    if (!a) {
      const atual = lerAudio();
      return reply(
        '⚡ *ÁUDIO DAS FIGURINHAS* ⚡\n\n' +
        `Responde a um *áudio* com *${prefix}setaudio* para definir o som.\n\n` +
        (atual ? `🔊 Áudio atual: ${atual.seconds || '?'}s (definido ${new Date(atual.quando).toLocaleString('pt-PT', { timeZone: 'Africa/Luanda' })})` : '🔇 Ainda não há áudio definido.') +
        `\n\nDepois, qualquer pessoa responde a uma figurinha com *${prefix}figaudio*.`
      );
    }
    react('🎵');
    try {
      const bruto = await baixar(sock, ctx.remoteJid, ci, { audioMessage: a });
      let ogg;
      try {
        ogg = await ffmpegConv(bruto, ['-vn', '-ac', '1', '-ar', '48000', '-c:a', 'libopus', '-b:a', '48k', '-f', 'ogg']);
      } catch (e) {
        console.log('[setaudio] sem opus, a usar o original:', e.message);
        ogg = bruto;
      }
      const seg = Number(a.seconds) || 1;
      fs.mkdirSync(PASTA, { recursive: true });
      fs.writeFileSync(BIN, ogg);
      fs.writeFileSync(META, JSON.stringify({ seconds: seg, quando: Date.now() }));
      react('✅');
      return reply(`🔊 Áudio definido (${seg}s)!\nAgora responde a qualquer figurinha com *${prefix}figaudio*.`);
    } catch (e) {
      console.error('[setaudio]', e.message);
      react('❌');
      return reply('❌ Não consegui guardar o áudio: ' + e.message?.slice(0, 80));
    }
  });

  // ═══ !figaudio — a figurinha volta com o som guardado ═══
  registerCase(['figaudio', 'figsom', 'stickercomsom2'], async ({ sock, msg, ctx, reply, react }) => {
    const { ci, q } = citada(msg);
    const st = q && q.stickerMessage;
    const vid = q && q.videoMessage;
    if (!st && !vid) return reply(`⚡ Responde a uma *figurinha* — ou num *vídeo* (até 10s) — com *!figsom* e ela volta com som.`);
    if (!vid && !lerAudio()) return reply('🔇 O dono ainda não definiu o áudio.\nO dono responde a um áudio com *!setaudio*. (Num vídeo, usa-se o som do próprio vídeo.)');
    react('🔊');
    try {
      const lib = B();
      aplicarPatch(lib.proto);
      const up = sock.waUploadToServer;
      let webp, animada, audio;
      if (vid) {
        // Vídeo → figurinha com o SOM DO PRÓPRIO vídeo (até 10s).
        // Conversão reutiliza o pipeline provado do !sticker (stickerMaker.create).
        const videoBuf = await baixar(sock, ctx.remoteJid, ci, { videoMessage: vid });
        const cfg = (() => { try { return require('../../config'); } catch { return null; } })();
        const stk = await require('../stickerMaker').create(videoBuf, {
          botName: cfg?.bot?.name || 'DARK BOT', ownerName: cfg?.owner?.name || 'Dark Net', isVideo: true,
        });
        if (!stk || stk.length < 50) throw new Error('conversão do vídeo falhou');
        webp = await marcar(stk);
        animada = true;
        let ogg = null;
        try { ogg = await ffmpegConv(videoBuf, ['-vn', '-t', '10', '-ac', '1', '-ar', '48000', '-c:a', 'libopus', '-b:a', '64k', '-f', 'ogg']); } catch {}
        if (!ogg || ogg.length < 500) { react('❌'); return reply('❌ Não consegui extrair o som do vídeo.'); }
        audio = { buffer: ogg, seconds: Math.min(10, Number(vid.seconds) || 10) };
      } else {
        webp = await marcar(await baixar(sock, ctx.remoteJid, ci, { stickerMessage: st }));
        animada = !!st.isAnimated;
        audio = lerAudio();
      }

      // ── caminho A: áudio embutido no campo 26 (proto-patch) ──
      try {
        const ps = (await lib.prepareWAMessageMedia({ sticker: webp, mimetype: 'image/webp', isAnimated: animada }, { upload: up })).stickerMessage;
        if (!ps) throw new Error('upload da figurinha falhou');
        ps.width = 512; ps.height = 512; ps.isAnimated = animada;
        const pa = (await lib.prepareWAMessageMedia({ audio: audio.buffer, mimetype: 'audio/ogg; codecs=opus', ptt: false, seconds: audio.seconds }, { upload: up })).audioMessage;
        if (!pa || !(pa.url || pa.directPath) || !pa.mediaKey) throw new Error('upload do áudio falhou');
        const A = lib.proto.Message.AudioMessage;
        const bytes = A.encode(A.fromObject ? A.fromObject(pa) : pa).finish();
        const S = lib.proto.Message.StickerMessage;
        const sp = S.fromObject ? S.fromObject(ps) : { ...ps };
        Object.defineProperty(sp, '__figaudio', { value: bytes, enumerable: false });
        const id = lib.generateMessageIDV2 ? lib.generateMessageIDV2(sock.user && sock.user.id) : lib.generateMessageID();
        await sock.relayMessage(ctx.remoteJid, { stickerMessage: sp, messageContextInfo: { messageSecret: crypto.randomBytes(32) } }, { messageId: id });
        console.log('[figaudio] enviada com áudio embutido', id, bytes.length, 'bytes');
      } catch (patchErr) {
        // ── caminho B: fallback sticker + áudio separados (como soundSticker.js) ──
        console.warn('[figaudio] proto-patch indisponível, fallback separado:', patchErr.message?.slice(0, 80));
        await sock.sendMessage(ctx.remoteJid, { sticker: webp }, { quoted: msg });
        await sock.sendMessage(ctx.remoteJid, { audio: audio.buffer, mimetype: 'audio/ogg; codecs=opus', ptt: false }, { quoted: msg });
      }
      react('✅');
    } catch (e) {
      console.error('[figaudio]', e.message);
      react('❌');
      return reply('❌ Não consegui: ' + (e.message || 'erro').slice(0, 100));
    }
  });
};
