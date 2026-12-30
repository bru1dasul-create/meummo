// node mata/gera.mjs — modela as peças e grava os GLBs (um por peça, para ver e editar, e mata.glb com todas, que é o que o jogo baixa)
import fs from 'node:fs'; import zlib from 'node:zlib'; import { PECAS } from './pecas.mjs';
const OUT = new URL('../pecas/mata/', import.meta.url).pathname; fs.mkdirSync(OUT, { recursive: true });
/** GLB com KHR_mesh_quantization: posição e cor em 16 bits, normal e dados em 8. */
export function glb(pieces) {
  const bin = []; let off = 0; const J = { asset: { version: '2.0', generator: 'mata/gera.mjs' }, extensionsUsed: ['KHR_mesh_quantization'], extensionsRequired: ['KHR_mesh_quantization'], scene: 0, scenes: [{ nodes: [] }], nodes: [], meshes: [], materials: [{ name: 'mata', doubleSided: true, pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 1 } }], accessors: [], bufferViews: [], buffers: [] };
  const push = (arr, stride, target) => { const b = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength), pad = (4 - (b.length % 4)) % 4; J.bufferViews.push({ buffer: 0, byteOffset: off, byteLength: b.length, ...(stride ? { byteStride: stride } : {}), target }); bin.push(b, Buffer.alloc(pad)); off += b.length + pad; return J.bufferViews.length - 1; };
  const acc = (o) => J.accessors.push(o) - 1;
  for (const { nome, g, extras } of pieces) {
    const P = g.getAttribute('position'), N = g.getAttribute('normal'), Cc = g.getAttribute('color'), D = g.getAttribute('aDados'), F = g.getAttribute('aFolha'), n = P.count, S = Math.max(...P.array.map(Math.abs)) || 1;
    const p = new Int16Array(n * 4), nn = new Int8Array(n * 4), c = new Uint16Array(n * 4), d = new Int8Array(n * 4), f = new Int8Array(n * 4), lo = [9e9, 9e9, 9e9], hi = [-9e9, -9e9, -9e9];
    for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) { const q = Math.round((P.array[i * 3 + k] / S) * 32767); p[i * 4 + k] = q; lo[k] = Math.min(lo[k], q); hi[k] = Math.max(hi[k], q); nn[i * 4 + k] = Math.round(N.array[i * 3 + k] * 127); c[i * 4 + k] = Math.round(Math.max(0, Cc.array[i * 3 + k]) * 65535); } c[i * 4 + 3] = 65535; d[i * 4] = Math.round(D.array[i * 4] * 127); d[i * 4 + 1] = Math.round(D.array[i * 4 + 1] * 127); d[i * 4 + 2] = D.array[i * 4 + 2] * 30; f[i * 4] = Math.round(Math.max(-1, Math.min(1, F.array[i * 2])) * 127); f[i * 4 + 1] = Math.round(Math.max(-1, Math.min(1, F.array[i * 2 + 1])) * 127); d[i * 4 + 3] = Math.round(D.array[i * 4 + 3] * 127); }
    const idx = new Uint16Array(g.index.array), a = (bv, t, type, extra = {}) => acc({ bufferView: bv, componentType: t, count: n, type, ...extra });
    J.meshes.push({ name: nome, primitives: [{ attributes: { POSITION: a(push(p, 8, 34962), 5122, 'VEC3', { normalized: true, min: lo, max: hi }), NORMAL: a(push(nn, 4, 34962), 5120, 'VEC3', { normalized: true }), COLOR_0: a(push(c, 8, 34962), 5123, 'VEC4', { normalized: true }), _DADOS: a(push(d, 4, 34962), 5120, 'VEC4', { normalized: true }), _FOLHA: a(push(f, 4, 34962), 5120, 'VEC2', { normalized: true }) }, indices: acc({ bufferView: push(idx, 0, 34963), componentType: 5123, count: idx.length, type: 'SCALAR' }), material: 0 }] });
    J.nodes.push({ name: nome, mesh: J.meshes.length - 1, scale: [S, S, S], extras }); J.scenes[0].nodes.push(J.nodes.length - 1);
  }
  const B = Buffer.concat(bin); J.buffers.push({ byteLength: B.length }); let js = Buffer.from(JSON.stringify(J)); js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 32)]);
  const h = Buffer.alloc(12); h.write('glTF', 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(12 + 8 + js.length + 8 + B.length, 8); const ch = (l, t) => { const b = Buffer.alloc(8); b.writeUInt32LE(l, 0); b.writeUInt32LE(t, 4); return b; };
  return Buffer.concat([h, ch(js.length, 0x4e4f534a), js, ch(B.length, 0x004e4942), B]);
}
const all = [], tab = [];
for (const [nome, d] of Object.entries(PECAS)) {
  const m = d.faz(), g = m.geometria(); g.computeBoundingBox(); const b = g.boundingBox, meta = { nota: d.nota, arvore: !!d.arvore, tinta: !!(d.arvore || d.tinta), altura: d.altura ?? null, copa: d.copa ?? null, raio: d.raio ?? null, alturaRaio: d.alturaRaio ?? null };
  all.push({ nome, g, extras: meta }); const f = glb([{ nome, g: m.geometria({ casco: false }), extras: meta }]); fs.writeFileSync(OUT + nome + '.glb', f);
  tab.push({ nome, triangulos: m.tris, contorno: m.hull.length / 3, vertices: m.p.length / 3, kb: +(f.length / 1024).toFixed(1), alt: +b.max.y.toFixed(2), larg: +(b.max.x - b.min.x).toFixed(2) });
}
const tudo = glb(all); fs.writeFileSync(OUT + 'mata.glb', tudo); fs.writeFileSync(new URL('tabela.json', import.meta.url), JSON.stringify(tab)); console.table(tab);
console.log('mata.glb', (tudo.length / 1024).toFixed(0), 'KB; com gzip', (zlib.gzipSync(tudo, { level: 9 }).length / 1024).toFixed(0), 'KB; triângulos somados', tab.reduce((a, t) => a + t.triangulos, 0));
