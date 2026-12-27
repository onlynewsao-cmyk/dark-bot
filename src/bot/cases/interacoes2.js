/**
 * DARK BOT v9.25 — INTERAÇÕES, RELACIONAMENTOS, CLÃS, PETS & REPUTAÇÃO
 * Todos os comandos com GIF MP4 real (gifHelper multi-fonte), menções,
 * Aura/XP e persistência real no MongoDB (Economy / BotConfig / User).
 *
 * Nota de arquitetura: `casar`, `adotar`, `familia` e `expulsar` NÃO são
 * registados aqui para nunca sobrepor `src/bot/packages/family.js` (MongoDB + GIF).
 */
'use strict';

const config = require('../../config');
const { sendWithGif } = require('../gifHelper');
const canonicalInteractions = require('../packages/interactions');
const familyPkg = require('../packages/family');
const Economy = require('../../database/models/Economy');
const BotConfig = require('../../database/models/BotConfig');

const R = (a, b) => Math.floor(Math.random() * (b - a + 1)) + a;
const P = a => a[Math.floor(Math.random() * a.length)];

// ── Helpers de menção / alvo / barra visual ──
function getMentions(msg) {
  return msg?.message?.extendedTextMessage?.contextInfo?.mentionedJid || [];
}
function numFromJid(jid = '') {
  return String(jid || '').split('@')[0].split(':')[0].replace(/\D/g, '');
}
function resolveTarget(msg, args = [], fallback = '') {
  const mentions = getMentions(msg);
  if (mentions.length) {
    const jid = mentions[0];
    const num = numFromJid(jid);
    return { jid, num, label: num ? `@${num}` : (args[0] || fallback), mentions: [jid] };
  }
  const raw = String(args.join(' ') || '').trim();
  const num = raw.replace(/\D/g, '');
  if (num.length >= 8) {
    const jid = `${num}@s.whatsapp.net`;
    return { jid, num, label: `@${num}`, mentions: [jid] };
  }
  return { jid: '', num: '', label: raw || fallback, mentions: [] };
}
function bar(pct, size = 10) {
  const clamped = Math.max(0, Math.min(100, Math.round(pct)));
  const filled = Math.round((clamped / 100) * size);
  return '█'.repeat(filled) + '░'.repeat(size - filled);
}

// ── Persistência segura de Aura / XP / Pets / Reputação (MongoDB) ──
async function safeEco(number, name = '') {
  if (!number) return null;
  try { return await Economy.getOrCreate(String(number), name); } catch { return null; }
}
async function addAuraXp(number, name = '', auraAmt = 3, xpAmt = 2) {
  const eco = await safeEco(number, name);
  if (!eco) return null;
  try {
    eco.aura = (eco.aura || 0) + auraAmt;
    if (typeof eco.addXp === 'function') eco.addXp(xpAmt);
    else eco.xp = (eco.xp || 0) + xpAmt;
    await eco.save();
    return eco;
  } catch { return eco; }
}

// ── Persistência de Clãs, Convites e Denúncias via BotConfig (com cache) ──
const CLANS_KEY = 'darkbot_clans_v1';
const REPORTS_KEY = 'darkbot_reports_v1';
let _clansMem = null;
let _reportsMem = null;

async function loadClans() {
  if (_clansMem) return _clansMem;
  try {
    const raw = await BotConfig.get(CLANS_KEY, null);
    _clansMem = (raw && typeof raw === 'object') ? raw : (typeof raw === 'string' ? JSON.parse(raw) : {});
  } catch { _clansMem = {}; }
  return _clansMem;
}
async function saveClans(obj) {
  _clansMem = obj;
  try { await BotConfig.set(CLANS_KEY, obj); } catch {}
}
async function loadReports() {
  if (_reportsMem) return _reportsMem;
  try {
    const raw = await BotConfig.get(REPORTS_KEY, []);
    _reportsMem = Array.isArray(raw) ? raw : [];
  } catch { _reportsMem = []; }
  return _reportsMem;
}
async function saveReports(arr) {
  _reportsMem = arr.slice(-30);
  try { await BotConfig.set(REPORTS_KEY, _reportsMem); } catch {}
}

// ── Helper resposta temática (sempre com GIF quando especificado) ──
async function tReply(sock, msg, ctx, title, lines, { gif = '', mentions = [] } = {}) {
  const RE = require('../renderEngine');
  const t = await RE.getTheme(ctx.remoteJid);
  const text = RE.renderBlock(t, title, lines, { botName: config.bot.name });
  if (gif) return sendWithGif(sock, msg, ctx, text, mentions, gif);
  return sock.sendMessage(ctx.remoteJid, { text, mentions }, { quoted: msg });
}

// ── Acções físicas com GIF/emoji ──
const ACTIONS = {
  soco: { emoji: '👊', verbs: ['deu um soco em', 'nocauteou', 'acertou um direto em'], gif: 'punch' },
  socar: { emoji: '👊', verbs: ['deu um soco em', 'nocauteou'], gif: 'punch' },
  tapa: { emoji: '👋', verbs: ['deu um tapa em', 'estalou na cara de'], gif: 'slap' },
  tapar: { emoji: '👋', verbs: ['deu um tapa em'], gif: 'slap' },
  beijar: { emoji: '💋', verbs: ['beijou', 'deu um beijo em', 'encheu de beijos'], gif: 'kiss' },
  beijo: { emoji: '💋', verbs: ['beijou', 'deu um beijo em'], gif: 'kiss' },
  abracar: { emoji: '🤗', verbs: ['abraçou', 'deu um abraço apertado em'], gif: 'hug' },
  abraco: { emoji: '🤗', verbs: ['abraçou', 'deu um abraço apertado em'], gif: 'hug' },
  morder: { emoji: '🦷', verbs: ['mordeu', 'deu uma mordida em'], gif: 'bite' },
  mordida: { emoji: '🦷', verbs: ['mordeu'], gif: 'bite' },
  lamber: { emoji: '👅', verbs: ['lambeu', 'deu uma lambida em'], gif: 'lick', aura: 4 },
  lambida: { emoji: '👅', verbs: ['lambeu'], gif: 'lick', aura: 4 },
  matar: { emoji: '💀', verbs: ['eliminou', 'mandou para o além'], gif: 'kill' },
  mata: { emoji: '💀', verbs: ['eliminou'], gif: 'kill' },
  dancar: { emoji: '💃', verbs: ['dançou com', 'fez um passinho com'], gif: 'dance' },
  cafune: { emoji: '💆', verbs: ['fez cafuné em', 'acariciou'], gif: 'pat' },
  explodir: { emoji: '💥', verbs: ['explodiu', 'mandou pelos ares'], gif: 'power', aura: 6, damage: 18 },
  tomate: { emoji: '🍅', verbs: ['atirou um tomate em', 'acertou com um tomate'], gif: 'yeet', aura: 4, damage: 3 },
  proteger: { emoji: '🛡️', verbs: ['protegeu', 'defendeu'], gif: 'care', aura: 5 },
  baterrpg: { emoji: '⚔️', verbs: ['atacou', 'lutou contra'], gif: 'beat', aura: 6, damage: 12 },
};

