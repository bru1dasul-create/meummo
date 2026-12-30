// Os dedos na página pronta (dois ao mesmo tempo, pinça, atirar andando, trocar a hora, sair e voltar, 3D derrubado):
// node cena/dedos.cjs <pasta das fotos>
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const OUT = process.argv[2], SITE = path.join(__dirname, 'saida'), TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.webp': 'image/webp' };
let bad = 0; const check = (name, ok, extra = '') => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'RUIM', name, extra); };
(async () => {
  const s = http.createServer((q, r) => { const p = decodeURIComponent(new URL(q.url, 'http://x').pathname), f = path.join(SITE, p.endsWith('/') ? 'index.html' : p); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const c = await b.newContext({ viewport: { width: 640, height: 300 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, locale: 'pt-BR' }), p = await c.newPage(), cdp = await c.newCDPSession(p);
  p.on('pageerror', (e) => check('sem erro na página', false, e.message));
  await p.addInitScript(() => { window.linhas = []; window.claude = { use: async (n) => (n === 'db' ? { collection: (k) => ({ add: async (d) => { window.linhas.push([k, d]); return {}; } }) } : null) }; });
  const T = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([id, x, y]) => ({ id, x, y })) }), wait = (ms) => p.waitForTimeout(ms);
  const st = () => p.evaluate(() => ({ x: jogo.at.x, z: jogo.at.z, yaw: jogo.yaw, pitch: jogo.pitch, dist: jogo.dist, mov: jogo.moving, tiro: jogo.shot, base: document.getElementById('base').classList.contains('on'), passeio: !!jogo.touring, hora: jogo.hour, dica: document.getElementById('ht').textContent, rola: scrollY }));
  await p.goto(`http://127.0.0.1:${s.address().port}/`); await p.tap('#enter'); await p.waitForFunction(() => window.pronto, null, { timeout: 60000 }); await wait(400);
  await p.evaluate(() => { jogo.fixed = true; }); let a = await st();
  // 1) um dedo anda
  await T('touchStart', [[1, 120, 200]]); await T('touchMove', [[1, 120, 145]]); await wait(1200); let d = await st(); check('um dedo anda', Math.hypot(d.x - a.x, d.z - a.z) > 1, `andou ${Math.hypot(d.x - a.x, d.z - a.z).toFixed(1)} m`); check('a bolinha aparece', d.base); check('o passeio não toma a mão', !d.passeio);
  // 2) o outro dedo gira enquanto o primeiro anda
  await T('touchStart', [[1, 120, 145], [2, 430, 120]]); for (let i = 1; i <= 6; i++) { await T('touchMove', [[1, 120, 145], [2, 430 - i * 15, 120 + i * 4]]); await wait(40); } let e = await st(); check('o outro dedo gira a câmera', Math.abs(e.yaw - d.yaw) > 10, `${(e.yaw - d.yaw).toFixed(0)}°`); check('e o primeiro continua andando', e.mov);
  await T('touchMove', [[1, 120, 145]]); await wait(300); d = await st(); check('soltar o segundo não para o primeiro', d.mov && d.base);
  // 3) atirar andando
  const f = await p.locator('#fire').boundingBox(); await T('touchStart', [[1, 120, 145], [3, f.x + 30, f.y + 30]]); await wait(120); e = await st(); check('atira andando', e.tiro > 0 && e.mov, `tiro ${e.tiro.toFixed(2)}`); await T('touchMove', [[1, 120, 145]]); await wait(200); check('e segue andando depois do tiro', (await st()).mov);
  await T('touchEnd', []); await p.waitForFunction(() => !jogo.moving, null, { timeout: 3000 }).catch(() => null); d = await st(); check('soltar tudo para o herói', !d.mov && !d.base);
  // 4) pinça: dois dedos do lado direito
  await T('touchStart', [[4, 420, 150], [5, 460, 150]]); for (let i = 1; i <= 6; i++) { await T('touchMove', [[4, 420 - i * 8, 150], [5, 460 + i * 8, 150]]); await wait(40); } e = await st(); check('abrir a pinça aproxima', e.dist < d.dist - 0.5, `${d.dist.toFixed(1)} → ${e.dist.toFixed(1)} m`); check('a pinça não gira a câmera', Math.abs(e.yaw - d.yaw) < 1); await T('touchEnd', []); await wait(100);
  check('a página atrás não rola', (await st()).rola === 0);
  if (process.argv[3] === 'curto') { await b.close(); s.close(); console.log(bad ? `${bad} coisa(s) ruim(ns)` : 'tudo certo'); return; }
  // 5) o dedo some no meio (ligação chegando): o herói não anda sozinho
  await T('touchStart', [[6, 120, 200]]); await T('touchMove', [[6, 120, 145]]); await wait(400); await T('touchCancel', []); await p.waitForFunction(() => !jogo.moving, null, { timeout: 3000 }).catch(() => null); d = await st(); check('dedo cancelado para o herói', !d.mov && !d.base);
  await p.screenshot({ path: path.join(OUT, 'dedos-1.png') });
  // 6) trocar a hora
  await p.tap('#hour'); await p.waitForFunction(() => !jogo.busy && jogo.hour === 'noite', null, { timeout: 30000 }); await wait(500); d = await st(); check('troca para a noite', d.hora === 'noite' && (await p.textContent('#hour')) === 'Noite'); await p.screenshot({ path: path.join(OUT, 'dedos-2-noite.png') });
  // 7) sair e voltar
  await p.tap('#leave'); await wait(200); check('sair esconde o jogo', !(await p.isVisible('#palco')) && (await p.evaluate(() => window.jogoParado))); await p.tap('#enter'); await wait(600); check('voltar continua de onde estava', (await p.isVisible('#palco')) && !(await p.evaluate(() => window.jogoParado)));
  // 8) sem encostar: o passeio volta sozinho
  await wait(7500); check('parado 6 s, o passeio começa', (await st()).passeio);
  // 9) o aparelho derruba o 3D
  await p.evaluate(() => document.getElementById('tela').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext()); await wait(600); check('3D derrubado: aviso na tela', await p.isVisible('#over')); await p.screenshot({ path: path.join(OUT, 'dedos-3-caiu.png') }); const rows = await p.evaluate(() => linhas); check('e fica anotado', rows.some((r) => r[0] === 'erros' && r[1].onde === 'memoria'), JSON.stringify(rows.map((r) => [r[0], r[1].onde || r[1].parte])));
  await Promise.all([p.waitForNavigation({ timeout: 8000 }).catch(() => null), p.tap('#o1')]); await wait(500); check('"Abrir mais leve" volta para a porta', await p.isVisible('#enter')); await p.tap('#enter'); await p.waitForFunction(() => window.pronto, null, { timeout: 60000 }); await wait(500); check('e abre na qualidade menor', (await p.evaluate(() => jogo.level)) >= 2, 'nível ' + (await p.evaluate(() => jogo.level)));
  await b.close(); s.close(); console.log(bad ? `${bad} coisa(s) ruim(ns)` : 'tudo certo');
})().catch((e) => { console.error('FALHOU', e.message); process.exit(1); });
