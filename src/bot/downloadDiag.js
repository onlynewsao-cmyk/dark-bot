/**
 * DIAGNÓSTICO DE DOWNLOADS — verifica todos os motores disponíveis
 * Executa no arranque e loga o estado de cada motor
 */

'use strict';

const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

function checkMotor(name, fn) {
  try {
    const r = fn();
    return { name, ok: true, detail: r };
  } catch (e) {
    return { name, ok: false, detail: e.message.slice(0, 80) };
  }
}

function diagnosticar() {
  const resultados = [];

  // 1. ffmpeg
  resultados.push(checkMotor('ffmpeg', () => {
    const r = spawnSync('ffmpeg', ['-version'], { timeout: 3000, stdio: 'pipe' });
    if (r.status !== 0) throw new Error('Não encontrado no PATH');
    const linha = r.stdout.toString().split('\n')[0];
    return linha.slice(0, 60);
  }));

  // 2. ffprobe
  resultados.push(checkMotor('ffprobe', () => {
    const r = spawnSync('ffprobe', ['-version'], { timeout: 3000, stdio: 'pipe' });
    if (r.status !== 0) throw new Error('Não encontrado no PATH');
    return 'OK';
  }));

  // 3. ffmpeg-static (npm)
  resultados.push(checkMotor('ffmpeg-static', () => {
    const st = require('ffmpeg-static');
    if (!st || !fs.existsSync(st)) throw new Error('Binário não existe');
    const r = spawnSync(st, ['-version'], { timeout: 3000, stdio: 'pipe' });
    if (r.status !== 0) throw new Error('Binário não funciona');
    return 'OK';
  }));

  // 4. yt-dlp
  resultados.push(checkMotor('yt-dlp', () => {
    const r = spawnSync('yt-dlp', ['--version'], { timeout: 3000, stdio: 'pipe' });
    if (r.status !== 0) throw new Error('Não encontrado no PATH');
    return 'v' + r.stdout.toString().trim();
  }));

  // 5. yt-dlp (user pip)
  resultados.push(checkMotor('yt-dlp (pip user)', () => {
    const userBin = path.join(os.homedir(), '.local', 'bin', 'yt-dlp');
    if (!fs.existsSync(userBin)) throw new Error(userBin + ' não existe');
    const r = spawnSync(userBin, ['--version'], { timeout: 3000, stdio: 'pipe' });
    if (r.status !== 0) throw new Error('Binário não funciona');
    return 'v' + r.stdout.toString().trim();
  }));

  // 6. python3
  resultados.push(checkMotor('python3', () => {
    const r = spawnSync('python3', ['--version'], { timeout: 3000, stdio: 'pipe' });
    if (r.status !== 0) throw new Error('Não encontrado');
    return r.stdout.toString().trim();
  }));

  // 7. npm packages
  const pkgs = [
    'yt-search',
    '@distube/ytdl-core',
    'youtubei.js',
    'wa-sticker-formatter',
    'sharp',
    'node-webpmux',
  ];
  for (const pkg of pkgs) {
    resultados.push(checkMotor(pkg, () => {
      require(pkg);
      return 'OK';
    }));
  }

  // 8. SystemZone API
  resultados.push(checkMotor('SystemZone API', () => {
    const url = (process.env.SYSTEMZONE_API_URL || 'https://systemzone.store').replace(/\/$/, '');
    const key = process.env.SYSTEMZONE_API_KEY || 'freekey';
    return url + ' (key: ' + (key === 'freekey' ? 'free' : 'custom') + ')';
  }));

  // Log do diagnóstico
  console.log('');
  console.log('╔══════════════════════════════════════════════╗');
  console.log('║   DARK BOT — Diagnóstico de Downloads        ║');
  console.log('╠══════════════════════════════════════════════╣');

  let pass = 0, fail = 0;
  for (const r of resultados) {
    const icon = r.ok ? '✅' : '❌';
    if (r.ok) pass++; else fail++;
    console.log(`║  ${icon} ${r.name.padEnd(28)} ${r.detail.slice(0, 40).padEnd(40)} ║`);
  }

  console.log('╠══════════════════════════════════════════════╣');
  console.log(`║  Total: ${pass} OK / ${fail} FALHOU                        ║`);
  console.log('╚══════════════════════════════════════════════╝');
  console.log('');

  if (fail > 0) {
    console.log('⚠️  Alguns motores estão em falta. O !play pode falhar.');
    console.log('');
    console.log('🔧 Para instalar no Ubuntu/Debian:');
    console.log('   apt update && apt install -y ffmpeg python3-pip');
    console.log('   pip3 install --break-system-packages yt-dlp');
    console.log('');
    console.log('🔧 Para instalar via npm (já no package.json):');
    console.log('   npm install');
    console.log('');
  } else {
    console.log('✅ Todos os motores estão disponíveis. Downloads devem funcionar.');
    console.log('');
  }

  return resultados;
}

// Auto-executar no require
setTimeout(() => diagnosticar(), 3000);

module.exports = { diagnosticar };
