// Pinta o chão e a folha de desenhos aqui e guarda prontos em cena/pronto/*.webp (o celular só baixa): node cena/assa.cjs [hora]
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
(async () => {
  const { serve } = await import('../comum/serve.mjs'); const s = await serve(0), out = path.join(__dirname, 'pronto'), hour = process.argv[2] || 'tarde', only = process.argv[3]; fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    const p = await b.newPage({ viewport: { width: 640, height: 360 } }); p.on('pageerror', (e) => console.log('ERRO', e.message));
    await p.exposeFunction('guarda', (name, data) => { if (only && !name.startsWith(only)) return; const f = path.join(out, (only ? hour + '-' : '') + name + '.webp'), buf = Buffer.from(data.split(',')[1], 'base64'); fs.writeFileSync(f, buf); console.log(path.basename(f), Math.round(buf.length / 1024) + ' KB'); });
    await p.addInitScript(() => { window.assar = (name, c) => { (window.filas ??= []).push(window.guarda(name, c.toDataURL('image/webp', name === 'atlas' ? 0.92 : 0.86))); console.log(name, c.width, c.height); }; });
    p.on('console', (m) => { if (/^(chao|atlas)/.test(m.text())) console.log(m.text()); });
    await p.goto(`http://127.0.0.1:${s.port}/cena/teste.html?foto&hora=${hour}`); await p.waitForFunction(() => window.pronto || window.falhou, null, { timeout: 240000 }); await p.evaluate(() => Promise.all(window.filas ?? []));
  } finally { await b.close(); s.close(); }
})().catch((e) => { console.error('FALHOU', e); process.exit(1); });
