/**
 * SOUND STICKER COMMANDS
 * ═══════════════════════════════════════════════════════════
 * Comandos para criar stickers com áudio
 * 
 * !soundsticker - Criar sound sticker de um vídeo
 * !stickercomsom - Alias
 * !sstickeraudio - Alias
 */

'use strict';

const soundSticker = require('../soundSticker');
const mediaHandler = require('../mediaHandler');

module.exports = function registerSoundStickerCases(registerCase) {

  registerCase(['soundsticker', 'stickercomsom', 'sstickeraudio', 'stickeraudio', 'soundstik'],
    async ({ sock, msg, ctx, args, prefix, reply, react }) => {
      
      react('🎵');

      try {
        // Verificar se respondeu a um vídeo ou se citou um vídeo
        const quoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
        const hasVideo = msg.message?.videoMessage || quoted?.videoMessage;

        if (!hasVideo) {
          return reply(`🎵 *SOUND STICKER*\n\n` +
            `Envia um *vídeo com áudio* ou responde a um vídeo com:\n` +
            `\`${prefix}soundsticker\`\n\n` +
            `*Como funciona:*\n` +
            `• O vídeo é convertido em sticker animado\n` +
            `• O áudio é embutido no sticker\n` +
            `• Quem tocar no sticker ouve o som\n` +
            `• Máximo 20 segundos de áudio\n` +
            `• Sticker < 500KB, áudio < 1MB`);
        }

        // Download do vídeo
        await reply('⏳ A converter vídeo para sound sticker...');

        const srcMsg = msg.message?.videoMessage ? msg : { message: quoted };
        const videoBuffer = await mediaHandler.downloadFromMessage(srcMsg);

        if (!videoBuffer || videoBuffer.length < 1000) {
          throw new Error('Não consegui baixar o vídeo');
        }

        // Converter para sound sticker
        const { sticker, audio, duration } = await soundSticker.videoToSoundSticker(videoBuffer, {
          maxDuration: 20,
          stickerSize: 512,
          audioBitrate: '64k',
        });

        // Enviar sound sticker
        await soundSticker.sendSoundSticker(sock, ctx.remoteJid, sticker, audio, {
          quoted: msg,
          caption: `🎵 Sound Sticker (${duration.toFixed(1)}s)\nToque no sticker para ouvir o som!`
        });

        react('✅');

      } catch (e) {
        console.error('[SoundSticker]', e);
        react('❌');
        return reply(`❌ Erro ao criar sound sticker:\n${e.message}`);
      }
    }
  );

  // Info sobre sound stickers
  registerCase(['soundstickerinfo', 'sstickinfo'],
    async ({ sock, msg, ctx, prefix, reply }) => {
      const p = prefix || '!';
      return reply(
        `🎵 *SOUND STICKERS - INFORMAÇÃO*\n\n` +
        `*O que são?*\n` +
        `Stickers com áudio embutido. Quem tocar no sticker ouve o som.\n\n` +
        `*Limites:*\n` +
        `• Duração máxima: 20 segundos\n` +
        `• Sticker: < 500KB (WebP animado 512x512)\n` +
        `• Áudio: < 1MB (Ogg/Opus)\n` +
        `• Áudio toca em loop 3 vezes\n\n` +
        `*Requisitos:*\n` +
        `• WhatsApp atualizado (beta 2.26.47+)\n` +
        `• Clientes antigos veem só o sticker (sem som)\n\n` +
        `*Comandos:*\n` +
        `• \`${p}soundsticker\` - Responde a um vídeo\n` +
        `• \`${p}stickercomsom\` - Alias\n\n` +
        `*Como criar:*\n` +
        `1. Envia ou responde a um vídeo com som\n` +
        `2. Usa o comando\n` +
        `3. O bot converte e envia o sound sticker`
      );
    }
  );
};
