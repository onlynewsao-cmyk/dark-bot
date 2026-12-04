/**
 * DIAGNÓSTICO DE DOWNLOADS v13.26
 * Comandos: !diagnostico / !diagdownload / !testdownload
 * 
 * !diagnostico — testa todos os motores e mostra estado
 * !testplay — teste rápido de download completo
 */

'use strict';

const { spawnSync } = require('child_process');
const path = require('path');
const os = require('os');
const fs = require('fs');

module.exports = function (registerCase, _prefix, _sock, _ctx) {

  // ═══ !diagnostico ═══
  registerCase('diagnostico', 'Diagnóstico de motores de download', ['diagdownload', 'testdownload', 'diagdl', 'testdl'], async (a) => {
    if (!a.isOwner) return a.reply('❌ Apenas o dono pode usar este comando.');
    
    a.react('🔍');
    
    let resultado = '🔍 *DIAGNÓSTICO DE DOWNLOADS*\n\n';
    resultado += '═══════════════════════\n\n';
    
    let ok = 0, falhou = 0;

    // 1. ffmpeg
    try {
      const r = spawnSync('ffmpeg', ['-version'], { timeout: 3000, stdio: 'pipe' });
      if (r.status === 0) {
        const ver = r.stdout.toString().split('\n')[0].slice(0, 50);
        resultado += '✅ *ffmpeg:* ' + ver + '\n';
        ok++;
      } else {
        resultado += '❌ *ffmpeg:* Não encontrado no PATH\n';
        falhou++;
      }
    } catch (e) {
      resultado += '❌ *ffmpeg:* ' + e.message.slice(0, 50) + '\n';
      falhou++;
    }

    // 2. ffprobe
    try {
      const r = spawnSync('ffprobe', ['-version'], { timeout: 3000, stdio: 'pipe' });
      if (r.status === 0) {
        resultado += '✅ *ffprobe:* OK\n';
        ok++;
      } else {
        resultado += '❌ *ffprobe:* Não encontrado\n';
        falhou++;
      }
    } catch (e) {
      resultado += '❌ *ffprobe:* ' + e.message.slice(0, 50) + '\n';
      falhou++;
    }

    // 3. ffmpeg-static (npm)
    try {
      const st = require('ffmpeg-static');
      if (st && fs.existsSync(st)) {
        resultado += '✅ *ffmpeg-static:* ' + path.basename(st) + '\n';
        ok++;
      } else {
        resultado += '❌ *ffmpeg-static:* Binário não existe\n';
        falhou++;
      }
    } catch (e) {
      resultado += '⚠️ *ffmpeg-static:* Não instalado\n';
    }

    // 4. yt-dlp (system)
    try {
      const r = spawnSync('yt-dlp', ['--version'], { timeout: 3000, stdio: 'pipe' });
      if (r.status === 0) {
        resultado += '✅ *yt-dlp:* v' + r.stdout.toString().trim() + '\n';
        ok++;
      } else {
        resultado += '❌ *yt-dlp:* Não encontrado no PATH\n';
        falhou++;
      }
    } catch (e) {
      resultado += '❌ *yt-dlp:* ' + e.message.slice(0, 50) + '\n';
      falhou++;
    }

    // 5. yt-dlp (pip user)
    try {
      const userBin = path.join(os.homedir(), '.local', 'bin', 'yt-dlp');
      if (fs.existsSync(userBin)) {
        const r = spawnSync(userBin, ['--version'], { timeout: 3000, stdio: 'pipe' });
        if (r.status === 0) {
          resultado += '✅ *yt-dlp (pip):* v' + r.stdout.toString().trim() + '\n';
          ok++;
        } else {
          resultado += '⚠️ *yt-dlp (pip):* Existe mas não funciona\n';
        }
      } else {
        resultado += '⚠️ *yt-dlp (pip):* Não instalado via pip\n';
      }
    } catch (e) {
      resultado += '⚠️ *yt-dlp (pip):* ' + e.message.slice(0, 50) + '\n';
    }

    // 6. python3
    try {
      const r = spawnSync('python3', ['--version'], { timeout: 3000, stdio: 'pipe' });
      if (r.status === 0) {
        resultado += '✅ *python3:* ' + r.stdout.toString().trim() + '\n';
        ok++;
      } else {
        resultado += '❌ *python3:* Não encontrado\n';
        falhou++;
      }
    } catch (e) {
      resultado += '❌ *python3:* ' + e.message.slice(0, 50) + '\n';
      falhou++;
    }

    resultado += '\n═══════════════════════\n';
    resultado += '📦 *PACOTES NPM*\n\n';

    // 7. Pacotes npm
    const pkgs = [
      ['yt-search', 'yt-search'],
      ['@distube/ytdl-core', 'ytdl-core'],
      ['youtubei.js', 'youtubei.js'],
      ['wa-sticker-formatter', 'wa-sticker'],
      ['sharp', 'sharp'],
      ['node-webpmux', 'webpmux'],
    ];
    
    for (const [pkg, label] of pkgs) {
      try {
        require(pkg);
        resultado += '✅ *' + label + ':* OK\n';
        ok++;
      } catch (e) {
        resultado += '❌ *' + label + ':* Não instalado\n';
        falhou++;
      }
    }

    resultado += '\n═══════════════════════\n';
    resultado += '🌐 *APIs EXTERNAS*\n\n';

    // 8. SystemZone
    const szUrl = (process.env.SYSTEMZONE_API_URL || 'https://systemzone.store').replace(/\/$/, '');
    const szKey = process.env.SYSTEMZONE_API_KEY || 'freekey';
    resultado += 'ℹ️ *SystemZone:* ' + szUrl + '\n';
    resultado += '   Key: ' + (szKey === 'freekey' ? 'free (limitada)' : 'custom') + '\n';

    resultado += '\n═══════════════════════\n\n';
    resultado += '📊 *RESUMO:* ' + ok + ' OK / ' + falhou + ' FALHOU\n\n';

    if (falhou > 0) {
      resultado += '⚠️ *PROBLEMAS DETECTADOS*\n\n';
      resultado += '🔧 *Para corrigir no servidor:*\n\n';
      resultado += '```bash\n';
      resultado += '# Instalar ffmpeg\n';
      resultado += 'apt update && apt install -y ffmpeg\n\n';
      resultado += '# Instalar yt-dlp\n';
      resultado += 'pip3 install --break-system-packages yt-dlp\n\n';
      resultado += '# Ou via pip --user (sem root)\n';
      resultado += 'pip3 install --user yt-dlp\n';
      resultado += 'export PATH=$PATH:~/.local/bin\n';
      resultado += '```\n\n';
      resultado += '💡 *Dica:* O motor principal é o *yt-dlp*.\n';
      resultado += 'Se estiver instalado, o !play deve funcionar.';
    } else {
      resultado += '✅ *Tudo pronto!* Os downloads devem funcionar.\n\n';
      resultado += '🎵 Testa com: `!play teste`';
    }

    await a.reply(resultado);
    a.react('✅');
  });

  // ═══ !testplay ═══
  registerCase('testplay', 'Teste rápido de download completo', ['testdl', 'testdownload2'], async (a) => {
    if (!a.isOwner) return a.reply('❌ Apenas o dono pode usar este comando.');
    
    const query = (a.text || '').trim() || 'Never Gonna Give You Up';
    a.react('🧪');
    
    await a.reply('🧪 *A testar download...*\n\n🔍 Busca: ' + query);
    
    try {
      // Teste 1: Busca via yt-search
      a.reply('📡 Teste 1/4: Busca (yt-search)...');
      let yts;
      try { yts = require('yt-search'); } catch(e) { return a.reply('❌ yt-search não instalado'); }
      
      const r = await yts(query);
      const video = r.videos?.[0];
      if (!video) return a.reply('❌ Nenhum resultado encontrado para: ' + query);
      await a.reply('✅ Busca OK: ' + video.title.slice(0, 50) + '\n⏱️ ' + video.timestamp + ' | 👁️ ' + video.views.toLocaleString());
      
      // Teste 2: SystemZone API
      a.reply('📡 Teste 2/4: SystemZone API...');
      try {
        const szUrl = (process.env.SYSTEMZONE_API_URL || 'https://systemzone.store').replace(/\/$/, '');
        const szKey = process.env.SYSTEMZONE_API_KEY || 'freekey';
        const resp = await fetch(szUrl + '/api/tools/yta', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + szKey },
          body: JSON.stringify({ url: video.url, quality: '128k' })
        });
        if (resp.ok) {
          const data = await resp.json();
          const audioUrl = data?.result?.download?.url || data?.result?.url;
          if (audioUrl) {
            await a.reply('✅ SystemZone OK: ' + audioUrl.slice(0, 80) + '...');
          } else {
            await a.reply('⚠️ SystemZone: sem URL de download');
          }
        } else {
          await a.reply('⚠️ SystemZone: HTTP ' + resp.status);
        }
      } catch (e) {
        await a.reply('⚠️ SystemZone falhou: ' + e.message.slice(0, 80));
      }
      
      // Teste 3: ytdl local (ytdl.js do bot)
      a.reply('📡 Teste 3/4: Motor local (ytdl.js)...');
      try {
        const ytdlBot = require('../ytdl');
        const result = await ytdlBot.getAudio(video.url, '128k');
        await a.reply('✅ ytdl OK: fonte=' + (result.source || '?') + ' | tamanho=' + (result.buffer.length / 1024).toFixed(0) + 'KB');
      } catch (e) {
        await a.reply('⚠️ ytdl falhou: ' + e.message.slice(0, 100));
      }
      
      // Teste 4: wa-sticker-formatter (para stickers)
      a.reply('📡 Teste 4/4: wa-sticker-formatter...');
      try {
        require('wa-sticker-formatter');
        await a.reply('✅ wa-sticker-formatter: OK');
      } catch(e) {
        await a.reply('⚠️ wa-sticker-formatter: Não instalado');
      }
      
      a.react('✅');
      await a.reply('🧪 *Teste concluído!*');
      
    } catch (e) {
      a.react('❌');
      await a.reply('❌ Erro no teste: ' + e.message.slice(0, 200));
    }
  });
};
