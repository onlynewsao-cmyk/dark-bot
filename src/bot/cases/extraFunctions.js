/**
 * FUNÇÕES EXTRAS — integração v13.28
 * ═══════════════════════════════════════════════════════════
 * Adaptado dos ficheiros enviados pelo Dono:
 *   brat-bratvid.js      → !bratvid (brat animado via zone.api.br)
 *   spam-ngl.js          → !spamngl (envios NGL, tecto 50)
 *   paises.js            → !ddi (país por código telefónico)
 *   react.js             → !addfig + !figreact (reação com figurinha/emoji)
 *     (renomeado de !react — o nome react/reagir pertence à votação)
 *
 * NOTAS DE INTEGRAÇÃO:
 *  - !brat já existe localmente em stickers2.js (sharp) — só o bratvid é novo;
 *  - o gatilho sem prefixo "ok 10" do react.js NÃO foi integrado (exigiria
 *    alterar o commandHandler); usar !figreact;
 *  - criar-wallpaper-oled.js NÃO foi integrado (falta plugins/oled.js);
 *  - zone.api.br é a API já usada por fdc/grok/nano-banana (não é SystemZone).
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const axios = require('axios');
const { proto, generateWAMessageFromContent, normalizeMessageContent } = require('@whiskeysockets/baileys');
const { getPais } = require('../data/paises');

const FIGURINHA = path.join(__dirname, '..', '..', '..', 'data', 'figurinha.json');
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

// ── contexto da mensagem citada (reacção) ──
function acharContexto(message) {
  const conteudo = normalizeMessageContent(message);
  for (const v of Object.values(conteudo || {})) {
    if (v && typeof v === 'object' && v.contextInfo?.stanzaId) return v.contextInfo;
  }
  return null;
}

// ── envia a figurinha salva como reacção na mensagem marcada ──
async function enviarFigurinha({ sock, from, ctx, isGroup, qtd }) {
  const meuId = String(sock.user?.id || '').split('@')[0].split(':')[0];
  const d = JSON.parse(fs.readFileSync(FIGURINHA, 'utf8'));
  const figurinha = {
    url: d.url,
    directPath: d.directPath,
    mimetype: d.mimetype,
    fileSha256: Buffer.from(d.fileSha256, 'base64'),
    fileEncSha256: Buffer.from(d.fileEncSha256, 'base64'),
    mediaKey: Buffer.from(d.mediaKey, 'base64'),
    fileLength: d.fileLength,
    mediaKeyTimestamp: d.mediaKeyTimestamp,
    height: d.height,
    width: d.width,
    isAnimated: d.isAnimated,
    stickerSentTs: Date.now(),
  };

  const tipo = proto?.MessageAssociation?.AssociationType?.STICKER_ANNOTATION;
  if (tipo === undefined) throw new Error('Baileys sem suporte a reação com figurinha');

  const autor = String(ctx.participant || '').split('@')[0].split(':')[0];
  const alvo = {
    remoteJid: from,
    id: ctx.stanzaId,
    fromMe: autor === meuId,
    ...(isGroup && ctx.participant ? { participant: ctx.participant } : {}),
  };

  for (let i = 0; i < qtd; i++) {
    const conteudo = proto.Message.fromObject({
      messageContextInfo: {
        messageSecret: crypto.randomBytes(32),
        messageAssociation: { associationType: tipo, parentMessageKey: alvo },
      },
      associatedChildMessage: { message: { stickerMessage: figurinha } },
    });

    const m = generateWAMessageFromContent(from, conteudo, { userJid: sock.user?.id || '' });
    await sock.relayMessage(from, m.message, {
      messageId: m.key.id,
      additionalAttributes: { type: 'text' },
    });
    if (i < qtd - 1) await esperar(1500 + Math.random() * 1500);
  }
}

module.exports = function registerExtraFunctions(registerCase) {

  // ═══ !bratvid — brat ANIMADO via zone.api.br (o !brat local já existe) ═══
  registerCase(['bratvid', 'bratanim', 'bratanimado'], async ({ sock, msg, ctx, args, reply, react }) => {
    const text = args.join(' ').trim();
    if (!text) return reply('🎬 Uso: !bratvid <texto>\n(Para o brat estático usa !brat)');
    react('⏳');
    try {
      const apiUrl = `https://zone.api.br/api/brat?text=${encodeURIComponent(text)}&animado=true`;
      const { data } = await axios.get(apiUrl, { timeout: 30000 });
      const mediaUrl = data?.imagem || data?.video || data?.url || data?.result?.imagem || data?.result?.url;
      if (!data?.status || !mediaUrl) throw new Error('a API não devolveu a mídia');
      const { data: buf } = await axios.get(mediaUrl, { responseType: 'arraybuffer', timeout: 45000 });
      const mediaBuf = Buffer.from(buf);
      if (!mediaBuf.length) throw new Error('mídia vazia');
      // stickerMaker detecta mp4/gif/webp e converte para webp animado
      const stk = await require('../stickerMaker').create(mediaBuf, {
        botName: require('../../config').bot.name,
        userName: ctx.pushName || '',
        packName: 'brat', authorName: ctx.pushName || 'DARK BOT',
      });
      await require('../stickerPack').sendStickerWithPackLink(sock, ctx.remoteJid, stk, { quoted: msg });
      react('✅');
    } catch (e) {
      console.error('[bratvid]', e.message?.slice(0, 100));
      react('❌');
      return reply('❌ Erro ao gerar o brat animado: ' + (e.message || '').slice(0, 80));
    }
  });

  // ═══ !spamngl — envios para link NGL (tecto 50, como no original) ═══
  registerCase(['spamngl', 'nglspam'], async ({ sock, msg, ctx, args, text, prefix, reply, react }) => {
    const partes = String(text || args.join(' ')).split('|').map((v) => v.trim());
    const linkRaw = partes[0] || '';
    const qtdRaw = partes[1] || '';
    const mensagem = partes.slice(2).join('|').trim();
    if (!linkRaw || !qtdRaw || !mensagem) {
      return reply(
        `Use assim:\n*${prefix}spamngl https://ngl.link/pessoa | quantia | mensagem*\n\n` +
        `Exemplo:\n*${prefix}spamngl https://ngl.link/user | 20 | oii*`
      );
    }
    let linkNormalizado = linkRaw;
    if (!/^https?:\/\//i.test(linkNormalizado)) {
      linkNormalizado = `https://${linkNormalizado.replace(/^@/, '')}`;
      if (!linkNormalizado.includes('ngl.link/')) {
        linkNormalizado = `https://ngl.link/${linkRaw.replace(/^@/, '')}`;
      }
    }
    if (!/ngl\.link\/[^\s/?#]+/i.test(linkNormalizado)) {
      return reply('❌ Link inválido! Informe um link do NGL válido, ex: https://ngl.link/pessoa');
    }
    const qtdNum = parseInt(qtdRaw, 10);
    if (isNaN(qtdNum) || qtdNum < 1) {
      return reply('❌ A quantidade precisa ser um número maior que 0 (máximo 50).');
    }
    const qtdFinal = Math.min(50, qtdNum);
    react('⏳');
    try {
      const { data } = await axios.get(
        `https://zone.api.br/api/v1/spamngl?link=${encodeURIComponent(linkNormalizado)}&qtd=${qtdFinal}&msg=${encodeURIComponent(mensagem)}`,
        { timeout: 60000 }
      );
      if (!data?.status) {
        react('❌');
        return reply(`❌ Falha ao enviar NGL: ${data?.error || data?.resultado || 'Erro na API.'}`);
      }
      const enviadas = data?.detalhes?.enviadas ?? qtdFinal;
      const erros = data?.detalhes?.erros ?? 0;
      const total = data?.detalhes?.total ?? qtdFinal;
      const resumo = data?.resultado || `✅ ${enviadas} de ${total} mensagens enviadas.`;
      react('✅');
      return reply(`${resumo}\n📊 Enviadas: ${enviadas}/${total} | Erros: ${erros}`);
    } catch (e) {
      const errorMsg = e.response?.data?.message || e.response?.data?.error || e.message || String(e);
      react('❌');
      return reply('❌ Erro no NGL: ' + String(errorMsg).slice(0, 120));
    }
  });

  // ═══ !ddi — país por código telefónico (dados do paises.js) ═══
  registerCase(['ddi', 'paiscode', 'codigopais'], async ({ args, text, reply }) => {
    const raw = String(text || args.join(' ')).trim();
    if (!raw) {
      return reply(
        '🌍 *PAÍSES POR CÓDIGO DDI*\n\n' +
        'Uso: !ddi <código>\n' +
        'Ex: !ddi 244 → 🇦🇴 Angola\n' +
        'Ex: !ddi 24491234567 → detecta pelo número completo\n\n' +
        '📌 Principais: 244 Angola · 255 Tanzânia · 351 Portugal · 55 Brasil · 1 EUA · 44 Reino Unido'
      );
    }
    const codigo = raw.replace(/\D/g, '');
    const pais = getPais(codigo);
    reply(`🌍 *${raw}* → ${pais}`);
  });

  // ═══ !addfig — guarda a figurinha citada para usar em !figreact ═══
  registerCase(['addfig', 'savefig', 'guardarfig'], async ({ sock, msg, ctx, reply, react, isOwner }) => {
    if (!isOwner) return reply('🚫 Só o dono pode guardar a figurinha de reação.');
    const ctxInfo = acharContexto(msg.message);
    const st = ctxInfo?.quotedMessage?.stickerMessage;
    if (!st) return reply('📌 Responde a uma *figurinha* com !addfig para guardá-la.');
    try {
      const registro = {
        url: st.url,
        directPath: st.directPath,
        mimetype: st.mimetype || 'image/webp',
        fileSha256: Buffer.from(st.fileSha256 || '').toString('base64'),
        fileEncSha256: Buffer.from(st.fileEncSha256 || '').toString('base64'),
        mediaKey: Buffer.from(st.mediaKey || '').toString('base64'),
        fileLength: Number(st.fileLength) || 0,
        mediaKeyTimestamp: Number(st.mediaKeyTimestamp) || Math.floor(Date.now() / 1000),
        height: Number(st.height) || 512,
        width: Number(st.width) || 512,
        isAnimated: !!st.isAnimated,
        guardadaEm: Date.now(),
      };
      if (!registro.url || !registro.mediaKey) throw new Error('figurinha sem chaves de mídia');
      fs.mkdirSync(path.dirname(FIGURINHA), { recursive: true });
      fs.writeFileSync(FIGURINHA, JSON.stringify(registro, null, 2));
      react('✅');
      return reply('🖼️ Figurinha guardada! Agora marca uma mensagem e usa *!figreact* (ou *!figreact 5*).');
    } catch (e) {
      react('❌');
      return reply('❌ Não consegui guardar: ' + e.message?.slice(0, 80));
    }
  });

  // ═══ !figreact — reação com emoji ou com a figurinha guardada (dono) ═══
  registerCase(['figreact', 'reactfig', 'reacaostk'], async ({ sock, msg, ctx, args, reply, isOwner }) => {
    if (!isOwner) return reply('🚫 Só o dono pode usar !figreact.');
    const contexto = acharContexto(msg.message);
    const meuId = String(sock.user?.id || '').split('@')[0].split(':')[0];
    const isGroup = String(ctx.remoteJid || '').endsWith('@g.us');

    // ── reação com emoji ──
    if (args[0] && /\p{Extended_Pictographic}/u.test(args[0])) {
      let chave = msg.key;
      if (contexto?.stanzaId) {
        const autor = String(contexto.participant || '').split('@')[0].split(':')[0];
        chave = {
          remoteJid: ctx.remoteJid,
          id: contexto.stanzaId,
          fromMe: autor === meuId,
          ...(isGroup && contexto.participant ? { participant: contexto.participant } : {}),
        };
      }
      return sock.sendMessage(ctx.remoteJid, { react: { text: args[0], key: chave } });
    }

    // ── reação com figurinha guardada ──
    if (!fs.existsSync(FIGURINHA)) return reply('🖼️ Nenhuma figurinha guardada. Marca uma e usa *!addfig*');
    if (!contexto?.stanzaId) return reply('📌 Marca a mensagem e usa *!figreact 1*');

    let qtd = parseInt(args.find((a) => /^\d+$/.test(a)) || '1', 10);
    if (!qtd || qtd < 1) qtd = 1;
    qtd = Math.min(qtd, 10);

    try {
      await enviarFigurinha({ sock, from: ctx.remoteJid, ctx: contexto, isGroup, qtd });
    } catch (e) {
      console.error('[react]', e.message?.slice(0, 100));
      return reply('❌ Essa versão da Baileys não suporta reação com figurinha.');
    }
    await sock.sendMessage(ctx.remoteJid, { react: { text: '✅', key: msg.key } }).catch(() => {});
  });
};
