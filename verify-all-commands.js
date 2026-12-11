#!/usr/bin/env node
/**
 * VERIFICAÇÃO UM POR UM — invoca TODOS os cases registados com mock
 * e regista: respondeu / silencioso / crash / timeout.
 * Uso: node verify-all-commands.js [--filter substr]
 */
'use strict';
process.env.NODE_ENV = 'test';
const { criarFakeSock } = require('./src/sim/fakeSock');

// Mongo: falhar rápido em vez de buffer 10s por comando
try {
  const mongoose = require('mongoose');
  mongoose.set('bufferTimeoutMS', 150);
} catch {}

const filter = (process.argv.indexOf('--filter') >= 0 ? process.argv[process.argv.indexOf('--filter') + 1] : '') || '';

function novoCtx(sock, cmd) {
  const msg = {
    key: { id: 'V' + Date.now() + Math.floor(Math.random() * 1e4), remoteJid: '244911222333@s.whatsapp.net', fromMe: false },
    message: { conversation: 'x' },
  };
  const ctx = {
    remoteJid: msg.key.remoteJid,
    senderJid: msg.key.remoteJid,
    senderNumber: '244911222333',
    isGroup: false,
    pushName: 'Verificador',
    isOwner: false,
  };
  return { msg, ctx };
}

(async () => {
  const ch = require('./src/bot/caseHandler');
  ch.loadCases();
  const nomes = [...ch.CASES.keys()].filter(n => !filter || n.includes(filter)).sort();
  console.log(`▶ a verificar ${nomes.length} comandos (isOwner=false, sem args, sem grupo)\n`);

  const resultados = [];
  let i = 0;

  async function verificar(cmd) {
    const sock = criarFakeSock({});
    const { msg, ctx } = novoCtx(sock, cmd);
    const t0 = Date.now();
    let estado = 'silencioso';
    let detalhe = '';
    try {
      const p = ch.runCase(cmd, {
        sock, msg, ctx,
        args: [], text: '', prefix: '!',
        isOwner: false, config: {},
      });
      const v = await Promise.race([
        p.then(() => 'done').catch((e) => { throw e; }),
        new Promise((res) => setTimeout(() => res('timeout'), 4000)),
      ]);
      if (v === 'timeout') { estado = 'timeout'; }
      else {
        const enviadas = sock._sim.enviadas || [];
        if (enviadas.length) {
          estado = 'respondeu';
          const t = enviadas.map(e => e.raw?.text || e.raw?.caption || e.tipo || '').join(' ').trim();
          detalhe = t.slice(0, 90);
        } else estado = 'silencioso';
      }
    } catch (e) {
      estado = 'crash';
      detalhe = String(e.message || e).slice(0, 140);
    }
    const ms = Date.now() - t0;
    resultados.push({ cmd, estado, detalhe, ms });
    const icon = estado === 'respondeu' ? '✅' : estado === 'silencioso' ? '🟡' : estado === 'timeout' ? '⏱️' : '❌';
    if (estado !== 'respondeu') console.log(`${icon} ${cmd} (${ms}ms) ${estado}${detalhe ? ' — ' + detalhe : ''}`);
    return estado;
  }

  async function worker() {
    while (i < nomes.length) {
      const cmd = nomes[i++];
      await verificar(cmd);
    }
  }
  const t0 = Date.now();
  await Promise.all(Array.from({ length: 12 }, worker));
  const dur = ((Date.now() - t0) / 1000).toFixed(1);

  const cont = { respondeu: 0, silencioso: 0, crash: 0, timeout: 0 };
  for (const r of resultados) cont[r.estado]++;
  console.log(`\n══════ RESULTADO (${dur}s) ══════`);
  console.log(`✅ respondeu: ${cont.respondeu}  🟡 silencioso: ${cont.silencioso}  ❌ crash: ${cont.crash}  ⏱️ timeout: ${cont.timeout}  total: ${resultados.length}`);
  if (cont.crash) {
    console.log('\n── CRASHES ──');
    for (const r of resultados.filter(r => r.estado === 'crash')) console.log(`❌ ${r.cmd}: ${r.detalhe}`);
  }
  if (cont.timeout) {
    console.log('\n── TIMEOUTS ──');
    for (const r of resultados.filter(r => r.estado === 'timeout')) console.log(`⏱️ ${r.cmd} (${r.ms}ms)`);
  }
  require('fs').writeFileSync('verify-results.json', JSON.stringify(resultados, null, 2));
  process.exit(cont.crash > 0 ? 1 : 0);
})().catch(e => { console.error('FATAL:', e); process.exit(2); });
