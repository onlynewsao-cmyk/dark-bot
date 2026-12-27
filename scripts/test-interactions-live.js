#!/usr/bin/env node
'use strict';

/**
 * End-to-end live verification for the Interaction, Family & GIF upgrade:
 *  1. Real live GIF API fetches + FFmpeg MP4 conversion (`gifPlayback: true`, `ftyp` check)
 *  2. Circuit-breaker & disabled dead sources (0 wasted calls to Reddit/Giphy/Tenor w/o keys)
 *  3. Un-shadowing check (`casar`, `adotar`, `familia`, `expulsar` NOT in interacoes2)
 *  4. `adminExtra.js` delegation of `aceitar`/`recusar` to `packages/family.js` when pending
 *  5. Full handler suite on `interacoes2.js` with in-memory Economy + BotConfig mocks
 */

const assert = require('assert');
const Module = require('module');
const http = require('http');
const https = require('https');

// ── Minimal HTTP helper (replaces mediaHandler's baileys dependency locally) ──
function httpGet(url, opts = {}, redirects = 5) {
  return new Promise((resolve, reject) => {
    const lib = url.startsWith('https') ? https : http;
    const req = lib.get(url, { headers: opts.headers || {}, timeout: 10000 }, res => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location && redirects > 0) {
        const next = new URL(res.headers.location, url).href;
        res.resume();
        return httpGet(next, opts, redirects - 1).then(resolve, reject);
      }
      if (res.statusCode >= 400) {
        res.resume();
        return reject(new Error(`HTTP ${res.statusCode} ${url}`));
      }
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve(Buffer.concat(chunks)));
    });
    req.on('error', reject);
    req.on('timeout', () => req.destroy(new Error(`Timeout ${url}`)));
  });
}

// ── In-memory MongoDB mocks (Economy & BotConfig) ──
const ecoStore = new Map();
const botConfigStore = new Map();

function makeEcoDoc(num, name = '') {
  const doc = {
    whatsappNumber: String(num),
    name: name || `User${num}`,
    coins: 200,
    bank: 0,
    xp: 0,
    level: 1,
    aura: 20,
    reputation: 0,
    hp: 100,
    maxHp: 100,
    wins: 0,
    losses: 0,
    totalEarned: 0,
    totalSpent: 0,
    spouseNumber: '',
    marriedAt: null,
    children: [],
    parents: [],
    betrayalCount: 0,
    betrayalHistory: [],
    pets: [],
    addXp(n) { this.xp += n; if (this.xp >= this.level * 100) this.level += 1; },
    markModified() {},
    async save() { ecoStore.set(this.whatsappNumber, this); return this; },
  };
  ecoStore.set(String(num), doc);
  return doc;
}

const mockEconomy = {
  async getOrCreate(num, name = '') {
    const k = String(num);
    return ecoStore.get(k) || makeEcoDoc(k, name);
  },
  find(filter = {}) {
    const arr = [...ecoStore.values()].filter(d => {
      if (filter.reputation?.$ne === 0) return (d.reputation || 0) !== 0;
      return true;
    });
    return {
      sort(s) {
        if (s.reputation === -1) arr.sort((a, b) => (b.reputation || 0) - (a.reputation || 0));
        return this;
      },
      limit(n) { this._l = n; return this; },
      async lean() { return arr.slice(0, this._l || 10); },
    };
  },
};

const mockBotConfig = {
  async get(k, d = null) { return botConfigStore.has(k) ? botConfigStore.get(k) : d; },
  async set(k, v) { botConfigStore.set(k, v); },
};

// Track outbound URLs to confirm dead sources are NOT called
const requestedUrls = [];
const mockMediaHandler = {
  async fetchJson(url, opts) {
    requestedUrls.push(url);
    const buf = await httpGet(url, opts);
    return JSON.parse(buf.toString('utf8'));
  },
  async fetchBuffer(url, redirects = 5, opts = {}) {
    requestedUrls.push(url);
    return httpGet(url, opts, redirects);
  },
};

const mockRenderEngine = {
  async getTheme() { return { name: 'test' }; },
  renderBlock(_t, title, lines) { return `${title}\n${lines.join('\n')}`; },
};

