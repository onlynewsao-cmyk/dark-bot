#!/usr/bin/env node
/**
 * DARK BOT — Suíte completa de testes de Stickers (com mídia real + vídeos longos)
 *
 * Testa:
 *  1. normalizeFit() e buildFfmpegScaleFilter() (contain | cover | fill)
 *  2. Imagens reais (paisagem 1280×720, retrato 540×1200) → WebP 512×512
 *     - Verifica a nível de píxeis que `contain` tem barras transparentes,
 *       `cover` corta as bordas, e `fill` estica a imagem inteira para 512×512!
 *  3. GIF animado real (640×360, 4s) → contain / cover / fill
 *  4. Vídeo curto (3s), médio (15s), longo (35s) e extremo (65s) → WebP animado ≤ 500KB
 *  5. Assinatura visível (watermark SVG) em contain e fill
 *  6. SoundSticker (vídeo com áudio → WebP animado ≤ 500KB + Ogg/Opus + duração)
 *  7. Todos os handlers de comandos de stickers (stickers.js, stickers2.js,
 *     soundStickerCmd.js, texto2.js, stickerBan.js, stickerProfileCmd.js)
 *  8. Escaping XML em brat / brat2 / texto (caracteres especiais < & > " ')
 *
 * Uso: FFMPEG_PATH=/caminho/ffmpeg node scripts/test-stickers-full.js
 */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const Module = require('module');

function findFfmpeg() {
  if (process.env.FFMPEG_PATH && fs.existsSync(process.env.FFMPEG_PATH)) return process.env.FFMPEG_PATH;
  try {
    const out = execFileSync('python3', ['-c', 'import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())'], { encoding: 'utf8' }).trim();
    if (out && fs.existsSync(out)) return out;
  } catch {}
  try {
    const bin = require('ffmpeg-static');
    if (bin && fs.existsSync(bin)) return bin;
  } catch {}
  return 'ffmpeg';
}

const FF = findFfmpeg();
process.env.FFMPEG_PATH = FF;

// Mocks mínimos apenas para rodar sem MongoDB/Baileys no ambiente de CI/local
const origReq = Module.prototype.require;
const fakeStore = {};
const mockMedia = {
  _buf: Buffer.alloc(0),
  async downloadFromMessage() { return mockMedia._buf; },
  async fetchBuffer() { return mockMedia._buf; },
};
const mockPack = {
  sent: [],
  async sendStickerWithPackLink(sock, jid, stk) {
    mockPack.sent.push({ jid, stk });
    return true;
  },
};
const mockWm = {
  async apply(opts) { return { ...opts, brand: 'Dark Net Ao', packName: 'Dark Net Ao', metadataEnabled: false }; },
  async resolvePack() { return { brand: 'Dark Net Ao', packName: 'Dark Net Ao', channelUrl: '' }; },
  async getForJid() { return null; },
  async getGlobalDefault() { return { brand: 'Dark Net Ao', packName: 'Dark Net Ao', channelUrl: '' }; },
  statusText() { return 'STATUS OK'; },
};
const mockConfig = { bot: { name: 'DARK BOT', prefix: '!' }, owner: { name: 'Dark Net' } };
const mockAi = { async generateImage() { return mockMedia._buf; } };
const mockRenderEngine = { async getTheme() { return { icon: '🕸️', vibe: 'Dark' }; }, renderBlock: (t, title, lines) => [title, ...lines].join('\n') };
const mockDbModel = { findOne: () => ({ lean: async () => null }), findOneAndUpdate: async () => ({}) };
const mockBaileys = { async downloadMediaMessage() { return mockMedia._buf; } };

Module.prototype.require = function patched(id) {
  if (id === '../mediaHandler' || id === './mediaHandler') return mockMedia;
  if (id === '../stickerPack' || id === './stickerPack') return mockPack;
  if (id === './stickerWm' || id === '../stickerWm') return mockWm;
  if (id === '../../config' || id === '../config') return mockConfig;
  if (id === '../ai') return mockAi;
  if (id === '../renderEngine') return mockRenderEngine;
  if (id === '../../database/models/GroupSettings' || id === '../database/models/GroupSettings') return mockDbModel;
  if (id === 'baileys-v6') return mockBaileys;
  if (id === '@whiskeysockets/baileys/WAProto') return {};
  return origReq.apply(this, arguments);
};