// ── Acções NSFW (com GIF + menções + Aura) ──
const NSFW_ACTIONS = {
  sexo: { emoji: '🔥', verbs: ['teve uma noite quente com', 'levou para o quarto'], gif: 'flirt' },
  surubao: { emoji: '😈', verbs: ['chamou para a festa com', 'animou a noite com'], gif: 'party' },
  goza: { emoji: '😏', verbs: ['provocou', 'deixou louco(a)'], gif: 'flirt' },
  gozar: { emoji: '😏', verbs: ['provocou'], gif: 'flirt' },
  mamar: { emoji: '🍼', verbs: ['deu mamá para', 'mimou demais'], gif: 'care' },
  mamada: { emoji: '🍼', verbs: ['deu mamá para'], gif: 'care' },
  beijob: { emoji: '💋', verbs: ['deu um beijo ousado em', 'beijou apaixonadamente'], gif: 'kiss' },
  beijarb: { emoji: '💋', verbs: ['deu um beijo ousado em'], gif: 'kiss' },
};

// Alias histórico → ação canónica do pacote.
const CANONICAL_ACTION_ALIAS = {
  socar: 'soco', tapar: 'tapa', beijo: 'beijar', abraco: 'abracar',
  mordida: 'morder', mata: 'matar', lambida: 'lamber',
};
const LEGACY_GIF_QUERY = {
  lamber: 'lick', lambida: 'lick', explodir: 'power', tomate: 'yeet',
  proteger: 'care', baterrpg: 'beat',
  sexo: 'flirt', surubao: 'party', goza: 'flirt', gozar: 'flirt',
  mamar: 'care', mamada: 'care', beijob: 'kiss', beijarb: 'kiss',
};

const PET_TYPES = ['🐱 Gato', '🐶 Cão', '🐰 Coelho', '🐹 Hamster', '🦊 Raposa', '🐼 Panda', '🐲 Dragão', '🦄 Unicórnio'];
const PET_NAMES = ['Luna', 'Max', 'Bella', 'Charlie', 'Milo', 'Coco', 'Thor', 'Nala', 'Shadow', 'Kira'];