const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === './mediaHandler' || request === '../mediaHandler') return mockMediaHandler;
  if (request === '../../database/models/Economy' || request === '../database/models/Economy' || request.endsWith('/database/models/Economy')) return mockEconomy;
  if (request === '../../database/models/BotConfig' || request === '../database/models/BotConfig' || request.endsWith('/database/models/BotConfig')) return mockBotConfig;
  if (request === '../renderEngine' || request.endsWith('/renderEngine')) return mockRenderEngine;
  if (request === 'dotenv') return { config: () => ({}) };
  if (request === 'mongoose') {
    class MockSchema {
      constructor() { this.methods = {}; this.statics = {}; }
      index() { return this; }
      pre() { return this; }
      virtual() { return { get() {} }; }
    }
    MockSchema.Types = { Mixed: Object, ObjectId: String };
    return { Schema: MockSchema, model: () => ({}), models: {}, connect: async () => {} };
  }
  if (request === 'baileys-v6') return {};
  return origLoad.apply(this, arguments);
};

// Load real modules!
const gifHelper = require('../src/bot/gifHelper');
const familyPkg = require('../src/bot/packages/family');
const registerInteracoes2 = require('../src/bot/cases/interacoes2');
const registerAdminExtra = require('../src/bot/cases/adminExtra');

let passed = 0;
let failed = 0;
function ok(label, detail = '') { passed++; console.log(`  ✅ ${label}${detail ? ' — ' + detail : ''}`); }
function bad(label, err) { failed++; console.error(`  ❌ ${label} — ${err?.message || err}`); }

// Collect registered cases
const cases = new Map();
function registerCase(names, fn) {
  for (const n of names) cases.set(n.toLowerCase(), fn);
}
registerInteracoes2(registerCase);

const adminCases = new Map();
registerAdminExtra((names, fn) => {
  for (const n of names) adminCases.set(n.toLowerCase(), fn);
});

// Capture sent messages
function makeSock() {
  const sent = [];
  return {
    sent,
    async sendMessage(jid, payload) { sent.push({ jid, payload }); return { key: { id: 'm' + sent.length } }; },
    async groupRequestParticipantsUpdate() { throw new Error('Should NOT call groupRequestParticipantsUpdate during family proposal!'); },
  };
}
function makeMsg(mentionedJid = []) {
  return {
    key: { id: 'k1', remoteJid: '123@g.us' },
    message: mentionedJid.length ? { extendedTextMessage: { contextInfo: { mentionedJid } } } : { conversation: 'hi' },
  };
}
function makeCtx(num = '244900000001', extra = {}) {
  return {
    remoteJid: '123@g.us',
    senderNumber: num,
    senderJid: `${num}@s.whatsapp.net`,
    pushName: `User${num.slice(-2)}`,
    isGroup: true,
    isAdmin: false,
    isBotAdmin: false,
    groupMeta: {
      participants: [
        { id: '244900000099@s.whatsapp.net', admin: 'superadmin' },
        { id: '244900000001@s.whatsapp.net', admin: null },
        { id: '244900000002@s.whatsapp.net', admin: null },
      ],
    },
    ...extra,
  };
}

