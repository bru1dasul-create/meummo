// Confere o passeio sozinho: anda pelo caminho em passos fixos (sem desenhar todo quadro) e avisa se o herói enrosca
const { chromium } = require('playwright');
(async () => {
  const { serve } = await import('../comum/serve.mjs'); const s = await serve(0);
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    const p = await b.newPage({ viewport: { width: 640, height: 360 } }); p.on('pageerror', (e) => console.log('ERRO', e.message)); p.on('console', (m) => { if (m.type() === 'error') console.log('erro:', m.text().slice(0, 300)); });
    await p.goto(`http://127.0.0.1:${s.port}/cena/teste.html?foto&q=3`); await p.waitForFunction(() => window.pronto || window.falhou, null, { timeout: 200000 });
    console.log(JSON.stringify(await p.evaluate(() => jogo.walkTest(150))));
  } finally { await b.close(); s.close(); }
})().catch((e) => { console.error('FALHOU', e.message); process.exit(1); });
