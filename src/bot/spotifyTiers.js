/**
 * DARK BOT — Spotify Oficial v2 💚
 *
 * Tudo neste módulo vem EXCLUSIVAMENTE do ecossistema oficial do Spotify:
 *  - open.spotify.com/embed/... (__NEXT_DATA__: metadados + prévia oficial)
 *  - open.spotify.com/oembed (capa + título oficiais)
 *  - api.spotify.com/v1/... (opcional, se SPOTIFY_CLIENT_ID/SECRET estiverem configurados)
 *  - p.scdn.co/mp3-preview/... (prévia oficial MP3 de 30 s servida pelo CDN do Spotify)
 *
 * Nunca substitui uma faixa Spotify por YouTube, SoundCloud ou scraper de terceiros.
 * Nota: as faixas completas do Spotify são protegidas por DRM (não existe download MP3
 * oficial de música inteira em nenhuma API pública).
 */
'use strict';

const NIVEIS = {
  1: { nome: 'SPOTIFY OFICIAL 💚', bit: 'Prévia 30s (p.scdn.co)', dica: 'faixa completa no app Spotify' },
  2: { nome: 'SPOTIFY OFICIAL 💚', bit: 'Prévia 30s (p.scdn.co)', dica: 'faixa completa no app Spotify' },
  3: { nome: 'SPOTIFY OFICIAL 💚', bit: 'Prévia 30s (p.scdn.co)', dica: 'faixa completa no app Spotify' },
};

function nivelDoComando(cmd) {
  const c = String(cmd || '').toLowerCase();
  if (c === 'spotify3') return 3;
  if (c === 'spotify2') return 2;
  return 1;
}

// ── Parsing & validação estrita de domínios oficiais Spotify ──
const RE_SPOTIFY = /(?:open\.)?spotify\.com\/(?:intl-[a-z-]{2,16}\/)?(track|album|playlist|episode|show|artist)\/([A-Za-z0-9]+)/i;

function isOfficialSpotifyUrl(url) {
  try {
    const parsed = new URL(String(url || ''));
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    return host === 'spotify.com' || host === 'www.spotify.com' ||
      host === 'open.spotify.com' || host === 'spotify.link' || host === 'spoti.fi';
  } catch { return false; }
}

/** Garante que uma prévia de áudio vem REALMENTE do CDN oficial do Spotify (p.scdn.co). */
function isOfficialSpotifyPreviewUrl(url) {
  try {
    const parsed = new URL(String(url || ''));
    return parsed.protocol === 'https:' && parsed.hostname.toLowerCase() === 'p.scdn.co' &&
      /^\/mp3-preview\//i.test(parsed.pathname);
  } catch { return false; }
}

/** Garante que uma capa vem de CDN oficial do Spotify. */
function isOfficialSpotifyImageUrl(url) {
  try {
    const parsed = new URL(String(url || ''));
    if (parsed.protocol !== 'https:') return false;
    const h = parsed.hostname.toLowerCase();
    return h === 'i.scdn.co' || h.endsWith('.spotifycdn.com') || h.endsWith('.scdn.co');
  } catch { return false; }
}

function parseSpotifyLink(url) {
  if (!isOfficialSpotifyUrl(url)) return { tipo: '', id: '' };
  const m = String(url || '').match(RE_SPOTIFY);
  if (!m) return { tipo: '', id: '' };
  return { tipo: m[1].toLowerCase(), id: m[2] };
}

function canonicalSpotifyUrl(tipo, id, fallback = '') {
  return (tipo && id) ? `https://open.spotify.com/${tipo}/${id}` : String(fallback || '');
}

const TIPOS_COLECAO = new Set(['album', 'playlist']);
const TIPOS_BLOQUEIO = { episode: 'episódio', show: 'podcast', artist: 'artista' };

const DEFAULT_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
  'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8',
};