module.exports = function registerInteracoes2(registerCase) {

  // ═══ ACÇÕES FÍSICAS (uma única rota GIF para cases + packages + Aura/HP) ═══
  for (const [cmd, data] of Object.entries(ACTIONS)) {
    const canonical = canonicalInteractions[cmd] || canonicalInteractions[CANONICAL_ACTION_ALIAS[cmd]];
    if (typeof canonical === 'function') {
      registerCase([cmd], canonical, true);
      continue;
    }
    registerCase([cmd], async ({ sock, msg, ctx, args }) => {
      const target = resolveTarget(msg, args, 'o ar 😂');
      const mentions = [ctx.senderJid, ...target.mentions].filter(Boolean);
      const actorEco = await addAuraXp(ctx.senderNumber, ctx.pushName, data.aura || 4, 2);
      const lines = [
        `${data.emoji} @${ctx.senderNumber} ${P(data.verbs)} ${target.label}!`,
        `⚡ Aura: +${data.aura || 4}${actorEco ? ` (total ${actorEco.aura || 0})` : ''}`,
      ];
      if (data.damage && target.num && target.num !== ctx.senderNumber) {
        const tEco = await safeEco(target.num);
        if (tEco) {
          tEco.hp = Math.max(0, (tEco.hp ?? 100) - data.damage);
          try { await tEco.save(); } catch {}
          lines.push(`❤️ HP ${target.label}: [${bar((tEco.hp / (tEco.maxHp || 100)) * 100)}] ${tEco.hp}/${tEco.maxHp || 100}${tEco.hp === 0 ? ' ☠️' : ''}`);
        }
      }
      await sendWithGif(sock, msg, ctx, lines.join('\n'), mentions, LEGACY_GIF_QUERY[cmd] || data.gif || cmd);
      sock.sendMessage(ctx.remoteJid, { react: { text: data.emoji, key: msg.key } }).catch(() => {});
    }, true);
  }

  // ═══ ACÇÕES ADULTAS (GIF + menções + Aura) ═══
  for (const [cmd, data] of Object.entries(NSFW_ACTIONS)) {
    registerCase([cmd], async ({ sock, msg, ctx, args }) => {
      const target = resolveTarget(msg, args, 'alguém 😏');
      const mentions = [ctx.senderJid, ...target.mentions].filter(Boolean);
      const actorEco = await addAuraXp(ctx.senderNumber, ctx.pushName, 4, 2);
      const caption = `${data.emoji} @${ctx.senderNumber} ${P(data.verbs)} ${target.label}!\n⚡ Aura: +4${actorEco ? ` (total ${actorEco.aura || 0})` : ''}`;
      await sendWithGif(sock, msg, ctx, caption, mentions, LEGACY_GIF_QUERY[cmd] || data.gif || 'flirt');
      sock.sendMessage(ctx.remoteJid, { react: { text: data.emoji, key: msg.key } }).catch(() => {});
    }, true);
  }

  // ═══ RELACIONAMENTOS (MongoDB Economy + GIF + menções) ═══
  // Nota: `casar`, `adotar`, `familia` e `expulsar` delegam para packages/family.js
  registerCase(['casamento'], (a) => familyPkg.casar(a), true);
  registerCase(['adotaruser'], (a) => familyPkg.adotar(a), true);
  registerCase(['deserdar'], (a) => familyPkg.expulsar(a), true);
  registerCase(['arvore'], (a) => familyPkg.familia(a), true);

  registerCase(['namorar'], async ({ sock, msg, ctx, args }) => {
    const target = resolveTarget(msg, args, '');
    if (!target.num) {
      return tReply(sock, msg, ctx, '💕 NAMORAR', ['Marca alguém para namorar: *!namorar @pessoa*'], { gif: 'love' });
    }
    if (target.num === ctx.senderNumber) {
      return tReply(sock, msg, ctx, '💕 NAMORAR', ['🤡 Não dá para namorar consigo mesmo!'], { gif: 'facepalm' });
    }
    const me = await safeEco(ctx.senderNumber, ctx.pushName);
    if (me?.spouseNumber) {
      return tReply(sock, msg, ctx, '💕 NAMORAR', [`❌ Já estás num relacionamento com @${me.spouseNumber}!`, 'Usa *!terminar* ou *!divorciar* antes.'], { gif: 'pout', mentions: [me.spouseNumber + '@s.whatsapp.net'] });
    }
    const them = await safeEco(target.num);
    if (me) {
      me.spouseNumber = target.num;
      me.marriedAt = new Date();
      me.aura = (me.aura || 0) + 10;
      if (typeof me.addXp === 'function') me.addXp(8);
      try { await me.save(); } catch {}
    }
    if (them && !them.spouseNumber) {
      them.spouseNumber = ctx.senderNumber;
      them.marriedAt = new Date();
      them.aura = (them.aura || 0) + 10;
      try { await them.save(); } catch {}
    }
    return tReply(sock, msg, ctx, '💕 NAMORAR', [
      `💕 @${ctx.senderNumber} começou a namorar com ${target.label}!`,
      `❤️ Que sejam muito felizes!`,
      `⚡ +10 Aura · +8 XP para o casal!`,
    ], { gif: 'love', mentions: [ctx.senderJid, ...target.mentions] });
  }, true);

  registerCase(['terminar'], async ({ sock, msg, ctx }) => {
    const me = await safeEco(ctx.senderNumber, ctx.pushName);
    if (!me?.spouseNumber) return tReply(sock, msg, ctx, '💔 TERMINAR', ['❌ Não estás num relacionamento.'], { gif: 'lonely' });
    const exNum = me.spouseNumber;
    const ex = await safeEco(exNum);
    me.spouseNumber = '';
    me.marriedAt = null;
    if (ex && ex.spouseNumber === ctx.senderNumber) {
      ex.spouseNumber = '';
      ex.marriedAt = null;
      try { await ex.save(); } catch {}
    }
    try { await me.save(); } catch {}
    return tReply(sock, msg, ctx, '💔 TERMINAR', [
      `💔 @${ctx.senderNumber} terminou com @${exNum}.`,
      `😢 Melhor sorte da próxima vez...`,
    ], { gif: 'divorce', mentions: [ctx.senderJid, `${exNum}@s.whatsapp.net`] });
  }, true);

  registerCase(['trair'], async ({ sock, msg, ctx, args }) => {
    const me = await safeEco(ctx.senderNumber, ctx.pushName);
    if (!me?.spouseNumber) return tReply(sock, msg, ctx, '😈 TRAIR', ['❌ Não tens parceiro(a) para trair!'], { gif: 'confused' });
    const target = resolveTarget(msg, args, 'alguém');
    const partnerNum = me.spouseNumber;
    me.betrayalCount = (me.betrayalCount || 0) + 1;
    me.betrayalHistory = Array.isArray(me.betrayalHistory) ? me.betrayalHistory : [];
    me.betrayalHistory.push({ partner: partnerNum, withTarget: target.num || target.label, at: new Date() });
    if (me.betrayalHistory.length > 20) me.betrayalHistory = me.betrayalHistory.slice(-20);
    me.reputation = (me.reputation || 0) - 1;
    try { await me.save(); } catch {}
    const mentions = [ctx.senderJid, `${partnerNum}@s.whatsapp.net`, ...target.mentions];
    return tReply(sock, msg, ctx, '😈 TRAIÇÃO EXPOSTA', [
      `😈 @${ctx.senderNumber} traiu @${partnerNum} com ${target.label}!`,
      `📉 Reputação: -1 · Total de traições: *${me.betrayalCount}*`,
      `💔 Que vergonha...`,
    ], { gif: 'betrayal', mentions });
  }, true);

  registerCase(['relacionamento', 'namoro'], async ({ sock, msg, ctx }) => {
    const me = await safeEco(ctx.senderNumber, ctx.pushName);
    if (!me?.spouseNumber) {
      return tReply(sock, msg, ctx, '💕 RELACIONAMENTO', [
        `💭 @${ctx.senderNumber} está solteiro(a)!`,
        `💍 Usa *!casar @pessoa* ou *!namorar @pessoa*`,
      ], { gif: 'lonely', mentions: [ctx.senderJid] });
    }
    const days = me.marriedAt ? Math.max(0, Math.floor((Date.now() - new Date(me.marriedAt).getTime()) / 86400000)) : 0;
    const pJid = `${me.spouseNumber}@s.whatsapp.net`;
    return tReply(sock, msg, ctx, '💕 RELACIONAMENTO', [
      `💑 Casal: @${ctx.senderNumber} & @${me.spouseNumber}`,
      `📅 Juntos há: *${days} dia(s)*`,
      `😈 Traições registadas: *${me.betrayalCount || 0}*`,
      `⚡ Tua Aura: *${me.aura || 0}*`,
    ], { gif: 'romantic', mentions: [ctx.senderJid, pJid] });
  }, true);

  registerCase(['historicotraicao'], async ({ sock, msg, ctx }) => {
    const target = resolveTarget(msg, [], ctx.senderNumber);
    const num = target.num || ctx.senderNumber;
    const eco = await safeEco(num, ctx.pushName);
    const hist = Array.isArray(eco?.betrayalHistory) ? eco.betrayalHistory : [];
    if (!hist.length) {
      return tReply(sock, msg, ctx, '📜 HISTÓRICO DE TRAIÇÕES', [
        `✅ @${num} tem a ficha limpa! (0 traições)`,
      ], { gif: 'loyal', mentions: [`${num}@s.whatsapp.net`] });
    }
    const lines = hist.slice(-8).reverse().map((h, i) => {
      const dt = h.at ? new Date(h.at).toLocaleDateString('pt-PT') : '?';
      return `${i + 1}. Traiu @${h.partner} com *${h.withTarget}* (${dt})`;
    });
    return tReply(sock, msg, ctx, `📜 HISTÓRICO (${eco.betrayalCount || hist.length})`, lines, {
      gif: 'betrayal',
      mentions: [`${num}@s.whatsapp.net`],
    });
  }, true);

  // ═══ CLÃ (persistência em BotConfig + gestão real de membros/convites) ═══
  registerCase(['criarcla'], async ({ sock, msg, ctx, args }) => {
    const name = args.join(' ').trim();
    if (!name || name.length > 24) {
      return tReply(sock, msg, ctx, '🏰 CRIAR CLÃ', ['Uso: *!criarcla <nome>* (máx 24 chars)']);
    }
    const clans = await loadClans();
    const key = name.toLowerCase();
    if (clans[key]) return tReply(sock, msg, ctx, '🏰 CRIAR CLÃ', [`❌ Clã "${name}" já existe!`], { gif: 'angry' });
    clans[key] = {
      name,
      owner: ctx.senderNumber,
      ownerName: ctx.pushName,
      members: [{ number: ctx.senderNumber, name: ctx.pushName }],
      invites: [],
      level: 1,
      xp: 0,
      createdAt: Date.now(),
    };
    await saveClans(clans);
    await addAuraXp(ctx.senderNumber, ctx.pushName, 15, 10);
    return tReply(sock, msg, ctx, '🏰 CLÃ CRIADO', [
      `🏰 Clã *${name}* fundado!`,
      `👑 Líder: @${ctx.senderNumber}`,
      `👥 Membros: 1 · ⭐ Nível 1`,
      `⚡ Bónus de fundador: +15 Aura`,
    ], { gif: 'celebrate', mentions: [ctx.senderJid] });
  }, true);

  registerCase(['cla'], async ({ sock, msg, ctx, args }) => {
    const clans = await loadClans();
    const name = args.join(' ').toLowerCase().trim();
    let clan = name ? clans[name] : null;
    if (!clan) {
      clan = Object.values(clans).find(c => (c.members || []).some(m => m.number === ctx.senderNumber));
    }
    if (!clan) {
      const list = Object.values(clans).slice(0, 5).map(c => `• *${c.name}* (${c.members?.length || 1} membros)`).join('\n');
      return tReply(sock, msg, ctx, '🏰 CLÃ', [
        name ? `❌ Clã "${name}" não existe.` : '❌ Não estás em nenhum clã. Usa *!criarcla <nome>*.',
        ...(list ? ['\nClãs activos:', list] : []),
      ]);
    }
    const membersTxt = (clan.members || []).slice(0, 12).map((m, i) => `  ${i + 1}. @${m.number}`).join('\n');
    const mentions = (clan.members || []).map(m => `${m.number}@s.whatsapp.net`);
    return tReply(sock, msg, ctx, `🏰 CLÃ ${clan.name.toUpperCase()}`, [
      `👑 Líder: @${clan.owner}`,
      `⭐ Nível: ${clan.level || 1} (${clan.xp || 0} XP)`,
      `👥 Membros (${clan.members?.length || 0}):`,
      membersTxt,
    ], { gif: 'boss', mentions });
  }, true);

  registerCase(['convidar'], async ({ sock, msg, ctx, args }) => {
    const target = resolveTarget(msg, args, '');
    if (!target.num) return tReply(sock, msg, ctx, '📨 CONVITE', ['Uso: *!convidar @pessoa*']);
    const clans = await loadClans();
    const clan = Object.values(clans).find(c => c.owner === ctx.senderNumber);
    if (!clan) return tReply(sock, msg, ctx, '📨 CONVITE', ['❌ Só o líder de um clã pode convidar. Cria um com *!criarcla <nome>*.']);
    if ((clan.members || []).some(m => m.number === target.num)) {
      return tReply(sock, msg, ctx, '📨 CONVITE', [`ℹ️ ${target.label} já faz parte de *${clan.name}*!`], { mentions: target.mentions });
    }
    clan.invites = Array.isArray(clan.invites) ? clan.invites : [];
    if (!clan.invites.includes(target.num)) clan.invites.push(target.num);
    await saveClans(clans);
    return tReply(sock, msg, ctx, '📨 CONVITE DE CLÃ', [
      `📨 @${ctx.senderNumber} convidou ${target.label} para *${clan.name}*!`,
      `✅ Aceitar: *!aceitarconvite*`,
      `❌ Recusar: *!recusarconvite*`,
    ], { gif: 'wave', mentions: [ctx.senderJid, ...target.mentions] });
  }, true);

  registerCase(['aceitarconvite'], async ({ sock, msg, ctx }) => {
    const clans = await loadClans();
    const clan = Object.values(clans).find(c => Array.isArray(c.invites) && c.invites.includes(ctx.senderNumber));
    if (!clan) return tReply(sock, msg, ctx, '📨 CONVITE', ['❌ Não tens nenhum convite de clã pendente.']);
    clan.invites = clan.invites.filter(n => n !== ctx.senderNumber);
    clan.members = Array.isArray(clan.members) ? clan.members : [];
    if (!clan.members.some(m => m.number === ctx.senderNumber)) {
      clan.members.push({ number: ctx.senderNumber, name: ctx.pushName });
    }
    clan.xp = (clan.xp || 0) + 20;
    if (clan.xp >= (clan.level || 1) * 100) { clan.level = (clan.level || 1) + 1; }
    await saveClans(clans);
    await addAuraXp(ctx.senderNumber, ctx.pushName, 8, 5);
    return tReply(sock, msg, ctx, '✅ BEM-VINDO AO CLÃ', [
      `✅ @${ctx.senderNumber} entrou em *${clan.name}*!`,
      `👥 Membros: ${clan.members.length} · ⭐ Nível ${clan.level || 1}`,
      `⚡ +8 Aura!`,
    ], { gif: 'highfive', mentions: [ctx.senderJid] });
  }, true);

  registerCase(['recusarconvite'], async ({ sock, msg, ctx }) => {
    const clans = await loadClans();
    const clan = Object.values(clans).find(c => Array.isArray(c.invites) && c.invites.includes(ctx.senderNumber));
    if (!clan) return tReply(sock, msg, ctx, '❌ CONVITE', ['❌ Sem convites de clã pendentes.']);
    clan.invites = clan.invites.filter(n => n !== ctx.senderNumber);
    await saveClans(clans);
    return tReply(sock, msg, ctx, '❌ CONVITE RECUSADO', [
      `❌ @${ctx.senderNumber} recusou o convite de *${clan.name}*.`,
    ], { gif: 'nope', mentions: [ctx.senderJid] });
  }, true);

  registerCase(['expulsarcla', 'rmconvite'], async ({ sock, msg, ctx, args }) => {
    const target = resolveTarget(msg, args, '');
    if (!target.num) return tReply(sock, msg, ctx, '🚫 EXPULSAR DO CLÃ', ['Uso: *!expulsarcla @membro*']);
    const clans = await loadClans();
    const clan = Object.values(clans).find(c => c.owner === ctx.senderNumber);
    if (!clan) return tReply(sock, msg, ctx, '🚫 EXPULSAR DO CLÃ', ['❌ Só o líder do clã pode remover membros.']);
    if (target.num === ctx.senderNumber) return tReply(sock, msg, ctx, '🚫 EXPULSAR DO CLÃ', ['❌ O líder não pode se auto-expulsar.']);
    const before = (clan.members || []).length;
    clan.members = (clan.members || []).filter(m => m.number !== target.num);
    clan.invites = (clan.invites || []).filter(n => n !== target.num);
    await saveClans(clans);
    if (clan.members.length === before) {
      return tReply(sock, msg, ctx, '🚫 EXPULSAR DO CLÃ', [`ℹ️ ${target.label} não está em *${clan.name}*.`], { mentions: target.mentions });
    }
    return tReply(sock, msg, ctx, '🚫 EXPULSO DO CLÃ', [
      `🚫 ${target.label} foi removido(a) de *${clan.name}*!`,
      `👥 Membros restantes: ${clan.members.length}`,
    ], { gif: 'yeet', mentions: target.mentions });
  }, true);

  // ═══ PETS (MongoDB Economy.pets + moedas reais + GIF) ═══
  async function adotarPetHandler({ sock, msg, ctx, args }) {
    const eco = await safeEco(ctx.senderNumber, ctx.pushName);
    if (!eco) return tReply(sock, msg, ctx, '🐾 PETS', ['❌ Banco de dados indisponível agora.']);
    eco.pets = Array.isArray(eco.pets) ? eco.pets : [];
    if (eco.pets.length >= 5) return tReply(sock, msg, ctx, '🐾 PETS', ['❌ Máximo de 5 pets atingido!'], { gif: 'pout' });
    const type = P(PET_TYPES);
    const customName = args.filter(a => a.toLowerCase() !== 'adotar').join(' ').trim().slice(0, 20);
    const name = customName || P(PET_NAMES);
    eco.pets.push({ name, type, level: 1, hunger: 100, happiness: 100, wins: 0 });
    eco.aura = (eco.aura || 0) + 8;
    try { await eco.save(); } catch {}
    return tReply(sock, msg, ctx, '🐾 PET ADOTADO!', [
      `🎉 @${ctx.senderNumber} adotou *${name}* (${type})!`,
      `📊 Nv.1 | 🍖 100% | 😊 100%`,
      `⚡ +8 Aura · Tens *${eco.pets.length}/5* pet(s)`,
      `💡 Usa *!pets*, *!feed 1*, *!treinarpet 1*, *!petbattle 1*`,
    ], { gif: 'dog', mentions: [ctx.senderJid] });
  }

  registerCase(['adotarpet'], adotarPetHandler, true);

  registerCase(['pets'], async ({ sock, msg, ctx, args }) => {
    if ((args[0] || '').toLowerCase() === 'adotar') return adotarPetHandler({ sock, msg, ctx, args });
    const eco = await safeEco(ctx.senderNumber, ctx.pushName);
    const pets = Array.isArray(eco?.pets) ? eco.pets : [];
    if (!pets.length) {
      return tReply(sock, msg, ctx, '🐾 MEUS PETS', [
        'Ainda não tens pets!',
        'Adota o primeiro com *!adotarpet <nome>* (ou *!pets adotar <nome>*).',
      ], { gif: 'dog' });
    }
    const lines = pets.map((p, i) =>
      `${i + 1}. ${p.type} *${p.name}* — Nv.${p.level || 1} | 🍖${p.hunger ?? 100}% | 😊${p.happiness ?? 100}% | 🏆${p.wins || 0}`
    );
    return tReply(sock, msg, ctx, `🐾 PETS DE ${ctx.pushName.toUpperCase()} (${pets.length}/5)`, [
      ...lines,
      '',
      'Comandos: *!feed <nº>* · *!treinarpet <nº>* · *!evolve <nº>* · *!petbattle <nº>* · *!petbet <valor>*',
    ], { gif: 'dog' });
  }, true);

  registerCase(['feed'], async ({ sock, msg, ctx, args }) => {
    const eco = await safeEco(ctx.senderNumber, ctx.pushName);
    const pets = Array.isArray(eco?.pets) ? eco.pets : [];
    const idx = (parseInt(args[0], 10) || 1) - 1;
    if (!pets[idx]) return tReply(sock, msg, ctx, '🍖 ALIMENTAR', ['❌ Pet não encontrado. Usa *!pets*']);
    pets[idx].hunger = Math.min(100, (pets[idx].hunger ?? 50) + 30);
    pets[idx].happiness = Math.min(100, (pets[idx].happiness ?? 50) + 15);
    eco.aura = (eco.aura || 0) + 2;
    eco.markModified('pets');
    try { await eco.save(); } catch {}
    return tReply(sock, msg, ctx, '🍖 ALIMENTAR PET', [
      `🍖 *${pets[idx].name}* (${pets[idx].type}) devorou a ração!`,
      `🍖 Fome: [${bar(pets[idx].hunger)}] ${pets[idx].hunger}%`,
      `😊 Alegria: [${bar(pets[idx].happiness)}] ${pets[idx].happiness}%`,
    ], { gif: 'eat' });
  }, true);

  registerCase(['train', 'treinarpet'], async ({ sock, msg, ctx, args }) => {
    const eco = await safeEco(ctx.senderNumber, ctx.pushName);
    const pets = Array.isArray(eco?.pets) ? eco.pets : [];
    const idx = (parseInt(args[0], 10) || 1) - 1;
    if (!pets[idx]) return tReply(sock, msg, ctx, '🏋️ TREINAR PET', ['❌ Pet não encontrado. Usa *!pets*']);
    const xpGain = R(10, 30);
    const leveled = xpGain >= 20;
    if (leveled) pets[idx].level = (pets[idx].level || 1) + 1;
    pets[idx].hunger = Math.max(0, (pets[idx].hunger ?? 100) - 15);
    if (typeof eco.addXp === 'function') eco.addXp(xpGain);
    eco.aura = (eco.aura || 0) + 4;
    eco.markModified('pets');
    try { await eco.save(); } catch {}
    return tReply(sock, msg, ctx, '🏋️ TREINAR PET', [
      `🏋️ *${pets[idx].name}* treinou forte! +${xpGain} XP · +4 Aura`,
      leveled ? `⬆️ SUBIU para *Nível ${pets[idx].level}*!` : `📊 Nível ${pets[idx].level || 1}`,
      `🍖 Fome: ${pets[idx].hunger}%`,
    ], { gif: 'strong' });
  }, true);

  registerCase(['evolve'], async ({ sock, msg, ctx, args }) => {
    const eco = await safeEco(ctx.senderNumber, ctx.pushName);
    const pets = Array.isArray(eco?.pets) ? eco.pets : [];
    const idx = (parseInt(args[0], 10) || 1) - 1;
    if (!pets[idx]) return tReply(sock, msg, ctx, '⬆️ EVOLUIR PET', ['❌ Pet não encontrado. Usa *!pets*']);
    if ((pets[idx].level || 1) < 5) {
      return tReply(sock, msg, ctx, '⬆️ EVOLUIR PET', [`❌ *${pets[idx].name}* precisa de nível 5+ (atual: ${pets[idx].level || 1}).`], { gif: 'pout' });
    }
    pets[idx].level += 5;
    pets[idx].happiness = 100;
    eco.aura = (eco.aura || 0) + 25;
    eco.markModified('pets');
    try { await eco.save(); } catch {}
    return tReply(sock, msg, ctx, '✨ EVOLUÇÃO!', [
      `✨ *${pets[idx].name}* (${pets[idx].type}) evoluiu para *Nível ${pets[idx].level}*!`,
      `⚡ Bónus de evolução: +25 Aura`,
    ], { gif: 'power' });
  }, true);

  registerCase(['petbattle'], async ({ sock, msg, ctx, args }) => {
    const eco = await safeEco(ctx.senderNumber, ctx.pushName);
    const pets = Array.isArray(eco?.pets) ? eco.pets : [];
    const idx = (parseInt(args[0], 10) || 1) - 1;
    if (!pets[idx]) return tReply(sock, msg, ctx, '⚔️ PET BATTLE', ['❌ Pet não encontrado. Usa *!pets*']);
    const enemy = P(PET_TYPES);
    const chance = Math.min(0.85, 0.45 + (pets[idx].level || 1) * 0.05);
    const win = Math.random() < chance;
    if (win) {
      pets[idx].level = (pets[idx].level || 1) + 1;
      pets[idx].wins = (pets[idx].wins || 0) + 1;
      eco.coins = (eco.coins || 0) + 35;
      eco.wins = (eco.wins || 0) + 1;
      eco.aura = (eco.aura || 0) + 10;
      eco.markModified('pets');
      try { await eco.save(); } catch {}
      return tReply(sock, msg, ctx, '🏆 VITÓRIA NA ARENA PET', [
        `⚔️ *${pets[idx].name}* derrotou *${enemy}*!`,
        `⬆️ Nível ${pets[idx].level} · 🪙 +35 coins · ⚡ +10 Aura`,
      ], { gif: 'winner' });
    }
    eco.losses = (eco.losses || 0) + 1;
    pets[idx].happiness = Math.max(0, (pets[idx].happiness ?? 100) - 10);
    eco.markModified('pets');
    try { await eco.save(); } catch {}
    return tReply(sock, msg, ctx, '💀 DERROTA NA ARENA PET', [
      `💀 *${pets[idx].name}* perdeu contra *${enemy}*...`,
      `😊 Alegria: ${pets[idx].happiness}% · Treina com *!treinarpet ${idx + 1}*!`,
    ], { gif: 'loser' });
  }, true);

  registerCase(['petbet'], async ({ sock, msg, ctx, args }) => {
    const eco = await safeEco(ctx.senderNumber, ctx.pushName);
    if (!eco) return tReply(sock, msg, ctx, '🎰 PET BET', ['❌ Banco de dados indisponível.']);
    const amt = Math.max(10, Math.min(10000, parseInt(args[0], 10) || 25));
    if ((eco.coins || 0) < amt) {
      return tReply(sock, msg, ctx, '🎰 PET BET', [`❌ Saldo insuficiente! Tens *${eco.coins || 0}* 🪙 (aposta: *${amt}* 🪙).`], { gif: 'poor' });
    }
    const win = Math.random() < 0.45;
    if (win) {
      eco.coins += amt;
      eco.wins = (eco.wins || 0) + 1;
      eco.totalEarned = (eco.totalEarned || 0) + amt;
      eco.aura = (eco.aura || 0) + 6;
    } else {
      eco.coins -= amt;
      eco.losses = (eco.losses || 0) + 1;
      eco.totalSpent = (eco.totalSpent || 0) + amt;
    }
    try { await eco.save(); } catch {}
    return tReply(sock, msg, ctx, '🎰 CORRIDA DE PETS', [
      win ? `🎉 Ganhaste *+${amt} 🪙*!` : `💸 Perdeste *-${amt} 🪙*...`,
      `💰 Saldo atual: *${eco.coins} 🪙*`,
    ], { gif: win ? 'money' : 'sad' });
  }, true);

  registerCase(['renamepet', 'petnome'], async ({ sock, msg, ctx, args }) => {
    const eco = await safeEco(ctx.senderNumber, ctx.pushName);
    const pets = Array.isArray(eco?.pets) ? eco.pets : [];
    const idx = parseInt(args[0], 10) - 1;
    const newName = args.slice(1).join(' ').trim().slice(0, 20);
    if (!pets[idx] || !newName) return tReply(sock, msg, ctx, '📝 RENOMEAR PET', ['Uso: *!renamepet <nº> <novo nome>*']);
    const old = pets[idx].name;
    pets[idx].name = newName;
    eco.markModified('pets');
    try { await eco.save(); } catch {}
    return tReply(sock, msg, ctx, '📝 PET RENOMEADO', [`✨ *${old}* agora se chama *${newName}* (${pets[idx].type})!`], { gif: 'happy' });
  }, true);

  registerCase(['equippet', 'unequippet'], async ({ sock, msg, ctx }) => {
    const eco = await safeEco(ctx.senderNumber, ctx.pushName);
    const pets = Array.isArray(eco?.pets) ? eco.pets : [];
    if (!pets.length) return tReply(sock, msg, ctx, '🎒 BÓNUS DE PET', ['Adota um pet com *!adotarpet* para ativar bónus de Aura e batalha!']);
    const best = [...pets].sort((a, b) => (b.level || 1) - (a.level || 1))[0];
    return tReply(sock, msg, ctx, '🎒 PET PRINCIPAL', [
      `${best.type} *${best.name}* (Nv.${best.level || 1})`,
      `⚡ Bónus passivo de vitória: *+${Math.min(40, (best.level || 1) * 5)}%*`,
      `🏆 Vitórias: ${best.wins || 0}`,
    ], { gif: 'confident' });
  }, true);

  // ═══ REPUTAÇÃO (MongoDB Economy.reputation + GIF + menções) ═══
  registerCase(['rep', 'vote'], async ({ sock, msg, ctx, args }) => {
    const target = resolveTarget(msg, args, '');
    if (!target.num) return tReply(sock, msg, ctx, '⭐ REPUTAÇÃO', ['Uso: *!rep @pessoa [+|-]*']);
    if (target.num === ctx.senderNumber) {
      return tReply(sock, msg, ctx, '⭐ REPUTAÇÃO', ['🤡 Não podes votar em ti mesmo!'], { gif: 'facepalm' });
    }
    const isNeg = args.some(a => a === '-' || a.toLowerCase() === 'neg');
    const delta = isNeg ? -1 : 1;
    const eco = await safeEco(target.num);
    if (eco) {
      eco.reputation = (eco.reputation || 0) + delta;
      try { await eco.save(); } catch {}
    }
    await addAuraXp(ctx.senderNumber, ctx.pushName, 2, 1);
    return tReply(sock, msg, ctx, '⭐ REPUTAÇÃO', [
      `${isNeg ? '👎 -1' : '👍 +1'} reputação para ${target.label}!`,
      `📊 Reputação total: *${eco?.reputation ?? delta}*`,
    ], { gif: isNeg ? 'angry' : 'proud', mentions: [ctx.senderJid, ...target.mentions] });
  }, true);

  registerCase(['toprep'], async ({ sock, msg, ctx }) => {
    let rows = [];
    try {
      rows = await Economy.find({ reputation: { $ne: 0 } }).sort({ reputation: -1 }).limit(10).lean();
    } catch { rows = []; }
    if (!rows.length) return tReply(sock, msg, ctx, '🏆 TOP REPUTAÇÃO', ['Ainda não há votos de reputação! Usa *!rep @pessoa*.'], { gif: 'winner' });
    const lines = rows.map((r, i) => `${i + 1}. @${r.whatsappNumber} — ⭐ *${r.reputation}*`);
    const mentions = rows.map(r => `${r.whatsappNumber}@s.whatsapp.net`);
    return tReply(sock, msg, ctx, '🏆 TOP REPUTAÇÃO', lines, { gif: 'winner', mentions });
  }, true);

  // ═══ DENÚNCIAS (guarda em BotConfig + notifica admins reais!) ═══
  registerCase(['denunciar'], async ({ sock, msg, ctx, args }) => {
    const target = resolveTarget(msg, args, '');
    if (!target.num && !args.length) {
      return tReply(sock, msg, ctx, '🚨 DENUNCIAR', ['Uso: *!denunciar @pessoa <motivo>*']);
    }
    const reason = args.filter(a => !/^@?\d{8,}$/.test(a)).join(' ').trim() || 'sem motivo informado';
    const reports = await loadReports();
    reports.push({
      groupJid: ctx.remoteJid,
      by: ctx.senderNumber,
      target: target.num || target.label,
      reason: reason.slice(0, 180),
      at: Date.now(),
    });
    await saveReports(reports);

    let adminMentions = [];
    if (ctx.isGroup && ctx.groupMeta?.participants) {
      adminMentions = ctx.groupMeta.participants
        .filter(p => p.admin === 'admin' || p.admin === 'superadmin')
        .map(p => p.id)
        .filter(Boolean)
        .slice(0, 5);
    }
    const mentions = [...new Set([ctx.senderJid, ...target.mentions, ...adminMentions])];
    return tReply(sock, msg, ctx, '🚨 DENÚNCIA REGISTADA', [
      `👤 Denunciante: @${ctx.senderNumber}`,
      `🎯 Alvo: ${target.label || 'não especificado'}`,
      `📝 Motivo: ${reason.slice(0, 180)}`,
      adminMentions.length ? `📢 Admins notificados: ${adminMentions.map(j => `@${numFromJid(j)}`).join(' ')}` : '📋 Guardada no registo interno.',
    ], { gif: 'shocked', mentions });
  }, true);

  registerCase(['denuncias'], async ({ sock, msg, ctx }) => {
    const all = await loadReports();
    const list = all.filter(r => !ctx.isGroup || r.groupJid === ctx.remoteJid).slice(-10).reverse();
    if (!list.length) return tReply(sock, msg, ctx, '📋 DENÚNCIAS', ['✅ Nenhuma denúncia registada neste chat.']);
    const lines = list.map((r, i) => {
      const dt = new Date(r.at).toLocaleDateString('pt-PT');
      return `${i + 1}. *${r.target}* — "${r.reason}" (${dt})`;
    });
    return tReply(sock, msg, ctx, `📋 DENÚNCIAS (${list.length})`, lines);
  }, true);

  // ═══ CONQUISTAS, MISSÕES & EVENTOS (100% REAIS do MongoDB!) ═══
  registerCase(['conquistas'], async ({ sock, msg, ctx }) => {
    const eco = await safeEco(ctx.senderNumber, ctx.pushName);
    const coins = eco?.coins || 0;
    const aura = eco?.aura || 0;
    const wins = eco?.wins || 0;
    const lvl = eco?.level || 1;
    const pets = Array.isArray(eco?.pets) ? eco.pets.length : 0;
    const rep = eco?.reputation || 0;
    const married = !!eco?.spouseNumber;
    const achievements = [
      { name: '🎯 Primeiro Passo', desc: 'Conta ativa no bot', done: !!eco },
      { name: '⚡ Aura Desperta', desc: 'Alcança 100 de Aura', done: aura >= 100 },
      { name: '💰 Magnata', desc: 'Acumula 1.000 coins', done: coins >= 1000 },
      { name: '⚔️ Guerreiro', desc: 'Vence 5 batalhas', done: wins >= 5 },
      { name: '⭐ Nível 5', desc: 'Chega ao nível 5', done: lvl >= 5 },
      { name: '🐾 Tutor', desc: 'Adota um pet', done: pets >= 1 },
      { name: '💍 Comprometido', desc: 'Casa ou namora alguém', done: married },
      { name: '👑 Respeitado', desc: 'Recebe +3 reputação', done: rep >= 3 },
    ];
    const doneCount = achievements.filter(a => a.done).length;
    const lines = [
      `📊 Progresso: *${doneCount}/${achievements.length}* [${bar((doneCount / achievements.length) * 100)}]`,
      '',
      ...achievements.map(a => `${a.done ? '✅' : '🔒'} *${a.name}* — ${a.desc}`),
    ];
    return tReply(sock, msg, ctx, '🏆 CONQUISTAS REAIS', lines, { gif: doneCount >= 4 ? 'winner' : 'proud' });
  }, true);

  registerCase(['missoes'], async ({ sock, msg, ctx }) => {
    const eco = await safeEco(ctx.senderNumber, ctx.pushName);
    const wins = eco?.wins || 0;
    const aura = eco?.aura || 0;
    const rep = eco?.reputation || 0;
    const pets = Array.isArray(eco?.pets) ? eco.pets.length : 0;
    const missions = [
      { name: '⚔️ Vence 3 batalhas', cur: Math.min(3, wins), goal: 3, reward: '+100 🪙' },
      { name: '⚡ Junta 50 de Aura', cur: Math.min(50, aura), goal: 50, reward: '+80 🪙' },
      { name: '🐾 Adota 1 pet', cur: Math.min(1, pets), goal: 1, reward: '+50 🪙' },
      { name: '⭐ Ganha 2 votos de rep', cur: Math.max(0, Math.min(2, rep)), goal: 2, reward: '+60 🪙' },
    ];
    const lines = missions.map(m =>
      `${m.cur >= m.goal ? '✅' : '⏳'} ${m.name} (${m.cur}/${m.goal}) → ${m.reward}`
    );
    return tReply(sock, msg, ctx, '📜 MISSÕES', lines, { gif: 'adventure' });
  }, true);

  registerCase(['eventos'], async ({ sock, msg, ctx }) => {
    const now = new Date();
    const day = now.getDay();
    const month = now.getMonth() + 1;
    const active = [];
    if (day === 0 || day === 6) active.push('🔥 *Fim de Semana Turbo* — interações e pet battles ativos!');
    if (month === 12) active.push('🎄 *Especial de Dezembro* — clima festivo em todo o bot!');
    if (month === 10) active.push('🎃 *Especial Halloween* — usa *!hallobat*!');
    if (month === 2) active.push('💘 *Mês do Amor* — bónus em *!casar* e *!namorar*!');
    if (!active.length) active.push('📅 *Rotina Normal* — usa *!petbattle*, *!casar* e *!rep* para subir Aura!');
    return tReply(sock, msg, ctx, '🎉 EVENTOS', [
      ...active,
      '',
      `🗓️ Data atual: ${now.toLocaleDateString('pt-PT', { timeZone: 'Africa/Luanda' })}`,
    ], { gif: 'party' });
  }, true);

  // ═══ BRINCADEIRAS (sem duplicação, com GIF + Aura) ═══
  registerCase(['brincadeira', 'brincadeiras'], async ({ sock, msg, ctx, args }) => {
    const target = resolveTarget(msg, args, `@${ctx.senderNumber}`);
    const brinc = [
      'imitar um animal num áudio de 10 segundos',
      'cantar o refrão de uma música em áudio',
      'mandar o último print da galeria',
      'elogiar 3 pessoas do grupo agora',
      'contar uma verdade vergonhosa ou pagar prenda',
      'falar só com emojis nas próximas 5 mensagens',
      'mandar um sticker engraçado do próprio celular',
    ];
    await addAuraXp(ctx.senderNumber, ctx.pushName, 3, 2);
    return tReply(sock, msg, ctx, '🎭 DESAFIO / BRINCADEIRA', [
      `🎯 Desafio para ${target.label}:`,
      `👉 *${P(brinc)}*`,
      `⚡ +3 Aura!`,
    ], { gif: 'playful', mentions: [ctx.senderJid, ...target.mentions] });
  }, true);

  // ═══ CASAL (com @menções, barra visual, GIF e Aura!) ═══
  registerCase(['casal'], async ({ sock, msg, ctx }) => {
    const mentions = getMentions(msg);
    let p1 = ctx.senderJid;
    let p2 = mentions[0] || '';
    if (mentions.length >= 2) { p1 = mentions[0]; p2 = mentions[1]; }
    else if (!p2 && ctx.isGroup && ctx.groupMeta?.participants?.length > 1) {
      const others = ctx.groupMeta.participants.map(p => p.id).filter(id => id && id !== p1);
      if (others.length) p2 = P(others);
    }
    const pct = R(15, 100);
    const verdict = pct >= 85 ? '💍 Alma gémea confirmada!' : pct >= 65 ? '💕 Química muito forte!' : pct >= 40 ? '❤️ Dá para investir!' : '💔 Melhor ficar na amizade...';
    await addAuraXp(ctx.senderNumber, ctx.pushName, Math.max(2, Math.floor(pct / 20)), 2);
    const linePair = p2 ? `💑 @${numFromJid(p1)} + @${numFromJid(p2)}` : `💑 @${numFromJid(p1)} + destino`;
    const sendMentions = p2 ? [p1, p2] : [p1];
    return tReply(sock, msg, ctx, '👫 COMPATIBILIDADE DE CASAL', [
      linePair,
      `💕 [${bar(pct)}] *${pct}%*`,
      verdict,
    ], { gif: pct >= 55 ? 'romantic' : 'sad', mentions: sendMentions });
  }, true);
};
