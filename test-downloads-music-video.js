/**
 * Teste REAL de downloads de música, vídeo e mídia do DARK BOT.
 * Exerce os motores verdadeiros: ytdl.js, downloader.js, dl/helpers.js.
 */
'use strict';

let pass = 0, fail = 0;
function ok(name, cond, extra = '') {
  if (cond) { pass++; console.log(`  ✅ ${name}${extra ? ' → ' + extra : ''}`); }
  else { fail++; console.log(`  ❌ ${name}${extra ? ' → ' + extra : ''}`); }
}

const YT_URL = 'https://youtube.com/watch?v=dQw4w9WgXcQ';
const fs = require('fs');

function sig(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 8) return '(vazio)';
  const h = buf.slice(0, 4).toString('hex');
  if (h.startsWith('494433')) return 'MP3 (ID3 ✅)';
  if (h.startsWith('fff3') || h.startsWith('fff2') || h.startsWith('fffb') || h.startsWith('fffa')) return 'MP3 frame sync ✅';
  // MP4: 4 bytes de tamanho + 'ftyp' no offset 4
  if (buf.slice(4, 8).toString() === 'ftyp') return 'MP4/M4A (ftyp ✅)';
  if (h.startsWith('1a45dfa3')) return 'WebM/MKV ✅';
  if (h.startsWith('52494646')) return 'WAV (RIFF ✅)';
  if (h.startsWith('47494638')) return 'GIF ✅';
  if (h.startsWith('89504e47')) return 'PNG ✅';
  if (h.startsWith('ffd8ffe0') || h.startsWith('ffd8ffe1')) return 'JPEG ✅';
  return h;
}

