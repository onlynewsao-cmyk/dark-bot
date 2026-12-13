// ═══════════════════════════════════════════════════════════════
// BACKUP DIÁRIO DO MONGODB → data/backups/mongo-AAAA-MM-DD.json.gz
// O Atlas M0 não tem backups automáticos — sem isto, uma falha apagava
// users/grupos/configs para sempre. Corre1×/dia (04:00+ UTC) +3min após
// o arranque; mantém7 dias (≈5MB gz/dia; BD actual ≈22MB).
// ═══════════════════════════════════════════════════════════════
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const DIR = path.join(__dirname, '..', '..', 'data', 'backups');
const KEEP_DAYS = 7;
const MAX_DOCS_PER_COL = 50000;

function log(level, msg) {
  try {
    const b = require('./whatsapp').getBot?.();
    if (b && typeof b.log === 'function') { b.log(level, msg); return; }
  } catch {}
  const fn = level === 'error' ? console.error : console.log;
  fn(msg);
}

async function runBackup() {
  const { mongoose } = require('../database/connection');
  const db = mongoose.connection && mongoose.connection.db;
  if (!db) throw new Error('Mongo não ligado');
  fs.mkdirSync(DIR, { recursive: true });
  const cols = await db.listCollections().toArray();
  const dump = { _backup: { when: new Date().toISOString(), db: db.databaseName } };
  for (const { name } of cols) {
    try {
      dump[name] = await db.collection(name).find({}).limit(MAX_DOCS_PER_COL).toArray();
    } catch (e) {
      dump[name] = { _error: String(e.message || e).slice(0, 140) };
    }
  }
  const file = path.join(DIR, `mongo-${new Date().toISOString().slice(0, 10)}.json.gz`);
  const json = JSON.stringify(dump);
  fs.writeFileSync(file, zlib.gzipSync(json));
  // limpa backups fora da janela de retenção
  const cutoff = Date.now() - KEEP_DAYS * 86400000;
  for (const f of fs.readdirSync(DIR)) {
    const p = path.join(DIR, f);
    try { if (fs.statSync(p).mtimeMs < cutoff) fs.unlinkSync(p); } catch {}
  }
  const bytes = fs.statSync(file).size;
  return { file, bytes, cols: cols.length, raw: json.length };
}

function startScheduler() {
  let lastDay = null;
  const bootAt = Date.now();
  const tick = async () => {
    try {
      const now = new Date();
      const day = now.toISOString().slice(0, 10);
      if (lastDay === day) return;
      if (Date.now() - bootAt < 3 * 60 * 1000) return;      // deixa o bot ligar primeiro
      if (now.getUTCHours() < 4) return;                     // janela:04:00+ UTC
      lastDay = day;
      const r = await runBackup();
      log('info', `[BACKUP] ✅ ${path.basename(r.file)} — ${r.cols} coleções, ${(r.bytes / 1048576).toFixed(1)}MB gz (${(r.raw / 1048576).toFixed(1)}MB raw)`);
    } catch (e) {
      log('error', `[BACKUP] ❌ ${String(e.message || e).slice(0, 160)}`);
    }
  };
  setInterval(tick, 5 * 60 * 1000);
  tick().catch(() => {});
}

module.exports = { runBackup, startScheduler };
