'use strict';
/**
 * Suite de verificação completa dos upgrades de música do DARK BOT:
 *  1. ytdl.js — matching directo do YouTube, regex fix, Piped dinâmico anti-SSRF
 *  2. spotifyTiers.js + spotifyCard.js — Spotify oficial v2 + prévia p.scdn.co (AO VIVO!)
 *  3. musicGen.js — DarkMusic Studio (planeamento, flags, motores grátis/pagos, Gradio parser)
 *  4. Registo de comandos em cases/downloads2.js e cases/musicGen.js
 */
const assert = require('assert');
const Module = require('module');
const path = require('path');

// Mock leve apenas para pacotes npm ausentes no clone limpo (yt-search, axios, etc.)
const origReq = Module.prototype.require;
Module.prototype.require = function (id) {
  if (id === 'yt-search') return async () => ({ videos: [] });
  if (id === 'dotenv') return { config: () => ({}) };
  if (id === 'sharp') return () => { throw new Error('sharp mocked'); };
  return origReq.apply(this, arguments);
};

let passed = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  passed++;
  console.log('✔', msg);
}

(async () => {
  console.log('=== 1. YouTube Direct Matching (ytdl.js) ===');
  const ytdl = require('../src/bot/ytdl');

  // Regex antigo ([?&v=]) falhava com URLs contendo 'v' antes do ID
  ok(ytdl.extractYoutubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ') === 'dQw4w9WgXcQ', 'extractYoutubeId: watch?v=');
  ok(ytdl.extractYoutubeId('https://youtu.be/dQw4w9WgXcQ?si=abc') === 'dQw4w9WgXcQ', 'extractYoutubeId: youtu.be');
  ok(ytdl.extractYoutubeId('https://www.youtube.com/shorts/abcdefghijk') === 'abcdefghijk', 'extractYoutubeId: shorts');
  ok(ytdl.extractYoutubeId('https://example.com/video_abcdef12345') === '', 'extractYoutubeId: não captura falsos positivos com letra v');

  // Ranking evita cover/remix/slowed/karaoke/10h loop quando não pedidos
  const fakeResults = [
    { videoId: '11111111111', title: 'C4 Pedro - African Beauty (Slowed + Reverb)', author: { name: 'Random Channel' }, seconds: 260 },
    { videoId: '22222222222', title: 'C4 Pedro - African Beauty (Cover by João)', author: { name: 'João Covers' }, seconds: 210 },
    { videoId: '33333333333', title: 'C4 Pedro - African Beauty (Official Audio)', author: { name: 'C4 Pedro - Topic' }, seconds: 225 },
    { videoId: '44444444444', title: 'C4 Pedro - African Beauty Karaoke', author: { name: 'Karaoke World' }, seconds: 220 },
  ];
  const ranked = ytdl.rankVideos('C4 Pedro African Beauty', fakeResults);
  ok(ranked[0].videoId === '33333333333', 'rankVideos escolhe Official Audio / Topic em #1');
  ok(ytdl.scoreVideoMatch('C4 Pedro African Beauty remix', { title: 'C4 Pedro - African Beauty (Remix)', author: { name: 'DJ' }, seconds: 210 }) >
     ytdl.scoreVideoMatch('C4 Pedro African Beauty', { title: 'C4 Pedro - African Beauty (Remix)', author: { name: 'DJ' }, seconds: 210 }),
     'scoreVideoMatch aceita remix quando o utilizador pede remix');

  // Validação dinâmica de proxy Piped (corrige bug que rejeitava 5/6 instâncias!)
  ok(!!ytdl.pipedProxyUrl('https://proxy.piped.private.coffee/videoplayback', 'https://api.piped.private.coffee'), 'Piped aceita proxy.piped.private.coffee');
  ok(!!ytdl.pipedProxyUrl('https://pipedproxy.kavin.rocks/videoplayback', 'https://pipedapi.kavin.rocks'), 'Piped aceita pipedproxy.kavin.rocks');
  ok(!!ytdl.pipedProxyUrl('https://rr1---sn-abc.googlevideo.com/videoplayback', 'https://pipedapi.ducks.party'), 'Piped aceita googlevideo.com');
  ok(!ytdl.pipedProxyUrl('https://evil.example/videoplayback', 'https://pipedapi.kavin.rocks'), 'Piped rejeita origem arbitrária (anti-SSRF)');
  ok(!ytdl.pipedProxyUrl('http://pipedproxy.kavin.rocks/videoplayback', 'https://pipedapi.kavin.rocks'), 'Piped exige HTTPS');

  const st = ytdl.selectPipedStream({
    audioStreams: [
      { url: 'https://pipedproxy.kavin.rocks/webm', mimeType: 'audio/webm', bitrate: 160000 },
      { url: 'https://pipedproxy.kavin.rocks/m4a', mimeType: 'audio/mp4', bitrate: 128000 },
    ],
  }, true, 720, 'https://pipedapi.kavin.rocks');
  ok(st && st.mimeType === 'audio/mp4', 'selectPipedStream escolhe audio/mp4 em instância kavin.rocks');

  console.log('\n=== 2. Spotify Oficial v2 (spotifyTiers.js + spotifyCard.js + LIVE CDN) ===');
  const tiers = require('../src/bot/spotifyTiers');
  const spCard = require('../src/bot/spotifyCard');

  ok(tiers.isOfficialSpotifyUrl('https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC'), 'aceita open.spotify.com');
  ok(tiers.isOfficialSpotifyUrl('https://spotify.link/abc123'), 'aceita spotify.link');
  ok(tiers.isOfficialSpotifyUrl('https://spoti.fi/xyz'), 'aceita spoti.fi');
  ok(!tiers.isOfficialSpotifyUrl('https://notspotify.com/track/123'), 'rejeita domínio falso');
  ok(tiers.isOfficialSpotifyPreviewUrl('https://p.scdn.co/mp3-preview/40a780b231e5ed130483bec7917b6c9a4f8a4708'), 'aceita p.scdn.co/mp3-preview/');
  ok(!tiers.isOfficialSpotifyPreviewUrl('https://www.youtube.com/watch?v=abc'), 'rejeita YouTube como preview');
  ok(tiers.formatarDuracaoMs(213560) === '3:34', 'formata duração ms');
  ok(tiers.formatarDataIso('1987-11-12T00:00:00Z') === '12/11/1987', 'formata data ISO');

  // Teste AO VIVO no embed oficial do Spotify + download da prévia MP3 de 30s do CDN p.scdn.co!
  const liveMeta = await tiers.obterMetadadosSpotify(
    'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC',
    { tipo: 'track', id: '4uLU6hMCjMI75M1A2tKUQC' },
    {
      fetchHtml: async (u) => {
        const r = await fetch(u, { headers: { 'User-Agent': 'Mozilla/5.0 Chrome/131.0' }, signal: AbortSignal.timeout(12000) });
        return r.text();
      },
      skipApi: true,
    }
  );
  ok(liveMeta && liveMeta.nome === 'Never Gonna Give You Up', 'LIVE Spotify embed retorna nome real');
  ok(liveMeta.artista === 'Rick Astley', 'LIVE Spotify embed retorna artista real');
  ok(tiers.isOfficialSpotifyPreviewUrl(liveMeta.previewUrl), 'LIVE Spotify embed retorna prévia oficial p.scdn.co');
  const mp3Buf = await tiers.baixarPreviaOficialSpotify(liveMeta.previewUrl);
  ok(Buffer.isBuffer(mp3Buf) && mp3Buf.length > 50000, `LIVE download prévia p.scdn.co OK (${mp3Buf.length} bytes)`);

  const cap = spCard.legenda({ ...liveMeta, hasPreview: true, url: liveMeta.officialUrl });
  ok(cap.includes('SPOTIFY OFICIAL') && cap.includes('Rick Astley') && cap.includes('p.scdn.co'), 'spotifyCard.legenda formata metadados reais');

  // Registo dos aliases no downloads2.js
  const spCmds = {};
  require('../src/bot/cases/downloads2')((names, fn) => names.forEach(n => { spCmds[n] = fn; }));
  ok(['spotify', 'spotify1', 'sp', 'spotify2', 'spotify3', 'spotipreview'].every(c => spCmds[c]), 'todos os aliases Spotify v2 registados');

  console.log('\n=== 3. DarkMusic Studio (musicGen.js + cases/musicGen.js) ===');
  const mg = require('../src/bot/musicGen');
  const parsed = mg.parsePromptFlags('kizomba moderna em Luanda --bpm=104 --dur=90 --lang=pt --engine=fal_acestep --instrumental');
  ok(parsed.prompt === 'kizomba moderna em Luanda', 'parsePromptFlags limpa prompt');
  ok(parsed.opts.bpm === 104 && parsed.opts.durationSec === 90 && parsed.opts.lang === 'pt' && parsed.opts.engine === 'fal_acestep' && parsed.opts.instrumental === true,
     'parsePromptFlags extrai todas as flags');

  const engines = mg.listarMotores();
  ok(engines.some(e => e.tipo === 'gratis') && engines.some(e => e.tipo === 'pago'), 'listarMotores inclui grátis e pagos');
  ok(engines.some(e => e.id === 'yue2_hf') && engines.some(e => e.id === 'fal_acestep') && engines.some(e => e.id === 'lyria3') && engines.some(e => e.id === 'elevenlabs'),
     'listarMotores inclui YuE2, fal.ai ACE-Step, Lyria 3.5 e ElevenLabs');

  const extracted = mg._extractAudioUrlFromGradio(
    [{ path: '/tmp/song.wav', url: 'https://mrfakename-yue2-3b.hf.space/gradio_api/file=/tmp/song.wav' }],
    'https://mrfakename-yue2-3b.hf.space'
  );
  ok(extracted === 'https://mrfakename-yue2-3b.hf.space/gradio_api/file=/tmp/song.wav', '_extractAudioUrlFromGradio encontra URL de áudio');

  const mgCmds = {};
  require('../src/bot/cases/musicGen')((names, fn) => names.forEach(n => { mgCmds[n] = fn; }));
  ok(['criar', 'criarmusica', 'gerarmusica', 'letra', 'musicengines'].every(c => mgCmds[c]), 'todos os comandos DarkMusic Studio registados');

  console.log(`\n🎉 SUCESSO TOTAL — ${passed} verificações passaram (incl. teste AO VIVO Spotify p.scdn.co)!`);
})().catch(e => {
  console.error('❌ FALHA:', e);
  process.exit(1);
}).finally(() => {
  Module.prototype.require = origReq;
});
