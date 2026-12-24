/**
 * DARK BOT — DarkMusic Studio v1 (Multi-Engine AI Music Generator)
 * ─────────────────────────────────────────────────────────────────
 * Arquitetura híbrida (GRÁTIS + PAGO) desenhada para superar o Suno v6 em:
 *  1. Planeamento musical explícito (LLM produz letra estruturada + BPM + tom + tags)
 *  2. Escolha de motor (open-source grátis / self-hosted / APIs comerciais 2026)
 *  3. Masterização local automática com ffmpeg (-14 LUFS, EQ, fade, MP3 320 kbps)
 *  4. Transparência total de custo, licença e origem do áudio
 *
 * Motores suportados (ordenados por prioridade/configuração):
 *   GRÁTIS / Open-Source:
 *     - acestep_local   : ACE-Step 1.5 XL self-hosted (ACESTEP_API_URL) — MIT
 *     - yue2_hf         : YuE2-3B (HF Space + HF_TOKEN) — WildSongBench 6.96 vs Suno v6 6.56
 *     - acemusic_hf     : ACE Music V1 Flash (HF Space + HF_TOKEN) — #1 vocal Artificial Analysis
 *     - heartmula_hf    : HeartMuLa-oss-3B (HF Space + HF_TOKEN) — Apache 2.0
 *   PAGOS (APIs oficiais 2026):
 *     - fal_acestep     : fal.ai ACE-Step 1.5 (FAL_KEY) — ~$0.0002/s (~$0.036 / 3 min)
 *     - lyria3          : Google Lyria 3.5 / 3 Pro (GEMINI_API_KEY + MUSIC_ENABLE_LYRIA=true) — ~$0.08 / música
 *     - elevenlabs      : ElevenLabs Music v2.5 (ELEVENLABS_API_KEY) — ~$0.15/min, stems/WAV
 *     - mureka          : Mureka V9.5 (MUREKA_API_KEY) — ~$0.02/música (Pro), PT-BR/PT
 *     - stability       : Stability Stable Audio 3.0 (STABILITY_API_KEY) — $0.08 instrumental
 */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const execFileAsync = require('util').promisify(execFile);

const HF_TOKEN = () => String(process.env.HF_TOKEN || process.env.HUGGINGFACE_TOKEN || '').trim();

function ffmpegBin() {
  for (const p of ['/usr/bin/ffmpeg', '/usr/local/bin/ffmpeg']) {
    if (fs.existsSync(p)) return p;
  }
  try {
    const st = require('ffmpeg-static');
    if (st && fs.existsSync(st)) return st;
  } catch {}
  return 'ffmpeg';
}

