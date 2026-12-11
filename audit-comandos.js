#!/usr/bin/env node
/**
 * Auditoria de liveness de TODOS os comandos do catálogo.
 * Um comando está VIVO se:
 *   1. tem case registado no caseHandler, OU
 *   2. é citado como string (dispatch) em src/, OU
 *   3. é método (async <nome>() ) em nativeCommands/packages, OU
 *   4. é tratado por padrão/regex em commandHandler/menuBuilder.
 * Imprime os que NÃO têm dispatch nenhum.
 */
'use strict';
const fs = require('fs');
const path = require('path');

const catalog = (() => { const m = require('./src/bot/commandCatalog'); return m.CATALOG || m; })();
const names = [...new Set(catalog.map(c => String(c.name).toLowerCase()))];
const ch = require('./src/bot/caseHandler');
ch.loadCases();
const caseNames = new Set(ch.CASES.keys());

function walk(dir, out = []) {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) walk(p, out);
    else if (f.endsWith('.js')) out.push(p);
  }
  return out;
}
const files = walk('src').filter(f => !f.includes('commandCatalog'));
const contents = files.map(f => [f, fs.readFileSync(f, 'utf8')]);

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const semDispatch = [];
const viaCase = [];
const viaString = [];
const viaMethod = [];
for (const n of names) {
  if (caseNames.has(n)) { viaCase.push(n); continue; }
  const reStr = new RegExp('["\'`]' + esc(n) + '["\'`]');
  const reMeth = new RegExp('(?:async\\s+)?' + esc(n) + '\\s*\\(');
  let where = null;
  for (const [f, txt] of contents) {
    if (reStr.test(txt)) { where = 'str:' + path.basename(f); break; }
    if (reMeth.test(txt)) { where = 'meth:' + path.basename(f); break; }
  }
  if (where) (where.startsWith('meth') ? viaMethod : viaString).push(n + '(' + where.split(':')[1] + ')');
  else semDispatch.push(n);
}

console.log('═══ AUDITORIA DE COMANDOS ═══');
console.log('catálogo:', names.length);
console.log('via caseHandler:', viaCase.length);
console.log('via string em src/:', viaString.length);
console.log('via método:', viaMethod.length);
console.log('SEM dispatch nenhum:', semDispatch.length);
if (semDispatch.length) console.log('→ ' + semDispatch.join(', '));

// casos registados que NÃO estão no catálogo (comandos extra)
const catalogSet = new Set(names);
const extras = [...caseNames].filter(c => !catalogSet.has(c));
console.log('\ncases fora do catálogo:', extras.length);
console.log(extras.join(', '));
process.exit(0);
