// Uma prancha do passeio: node cena/volta.cjs saida.png [quantas] [segundos entre elas]
const { chromium } = require('playwright'), fs = require('fs');
(async () => {
  const { serve } = await import('../comum/serve.mjs'); const s = await serve(0), out = process.argv[2], n = +(process.argv[3] || 12), each = +(process.argv[4] || 1.6);
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    const p = await b.newPage({ viewport: { width: 520, height: 260 } }); p.on('pageerror', (e) => console.log('ERRO', e.message));
    await p.goto(`http://127.0.0.1:${s.port}/cena/teste.html?foto&q=1&hora=${process.argv[5] || 'tarde'}`); await p.waitForFunction(() => window.pronto || window.falhou, null, { timeout: 100000 }); const list = [];
    for (let i = 0; i < n; i++) { const st = await p.evaluate((e) => { jogo.walkTest(e, true); return { ...jogo.stats(), x: +jogo.at.x.toFixed(1), z: +jogo.at.z.toFixed(1), yaw: Math.round(jogo.yaw) }; }, each); console.log(JSON.stringify(st)); const f = `${out}.${i}.png`; await p.screenshot({ path: f }); list.push(f); }
    const page = await b.newPage({ viewport: { width: 1560, height: Math.ceil(n / 3) * 260 } }); await page.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(3,520px)">${list.map((f) => `<img src="data:image/png;base64,${fs.readFileSync(f).toString('base64')}">`).join('')}</body>`); await page.screenshot({ path: out }); list.forEach((f) => fs.unlinkSync(f));
  } finally { await b.close(); s.close(); }
})().catch((e) => { console.error('FALHOU', e.message); process.exit(1); });