// ── Catálogo de motores (usado no !musicengines e no router) ──
const MOTORES = [
  {
    id: 'acestep_local',
    nome: 'ACE-Step 1.5 XL (Self-Hosted)',
    tipo: 'gratis',
    custo: 'Grátis (GPU própria / MIT)',
    licenca: 'MIT (comercial livre)',
    idiomas: '50+ idiomas (incl. Português)',
    envVars: ['ACESTEP_API_URL'],
    ready: () => Boolean(String(process.env.ACESTEP_API_URL || '').trim()),
  },
  {
    id: 'acemusic_hf',
    nome: 'ACE Music V1 Flash (HF ZeroGPU)',
    tipo: 'gratis',
    custo: 'Grátis (quota HF_TOKEN)',
    licenca: 'Community (demo/não-comercial em SaaS)',
    idiomas: '30 idiomas (incl. Português)',
    envVars: ['HF_TOKEN'],
    ready: () => Boolean(HF_TOKEN()),
  },
  {
    id: 'yue2_hf',
    nome: 'YuE2-3B (HF ZeroGPU)',
    tipo: 'gratis',
    custo: 'Grátis (quota HF_TOKEN)',
    licenca: 'CC BY-NC 4.0 (criadores individuais OK)',
    idiomas: 'Inglês, Mandarim (+ score editável)',
    envVars: ['HF_TOKEN'],
    ready: () => Boolean(HF_TOKEN()),
  },
  {
    id: 'heartmula_hf',
    nome: 'HeartMuLa-oss-3B (HF ZeroGPU)',
    tipo: 'gratis',
    custo: 'Grátis (quota HF_TOKEN)',
    licenca: 'Apache 2.0 (comercial livre)',
    idiomas: 'Multilíngue',
    envVars: ['HF_TOKEN'],
    ready: () => Boolean(HF_TOKEN()),
  },
  {
    id: 'fal_acestep',
    nome: 'fal.ai — ACE-Step 1.5',
    tipo: 'pago',
    custo: '~$0.0002/seg (~$0.036 por 3 min)',
    licenca: 'MIT / comercial',
    idiomas: '50+ idiomas (incl. Português)',
    envVars: ['FAL_KEY'],
    ready: () => Boolean(String(process.env.FAL_KEY || '').trim()),
  },
  {
    id: 'lyria3',
    nome: 'Google Lyria 3.5 / 3 Pro',
    tipo: 'pago',
    custo: '~$0.08 por música (~2 min)',
    licenca: 'Google API (SynthID)',
    idiomas: 'Multilíngue',
    envVars: ['GEMINI_API_KEY', 'MUSIC_ENABLE_LYRIA=true'],
    ready: () => Boolean(String(process.env.GEMINI_API_KEY || '').trim() && String(process.env.MUSIC_ENABLE_LYRIA || '').toLowerCase() === 'true'),
  },
  {
    id: 'elevenlabs',
    nome: 'ElevenLabs Music v2.5',
    tipo: 'pago',
    custo: '~$0.15/min (~900 créd/min no Starter)',
    licenca: 'Comercial activa no Starter+ (30 min/mês sem crédito)',
    idiomas: 'Multilíngue',
    envVars: ['ELEVENLABS_API_KEY', 'AI_MUSIC_ENABLED=true'],
    ready: () => Boolean(
      String(process.env.ELEVENLABS_API_KEY || '').trim() &&
      String(process.env.AI_MUSIC_ENABLED || 'true').toLowerCase() !== 'false'
    ),
  },
  {
    id: 'mureka',
    nome: 'Mureka V9.5 API',
    tipo: 'pago',
    custo: '~$0.02/música (plano Pro)',
    licenca: 'Comercial nos planos pagos',
    idiomas: 'PT, EN, ES, ZH, JA, KO',
    envVars: ['MUREKA_API_KEY'],
    ready: () => Boolean(String(process.env.MUREKA_API_KEY || '').trim()),
  },
  {
    id: 'stability',
    nome: 'Stability Stable Audio 3.0',
    tipo: 'pago',
    custo: '~$0.08/faixa (até 6 min, instrumental)',
    licenca: 'Comercial (treino licenciado)',
    idiomas: 'Instrumental',
    envVars: ['STABILITY_API_KEY'],
    ready: () => Boolean(String(process.env.STABILITY_API_KEY || '').trim()),
  },
];

function listarMotores() {
  return MOTORES.map(m => ({
    id: m.id,
    nome: m.nome,
    tipo: m.tipo,
    custo: m.custo,
    licenca: m.licenca,
    idiomas: m.idiomas,
    envVars: m.envVars,
    ready: m.ready(),
  }));
}

// ── Parser de flags simples no comando (!criar ... --dur=60 --bpm=112 --engine=...) ──
function parsePromptFlags(rawText = '') {
  let text = String(rawText || '').trim();
  const opts = {
    engine: '',
    durationSec: 60,
    bpm: 0,
    instrumental: false,
    lang: 'pt',
  };

  text = text.replace(/--engine=([a-z0-9_.-]+)/gi, (_, v) => { opts.engine = v.toLowerCase(); return ''; });
  text = text.replace(/--dur(?:acao)?=(\d{1,3})/gi, (_, v) => {
    opts.durationSec = Math.max(15, Math.min(240, Number(v) || 60));
    return '';
  });
  text = text.replace(/--bpm=(\d{2,3})/gi, (_, v) => {
    opts.bpm = Math.max(60, Math.min(200, Number(v) || 0));
    return '';
  });
  text = text.replace(/--lang=([a-z-]{2,8})/gi, (_, v) => { opts.lang = v.toLowerCase(); return ''; });
  text = text.replace(/--instrumental\b/gi, () => { opts.instrumental = true; return ''; });

  return { prompt: text.replace(/\s+/g, ' ').trim(), opts };
}

