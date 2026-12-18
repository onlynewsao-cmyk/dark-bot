'use strict';

const assert = require('assert');
const sharp = require('sharp');
const sunoCard = require('../src/bot/sunoCard');
const sunoCase = require('../src/bot/cases/suno');

async function main() {
  assert.strictEqual(sunoCard.MARCA, 'ᴅᴀʀᴋ ɴᴇᴛ 🕸️ ᴅᴀʀᴋ ʙᴏᴛ');
  assert.strictEqual(sunoCase.normalizarUrlSuno('©Suno https://suno.com/s/shareCode123'), 'https://suno.com/s/shareCode123');
  assert.strictEqual(sunoCase.normalizarUrlSuno('!suno suno.com/song/abc123'), 'https://suno.com/song/abc123');
  assert.strictEqual(sunoCase.normalizarUrlSuno('https://evil.example/suno.com/s/abc123'), '');
  assert.strictEqual(sunoCard.parseDurationSeconds(185), 185);
  assert.strictEqual(sunoCard.parseDurationSeconds('PT3M5S'), 185);
  assert.strictEqual(sunoCard.parseDurationSeconds('03:05'), 185);
  assert.strictEqual(sunoCard.duracaoDoHtml('<meta property="music:duration" content="185">'), 185);
  assert.strictEqual(sunoCard.duracaoDoFfmpeg('Input #0, mov, from \'in.m4a\': Duration: 00:03:05.61, start: 0.000000'), 186);
  assert.strictEqual(sunoCard.formatarDuracao(186), '3 min 6 s');

  const caption = sunoCard.legenda({
    title: 'Noite de Luz',
    artist: 'Artista Teste',
    durationSeconds: 186,
  });
  assert.ok(caption.includes(sunoCard.MARCA));
  assert.ok(caption.includes('Noite de Luz'));
  assert.ok(caption.includes('3 min 6 s'));
  assert.ok(caption.includes('Artista Teste'));

  const cover = await sharp({
    create: { width: 320, height: 320, channels: 3, background: '#39205e' },
  }).png().toBuffer();
  const card = await sunoCard.criarImagem(cover, {
    title: 'Noite & Luz <ao vivo>',
    artist: 'Artista Teste',
    durationSeconds: 186,
  });
  assert.ok(Buffer.isBuffer(card) && card.length > 1000, 'card image is rendered');
  const metadata = await sharp(card).metadata();
  assert.strictEqual(metadata.format, 'jpeg');
  assert.strictEqual(metadata.width, 1200);
  assert.strictEqual(metadata.height, 1200);

  console.log('Suno card: brand, track metadata, duration parsing and cover rendering passed.');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
