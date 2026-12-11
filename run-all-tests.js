#!/usr/bin/env node
/**
 * Executor de TODOS os testes do projecto.
 * Uso: node run-all-tests.js [--batch 6] [--timeout 45] [--only scripts/test-x.js]
 * Escreve resultados em test-results.json e imprime resumo.
 */
'use strict';
const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
function opt(name, def) {
  const i = args.indexOf('--' + name);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
}
const BATCH = parseInt(opt('batch', '6'), 10);
const TIMEOUT = parseInt(opt('timeout', '45'), 10) * 1000;
const ONLY = opt('only', '');

// lista de testes
let files = [];
const dir1 = path.join(__dirname, 'scripts');
for (const f of fs.readdirSync(dir1)) {
  if (f.startsWith('test-') && f.endsWith('.js')) files.push(path.join('scripts', f));
}
for (const f of fs.readdirSync(__dirname)) {
  if (f.startsWith('test-') && f.endsWith('.js')) files.push(f);
}
files = [...new Set(files)].sort();
if (ONLY) files = files.filter(f => f.includes(ONLY));

const results = [];

function runOne(file) {
  return new Promise((resolve) => {
    const started = Date.now();
    execFile(process.execPath, [file], {
      cwd: __dirname,
      timeout: TIMEOUT,
      killSignal: 'SIGKILL',
      maxBuffer: 4 * 1024 * 1024,
      env: { ...process.env, NODE_ENV: 'test' },
    }, (err, stdout, stderr) => {
      const dur = ((Date.now() - started) / 1000).toFixed(1);
      const out = (stdout || '') + '\n' + (stderr || '');
      let status;
      if (err && err.killed) status = 'timeout';
      else if (err) status = 'fail';
      else status = 'pass';
      // heurísticas: muitos testes imprimem "FALHOU" mas saem 0? confiar no exit code.
      // mas apanhar "ERRO FATAL" mesmo com exit 0
      if (status === 'pass' && /ERRO FATAL|UnhandledPromiseRejection/.test(out)) status = 'fail';
      results.push({ file, status, dur, tail: out.split('\n').filter(Boolean).slice(-6).join(' | ').slice(0, 500) });
      const icon = status === 'pass' ? '✅' : status === 'timeout' ? '⏱️' : '❌';
      console.log(`${icon} ${file} (${dur}s)`);
      resolve();
    });
  });
}

(async () => {
  console.log(`▶ ${files.length} testes | lote=${BATCH} | timeout=${TIMEOUT / 1000}s\n`);
  let i = 0;
  async function worker() {
    while (i < files.length) {
      const f = files[i++];
      await runOne(f);
    }
  }
  await Promise.all(Array.from({ length: BATCH }, worker));

  const pass = results.filter(r => r.status === 'pass');
  const fail = results.filter(r => r.status === 'fail');
  const timeout = results.filter(r => r.status === 'timeout');
  fs.writeFileSync(path.join(__dirname, 'test-results.json'), JSON.stringify(results, null, 2));

  console.log(`\n══════ RESUMO ══════`);
  console.log(`✅ pass: ${pass.length}  ❌ fail: ${fail.length}  ⏱️ timeout: ${timeout.length}  total: ${results.length}`);
  if (fail.length) {
    console.log(`\n── FALHAS ──`);
    for (const r of fail) console.log(`❌ ${r.file} (${r.dur}s): ${r.tail.slice(0, 300)}`);
  }
  if (timeout.length) {
    console.log(`\n── TIMEOUTS ──`);
    for (const r of timeout) console.log(`⏱️ ${r.file} (${r.dur}s)`);
  }
})();