function formatarDuracaoMs(ms) {
  const sec = Math.round(Number(ms || 0) / 1000);
  if (!sec || sec <= 0) return '';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function formatarDataIso(iso = '') {
  const m = String(iso || '').match(/^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?/);
  if (!m) return '';
  if (m[2] && m[3]) return `${m[3]}/${m[2]}/${m[1]}`;
  if (m[2]) return `${m[2]}/${m[1]}`;
  return m[1];
}

// ── Resolve links curtos oficiais (spotify.link / spoti.fi) ──
async function resolverLinkCurtoSpotify(url, fetchFn = fetch) {
  if (!isOfficialSpotifyUrl(url)) return String(url || '');
  const parsed = new URL(url);
  if (!['spotify.link', 'spoti.fi'].includes(parsed.hostname.toLowerCase())) {
    return url;
  }
  try {
    const resp = await fetchFn(url, {
      method: 'GET',
      redirect: 'follow',
      headers: DEFAULT_HEADERS,
      signal: AbortSignal.timeout(10000),
    });
    const finalUrl = resp?.url || '';
    if (isOfficialSpotifyUrl(finalUrl)) return finalUrl;
  } catch {}
  return url;
}

// ── Extração de __NEXT_DATA__ da página oficial embed ─────────
function _extractNextData(html = '') {
  try {
    const m = String(html || '').match(/<script[^>]+id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
    return m ? JSON.parse(m[1]) : null;
  } catch { return null; }
}

function _faixa(nome, artista, ref = '', extra = {}) {
  nome = String(nome || '').trim();
  artista = String(artista || '').trim();
  if (!nome) return null;
  const previewRaw = String(extra.previewUrl || '').trim();
  return {
    nome,
    artista,
    ref: String(ref || '').replace(/^spotify:track:/, ''),
    durationMs: Number(extra.durationMs || 0),
    isExplicit: Boolean(extra.isExplicit),
    previewUrl: isOfficialSpotifyPreviewUrl(previewRaw) ? previewRaw : '',
  };
}

function normalizarFaixas(arr) {
  const vistos = new Set();
  const out = [];
  for (const f of arr || []) {
    if (!f?.nome) continue;
    const k = (f.nome + '|' + f.artista).toLowerCase();
    if (vistos.has(k)) continue;
    vistos.add(k);
    out.push(f);
    if (out.length >= 200) break;
  }
  return out;
}

function _artistas(obj) {
  const arrs = obj?.artists;
  const arr2 = Array.isArray(arrs) ? arrs : (arrs && Array.isArray(arrs.items) ? arrs.items : []);
  const nomes = (arr2 || []).map(a => a?.profile?.name || a?.name).filter(Boolean);
  return nomes.join(', ');
}

function _melhorCapa(entity = {}) {
  const imgs = entity?.visualIdentity?.image || entity?.coverArt?.sources || entity?.images || [];
  if (!Array.isArray(imgs) || !imgs.length) return '';
  const valid = imgs
    .filter(i => i?.url && isOfficialSpotifyImageUrl(i.url))
    .sort((a, b) => ((Number(b.maxWidth || b.width || 0)) - (Number(a.maxWidth || a.width || 0))));
  return valid[0]?.url || '';
}

function vasculharFaixas(obj, saco, profundidade = 0) {
  if (!obj || typeof obj !== 'object' || profundidade > 14 || saco.length > 300) return;
  if (Array.isArray(obj)) {
    for (const it of obj) vasculharFaixas(it, saco, profundidade + 1);
    return;
  }
  const nome = obj.name && String(obj.name);
  const artista = _artistas(obj);
  if (nome && artista && (obj.duration || obj.durationMs || obj.trackDuration || obj.uri || obj.url)) {
    const f = _faixa(nome, artista, obj.uri || '', {
      durationMs: obj.duration || obj.durationMs || 0,
      isExplicit: obj.isExplicit,
      previewUrl: obj.audioPreview?.url || '',
    });
    if (f) saco.push(f);
  }
  for (const v of Object.values(obj)) {
    if (saco.length > 300) break;
    if (v && typeof v === 'object') vasculharFaixas(v, saco, profundidade + 1);
  }
}

/** Extrai metadados + prévia oficial de uma faixa/episódio do HTML embed oficial. */
function faixaDoHtml(html, id = '') {
  const j = _extractNextData(html);
  const e = j?.props?.pageProps?.state?.data?.entity;
  if (!e) return null;
  const previewRaw = e?.audioPreview?.url || '';
  const artists = _artistas(e) || e?.subtitle || '';
  const coverUrl = _melhorCapa(e);
  return {
    id: id || String(e?.id || '').trim() || String(e?.uri || '').split(':').pop() || '',
    tipo: String(e?.type || 'track').toLowerCase(),
    nome: String(e?.name || e?.title || '').trim(),
    artista: String(artists || '').trim(),
    durationMs: Number(e?.duration || 0),
    durationText: formatarDuracaoMs(e?.duration || 0),
    releaseDate: formatarDataIso(e?.releaseDate?.isoString || ''),
    isExplicit: Boolean(e?.isExplicit),
    previewUrl: isOfficialSpotifyPreviewUrl(previewRaw) ? previewRaw : '',
    coverUrl,
    officialUrl: canonicalSpotifyUrl(String(e?.type || 'track').toLowerCase(), id || String(e?.uri || '').split(':').pop() || ''),
    fonte: 'open.spotify.com',
  };
}

/** Extrai __NEXT_DATA__/estado embebido e devolve { nome, subtitulo, coverUrl, faixas }. */
function colecaoDoHtml(html) {
  const saco = [];
  let nome = '';
  let subtitulo = '';
  let coverUrl = '';
  try {
    const j = _extractNextData(html);
    if (j) {
      const enf = j?.props?.pageProps?.state?.data?.entity;
      if (enf) {
        nome = enf?.title || enf?.name || '';
        subtitulo = enf?.subtitle || _artistas(enf) || '';
        coverUrl = _melhorCapa(enf);
      }
      const tl = enf?.trackList || enf?.children?.toplevelItems
        || j?.props?.pageProps?.state?.data?.trackList;
      if (Array.isArray(tl) && tl.length && tl[0]?.title) {
        for (const t of tl) {
          const f = _faixa(t.title, t.subtitle || '', t.uri || '', {
            durationMs: t.duration || 0,
            isExplicit: t.isExplicit,
            previewUrl: t.audioPreview?.url || '',
          });
          if (f) saco.push(f);
          if (saco.length > 200) break;
        }
        if (!nome) nome = j?.props?.pageProps?.state?.data?.name || '';
      } else {
        try {
          const stk = [enf, j];
          for (const s of stk) {
            const cand = s?.name || s?.data?.name || '';
            if (cand && typeof cand === 'string') { nome = cand; break; }
          }
        } catch {}
        vasculharFaixas(j, saco);
      }
    }
  } catch {}
  if (!saco.length) {
    for (const mm of String(html || '').matchAll(/"name":"([^"\\]{2,80})"\s*,?\s*"artists":\s*\[\s*\{[^}]*?"name":"([^"\\]{2,60})"/g)) {
      const f = _faixa(mm[1], mm[2]);
      if (f) saco.push(f);
      if (saco.length > 200) break;
    }
    const t = String(html).match(/<title>([^<]{2,120})<\/title>/i);
    if (t && !nome) nome = t[1].replace(/\s*\|\s*Spotify.*$/i, '').trim();
  }
  return { nome, subtitulo, coverUrl, faixas: normalizarFaixas(saco) };
}

// ── Fetch padrão (exclusivamente open.spotify.com) ────────────
async function _fetchSpotifyHtml(url) {
  if (!isOfficialSpotifyUrl(url)) throw new Error('URL fora de open.spotify.com');
  const b = await require('./mediaHandler').fetchBuffer(url, 5, {
    headers: DEFAULT_HEADERS,
    timeout: 18000,
  });
  return b ? String(b) : '';
}

async function _fetchOembed(officialUrl, fetchFn = fetch) {
  try {
    const r = await fetchFn(`https://open.spotify.com/oembed?url=${encodeURIComponent(officialUrl)}`, {
      headers: DEFAULT_HEADERS,
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) return null;
    const j = await r.json();
    const thumb = isOfficialSpotifyImageUrl(j?.thumbnail_url) ? j.thumbnail_url : '';
    return { title: String(j?.title || '').trim(), coverUrl: thumb };
  } catch { return null; }
}

// ── API oficial opcional (Client Credentials, grátis) ─────────
let _apiTokenCache = { token: '', exp: 0 };
async function _getSpotifyApiToken(fetchFn = fetch) {
  const cid = String(process.env.SPOTIFY_CLIENT_ID || '').trim();
  const csec = String(process.env.SPOTIFY_CLIENT_SECRET || '').trim();
  if (!cid || !csec) return '';
  if (_apiTokenCache.token && Date.now() < _apiTokenCache.exp - 30000) return _apiTokenCache.token;
  try {
    const auth = Buffer.from(`${cid}:${csec}`).toString('base64');
    const r = await fetchFn('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials',
      signal: AbortSignal.timeout(10000),
    });
    if (!r.ok) return '';
    const d = await r.json();
    if (!d?.access_token) return '';
    _apiTokenCache = { token: d.access_token, exp: Date.now() + Number(d.expires_in || 3600) * 1000 };
    return d.access_token;
  } catch { return ''; }
}

/** Pesquisa real no catálogo oficial Spotify (requer SPOTIFY_CLIENT_ID/SECRET). */
async function buscarCatalogoSpotify(query, limit = 5, opts = {}) {
  const fetchFn = opts.fetchFn || fetch;
  const token = await _getSpotifyApiToken(fetchFn);
  if (!token) return [];
  try {
    const q = encodeURIComponent(String(query || '').trim());
    const r = await fetchFn(`https://api.spotify.com/v1/search?q=${q}&type=track&limit=${Math.min(limit, 10)}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10000),
    });
    if (!r.ok) return [];
    const data = await r.json();
    const items = data?.tracks?.items || [];
    return items.map(t => ({
      id: t.id,
      tipo: 'track',
      nome: t.name,
      artista: (t.artists || []).map(a => a.name).filter(Boolean).join(', '),
      album: t.album?.name || '',
      releaseDate: formatarDataIso(t.album?.release_date || ''),
      durationMs: Number(t.duration_ms || 0),
      durationText: formatarDuracaoMs(t.duration_ms || 0),
      isExplicit: Boolean(t.explicit),
      isrc: t.external_ids?.isrc || '',
      previewUrl: isOfficialSpotifyPreviewUrl(t.preview_url) ? t.preview_url : '',
      coverUrl: (t.album?.images || []).find(i => isOfficialSpotifyImageUrl(i.url))?.url || '',
      officialUrl: t.external_urls?.spotify || canonicalSpotifyUrl('track', t.id),
      fonte: 'api.spotify.com',
    }));
  } catch { return []; }
}

/** Metadados + prévia oficial de uma faixa/episódio/artista no Spotify oficial. */
async function obterMetadadosSpotify(url, { tipo, id } = {}, opts = {}) {
  if (!tipo || !id) return null;
  const fHtml = opts.fetchHtml || _fetchSpotifyHtml;
  const fetchFn = opts.fetchFn || fetch;
  const officialUrl = canonicalSpotifyUrl(tipo, id, url);

  let info = null;
  try {
    const html = await fHtml(`https://open.spotify.com/embed/${tipo}/${id}`);
    info = faixaDoHtml(html, id);
  } catch {}

  // Complementa com oEmbed oficial caso falte capa ou título
  if (!info || !info.nome || !info.coverUrl) {
    const oe = await _fetchOembed(officialUrl, fetchFn);
    if (oe) {
      info = {
        id, tipo,
        nome: info?.nome || oe.title || '',
        artista: info?.artista || '',
        durationMs: info?.durationMs || 0,
        durationText: info?.durationText || '',
        releaseDate: info?.releaseDate || '',
        isExplicit: info?.isExplicit || false,
        previewUrl: info?.previewUrl || '',
        coverUrl: info?.coverUrl || oe.coverUrl || '',
        officialUrl,
        fonte: 'open.spotify.com',
      };
    }
  }

  // Opcional: enriquece álbum/ISRC com a Web API oficial se o dono tiver credenciais
  if (tipo === 'track' && !opts.skipApi) {
    const token = await _getSpotifyApiToken(fetchFn);
    if (token) {
      try {
        const r = await fetchFn(`https://api.spotify.com/v1/tracks/${encodeURIComponent(id)}`, {
          headers: { Authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(8000),
        });
        if (r.ok) {
          const t = await r.json();
          info = {
            ...(info || {}),
            id, tipo: 'track',
            nome: t.name || info?.nome || '',
            artista: (t.artists || []).map(a => a.name).filter(Boolean).join(', ') || info?.artista || '',
            album: t.album?.name || '',
            isrc: t.external_ids?.isrc || '',
            releaseDate: formatarDataIso(t.album?.release_date || '') || info?.releaseDate || '',
            durationMs: Number(t.duration_ms || info?.durationMs || 0),
            durationText: formatarDuracaoMs(t.duration_ms || info?.durationMs || 0),
            isExplicit: Boolean(t.explicit ?? info?.isExplicit),
            previewUrl: info?.previewUrl || (isOfficialSpotifyPreviewUrl(t.preview_url) ? t.preview_url : ''),
            coverUrl: info?.coverUrl || (t.album?.images || []).find(i => isOfficialSpotifyImageUrl(i.url))?.url || '',
            officialUrl: t.external_urls?.spotify || officialUrl,
            fonte: 'open.spotify.com',
          };
        }
      } catch {}
    }
  }

  return info;
}

/** Baixa EXCLUSIVAMENTE a prévia MP3 oficial de 30s do CDN do Spotify (p.scdn.co). */
async function baixarPreviaOficialSpotify(previewUrl, fetchFn = fetch) {
  if (!isOfficialSpotifyPreviewUrl(previewUrl)) {
    throw new Error('URL de prévia inválida — aceite apenas https://p.scdn.co/mp3-preview/...');
  }
  const resp = await fetchFn(previewUrl, {
    headers: DEFAULT_HEADERS,
    signal: AbortSignal.timeout(15000),
  });
  if (!resp?.ok) throw new Error(`Spotify CDN HTTP ${resp?.status || '?'}`);
  const buf = Buffer.from(await resp.arrayBuffer());
  if (!buf || buf.length < 4096) throw new Error('prévia oficial vazia');
  // Confere cabeçalho MP3 (ID3 ou MPEG frame sync 0xFF 0xE*/0xF*)
  const isId3 = buf.slice(0, 3).toString('ascii') === 'ID3';
  const isMpeg = buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0;
  if (!isId3 && !isMpeg) throw new Error('ficheiro recebido do CDN não é MP3 válido');
  return buf;
}

/** Baixa a capa oficial do CDN do Spotify para montar o cartão visual. */
async function baixarCapaOficialSpotify(coverUrl, fetchFn = fetch) {
  if (!isOfficialSpotifyImageUrl(coverUrl)) return null;
  try {
    const resp = await fetchFn(coverUrl, {
      headers: DEFAULT_HEADERS,
      signal: AbortSignal.timeout(10000),
    });
    if (!resp?.ok) return null;
    const len = Number(resp.headers?.get?.('content-length') || 0);
    if (len > 10 * 1024 * 1024) return null;
    const buf = Buffer.from(await resp.arrayBuffer());
    return buf.length >= 256 && buf.length <= 10 * 1024 * 1024 ? buf : null;
  } catch { return null; }
}

// ── Resolução oficial da colecção (álbum/EP/CD/playlist) ──────
async function colecaoSpotify(url, { tipo, id } = {}, opts = {}) {
  if (!TIPOS_COLECAO.has(tipo) || !id) throw new Error('Link Spotify de álbum ou playlist inválido.');
  const fHtml = opts.fetchHtml || _fetchSpotifyHtml;

  try {
    const html = await fHtml(`https://open.spotify.com/embed/${tipo}/${id}`);
    const r = colecaoDoHtml(html);
    if (r.faixas.length) return { ...r, fonte: 'open.spotify.com' };
  } catch {}

  try {
    const html = await fHtml(`https://open.spotify.com/${tipo}/${id}`);
    const r = colecaoDoHtml(html);
    if (r.faixas.length) return { ...r, fonte: 'open.spotify.com' };
  } catch {}

  throw new Error('Não consegui ler essa colecção oficial do Spotify; ela pode ser privada ou estar indisponível.');
}

module.exports = {
  NIVEIS, nivelDoComando,
  isOfficialSpotifyUrl, isOfficialSpotifyPreviewUrl, isOfficialSpotifyImageUrl,
  parseSpotifyLink, canonicalSpotifyUrl, resolverLinkCurtoSpotify,
  TIPOS_COLECAO, TIPOS_BLOQUEIO,
  formatarDuracaoMs, formatarDataIso,
  normalizarFaixas, faixaDoHtml, colecaoDoHtml,
  obterMetadadosSpotify, colecaoSpotify, buscarCatalogoSpotify,
  baixarPreviaOficialSpotify, baixarCapaOficialSpotify,
  MAX_FAIXAS: 20,
};
