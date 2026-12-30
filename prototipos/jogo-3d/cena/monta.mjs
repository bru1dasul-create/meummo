// Junta o rascunho numa pasta pronta para a página: node cena/monta.mjs  →  cena/saida/{index.html, jogo.js, pecas.json, fotos, pronto/}
// Antes, uma vez (e sempre que mudar o mapa, o chão ou a folha de desenhos): node cena/assa.cjs   e as fotos: cena/fotos.cjs
import { build } from 'esbuild'; // (vem junto com o Vite do projeto)
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { gzipSync } from 'node:zlib'; import { execFileSync } from 'node:child_process';
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '..'), REPO = path.resolve(ROOT, '../..'), THREE = path.join(REPO, 'node_modules/three'), OUT = path.join(HERE, 'saida');
fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(path.join(OUT, 'pronto'), { recursive: true });
await build({
  entryPoints: [path.join(HERE, 'jogo.js')], bundle: true, minify: true, format: 'esm', target: 'es2020', outfile: path.join(OUT, 'jogo.js'), logLevel: 'warning', legalComments: 'inline',
  plugins: [{ name: 'caminhos', setup(b) {
    b.onResolve({ filter: /^three$/ }, () => ({ path: THREE + '/build/three.module.js' }));
    b.onResolve({ filter: /^three\/addons\// }, (a) => ({ path: THREE + '/examples/jsm/' + a.path.slice(13) }));
    b.onResolve({ filter: /^\/(comum|cenario|mata|heroi|cuca|cena|pecas)\// }, (a) => ({ path: ROOT + a.path }));
  } }],
});
// só as peças que o rascunho usa, e do mapa só o que encosta no pedaço (com 14 m de folga)
const table = {}; for (const f of ['heroi.glb', 'arco.glb', 'cuca.glb', 'caldeirao.glb', 'mata/mata.glb']) table['/pecas/' + f] = fs.readFileSync(path.join(ROOT, 'pecas', f)).toString('base64');
const map = JSON.parse(fs.readFileSync(path.join(REPO, 'public/assets/maps-iso/capao.tmj'), 'utf8')), A = { x0: 28 - 14, y0: 24 - 14, x1: 88 + 14, y1: 64 + 14 };
for (const l of map.layers) if (l.objects) l.objects = l.objects.filter((o) => { const pts = o.polygon ?? o.polyline ?? [{ x: 0, y: 0 }, { x: o.width ?? 0, y: o.height ?? 0 }], xs = pts.map((p) => (o.x + p.x) / 32), ys = pts.map((p) => (o.y + p.y) / 32); return Math.max(...xs) >= A.x0 && Math.min(...xs) <= A.x1 && Math.max(...ys) >= A.y0 && Math.min(...ys) <= A.y1; });
table['/dados/mapa.json'] = Buffer.from(JSON.stringify(map)).toString('base64');
fs.writeFileSync(path.join(OUT, 'pecas.json'), JSON.stringify(table));
for (const f of fs.readdirSync(path.join(HERE, 'pronto'))) fs.copyFileSync(path.join(HERE, 'pronto', f), path.join(OUT, 'pronto', f));
for (const f of fs.readdirSync(path.join(HERE, 'figuras'))) fs.copyFileSync(path.join(HERE, 'figuras', f), path.join(OUT, f));
const all = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? all(path.join(d, e.name)) : [path.join(d, e.name)]));
const size = (f) => { const b = fs.readFileSync(f); return /\.(js|json|html)$/.test(f) ? gzipSync(b).length : b.length; }; // (o que desce pela internet: texto vai comprimido)
const game = all(OUT).filter((f) => !/\/(foto|arte)/.test(f)).reduce((s, f) => s + size(f), 0), bytes = fs.statSync(path.join(OUT, 'pecas.json')).size;
fs.writeFileSync(path.join(OUT, 'index.html'), fs.readFileSync(path.join(HERE, 'index.html'), 'utf8').replace('__PLANO__', () => fs.readFileSync(path.join(HERE, 'plano.html'), 'utf8')).replaceAll('__PESO__', (game / 1048576).toFixed(1).replace('.', ',')).replace('__BYTES__', String(bytes)));
for (const f of all(OUT)) console.log(path.relative(OUT, f), Math.round(fs.statSync(f).size / 1024) + ' KB', '→', Math.round(size(f) / 1024) + ' KB pela internet');
console.log('o jogo, pela internet:', (game / 1048576).toFixed(2), 'MB');
