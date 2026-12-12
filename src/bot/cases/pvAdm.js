/**
 * PV ADM + GERÊNCIA DE PAÍSES — v13.29
 * ═══════════════════════════════════════════════════════════
 * !pvadm               → plano (alvos elegíveis, quotas) — SÓ DONO
 * !pvadm testar        → envia a mensagem de teste para o DONO
 * !pvadm iniciar [n]   → campanha de PV para ADMs (omissão 10, máx 20)
 * !pvadm parar         → pára a campanha em curso
 * !pvadm estado        → quotas, cooldown e último dia
 *
 * !paisescentral       → lista definitiva por país (contactos + grupos)
 * !paisescentral add <ddi> <nome> → país personalizado
 * !paisescentral del <ddi>        → remove país personalizado
 *
 * LISTA DEFINITIVA: os grupos ficam em central_grupos para sempre —
 * quando o bot sai, groupEvents marca `status:'saiu'` (nunca apaga).
 * A campanha também alimenta a lista com os grupos vivos que vir.
 *
 * ANTI-SPAM (duas camadas):
 *   · por ronda: ≤20 mensagens, espera20–50s aleatória entre envios
 *   · global:   ≤30/dia (contador persistente) + cooldown14 dias por número
 *   · dedupe:   mesmo ADM em vários grupos =1 mensagem; sem LIDs, sem owner,
 *               sem o próprio bot; mensagem personalizada (não é copy colada)
 */
'use strict';

const bcc = require('../botConfigCache');
const ai = require('../ai');
const base = require('../centralBase');
const config = require('../../config');

const sleep = (ms) => new Promise((r) => setTimeout(r, Math.max(1, ms)));

// ── cotas anti-spam ──────────────────────────────────────────
const RONDA_PADRAO = 10;
const RONDA_MAX = 20;
const DIA_MAX = 30;
const COOLDOWN_MS = 14 * 864e5;          // 14 dias por número
const ESPERA_MIN = 20_000;               // 20s
const ESPERA_MAX = 50_000;               // +30s de jitter
const AI_TIMEOUT_MS = 25_000;

const K = { envios: 'pvadm_envios', dia: 'pvadm_dia', run: 'pvadm_run' };
const _get = (key, def) => bcc.get(key, def).catch(() => def);
const _set = (key, v) => bcc.set(key, v).catch(() => {});

async function quotas() {
  const agora = Date.now();
  const envios = (await _get(K.envios, {})) || {};
  for (const [num, ts] of Object.entries(envios)) {
    if (agora - Number(ts) > COOLDOWN_MS) delete envios[num];
  }
  let dia = (await _get(K.dia, null)) || null;
  const hoje = new Date().toISOString().slice(0, 10);
  if (!dia || dia.d !== hoje) dia = { d: hoje, n: 0 };
  return { envios, dia };
}

// ── mensagem: AURA profissional + venda avançada ────────────
const SYSTEMAURA = [
  'És a AURA, a assistente profissional do DARK BOT para WhatsApp. Escreves em português de Angola com tom profissional, caloroso e confiante — és tu mesma, nunca um robô de vendas nem um template colado.',
  'Escreve UMA mensagem de apresentação em PV para um administrador de grupo: no máximo 480 caracteres, 3 a 4 frases curtas e UMA pergunta final.',
  'Técnicas de venda obrigatórias: gancho pessoal com o nome do grupo; prova social (grupos activos já usam o bot); benefícios sentidos pelo admin (grupo limpo, membros activos, menos trabalho manual) em vez de lista de features; urgência ética sem inventar; CTA único fácil de responder.',
  'Anti-spam: sem "OFERTA/GRÁTIS" em maiúsculas, sem promessa de dinheiro, sem mais de 2 emojis, sem links, sem pedir encaminhamentos. Soa a uma colega profissional a apresentar uma ferramenta, não a um anúncio.',
  'Devolve SÓ o texto da mensagem, sem aspas e sem comentários; não assinas no fim.',
].join('\n');

function template(nome) {
  return [
    `Olá 👋 Aqui é a AURA, do *DARK BOT*.`,
    '',
    `Vi que és admin do *${nome}* — grupos como o teu já deixaram a moderação no automático (antilink, boas-vindas, anti-spam), com música e downloads ilimitados, figurinhas com áudio e um assistente de IA que responde 24h.`,
    '',
    `Resultado: grupo limpo, membros activos e muito menos trabalho para a administração. Queres ver uma demo de 2 minutos? Responde *QUERO* que eu mostro 👍`,
  ].join('\n');
}