// ── Planeador Musical com IA (LLM grátis do dark-bot) ─────────
function _extractJsonObject(raw = '') {
  const s = String(raw || '').trim();
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fence ? fence[1].trim() : s;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  try { return JSON.parse(candidate.slice(start, end + 1)); } catch { return null; }
}

/**
 * Expande uma ideia curta num plano completo de estúdio (título, estilo,
 * tags, BPM, tom, letra estruturada e prompt negativo).
 */
async function planejarComposicao(idea, opts = {}) {
  const cleanIdea = String(idea || '').trim();
  if (!cleanIdea) throw new Error('Descreve a ideia da música.');

  const langName = opts.lang === 'en' ? 'English' : opts.lang === 'es' ? 'Spanish' : 'Portuguese';
  const fallback = {
    title: cleanIdea.slice(0, 48),
    style: opts.instrumental
      ? `${cleanIdea}, rich instrumentation, warm analog bass, crisp drums, wide stereo mix, studio master${opts.bpm ? `, ${opts.bpm} BPM` : ''}`
      : `${cleanIdea}, soulful expressive vocal, punchy bass, crisp percussion, catchy melodic hook, radio-ready studio master${opts.bpm ? `, ${opts.bpm} BPM` : ''}`,
    bpm: opts.bpm || 108,
    key: 'A minor',
    tags: cleanIdea.split(/[\s,]+/).filter(w => w.length > 2).slice(0, 6).join(', ') || 'pop, melodic, studio',
    lyrics: opts.instrumental ? '[Instrumental]' : '',
    negativePrompt: 'low quality, muffled, clipping, distorted vocals, off-key, robotic artifact, abrupt cut',
    usedAi: false,
  };

  if (opts.customLyrics) {
    return { ...fallback, lyrics: String(opts.customLyrics).trim() };
  }

  try {
    const ai = require('./ai');
    const prompt =
      `És um produtor musical e compositor vencedor de Grammy.\n` +
      `Transforma esta ideia em um plano de produção musical pronto para geração de áudio.\n` +
      `Ideia: "${cleanIdea}"\n` +
      `Idioma da letra: ${langName}\n` +
      `Modo: ${opts.instrumental ? 'INSTRUMENTAL (lyrics deve ser "[Instrumental]")' : 'COM VOCAIS E LETRA'}\n` +
      (opts.bpm ? `BPM obrigatório: ${opts.bpm}\n` : '') +
      `Responde APENAS com JSON válido (sem texto extra):\n` +
      `{"title":"...","style":"descrição técnica em inglês com género, instrumentos, timbres, voz, groove e master","bpm":108,"key":"F# minor","tags":"tag1, tag2, tag3, tag4","lyrics":"[Intro]\\n...\\n\\n[Verse]\\n...\\n\\n[Chorus]\\n...\\n\\n[Bridge]\\n...\\n\\n[Outro]\\n...","negativePrompt":"..."}`;
    const raw = await ai.chat(prompt, 'Respondes apenas em JSON válido, sem markdown.', { maxTokens: 900 }, false);
    const parsed = _extractJsonObject(raw);
    if (parsed && (parsed.style || parsed.lyrics)) {
      return {
        title: String(parsed.title || fallback.title).slice(0, 80),
        style: String(parsed.style || fallback.style).slice(0, 400),
        bpm: Number(opts.bpm || parsed.bpm || 108),
        key: String(parsed.key || fallback.key).slice(0, 30),
        tags: String(parsed.tags || fallback.tags).slice(0, 200),
        lyrics: opts.instrumental ? '[Instrumental]' : String(parsed.lyrics || '').trim(),
        negativePrompt: String(parsed.negativePrompt || fallback.negativePrompt).slice(0, 200),
        usedAi: true,
      };
    }
  } catch {}

  return fallback;
}

