/**
 * StickerMaker — WebP 512×512 sem distorção.
 * O padrão é contain: preserva todos os píxeis da imagem original.
 * Cover/crop só pode ser pedido explicitamente; o fallback é FULL.
 * Quando a assinatura visível está ligada, a arte encaixa numa área própria
 * sem ser cortada, e não inclui nomes de remetente ou grupo.
 */

const { execSync, execFileSync } = require('child_process');
// v7.52 TURBO: ffmpeg assíncrono (o Sync parava todos os chats)
const execFileAsync = require('util').promisify(require('child_process').execFile);
let _Sticker, _StickerTypes;
function waSticker() {
  if (!_Sticker) {
    const m = require('wa-sticker-formatter');
    _Sticker = m.Sticker;
    _StickerTypes = m.StickerTypes;
  }
  return { Sticker: _Sticker, StickerTypes: _StickerTypes };
}
const crypto = require('crypto');
const fs   = require('fs');
const os   = require('os');
const path = require('path');

/** ID estável: o mesmo seed dá SEMPRE o mesmo pack (WhatsApp agrupa). */
function makePackId(seed = '') {
  const base = String(seed || 'dark-net-default').replace(/\s+/g, ' ').trim().slice(0, 120);
  const h = crypto.createHash('md5')
    .update('darkbot-pack|' + base)
    .digest('hex')
    .slice(0, 16);
  return `com.darkbot.pack.${h}`;
}

/**
 * O publisher é a identidade visível no WhatsApp. Mantém a marca escolhida
 * para o pack, mas não deixa que uma figurinha gerada pelo bot circule sem a
 * assinatura do próprio bot.
 */

/**
 * Fontes Unicode para pack/author names
 * Transformam texto normal em estilos diferentes
 */
const UNICODE_FONTS = {
  normal: (text) => text,
  bold: (text) => {
    const boldMap = { 'A':'𝗔','B':'𝗕','C':'𝗖','D':'𝗗','E':'𝗘','F':'𝗙','G':'𝗚','H':'𝗛','I':'𝗜','J':'𝗝','K':'𝗞','L':'𝗟','M':'𝗠','N':'𝗡','O':'𝗢','P':'𝗣','Q':'𝗤','R':'𝗥','S':'𝗦','T':'𝗧','U':'𝗨','V':'𝗩','W':'𝗪','X':'𝗫','Y':'𝗬','Z':'𝗭','a':'𝗮','b':'𝗯','c':'𝗰','d':'𝗱','e':'𝗲','f':'𝗳','g':'𝗴','h':'𝗵','i':'𝗶','j':'𝗷','k':'𝗸','l':'𝗹','m':'𝗺','n':'𝗻','o':'𝗼','p':'𝗽','q':'𝗾','r':'𝗿','s':'𝘀','t':'𝘁','u':'𝘂','v':'𝘃','w':'𝘄','x':'𝘅','y':'𝘆','z':'𝘇','0':'𝟬','1':'𝟭','2':'𝟮','3':'𝟯','4':'𝟰','5':'𝟱','6':'𝟲','7':'𝟳','8':'𝟴','9':'𝟵' };
    return text.split('').map(c => boldMap[c] || c).join('');
  },
  italic: (text) => {
    const italicMap = { 'A':'𝘈','B':'𝘉','C':'𝐶','D':'𝐷','E':'𝐸','F':'𝐹','G':'𝐺','H':'𝐻','I':'𝐼','J':'𝐽','K':'𝐾','L':'𝐿','M':'𝑀','N':'𝑁','O':'𝑂','P':'𝑃','Q':'𝑄','R':'𝑅','S':'𝑆','T':'𝑇','U':'𝑈','V':'𝑉','W':'𝑊','X':'𝑋','Y':'𝑌','Z':'𝑍','a':'𝑎','b':'𝑏','c':'𝑐','d':'𝑑','e':'𝑒','f':'𝑓','g':'𝑔','h':'ℎ','i':'𝑖','j':'𝑗','k':'𝑘','l':'𝑙','m':'𝑚','n':'𝑛','o':'𝑜','p':'𝑝','q':'𝑞','r':'𝑟','s':'𝑠','t':'𝑡','u':'𝑢','v':'𝑣','w':'𝑤','x':'𝑥','y':'𝑦','z':'𝑧' };
    return text.split('').map(c => italicMap[c] || c).join('');
  },
  boldItalic: (text) => {
    const biMap = { 'A':'𝘼','B':'𝘽','C':'𝘾','D':'𝘿','E':'𝙀','F':'𝙁','G':'𝙂','H':'𝙃','I':'𝙄','J':'𝙅','K':'𝙆','L':'𝙇','M':'𝙈','N':'𝙉','O':'𝙊','P':'𝙋','Q':'𝙌','R':'𝙍','S':'𝙎','T':'𝙏','U':'𝙐','V':'𝙑','W':'𝙒','X':'𝙓','Y':'𝙔','Z':'𝙕','a':'𝙖','b':'𝙗','c':'𝙘','d':'𝙙','e':'𝙚','f':'𝙛','g':'𝙜','h':'𝙝','i':'𝙞','j':'𝙟','k':'𝙠','l':'𝙡','m':'𝙢','n':'𝙣','o':'𝙤','p':'𝙥','q':'𝙦','r':'𝙧','s':'𝙨','t':'𝙩','u':'𝙪','v':'𝙫','w':'𝙬','x':'𝙭','y':'𝙮','z':'𝙯' };
    return text.split('').map(c => biMap[c] || c).join('');
  },
  sans: (text) => {
    const sansMap = { 'A':'𝖠','B':'𝖡','C':'𝖢','D':'𝖣','E':'𝖤','F':'𝖥','G':'𝖦','H':'𝖧','I':'𝖨','J':'𝖩','K':'𝖪','L':'𝖫','M':'𝖬','N':'𝖭','O':'𝖮','P':'𝖯','Q':'𝖰','R':'𝖱','S':'𝖲','T':'𝖳','U':'𝖴','V':'𝖵','W':'𝖶','X':'𝖷','Y':'𝖸','Z':'𝖹','a':'𝖺','b':'𝖻','c':'𝖼','d':'𝖽','e':'𝖾','f':'𝖿','g':'𝗀','h':'𝗁','i':'𝗂','j':'𝗃','k':'𝗄','l':'𝗅','m':'𝗆','n':'𝗇','o':'𝗈','p':'𝗉','q':'𝗊','r':'𝗋','s':'𝗌','t':'𝗍','u':'𝗎','v':'𝗏','w':'𝗐','x':'𝗑','y':'𝗒','z':'𝗓' };
    return text.split('').map(c => sansMap[c] || c).join('');
  },
  sansBold: (text) => {
    const sbMap = { 'A':'𝗔','B':'𝗕','C':'𝗖','D':'𝗗','E':'𝗘','F':'𝗙','G':'𝗚','H':'𝗛','I':'𝗜','J':'𝗝','K':'𝗞','L':'𝗟','M':'𝗠','N':'𝗡','O':'𝗢','P':'𝗣','Q':'𝗤','R':'𝗥','S':'𝗦','T':'𝗧','U':'𝗨','V':'𝗩','W':'𝗪','X':'𝗫','Y':'𝗬','Z':'𝗭','a':'𝗮','b':'𝗯','c':'𝗰','d':'𝗱','e':'𝗲','f':'𝗳','g':'𝗴','h':'𝗵','i':'𝗶','j':'𝗷','k':'𝗸','l':'𝗹','m':'𝗺','n':'𝗻','o':'𝗼','p':'𝗽','q':'𝗾','r':'𝗿','s':'𝘀','t':'𝘁','u':'𝘂','v':'𝘃','w':'𝘄','x':'𝘅','y':'𝘆','z':'𝘇' };
    return text.split('').map(c => sbMap[c] || c).join('');
  },
  fancy: (text) => {
    const fancyMap = { 'A':'𝔄','B':'𝔅','C':'ℭ','D':'𝔇','E':'𝔈','F':'𝔉','G':'𝔊','H':'ℌ','I':'ℑ','J':'𝔍','K':'𝔎','L':'𝔏','M':'𝔐','N':'𝔑','O':'𝔒','P':'𝔓','Q':'𝔔','R':'ℜ','S':'𝔖','T':'𝔗','U':'𝔘','V':'𝔙','W':'𝔚','X':'𝔛','Y':'𝔜','Z':'ℨ','a':'𝔞','b':'𝔟','c':'𝔠','d':'𝔡','e':'𝔢','f':'𝔣','g':'𝔤','h':'𝔥','i':'𝔦','j':'𝔧','k':'𝔨','l':'𝔩','m':'𝔪','n':'𝔫','o':'𝔬','p':'𝔭','q':'𝔮','r':'𝔯','s':'𝔰','t':'𝔱','u':'𝔲','v':'𝔳','w':'𝔴','x':'𝔵','y':'𝔶','z':'𝔷' };
    return text.split('').map(c => fancyMap[c] || c).join('');
  },
  doubleStruck: (text) => {
    const dsMap = { 'A':'𝔸','B':'𝔹','C':'ℂ','D':'𝔻','E':'𝔼','F':'𝔽','G':'𝔾','H':'ℍ','I':'𝕀','J':'𝕁','K':'𝕂','L':'𝕃','M':'𝕄','N':'ℕ','O':'𝕆','P':'ℙ','Q':'ℚ','R':'ℝ','S':'𝕊','T':'𝕋','U':'𝕌','V':'𝕍','W':'𝕎','X':'𝕏','Y':'𝕐','Z':'ℤ','a':'𝕒','b':'𝕓','c':'𝕔','d':'𝕕','e':'𝕖','f':'𝕗','g':'𝕘','h':'𝕙','i':'𝕚','j':'𝕛','k':'𝕜','l':'𝕝','m':'𝕞','n':'𝕟','o':'𝕠','p':'𝕡','q':'𝕢','r':'𝕣','s':'𝕤','t':'𝕥','u':'𝕦','v':'𝕧','w':'𝕨','x':'𝕩','y':'𝕪','z':'𝕫','0':'𝟘','1':'𝟙','2':'𝟚','3':'𝟛','4':'𝟜','5':'𝟝','6':'𝟞','7':'𝟟','8':'𝟠','9':'𝟡' };
    return text.split('').map(c => dsMap[c] || c).join('');
  }
};


