'use strict';

const fancyText = require('./fancyText');

const MARCA = `${fancyText.estilizar('DARK NET', 'pequenas')} 🕸️ ${fancyText.estilizar('DARK BOT', 'pequenas')}`;
const WIDTH = 1200;
const HEIGHT = 1200;
const MAX_COVER_BYTES = 15 * 1024 * 1024;

function textoSeguro(value, fallback = '—', limit = 180) {
  const text = String(value || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  return (text || fallback).slice(0, limit);
}

function parseDurationSeconds(value) {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 86400) {
    return Math.round(value);
  }
  const text = String(value || '').trim();
  if (!text) return null;

  if (/^PT/i.test(text)) {
    const iso = text.match(/^PT(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?$/i);
    if (!iso) return null;
    const seconds = (Number(iso[1] || 0) * 3600) + (Number(iso[2] || 0) * 60) + Number(iso[3] || 0);
    return Number.isFinite(seconds) && seconds > 0 && seconds <= 86400 ? Math.round(seconds) : null;
  }

  if (/^\d+(?:\.\d+)?$/.test(text)) return parseDurationSeconds(Number(text));
  if (/^\d{1,3}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(text)) {
    const parts = text.split(':').map(Number);
    const seconds = parts.length === 3
      ? (parts[0] * 3600) + (parts[1] * 60) + parts[2]
      : (parts[0] * 60) + parts[1];
    return seconds > 0 && seconds <= 86400 ? Math.round(seconds) : null;
  }
  return null;
}

function duracaoDoHtml(html = '') {
  const source = String(html);
  const patterns = [
    /<meta\b[^>]*(?:property|name)=["'](?:music:duration|og:audio:duration)["'][^>]*content=["']([^"']+)["'][^>]*>/ig,
    /<meta\b[^>]*content=["']([^"']+)["'][^>]*(?:property|name)=["'](?:music:duration|og:audio:duration)["'][^>]*>/ig,
    /["'](?:duration|duration_seconds)["']\s*:\s*(?:["']([^"']+)["']|(\d+(?:\.\d+)?))/ig,
  ];
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) {
      const seconds = parseDurationSeconds(match[1] || match[2]);
      if (seconds) return seconds;
    }
  }
  return null;
}

function duracaoDoFfmpeg(stderr = '') {
  const match = String(stderr).match(/Duration:\s*(\d{1,3}):(\d{2}):(\d{2}(?:\.\d+)?)/i);
  if (!match) return null;
  return parseDurationSeconds(`${match[1]}:${match[2]}:${match[3]}`);
}

function formatarDuracao(value) {
  const seconds = parseDurationSeconds(value);
  if (!seconds) return '—';
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainder = seconds % 60;
  if (hours) return `${hours} h ${minutes} min ${remainder} s`;
  if (minutes) return `${minutes} min ${remainder} s`;
  return `${remainder} s`;
}

function legenda({ title, artist, durationSeconds } = {}) {
  const nome = textoSeguro(title, 'Suno Music');
  const autor = textoSeguro(artist, 'Suno AI', 100);
  return [
    `🌑 *${MARCA}*`,
    '',
    `🎵 *${fancyText.estilizar('NOME / TITULO', 'pequenas')}:* ${nome}`,
    `⏱️ *${fancyText.estilizar('DURACAO', 'pequenas')}:* ${formatarDuracao(durationSeconds)}`,
    `🎙️ *${fancyText.estilizar('AUTOR', 'pequenas')}:* ${autor}`,
    '',
    `🎧 _${fancyText.estilizar('SUNO AI', 'pequenas')}_`,
  ].join('\n');
}

function xml(text) {
  return String(text).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
  })[char]);
}

function wrapTitle(value, maxChars = 28, maxLines = 2) {
  const words = textoSeguro(value, 'Suno Music', 120).split(' ');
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

function svgCard({ title, artist, durationSeconds } = {}) {
  const titleLines = wrapTitle(title);
  const titleSvg = titleLines.map((line, index) =>
    `<text x="76" y="${855 + (index * 72)}" fill="#ffffff" font-family="DejaVu Sans, sans-serif" font-size="58" font-weight="700">${xml(line)}</text>`
  ).join('');
  const author = xml(textoSeguro(artist, 'Suno AI', 64));
  const duration = xml(formatarDuracao(durationSeconds));
  const brand = xml(MARCA);
  const titleLabel = xml(fancyText.estilizar('NOME / TITULO', 'pequenas'));
  const authorLabel = xml(fancyText.estilizar('AUTOR', 'pequenas'));

  return Buffer.from(`<svg width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="shade" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#070711" stop-opacity="0.58"/>
        <stop offset="38%" stop-color="#070711" stop-opacity="0.04"/>
        <stop offset="68%" stop-color="#070711" stop-opacity="0.62"/>
        <stop offset="100%" stop-color="#070711" stop-opacity="0.96"/>
      </linearGradient>
      <linearGradient id="accent" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#a855f7"/>
        <stop offset="100%" stop-color="#22d3ee"/>
      </linearGradient>
    </defs>
    <rect width="${WIDTH}" height="${HEIGHT}" fill="url(#shade)"/>
    <rect x="52" y="50" width="780" height="82" rx="41" fill="#070711" fill-opacity="0.72" stroke="#c084fc" stroke-opacity="0.78" stroke-width="2"/>
    <circle cx="96" cy="91" r="9" fill="url(#accent)"/>
    <text x="122" y="102" fill="#ffffff" font-family="DejaVu Sans, sans-serif" font-size="28" font-weight="700">${brand}</text>
    <text x="76" y="775" fill="#c4b5fd" font-family="DejaVu Sans, sans-serif" font-size="25" font-weight="700" letter-spacing="3">${titleLabel}</text>
    ${titleSvg}
    <rect x="76" y="950" width="1048" height="3" rx="2" fill="url(#accent)"/>
    <text x="76" y="1015" fill="#e2e8f0" font-family="DejaVu Sans, sans-serif" font-size="30" font-weight="600">${authorLabel}: ${author}</text>
    <rect x="76" y="1050" width="330" height="74" rx="37" fill="#080913" fill-opacity="0.82" stroke="#22d3ee" stroke-opacity="0.8" stroke-width="2"/>
    <text x="112" y="1099" fill="#ffffff" font-family="DejaVu Sans, sans-serif" font-size="28" font-weight="700">⏱ ${duration}</text>
    <text x="1124" y="1100" text-anchor="end" fill="#cbd5e1" font-family="DejaVu Sans, sans-serif" font-size="24">SUNO AI</text>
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

module.exports = {
  MARCA,
  parseDurationSeconds,
  duracaoDoHtml,
  duracaoDoFfmpeg,
  formatarDuracao,
  legenda,
  criarImagem,
};
