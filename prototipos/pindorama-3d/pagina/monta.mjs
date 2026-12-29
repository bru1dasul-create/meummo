// Monta a página de comparação 2.5D x 3D numa pasta FORA do repositório: o jogo com caminhos relativos, o servidor de
// bolso (o servidor de verdade, empacotado para rodar dentro do navegador) e a página.
//   node prototipos/pindorama-3d/pagina/monta.mjs <pasta de saída> [--so-pagina]
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { build as esbuild } from 'esbuild';
import { build as vite } from 'vite';

const here = import.meta.dirname;
const repo = resolve(here, '../../..');
const [target, only] = process.argv.slice(2);
if (!target) throw new Error('Diga a pasta de saída: node monta.mjs <pasta> [--so-pagina]');
const out = resolve(target);
if (!relative(repo, out).startsWith('..')) throw new Error('A pasta de saída tem de ficar fora do repositório.');
const game = join(out, 'jogo');

if (only !== '--so-pagina') {
  await vite({
    configFile: join(repo, 'vite.config.ts'),
    root: join(repo, 'src/client'),
    base: './',
    logLevel: 'warn',
    build: { outDir: game, emptyOutDir: true },
  });
  // o claude.ai não entrega .tmj (erro 415): os mapas vão como .tmj.json, e o bolso.js pede por esse nome
  for (const file of readdirSync(join(game, 'assets'), { recursive: true }))
    if (file.endsWith('.tmj')) renameSync(join(game, 'assets', file), join(game, 'assets', `${file}.json`));
}
// o servidor do jogo num trabalhador do navegador: os arquivos de data/ vão dentro dele e nada é gravado
await esbuild({
  entryPoints: [join(here, 'servidor.ts')],
  outfile: join(game, 'servidor.js'),
  bundle: true,
  minify: true,
  format: 'iife',
  target: 'es2020',
  loader: { '.json': 'text' },
  alias: {
    'node:fs': join(here, 'no/fs.ts'),
    'node:path': join(here, 'no/path.ts'),
    'node:url': join(here, 'no/url.ts'),
    '#src': join(repo, 'src'),
    '#data': join(repo, 'data'),
  },
  define: { 'import.meta.url': '"file:///jogo/src/server/paths.ts"' },
  logLevel: 'warning',
});
// a ligação entra antes do jogo, na página dele
copyFileSync(join(here, 'bolso.js'), join(game, 'bolso.js'));
const index = join(game, 'index.html');
let html = readFileSync(index, 'utf8');
if (!html.includes('bolso.js')) {
  html = html.replace('<script type="module"', '<script src="./bolso.js"></script>\n    <script type="module"');
  if (!html.includes('bolso.js')) throw new Error('Não achei onde pôr o bolso.js no index.html do jogo.');
  writeFileSync(index, html);
}

mkdirSync(join(out, 'fotos'), { recursive: true });
copyFileSync(join(here, 'pagina.html'), join(out, 'index.html'));
const page = readFileSync(join(here, 'pagina.html'), 'utf8');
const scenes = [...page.matchAll(/id: '([a-z]+)',\s*name/g)].flatMap((m) => [`${m[1]}-2d.webp`, `${m[1]}-3d.webp`]);
const turn = Array.from({ length: 24 }, (_, i) => `volta-${String(i).padStart(2, '0')}.webp`);
const missing = [...scenes, ...turn].filter((f) => !existsSync(join(out, 'fotos', f)));
console.log(
  missing.length ? `Pronta. Faltam ${missing.length} fotos (veja fotos.cjs): ${missing.join(' ')}` : 'Pronta.',
);