async function main() {
  const ytdl = require('./src/bot/ytdl.js');
  const dl = require('./src/bot/downloader.js');

  console.log('═══ 1. YOUTUBE ÁUDIO — ytdl.getAudio (cadeia multi-fallback) ═══');
  try {
    const t0 = Date.now();
    const r = await ytdl.getAudio(YT_URL);
    const dt = Date.now() - t0;
    ok('getAudio devolveu objeto', r && typeof r === 'object');
    ok('tem buffer', Buffer.isBuffer(r.buffer) && r.buffer.length > 50000,
      r.buffer ? `${(r.buffer.length / 1024 / 1024).toFixed(2)} MB em ${dt}ms` : 'sem buffer');
    ok('título correcto', /never gonna/i.test(r.title || ''), r.title);
    ok('mimetype áudio', /audio|mpeg|mp4|matroska/i.test(r.mimetype || ''), r.mimetype);
    ok('fonte registada', !!r.source, r.source);
    ok('assinatura de áudio válida', /MP3|M4A|WebM/.test(sig(r.buffer)), sig(r.buffer));
    if (Buffer.isBuffer(r.buffer)) fs.writeFileSync('/tmp/yt_dl_audio.bin', r.buffer);
  } catch (e) { ok('ytdl.getAudio', false, e.message); }

  console.log('\n═══ 2. YOUTUBE VÍDEO — ytdl.getVideo ═══');
  try {
    const t0 = Date.now();
    const r = await ytdl.getVideo(YT_URL, '360');
    const dt = Date.now() - t0;
    ok('getVideo devolveu objeto', r && typeof r === 'object');
    ok('tem buffer', Buffer.isBuffer(r.buffer) && r.buffer.length > 100000,
      r.buffer ? `${(r.buffer.length / 1024 / 1024).toFixed(2)} MB em ${dt}ms` : 'sem buffer');
    ok('mimetype vídeo', /video|mp4/i.test(r.mimetype || ''), r.mimetype);
    ok('assinatura MP4/WebM válida', /MP4|WebM/.test(sig(r.buffer)), sig(r.buffer));
    if (Buffer.isBuffer(r.buffer)) fs.writeFileSync('/tmp/yt_dl_video.bin', r.buffer);
  } catch (e) { ok('ytdl.getVideo', false, e.message); }

  console.log('\n═══ 3. MOTOR ALTERNATIVO — downloader.play320 / youtubeAudio ═══');
  try {
    const t0 = Date.now();
    const r = await dl.play320 ? await dl.play320(YT_URL) : await dl.youtubeAudio(YT_URL);
    const dt = Date.now() - t0;
    const buf = Buffer.isBuffer(r) ? r : r?.buffer;
    ok('downloader devolveu áudio', Buffer.isBuffer(buf) && buf.length > 50000,
      buf ? `${(buf.length / 1024 / 1024).toFixed(2)} MB em ${dt}ms · ${r?.source || 'n/d'}` : typeof r);
    if (Buffer.isBuffer(buf)) ok('assinatura válida', /MP3|M4A|WebM/.test(sig(buf)), sig(buf));
  } catch (e) { ok('downloader play320', false, e.message); }

  console.log('\n═══ 4. PESQUISA — ytdl.search / searchVideoList / downloader.youtubeSearch ═══');
  try {
    const r = await ytdl.search('rick astley never gonna give you up');
    // search() devolve objecto único (equivale a searchVideo)
    ok('ytdl.search devolve resultado', r && !!r.url && !!r.title, r?.title?.slice(0, 60));
  } catch (e) { ok('ytdl.search', false, e.message); }
  try {
    const list = await ytdl.searchVideoList('rick astley never gonna give you up');
    ok('ytdl.searchVideoList devolve lista', Array.isArray(list) && list.length > 0, `${list?.length} resultados`);
    if (list?.[0]) ok('item tem url+titulo', !!list[0].url && !!list[0].title, list[0].title?.slice(0, 50));
  } catch (e) { ok('ytdl.searchVideoList', false, e.message); }
  try {
    const r = await dl.youtubeSearch('rick astley');
    ok('downloader.youtubeSearch devolve resultado', r && !!r.url, r?.title?.slice(0, 60));
  } catch (e) { ok('downloader.youtubeSearch', false, e.message); }

  console.log('\n═══ 5. TIKTOK — downloader.tiktok ═══');
  try {
    // vídeo TikTok público conhecido (via página de teste do TikTok)
    const r = await dl.tiktok('https://www.tiktok.com/@scout2015/video/6718335390845095173');
    const buf = Buffer.isBuffer(r) ? r : r?.buffer || r?.data;
    if (Buffer.isBuffer(buf) && buf.length > 10000) {
      ok('TikTok download', true, `${(buf.length / 1024 / 1024).toFixed(2)} MB · ${sig(buf)}`);
    } else {
      ok('TikTok download (pode bloquear datacenter)', false,
        `resposta: ${typeof r} keys=${r && typeof r === 'object' ? Object.keys(r).join(',') : '-'}`.slice(0, 120));
    }
  } catch (e) { ok('TikTok download', false, e.message.slice(0, 100)); }

  console.log('\n═══ 6. SOUNDCLOUD — dl.soundcloud (caminho do bot) + helpers ═══');
  try {
    // Caminho REAL do bot: dl.soundcloud → SystemZone → fallback downloadAudioFile (yt-dlp)
    const r = await dl.soundcloud('daft punk get lucky');
    const b = Buffer.isBuffer(r) ? r : r?.buffer;
    ok('dl.soundcloud devolveu áudio', Buffer.isBuffer(b) && b.length > 30000,
      b ? `${(b.length / 1024).toFixed(0)} KB · ${sig(b)} · ${r?.quality || ''}` : typeof r);
  } catch (e) { ok('dl.soundcloud', false, e.message.slice(0, 120)); }
  try {
    const h = require('./src/bot/dl/helpers.js');
    const busca = await h.systemZoneSoundCloudSearch('daft punk get lucky');
    const item = (Array.isArray(busca) ? busca : busca?.results || [])[0];
    ok('SoundCloud pesquisa (SystemZone)', !!item,
      item ? (item.title || 'ok') : 'API fora de ar (DNS ENOTFOUND) — bot usa fallback yt-dlp');
  } catch (e) { ok('SoundCloud pesquisa (SystemZone)', false, e.message.slice(0, 100)); }

  console.log('\n═══ 7. PINTEREST — dl/helpers siputzx ═══');
  try {
    const h = require('./src/bot/dl/helpers.js');
    const busca = await h.siputzxPinterestSearch('dark aesthetic wallpaper');
    const item = (Array.isArray(busca) ? busca : busca?.result || [])[0];
    ok('Pinterest pesquisa', !!item, item ? 'resultados ok' : 'sem resultados');
    if (item?.image || item?.url || item?.media) {
      const imgUrl = item.image || item.media || item.url;
      const buf = await h.fetchMediaBuffer(imgUrl, 20000);
      ok('Pinterest imagem download', Buffer.isBuffer(buf) && buf.length > 5000,
        b0(buf));
    } else ok('Pinterest imagem download', false, 'sem url');
  } catch (e) { ok('Pinterest', false, e.message.slice(0, 100)); }

  function b0(buf) { return Buffer.isBuffer(buf) ? `${(buf.length / 1024).toFixed(0)} KB · ${sig(buf)}` : typeof buf; }

  console.log('\n═══ 8. SAÚDE DOS MOTORES ═══');
  try {
    const { spawnSync } = require('child_process');
    const ytdlp = spawnSync('yt-dlp', ['--version'], { timeout: 5000, stdio: 'pipe' });
    ok('yt-dlp instalado', ytdlp.status === 0, String(ytdlp.stdout || '').trim());
  } catch { ok('yt-dlp instalado', false); }
  try {
    const ff = require('ffmpeg-static');
    ok('ffmpeg-static', !!ff && fs.existsSync(ff));
  } catch { ok('ffmpeg-static', false); }
  try {
    const deps = require('./src/bot/ytdl.js');
    ok('ytdl exports getAudio/getVideo', typeof deps.getAudio === 'function' && typeof deps.getVideo === 'function');
  } catch (e) { ok('ytdl exports', false, e.message); }

  console.log('\n═══ RESULTADO ═══');
  console.log(`📊 ${pass} OK / ${fail} FALHOU`);
  process.exit(fail > 0 ? 1 : 0);
}

main().catch(e => { console.error('ERRO FATAL:', e); process.exit(2); });