async function main() {
  console.log('\n🧪 1. UN-SHADOWING & DELEGATION');
  for (const shadowed of ['casar', 'adotar', 'familia', 'expulsar']) {
    if (!cases.has(shadowed)) ok(`interacoes2 does NOT shadow family.${shadowed}`);
    else bad(`interacoes2 still shadows family.${shadowed}`, 'present in cases map');
  }
  // Verify no duplicate brincadeira in interacoes2
  for (const alias of ['casamento', 'adotaruser', 'deserdar', 'arvore', 'adotarpet', 'expulsarcla']) {
    if (cases.has(alias)) ok(`alias '${alias}' registered`);
    else bad(`alias '${alias}' missing`, 'not registered');
  }

  // Test family proposal + adminExtra delegation of aceitar!
  {
    const sock = makeSock();
    await familyPkg.casar({ sock, msg: makeMsg(['244900000002@s.whatsapp.net']), ctx: makeCtx('244900000001'), args: ['@244900000002'] });
    assert.strictEqual(familyPkg.hasPending('244900000002'), true, 'pending proposal should exist for target');
    ok('family.casar registers pending proposal');

    const sock2 = makeSock();
    await adminCases.get('aceitar')({ sock: sock2, msg: makeMsg([]), ctx: makeCtx('244900000002'), args: [] });
    const e1 = await mockEconomy.getOrCreate('244900000001');
    const e2 = await mockEconomy.getOrCreate('244900000002');
    assert.strictEqual(e1.spouseNumber, '244900000002', 'e1 spouse should be updated');
    assert.strictEqual(e2.spouseNumber, '244900000001', 'e2 spouse should be updated');
    ok('adminExtra.aceitar delegates to family.casar acceptance (non-admin)');

    // Reset spouses for interacoes2 tests
    e1.spouseNumber = ''; e2.spouseNumber = '';
  }

  // Test adminExtra delegation of recusar!
  {
    const sock = makeSock();
    await familyPkg.casar({ sock, msg: makeMsg(['244900000003@s.whatsapp.net']), ctx: makeCtx('244900000001'), args: ['@244900000003'] });
    assert.strictEqual(familyPkg.hasPending('244900000003'), true);
    const sock2 = makeSock();
    await adminCases.get('recusar')({ sock: sock2, msg: makeMsg([]), ctx: makeCtx('244900000003'), args: [] });
    assert.strictEqual(familyPkg.hasPending('244900000003'), false);
    ok('adminExtra.recusar delegates to family.recusar (non-admin)');
  }

  console.log('\n🧪 2. LIVE GIF FETCH + FFMPEG MP4 CONVERSION');
  const testActions = ['slap', 'kiss', 'hug', 'punch', 'dance', 'lick', 'love', 'dog', 'winner', 'study', 'affectionate', 'sleepy'];
  for (const a of testActions) {
    const t0 = Date.now();
    const buf = await gifHelper.fetchGifBuffer(a);
    const ms = Date.now() - t0;
    const isMp4 = buf && buf.length > 4000 && buf.slice(4, 8).toString('ascii') === 'ftyp';
    if (isMp4) ok(`live GIF '${a}' -> MP4`, `${(buf.length / 1024).toFixed(1)}KB in ${ms}ms`);
    else bad(`live GIF '${a}'`, buf ? `invalid mp4 (${buf.length}B)` : 'returned null');
  }

  // Confirm ZERO wasted calls to dead keyless Reddit / Giphy / Tenor
  const wasted = requestedUrls.filter(u => /reddit\.com|api\.giphy\.com|tenor\.googleapis\.com/i.test(u));
  if (wasted.length === 0) ok('0 wasted HTTP calls to dead keyless Reddit/Giphy/Tenor');
  else bad('wasted HTTP calls detected', wasted.join(', '));

  console.log('\n🧪 3. UPGRADED INTERACOES2 HANDLERS (DB + GIF + MENTIONS)');
  const runCmd = async (name, { num = '244900000001', args = [], mentioned = [] } = {}) => {
    const sock = makeSock();
    const fn = cases.get(name);
    assert(fn, `handler missing: ${name}`);
    await fn({ sock, msg: makeMsg(mentioned), ctx: makeCtx(num), args });
    return sock.sent;
  };

  // Extra physical action with damage
  {
    const tBefore = (await mockEconomy.getOrCreate('244900000002')).hp;
    const sent = await runCmd('explodir', { args: ['@244900000002'], mentioned: ['244900000002@s.whatsapp.net'] });
    const tAfter = (await mockEconomy.getOrCreate('244900000002')).hp;
    assert(tAfter < tBefore, `HP should drop (${tBefore} -> ${tAfter})`);
    assert(sent.length > 0 && sent[0].payload.gifPlayback, 'explodir should send gifPlayback');
    ok('explodir deals real HP damage + sends MP4 GIF', `HP ${tBefore}->${tAfter}`);
  }

  // Relationship lifecycle
  {
    await runCmd('namorar', { args: ['@244900000002'], mentioned: ['244900000002@s.whatsapp.net'] });
    const e1 = await mockEconomy.getOrCreate('244900000001');
    assert.strictEqual(e1.spouseNumber, '244900000002');
    const rel = await runCmd('relacionamento');
    assert(rel[0]?.payload?.gifPlayback || rel[0]?.payload?.caption?.includes('244900000002') || rel[0]?.payload?.text?.includes('244900000002'));
    await runCmd('trair', { args: ['@244900000003'], mentioned: ['244900000003@s.whatsapp.net'] });
    assert.strictEqual(e1.betrayalCount, 1);
    const hist = await runCmd('historicotraicao');
    const histText = hist[0]?.payload?.caption || hist[0]?.payload?.text || '';
    assert(histText.includes('244900000003'), `expected target in history: ${histText}`);
    await runCmd('terminar');
    assert.strictEqual(e1.spouseNumber, '');
    ok('namorar -> relacionamento -> trair -> historicotraicao -> terminar (Mongo persisted)');
  }

  // Clan lifecycle
  {
    await runCmd('criarcla', { args: ['DarkAngola'] });
    await runCmd('convidar', { args: ['@244900000002'], mentioned: ['244900000002@s.whatsapp.net'] });
    await runCmd('aceitarconvite', { num: '244900000002' });
    const claOut = await runCmd('cla');
    const claText = claOut[0]?.payload?.caption || claOut[0]?.payload?.text || '';
    assert(claText.includes('244900000002'), 'invited member must appear in clan roster');
    await runCmd('expulsarcla', { args: ['@244900000002'], mentioned: ['244900000002@s.whatsapp.net'] });
    const clans = await mockBotConfig.get('darkbot_clans_v1');
    assert.strictEqual(clans['darkangola'].members.length, 1);
    ok('criarcla -> convidar -> aceitarconvite -> cla -> expulsarcla (BotConfig persisted)');
  }

  // Pets lifecycle
  {
    await runCmd('adotarpet', { args: ['Bolinha'] });
    const e1 = await mockEconomy.getOrCreate('244900000001');
    assert.strictEqual(e1.pets.length, 1);
    assert.strictEqual(e1.pets[0].name, 'Bolinha');
    await runCmd('feed', { args: ['1'] });
    await runCmd('treinarpet', { args: ['1'] });
    await runCmd('petbattle', { args: ['1'] });
    const coinsBefore = e1.coins;
    await runCmd('petbet', { args: ['30'] });
    assert.notStrictEqual(e1.coins, coinsBefore, 'petbet must add or subtract real coins');
    await runCmd('renamepet', { args: ['1', 'Thor'] });
    assert.strictEqual(e1.pets[0].name, 'Thor');
    ok('adotarpet -> feed -> treinarpet -> petbattle -> petbet (real coins) -> renamepet', `coins ${coinsBefore}->${e1.coins}`);
  }

  // Rep + TopRep + Denunciar + Denuncias + Conquistas + Missoes + Eventos + Brincadeira + Casal
  {
    await runCmd('rep', { args: ['@244900000002'], mentioned: ['244900000002@s.whatsapp.net'] });
    assert.strictEqual((await mockEconomy.getOrCreate('244900000002')).reputation, 1);
    const top = await runCmd('toprep');
    assert((top[0]?.payload?.caption || top[0]?.payload?.text || '').includes('244900000002'));
    const den = await runCmd('denunciar', { args: ['@244900000002', 'spam'], mentioned: ['244900000002@s.whatsapp.net'] });
    assert((den[0]?.payload?.mentions || []).includes('244900000099@s.whatsapp.net'), 'denunciar must mention group admin');
    const dens = await runCmd('denuncias');
    assert((dens[0]?.payload?.text || '').includes('spam'));
    const conq1 = (await runCmd('conquistas'))[0]?.payload;
    const conq2 = (await runCmd('conquistas'))[0]?.payload;
    assert.strictEqual(conq1.caption || conq1.text, conq2.caption || conq2.text, 'conquistas must be deterministic from real DB');
    await runCmd('missoes');
    await runCmd('eventos');
    const br = await runCmd('brincadeira', { args: ['@244900000002'], mentioned: ['244900000002@s.whatsapp.net'] });
    assert((br[0]?.payload?.caption || br[0]?.payload?.text || '').includes('Desafio'), 'brincadeira must run challenge handler, NOT relacionamento!');
    const cas = await runCmd('casal', { mentioned: ['244900000002@s.whatsapp.net'] });
    assert((cas[0]?.payload?.caption || cas[0]?.payload?.text || '').includes('%'), 'casal must show compatibility bar');
    ok('rep, toprep, denunciar (admin notify), denuncias, conquistas (real DB), missoes, eventos, brincadeira, casal');
  }

  console.log(`\n📊 RESULTADO: ${passed} ✅ / ${failed} ❌`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch(e => { console.error(e); process.exit(2); });
