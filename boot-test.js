/** boot-test E2E — arranca a app com mongo em memória e verifica rotas */
process.env.PORT = '3457';
process.env.MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/boot';
process.env.MONGODB_DB = 'boot';
process.env.NODE_ENV = 'test';
process.env.OWNER_NUMBER = process.env.OWNER_NUMBER || '244923456789';
process.env.OWNER_USERNAME = process.env.OWNER_USERNAME || 'darknet';
process.env.OWNER_PASSWORD = process.env.OWNER_PASSWORD || 'DarkNet@2026';

const { MongoMemoryServer } = require('mongodb-memory-server');
const { spawn } = require('child_process');
const http = require('http');

function get(path, cookie) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: 3457, path, headers: cookie ? { cookie } : {} }, (res) => {
      let body = '';
      res.on('data', (c) => (body += c));
      res.on('end', () => resolve({ status: res.statusCode, body, headers: res.headers }));
    });
    req.on('error', reject);
    req.end();
  });
}

(async () => {
  const mem = await MongoMemoryServer.create({ binary: { version: '7.0.14' } });
  process.env.MONGODB_URI = mem.getUri('boot');
  const child = spawn(process.execPath, ['src/index.js'], {
    cwd: __dirname,
    env: { ...process.env, PORT: '3457', MONGODB_URI: process.env.MONGODB_URI, MONGODB_DB: 'boot' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  child.stdout.on('data', (d) => (log += d));
  child.stderr.on('data', (d) => (log += d));

  let up = null;
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    try { up = await get('/ping'); if (up.status && up.status !== 404) break; } catch {}
  }
  console.log('BOOT /ping =', up && up.status);
  console.log('log tem erros fatais:', /FATAL|Cannot find module|SyntaxError/i.test(log));
  const m = log.match(/\[Cases\] (\d+) cases carregados \| (\d+) fontes/);
  console.log('cases:', m ? m[0] : '(sem linha)');
  console.log('pvAdm aviso de carga:', /\[Cases\] Falha ao carregar pvAdm/.test(log) ? 'FALHOU' : 'nenhum ✓');

  if (up && up.status === 200) {
    const s = await get('/status');
    console.log('/status =', s.status);
    // login + dashboard
    const body = String(new URLSearchParams({ username: process.env.OWNER_USERNAME || 'darknet', password: process.env.OWNER_PASSWORD || 'DarkNet@2026' }));
    const login = await new Promise((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port: 3457, path: '/login', method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded', 'content-length': Buffer.byteLength(body) } }, (res) => {
        let b = ''; res.on('data', (c) => (b += c)); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: b }));
      });
      req.on('error', reject); req.write(String(body)); req.end();    });
    const cookie = (login.headers['set-cookie'] || []).map((c) => c.split(';')[0]).join('; ');
    console.log('login =', login.status, '| cookie:', cookie ? 'sim' : 'NÃO');
    const dash = await get('/dashboard', cookie);
    console.log('/dashboard =', dash.status, '| tem DARK BOT:', /DARK BOT/.test(dash.body));
    // cadeia de diagnóstico do dono: 🔑 deve chegar ao recentLogs via bot.log
    const bs = await get('/api/bot/status', cookie);
    let temChave = false, temPvFree = false;
    try {
      const j = JSON.parse(bs.body);
      const msgs = (j.recentLogs || []).map((l) => l.message).join('\n');
      temChave = msgs.includes('🔑 Dono');
      console.log('recentLogs:', (j.recentLogs || []).length, '| 🔑 presente:', temChave);
      if (temChave) console.log('  ', (msgs.match(/🔑 Dono[^\n]*/) || [''])[0]);
    } catch (e) { console.log('bot/status parse fail:', e.message); }
    console.log('resultado:', up.status === 200 && dash.status === 200 && temChave ? '✅ BOOT E2E OK' : '❌');
  } else {
    console.log('LOG (últimas 40 linhas):\n' + log.split('\n').slice(-40).join('\n'));
    console.log('resultado: ❌ BOOT FALHOU');
  }
  child.kill('SIGTERM');
  await mem.stop();
  process.exit(0);
})().catch((e) => { console.error('ERRO:', e); process.exit(1); });
