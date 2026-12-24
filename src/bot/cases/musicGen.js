/**
 * DARK BOT — DarkMusic Studio Commands
 * Comandos:
 *   !criar <ideia> [--dur=60] [--bpm=112] [--instrumental] [--lang=pt|en|es] [--engine=...]
 *   !letra <ideia>        → plano completo de estúdio (título, estilo, BPM, tom, letra estruturada)
 *   !musicengines         → lista motores GRÁTIS e PAGOS (status, custo e licença 2026)
 */
'use strict';

const musicGen = require('../musicGen');

module.exports = function registerMusicGenCases(registerCase) {

  registerCase(['musicengines', 'motoresmusica', 'musicstudio'], async ({ reply, prefix }) => {
    const lista = musicGen.listarMotores();
    const gratis = lista.filter(m => m.tipo === 'gratis');
    const pagos = lista.filter(m => m.tipo === 'pago');

    const fmt = (m) => `${m.ready ? '✅' : '⚪'} *${m.nome}* (\`${m.id}\`)\n   💰 ${m.custo}\n   📜 ${m.licenca}\n   🔑 Env: \`${m.envVars.join(', ')}\``;

    return reply([
      '🎛️ *DARKMUSIC STUDIO — MOTORES (2026)*',
      '',
      '🆓 *GRÁTIS / OPEN-SOURCE*',
      ...gratis.map(fmt),
      '',
      '💳 *PAGOS (APIs OFICIAIS)*',
      ...pagos.map(fmt),
      '',
      `▶️ Criar música: \`${prefix}criar afro-pop noturno sobre Luanda --dur=60 --bpm=112\``,
      `✍️ Só letra/plano: \`${prefix}letra kizomba romântica sob a chuva\``,
      `🎚️ Motor específico: \`${prefix}criar ... --engine=fal_acestep\``,
    ].join('\n'));
  });

  registerCase(['letra', 'compor', 'songplan'], async ({ text, prefix, reply, react }) => {
    const q = String(text || '').trim();
    if (!q) return reply(`✍️ Uso: \`${prefix}letra <ideia da música>\`\nEx: \`${prefix}letra afro-house enérgico sobre vencer\``);

    react('✍️').catch(() => {});
    try {
      const { prompt, opts } = musicGen.parsePromptFlags(q);
      const plan = await musicGen.planejarComposicao(prompt, opts);
      react('✅').catch(() => {});
      return reply([
        `🎵 *PLANO DE ESTÚDIO — ${plan.title}*`,
        `🎚️ BPM: *${plan.bpm}*  ·  Tom: *${plan.key}*`,
        `🏷️ Tags: _${plan.tags}_`,
        `🎛️ Estilo: _${plan.style}_`,
        '',
        plan.lyrics || '[Instrumental]',
        '',
        plan.usedAi ? '🤖 _Expandido pela IA produtora do DARK BOT_' : 'ℹ️ _Plano base (configura GROQ_API_KEY/GEMINI_API_KEY para letras completas)_',
        `▶️ Para gerar o áudio: \`${prefix}criar ${prompt}\``,
      ].join('\n'));
    } catch (e) {
      react('❌').catch(() => {});
      return reply('❌ ' + String(e?.message || e).slice(0, 120));
    }
  });

  registerCase(['criar', 'criarmusica', 'gerarmusica', 'aimusic', 'darkmusic'], async ({ sock, msg, ctx, text, prefix, reply, react }) => {
    const q = String(text || '').trim();
    if (!q) {
      return reply([
        '🎛️ *DARKMUSIC STUDIO — CRIAR MÚSICA COM IA*',
        '',
        `Uso: \`${prefix}criar <ideia ou estilo>\``,
        '',
        'Exemplos:',
        `• \`${prefix}criar kizomba moderna sobre saudade em Luanda --bpm=98\``,
        `• \`${prefix}criar synthwave cinematográfico --instrumental --dur=90\``,
        `• \`${prefix}criar pop energético em inglês --lang=en --engine=yue2_hf\``,
        '',
        `Ver motores grátis & pagos: \`${prefix}musicengines\``,
      ].join('\n'));
    }

    react('⏳').catch(() => {});
    try {
      const res = await musicGen.gerarMusica(q);
      const safeName = String(res.plan.title || 'darkmusic').replace(/[/\\?%*:|"<>]/g, '-').slice(0, 60);
      const caption = [
        `🎛️ *${res.plan.title}*`,
        `⚙️ Motor: *${res.engineNome}* (${res.tipo === 'gratis' ? 'Grátis' : 'Pago'})`,
        `🎚️ BPM: *${res.plan.bpm}*  ·  Tom: *${res.plan.key}*${res.mastered ? '  ·  Master -14 LUFS ✅' : ''}`,
        `📜 Licença: _${res.licenca}_`,
      ].join('\n');

      await sock.sendMessage(ctx.remoteJid, { text: caption }, { quoted: msg });
      await sock.sendMessage(ctx.remoteJid, {
        audio: res.buffer,
        mimetype: res.mimetype,
        fileName: `${safeName}.${res.ext}`,
        ptt: false,
      }, { quoted: msg });
      react('✅').catch(() => {});
    } catch (e) {
      react('❌').catch(() => {});
      if (e?.code === 'NO_MUSIC_ENGINE') {
        const plan = e.plan;
        return reply([
          '⚠️ *Nenhum motor de música configurado ainda.*',
          'Configura pelo menos 1 variável no servidor:',
          '• Grátis (HF ZeroGPU): `HF_TOKEN`',
          '• Grátis (GPU própria / MIT): `ACESTEP_API_URL`',
          '• Pago mais barato (~$0.036/3min): `FAL_KEY`',
          '• Pago Google Lyria 3.5: `GEMINI_API_KEY` + `MUSIC_ENABLE_LYRIA=true`',
          '• Pago profissional (stems/WAV): `ELEVENLABS_API_KEY`',
          '',
          plan ? `✍️ *Plano já preparado:* *${plan.title}* (${plan.bpm} BPM, ${plan.key})\n_${plan.style}_` : '',
          `\nUsa \`${prefix}musicengines\` para ver custos e licenças.`,
        ].filter(Boolean).join('\n'));
      }
      return reply('❌ Falha ao gerar música: ' + String(e?.message || e).slice(0, 160));
    }
  });
};
