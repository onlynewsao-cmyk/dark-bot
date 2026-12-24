/**
 * DARK BOT v5 — Configuração Central
 * Todas as variáveis vêm do Render → Environment
 * NUNCA coloque segredos aqui.
 */
'use strict';

require('dotenv').config();

function env(key, fallback = '') {
  const v = process.env[key];
  if (v == null) return fallback;
  return String(v).trim().replace(/^['"]|['"]$/g, '');
}
function num(key, fallback) {
  const v = Number(env(key, String(fallback)));
  return Number.isFinite(v) ? v : fallback;
}
function digits(key, fallback = '') {
  return env(key, fallback).replace(/\D/g, '');
}

// Um URL sem protocolo (ex.: "p01--bot.code.run") faz new URL(APP_URL)
// lançar TypeError antes do servidor abrir a porta, causando 503 no deploy.
// Northflank fornece domínio HTTPS; em desenvolvimento local preservamos HTTP.
function appUrl(key, fallback) {
  const raw = env(key, '');
  if (!raw) return fallback;
  if (/^[a-z][a-z\d+.-]*:\/\//i.test(raw)) return raw;
  const local = /^(localhost|127\.0\.0\.1|0\.0\.0\.0)(?::\d+)?(?:\/|$)/i.test(raw);
  return `${local ? 'http' : 'https'}://${raw}`;
}

const port    = num('PORT', 3000);
const nodeEnv = env('NODE_ENV', 'development');

module.exports = {
  port,
  nodeEnv,
  // Mantém os dois nomes por compatibilidade: o bootstrap usa isProduction,
  // enquanto módulos antigos usam isProd.
  isProd: nodeEnv === 'production',
  isProduction: nodeEnv === 'production',

  sessionSecret: require('./middleware/controlAccess').sessionSecret(env('SESSION_SECRET'), nodeEnv === 'production'),
  debugEndpoints: env('ENABLE_DEBUG_ENDPOINTS', 'false') === 'true',
  allowLegacyRpgReset: env('ALLOW_LEGACY_RPG_RESET', 'false') === 'true',
  appUrl:        appUrl('APP_URL', `http://localhost:${port}`),

  // Canal WhatsApp (aparece no menu)
  channelUrl: env('WHATSAPP_CHANNEL_URL', 'https://whatsapp.com/channel/0029VbDMnJs6buMDAqf2Fq1z'),

  owner: {
    name:     env('OWNER_NAME',     'Dark Net'),
    number:   digits('OWNER_NUMBER', ''),
    username: env('OWNER_USERNAME', 'darknet').toLowerCase(),
    password: env('OWNER_PASSWORD', ''),
  },

  bot: {
    name:   env('BOT_NAME',   'DARK BOT'),
    number: digits('BOT_NUMBER', ''),
    // O prefixo documentado e usado no deploy é o ponto.
    prefix: env('BOT_PREFIX', '.'),
  },

  mongodb: { uri: env('MONGODB_URI', '') },

  cloudinary: {
    cloud_name: env('CLOUDINARY_CLOUD_NAME', ''),
    api_key:    env('CLOUDINARY_API_KEY', ''),
    api_secret: env('CLOUDINARY_API_SECRET', ''),
  },

  ai: {
    // Modelos actualizados Julho 2026
    groqApiKey:       env('GROQ_API_KEY', ''),
    geminiApiKey:     env('GEMINI_API_KEY', ''),
    openrouterApiKey: env('OPENROUTER_API_KEY', ''),
    openaiApiKey:     env('OPENAI_API_KEY', ''),
    model:            env('AI_MODEL', ''),
    // v6.55: Novos providers
    cerebrasApiKey:   env('CEREBRAS_API_KEY', ''),
    apifreellmKey:    env('APIFREELLM_KEY', ''),
    assemblyaiKey:    env('ASSEMBLYAI_API_KEY', ''),
    elevenlabsKey:    env('ELEVENLABS_API_KEY', ''),
    // v9.22: voz clonada/criada da AURA e ajustes ElevenLabs Starter+
    elevenlabsVoiceId:      env('ELEVENLABS_VOICE_ID', env('AURA_VOICE_ID', env('ELEVENLABS_AURA_VOICE_ID', ''))),
    elevenlabsTtsModel:     env('ELEVENLABS_TTS_MODEL', 'eleven_v4'),
    elevenlabsOutputFormat: env('ELEVENLABS_OUTPUT_FORMAT', 'mp3_44100_128'),
    elevenlabsEconomy:      env('ELEVENLABS_VOICE_ECONOMY', 'false').toLowerCase() === 'true',
    tavilyKey:        env('TAVILY_API_KEY', ''),
    huggingfaceKey:   env('HUGGINGFACE_API_KEY', ''),
    // v9.20: DeepSeek (gratuito, nível GPT-4, 671B params MoE)
    deepseekApiKey:   env('DEEPSEEK_API_KEY', ''),
    // aliases para compatibilidade
    groqKey:       env('GROQ_API_KEY', ''),
    geminiKey:     env('GEMINI_API_KEY', ''),
    openaiKey:     env('OPENAI_API_KEY', ''),
    openrouterKey: env('OPENROUTER_API_KEY', ''),
    deepseekKey:   env('DEEPSEEK_API_KEY', ''),
  },

  tenorApiKey: env('TENOR_API_KEY', ''),

  // Limites
  maxYoutubeSeconds: num('MAX_YOUTUBE_SECONDS', 5400),
  stickerVideoMaxSec: num('STICKER_VIDEO_MAX_SEC', 8),
};
