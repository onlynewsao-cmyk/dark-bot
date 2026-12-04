/**
 * Sticker Profile - Configuração por grupo para metadados de stickers
 * 
 * Permite configurar:
 * - Nome do pack
 * - Nome do autor (com título: Dono, Lord, Rei, Imperador, etc.)
 * - Tipo de fonte (bold, italic, fancy, doubleStruck, etc.)
 * - Formato de exibição no WhatsApp
 */

'use strict';

const GroupSettings = require('../database/models/GroupSettings');

// Títulos predefinidos
const TITLE_MAP = {
  // Português
  'dono': 'Dono',
  'dona': 'Dona',
  'lord': 'Lord',
  'rei': 'Rei',
  'rainha': 'Rainha',
  'imperador': 'Imperador',
  'imperatriz': 'Imperatriz',
  'chefe': 'Chefe',
  'chefa': 'Chefa',
  'mestre': 'Mestre',
  'mestra': 'Mestra',
  'capitão': 'Capitão',
  'capitao': 'Capitão',
  'capitã': 'Capitã',
  'general': 'General',
  'almirante': 'Almirante',
  'presidente': 'Presidente',
  'ceo': 'CEO',
  'fundador': 'Fundador',
  'fundadora': 'Fundadora',
  'admin': 'Admin',
  'boss': 'Boss',
  'leader': 'Leader',
  'líder': 'Leader',
  'lider': 'Leader',
  // Inglês
  'owner': 'Owner',
  'king': 'King',
  'queen': 'Queen',
  'emperor': 'Emperor',
  'empress': 'Empress',
  'chief': 'Chief',
  'master': 'Master',
  'captain': 'Captain',
  // Personalizado
  'custom': 'custom',
  'none': '',
  'nenhum': ''
};

// Formatos de exibição
const DISPLAY_FORMATS = {
  // Formato 1: Título Nome
  'title_name': (title, name) => title && name ? `${title} ${name}` : name || title,
  
  // Formato 2: Nome | Título
  'name_title': (title, name) => title && name ? `${name} | ${title}` : name || title,
  
  // Formato 3: Nome (Título)
  'name_title_paren': (title, name) => title && name ? `${name} (${title})` : name || title,
  
  // Formato 4: Só Nome
  'name_only': (title, name) => name,
  
  // Formato 5: Só Título
  'title_only': (title, name) => title,
  
  // Formato 6: Nome • Título
  'name_bullet_title': (title, name) => title && name ? `${name} • ${title}` : name || title,
  
  // Formato 7: Título - Nome
  'title_dash_name': (title, name) => title && name ? `${title} - ${name}` : name || title,
  
  // Formato 8: 🌟 Nome (Título)
  'emoji_name_title': (title, name) => {
    const emoji = title && /rei|rainha|imperador|imperatriz|king|queen/i.test(title) ? '👑' :
                  title && /lord|boss|chefe|chief/i.test(title) ? '⭐' :
                  title && /mestre|master/i.test(title) ? '🎯' :
                  title && /capitão|captain|almirante/i.test(title) ? '⚓' : '✨';
    return title && name ? `${emoji} ${name} (${title})` : name || title;
  }
};

/**
 * Obter configuração de sticker para um grupo
 */
async function getStickerProfile(groupJid) {
  if (!groupJid) return null;
  
  try {
    const settings = await GroupSettings.findOne({ groupJid }).lean();
    if (!settings || !settings.stickerProfile) {
      // Retornar perfil padrão
      return {
        authorName: '',
        authorTitle: '',
        authorTitleCustom: '',
        authorFont: 'normal',
        packName: '',
        packFont: 'normal',
        displayFormat: 'title_name',
        showBotName: true,
        botFont: 'bold'
      };
    }
    return settings.stickerProfile;
  } catch (err) {
    console.error('[StickerProfile] Erro ao obter perfil:', err.message);
    return null;
  }
}

