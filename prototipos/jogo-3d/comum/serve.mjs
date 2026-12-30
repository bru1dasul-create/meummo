// Servidor de arquivos do rascunho: /  = a pasta jogo3d; /three/ = o three do projeto (só leitura); /jogo/ = o repositório (só leitura)
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO = path.resolve(ROOT, '../..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json', '.tmj': 'application/json', '.glb': 'model/gltf-binary', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.css': 'text/css' };
export function serve(port = 0) {
  return new Promise((ok) => {
    const s = http.createServer((q, r) => {
      const p = decodeURIComponent(new URL(q.url, 'http://x').pathname);
      const [base, rest] = p.startsWith('/three/') ? [REPO + '/node_modules/three', p.slice(6)] : p.startsWith('/jogo/') ? [REPO, p.slice(5)] : [ROOT, p];
      const f = path.join(base, path.normalize(rest));
      if (!f.startsWith(base) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end('nada em ' + p); }
      r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' });
      fs.createReadStream(f).pipe(r);
    }).listen(port, '127.0.0.1', () => ok({ port: s.address().port, close: () => s.close() }));
  });
}
if (process.argv[1] === fileURLToPath(import.meta.url)) { const s = await serve(Number(process.argv[2]) || 0); console.log('http://127.0.0.1:' + s.port); }
