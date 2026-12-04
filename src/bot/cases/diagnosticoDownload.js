/**
 * DIAGNÓSTICO DE DOWNLOADS
 * Comando: !diagnostico / !diagdownload / !testdownload
 * 
 * Testa todos os motores de download e mostra o estado
 */

'use strict';

const { spawnSync } = require('child_process');
const path = require('path');
const os = require('os');
const fs = require('fs');

module.exports = function registerDiagnosticoCases(registerCase) {

  registerCase(['diagnostico', 'diagdownload', 'testdownload', 'diagdl', 'testdl'],
    async ({ sock, msg, ctx, prefix, reply, react, isOwner }) => {
      if (!isOwner) return reply('❌ Apenas o dono pode usar este comando.');
      
      react('🔍');
      
      let resultado = '🔍 *DIAGNÓSTICO DE DOWNLOADS*\n\n';
      resultado += '═══════════════════════\n\n';
      
      const testes = [];
      let ok = 0, falhou = 0;

      // 1. ffmpeg
      try {
        const r = spawnSync('ffmpeg', ['-version'], { timeout: 3000, stdio: 'pipe' });
        if (r.status === 0) {
          const ver = r.stdout.toString().split('\n')[0].slice(0, 40);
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
          resultado += '✅ *ffmpeg-static:* ' + st.slice(-40) + '\n';
          ok++;
        } else {
          resultado += '❌ *ffmpeg-static:* Binário não existe\n';
          falhou++;
        }
      } catch (e) {
        resultado += '❌ *ffmpeg-static:* ' + e.code + '\n';
        falhou++;
      }

      // 4. yt-dlp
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
          resultado += '❌ *' + label + ':* ' + e.code + '\n';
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
        
        if (!ok || falhou > 3) {
          resultado += '🔧 *Para corrigir no servidor:*\n\n';
          resultado += '```bash\n';
          resultado += '# Instalar ffmpeg\n';
          resultado += 'apt update && apt install -y ffmpeg\n\n';
          resultado += '# Instalar yt-dlp\n';
          resultado += 'pip3 install --break-system-packages yt-dlp\n\n';
          resultado += '# Instalar dependências npm\n';
          resultado += 'cd /caminho/do/bot\n';
          resultado += 'npm install\n';
          resultado += '```\n\n';
        }
        
        resultado += '💡 *Dica:* O motor principal é o *yt-dlp*.\n';
        resultado += 'Se estiver instalado, o !play deve funcionar.\n';
      } else {
        resultado += '✅ *Tudo pronto!* Os downloads devem funcionar.\n\n';
        resultado += '🎵 Testa com: `!play teste`\n';
      }

      await reply(resultado);
      react('✅');
    }
  );

  // !testplay - Teste rápido de download
  registerCase(['testplay', 'testdl', 'testdownload2'],
    async ({ sock, msg, ctx, args, prefix, reply, react, isOwner }) => {
      if (!isOwner) return reply('❌ Apenas o dono pode usar este comando.');
      
      const query = args.join(' ') || 'Never Gonna Give You Up';
      react('🧪');
      
      await reply('🧪 *A testar download...*\n\n🔍 Busca: ' + query);
      
      try {
        const systemZeroPlay = require('../systemZeroPlay');
        const ytdl = require('../ytdl');
        
        // Teste 1: Busca
        reply('📡 Teste 1/4: Busca...');
        const searchData = await systemZeroPlay.ytsearch(query);
        if (!searchData?.resultados?.length) {
          return reply('❌ Nenhum resultado encontrado para: ' + query);
        }
        const video = searchData.resultados[0];
        await reply('✅ Busca OK: ' + video.title.slice(0, 50));
        
        // Teste 2: SystemZone API
        reply('📡 Teste 2/4: SystemZone API...');
        try {
          const result = await systemZeroPlay.ytAudio(video.youtube_url, '128k');
          await reply('✅ SystemZone OK: ' + (result.source || 'desconhecida'));
        } catch (e) {
          await reply('⚠️ SystemZone falhou: ' + e.message.slice(0, 80));
        }
        
        // Teste 3: ytdl local
        reply('📡 Teste 3/4: Motor local (ytdl)...');
        try {
          const result = await ytdl.getAudio(video.youtube_url, '128k');
          await reply('✅ ytdl OK: ' + (result.source || 'desconhecida') + ' | ' + result.buffer.length + ' bytes');
        } catch (e) {
          await reply('⚠️ ytdl falhou: ' + e.message.slice(0, 80));
        }
        
        react('✅');
        await reply('🧪 *Teste concluído!* Verifica os resultados acima.');
        
      } catch (e) {
        react('❌');
        await reply('❌ Erro no teste: ' + e.message);
      }
    }
  );
};