/**
 * Atualizar configuração de sticker para um grupo
 */
async function updateStickerProfile(groupJid, updates) {
  if (!groupJid || !updates) return false;
  
  try {
    const settings = await GroupSettings.findOneAndUpdate(
      { groupJid },
      { $set: { stickerProfile: updates } },
      { upsert: true, new: true }
    );
    return !!settings;
  } catch (err) {
    console.error('[StickerProfile] Erro ao atualizar perfil:', err.message);
    return false;
  }
}

/**
 * Obter título formatado
 */
function getFormattedTitle(profile) {
  if (!profile || !profile.authorTitle) return '';
  
  const title = profile.authorTitle === 'custom' 
    ? (profile.authorTitleCustom || '')
    : (TITLE_MAP[profile.authorTitle.toLowerCase()] || profile.authorTitle);
  
  return title;
}

/**
 * Obter nome do autor completo (título + nome)
 */
function getFullAuthorName(profile) {
  if (!profile) return '';
  
  const title = getFormattedTitle(profile);
  const name = profile.authorName || '';
  
  if (!title && !name) return '';
  if (!title) return name;
  if (!name) return title;
  
  // Aplicar formato de exibição
  const format = profile.displayFormat || 'title_name';
  const formatter = DISPLAY_FORMATS[format] || DISPLAY_FORMATS.title_name;
  
  return formatter(title, name);
}

/**
 * Obter nome do pack
 */
function getPackName(profile) {
  if (!profile || !profile.packName) return '';
  return profile.packName;
}

/**
 * Validar título
 */
function isValidTitle(title) {
  if (!title) return false;
  const normalized = title.toLowerCase().trim();
  return normalized in TITLE_MAP || normalized === 'custom';
}

/**
 * Lista de títulos disponíveis
 */
function getAvailableTitles() {
  const titles = Object.entries(TITLE_MAP)
    .filter(([key, value]) => key !== 'custom' && key !== 'none' && key !== 'nenhum')
    .map(([key, value]) => ({ key, value }));
  
  // Remover duplicatas
  const unique = [];
  const seen = new Set();
  for (const item of titles) {
    if (!seen.has(item.value)) {
      seen.add(item.value);
      unique.push(item);
    }
  }
  
  return unique;
}

/**
 * Lista de formatos de exibição
 */
function getAvailableFormats() {
  return Object.keys(DISPLAY_FORMATS).map(key => ({
    key,
    example: DISPLAY_FORMATS[key]('Rei', 'Dark Net')
  }));
}

/**
 * Lista de fontes disponíveis
 */
function getAvailableFonts() {
  return [
    { key: 'normal', name: 'Normal', example: 'Normal' },
    { key: 'bold', name: 'Bold', example: '𝗕𝗼𝗹𝗱' },
    { key: 'italic', name: 'Italic', example: '𝘐𝑡𝑎𝑙𝑖𝑐' },
    { key: 'boldItalic', name: 'Bold Italic', example: '𝘽𝙤𝙡𝙙 𝙄𝙩𝙖𝙡𝙞𝙘' },
    { key: 'sans', name: 'Sans Serif', example: '𝖲𝖺𝗇𝗌' },
    { key: 'sansBold', name: 'Sans Bold', example: '𝗦𝗮𝗻𝘀 𝗕𝗼𝗹𝗱' },
    { key: 'fancy', name: 'Fancy', example: '𝔉𝔞𝔫𝔠𝔶' },
    { key: 'doubleStruck', name: 'Double Struck', example: '𝔻𝕠𝕦𝕓𝕝𝕖' }
  ];
}

module.exports = {
  getStickerProfile,
  updateStickerProfile,
  getFormattedTitle,
  getFullAuthorName,
  getPackName,
  isValidTitle,
  getAvailableTitles,
  getAvailableFormats,
  getAvailableFonts,
  TITLE_MAP,
  DISPLAY_FORMATS
};
