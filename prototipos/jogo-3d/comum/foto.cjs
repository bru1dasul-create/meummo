// node comum/foto.cjs <saida.png> "<glb=/pecas/x.glb&angs=0,45,90&cam=perto&...>"   (os parâmetros do ver.html), ou "/pasta/pagina.html?..." (a página avisa com window.pronto = true)
const { chromium } = require('playwright');
(async () => {
  const { serve } = await import('./serve.mjs'); const s = await serve(0); const [, , out, params] = process.argv;
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    const u = new URLSearchParams(params.split('?')[1] || params), cells = Math.max((u.get('angs') || '0').split(',').length, (u.get('t') || '0').split(',').length);
    const page = params.startsWith('/'); const width = page ? +(u.get('w') || 1280) : +(u.get('w') || 360) * cells, height = +(u.get('h') || (page ? 720 : 480));
    const p = await b.newPage({ viewport: { width, height } }); p.on('pageerror', (e) => console.log('ERRO', e.message)); p.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text()); });
    await p.goto(`http://127.0.0.1:${s.port}` + (page ? params : '/comum/ver.html?' + params)); await p.waitForFunction(() => window.pronto === true, null, { timeout: 120000 });
    await p.screenshot({ path: out }); console.log(JSON.stringify(await p.evaluate(() => window.info || null)));
  } finally { await b.close(); s.close(); }
})().catch((e) => { console.error(e.message); process.exit(1); });