/**
 * Obter pack e author com perfil personalizado aplicado
 */
async function getStickerMetadata(groupJid) {
  try {
    const stickerProfile = require('./stickerProfile');
    const profile = await stickerProfile.getStickerProfile(groupJid);
    
    if (!profile) {
      // Perfil padrão
      return {
        pack: 'Dark Net Ao',
        author: 'DARK BOT',
        emojis: ['✨']
      };
    }
    
    // Obter nome do autor com título e fonte
    let authorName = stickerProfile.getFullAuthorName(profile);
    if (profile.authorFont && profile.authorFont !== 'normal') {
      authorName = applyFont(authorName, profile.authorFont);
    }
    
    // Obter nome do pack com fonte
    let packName = stickerProfile.getPackName(profile) || 'Dark Net Ao';
    if (profile.packFont && profile.packFont !== 'normal') {
      packName = applyFont(packName, profile.packFont);
    }
    
    // Combinar com nome do bot se necessário
    let finalAuthor = authorName;
    if (profile.showBotName) {
      let botName = 'DARK BOT';
      try { botName = String(require('../config').bot?.name || botName).trim() || botName; } catch {}
      
      // Aplicar fonte ao bot
      if (profile.botFont && profile.botFont !== 'normal') {
        botName = applyFont(botName, profile.botFont);
      }
      
      finalAuthor = authorName ? `${authorName} • ${botName}` : botName;
    }
    
    return {
      pack: packName,
      author: finalAuthor,
      emojis: ['✨']
    };
  } catch (err) {
    console.error('[StickerMaker] Erro ao obter metadata:', err.message);
    return {
      pack: 'Dark Net Ao',
      author: 'DARK BOT',
      emojis: ['✨']
    };
  }
}

function applyFont(text, fontName = 'normal') {
  const font = UNICODE_FONTS[fontName] || UNICODE_FONTS.normal;
  return font(text);
}

function withBotDetails(author = '') {
  let botName = 'DARK BOT';
  try { botName = String(require('../config').bot?.name || botName).trim() || botName; } catch {}
  const brand = String(author || '').replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
  
  // Se author já contém botName, retornar só author (evitar duplicação)
  if (brand.toLowerCase().includes(botName.toLowerCase())) {
    return brand.slice(0, 128);
  }
  
  // Se author está vazio, retornar só botName
  if (!brand) {
    return botName.slice(0, 128);
  }
  
  // Combinar: author • botName
  return (brand + ' • ' + botName).slice(0, 128);
}

/**
 * EXIF completo do WhatsApp.
 * android/ios-app-store-link = o que o "Ver pacote" abre
 * se a pessoa ainda não tiver o pack guardado.
 */
function safeHttpsUrl(value = '') {
  try {
    const u = new URL(String(value || '').trim());
    return u.protocol === 'https:' ? u.toString() : '';
  } catch { return ''; }
}

function storeUrlFor(value = '', platform = '') {
  const url = safeHttpsUrl(value);
  if (!url) return '';
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (platform === 'android' && [
      'play.google.com', 'amazon.com', 'www.amazon.com', 'apps.samsung.com', 'galaxystore.samsung.com',
      'appgallery.huawei.com', 'consumer.huawei.com', 'f-droid.org', 'www.f-droid.org',
      'apkpure.com', 'www.apkpure.com', 'uptodown.com', 'www.uptodown.com', 'apps.microsoft.com',
    ].includes(host)) return url;
    if (platform === 'ios' && ['apps.apple.com', 'itunes.apple.com', 'testflight.apple.com'].includes(host)) return url;
  } catch {}
  return '';
}

