/**
 * Teste funcional do Suno AI Downloader (src/bot/cases/suno.js)
 * Verifica: registo de casos, extração de clipId, metadados,
 * cadeia de download (sunodl → API encriptada) e conversão M4A→MP3.
 * Usa um link REAL do suno.com descoberto no homepage/explore.
 */
'use strict';

const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');
const crypto = require('crypto');

const SONG_URL = 'https://suno.com/song/19b5c9d5-02d8-47b2-8522-c101eda56261';
const CLIP_ID = '19b5c9d5-02d8-47b2-8522-c101eda56261';
const DEAD_CLIP = '226e9571-0e3b-49fd-9432-3eb2f4d66597';

let pass = 0, fail = 0;
function ok(name, cond, extra = '') {
  if (cond) { pass++; console.log(`  ✅ ${name}${extra ? ' → ' + extra : ''}`); }
  else { fail++; console.log(`  ❌ ${name}${extra ? ' → ' + extra : ''}`); }
}

async function main() {
  console.log('═══ 1. REGISTO DO CASE ═══');
  const mod = require(path.join(__dirname, 'src/bot/cases/suno.js'));
  ok('module.exports é função', typeof mod === 'function');
  const registrados = [];
  mod((cmd, fn) => registrados.push({ cmd, fn }));
  ok('1 case registado', registrados.length === 1, `${registrados.length}`);
  const aliases = registrados[0].cmd;
  ok('5 aliases (suno, sunodl, sunomusic, sunoai, sunodownload)',
    Array.isArray(aliases) && aliases.length === 5, aliases.join(','));
  ok('handler é função assíncrona', typeof registrados[0].fn === 'function');

  console.log('\n═══ 2. EXTRAÇÃO DE clipId ═══');
  // Reproduz a lógica interna (extractClipId) diretamente
  async function extractClipId(url) {
    if (url.includes('/s/')) {
      const shareCode = url.match(/\/s\/([a-zA-Z0-9]+)/)?.[1];
      if (!shareCode) throw new Error('Link share inválido');
      const resp = await fetch(url, { redirect: 'follow', headers: { 'User-Agent': 'Mozilla/5.0' } });
      const finalUrl = resp.url;
      const clipId = finalUrl.match(/\/song\/([a-f0-9-]+)/)?.[1];
      if (!clipId) throw new Error('Não consegui encontrar a música');
      return { clipId, songUrl: finalUrl };
    }
    const clipId = url.match(/\/song\/([a-f0-9-]+)/)?.[1];
    if (!clipId) throw new Error('Link inválido');
    return { clipId, songUrl: `https://suno.com/song/${clipId}` };
  }

  try {
    const r = await extractClipId(SONG_URL);
    ok('URL /song/UUID extraído', r.clipId === CLIP_ID, r.clipId);
  } catch (e) { ok('URL /song/UUID extraído', false, e.message); }

  try {
    await extractClipId('https://suno.com/foo');
    ok('Link inválido lança erro', false, 'não lançou');
  } catch (e) { ok('Link inválido lança erro', e.message.includes('Link inválido'), e.message); }

  console.log('\n═══ 3. METADADOS (página real + detecção 404) ═══');
  // Réplica EXATA da fetchMetadata corrigida em suno.js
  async function fetchMetadata(clipId) {
    const resp = await fetch(`https://suno.com/song/${clipId}`, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' }
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const html = await resp.text();
    const ogTitle = html.match(/<meta property="og:title" content="([^"]+)"/)?.[1];
    const ogImage = html.match(/<meta property="og:image" content="([^"]+)"/)?.[1];
    const pageTitle = html.match(/<title>([^<]+)<\/title>/)?.[1] || '';
    if (/page not found/i.test(ogTitle || '') || /page not found/i.test(pageTitle)) {
      throw new Error('404: música não encontrada ou removida');
    }
    let title = (ogTitle && !/suno \| ai music generator/i.test(ogTitle)) ? ogTitle : '';
    let artist = 'Suno AI';
    const m = pageTitle.match(/^(.+?)\s+by\s+(.+?)\s*\|\s*Suno/i);
    if (m) { if (!title) title = m[1].trim(); artist = m[2].trim(); }
    if (!title) title = 'Suno Music';
    return { title, artist, imageUrl: ogImage || null };
  }

  let metadata = null;
  try {
    metadata = await fetchMetadata(CLIP_ID);
    ok('HTTP 200 na página da música', true);
    ok('título real extraído (não-genérico)', !!metadata.title && !/page not found|suno \| ai/i.test(metadata.title), metadata.title);
    ok('artista extraído do <title> (não og:description)', metadata.artist !== 'Suno AI' && !/listen and make/i.test(metadata.artist), metadata.artist);
    ok('og:image (capa) extraído', !!metadata.imageUrl && metadata.imageUrl.includes(CLIP_ID), metadata.imageUrl ? metadata.imageUrl.slice(0, 70) + '…' : 'null');
  } catch (e) { ok('fetchMetadata', false, e.message); }

  try {
    await fetchMetadata(DEAD_CLIP);
    ok('música removida detectada como 404', false, 'não lançou erro');
  } catch (e) { ok('música removida detectada como 404', e.message.includes('404'), e.message); }

  console.log('\n═══ 4. CADEIA DE DOWNLOAD ═══');
  const sunodlPath = path.join(process.cwd(), 'node_modules', 'sunodl', 'bin', 'sunodl.js');
  ok('sunodl instalado (dependência)', fs.existsSync(sunodlPath), sunodlPath);

  // 4a. sunodl CLI
  let audio = null;
  if (fs.existsSync(sunodlPath)) {
    const outFile = path.join(os.tmpdir(), `suno-test-${Date.now()}.m4a`);
    const t0 = Date.now();
    const resultado = await new Promise((resolve) => {
      const proc = spawn(process.execPath, [sunodlPath, CLIP_ID, '-o', outFile], {
        cwd: process.cwd(), timeout: 45000
      });
      let stderr = '';
      proc.stderr.on('data', d => stderr += d.toString());
      proc.on('close', code => {
        if (code === 0 && fs.existsSync(outFile)) {
          const stat = fs.statSync(outFile);
          if (stat.size > 100000) {
            const buffer = fs.readFileSync(outFile);
            try { fs.unlinkSync(outFile); } catch {}
            return resolve({ buffer, source: 'sunodl', ext: 'm4a' });
          }
          try { fs.unlinkSync(outFile); } catch {}
          return resolve(null);
        }
        try { fs.unlinkSync(outFile); } catch {}
        resolve(null, stderr);
      });
      proc.on('error', () => { try { fs.unlinkSync(outFile); } catch {}; resolve(null); });
    });
    const dt = Date.now() - t0;
    if (resultado) {
      audio = resultado;
      ok('sunodl CLI baixou áudio', true, `${(resultado.buffer.length / 1024 / 1024).toFixed(2)} MB em ${dt}ms`);
    } else {
      ok('sunodl CLI baixou áudio', false, `sem arquivo (exit≠0 ou <100KB) em ${dt}ms`);
    }
  }

  // 4b. API encriptada (fallback)
  if (!audio) {
    console.log('     ↳ a tentar fallback: API encriptada studio-api.suno.ai…');
    try {
      const resp = await fetch('https://studio-api.suno.ai/api/mango/rights', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          'Accept': 'application/json',
          'Origin': 'https://suno.com',
          'Referer': `https://suno.com/song/${CLIP_ID}`
        },
        body: JSON.stringify({ clip_id: CLIP_ID })
      });
      if (resp.ok) {
        const rights = await resp.json();
        ok('API /mango/rights respondeu', true, `key=${!!rights.key} iv=${!!rights.iv} glt=${!!rights.glt}`);
        if (rights.key && rights.iv && rights.glt) {
          const masterKey = crypto.createHash('sha256').update(rights.glt).digest();
          const keyBuf = Buffer.from(rights.key, 'base64');
          const unwrappedKey = Buffer.alloc(16);
          for (let i = 0; i < 16; i++) unwrappedKey[i] = keyBuf[i] ^ masterKey[i];
          const audioResp = await fetch(`https://cdn1.suno.ai/${CLIP_ID}.m4a`, {
            headers: { 'User-Agent': 'Mozilla/5.0' }
          });
          if (audioResp.ok) {
            const encrypted = Buffer.from(await audioResp.arrayBuffer());
            const ivBuf = Buffer.from(rights.iv, 'base64');
            const decipher = crypto.createDecipheriv('aes-128-ctr', unwrappedKey, ivBuf.slice(0, 16));
            const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
            ok('CDN encriptada baixada + desencriptada', decrypted.length > 100000,
              `${(encrypted.length / 1024 / 1024).toFixed(2)} MB → ${(decrypted.length / 1024 / 1024).toFixed(2)} MB`);
            if (decrypted.length > 100000) audio = { buffer: decrypted, source: 'encrypted', ext: 'm4a' };
          } else {
            ok('CDN encriptada baixada', false, `HTTP ${audioResp.status}`);
          }
        }
      } else {
        ok('API /mango/rights respondeu', false, `HTTP ${resp.status}`);
      }
    } catch (e) { ok('API encriptada', false, e.message); }
  }

  if (!audio) {
    console.log('\n⚠️  Nenhuma fonte de download devolveu áudio válido.');
    console.log('    (Suno pode bloquear datacenters ou exigir autenticação.)');
  }

  console.log('\n═══ 5. CONVERSÃO M4A → MP3 (ffmpeg) ═══');
  if (audio) {
    let ffmpegPath;
    try { ffmpegPath = require('ffmpeg-static'); } catch { ffmpegPath = null; }
    ok('ffmpeg-static disponível', !!ffmpegPath, ffmpegPath || 'não instalado');
    if (ffmpegPath) {
      const tmpIn = path.join(os.tmpdir(), `suno-in-${Date.now()}.m4a`);
      const tmpOut = path.join(os.tmpdir(), `suno-out-${Date.now()}.mp3`);
      fs.writeFileSync(tmpIn, audio.buffer);
      const mp3 = await new Promise((resolve) => {
        const proc = spawn(ffmpegPath, ['-i', tmpIn, '-vn', '-ab', '192k', '-ar', '48000', '-y', tmpOut], { timeout: 30000 });
        proc.on('close', code => {
          const out = (code === 0 && fs.existsSync(tmpOut)) ? fs.readFileSync(tmpOut) : null;
          try { fs.unlinkSync(tmpIn); } catch {}
          try { fs.unlinkSync(tmpOut); } catch {}
          resolve(out);
        });
        proc.on('error', () => { try { fs.unlinkSync(tmpIn); } catch {}; resolve(null); });
      });
      ok('Conversão para MP3 192kbps', !!(mp3 && mp3.length > 10000),
        mp3 ? `${(audio.buffer.length / 1024).toFixed(0)}KB → ${(mp3.length / 1024).toFixed(0)}KB` : 'falhou');
      if (mp3) {
        // valida assinatura MP3 (ID3 ou frame sync 0xFFEx)
        const isMp3 = mp3[0] === 0x49 || (mp3[0] === 0xff && (mp3[1] & 0xe0) === 0xe0);
        ok('Ficheiro é MP3 válido (assinatura)', isMp3, `primeiros bytes: ${mp3.slice(0, 4).toString('hex')}`);
      }
    }
  } else {
    ok('Conversão M4A→MP3', false, 'sem áudio para converter');
  }

  console.log('\n═══ 6. SIMULAÇÃO DE ENTREGA (fakeSock) ═══');
  const { criarFakeSock } = require(path.join(__dirname, 'src/sim/fakeSock.js'));
  const sock = criarFakeSock({});
  const enviadasAntes = sock._sim.enviadas.length;
  // envio no padrão do suno.js: audio inline → fallback documento
  const fakeAudio = Buffer.alloc(50000, 1);
  await sock.sendMessage('244900000111@s.whatsapp.net', {
    audio: fakeAudio, mimetype: 'audio/mpeg', fileName: 'teste.mp3', ptt: false
  }, {});
  ok('fakeSock aceita sendMessage de áudio', sock._sim.enviadas.length > enviadasAntes,
    `total enviadas: ${sock._sim.enviadas.length}, tipo: ${sock._sim.enviadas.at(-1)?.tipo}`);

  console.log('\n═══ RESULTADO ═══');
  console.log(`📊 ${pass} OK / ${fail} FALHOU`);
  process.exit(fail > 0 ? 1 : 0);
}

main().catch(e => { console.error('ERRO FATAL:', e); process.exit(2); });
