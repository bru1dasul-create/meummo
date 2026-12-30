// node cena/fotos.cjs '<lista em JSON>'  — cada foto: { out, hora, w, h, s, fotos: [...] }; tira várias da mesma montagem
// lista = [{ hora: 'tarde', w: 1280, h: 720, s: 1, fotos: [{ out: 'x.png', x, z, yaw, pitch, dist, face, clip, t, cucaClip, cucaT, cucaFace }] }]
const { chromium } = require('playwright'), path = require('path');
(async () => {
  const { serve } = await import('../comum/serve.mjs'); const s = await serve(0), list = JSON.parse(process.argv[2]), page = process.argv[3] || '/cena/teste.html';
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    for (const g of list) {
      const p = await b.newPage({ viewport: { width: g.w || 1280, height: g.h || 720 }, deviceScaleFactor: g.s || 1 });
      p.on('pageerror', (e) => console.log('ERRO', e.message)); p.on('console', (m) => { if (m.type() === 'error') console.log('erro:', m.text().slice(0, 400)); });
      const t0 = Date.now(); await p.goto(`http://127.0.0.1:${s.port}${page}?foto&q=${g.q ?? 0}&hora=${g.hora || 'tarde'}`); await p.waitForFunction(() => window.pronto || window.falhou, null, { timeout: 240000 });
      const f = await p.evaluate(() => window.falhou); if (f) throw new Error(f);
      console.log(g.hora, 'pronto em', ((Date.now() - t0) / 1000).toFixed(1), 's');
      for (const k of g.fotos) { const st = await p.evaluate(async (k) => { if (k.gente !== undefined) await jogo.crowd(k.gente); return jogo.photo(k); }, k); await p.screenshot({ path: k.out }); console.log(path.basename(k.out), JSON.stringify(st)); }
      await p.close();
    }
  } finally { await b.close(); s.close(); }
})().catch((e) => { console.error('FALHOU', e.message); process.exit(1); });