/**
 * Links de canal/website são metadados de publisher, não links de loja.
 * Só os links de lojas reconhecidas vão para android/ios-app-store-link.
 */
function buildStickerExifJson({ packId, pack, author, url, channelUrl, publisherWebsite, androidStoreUrl, iosStoreUrl, storeUrl, emojis, sourcePackId, sourcePlatform } = {}) {
  const website = safeHttpsUrl(publisherWebsite || channelUrl || url);
  const androidStore = storeUrlFor(androidStoreUrl || storeUrl, 'android');
  const iosStore = storeUrlFor(iosStoreUrl || storeUrl, 'ios');
  const brand = String(author || 'Dark Net Ao').split('\n')[0].slice(0, 128);
  const packName = String(pack || 'Dark Net Ao').slice(0, 128);
  return {
    'sticker-pack-id': packId || makePackId(packName || website || 'dark-net-ao'),
    'sticker-pack-name': packName,
    'sticker-pack-publisher': brand,
    'android-app-store-link': androidStore,
    'ios-app-store-link': iosStore,
    'android-play-store-link': androidStore,
    'sticker-pack-publisher-website': website,
    'publisher-website': website,
    // Campos próprios, ignorados com segurança por clientes antigos, mantêm
    // rastreável a origem e a autoria do DARK BOT quando o sticker é reenviado.
    'darkbot-generated-by': withBotDetails(''),
    'darkbot-source-pack-id': String(sourcePackId || '').slice(0, 180),
    'darkbot-source-platform': String(sourcePlatform || '').slice(0, 40),
    emojis: Array.isArray(emojis) && emojis.length ? emojis : ['✨'],
  };
}

async function writeStickerExif(webpBuf, meta = {}) {
  if (!webpBuf || !webpBuf.length) return webpBuf;
  const json = JSON.stringify(buildStickerExifJson(meta));
  const exif = Buffer.concat([
    Buffer.from([
      0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57,
      0x07, 0x00, 0x00, 0x00, 0x00, 0x00, 0x16, 0x00, 0x00, 0x00,
    ]),
    Buffer.from(json, 'utf-8'),
  ]);
  exif.writeUIntLE(Buffer.byteLength(json), 14, 4);
  try {
    const { Image } = require('node-webpmux');
    const img = new Image();
    await img.load(webpBuf);
    img.exif = exif;
    const out = await img.save(null);
    return out && out.length > 50 ? out : webpBuf;
  } catch {
    return webpBuf;
  }
}

/* ─── ffmpeg disponível? ──────────────────────────────────────── */
function getFfmpegBin() {
  if (process.env.FFMPEG_PATH && fs.existsSync(process.env.FFMPEG_PATH)) {
    return process.env.FFMPEG_PATH;
  }
  try {
    const bin = require('ffmpeg-static');
    if (bin && fs.existsSync(bin)) return bin;
  } catch {}
  return 'ffmpeg';
}
function hasFfmpeg() {
  try { execFileSync(getFfmpegBin(), ['-version'], { stdio: 'ignore' }); return true; } catch { return false; }
}
const FFMPEG_BIN = getFfmpegBin();
const FFMPEG_OK = hasFfmpeg();

/* ─── Modos de proporção ──────────────────────────────────────── */
const FIT_FILL_ALIASES = new Set(['fill', 'stretch', 'esticar', 'estica', 'quadrado', 'exact', 'square', 'sticker', 'forcado', 'forçado']);
const FIT_COVER_ALIASES = new Set(['cover', 'crop', 'cortar', 'preencher']);

function normalizeFit(fit = 'contain') {
  const v = String(fit || 'contain').toLowerCase().trim();
  if (FIT_FILL_ALIASES.has(v)) return 'fill';
  if (FIT_COVER_ALIASES.has(v)) return 'cover';
  return 'contain';
}

function buildFfmpegScaleFilter(fit = 'contain', targetH = 512) {
  const mode = normalizeFit(fit);
  if (mode === 'fill') {
    // Proporção exata do sticker (ignora proporção original de imagem/GIF/vídeo)
    return `scale=512:${targetH}:flags=lanczos`;
  }
  if (mode === 'cover') {
    return `scale=w=512:h=${targetH}:force_original_aspect_ratio=increase:flags=lanczos,crop=512:${targetH}`;
  }
  return `scale=w=512:h=${targetH}:force_original_aspect_ratio=decrease:flags=lanczos,pad=512:${targetH}:(ow-iw)/2:(oh-ih)/2:color=0x00000000`;
}

function probeMediaDuration(filePath) {
  try {
    const { spawnSync } = require('child_process');
    const r = spawnSync(FFMPEG_BIN, ['-i', filePath, '-f', 'null', '-'], {
      timeout: 5000, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024,
    });
    const m = String(r.stderr || '').match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
    if (m) return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  } catch {}
  return 0;
}

/* ─── Detecta tipo pelo magic bytes ──────────────────────────── */
function detectMime(buffer) {
  if (!buffer || buffer.length < 12) return 'image/jpeg';
  const h = buffer.slice(0, 12);
  if (h[0] === 0x89 && h[1] === 0x50)                                            return 'image/png';
  if (h[0] === 0xFF && h[1] === 0xD8)                                            return 'image/jpeg';
  if (h.slice(0,4).toString()==='RIFF' && h.slice(8,12).toString()==='WEBP')     return 'image/webp';
  if (h.slice(0,6).toString()==='GIF89a' || h.slice(0,6).toString()==='GIF87a') return 'image/gif';
  if (h.slice(4,8).toString() === 'ftyp')                                         return 'video/mp4';
  if (h[0] === 0x1A && h[1] === 0x45)                                            return 'video/webm';
  if (h.slice(0,4).toString() === 'RIFF')                                        return 'video/avi';
  return 'image/jpeg';
}


function escapeXml(s = '') {
  return String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[ch]));
}