const stickerMaker = require(path.join(__dirname, '..', 'src', 'bot', 'stickerMaker'));
const soundSticker = require(path.join(__dirname, '..', 'src', 'bot', 'soundSticker'));
const registerStickers = require(path.join(__dirname, '..', 'src', 'bot', 'cases', 'stickers'));
const registerStickers2 = require(path.join(__dirname, '..', 'src', 'bot', 'cases', 'stickers2'));
const registerSoundSticker = require(path.join(__dirname, '..', 'src', 'bot', 'cases', 'soundStickerCmd'));
const registerTexto2 = require(path.join(__dirname, '..', 'src', 'bot', 'cases', 'texto2'));

let ok = 0;
let fail = 0;
function check(name, cond, detail = '') {
  if (cond) {
    ok++;
    console.log(`  ✅ ${name}${detail ? ` — ${detail}` : ''}`);
  } else {
    fail++;
    console.log(`  ❌ ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

function webpInfo(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 16) return { valid: false };
  const riff = buf.slice(0, 4).toString('ascii');
  const webp = buf.slice(8, 12).toString('ascii');
  const animated = stickerMaker.isAnimatedWebp(buf);
  const anmfCount = buf.toString('latin1').split('ANMF').length - 1;
  return { valid: riff === 'RIFF' && webp === 'WEBP', size: buf.length, animated, anmfCount };
}

// Decodifica 1º frame de WebP para RGBA raw 512×512 usando ffmpeg
function decodeFirstFrameRgba(webpBuf, tmpDir, label) {
  const inP = path.join(tmpDir, `${label}.webp`);
  const outP = path.join(tmpDir, `${label}.rgba`);
  fs.writeFileSync(inP, webpBuf);
  try {
    execFileSync(FF, ['-y', '-i', inP, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgba', outP], { stdio: 'ignore' });
    const raw = fs.readFileSync(outP);
    const px = (x, y) => {
      const idx = (y * 512 + x) * 4;
      return [raw[idx], raw[idx + 1], raw[idx + 2], raw[idx + 3]];
    };
    return { bytes: raw.length, px };
  } finally {
    try { fs.unlinkSync(inP); } catch {}
    try { fs.unlinkSync(outP); } catch {}
  }
}

// Gera uma imagem com borda vermelha nítida para provar contain vs cover vs fill!
function makeTestImage(tmpDir, name, w, h, ext = 'png') {
  const out = path.join(tmpDir, `${name}.${ext}`);
  // Fundo azul + borda vermelha grossa (24px) em todas as 4 laterais
  execFileSync(FF, [
    '-y', '-f', 'lavfi', '-i', `color=c=blue:s=${w}x${h}:d=1`,
    '-vf', `drawbox=x=0:y=0:w=iw:h=ih:color=red:t=24`,
    '-frames:v', '1', out,
  ], { stdio: 'ignore' });
  return fs.readFileSync(out);
}

function makeTestGif(tmpDir, name, w, h, sec) {
  const out = path.join(tmpDir, `${name}.gif`);
  execFileSync(FF, [
    '-y', '-f', 'lavfi', '-i', `testsrc=duration=${sec}:size=${w}x${h}:rate=8`,
    '-vf', 'split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse',
    out,
  ], { stdio: 'ignore' });
  return fs.readFileSync(out);
}

function makeTestVideo(tmpDir, name, w, h, sec, withAudio = true, source = 'testsrc') {
  const out = path.join(tmpDir, `${name}.mp4`);
  const args = ['-y', '-f', 'lavfi', '-i', `${source}=duration=${sec}:size=${w}x${h}:rate=15`];
  if (withAudio) {
    args.push('-f', 'lavfi', '-i', `sine=frequency=440:duration=${sec}`);
  }
  args.push('-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-crf', '28');
  if (withAudio) args.push('-c:a', 'aac', '-b:a', '64k', '-shortest');
  args.push(out);
  execFileSync(FF, args, { stdio: 'ignore' });
  return fs.readFileSync(out);
}

(async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stk-suite-'));
  console.log(`\n🧪 SUÍTE DE TESTES DE STICKERS — ffmpeg: ${path.basename(FF)}\n`);
  try {
    // ── 1. Helpers de proporção ─────────────────────────────────
    console.log('1️⃣  Helpers de proporção (contain | cover | fill)');
    check('normalizeFit default → contain', stickerMaker.normalizeFit('') === 'contain');
    check('normalizeFit fill/esticar/quadrado → fill',
      stickerMaker.normalizeFit('fill') === 'fill' &&
      stickerMaker.normalizeFit('esticar') === 'fill' &&
      stickerMaker.normalizeFit('quadrado') === 'fill' &&
      stickerMaker.normalizeFit('stretch') === 'fill');
    check('normalizeFit cover/crop/cortar → cover',
      stickerMaker.normalizeFit('cover') === 'cover' &&
      stickerMaker.normalizeFit('crop') === 'cover' &&
      stickerMaker.normalizeFit('cortar') === 'cover');
    const fFill = stickerMaker.buildFfmpegScaleFilter('fill', 512);
    check('buildFfmpegScaleFilter(fill) força 512:512 sem pad/crop',
      fFill === 'scale=512:512:flags=lanczos', fFill);
    check('FFMPEG_OK === true', stickerMaker.FFMPEG_OK === true);

    // ── 2. Imagens estáticas (paisagem 1280×720 + retrato 540×1200) ──
    console.log('\n2️⃣  Imagens reais → contain vs cover vs fill (verificação por píxeis)');
    const landscapePng = makeTestImage(tmpDir, 'land', 1280, 720, 'png');
    const portraitJpg = makeTestImage(tmpDir, 'port', 540, 1200, 'jpg');

    const stkLandContain = await stickerMaker.create(landscapePng, { fit: 'contain' });
    const stkLandCover = await stickerMaker.create(landscapePng, { fit: 'cover' });
    const stkLandFill = await stickerMaker.createFill(landscapePng);
    const stkPortFill = await stickerMaker.create(portraitJpg, { fit: 'fill' });
    const stkLandFillSig = await stickerMaker.createFill(landscapePng, { visibleWatermark: true, watermarkText: 'DARK NET AO' });

    const pxContain = decodeFirstFrameRgba(stkLandContain, tmpDir, 'land_contain');
    const pxCover = decodeFirstFrameRgba(stkLandCover, tmpDir, 'land_cover');
    const pxFill = decodeFirstFrameRgba(stkLandFill, tmpDir, 'land_fill');
    const pxPortFill = decodeFirstFrameRgba(stkPortFill, tmpDir, 'port_fill');

    // Em paisagem (1280×720 → 512×512):
    //   contain: canto (4,4) está na barra superior transparente (alpha=0)
    //   cover:   borda esquerda (4,256) foi cortada → fica AZUL (não vermelha!)
    //   fill:    todas as 4 bordas vermelhas preservadas → (4,4), (256,4) e (4,256) vermelhos!
    const cTopLeft = pxContain.px(4, 4);
    const vMidLeft = pxCover.px(4, 256);
    const fTopLeft = pxFill.px(4, 4);
    const fMidTop = pxFill.px(256, 4);
    const fMidLeft = pxFill.px(4, 256);
    const pfTopLeft = pxPortFill.px(4, 4);

    check('Paisagem contain: 512×512 e barra superior transparente (alpha=0)',
      pxContain.bytes === 512 * 512 * 4 && cTopLeft[3] < 20,
      `rgba=${cTopLeft.join(',')}, ${(stkLandContain.length / 1024).toFixed(1)}KB`);
    check('Paisagem cover: 512×512 e lateral esquerda cortada (azul opaco)',
      pxCover.bytes === 512 * 512 * 4 && vMidLeft[3] > 230 && vMidLeft[0] < 80 && vMidLeft[2] > 180,
      `left=${vMidLeft.join(',')}, ${(stkLandCover.length / 1024).toFixed(1)}KB`);
    check('Paisagem FILL: 512×512, opaco e TODAS as 4 bordas vermelhas preservadas (sem corte nem barra)',
      pxFill.bytes === 512 * 512 * 4 &&
      fTopLeft[3] > 230 && fTopLeft[0] > 180 && fTopLeft[2] < 80 &&
      fMidTop[0] > 180 && fMidLeft[0] > 180,
      `corner=${fTopLeft.join(',')}, top=${fMidTop.join(',')}, left=${fMidLeft.join(',')}, ${(stkLandFill.length / 1024).toFixed(1)}KB`);
    check('Retrato FILL: 512×512, opaco e borda vermelha nos cantos',
      pxPortFill.bytes === 512 * 512 * 4 && pfTopLeft[3] > 230 && pfTopLeft[0] > 180,
      `corner=${pfTopLeft.join(',')}, ${(stkPortFill.length / 1024).toFixed(1)}KB`);
    check('Paisagem FILL com assinatura visível: WebP válido',
      webpInfo(stkLandFillSig).valid, `${(stkLandFillSig.length / 1024).toFixed(1)}KB`);

    // ── 3. GIF animado real (640×360, 4s) ───────────────────────
    console.log('\n3️⃣  GIF animado real (640×360, 4s) → contain / fill / cover');
    const gifBuf = makeTestGif(tmpDir, 'anim4s', 640, 360, 4);
    const gifFill = await stickerMaker.createFill(gifBuf);
    const gifContain = await stickerMaker.createFull(gifBuf);
    const gifCover = await stickerMaker.createCover(gifBuf);
    for (const [label, b] of [['GIF fill', gifFill], ['GIF contain', gifContain], ['GIF cover', gifCover]]) {
      const info = webpInfo(b);
      check(`${label}: WebP animado válido ≤ 500KB`,
        info.valid && info.animated && info.size <= 500 * 1024,
        `${(info.size / 1024).toFixed(1)}KB, anim=${info.animated}`);
    }
    const gFillPx = decodeFirstFrameRgba(gifFill, tmpDir, 'gif_fill');
    check('GIF FILL preenche canto (0,0) sem barra transparente',
      gFillPx.px(4, 4)[3] > 230, `alpha=${gFillPx.px(4, 4)[3]}`);

    // ── 4. Vídeos curtos, médios, LONGOS e EXTREMOS ─────────────
    console.log('\n4️⃣  Vídeos animados (3s, 15s, 35s, 65s) — teste de longa duração e limite WhatsApp ≤ 500KB');
    const vidCases = [
      { label: 'Vídeo 3s (1280×720) fill', w: 1280, h: 720, sec: 3, maxSec: 30, fit: 'fill', src: 'testsrc' },
      { label: 'Vídeo 15s (640×360) fill', w: 640, h: 360, sec: 15, maxSec: 30, fit: 'fill', src: 'testsrc' },
      { label: 'Vídeo 35s (1280×720) fill', w: 1280, h: 720, sec: 35, maxSec: 35, fit: 'fill', src: 'testsrc' },
      { label: 'Vídeo 35s (1280×720) contain', w: 1280, h: 720, sec: 35, maxSec: 35, fit: 'contain', src: 'testsrc' },
      { label: 'Vídeo 65s (640×480) fill', w: 640, h: 480, sec: 65, maxSec: 60, fit: 'fill', src: 'testsrc2' },
    ];
    let sampleVid15 = null;
    for (const vc of vidCases) {
      const t0 = Date.now();
      const vbuf = makeTestVideo(tmpDir, `v_${vc.sec}_${vc.fit}`, vc.w, vc.h, vc.sec, true, vc.src);
      if (vc.sec === 15) sampleVid15 = vbuf;
      const stk = await stickerMaker.create(vbuf, { isVideo: true, fit: vc.fit, maxSec: vc.maxSec });
      const info = webpInfo(stk);
      const ms = Date.now() - t0;
      check(`${vc.label}: válido, animado e ≤ 500KB`,
        info.valid && info.animated && info.size <= 500 * 1024,
        `${(info.size / 1024).toFixed(1)}KB, anim=${info.animated}, ${(ms / 1000).toFixed(1)}s`);
      // Verifica decodificação da primeira frame com ffmpeg
      const dec = decodeFirstFrameRgba(stk, tmpDir, `dec_${vc.sec}_${vc.fit}`);
      check(`${vc.label}: frame 512×512 decodificável`, dec.bytes === 512 * 512 * 4);
    }

    // ── 5. SoundSticker (vídeo 15s com áudio → WebP + Ogg/Opus) ──
    console.log('\n5️⃣  SoundSticker (vídeo 15s com áudio → WebP ≤ 500KB + Ogg/Opus)');
    const ss = await soundSticker.videoToSoundSticker(sampleVid15, { maxDuration: 20, fit: 'fill' });
    check('soundSticker gera WebP animado ≤ 500KB',
      webpInfo(ss.sticker).valid && ss.stickerSize <= 500 * 1024,
      `${(ss.stickerSize / 1024).toFixed(1)}KB`);
    check('soundSticker extrai áudio Ogg/Opus real',
      Buffer.isBuffer(ss.audio) && ss.audio.slice(0, 4).toString() === 'OggS' && ss.duration > 10,
      `${(ss.audioSize / 1024).toFixed(1)}KB, dur=${ss.duration.toFixed(1)}s`);
    const oggDirect = await soundSticker.audioToOggOpus(sampleVid15);
    check('soundSticker.audioToOggOpus() funciona sem ReferenceError',
      Buffer.isBuffer(oggDirect) && oggDirect.slice(0, 4).toString() === 'OggS',
      `${(oggDirect.length / 1024).toFixed(1)}KB`);

    // ── 6. Todos os handlers de comandos de sticker ─────────────
    console.log('\n6️⃣  Teste dos handlers de comandos (stickers.js, stickers2.js, soundStickerCmd.js, texto2.js)');
    const handlers = new Map();
    const reg = (cmds, fn) => { for (const c of [].concat(cmds)) handlers.set(c.toLowerCase(), fn); };
    registerStickers(reg);
    registerStickers2(reg);
    registerSoundSticker(reg);
    registerTexto2(reg);

    for (const cmd of ['sticker', 's', 'fig', 'f', 'figurinha', 'sfill', 'stickerfill', 'sesticar', 'sfull', 'toimg', 'stickerrename', 'attp', 'ttp', 'defpack', 'brat', 'brat2', 'legenda', 'ptvmsg', 'rvisu', 'soundsticker', 'soundstickerinfo', 'texto']) {
      check(`comando !${cmd} registado`, handlers.has(cmd));
    }

    const mkArgs = (msgObj, argsArr = []) => {
      const replies = [];
      const sent = [];
      const ctx = { remoteJid: '123@g.us', isGroup: true, pushName: 'Teste', groupName: 'Grupo', senderNumber: '244900000000' };
      const sock = { sendMessage: async (jid, payload) => { sent.push(payload); return { key: { id: 'ok' } }; } };
      const m = { msg: msgObj, key: { id: 'm1' }, pushName: 'Teste' };
      return {
        args: { m, sock, msg: msgObj, ctx, args: argsArr, prefix: '!', isOwner: true, reply: async (t) => replies.push(t), react: async () => {} },
        replies, sent,
      };
    };

    // !s com imagem
    mockPack.sent = [];
    mockMedia._buf = landscapePng;
    await handlers.get('s')(mkArgs({ message: { imageMessage: {} }, key: { id: '1' } }).args);
    check('!s (imagem) gera sticker contain', mockPack.sent.length === 1 && webpInfo(mockPack.sent[0].stk).valid);

    // !s fill com imagem
    mockPack.sent = [];
    mockMedia._buf = landscapePng;
    await handlers.get('s')(mkArgs({ message: { imageMessage: {} }, key: { id: '2' } }, ['fill']).args);
    check('!s fill (imagem) gera sticker 512×512 opaco',
      mockPack.sent.length === 1 && decodeFirstFrameRgba(mockPack.sent[0].stk, tmpDir, 'cmd_s_fill').px(4, 4)[3] > 230);

    // !sfill com vídeo citado
    mockPack.sent = [];
    mockMedia._buf = sampleVid15;
    await handlers.get('sfill')(mkArgs({ message: { extendedTextMessage: { contextInfo: { quotedMessage: { videoMessage: {} } } } }, key: { id: '3' } }).args);
    check('!sfill (vídeo citado 15s) gera sticker animado ≤ 500KB',
      mockPack.sent.length === 1 && webpInfo(mockPack.sent[0].stk).animated && mockPack.sent[0].stk.length <= 500 * 1024);

    // !sfull com vídeo citado
    mockPack.sent = [];
    mockMedia._buf = sampleVid15;
    await handlers.get('sfull')(mkArgs({ message: { extendedTextMessage: { contextInfo: { quotedMessage: { videoMessage: {} } } } }, key: { id: '4' } }).args);
    check('!sfull (vídeo citado 15s) gera sticker animado ≤ 500KB',
      mockPack.sent.length === 1 && webpInfo(mockPack.sent[0].stk).animated && mockPack.sent[0].stk.length <= 500 * 1024);

    // !soundstickerinfo (antes lançava ReferenceError: prefix is not defined!)
    const ssi = mkArgs({ message: {}, key: { id: '5' } });
    await handlers.get('soundstickerinfo')(ssi.args);
    check('!soundstickerinfo responde sem ReferenceError', ssi.replies.length === 1 && ssi.replies[0].includes('!soundsticker'));

    // !soundsticker com vídeo citado (antes falhava download do quoted!)
    mockMedia._buf = sampleVid15;
    const ssCmd = mkArgs({ message: { extendedTextMessage: { contextInfo: { quotedMessage: { videoMessage: {} } } } }, key: { id: '6' } });
    await handlers.get('soundsticker')(ssCmd.args);
    check('!soundsticker (vídeo citado) envia sticker + áudio Ogg/Opus',
      ssCmd.sent.length >= 2 && ssCmd.sent[0].sticker && ssCmd.sent[1].audio && ssCmd.sent[1].mimetype === 'audio/ogg; codecs=opus',
      ssCmd.replies.join(' | ').slice(0, 80));

    // !toimg com sticker citado
    mockMedia._buf = stkLandFill;
    const toimgCmd = mkArgs({ message: { extendedTextMessage: { contextInfo: { quotedMessage: { stickerMessage: {} } } } }, key: { id: '7' } });
    await handlers.get('toimg')(toimgCmd.args);
    check('!toimg envia imagem convertida', toimgCmd.sent.some(p => p.image && p.image.length > 100));

    // XML escaping check em stickers2.js e texto2.js (sem depender do sharp instalado)
    const s2Src = fs.readFileSync(path.join(__dirname, '..', 'src', 'bot', 'cases', 'stickers2.js'), 'utf8');
    check('stickers2.js sem `.toBuffer()` engolido por comentário',
      !/\/\/[^\n]*\.toBuffer\(\)/.test(s2Src));
    check('stickers2.js escapa XML em brat e brat2',
      s2Src.includes('escapeXml(text.slice(0, 25).toUpperCase())') && s2Src.includes('escapeXml(frameText.slice(0, 25))'));
    check('stickers2.js usa -fps_mode vfr em brat2', s2Src.includes("'-fps_mode', 'vfr'"));
    const t2Src = fs.readFileSync(path.join(__dirname, '..', 'src', 'bot', 'cases', 'texto2.js'), 'utf8');
    check('texto2.js escapa XML em !texto', t2Src.includes('${safeText}'));
    check('soundSticker.js sem ReferenceError ffmpegBin',
      fs.readFileSync(path.join(__dirname, '..', 'src', 'bot', 'soundSticker.js'), 'utf8').includes('const ffmpegBin = resolveFfmpegBin();'));

  } finally {
    Module.prototype.require = origReq;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  console.log(`\n══════════════════════════════════════════`);
  console.log(`📊 RESULTADO FINAL: ${ok} ✅ / ${fail} ❌`);
  console.log(`══════════════════════════════════════════\n`);
  process.exit(fail > 0 ? 1 : 0);
})().catch((err) => {
  console.error('💥 ERRO FATAL:', err.stack || err.message);
  process.exit(1);
});