// ── Helper genérico Gradio 5 REST/SSE (/gradio_api/call/<fn>) ──
async function _callGradioSpace(baseUrl, endpoint, data, { token = '', timeoutMs = 180000 } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const submitUrl = `${baseUrl.replace(/\/$/, '')}/gradio_api/call/${endpoint.replace(/^\//, '')}`;
  const submitResp = await fetch(submitUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify({ data }),
    signal: AbortSignal.timeout(25000),
  });
  if (!submitResp.ok) throw new Error(`Gradio submit HTTP ${submitResp.status}`);
  const submitJson = await submitResp.json();
  const eventId = submitJson?.event_id;
  if (!eventId) throw new Error('Gradio não devolveu event_id');

  const sseResp = await fetch(`${submitUrl}/${eventId}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!sseResp.ok) throw new Error(`Gradio stream HTTP ${sseResp.status}`);

  const sseText = await sseResp.text();
  const lines = sseText.split('\n');
  let eventType = '';
  let lastData = '';
  for (const line of lines) {
    if (line.startsWith('event:')) eventType = line.slice(6).trim();
    else if (line.startsWith('data:')) {
      lastData = line.slice(5).trim();
      if (eventType === 'error') {
        let msg = lastData;
        try { msg = JSON.parse(lastData)?.error || msg; } catch {}
        throw new Error(String(msg || 'Erro no Space Gradio').slice(0, 180));
      }
      if (eventType === 'complete') {
        const parsed = JSON.parse(lastData);
        const audioUrl = _extractAudioUrlFromGradio(parsed, baseUrl);
        if (!audioUrl) throw new Error('Space não devolveu ficheiro de áudio');
        const dlResp = await fetch(audioUrl, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          signal: AbortSignal.timeout(60000),
        });
        if (!dlResp.ok) throw new Error(`Download áudio HTTP ${dlResp.status}`);
        const buffer = Buffer.from(await dlResp.arrayBuffer());
        if (buffer.length < 4096) throw new Error('áudio gerado vazio');
        return buffer;
      }
    }
  }
  throw new Error('Gradio terminou sem evento complete');
}

function _extractAudioUrlFromGradio(payload, baseUrl) {
  const seen = new Set();
  function walk(node) {
    if (!node || seen.has(node)) return '';
    if (typeof node === 'string') {
      if (/\.(mp3|wav|flac|m4a|ogg)(?:[?#]|$)/i.test(node)) {
        return /^https?:\/\//i.test(node) ? node : `${baseUrl.replace(/\/$/, '')}/gradio_api/file=${node}`;
      }
      return '';
    }
    if (typeof node !== 'object') return '';
    seen.add(node);
    if (node.url && typeof node.url === 'string' && /^https?:\/\//i.test(node.url)) {
      if (/\.(mp3|wav|flac|m4a|ogg)(?:[?#]|$)|\/file=/i.test(node.url)) return node.url;
    }
    if (node.path && typeof node.path === 'string' && /\.(mp3|wav|flac|m4a|ogg)$/i.test(node.path)) {
      return `${baseUrl.replace(/\/$/, '')}/gradio_api/file=${node.path}`;
    }
    const entries = Array.isArray(node) ? node : Object.values(node);
    for (const v of entries) {
      const hit = walk(v);
      if (hit) return hit;
    }
    return '';
  }
  return walk(payload);
}

// ── Motores individuais ───────────────────────────────────────
async function runAcestepLocal(plan, opts) {
  const base = String(process.env.ACESTEP_API_URL || '').replace(/\/$/, '');
  if (!base) throw new Error('ACESTEP_API_URL não configurada');
  const r = await fetch(`${base}/release_task`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt: plan.style,
      lyrics: plan.lyrics || '[Instrumental]',
      audio_duration: opts.durationSec || 60,
      bpm: plan.bpm || undefined,
      key_scale: plan.key || undefined,
      audio_format: 'mp3',
    }),
    signal: AbortSignal.timeout(30000),
  });
  if (!r.ok) throw new Error(`ACE-Step local HTTP ${r.status}`);
  const start = await r.json();
  const taskId = start?.data?.task_id || start?.task_id;
  if (!taskId) throw new Error('ACE-Step local sem task_id');

  for (let i = 0; i < 60; i++) {
    await new Promise(res => setTimeout(res, 3000));
    const q = await fetch(`${base}/query_result`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ task_id_list: [taskId] }),
      signal: AbortSignal.timeout(15000),
    });
    if (!q.ok) continue;
    const j = await q.json();
    const item = (j?.data || [])[0];
    if (item?.status === 1 && item?.result) {
      const resObj = typeof item.result === 'string' ? JSON.parse(item.result) : item.result;
      const first = Array.isArray(resObj) ? resObj[0] : resObj;
      const audioPath = first?.file || first?.url;
      if (!audioPath) throw new Error('ACE-Step terminou sem ficheiro');
      const dlUrl = /^https?:\/\//i.test(audioPath) ? audioPath : `${base}/v1/audio?path=${encodeURIComponent(audioPath)}`;
      const audioResp = await fetch(dlUrl, { signal: AbortSignal.timeout(60000) });
      if (!audioResp.ok) throw new Error(`ACE-Step download HTTP ${audioResp.status}`);
      return { buffer: Buffer.from(await audioResp.arrayBuffer()), engine: 'acestep_local', ext: 'mp3' };
    }
    if (item?.status === 2) throw new Error('ACE-Step tarefa falhou');
  }
  throw new Error('ACE-Step local: timeout');
}

async function runAcemusicHf(plan, opts) {
  const token = HF_TOKEN();
  if (!token) throw new Error('HF_TOKEN necessário para ZeroGPU');
  const buf = await _callGradioSpace(
    'https://ace-music-ace-music-v1-flash.hf.space',
    'compose',
    [plan.style, plan.lyrics || '', Math.min(180, opts.durationSec || 60), -1, false, ''],
    { token, timeoutMs: 200000 }
  );
  return { buffer: buf, engine: 'acemusic_hf', ext: 'wav' };
}

async function runYue2Hf(plan) {
  const token = HF_TOKEN();
  if (!token) throw new Error('HF_TOKEN necessário para ZeroGPU');
  const buf = await _callGradioSpace(
    'https://mrfakename-yue2-3b.hf.space',
    'generate_song',
    [plan.style, plan.lyrics || '[Instrumental]', 'full', 16, Math.floor(Math.random() * 100000)],
    { token, timeoutMs: 240000 }
  );
  return { buffer: buf, engine: 'yue2_hf', ext: 'wav' };
}

async function runHeartmulaHf(plan, opts) {
  const token = HF_TOKEN();
  if (!token) throw new Error('HF_TOKEN necessário para ZeroGPU');
  const buf = await _callGradioSpace(
    'https://mrfakename-heartmula.hf.space',
    'generate_music',
    [plan.lyrics || '[Instrumental]', plan.tags || plan.style, Math.min(180, opts.durationSec || 60), 1.0, 50, 1.5],
    { token, timeoutMs: 240000 }
  );
  return { buffer: buf, engine: 'heartmula_hf', ext: 'wav' };
}

async function runFalAcestep(plan, opts) {
  const key = String(process.env.FAL_KEY || '').trim();
  if (!key) throw new Error('FAL_KEY não configurada');
  const r = await fetch('https://fal.run/fal-ai/ace-step/prompt-to-audio', {
    method: 'POST',
    headers: { Authorization: `Key ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt: plan.style,
      lyrics: plan.lyrics || '[Instrumental]',
      duration: Math.min(240, opts.durationSec || 60),
    }),
    signal: AbortSignal.timeout(180000),
  });
  if (!r.ok) throw new Error(`fal.ai HTTP ${r.status}`);
  const j = await r.json();
  const audioUrl = j?.audio?.url || j?.audio_url || '';
  if (!audioUrl) throw new Error('fal.ai não devolveu URL de áudio');
  const aResp = await fetch(audioUrl, { signal: AbortSignal.timeout(60000) });
  if (!aResp.ok) throw new Error(`fal.ai download HTTP ${aResp.status}`);
  return { buffer: Buffer.from(await aResp.arrayBuffer()), engine: 'fal_acestep', ext: 'wav' };
}

