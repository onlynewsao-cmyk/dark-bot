'use strict';

const fancyText = require('./fancyText');

const MARCA = `${fancyText.estilizar('DARK NET', 'pequenas')} 🕸️ ${fancyText.estilizar('DARK BOT', 'pequenas')}`;
const WIDTH = 1200;
const HEIGHT = 1200;
const MAX_COVER_BYTES = 10 * 1024 * 1024;

function textoSeguro(value, fallback = '—', limit = 160) {
  const text = String(value || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  return (text || fallback).slice(0, limit);
}

function xml(text) {
  return String(text).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
  })[ch]);
}

function wrapTitle(value, maxChars = 26, maxLines = 2) {
  const words = textoSeguro(value, 'Spotify Oficial', 120).split(' ');
  const lines = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (Array.from(candidate).length <= maxChars) {
      current = candidate;
    } else if (lines.length < maxLines - 1) {
      if (current) lines.push(current);
      current = Array.from(word).slice(0, maxChars).join('');
    } else {
      const room = Math.max(1, maxChars - Array.from(current).length - 1);
      current = `${current ? `${current} ` : ''}${Array.from(word).slice(0, room).join('')}…`;
      break;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, maxLines);
}

function legenda({ tipo = '', nome = '', artista = '', album = '', durationText = '', releaseDate = '', isExplicit = false, isrc = '', hasPreview = false, url = '', faixas = [] } = {}) {
  const tipoNome = ({
    track: 'Faixa',
    album: 'Álbum / EP / CD',
    playlist: 'Playlist',
    episode: 'Episódio',
    show: 'Podcast',
    artist: 'Artista',
  })[tipo] || 'Conteúdo';

  const linhas = [
    `💚 *SPOTIFY OFICIAL* · _${MARCA}_`,
    '',
    `📌 *${tipoNome}:* ${textoSeguro(nome, 'Abrir no Spotify')}`,
  ];
  if (artista) linhas.push(`🎤 *Artista(s):* ${textoSeguro(artista, '', 120)}`);
  if (album) linhas.push(`💿 *Álbum:* ${textoSeguro(album, '', 120)}`);
  if (durationText) linhas.push(`⏱️ *Duração:* ${durationText}${isExplicit ? '  ·  🔞 Explícito' : ''}`);
  else if (isExplicit) linhas.push('🔞 *Conteúdo explícito*');
  if (releaseDate) linhas.push(`📅 *Lançamento:* ${releaseDate}`);
  if (isrc) linhas.push(`🔖 *ISRC:* ${isrc}`);

  if (Array.isArray(faixas) && faixas.length) {
    linhas.push('', `🎶 *${faixas.length} faixas no catálogo Spotify:*`);
    linhas.push(...faixas.slice(0, 10).map((f, i) =>
      `${i + 1}. ${f.nome}${f.artista ? ' — ' + f.artista : ''}${f.previewUrl ? ' 🔊' : ''}`
    ));
    if (faixas.length > 10) linhas.push(`… e mais ${faixas.length - 10} faixas no Spotify.`);
  }

  linhas.push('');
  if (hasPreview) {
    linhas.push('🎧 *Prévia oficial de 30s* enviada abaixo diretamente do CDN do Spotify (`p.scdn.co`).');
    linhas.push('▶️ Faixa completa (DRM oficial) abre no player/app do Spotify.');
  } else {
    linhas.push('▶️ Reprodução oficial abre no player/app do Spotify.');
  }
  linhas.push('🔒 Sem áudio falso de YouTube ou de terceiros.');
  if (url) linhas.push('', `🔗 ${url}`);
  return linhas.join('\n');
}

function svgCard({ tipo = 'track', nome = '', artista = '', durationText = '', releaseDate = '', hasPreview = false } = {}) {
  const badge = ({
    track: 'FAIXA OFICIAL',
    album: 'ÁLBUM / EP',
    playlist: 'PLAYLIST',
    episode: 'EPISÓDIO',
    show: 'PODCAST',
    artist: 'ARTISTA',
  })[tipo] || 'SPOTIFY OFICIAL';
  const titleLines = wrapTitle(nome);
  const titleSvg = titleLines.map((line, idx) =>
    `<text x="76" y="${850 + (idx * 72)}" fill="#ffffff" font-family="DejaVu Sans, sans-serif" font-size="56" font-weight="700">${xml(line)}</text>`
  ).join('');
  const sub = xml(textoSeguro(artista, 'Spotify', 64));
  const pill = xml(durationText ? `⏱ ${durationText}` : (hasPreview ? 'PRÉVIA 30s' : 'OFICIAL'));
  const rel = xml(releaseDate || 'SPOTIFY CDN');

  return Buffer.from(`<svg width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="shade" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#040805" stop-opacity="0.56"/>
        <stop offset="40%" stop-color="#040805" stop-opacity="0.06"/>
        <stop offset="70%" stop-color="#040805" stop-opacity="0.68"/>
        <stop offset="100%" stop-color="#040805" stop-opacity="0.96"/>
      </linearGradient>
      <linearGradient id="sp" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#1DB954"/>
        <stop offset="100%" stop-color="#1ed760"/>
      </linearGradient>
    </defs>
    <rect width="${WIDTH}" height="${HEIGHT}" fill="url(#shade)"/>
    <rect x="52" y="50" width="760" height="80" rx="40" fill="#06120a" fill-opacity="0.80" stroke="#1DB954" stroke-opacity="0.85" stroke-width="2"/>
    <circle cx="96" cy="90" r="10" fill="url(#sp)"/>
    <text x="122" y="100" fill="#ffffff" font-family="DejaVu Sans, sans-serif" font-size="27" font-weight="700">${xml(MARCA)}</text>
    <text x="76" y="770" fill="#4ade80" font-family="DejaVu Sans, sans-serif" font-size="25" font-weight="700" letter-spacing="3">${xml(badge)}</text>
    ${titleSvg}
    <rect x="76" y="948" width="1048" height="4" rx="2" fill="url(#sp)"/>
    <text x="76" y="1014" fill="#e2e8f0" font-family="DejaVu Sans, sans-serif" font-size="31" font-weight="600">${sub}</text>
    <rect x="76" y="1052" width="290" height="72" rx="36" fill="#06120a" fill-opacity="0.86" stroke="#1DB954" stroke-opacity="0.85" stroke-width="2"/>
    <text x="112" y="1098" fill="#ffffff" font-family="DejaVu Sans, sans-serif" font-size="27" font-weight="700">${pill}</text>
    <text x="1124" y="1098" text-anchor="end" fill="#86efac" font-family="DejaVu Sans, sans-serif" font-size="24" font-weight="700">${rel}</text>
  </svg>`, 'utf8');
}

async function criarImagem(coverBuffer, info = {}) {
  if (!Buffer.isBuffer(coverBuffer) || coverBuffer.length < 100 || coverBuffer.length > MAX_COVER_BYTES) return null;
  try {
    const sharp = require('sharp');
    return await sharp(coverBuffer, { limitInputPixels: 25e6 })
      .rotate()
      .resize(WIDTH, HEIGHT, { fit: 'cover', position: 'attention' })
      .composite([{ input: svgCard(info), top: 0, left: 0 }])
      .jpeg({ quality: 88, mozjpeg: true })
      .toBuffer();
  } catch {
    return null;
  }
}

module.exports = { MARCA, legenda, criarImagem };