function watermarkSvg(options = {}) {
  const opts = typeof options === 'string' ? { brand: options } : (options || {});
  const brand = escapeXml(String(opts.brand || 'Dark Net Ao').trim().slice(0, 48));
  const channel = escapeXml(String(opts.channelName || '').trim().slice(0, 56));
  const slogan = escapeXml(String(opts.slogan || '').trim().slice(0, 64));
  const includeLink = opts.includeLink === true;
  const link = includeLink ? escapeXml(String(opts.channelUrl || '').replace(/^https?:\/\//i, '').slice(0, 48)) : '';
  const clean = String(opts.theme || 'darktoxic').toLowerCase() === 'clean';
  const accent = clean ? '#ffffff' : '#a3e635';
  const second = clean ? '#b8c0cc' : '#a855f7';
  const subtitle = channel || (includeLink ? link : '') || 'STICKER PACK';
  const small = slogan || (includeLink && channel ? link : '');
  return Buffer.from(`<svg width="512" height="96" viewBox="0 0 512 96" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#090b10"/><stop offset="1" stop-color="#15101f"/></linearGradient>
      <filter id="glow"><feGaussianBlur stdDeviation="2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    </defs>
    <rect width="512" height="96" rx="16" fill="url(#bg)"/>
    <path d="M16 2H496" stroke="${accent}" stroke-width="3" opacity=".92" filter="url(#glow)"/>
    <circle cx="42" cy="48" r="18" fill="none" stroke="${second}" stroke-width="2"/>
    <path d="M33 48h18M42 39v18" stroke="${accent}" stroke-width="2"/>
    <text x="72" y="39" font-family="Arial, Helvetica, sans-serif" font-size="23" font-weight="900" fill="#fff">${brand}</text>
    <text x="72" y="61" font-family="Arial, Helvetica, sans-serif" font-size="14" font-weight="700" fill="${accent}">${subtitle}</text>
    <text x="72" y="81" font-family="Arial, Helvetica, sans-serif" font-size="10" font-weight="600" fill="${second}">${small}</text>
    <text x="482" y="59" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="10" font-weight="700" fill="${second}">DARKTOXIC</text>
  </svg>`);
}

/* ─── WebP animado? (sticker.ly serve os animados em .webp) ─────── */
/* VP8X: byte 20 = flags, bit 0x02 = animação. Fallback: chunks ANIM/ANMF. */
function isAnimatedWebp(buffer) {
  try {
    if (!buffer || buffer.length < 24) return false;
    if (buffer.slice(0, 4).toString() !== 'RIFF') return false;
    if (buffer.slice(8, 12).toString() !== 'WEBP') return false;
    if (buffer.slice(12, 16).toString() === 'VP8X' && (buffer[20] & 0x02)) return true;
    const head = buffer.slice(0, Math.min(buffer.length, 128 * 1024)).toString('latin1');
    return head.includes('ANMF') || head.includes('ANIM');
  } catch { return false; }
}

/* ─── GIF/WebP animado → WebP 512×512 (contain | cover | fill) ─ */
async function gifToWebpSquare(buffer, fit = 'contain', signatureOptions = null) {
  const mode = normalizeFit(fit);
  const maxBytes = Number(process.env.STICKER_ANIM_MAX_BYTES || 490 * 1024);
  try {
    const sharp = require('sharp');
    let pages = undefined, qs = [75, 55, 35, 20];
    try {
      const meta = await sharp(buffer, { animated: true }).metadata();
      const np = meta.pages || 1;
      if (np > 200) pages = 200;           // tecto generoso (~20s)
      if (np > 90) qs = [30, 18];          // anim longa
      else if (np > 45) qs = [60, 40, 22]; // anim média
    } catch {}
    let last = null;
    for (const q of qs) {
      const signed = !!signatureOptions;
      const imageHeight = signed ? 416 : 512;
      let pipeline = sharp(buffer, { animated: true, ...(pages ? { pages } : {}) })
        .resize(512, imageHeight, {
          fit: mode,
          position: 'centre',
          background: { r: 0, g: 0, b: 0, alpha: 0 },
          withoutEnlargement: false,
        });
      if (signed) {
        pipeline = pipeline.extend({ top: 0, bottom: 96, left: 0, right: 0, background: { r: 0, g: 0, b: 0, alpha: 0 } })
          .composite([{ input: watermarkSvg(signatureOptions), left: 0, top: 416 }]);
      }
      last = await pipeline.webp({
        quality: q,
        effort: 3,
        lossless: false,
        loop: 0,
        delay: [],
      }).toBuffer();
      if (last.length <= maxBytes) return last;
    }
    if (last && last.length > maxBytes && FFMPEG_OK) {
      try {
        const ffOut = await encodeVideoToWebp(buffer, { fit: mode, signatureOptions, maxBytes });
        if (ffOut && ffOut.length > 200 && ffOut.length < last.length) return ffOut;
      } catch {}
    }
    return last;
  } catch (e) {
    // Fallback FFmpeg se sharp não estiver disponível ou falhar num GIF/WebP complexo
    if (FFMPEG_OK) {
      return encodeVideoToWebp(buffer, { fit: mode, signatureOptions, maxBytes });
    }
    throw e;
  }
}

/* ─── Encoder adaptativo de vídeo/GIF/WebP animado → WebP 512×512 ── */
async function encodeVideoToWebp(inputBuf, opts = {}) {
  const mode = normalizeFit(opts.fit || 'contain');
  const requestedMaxSec = Number(opts.maxSec || process.env.STICKER_VIDEO_MAX_SEC || 30);
  const maxSec = Number.isFinite(requestedMaxSec) && requestedMaxSec > 0 ? Math.min(requestedMaxSec, 120) : 30;
  const maxBytes = Number(opts.maxBytes || process.env.STICKER_ANIM_MAX_BYTES || 490 * 1024);
  const signatureOptions = opts.signatureOptions || null;

  const tmp = path.join(os.tmpdir(), `stk_${Date.now()}_${Math.random().toString(36).slice(2)}`);
  const inFile = `${tmp}.in`;
  const outFile = `${tmp}.webp`;
  const signatureFile = `${tmp}.svg`;

  const runPass = async (sec, fps, q, compLevel = 3) => {
    const args = ['-y'];
    if (sec > 0) args.push('-t', String(sec));
    args.push('-i', inFile);

    // Sem transparência necessária (fill/cover sem assinatura), yuv420p é mais
    // rápido e menor no encoder lossy libwebp_anim.
    const pixFmt = (signatureOptions || mode === 'contain') ? 'rgba' : 'yuv420p';

    if (signatureOptions) {
      if (!fs.existsSync(signatureFile)) fs.writeFileSync(signatureFile, watermarkSvg(signatureOptions));
      const baseScale = buildFfmpegScaleFilter(mode, 416);
      args.push(
        '-loop', '1', '-i', signatureFile,
        '-filter_complex', [
          `[0:v]${baseScale},pad=512:512:0:0:color=0x00000000[base]`,
          '[1:v]format=rgba[signature]',
          `[base][signature]overlay=0:416:shortest=1,fps=${fps},format=rgba[out]`,
        ].join(';'),
        '-map', '[out]', '-shortest',
      );
    } else {
      args.push('-vf', [
        buildFfmpegScaleFilter(mode, 512),
        `fps=${fps}`,
        `format=${pixFmt}`,
      ].join(','));
    }

    args.push(
      '-vcodec', 'libwebp_anim',
      '-lossless', '0',
      '-quality', String(q),
      '-compression_level', String(compLevel),
      '-loop', '0',
      '-fps_mode', 'vfr',
      '-an',
      outFile,
    );

    await execFileAsync(FFMPEG_BIN, args, { timeout: 45000, stdio: 'ignore' });
    const result = fs.readFileSync(outFile);
    if (!result || result.length < 200) throw new Error('WebP vazio');
    return result;
  };

  try {
    fs.writeFileSync(inFile, inputBuf);
    const detectedDur = probeMediaDuration(inFile);
    const effDur = detectedDur > 0 ? Math.min(detectedDur, maxSec) : maxSec;

    // Escada adaptativa rápida (c=2..3) para respeitar o limite do WhatsApp (~500KB)
    // mesmo em vídeos de 30s–65s+ de alta entropia.
    let best = null;
    if (effDur <= 8) {
      for (const p of [
        { sec: effDur, fps: 12, q: 72, c: 3 },
        { sec: effDur, fps: 10, q: 52, c: 3 },
        { sec: effDur, fps: 8,  q: 36, c: 3 },
        { sec: effDur, fps: 6,  q: 22, c: 2 },
        { sec: effDur, fps: 5,  q: 14, c: 2 },
      ]) {
        const buf = await runPass(p.sec, p.fps, p.q, p.c);
        if (!best || buf.length < best.length) best = buf;
        if (buf.length <= maxBytes) return buf;
      }
      return best;
    }

    // Vídeos médios/longos: 1ª passagem rápida estima compressibilidade
    const probeFps = effDur <= 20 ? 10 : 6;
    const probeQ   = effDur <= 20 ? 55 : 36;
    best = await runPass(effDur, probeFps, probeQ, 2);
    if (best.length <= maxBytes) return best;

    // Se exceder muito (> 2.2x), calcula duração proporcional em vez de repetir passagens lentas
    if (best.length > maxBytes * 2.2) {
      const estSec = Math.max(6, Math.min(effDur, Math.floor(effDur * (maxBytes / best.length) * 1.15)));
      const fastPasses = [
        { sec: estSec, fps: 5, q: 24, c: 2 },
        { sec: Math.max(5, Math.floor(estSec * 0.7)), fps: 5, q: 18, c: 2 },
        { sec: 5, fps: 5, q: 14, c: 2 },
      ];
      for (const p of fastPasses) {
        const buf = await runPass(p.sec, p.fps, p.q, p.c);
        if (buf.length < best.length) best = buf;
        if (buf.length <= maxBytes) return buf;
      }
      return best;
    }

    const tailPasses = effDur <= 20
      ? [
          { sec: effDur, fps: 8, q: 36, c: 2 },
          { sec: effDur, fps: 6, q: 22, c: 2 },
          { sec: effDur, fps: 5, q: 14, c: 2 },
          { sec: Math.min(effDur, 12), fps: 5, q: 18, c: 2 },
        ]
      : [
          { sec: effDur, fps: 4, q: 20, c: 2 },
          { sec: effDur, fps: 3, q: 14, c: 2 },
          { sec: Math.min(effDur, 15), fps: 5, q: 18, c: 2 },
          { sec: Math.min(effDur, 10), fps: 5, q: 16, c: 2 },
          { sec: Math.min(effDur, 6),  fps: 5, q: 14, c: 2 },
        ];

    for (const p of tailPasses) {
      const buf = await runPass(p.sec, p.fps, p.q, p.c);
      if (buf.length < best.length) best = buf;
      if (buf.length <= maxBytes) return buf;
    }
    return best;
  } finally {
    try { fs.unlinkSync(inFile); } catch {}
    try { fs.unlinkSync(outFile); } catch {}
    try { fs.unlinkSync(signatureFile); } catch {}
  }
}

/* ─── Vídeo MP4/WebM → WebP 512×512 (contain | cover | fill) ──── */
async function videoToWebpSquare(inputBuf, maxSec = Number(process.env.STICKER_VIDEO_MAX_SEC || 30), fit = 'contain', signatureOptions = null) {
  return encodeVideoToWebp(inputBuf, { maxSec, fit, signatureOptions });
}

async function videoToWebpFill(inputBuf, maxSec = Number(process.env.STICKER_VIDEO_MAX_SEC || 30), signatureOptions = null) {
  return encodeVideoToWebp(inputBuf, { maxSec, fit: 'fill', signatureOptions });
}

/* ─── Imagem estática → WebP 512×512 (contain | cover | fill) ─── */
async function imageToWebpSquare(buffer, fit = 'contain', signatureOptions = null) {
  const mode = normalizeFit(fit);
  const signed = !!signatureOptions;
  const imageHeight = signed ? 416 : 512;
  const qualities = [95, 90, 85, 78, 65, 50];
  const maxSize = 1024 * 1024; // 1MB para estáticos

  try {
    const sharp = require('sharp');
    let last = null;
    for (const q of qualities) {
      let img = sharp(buffer)
        .resize(512, imageHeight, {
          fit: mode,
          position: 'centre',
          background: { r: 0, g: 0, b: 0, alpha: 0 },
          withoutEnlargement: false,
          kernel: sharp.kernel.lanczos3,
        });

      if (signed) {
        const art = await img.png().toBuffer();
        last = await sharp({ create: { width: 512, height: 512, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
          .composite([{ input: art, left: 0, top: 0 }, { input: watermarkSvg(signatureOptions), left: 0, top: 416 }])
          .webp({ quality: q, lossless: false, effort: 4 }).toBuffer();
      } else {
        last = await img.webp({ quality: q, lossless: false, effort: 4 }).toBuffer();
      }
      if (last.length <= maxSize * 0.95) return last;
    }
    return last;
  } catch (e) {
    // Fallback FFmpeg para ambientes sem sharp ou imagens que sharp rejeite
    if (FFMPEG_OK) {
      return imageToWebpFfmpeg(buffer, mode, signatureOptions);
    }
    throw e;
  }
}

async function imageToWebpFfmpeg(buffer, fit = 'contain', signatureOptions = null) {
  const mode = normalizeFit(fit);
  const tmp = path.join(os.tmpdir(), `stkimg_${Date.now()}_${Math.random().toString(36).slice(2)}`);
  const inFile = `${tmp}.in`;
  const outFile = `${tmp}.webp`;
  const sigFile = `${tmp}.svg`;
  try {
    fs.writeFileSync(inFile, buffer);
    const args = ['-y', '-i', inFile];
    if (signatureOptions) {
      fs.writeFileSync(sigFile, watermarkSvg(signatureOptions));
      args.push(
        '-i', sigFile,
        '-filter_complex', [
          `[0:v]${buildFfmpegScaleFilter(mode, 416)},pad=512:512:0:0:color=0x00000000[base]`,
          '[1:v]format=rgba[sig]',
          '[base][sig]overlay=0:416,format=rgba[out]',
        ].join(';'),
        '-map', '[out]',
      );
    } else {
      args.push('-vf', `${buildFfmpegScaleFilter(mode, 512)},format=rgba`);
    }
    args.push('-frames:v', '1', '-vcodec', 'libwebp', '-lossless', '0', '-quality', '88', '-compression_level', '4', outFile);
    await execFileAsync(FFMPEG_BIN, args, { timeout: 30000, stdio: 'ignore' });
    const out = fs.readFileSync(outFile);
    if (!out || out.length < 100) throw new Error('WebP vazio (ffmpeg)');
    return out;
  } finally {
    try { fs.unlinkSync(inFile); } catch {}
    try { fs.unlinkSync(outFile); } catch {}
    try { fs.unlinkSync(sigFile); } catch {}
  }
}

/* ─── Injeta metadados via Sticker (pack/author) ─────────────── */
function packStickerOpts(pack, author, packId, type, quality = 95) { // v13.21: qualidade padrão melhorada
  const { StickerTypes } = waSticker();
  type = type || StickerTypes.FULL;
  return {
    pack,
    author,
    type,
    quality,
    id: packId || `darkbot-${Date.now()}`,
    categories: ['✨'],
  };
}

async function injectMeta(webpBuf, pack, author, packId, packUrl = '', extra = {}) {
  const id = packId || makePackId(pack || packUrl || 'Dark Net Ao');
  const publisher = withBotDetails(author);
  const meta = {
    packId: id, pack, author: publisher,
    url: packUrl,
    channelUrl: extra.channelUrl || packUrl,
    publisherWebsite: extra.publisherWebsite || extra.channelUrl || packUrl,
    androidStoreUrl: extra.androidStoreUrl || '',
    iosStoreUrl: extra.iosStoreUrl || '',
    sourcePackId: extra.sourcePackId || '',
    sourcePlatform: extra.sourcePlatform || '',
  };
  const written = await writeStickerExif(webpBuf, meta);
  if (written && written !== webpBuf && written.length > 50) return written;
  const { Sticker, StickerTypes } = waSticker();
  const stk = new Sticker(webpBuf, packStickerOpts(pack, publisher, id, StickerTypes.FULL, 100));
  const fallback = await stk.toBuffer();
  return writeStickerExif(fallback, meta);
}

async function finalizeSticker(webpBuf, pack, author, packId, packUrl, exifOptions, enabled = true) {
  if (!enabled) return webpBuf;
  return injectMeta(webpBuf, pack, author, packId, packUrl, exifOptions);
}

/**
 * Renomeia o pack/author de um sticker JÁ PRONTO (webp) sem re-encodar.
 * Escreve só os metadados EXIF → preserva animação, qualidade e frames.
 * Funciona com qualquer sticker: estático ou animado, de quem quer que seja.
 * @param {Buffer} webpBuf  sticker original (webp)
 * @param {{packName?:string, authorName?:string, packUrl?:string}} opts
 */
async function renameMeta(webpBuf, { packName = '', authorName = '', packUrl = '', channelUrl = '', androidStoreUrl = '', iosStoreUrl = '' } = {}) {
  if (!webpBuf || webpBuf.length < 100) throw new Error('sticker inválido');
  const pack = String(packName || 'Dark Net Ao').trim().slice(0, 128);
  const author = String(authorName || 'Dark Net Ao').trim().slice(0, 128);
  const url = String(packUrl || channelUrl || '').trim();
  const id = makePackId((url || '') + '|' + pack);
  const out = await injectMeta(webpBuf, pack, author, id, url, { channelUrl, androidStoreUrl, iosStoreUrl });
  if (out && out.length > 50) return out;
  throw new Error('não consegui renomear o sticker');
}

/* ─── API PÚBLICA ─────────────────────────────────────────────── */
/**
 * Cria sticker WhatsApp 512x512 quadrado.
 *
 * @param {Buffer} buffer     - imagem, vídeo ou GIF
 * @param {object} opts
 * @param {string} opts.botName
 * @param {string} opts.ownerName
 * @param {string} opts.userName
 * @param {string} opts.groupName
 * @param {boolean} opts.isVideo  - true se for vídeo/GIF
 */
async function create(buffer, rawOpts = {}) {
  // A imagem inteira (contain) é o padrão.
  // fill/stretch adapta directamente à proporção do sticker (512×512).
  // cover/crop corta o excesso para preencher 512×512.
  const mode = normalizeFit(rawOpts?.fit || '');
  if (mode === 'fill' || rawOpts?.fill === true || rawOpts?.stretch === true) return createFill(buffer, rawOpts);
  if (mode === 'cover' || rawOpts?.crop === true) return createCover(buffer, rawOpts);
  return createFull(buffer, rawOpts);
}

/**
 * Novo método: força a imagem, GIF ou vídeo para a proporção exata do sticker (512×512),
 * sem barras transparentes e sem cortar nenhuma parte da mídia.
 */
async function createFill(buffer, rawOpts = {}) {
  let opts = rawOpts;
  try { opts = await require('./stickerWm').apply(rawOpts); } catch {}
  const {
    isVideo, maxSec, packName = '', authorName = '', brand = 'Dark Net Ao', channelName = '', slogan = '',
    watermarkText = '', visibleWatermark = false, metadataEnabled = true, packId = null, packUrl = '',
    channelUrl = '', publisherWebsite = '', androidStoreUrl = '', iosStoreUrl = '', theme = 'darktoxic',
    includeLinkInSticker = false, preAnimated = false,
  } = opts;
  const pack = packName || channelName || brand || 'Dark Net Ao';
  const author = brand || authorName || 'Dark Net Ao';
  const urlPack = packUrl || channelUrl || '';
  const idPack = packId || makePackId((channelUrl || urlPack || brand) + '|' + pack);
  const exifOptions = { channelUrl, publisherWebsite, androidStoreUrl, iosStoreUrl };
  const signatureOptions = visibleWatermark
    ? { brand: watermarkText || brand, channelName, channelUrl, slogan, theme, includeLink: includeLinkInSticker }
    : null;

  const mime = detectMime(buffer);
  const isGif = mime === 'image/gif';
  const isAnimWebp = mime === 'image/webp' && isAnimatedWebp(buffer);
  const videoReal = mime === 'video/mp4' || mime === 'video/webm' || mime === 'video/avi';
  const isVid = isVideo || videoReal;

  if (preAnimated && mime === 'image/webp' && !signatureOptions) {
    try {
      const meta = await require('sharp')(buffer, { animated: isAnimWebp }).metadata();
      if (meta.width === 512 && meta.height === 512) {
        return finalizeSticker(buffer, pack, author, idPack, urlPack, exifOptions, metadataEnabled);
      }
    } catch {}
  }

  /* ── GIF / WebP animado → 512×512 fill ── */
  if (isGif || isAnimWebp) {
    try {
      const webpAnim = await gifToWebpSquare(buffer, 'fill', signatureOptions);
      if (webpAnim && webpAnim.length > 200) return finalizeSticker(webpAnim, pack, author, idPack, urlPack, exifOptions, metadataEnabled);
    } catch (e) {
      console.warn('[stickerMaker] animated fill:', String(e.message || e).slice(0, 100));
    }
  }

  /* ── Vídeo real → 512×512 fill (adaptativo p/ vídeos longos) ── */
  if (isVid && videoReal && FFMPEG_OK) {
    try {
      const webpAnim = await encodeVideoToWebp(buffer, { maxSec, fit: 'fill', signatureOptions });
      if (webpAnim && webpAnim.length > 200) return finalizeSticker(webpAnim, pack, author, idPack, urlPack, exifOptions, metadataEnabled);
    } catch (e) {
      console.warn('[stickerMaker] video fill:', String(e.message || e).slice(0, 100));
    }
  }

  /* ── Imagem estática → 512×512 fill ── */
  try {
    const webp = await imageToWebpSquare(buffer, 'fill', signatureOptions);
    if (webp && webp.length > 200) return finalizeSticker(webp, pack, author, idPack, urlPack, exifOptions, metadataEnabled);
  } catch (e) {
    console.warn('[stickerMaker] image fill:', String(e.message || e).slice(0, 100));
  }

  const { Sticker, StickerTypes } = waSticker();
  const raw = await new Sticker(buffer, packStickerOpts(metadataEnabled ? pack : '', metadataEnabled ? author : '', metadataEnabled ? idPack : '', StickerTypes.FULL, 95)).toBuffer();
  return finalizeSticker(raw, pack, author, idPack, urlPack, exifOptions, metadataEnabled);
}

async function createCover(buffer, rawOpts = {}) {
  let opts = rawOpts;
  try { opts = await require('./stickerWm').apply(rawOpts); } catch {}
  const { isVideo, packName = '', authorName = '', brand = 'Dark Net Ao', channelName = '', slogan = '', watermarkText = '', visibleWatermark = false, metadataEnabled = true, packId = null, packUrl = '', channelUrl = '', publisherWebsite = '', androidStoreUrl = '', iosStoreUrl = '', theme = 'darktoxic', includeLinkInSticker = false } = opts;
  const pack = packName || channelName || brand || 'Dark Net Ao';
  const author = brand || authorName || 'Dark Net Ao';
  const idPack = packId || makePackId((channelUrl || packUrl || brand) + '|' + pack);
  const urlPack = packUrl || channelUrl || '';
  const exifOptions = { channelUrl, publisherWebsite, androidStoreUrl, iosStoreUrl };
  const signatureOptions = visibleWatermark ? { brand: watermarkText || brand, channelName, channelUrl, slogan, theme, includeLink: includeLinkInSticker } : null;

  const mime   = detectMime(buffer);
  const isGif  = mime === 'image/gif';
  // v7.77: webp animado (sticker.ly) ia ao ramo ESTÁTICO e saía foto.
  const isAnimWebp = mime === 'image/webp' && isAnimatedWebp(buffer);
  const isVid  = isVideo || mime === 'video/mp4' || mime === 'video/webm' || mime === 'video/avi';
  // v7.50: isVideo MENTIROSO (imagem com isVideo:true) entrava no pipeline de
  // vídeo e rebentava NATIVO (free(): invalid size) — mata o processo todo sem
  // catch possível (!brat2). Só vídeo REAL vai ao ffmpeg.
  const videoReal = mime === 'video/mp4' || mime === 'video/webm' || mime === 'video/avi';
  // v7.50: webp já animado — só injeta meta (re-encodar achataria a animação).
  if (opts.preAnimated) {
    if (!signatureOptions) return finalizeSticker(buffer, pack, author, idPack, urlPack, exifOptions, metadataEnabled);
    const signed = await gifToWebpSquare(buffer, 'cover', signatureOptions);
    return finalizeSticker(signed, pack, author, idPack, urlPack, exifOptions, metadataEnabled);
  }

  /* ── GIF / WebP animado (sharp animated — sem ffmpeg, sem artefactos) ── */
  if (isGif || isAnimWebp) {
    try {
      const webpAnim = await gifToWebpSquare(buffer, 'cover', signatureOptions);
      const out = await finalizeSticker(webpAnim, pack, author, idPack, urlPack, exifOptions, metadataEnabled);
      if (out && out.length > 200) return out;
    } catch (e) {
      // sharp falhou com este GIF → fallback
    }

    // Fallback: wa-sticker-formatter CROPPED (cover, não contain)
    try {
      const { Sticker, StickerTypes } = waSticker();
      const raw = await new Sticker(buffer, packStickerOpts(metadataEnabled ? pack : '', metadataEnabled ? author : '', metadataEnabled ? idPack : '', StickerTypes.CROPPED, 90)).toBuffer(); // v13.21: quality 85→90 // v13.21: quality 80→85
      return finalizeSticker(raw, pack, author, idPack, urlPack, exifOptions, metadataEnabled);
    } catch (e2) {
      throw new Error('Sticker GIF falhou: ' + e2.message);
    }
  }

  /* ── Vídeo MP4/WebM (precisa de ffmpeg para converter) ── */
  if (isVid && videoReal) {
    if (FFMPEG_OK) {
      try {
        const webpAnim = await encodeVideoToWebp(buffer, { maxSec: opts.maxSec, fit: 'cover', signatureOptions });
        const out = await finalizeSticker(webpAnim, pack, author, idPack, urlPack, exifOptions, metadataEnabled);
        if (out && out.length > 200) return out;
      } catch (e) {
        // ffmpeg falhou → fallback
      }
    }

    // Fallback: wa-sticker-formatter CROPPED
    // (o wa-sticker-formatter usa ffmpeg internamente para converter MP4→GIF→WebP)
    try {
      const { Sticker, StickerTypes } = waSticker();
      const raw = await new Sticker(buffer, packStickerOpts(metadataEnabled ? pack : '', metadataEnabled ? author : '', metadataEnabled ? idPack : '', StickerTypes.CROPPED, 90)).toBuffer(); // v13.21: quality 85→90 // v13.21: quality 80→85
      return finalizeSticker(raw, pack, author, idPack, urlPack, exifOptions, metadataEnabled);
    } catch (e2) {
      throw new Error('Sticker vídeo falhou: ' + e2.message);
    }
  }

  /* ── Imagem estática (JPEG, PNG, WebP) ── */
  try {
    const webp = await imageToWebpSquare(buffer, 'cover', signatureOptions);
    const out  = await finalizeSticker(webp, pack, author, idPack, urlPack, exifOptions, metadataEnabled);
    if (out && out.length > 200) return out;
    throw new Error('output vazio');
  } catch (e) {
    // Fallback CROPPED para imagens também
    try {
      const { Sticker, StickerTypes } = waSticker();
      const raw = await new Sticker(buffer, packStickerOpts(metadataEnabled ? pack : '', metadataEnabled ? author : '', metadataEnabled ? idPack : '', StickerTypes.CROPPED, 90)).toBuffer(); // v13.21: quality 85→90
      return finalizeSticker(raw, pack, author, idPack, urlPack, exifOptions, metadataEnabled);
    } catch (e2) {
      throw new Error('Sticker imagem falhou: ' + e2.message);
    }
  }
}


/* ─── SFull: mantém a imagem/vídeo inteiro no sticker (contain + fundo transparente) ─── */
async function imageToWebpFull(buffer, signatureOptions = null) {
  return imageToWebpSquare(buffer, 'contain', signatureOptions);
}

async function videoToWebpFull(inputBuf, maxSec = Number(process.env.STICKER_VIDEO_MAX_SEC || 30), signatureOptions = null) {
  return encodeVideoToWebp(inputBuf, { maxSec, fit: 'contain', signatureOptions });
}

async function createFull(buffer, rawOpts = {}) {
  let opts = rawOpts;
  try { opts = await require('./stickerWm').apply(rawOpts); } catch {}
  const {
    packName = '', authorName = '', brand = 'Dark Net Ao', channelName = '', slogan = '',
    watermarkText = '', visibleWatermark = false, metadataEnabled = true, packId, packUrl = '', channelUrl = '',
    publisherWebsite = '', androidStoreUrl = '', iosStoreUrl = '', theme = 'darktoxic',
    includeLinkInSticker = false, preAnimated = false,
  } = opts;
  const pack = packName || channelName || brand || 'Dark Net Ao';
  // A autoria da marca é estável; não revela o remetente nem o nome do grupo.
  const author = brand || authorName || 'Dark Net Ao';
  const urlPack = packUrl || channelUrl || '';
  const idPack = packId || makePackId(`${channelUrl || urlPack || brand}|${pack}`);
  const exifOptions = { channelUrl, publisherWebsite, androidStoreUrl, iosStoreUrl };
  const signatureOptions = visibleWatermark
    ? { brand: watermarkText || brand, channelName, channelUrl, slogan, theme, includeLink: includeLinkInSticker }
    : null;
  const mime = detectMime(buffer);
  const isGif = mime === 'image/gif';
  const isAnimWebp = mime === 'image/webp' && isAnimatedWebp(buffer);
  const videoReal = mime === 'video/mp4' || mime === 'video/webm' || mime === 'video/avi';
  const isVid = videoReal;

  // Brat2 e outros já entregam WebP animado 512×512: só reescreve o EXIF
  // para não perder qualidade/duração. Imagens fora da medida passam ao fit.
  if (preAnimated && mime === 'image/webp' && !signatureOptions) {
    try {
      const meta = await require('sharp')(buffer, { animated: isAnimWebp }).metadata();
      if (meta.width === 512 && meta.height === 512) {
        return finalizeSticker(buffer, pack, author, idPack, urlPack, exifOptions, metadataEnabled);
      }
    } catch {}
  }

  // GIF/WebP animado: reamostrar todos os frames, sem cortar a arte.
  if (isGif || isAnimWebp) {
    try {
      const webp = await gifToWebpSquare(buffer, 'contain', signatureOptions);
      if (webp && webp.length > 200) return finalizeSticker(webp, pack, author, idPack, urlPack, exifOptions, metadataEnabled);
    } catch (e) {
      console.warn('[stickerMaker] animated contain:', String(e.message || e).slice(0, 100));
    }
  }

  // Vídeo real: scale-to-fit + padding transparente (sem crop e sem áudio).
  if (isVid && FFMPEG_OK) {
    try {
      const webp = await videoToWebpFull(buffer, opts.maxSec, signatureOptions);
      if (webp && webp.length > 200) return finalizeSticker(webp, pack, author, idPack, urlPack, exifOptions, metadataEnabled);
    } catch (e) {
      console.warn('[stickerMaker] video contain:', String(e.message || e).slice(0, 100));
    }
  }

  // Imagem estática (ou fallback full para um vídeo não convertido).
  try {
    const webp = await imageToWebpFull(buffer, signatureOptions);
    if (webp && webp.length > 200) return finalizeSticker(webp, pack, author, idPack, urlPack, exifOptions, metadataEnabled);
  } catch (e) {
    console.warn('[stickerMaker] image contain:', String(e.message || e).slice(0, 100));
  }

  // Fallback FULL: nunca volta para CROPPED. Mantém a imagem completa.
  const { Sticker, StickerTypes } = waSticker();
  const raw = await new Sticker(buffer, packStickerOpts(metadataEnabled ? pack : '', metadataEnabled ? author : '', metadataEnabled ? idPack : '', StickerTypes.FULL, 95)).toBuffer(); // v13.21: quality 90→95
  return finalizeSticker(raw, pack, author, idPack, urlPack, exifOptions, metadataEnabled);
}

/** Regrava pack/author/id no WebP já pronto (ex: pack + definestickwm). */
async function stampPack(stickers, { pack, author = 'Dark Net Ao', packId, packUrl = '', channelUrl = '', publisherWebsite = '', androidStoreUrl = '', iosStoreUrl = '', sourcePackId = '', sourcePlatform = '', metadataEnabled = true } = {}) {
  const validStickers = (stickers || []).filter(buf => buf && buf.length);
  if (!metadataEnabled) return validStickers;
  const extra = { channelUrl, publisherWebsite, androidStoreUrl, iosStoreUrl, sourcePackId, sourcePlatform };
  const out = [];
  for (const buf of stickers || []) {
    if (!buf || !buf.length) continue;
    try {
      const next = await injectMeta(buf, pack, author, packId, packUrl || channelUrl, extra);
      out.push(next && next.length > 50 ? next : buf);
    } catch {
      out.push(buf);
    }
  }
  return out;
}

module.exports = {
  create,
  createFull,
  createFill,
  createCover,
  normalizeFit,
  buildFfmpegScaleFilter,
  encodeVideoToWebp,
  gifToWebpSquare,
  imageToWebpSquare,
  videoToWebpSquare,
  videoToWebpFull,
  videoToWebpFill,
  detectMime,
  isAnimatedWebp, // v7.77
  FFMPEG_OK,
  makePackId,
  withBotDetails,
  injectMeta,
  renameMeta,
  stampPack,
  packStickerOpts,
  buildStickerExifJson,
  writeStickerExif,
  watermarkSvg,
  // v13.22: Novas funções para perfil personalizado
  applyFont,
  UNICODE_FONTS,
  getStickerMetadata
};

