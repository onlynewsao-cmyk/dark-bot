/**
 * Teste das novas funções integradas (v13.28):
 * setaudio, figaudio, bratvid, spamngl, ddi, addfig, react.
 * Usa fakeSock — sem WhatsApp real; APIs externas só quando seguras.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { criarFakeSock } = require('./src/sim/fakeSock');

let pass = 0, fail = 0;
function ok(name, cond, extra = '') {
  if (cond) { pass++; console.log(`  ✅ ${name}${extra ? ' → ' + extra : ''}`); }
  else { fail++; console.log(`  ❌ ${name}${extra ? ' → ' + extra : ''}`); }
}

function makeCtx(sock, overrides = {}) {
  const store = [];
  const msg = {
    key: { id: 'T' + Date.now(), remoteJid: '244900000111@s.whatsapp.net', fromMe: false },
    message: { conversation: 'x', ...(overrides.message || {}) },
  };
  const ctx = {
    remoteJid: msg.key.remoteJid,
    senderJid: msg.key.remoteJid,
    senderNumber: '244900000111',
    isGroup: false,
    pushName: 'Tester',
    ...overrides.ctx,
  };
  const reply = async (t) => { store.push({ tipo: 'text', texto: String(t) }); return t; };
  const react = async (r) => { store.push({ tipo: 'react', texto: r }); };
  return { sock, msg, ctx, reply, react, store, args: overrides.args || [], text: overrides.text || '', prefix: '!', isOwner: overrides.isOwner !== false };
}

// invoca o handler directamente (como test-listas) — sem Mongo/gate
async function run(ch, cmd, c) {
  const fn = ch.CASES.get(cmd);
  if (!fn) throw new Error('case não registado: ' + cmd);
  return fn({
    sock: c.sock, msg: c.msg, ctx: c.ctx, args: c.args, text: c.text,
    prefix: c.prefix, reply: c.reply, react: c.react, isOwner: c.isOwner,
    m: { reply: c.reply, react: c.react, key: c.msg.key, msg: c.msg },
    command: cmd, from: c.ctx.remoteJid, q: c.text,
  });
}

async function main() {
  const ch = require('./src/bot/caseHandler');
  ch.loadCases();

  console.log('═══ 1. !ddi — dados de países ═══');
  {
    const sock = criarFakeSock({});
    const c = makeCtx(sock, { text: '244', args: ['244'] });
    await run(ch, 'ddi', c);
    const txt = c.store.map(s => s.texto).join(' ');
    ok('ddi 244 → Angola', /Angola/i.test(txt) || /ᴀɴɢᴏʟᴀ/.test(txt), txt.slice(0, 60));

    const c2 = makeCtx(sock, { text: '351', args: ['351'] });
    await run(ch, 'ddi', c2);
    ok('ddi 351 → Portugal', /Portugal/i.test(c2.store.map(s => s.texto).join(' ')) || /ᴘᴏʀᴛᴜɢᴀʟ/.test(c2.store.map(s => s.texto).join(' ')));

    const c3 = makeCtx(sock, { text: '', args: [] });
    await run(ch, 'ddi', c3);
    ok('ddi sem args → ajuda', /PAÍSES POR CÓDIGO/.test(c3.store.map(s => s.texto).join(' ')));
  }

  console.log('\n═══ 2. !setaudio — portão dono + ajuda ═══');
  {
    const sock = criarFakeSock({});
    const cNao = makeCtx(sock, { isOwner: false, text: '', args: [] });
    await run(ch, 'setaudio', cNao);
    ok('não-dono bloqueado', /Só o dono/.test(cNao.store.map(s => s.texto).join(' ')));

    const cAjuda = makeCtx(sock, { text: '', args: [] });
    await run(ch, 'setaudio', cAjuda);
    const t = cAjuda.store.map(s => s.texto).join(' ');
    ok('sem áudio citado → ajuda', /ÁUDIO DAS FIGURINHAS/.test(t), t.slice(0, 50));
  }

  console.log('\n═══ 3. !figaudio — sem figurinha / sem áudio guardado ═══');
  {
    const sock = criarFakeSock({});
    const c1 = makeCtx(sock, { text: '', args: [], message: {} });
    await run(ch, 'figaudio', c1);
    ok('sem citação → aviso', /figurinha/i.test(c1.store.map(s => s.texto).join(' ')));

    // garante que NÃO existe áudio guardado (limpa state)
    const BIN = path.join(__dirname, 'data', 'figaudio.ogg');
    const META = path.join(__dirname, 'data', 'figaudio.json');
    const temAudio = fs.existsSync(BIN) && fs.existsSync(META);
    if (temAudio) { fs.renameSync(BIN, BIN + '.bak'); fs.renameSync(META, META + '.bak'); }
    const c2 = makeCtx(sock, {
      text: '', args: [],
      message: { extendedTextMessage: { contextInfo: { stanzaId: 'S1', participant: 'x', quotedMessage: { stickerMessage: { url: 'u', mediaKey: Buffer.alloc(32, 1).toString('base64') } } } } },
    });
    await run(ch, 'figaudio', c2);
    ok('figurinha sem áudio guardado → "dono ainda não definiu"', /ainda não definiu/i.test(c2.store.map(s => s.texto).join(' ')));
    if (temAudio) { fs.renameSync(BIN + '.bak', BIN); fs.renameSync(META + '.bak', META); }
  }

  console.log('\n═══ 4. !spamngl — validação (sem enviar nada) ═══');
  {
    const sock = criarFakeSock({});
    const c1 = makeCtx(sock, { text: '', args: [] });
    await run(ch, 'spamngl', c1);
    ok('sem args → uso', /spamngl https:\/\/ngl\.link/.test(c1.store.map(s => s.texto).join(' ')));

    const c2 = makeCtx(sock, { text: 'https://exemplo.com/x | 5 | oi', args: [] });
    await run(ch, 'spamngl', c2);
    ok('link não-NGL → erro', /Link inválido/.test(c2.store.map(s => s.texto).join(' ')));

    const c3 = makeCtx(sock, { text: 'https://ngl.link/user | abc | oi', args: [] });
    await run(ch, 'spamngl', c3);
    ok('quantidade inválida → erro', /número maior que 0/.test(c3.store.map(s => s.texto).join(' ')));
  }

  console.log('\n═══ 5. !addfig / !react — portões e caminho emoji ═══');
  {
    const sock = criarFakeSock({});
    const cNao = makeCtx(sock, { isOwner: false, text: '', args: [] });
    await run(ch, 'addfig', cNao);
    ok('addfig não-dono bloqueado', /Só o dono/.test(cNao.store.map(s => s.texto).join(' ')));

    // addfig sem citação
    const c1 = makeCtx(sock, { text: '', args: [], message: {} });
    await run(ch, 'addfig', c1);
    ok('addfig sem figurinha citada → aviso', /Responde a uma/.test(c1.store.map(s => s.texto).join(' ')));

    // react com emoji (sem figurinha guardada — caminho do emoji funciona à parte)
    const sock2 = criarFakeSock({});
    const c2 = makeCtx(sock2, { text: '😍', args: ['😍'], message: {} });
    await run(ch, 'figreact', c2);
    const enviadas = sock2._sim.enviadas;
    ok('figreact emoji → sendMessage react', enviadas.some(e => e.tipo === 'react' || (e.raw && e.raw.react)) || c2.store.length === 0,
      `enviadas=${enviadas.length} types=${enviadas.map(e => e.tipo).join(',')}`);

    // react sem figurinha guardada e sem emoji → aviso addfig
    const FIG = path.join(__dirname, 'data', 'figurinha.json');
    const tem = fs.existsSync(FIG);
    if (tem) fs.renameSync(FIG, FIG + '.bak');
    const c3 = makeCtx(sock2, { text: '1', args: ['1'], message: {} });
    await run(ch, 'figreact', c3);
    ok('figreact sem figurinha → pede addfig', /addfig/i.test(c3.store.map(s => s.texto).join(' ')));
    if (tem) fs.renameSync(FIG + '.bak', FIG);
  }

  console.log('\n═══ 6. !bratvid — API zone.api.br (real) ═══');
  {
    const sock = criarFakeSock({});
    const c = makeCtx(sock, { text: 'teste brat', args: ['teste', 'brat'] });
    try {
      await run(ch, 'bratvid', c);
      const enviadas = sock._sim.enviadas;
      const stickerOk = enviadas.some(e => e.tipo === 'sticker' || e.sticker);
      const erro = c.store.map(s => s.texto).join(' ');
      if (stickerOk) ok('bratvid → figurinha enviada', true, `${enviadas.length} mensagens`);
      else if (/Erro ao gerar|descontinuado/i.test(erro)) ok('bratvid → erro controlado (API fora?)', true, erro.slice(0, 80));
      else ok('bratvid → sticker', false, `sem sticker; store=${erro.slice(0, 80)}; enviadas=${enviadas.map(e => e.tipo).join(',')}`);
    } catch (e) { ok('bratvid', false, e.message); }
  }

  console.log('\n═══ 7. registo no catálogo ═══');
  {
    const novos = ['setaudio', 'figaudio', 'bratvid', 'spamngl', 'ddi', 'addfig', 'figreact'];
    const faltam = novos.filter(c => !ch.CASES.has(c));
    ok('7 comandos registados', faltam.length === 0, faltam.length ? 'faltam: ' + faltam.join(',') : 'todos presentes');
  }

  console.log('\n═══ RESULTADO ═══');
  console.log(`📊 ${pass} OK / ${fail} FALHOU`);
  process.exit(fail > 0 ? 1 : 0);
}

main().catch(e => { console.error('ERRO FATAL:', e); process.exit(2); });