async function runStabilityAudio(plan, opts) {
  const key = String(process.env.STABILITY_API_KEY || '').trim();
  if (!key) throw new Error('STABILITY_API_KEY não configurada');
  const form = new FormData();
  form.append('prompt', plan.style);
  form.append('duration', String(Math.min(190, opts.durationSec || 60)));
  form.append('output_format', 'mp3');
  const r = await fetch('https://api.stability.ai/v2beta/audio/stable-audio-2/text-to-audio', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, Accept: 'audio/*' },
    body: form,
    signal: AbortSignal.timeout(150000),
  });
  if (!r.ok) throw new Error(`Stability Audio HTTP ${r.status}`);
  return { buffer: Buffer.from(await r.arrayBuffer()), engine: 'stability', ext: 'mp3' };
}

async function runElevenLabsMusic(plan, opts) {
  const key = String(process.env.ELEVENLABS_API_KEY || '').trim();
  if (!key) throw new Error('ELEVENLABS_API_KEY não configurada');
  const r = await fetch('https://api.elevenlabs.io/v1/music', {
    method: 'POST',
    headers: { 'xi-api-key': key, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt: `${plan.style}${plan.lyrics && !opts.instrumental ? `\n\nLyrics:\n${plan.lyrics}` : ''}`,
      music_length_ms: Math.min(300, Math.max(10, opts.durationSec || 60)) * 1000,
      model_id: process.env.ELEVENLABS_MUSIC_MODEL || 'music_v2_5',
    }),
    signal: AbortSignal.timeout(180000),
  });
  if (!r.ok) throw new Error(`ElevenLabs Music HTTP ${r.status}`);
  return { buffer: Buffer.from(await r.arrayBuffer()), engine: 'elevenlabs', ext: 'mp3' };
}

