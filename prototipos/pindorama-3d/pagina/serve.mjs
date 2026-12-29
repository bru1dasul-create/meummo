// Mostra a página montada como o claude.ai mostraria: numa pasta (e não na raiz) e com a mesma política de segurança.
//   node serve.mjs <pasta montada> [porta]   ->   http://localhost:3150/a/index.html
import { createReadStream, existsSync, statSync } from 'node:fs';
import http from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';

const root = resolve(process.argv[2] ?? '.');
// (o que não está aqui o claude.ai recusa, com o mesmo erro 415: foi assim com o .tmj dos mapas)
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
  '.md': 'text/markdown',
};
const POLICY = [
  "default-src 'none'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  'font-src https://fonts.gstatic.com data:',
  "img-src 'self' data: blob:",
  "media-src 'self' data: blob:",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "frame-src 'self'",
  "form-action 'none'",
  "base-uri 'self'",
].join('; ');

http
  .createServer((request, response) => {
    const path = decodeURIComponent(new URL(request.url, 'http://x').pathname);
    const file = normalize(join(root, path.slice(3)));
    if (!path.startsWith('/a/') || !file.startsWith(root) || !existsSync(file) || !statSync(file).isFile()) {
      response.writeHead(404);
      return response.end();
    }
    const type = TYPES[extname(file)];
    if (!type) {
      response.writeHead(415);
      return response.end();
    }
    response.writeHead(200, { 'content-type': type, 'content-security-policy': POLICY, 'cache-control': 'no-store' });
    createReadStream(file).pipe(response);
  })
  .listen(Number(process.argv[3] ?? 3150), () => console.log('A página está no ar.'));
