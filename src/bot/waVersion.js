'use strict';

const { fetchLatestWaWebVersion } = require('baileys-v6');
const { withTimeoutCleanup } = require('./waTimeout');

// WhatsApp Web rejected 2.3000.1043857760 with close 405 (client too old).
// Keep a recent fallback for temporary network failures; prefer sw.js always.
const WA_VERSION_FALLBACK = [2, 3000, 1057578925];
const WA_VERSION_REJECTED = 1043857760;
let cachedVersion = null;
let cachedAt = 0;

async function resolveWaVersion(log, fetchLive = fetchLatestWaWebVersion) {
  if (cachedVersion && Date.now() - cachedAt < 6 * 60 * 60 * 1000) return cachedVersion;
  try {
    const latest = await withTimeoutCleanup(
      fetchLive({ timeout: 8000 }), 9000, 'timeout ao consultar web.whatsapp.com/sw.js'
    );
    if (latest?.isLatest && !latest.error && Array.isArray(latest.version) && latest.version.length === 3 && latest.version[2] > WA_VERSION_REJECTED) {
      cachedVersion = latest.version;
      cachedAt = Date.now();
      if (log) log('info', `Versão WA Web actual obtida do WhatsApp: ${cachedVersion.join('.')}`);
      return cachedVersion;
    }
    const why = latest?.error?.message || 'o endpoint não confirmou uma revisão mais recente';
    if (log) log('warn', `Versão WA Web live indisponível (${String(why).slice(0, 90)}); uso fallback ${WA_VERSION_FALLBACK.join('.')}`);
  } catch (e) {
    if (log) log('warn', `Versão WA Web live falhou (${String(e?.message || e).slice(0, 90)}); uso fallback ${WA_VERSION_FALLBACK.join('.')}`);
  }
  cachedVersion = WA_VERSION_FALLBACK;
  cachedAt = Date.now();
  return cachedVersion;
}

function invalidateWaVersion() {
  cachedVersion = null;
  cachedAt = 0;
}

module.exports = { resolveWaVersion, invalidateWaVersion, WA_VERSION_FALLBACK, WA_VERSION_REJECTED };
