/**
 * DARK BOT v5 — Cases Online / APIs externas
 * Baseados nos ficheiros enviados:
 *   !claude / !copilot — IA nativa do bot (ai.chat)
 *   yrmp4.txt   → !ytplay4 — Download YouTube MP4
 *   tiktok stalker.txt → !ttkstalk — Perfil TikTok
 *   meta.txt    → !addai — Adiciona Meta AI ao grupo
 */

'use strict';

const axios = require('axios');

module.exports = function registerOnlineCases(registerCase) {

  // ══════════════════════════════════════════════════════════════════
  // !claude — IA nativa do bot (ai.chat)
  // ══════════════════════════════════════════════════════════════════
  registerCase(['claude', 'claude-haiku', 'claudeai'], async ({ m, sock, ctx, text, prefix, react }) => {
    if (!text) return m.reply(
      `🤖 *Claude Haiku*\n\n` +
      `Uso: *${prefix}claude* <pergunta>\nEx: *${prefix}claude* Explica quantum computing`
    );

    react('🤖');
    try {
      const ai = require('../ai');
      const resp = await ai.chat(text, 'Responde de forma útil, directa e em português.');
      await sock.sendMessage(ctx.remoteJid, { text: String(resp) }, { quoted: m.msg });
      react('✅');
    } catch (e) {
      console.error('[CLAUDE]', e?.message);
      react('💔');
      m.reply('❌ Erro ao consultar o Claude. Tente novamente.');
    }
  });

  // ══════════════════════════════════════════════════════════════════
  // !copilot — IA nativa do bot (ai.chat)
  // ══════════════════════════════════════════════════════════════════
  registerCase(['copilot', 'gpt5', 'microsoft-ai'], async ({ m, sock, ctx, text, prefix, react }) => {
    if (!text) return m.reply(
      `💡 *Copilot GPT-5*\n\n` +
      `Uso: *${prefix}copilot* <pergunta>\nEx: *${prefix}copilot* Qual a capital do Brasil?`
    );

    react('👀');
    try {
      const ai = require('../ai');
      const resp = await ai.chat(text, 'Responde como um assistente GPT útil, directo e em português.');
      await sock.sendMessage(ctx.remoteJid, { text: String(resp) }, { quoted: m.msg });
      react('✅');
    } catch (e) {
      console.error('[COPILOT]', e?.message);
      react('💔');
      m.reply('❌ Erro ao consultar o Copilot.');
    }
  });

  // ══════════════════════════════════════════════════════════════════
  // !ytfhd — Download YouTube MP4 FHD via ytdl.js
  // ══════════════════════════════════════════════════════════════════
  registerCase(['ytfhd'], async ({ m, sock, ctx, text, args, prefix, react }) => {
    const url = text?.trim() || args[0];
    if (!url || !/^https?:\/\//i.test(url)) return m.reply(
      `🎬 Uso: *${prefix}ytplay4* <url YouTube>\nEx: *${prefix}ytplay4* https://youtu.be/TxfFHeQkb7k`
    );

    await m.reply('⏳ Baixando o teu vídeo...');
    try {
      const ytdl = require('../ytdl');
      const r = await ytdl.getVideo(url, '1080');
      if (!r?.buffer) throw new Error('vídeo vazio');
      await sock.sendMessage(ctx.remoteJid, {
        video:     r.buffer,
        mimetype:  'video/mp4',
        caption:   `🎬 *${r.title || 'Vídeo'}*\n\n• *Duração:* ${r.duration || '?'}\n• *Qualidade:* ${r.quality || '1080p'}`,
        gifPlayback: false,
      }, { quoted: m.msg });
    } catch (e) {
      console.error('[YTPLAY4]', e?.message);
      m.reply('❌ Erro ao baixar o vídeo: ' + e.message?.slice(0, 80));
    }
  });

  // ══════════════════════════════════════════════════════════════════
  // !ttkstalk — descontinuado (SystemZone removido)
  // ══════════════════════════════════════════════════════════════════
  registerCase(['ttkstalk', 'tiktokstalk', 'tikstalk', 'stalktk'], async ({ m, sock, ctx, text, args, prefix, react }) => {
    const user = (text?.trim() || args[0] || '').replace('@', '');
    if (!user) return m.reply(`📱 Uso: *${prefix}ttkstalk* <usuario>\nEx: *${prefix}ttkstalk* neymar`);

    await m.reply('🔍 Consultando perfil TikTok...');
    try {
      return m.reply('❌ Recurso descontinuado — a API SystemZone foi removida. Usa .ttks para pesquisar vídeos de TikTok.');
    } catch (e) {
      console.error('[TTKSTALK]', e?.message);
      m.reply('❌ Erro ao consultar o perfil TikTok.');
    }
  });

  // ══════════════════════════════════════════════════════════════════
  // !addai — Adiciona Meta AI ao grupo (quando o WhatsApp o permite)
  // ══════════════════════════════════════════════════════════════════
  // Este é um bot-JID oficial, não um número normal. A elegibilidade para
  // grupos é definida pelo WhatsApp para cada conta/região/grupo; por isso
  // nunca declaramos sucesso só porque a chamada foi enviada ao servidor.
  const META_AI_JID = '867051314767696@bot';
  const metaAiIsMember = (meta) => (meta?.participants || []).some((p) => String(p?.id || p?.jid || '') === META_AI_JID);
  const addStatus = (result) => {
    const item = Array.isArray(result) ? result.find((x) => String(x?.jid || x?.id || '') === META_AI_JID) || result[0] : result;
    return String(item?.status || item?.code || '').trim();
  };

  registerCase(['addai', 'metaai', 'addmetaai'], async ({ m, sock, ctx, isOwner, isAdminFn }) => {
    if (!ctx.isGroup) return m.reply('👥 Só funciona em grupos.');
    const isAdm = isOwner || await isAdminFn();
    if (!isAdm) return m.reply('🚫 Só admins podem usar este comando.');

    try {
      const before = await sock.groupMetadata(ctx.remoteJid);
      if (metaAiIsMember(before)) return m.reply('✅ *Meta AI* já está neste grupo. Usa *@Meta AI* para falar com ela.');

      const result = await sock.groupParticipantsUpdate(ctx.remoteJid, [META_AI_JID], 'add');
      const status = addStatus(result);
      if (!/^20\d$/.test(status)) {
        throw new Error(status ? `WhatsApp recusou a adição (status ${status})` : 'WhatsApp não confirmou a adição');
      }

      // A confirmação por metadata evita o antigo falso positivo: antes o bot
      // dizia “adicionada” mesmo quando o WhatsApp rejeitava o bot-JID depois.
      const after = await sock.groupMetadata(ctx.remoteJid);
      if (!metaAiIsMember(after)) throw new Error('a Meta AI não apareceu nos participantes após a solicitação');
      return m.reply('✅ *Meta AI* foi adicionada e confirmada neste grupo!\n\nChama-a com *@Meta AI* nas mensagens.');
    } catch (e) {
      console.warn('[ADDAI]', e?.message);
      return m.reply(
        '⚠️ A Meta AI não pôde ser adicionada a este grupo.\n\n' +
        'Isto depende da elegibilidade que o próprio WhatsApp libera para a conta, região e grupo; não há como o bot forçar essa permissão. ' +
        'Confirma que o bot e quem executa são admins e tenta também pelo WhatsApp oficial: informações do grupo → adicionar participantes → Meta AI.\n\n' +
        `Detalhe: ${String(e?.message || 'recusado pelo WhatsApp').slice(0, 120)}`
      );
    }
  });

  // ══════════════════════════════════════════════════════════════════
  // !ytaudio — Download áudio YouTube via ytdl.js (complemento ao play)
  // ══════════════════════════════════════════════════════════════════
  registerCase(['ytaudio'], async ({ m, sock, ctx, text, args, prefix, react }) => {
    const url = text?.trim() || args[0];
    if (!url || !/^https?:\/\//i.test(url)) return m.reply(
      `🎵 Uso: *${prefix}ytaudio* <url YouTube>\nPara busca por nome usa: *${prefix}play* <nome>`
    );

    react('⏳');
    try {
      const ytdl = require('../ytdl');
      const r = await ytdl.getAudio(url, '128k');
      if (!r?.buffer) throw new Error('áudio vazio');
      await sock.sendMessage(ctx.remoteJid, {
        audio:    r.buffer,
        mimetype: 'audio/mpeg',
        ptt:      false,
      }, { quoted: m.msg });
      react('✅');
    } catch (e) {
      react('❌');
      m.reply('❌ Falha no download de áudio: ' + e.message?.slice(0, 80));
    }
  });
};
