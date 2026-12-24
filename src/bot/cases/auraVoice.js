/**
 * DARK BOT — AURA Voice & ElevenLabs Starter+ Commands (v9.22)
 * Comandos:
 *   .auravoz / .elevenstatus  → plano, créditos restantes, voz clonada activa e modelos
 *   .falar <texto>            → AURA fala com a voz oficial clonada (normalização PT/AO + emoção dinâmica)
 *   .sfx <descrição> [--dur=4] → gera efeito sonoro com IA (ElevenLabs Sound Effects)
 */
'use strict';

const ai = require('../ai');
const auraVoz = require('../../aura/auraVoz');

module.exports = function registerAuraVoiceCases(registerCase) {

  registerCase(['auravoz', 'elevenstatus', 'vozaura', 'elevenlabs'], async ({ reply, prefix }) => {
    try {
      const sub = await ai.getElevenSubscription({ refresh: true });
      if (!sub.configured) {
        return reply('⚪ ElevenLabs não configurado (`ELEVENLABS_API_KEY` em falta). Fallback activo: Google TTS.');
      }
      const vozes = (sub.customVoices || []).map(v => `• *${v.name}* (\`${v.id}\`, ${v.category})`).join('\n') || '• _Nenhuma voz customizada encontrada_';
      return reply([
        '🎙️ *AURA VOICE — ELEVENLABS STATUS*',
        '',
        `💳 Plano: *${String(sub.tier).toUpperCase()}* (${sub.status})`,
        `📊 Créditos: *${sub.characterCount.toLocaleString('pt-PT')}* / *${sub.characterLimit.toLocaleString('pt-PT')}* (${sub.percentUsed}% usados)`,
        `🪙 Restantes: *${sub.remaining.toLocaleString('pt-PT')}* caracteres`,
        `🧬 Instant Voice Cloning: ${sub.canClone ? '✅' : '❌'} (${sub.voiceSlotsUsed}/${sub.voiceLimit} slots)`,
        '',
        `🔊 Voz activa: *${sub.activeVoiceName}* (\`${sub.activeVoiceId}\`)`,
        `📌 Origem: ${sub.voiceFromEnv ? 'Variável `ELEVENLABS_VOICE_ID`' : 'Auto-detecção da conta'}`,
        `🧠 Modelo TTS: \`${sub.model}\`${sub.economyMode ? ' (modo económico 0.5x créditos)' : ''}`,
        `🎚️ Qualidade: \`${sub.outputFormat}\``,
        '',
        '🧬 *Vozes criadas na tua conta:*',
        vozes,
        '',
        `▶️ Testar voz: \`${prefix}falar Olá, eu sou a Aura!\``,
        `🔊 Efeito sonoro: \`${prefix}sfx trovoada com chuva forte --dur=4\``,
      ].join('\n'));
    } catch (e) {
      return reply('❌ Erro ao consultar ElevenLabs: ' + String(e?.message || e).slice(0, 120));
    }
  });

  registerCase(['falar', 'aurafala', 'dizer', 'voz'], async ({ sock, msg, ctx, text, prefix, reply, react }) => {
    const raw = String(text || '').trim();
    const quotedTxt = auraVoz.extrairCitado(msg, '');
    const alvo = raw || quotedTxt;
    if (!alvo) {
      return reply(`🎙️ Uso: \`${prefix}falar <texto>\`\nOu responde a uma mensagem com \`${prefix}falar\`.`);
    }
    const limpo = auraVoz.limparParaTts(alvo).slice(0, 1200);
    if (!limpo || limpo.length < 2) return reply('⚠️ Texto inválido para leitura em voz.');

    react('🎙️').catch(() => {});
    try {
      const fast = /\b--fast\b|\b--eco\b/i.test(raw);
      const fala = fast ? limpo.replace(/--(?:fast|eco)\b/gi, '').trim() : limpo;
      const buf = await ai.speakWithFallback(fala, null, { fast });
      if (!buf || buf.length < 500) {
        react('❌').catch(() => {});
        return reply('❌ Não consegui gerar áudio agora.');
      }
      await sock.sendMessage(ctx.remoteJid, {
        audio: buf,
        mimetype: 'audio/mpeg',
        ptt: true,
      }, { quoted: msg });
      react('✅').catch(() => {});
    } catch (e) {
      react('❌').catch(() => {});
      return reply('❌ Falha ao gerar voz: ' + String(e?.message || e).slice(0, 120));
    }
  });

  registerCase(['sfx', 'efeito', 'efeitosonoro'], async ({ sock, msg, ctx, text, prefix, reply, react }) => {
    let q = String(text || '').trim();
    if (!q) {
      return reply(`🔊 Uso: \`${prefix}sfx <descrição do som> [--dur=4]\`\nEx: \`${prefix}sfx risada suave num bar em Luanda --dur=3\``);
    }
    let dur = 4;
    q = q.replace(/--dur(?:ation)?=(\d+(?:\.\d+)?)/i, (_, v) => {
      dur = Math.max(1, Math.min(12, Number(v) || 4));
      return '';
    }).trim();
    if (!q) return reply('⚠️ Descreve o efeito sonoro que queres gerar.');

    react('🔊').catch(() => {});
    try {
      const buf = await ai.generateSoundEffect(q, dur);
      await sock.sendMessage(ctx.remoteJid, {
        audio: buf,
        mimetype: 'audio/mpeg',
        ptt: false,
      }, { quoted: msg });
      react('✅').catch(() => {});
    } catch (e) {
      react('❌').catch(() => {});
      return reply('❌ SFX falhou: ' + String(e?.message || e).slice(0, 120));
    }
  });
};
