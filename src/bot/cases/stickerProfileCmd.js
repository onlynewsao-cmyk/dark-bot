/**
 * Comandos de configuração de perfil de stickers
 * 
 * !stickersetup - Configuração completa do perfil de stickers
 * !stickertitulo - Definir título (dono, lord, rei, etc.)
 * !stickernome - Definir nome do autor
 * !stickerpack - Definir nome do pack
 * !stickerfonte - Escolher tipo de fonte
 * !stickerformato - Formato de exibição
 * !stickerinfo - Ver configuração atual
 */

'use strict';

const stickerProfile = require('../stickerProfile');
const GroupSettings = require('../../database/models/GroupSettings');

module.exports = function registerStickerProfileCases(registerCase) {

  // !stickersetup - Configuração completa
  registerCase(['stickersetup', 'stickermenu', 'configsticker'],
    async ({ sock, msg, ctx, args, prefix, isOwner, isAdmin, reply }) => {
      if (!ctx.isGroup) return reply('❌ Apenas em grupos');
      
      const isAdm = isOwner || await isAdmin(ctx.remoteJid, ctx.senderJid);
      if (!isAdm) return reply('❌ Apenas admins podem configurar');
      
      const profile = await stickerProfile.getStickerProfile(ctx.remoteJid);
      
      let response = '╭━━━〔 🎨 CONFIGURAÇÃO DE STICKERS 〕━━━╮\n';
      response += '┃\n';
      response += `┃ 👤 *Nome do Autor:* ${profile.authorName || 'Não definido'}\n`;
      response += `┃ 👑 *Título:* ${stickerProfile.getFormattedTitle(profile) || 'Não definido'}\n`;
      response += `┃ ✏️ *Fonte do Autor:* ${profile.authorFont}\n`;
      response += '┃\n';
      response += `┃ 📦 *Nome do Pack:* ${profile.packName || 'Dark Net Ao'}\n`;
      response += `┃ ✏️ *Fonte do Pack:* ${profile.packFont}\n`;
      response += '┃\n';
      response += `┃ 🤖 *Mostrar nome do bot:* ${profile.showBotName ? 'Sim' : 'Não'}\n`;
      response += `┃ ✏️ *Fonte do bot:* ${profile.botFont}\n`;
      response += `┃ 📋 *Formato:* ${profile.displayFormat}\n`;
      response += '┃\n';
      response += '╰━━━━━━━━━━━━━━━━━━━━━━━╯\n\n';
      response += '*COMANDOS:*\n';
      response += `• \`${prefix}stickertitulo\` - Definir título\n`;
      response += `• \`${prefix}stickernome\` - Definir nome\n`;
      response += `• \`${prefix}stickerpack\` - Definir pack\n`;
      response += `• \`${prefix}stickerfonte\` - Escolher fonte\n`;
      response += `• \`${prefix}stickerformato\` - Formato de exibição\n`;
      response += `• \`${prefix}stickerbot\` - Mostrar/ocultar bot\n`;
      
      return reply(response);
    }
  );

  // !stickertitulo - Definir título
  registerCase(['stickertitulo', 'stickertitle', 'stickertitle'],
    async ({ sock, msg, ctx, args, prefix, isOwner, isAdmin, reply }) => {
      if (!ctx.isGroup) return reply('❌ Apenas em grupos');
      
      const isAdm = isOwner || await isAdmin(ctx.remoteJid, ctx.senderJid);
      if (!isAdm) return reply('❌ Apenas admins podem configurar');
      
      const profile = await stickerProfile.getStickerProfile(ctx.remoteJid);
      
      // Se não houve argumentos, mostrar lista
      if (!args[0]) {
        let response = '╭━━━〔 👑 TÍTULOS DISPONÍVEIS 〕━━━╮\n\n';
        const titles = stickerProfile.getAvailableTitles();
        
        titles.forEach((item, idx) => {
          response += `${idx + 1}. ${item.value}\n`;
        });
        
        response += '\n';
        response += `*OU* digite \`custom\` para título personalizado\n\n`;
        response += '*Exemplos:*\n';
        response += `• \`${prefix}stickertitulo lord\`\n`;
        response += `• \`${prefix}stickertitulo rei\`\n`;
        response += `• \`${prefix}stickertitulo custom\`\n`;
        response += `• \`${prefix}stickertitulo none\` - Remover título\n`;
        
        return reply(response);
      }
      
      const input = args.join(' ').toLowerCase().trim();
      
      if (input === 'custom') {
        // Título personalizado - pedir ao utilizador
        await reply('📝 Envie o título personalizado (máx 30 caracteres):');
        
        // Guardar estado para esperar resposta
        const waitReply = async (m) => {
          if (m.key.remoteJid !== ctx.remoteJid) return;
          if (m.key.participant !== ctx.senderJid) return;
          
          const text = m.message?.conversation || m.message?.extendedTextMessage?.text || '';
          if (!text) return;
          
          if (text.length > 30) {
            await reply('❌ Título muito longo (máx 30 caracteres)');
            return;
          }
          
          profile.authorTitle = 'custom';
          profile.authorTitleCustom = text;
          await stickerProfile.updateStickerProfile(ctx.remoteJid, profile);
          
          await reply(`✅ Título personalizado definido: *${text}*`);
        };
        
        // Adicionar listener temporário
        sock._stickerTitleWaiters = sock._stickerTitleWaiters || new Map();
        sock._stickerTitleWaiters.set(ctx.remoteJid + ':' + ctx.senderJid, waitReply);
        setTimeout(() => sock._stickerTitleWaiters.delete(ctx.remoteJid + ':' + ctx.senderJid), 60000);
        
        return;
      }
      
      if (input === 'none' || input === 'nenhum') {
        profile.authorTitle = '';
        profile.authorTitleCustom = '';
        await stickerProfile.updateStickerProfile(ctx.remoteJid, profile);
        return reply('✅ Título removido');
      }
      
      if (!stickerProfile.isValidTitle(input)) {
        return reply(`❌ Título inválido. Use \`${prefix}stickertitulo\` para ver a lista`);
      }
      
      profile.authorTitle = input;
      profile.authorTitleCustom = '';
      await stickerProfile.updateStickerProfile(ctx.remoteJid, profile);
      
      const formattedTitle = stickerProfile.getFormattedTitle(profile);
      return reply(`✅ Título definido: *${formattedTitle}*`);
    }
  );

  // !stickernome - Definir nome
  registerCase(['stickernome', 'stickername', 'stickerauthor'],
    async ({ sock, msg, ctx, args, prefix, isOwner, isAdmin, reply }) => {
      if (!ctx.isGroup) return reply('❌ Apenas em grupos');
      
      const isAdm = isOwner || await isAdmin(ctx.remoteJid, ctx.senderJid);
      if (!isAdm) return reply('❌ Apenas admins podem configurar');
      
      if (!args[0]) {
        return reply(`*Uso:* \`${prefix}stickernome <nome>\`\n\n*Exemplo:* \`${prefix}stickernome Dark Net\``);
      }
      
      const name = args.join(' ').trim();
      if (name.length > 50) {
        return reply('❌ Nome muito longo (máx 50 caracteres)');
      }
      
      const profile = await stickerProfile.getStickerProfile(ctx.remoteJid);
      profile.authorName = name;
      await stickerProfile.updateStickerProfile(ctx.remoteJid, profile);
      
      return reply(`✅ Nome definido: *${name}*`);
    }
  );

  // !stickerpack - Definir pack
  registerCase(['stickerpack', 'stickerpackname'],
    async ({ sock, msg, ctx, args, prefix, isOwner, isAdmin, reply }) => {
      if (!ctx.isGroup) return reply('❌ Apenas em grupos');
      
      const isAdm = isOwner || await isAdmin(ctx.remoteJid, ctx.senderJid);
      if (!isAdm) return reply('❌ Apenas admins podem configurar');
      
      if (!args[0]) {
        return reply(`*Uso:* \`${prefix}stickerpack <nome>\`\n\n*Exemplo:* \`${prefix}stickerpack Dark Net Ao\``);
      }
      
      const name = args.join(' ').trim();
      if (name.length > 50) {
        return reply('❌ Nome muito longo (máx 50 caracteres)');
      }
      
      const profile = await stickerProfile.getStickerProfile(ctx.remoteJid);
      profile.packName = name;
      await stickerProfile.updateStickerProfile(ctx.remoteJid, profile);
      
      return reply(`✅ Pack definido: *${name}*`);
    }
  );

  // !stickerfonte - Escolher fonte
  registerCase(['stickerfonte', 'stickerfont'],
    async ({ sock, msg, ctx, args, prefix, isOwner, isAdmin, reply }) => {
      if (!ctx.isGroup) return reply('❌ Apenas em grupos');
      
      const isAdm = isOwner || await isAdmin(ctx.remoteJid, ctx.senderJid);
      if (!isAdm) return reply('❌ Apenas admins podem configurar');
      
      const fonts = stickerProfile.getAvailableFonts();
      
      if (!args[0]) {
        let response = '╭━━━〔 ✏️ FONTES DISPONÍVEIS 〕━━━╮\n\n';
        
        fonts.forEach((font, idx) => {
          response += `${idx + 1}. *${font.name}*\n`;
          response += `   Exemplo: ${font.example}\n\n`;
        });
        
        response += '*Alvo:*\n';
        response += `• \`author\` - Fonte do nome do autor\n`;
        response += `• \`pack\` - Fonte do nome do pack\n`;
        response += `• \`bot\` - Fonte do nome do bot\n\n`;
        response += '*Uso:* `!stickerfonte <alvo> <nome_da_fonte>`\n';
        response += '*Exemplo:* `!stickerfonte author bold`';
        
        return reply(response);
      }
      
      const target = args[0].toLowerCase();
      const fontName = args[1]?.toLowerCase() || 'normal';
      
      if (!['author', 'pack', 'bot'].includes(target)) {
        return reply('❌ Alvo inválido. Use: author, pack ou bot');
      }
      
      if (!fonts.find(f => f.key === fontName)) {
        return reply('❌ Fonte inválida. Use `!stickerfonte` para ver a lista');
      }
      
      const profile = await stickerProfile.getStickerProfile(ctx.remoteJid);
      
      if (target === 'author') profile.authorFont = fontName;
      else if (target === 'pack') profile.packFont = fontName;
      else if (target === 'bot') profile.botFont = fontName;
      
      await stickerProfile.updateStickerProfile(ctx.remoteJid, profile);
      
      const fontExample = fonts.find(f => f.key === fontName).example;
      return reply(`✅ Fonte ${target} definida: *${fontExample}*`);
    }
  );

  // !stickerformato - Formato de exibição
  registerCase(['stickerformato', 'stickerformat'],
    async ({ sock, msg, ctx, args, prefix, isOwner, isAdmin, reply }) => {
      if (!ctx.isGroup) return reply('❌ Apenas em grupos');
      
      const isAdm = isOwner || await isAdmin(ctx.remoteJid, ctx.senderJid);
      if (!isAdm) return reply('❌ Apenas admins podem configurar');
      
      const formats = stickerProfile.getAvailableFormats();
      
      if (!args[0]) {
        let response = '╭━━━〔 📋 FORMATOS DE EXIBIÇÃO 〕━━━╮\n\n';
        
        formats.forEach((format, idx) => {
          response += `${idx + 1}. *${format.key}*\n`;
          response += `   Exemplo: ${format.example}\n\n`;
        });
        
        response += '*Uso:* `!stickerformato <formato>`\n';
        response += '*Exemplo:* `!stickerformato emoji_name_title`';
        
        return reply(response);
      }
      
      const format = args[0].toLowerCase();
      
      if (!formats.find(f => f.key === format)) {
        return reply('❌ Formato inválido. Use `!stickerformato` para ver a lista');
      }
      
      const profile = await stickerProfile.getStickerProfile(ctx.remoteJid);
      profile.displayFormat = format;
      await stickerProfile.updateStickerProfile(ctx.remoteJid, profile);
      
      const example = formats.find(f => f.key === format).example;
      return reply(`✅ Formato definido: *${example}*`);
    }
  );

  // !stickerbot - Mostrar/ocultar bot
  registerCase(['stickerbot', 'stickerbotname'],
    async ({ sock, msg, ctx, args, prefix, isOwner, isAdmin, reply }) => {
      if (!ctx.isGroup) return reply('❌ Apenas em grupos');
      
      const isAdm = isOwner || await isAdmin(ctx.remoteJid, ctx.senderJid);
      if (!isAdm) return reply('❌ Apenas admins podem configurar');
      
      const profile = await stickerProfile.getStickerProfile(ctx.remoteJid);
      
      if (!args[0]) {
        return reply(`*Uso:* \`${prefix}stickerbot <on|off>\`\n\n*Atual:* ${profile.showBotName ? 'ON' : 'OFF'}`);
      }
      
      const value = args[0].toLowerCase();
      
      if (value === 'on' || value === 'true' || value === '1') {
        profile.showBotName = true;
      } else if (value === 'off' || value === 'false' || value === '0') {
        profile.showBotName = false;
      } else {
        return reply('❌ Use on ou off');
      }
      
      await stickerProfile.updateStickerProfile(ctx.remoteJid, profile);
      
      return reply(`✅ Nome do bot: *${profile.showBotName ? 'ON' : 'OFF'}*`);
    }
  );
};