async function runLyria3(plan) {
  const key = String(process.env.GEMINI_API_KEY || '').trim();
  if (!key) throw new Error('GEMINI_API_KEY não configurada');
  const model = process.env.LYRIA_MODEL || 'lyria-3.5';
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: `${plan.style}\n\n${plan.lyrics || '[Instrumental]'}` }] }],
    }),
    signal: AbortSignal.timeout(180000),
  });
  if (!r.ok) throw new Error(`Lyria HTTP ${r.status}`);
  const j = await r.json();
  const part = (j?.candidates?.[0]?.content?.parts || []).find(p => p?.inlineData?.data && /audio/i.test(p?.inlineData?.mimeType || ''));
  if (!part) throw new Error('Lyria não devolveu áudio na resposta');
  return { buffer: Buffer.from(part.inlineData.data, 'base64'), engine: 'lyria3', ext: 'mp3' };
}

async function runMureka(plan) {
  const key = String(process.env.MUREKA_API_KEY || '').trim();
  if (!key) throw new Error('MUREKA_API_KEY não configurada');
  const r = await fetch('https://api.mureka.ai/v1/song/generate', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      lyrics: plan.lyrics || '[Instrumental]',
      prompt: plan.style,
      model: process.env.MUREKA_MODEL || 'auto',
    }),
    signal: AbortSignal.timeout(45000),
  });
  if (!r.ok) throw new Error(`Mureka HTTP ${r.status}`);
  const start = await r.json();
  const taskId = start?.id;
  if (!taskId) throw new Error('Mureka não devolveu task id');
  for (let i = 0; i < 40; i++) {
    await new Promise(res => setTimeout(res, 4000));
    const q = await fetch(`https://api.mureka.ai/v1/song/query/${encodeURIComponent(taskId)}`, {
      headers: { Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(15000),
    });
    if (!q.ok) continue;
    const j = await q.json();
    if (j?.status === 'succeeded') {
      const audioUrl = j?.choices?.[0]?.url || j?.choices?.[0]?.flac_url || '';
      if (!audioUrl) throw new Error('Mureka terminou sem URL de áudio');
      const aResp = await fetch(audioUrl, { signal: AbortSignal.timeout(60000) });
      return { buffer: Buffer.from(await aResp.arrayBuffer()), engine: 'mureka', ext: 'mp3' };
    }
    if (j?.status === 'failed') throw new Error(j?.failed_reason || 'Mureka falhou');
  }
  throw new Error('Mureka timeout');
}

