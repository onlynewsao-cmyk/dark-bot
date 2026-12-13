// ═══════════════════════════════════════════════════════════════
// AGENDADOR DE POSTS FACEBOOK (Páginas) — tick30s, igual ao scheduler.
// A fila vive em FbPost (Mongo); os tokens das páginas em BotConfig
// (fb_pages JSON: [{id,name,token}]). Grupos: impossível via API
// desde Abril/2024 (Meta removeu publish_to_groups em todas as versões).
// ═══════════════════════════════════════════════════════════════
const FbPost = require('../database/models/FbPost');
const BotConfig = require('../database/models/BotConfig');
const pub = require('./facebookPublisher');

let interval = null;

function log(level, msg) {
  try {
    const b = require('./whatsapp').getBot?.();
    if (b && typeof b.log === 'function') { b.log(level, msg); return; }
  } catch {}
  const fn = level === 'error' ? console.error : console.log;
  fn(msg);
}

async function getPages() {
  try {
    const raw = await BotConfig.get('fb_pages', '[]');
    const arr = JSON.parse(raw || '[]');
    return Array.isArray(arr) ? arr : [];
  } catch { return []; }
}

async function sendItem(item) {
  item.attempts = (item.attempts || 0) + 1;
  try {
    const pages = await getPages();
    const p = pages.find((x) => x.id === item.pageId);
    if (!p || !p.token) throw new Error('página desconectada — ligue outra vez no dashboard');
    const opts = { pageId: item.pageId, token: p.token };
    let r;
    if (item.mediaType === 'photo' && item.mediaUrl) {
      r = await pub.publishPhoto({ caption: item.message, url: item.mediaUrl }, opts);
    } else if (item.mediaType === 'video' && item.mediaUrl) {
      r = await pub.publishVideo({ description: item.message, url: item.mediaUrl }, opts);
    } else {
      r = await pub.publishText(item.message, opts);
    }
    item.sent = true;
    item.sentAt = new Date();
    item.error = '';
    item.fbPostId = String((r && (r.post_id || r.id)) || '');
    await item.save();
    log('info', `[FB] ✅ post enviado à página "${item.pageName || item.pageId}" ${pub.resultLink(r) || ''}`);
  } catch (e) {
    item.error = String((e && e.message) || e).slice(0, 200);
    if (item.attempts >= 3) item.sent = true; // desiste após3 tentativas (fica visível como erro)
    await item.save();
    log('error', `[FB] ❌ "${item.pageName || item.pageId}" (tentativa ${item.attempts}/3): ${item.error}`);
  }
}

async function tick() {
  try {
    const now = new Date();
    const due = await FbPost.find({ sent: false, attempts: { $lt: 3 }, scheduledFor: { $lte: now } }).sort({ scheduledFor: 1 }).limit(10);
    for (const item of due) await sendItem(item);
  } catch (e) { console.error('[FB sched]', e.message); }
}

function start() {
  if (interval) return;
  interval = setInterval(tick, 30000);
  tick().catch(() => {});
  console.log('📘 Facebook scheduler iniciado');
}

module.exports = { start, getPages };