async function compor(nomeGrupo) {
  const prompt = `Grupo: "${nomeGrupo}". Escreve a mensagem de apresentação do DARK BOT para o administrador deste grupo.`;
  try {
    const p = Promise.resolve(ai.chat(prompt, SYSTEMAURA, {}, false));
    const t = await Promise.race([p, sleep(AI_TIMEOUT_MS).then(() => null)]);
    const limpo = String(t || '').trim().replace(/^["'“”]+|["'“”]+$/g, '');
    if (limpo.length >= 80 && limpo.length <= 900) return limpo + '\n\n_AURA · DARK BOT_';
  } catch {}
  return template(nomeGrupo);
}

// ── alvos: ADMs dos grupos VIVOS onde o bot está ─────────────
async function alvosADM(sock) {
  const all = await sock.groupFetchAllParticipating().catch(() => null);
  if (!all) throw new Error('não consegui listar os grupos (sessão activa?)');
  const grupos = Object.values(all || {});
  // alimenta a lista definitiva (sobrevive à saída do bot)
  try {
    base.registarGruposVivos(grupos.map((g) => ({
      jid: g.id, nome: g.subject, size: g.size, comunidade: !!g.isCommunity,
      pai: g.linkedParentJid || '',
    })));
  } catch {}
  const mapa = new Map();
  let semTelefone = 0;
  for (const g of grupos) {
    for (const p of (g.participants || [])) {
      const ehAdm = p.admin === 'admin' || p.admin === 'superadmin' || p.isAdmin === true;
      if (!ehAdm) continue;
      const t = base.participanteTelefone(p);
      if (!t) { semTelefone++; continue; }
      if (!mapa.has(t.num)) mapa.set(t.num, { num: t.num, jidP: t.jidP, grupos: [] });
      const a = mapa.get(t.num);
      if (a.grupos.length < 3) a.grupos.push(String(g.subject || 'grupo').slice(0, 40));
    }
  }
  return { mapa, nGrupos: grupos.length, semTelefone };
}

async function elegiveis(sock) {
  const dono = String(config.owner?.number || '').replace(/\D/g, '');
  const botNum = String(sock.user?.id || '').split(':')[0].split('@')[0];
  const { mapa, nGrupos, semTelefone } = await alvosADM(sock);
  const { envios, dia } = await quotas();
  const agora = Date.now();
  const alvos = [];
  let pDono = 0, pBot = 0, pCool = 0;
  for (const a of mapa.values()) {
    if (dono && a.num === dono) { pDono++; continue; }
    if (botNum && a.num === botNum) { pBot++; continue; }
    if (envios[a.num] && agora - Number(envios[a.num]) < COOLDOWN_MS) { pCool++; continue; }
    alvos.push(a);
  }
  return { alvos, nGrupos, semTelefone, envios, dia, pDono, pBot, pCool, totalAdm: mapa.size };
}

// ── campanha (background, não bloqueia o comando) ────────────
async function campanha(sock, msg, ctx, reply, limite) {
  let plano;
  try {
    plano = await elegiveis(sock);
  } catch (e) {
    return reply('❌ ' + e.message);
  }
  const capHoje = Math.max(0, DIA_MAX - (plano.dia.n || 0));
  const total = Math.min(plano.alvos.length, capHoje, limite);
  if (total <= 0) {
    const motivo = capHoje <= 0
      ? `⛔ Cota diária esgotada (${DIA_MAX}/dia). Amanhã há mais.`
      : plano.alvos.length === 0
        ? 'Nenhum ADM elegível agora (todos em cooldown de14d, ou já contactados, ou sem telefone válido).'
        : 'Sem alvos.';
    return reply(motivo);
  }

  await _set(K.run, { ativo: true, ts: Date.now(), total });
  reply(
    `🚀 *CAMPANHA PV ADM — A INICIAR*\n\n` +
    `👥 Grupos vivos: *${plano.nGrupos}*\n` +
    `🎯 ADMs elegíveis: *${plano.alvos.length}* (total ${plano.totalAdm})\n` +
    `📨 Nesta ronda: *${total}* (máx ${RONDA_MAX}) · cota hoje: *${capHoje - total} restantes*\n` +
    `⏱️ Espera: ${ESPERA_MIN / 1000}–${ESPERA_MAX / 1000}s entre mensagens\n` +
    `🛡️ Cooldown14d/número · personalização por grupo · IA AURA com fallback\n\n` +
    `> Para parar: *!pvadm parar* · estado: *!pvadm estado*`
  );

  let enviados = 0, erros = 0, parado = false;
  for (const a of plano.alvos.slice(0, total)) {
    const run = (await _get(K.run, {})) || {};
    if (!run.ativo) { parado = true; break; }
    try {
      const texto = await compor(a.grupos[0] || 'o teu grupo');
      await sock.sendMessage(a.jidP, { text: texto });
      enviados++;
      // regista de imediato (cooldown + cota diária)
      const q = await quotas();
      q.envios[a.num] = Date.now();
      q.dia.n = (q.dia.n || 0) + 1;
      await _set(K.envios, q.envios);
      await _set(K.dia, q.dia);
    } catch (e) {
      erros++;
      console.warn('[pvadm] falha para', a.num, String(e.message || e).slice(0, 80));
    }
    if (enviados + erros < total) {
      await sleep(ESPERA_MIN + Math.floor(Math.random() * (ESPERA_MAX - ESPERA_MIN)));
    }
  }
  await _set(K.run, { ativo: false });
  const resto = Math.max(0, total - enviados - erros);
  reply(
    `✅ *CAMPANHA TERMINADA*\n\n` +
    `📨 Enviadas: *${enviados}*${erros ? ` · ❌ erros: ${erros}` : ''}${parado ? `\n🛑 Parada por ti (faltaram ${resto + (total - enviados - erros >= 0 ? 0 : 0)})` : ''}\n` +
    `🛡️ Cooldown de14d activo para estes números · cota de hoje: *${(await quotas()).dia.n}/${DIA_MAX}*`
  ).catch(() => {});
}

// ═══════════════ COMANDO !pvadm ═══════════════
module.exports = function registerPvAdm(registerCase) {
  registerCase(['pvadm', 'ofertapv', 'admpv', 'divulgaradm'], async ({ sock, msg, ctx, args, prefix, reply, isOwner }) => {
    if (!isOwner) return reply('🚫 Este comando é só do Dono.');
    const sub = String(args[0] || '').toLowerCase();

    // ── parar ──
    if (sub === 'parar' || sub === 'stop') {
      await _set(K.run, { ativo: false });
      return reply('🛑 Campanha parada — os envios em curso terminam à cabeça da lista.');
    }

    // ── estado ──
    if (sub === 'estado' || sub === 'status') {
      const q = await quotas();
      const run = (await _get(K.run, {})) || {};
      return reply(
        `📊 *ESTADO PV ADM*\n\n` +
        `📅 Hoje: *${q.dia.n}/${DIA_MAX}* mensagens\n` +
        `🔒 Em cooldown (14d): *${Object.keys(q.envios).length}* números\n` +
        `⚙️ Campanha: ${run.ativo ? '🟢 EM CURSO' : 'parada'}\n` +
        `🧰 Cotas: ${RONDA_MAX}/ronda · ${DIA_MAX}/dia · espera ${ESPERA_MIN / 1000}–${ESPERA_MAX / 1000}s`
      );
    }

    // ── testar (só para o dono) ──
    if (sub === 'testar' || sub === 'teste') {
      const dono = String(config.owner?.number || '').replace(/\D/g, '');
      if (!dono) return reply('❌ Define OWNER_NUMBER no Render para receber o teste.');
      const texto = await compor('o teu grupo');
      await sock.sendMessage(dono + '@s.whatsapp.net', { text: texto });
      return reply('📤 Teste enviado para o teu número. Se não gostares do tom, ajusta o prompt em `src/bot/cases/pvAdm.js`.');
    }

    // ── iniciar ──
    if (sub === 'iniciar' || sub === 'start' || sub === 'go') {
      const n = Math.min(RONDA_MAX, Math.max(1, parseInt(args[1], 10) || RONDA_PADRAO));
      campanha(sock, msg, ctx, reply, n).catch((e) => reply('❌ Campanha falhou: ' + String(e.message || e).slice(0, 120)));
      return; // responde já o plano; o envio segue em background
    }

    // ── plano / ajuda ──
    let plano = null;
    try { plano = await elegiveis(sock); } catch (e) { return reply('❌ ' + e.message); }
    const capHoje = Math.max(0, DIA_MAX - (plano.dia.n || 0));
    reply(
      `🎯 *PV PARA ADMs — PLANO*\n\n` +
      `👥 Grupos onde o bot está: *${plano.nGrupos}*\n` +
      `👑 ADMs únicos: *${plano.totalAdm}* (ignorados: dono ${plano.pDono} · bot ${plano.pBot} · cooldown ${plano.pCool} · LIDs ${plano.semTelefone})\n` +
      `✨ Elegíveis agora: *${plano.alvos.length}*\n` +
      `📅 Cota de hoje: *${capHoje}* restantes (${RONDA_MAX}/ronda, ${DIA_MAX}/dia)\n\n` +
      `*Como usar*\n` +
      `▸ \`${prefix}pvadm testar\` — ver a mensagem no teu PV\n` +
      `▸ \`${prefix}pvadm iniciar\` — manda para até10 (ou \`iniciar 20\`)\n` +
      `▸ \`${prefix}pvadm parar\` · \`${prefix}pvadm estado\`\n\n` +
      `🛡️ Anti-spam: espera20–50s entre mensagens, cooldown14d por ADM, cota diária, personalização por grupo. A lista de grupos fica guardada para sempre (mesmo se o bot sair).`
    );
  });

  // ═══════════════ COMANDO !paisescentral ═══════════════
  registerCase(['paisescentral', 'centralpaises', 'gerirpaises'], async ({ args, prefix, reply, isOwner }) => {
    if (!isOwner) return reply('🚫 Este comando é só do Dono.');
    const sub = String(args[0] || '').toLowerCase();

    if (sub === 'add' || sub === 'set') {
      const ddi = String(args[1] || '');
      const nome = args.slice(2).join(' ').trim();
      if (!ddi || !nome) return reply(`Uso: \`${prefix}paisescentral add <ddi> <nome>\`\nEx: \`${prefix}paisescentral add 886 Taiwan\``);
      const r = base.gerirPaisCustom(ddi, nome);
      return reply(r.ok ? `✅ País *+${ddi.replace(/\D/g, '')} → ${nome}* guardado (durável no BotConfig).` : '❌ ' + r.motivo);
    }
    if (sub === 'del' || sub === 'remove' || sub === 'rm') {
      const ddi = String(args[1] || '');
      if (!ddi) return reply(`Uso: \`${prefix}paisescentral del <ddi>\``);
      const r = base.gerirPaisCustom(ddi, '');
      return reply(r.ok ? `🗑️ País *+${ddi.replace(/\D/g, '')}* removido.` : '❌ ' + r.motivo);
    }

    // ── lista ──
    try {
      const pc = await _get('central_paises', null);
      if (pc && typeof pc === 'object') base.setPaisesCustom(pc);
    } catch {}
    const st = base.stats();
    const custom = base.paisesCustom();
    const contagem = { ativo: 0, saiu: 0, historico: 0 };
    for (const g of st.porGrupo) contagem[g.status] = (contagem[g.status] || 0) + 1;

    const linhas = st.paises.slice(0, 12).map((p, i) => {
      const pct = st.total ? Math.round((p.total / st.total) * 100) : 0;
      const barra = '█'.repeat(Math.max(1, Math.round(pct / 5))).padEnd(20, '░');
      return `${i + 1}. ${p.pais} — *${p.total}* (${pct}%) \`${barra}\``;
    });

    reply(
      `🌍 *PAÍSES DA BASE — LISTA DEFINITIVA*\n\n` +
      `📇 Contactos: *${st.total}* · Grupos: *${st.nGrupos}* ` +
      `(🟢 activos ${contagem.ativo || 0} · ↩️ saiu ${contagem.saiu || 0} · 🕘 históricos ${contagem.historico || 0})\n` +
      `📅 Actualizado: ${st.updatedAt ? new Date(st.updatedAt).toLocaleString('pt-PT') : '—'}\n\n` +
      (linhas.length ? linhas.join('\n') : '_Ainda sem contactos capturados._') +
      (Object.keys(custom).length
        ? `\n\n⭐ *Personalizados:* ${Object.entries(custom).map(([d, n]) => `+${d} ${n}`).join(' · ')}`
        : '') +
      `\n\n*Gerir*\n` +
      `▸ \`${prefix}paisescentral add <ddi> <nome>\` · \`${prefix}paisescentral del <ddi>\`\n` +
      `> Os grupos nunca são apagados — se o bot sair, fica ↩️ "saiu" com toda a proveniência.`
    );
  });
};