const RUNNERS = {
  acestep_local: runAcestepLocal,
  acemusic_hf: runAcemusicHf,
  yue2_hf: runYue2Hf,
  heartmula_hf: runHeartmulaHf,
  fal_acestep: runFalAcestep,
  lyria3: runLyria3,
  elevenlabs: runElevenLabsMusic,
  mureka: runMureka,
  stability: runStabilityAudio,
};

// ── Masterização de estúdio local com FFmpeg (-14 LUFS) ───────
async function masterizarAudio(inputBuffer, { ext = 'wav', title = 'DarkMusic Track', artist = 'DARK BOT Studio' } = {}) {
  if (!Buffer.isBuffer(inputBuffer) || inputBuffer.length < 4096) throw new Error('áudio inválido para masterização');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'darkmusic-master-'));
  const inFile = path.join(tmpDir, `in.${ext || 'wav'}`);
  const outFile = path.join(tmpDir, 'master.mp3');
  try {
    fs.writeFileSync(inFile, inputBuffer);
    const af = [
      'highpass=f=30',
      'equalizer=f=110:t=q:w=1.2:g=1.2',
      'equalizer=f=9500:t=q:w=1.0:g=1.0',
      'loudnorm=I=-14:TP=-1.0:LRA=11',
    ].join(',');
    await execFileAsync(ffmpegBin(), [
      '-y', '-hide_banner', '-i', inFile,
      '-af', af,
      '-ar', '44100', '-ac', '2', '-b:a', '320k',
      '-metadata', `title=${title}`,
      '-metadata', `artist=${artist}`,
      '-metadata', 'comment=Generated by DARK BOT DarkMusic Studio',
      outFile,
    ], { timeout: 120000, stdio: 'pipe' });
    const out = fs.readFileSync(outFile);
    if (!out || out.length < 4096) throw new Error('master vazio');
    return out;
  } finally {
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
  }
}

// ── Orquestrador principal ────────────────────────────────────
async function gerarMusica(idea, rawOpts = {}) {
  const { prompt, opts: parsed } = typeof idea === 'string' ? parsePromptFlags(idea) : { prompt: '', opts: {} };
  const opts = { ...parsed, ...rawOpts };
  const plan = await planejarComposicao(prompt || idea, opts);

  const candidatos = opts.engine
    ? MOTORES.filter(m => m.id === opts.engine)
    : MOTORES.filter(m => m.ready());

  if (!candidatos.length) {
    const err = new Error(
      opts.engine
        ? `Motor "${opts.engine}" não encontrado ou sem chave configurada.`
        : 'Nenhum motor de geração de música está configurado no servidor.'
    );
    err.code = 'NO_MUSIC_ENGINE';
    err.plan = plan;
    throw err;
  }

  const errors = [];
  for (const motor of candidatos) {
    const runner = RUNNERS[motor.id];
    if (!runner) continue;
    try {
      const res = await runner(plan, opts);
      let finalBuffer = res.buffer;
      let mastered = false;
      try {
        finalBuffer = await masterizarAudio(res.buffer, {
          ext: res.ext || 'wav',
          title: plan.title,
          artist: `DARK BOT · ${motor.nome}`,
        });
        mastered = true;
      } catch {}
      return {
        buffer: finalBuffer,
        mimetype: mastered || res.ext === 'mp3' ? 'audio/mpeg' : 'audio/wav',
        ext: mastered || res.ext === 'mp3' ? 'mp3' : (res.ext || 'wav'),
        engine: motor.id,
        engineNome: motor.nome,
        tipo: motor.tipo,
        custo: motor.custo,
        licenca: motor.licenca,
        mastered,
        plan,
      };
    } catch (e) {
      errors.push(`${motor.id}: ${String(e.message || e).slice(0, 90)}`);
    }
  }
  const err = new Error('Todos os motores falharam: ' + errors.join(' | '));
  err.code = 'ALL_ENGINES_FAILED';
  err.plan = plan;
  throw err;
}

module.exports = {
  MOTORES,
  listarMotores,
  parsePromptFlags,
  planejarComposicao,
  masterizarAudio,
  gerarMusica,
  _extractAudioUrlFromGradio,
};
