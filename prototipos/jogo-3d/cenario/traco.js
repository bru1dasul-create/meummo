// O "lápis" da cidade: junta tudo numa malha só. Cada vértice leva cor, um lugar no atlas e a medida da face em metros
// (aBorda), e é isso que deixa a placa de vídeo riscar o contorno das quinas, descascar o reboco e escorrer o musgo sem
// textura por casa.
import * as THREE from 'three';
import * as E from '../comum/estilo.js';

const cores = new Map(), tmp = new THREE.Color();
const linear = (c) => { if (Array.isArray(c)) return c; let v = cores.get(c); if (!v) { tmp.set(c); cores.set(c, (v = [tmp.r, tmp.g, tmp.b])); } return v; };
/** Escurece (k < 1) ou clareia (k > 1) uma cor. */
export const tom = (c, k) => linear(c).map((v) => Math.min(1, v * k * k));
export const mistura = (a, b, t) => { const A = linear(a), B = linear(b); return A.map((v, i) => v + (B[i] - v) * t); };
export const sorteio = (seed) => { let s = (Math.floor(seed * 7919) ^ 0x9e3779b9) >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

const SEM = [5, 5, 10, 10]; // sem risco na borda
export class Lapis {
  constructor(atlas) { this.atlas = atlas; this.p = []; this.n = []; this.c = []; this.uv = []; this.b = []; this.t = []; this.s = []; this.i = []; this.k = []; this.m = new THREE.Matrix4(); this.pilha = []; this.nm = new THREE.Matrix3(); }
  /** Desenha `fn` com a origem em (x, y, z), virado `giro` (radianos; 0 = de frente para +z) e tombado `tomba`. */
  em(x, y, z, giro, fn, tomba = 0) { this.pilha.push(this.m.clone()); this.m.multiply(new THREE.Matrix4().makeTranslation(x, y, z)); if (giro) this.m.multiply(new THREE.Matrix4().makeRotationY(giro)); if (tomba) this.m.multiply(new THREE.Matrix4().makeRotationZ(tomba)); if (this.par) this.par.m = this.m; fn(this); this.m = this.pilha.pop(); if (this.par) this.par.m = this.m; return this; }
  /** Uma peça qualquer. o = { c: cor, tinta: [desgaste, musgo, brilho, tipo], risco: tem contorno? } */
  peca(P, N, UV, B, I, o = {}) {
    const base = this.p.length / 3, v = new THREE.Vector3(), nv = P.length / 3, sum = new Map(), key = (i) => P[i * 3].toFixed(3) + P[i * 3 + 1].toFixed(3) + P[i * 3 + 2].toFixed(3);
    this.nm.getNormalMatrix(this.m);
    for (let i = 0; i < nv; i++) { const k = key(i), a = sum.get(k) || [0, 0, 0]; a[0] += N[i * 3]; a[1] += N[i * 3 + 1]; a[2] += N[i * 3 + 2]; sum.set(k, a); }
    const cor = o.c ? linear(o.c) : [1, 1, 1], T = o.tinta || [0, 0, 0, 0];
    for (let i = 0; i < nv; i++) {
      v.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]).applyMatrix4(this.m); this.p.push(v.x, v.y, v.z);
      v.set(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]).applyMatrix3(this.nm).normalize(); this.n.push(v.x, v.y, v.z);
      v.set(...sum.get(key(i))).applyMatrix3(this.nm).normalize(); this.s.push(v.x, v.y, v.z);
      this.c.push(...(o.cs ? linear(o.cs(i)) : cor)); this.uv.push(UV ? UV[i * 2] : this.atlas.branco[0], UV ? UV[i * 2 + 1] : this.atlas.branco[1]);
      const B4 = B ? B.slice(i * 4, i * 4 + 4) : SEM; this.b.push(...B4); this.t.push(...T);
    }
    for (const j of I) this.i.push(base + j);
    if (o.risco !== false) for (const j of I) this.k.push(base + j);
  }
  /** Face: canto `a`, lados `u` e `v` (a frente é u × v). `cel` = nome no atlas. `verso`: vê dos dois lados. */
  face(a, u, v, o = {}) {
    const U = new THREE.Vector3(...u), V = new THREE.Vector3(...v), n = o.normal ? new THREE.Vector3(...o.normal) : U.clone().cross(V).normalize(), w = U.length(), h = V.length();
    const P = [...a, a[0] + u[0], a[1] + u[1], a[2] + u[2], a[0] + u[0] + v[0], a[1] + u[1] + v[1], a[2] + u[2] + v[2], a[0] + v[0], a[1] + v[1], a[2] + v[2]];
    const N = [n.x, n.y, n.z, n.x, n.y, n.z, n.x, n.y, n.z, n.x, n.y, n.z]; let UV = null;
    if (o.cel) { let [x0, y0, x1, y1] = this.atlas.cel(o.cel); if (o.parte) { const [a0, b0, a1, b1] = o.parte, W = x1 - x0, H = y1 - y0; [x0, y0, x1, y1] = [x0 + W * a0, y0 + H * b0, x0 + W * a1, y0 + H * b1]; } if (o.espelho) [x0, x1] = [x1, x0]; UV = [x0, y0, x1, y0, x1, y1, x0, y1]; }
    const B = o.borda === false ? null : [0, 0, w, h, w, 0, w, h, w, h, w, h, 0, h, w, h];
    this.peca(P, N, UV, B, o.verso ? [0, 1, 2, 0, 2, 3, 0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3], { ...o, risco: o.risco === true });
  }
  /** Caixa. o.sem = letras das faces que não aparecem (f frente +z, k costas, d leste, e oeste, t topo, b baixo); o.cel = { f: 'nome' }. */
  caixa(x0, y0, z0, x1, y1, z1, o = {}) {
    const sem = o.sem ?? 'b', dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, P = [], N = [], UV = [], B = [], I = []; let q = 0;
    const F = { f: [[x0, y0, z1], [dx, 0, 0], [0, dy, 0], [0, 0, 1], dx, dy], k: [[x1, y0, z0], [-dx, 0, 0], [0, dy, 0], [0, 0, -1], dx, dy], d: [[x1, y0, z1], [0, 0, -dz], [0, dy, 0], [1, 0, 0], dz, dy], e: [[x0, y0, z0], [0, 0, dz], [0, dy, 0], [-1, 0, 0], dz, dy], t: [[x0, y1, z1], [dx, 0, 0], [0, 0, -dz], [0, 1, 0], dx, dz], b: [[x0, y0, z0], [dx, 0, 0], [0, 0, dz], [0, -1, 0], dx, dz] };
    for (const f in F) {
      if (sem.includes(f)) continue; const [a, u, v, n, w, h] = F[f], cel = o.cel?.[f], r = cel ? this.atlas.cel(cel) : null, br = this.atlas.branco;
      for (const [s, t] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { P.push(a[0] + u[0] * s + v[0] * t, a[1] + u[1] * s + v[1] * t, a[2] + u[2] * s + v[2] * t); N.push(...n); UV.push(r ? r[0] + (r[2] - r[0]) * s : br[0], r ? r[1] + (r[3] - r[1]) * t : br[1]); if (o.borda === false) B.push(...SEM); else B.push(s * w, t * h, w, h); }
      I.push(q, q + 1, q + 2, q, q + 2, q + 3); q += 4;
    }
    this.peca(P, N, UV, B, I, o);
  }
  /** Cano ou cone em pé, com `lados` lados. */
  cano(x, z, y0, y1, r0, r1 = r0, lados = 8, o = {}) {
    const P = [], N = [], B = [], I = [], h = y1 - y0, sl = (r0 - r1) / h;
    for (let i = 0; i <= lados; i++) { const a = (i / lados) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a); P.push(x + s * r0, y0, z + c * r0, x + s * r1, y1, z + c * r1); N.push(s, sl, c, s, sl, c); B.push(5, o.borda === false ? 5 : 0, 10, o.borda === false ? 10 : h, 5, o.borda === false ? 5 : h, 10, o.borda === false ? 10 : h); if (i < lados) { const j = i * 2; I.push(j, j + 2, j + 3, j, j + 3, j + 1); } }
    if (r1 > 0.001 && !o.semTampa) { const b = P.length / 3; P.push(x, y1, z); N.push(0, 1, 0); B.push(r1, 5, 10, 10); for (let i = 0; i <= lados; i++) { const a = (i / lados) * Math.PI * 2; P.push(x + Math.sin(a) * r1, y1, z + Math.cos(a) * r1); N.push(0, 1, 0); B.push(0, 5, 10, 10); if (i < lados) I.push(b, b + 1 + i, b + 2 + i); } }
    this.peca(P, N, null, B, I, o);
  }
  /** Tubo fino por uma linha de pontos (fio, galho, ferro torto). */
  tubo(pts, r, lados = 3, o = {}) {
    const P = [], N = [], I = [], V = pts.map((p) => new THREE.Vector3(...p)), up = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3();
    V.forEach((p, i) => { d.copy(V[Math.min(V.length - 1, i + 1)]).sub(V[Math.max(0, i - 1)]).normalize(); up.set(0, 1, 0); if (Math.abs(d.y) > 0.9) up.set(1, 0, 0); a.crossVectors(d, up).normalize(); b.crossVectors(a, d); const R = Array.isArray(r) ? r[i] : r; for (let k = 0; k < lados; k++) { const g = (k / lados) * Math.PI * 2, x = Math.cos(g), y = Math.sin(g); const nx = a.x * x + b.x * y, ny = a.y * x + b.y * y, nz = a.z * x + b.z * y; P.push(p.x + nx * R, p.y + ny * R, p.z + nz * R); N.push(nx, ny, nz); if (i) { const q = (i - 1) * lados + k, w = (i - 1) * lados + ((k + 1) % lados); I.push(q, w, w + lados, q, w + lados, q + lados); } } });
    this.peca(P, N, null, null, I, { risco: false, ...o });
  }
  /** Bola achatada e torta (pedra, tufo de musgo). */
  bola(x, y, z, rx, ry, rz, o = {}) {
    const g = new THREE.IcosahedronGeometry(1, o.nivel ?? 1), q = g.attributes.position, P = [], N = [], I = [], r = sorteio(x * 3.1 + z * 7.7 + rx), mapa = new Map(), V = [];
    for (let i = 0; i < q.count; i++) { const k = [q.getX(i), q.getY(i), q.getZ(i)].map((v) => v.toFixed(3)).join(); if (!mapa.has(k)) { const e = 1 + (r() - 0.5) * (o.torto ?? 0.25); mapa.set(k, V.length); V.push([q.getX(i) * e, q.getY(i) * e, q.getZ(i) * e]); } I.push(mapa.get(k)); }
    for (const v of V) { P.push(x + v[0] * rx, y + v[1] * ry, z + v[2] * rz); const n = [v[0] / rx, v[1] / ry, v[2] / rz], l = Math.hypot(...n); N.push(n[0] / l, n[1] / l, n[2] / l); }
    this.peca(P, N, null, null, I, o);
  }
  /** Perfil (lista de [x, y], anti-horário) esticado de z0 a z1 (o carro, o brasão). */
  perfil(pts, z0, z1, o = {}) {
    const forma = pts.map((p) => new THREE.Vector2(...p)), tri = THREE.ShapeUtils.triangulateShape(forma, []), P = [], N = [], B = [], I = []; let q = 0;
    for (const [z, s] of [[z1, 1], [z0, -1]]) { for (const p of pts) { P.push(p[0], p[1], z); N.push(0, 0, s); B.push(...SEM); } for (const t of tri) I.push(...(s > 0 ? [q + t[0], q + t[1], q + t[2]] : [q + t[0], q + t[2], q + t[1]])); q += pts.length; }
    pts.forEach((p, i) => { const r = pts[(i + 1) % pts.length], dx = r[0] - p[0], dy = r[1] - p[1], l = Math.hypot(dx, dy), W = Math.abs(z1 - z0); P.push(p[0], p[1], z1, p[0], p[1], z0, r[0], r[1], z0, r[0], r[1], z1); for (let k = 0; k < 4; k++) N.push(dy / l, -dx / l, 0); B.push(0, 0, W, l, W, 0, W, l, W, l, W, l, 0, l, W, l); I.push(q, q + 1, q + 2, q, q + 2, q + 3); q += 4; });
    this.peca(P, N, null, B, I, o);
  }
  geometria(indices) {
    if (!indices.length) return null; const g = new THREE.BufferGeometry(), F = (a, n) => new THREE.BufferAttribute(new Float32Array(a), n), oito = (a, n) => { const o = new Int8Array((a.length / 3) * 4); for (let i = 0, j = 0; i < a.length; i += 3, j += 4) for (let k = 0; k < 3; k++) o[j + k] = Math.round(a[i + k] * 127); return new THREE.BufferAttribute(o, 4, true); };
    if (!this.buf) { const cor = new Uint8Array((this.c.length / 3) * 4); for (let i = 0, j = 0; i < this.c.length; i += 3, j += 4) for (let k = 0; k < 3; k++) cor[j + k] = Math.round(Math.sqrt(this.c[i + k]) * 255); this.buf = { position: F(this.p, 3), normal: oito(this.n), aCor: new THREE.BufferAttribute(cor, 4, true), uv: F(this.uv, 2), aBorda: F(this.b, 4), aTinta: new THREE.BufferAttribute(new Uint8Array(this.t.map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255))), 4, true), aSmooth: oito(this.s) }; }
    for (const k in this.buf) g.setAttribute(k, this.buf[k]); g.setIndex(this.p.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(indices, 1) : new THREE.Uint16BufferAttribute(indices, 1)); return g;
  }
}

/** A textura do desgaste (repete sem emenda): R manchas grandes, G manchas miúdas, B rachaduras, A escorridos. */
export function texturaDesgaste(n = 256) {
  const d = new Uint8Array(n * n * 4), r = sorteio(5), grade = (c) => { const g = Array.from({ length: c * c }, r); return (x, y) => { x = ((x % 1) + 1) % 1 * c; y = ((y % 1) + 1) % 1 * c; const i = Math.floor(x), j = Math.floor(y), s = (t) => t * t * (3 - 2 * t), u = s(x - i), v = s(y - j), G = (a, b) => g[(b % c) * c + (a % c)]; return (G(i, j) * (1 - u) + G(i + 1, j) * u) * (1 - v) + (G(i, j + 1) * (1 - u) + G(i + 1, j + 1) * u) * v; }; };
  const a = grade(4), b = grade(9), c = grade(20), e = grade(44), f = grade(16), h = grade(37);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const X = x / n, Y = y / n, i = (y * n + x) * 4, g1 = a(X, Y) * 0.55 + b(X, Y) * 0.3 + c(X, Y) * 0.15, g2 = c(X, Y) * 0.5 + e(X, Y) * 0.5, wx = X + (b(X, Y) - 0.5) * 0.12, wy = Y + (a(Y, X) - 0.5) * 0.12, cr = Math.min(Math.abs(b(wx, wy) - 0.5), Math.abs(a(wx + 0.3, wy + 0.1) - 0.52) * 1.5);
    d[i] = g1 * 255; d[i + 1] = g2 * 255; d[i + 2] = Math.min(1, cr * 9) * 255; d[i + 3] = (f(X, 0.1) * 0.6 + h(X, 0.6) * 0.4) * 255;
  }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}

/** A tinta da cidade: 3 tons do estilo + risco nas quinas, reboco gasto, tijolo, musgo e janela acesa. `recorte`: folha, pixo, roupa. */
export function tintaCidade(atlas, desgaste, U, { recorte = false } = {}) {
  const m = E.paint({ map: atlas.textura, alphaTest: recorte ? 0.42 : 0 });
  if (recorte) { m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -2; }
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, { uDesgaste: { value: desgaste } });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 aBorda; attribute vec4 aTinta; attribute vec4 aCor; varying vec4 vBorda; varying vec4 vTinta; varying vec3 vCor; varying vec3 vPe; varying vec3 vNo; uniform float uTempo;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vBorda = aBorda; vTinta = aTinta; vCor = aCor.rgb * aCor.rgb; vPe = position; vNo = normal;
      ${recorte ? 'float balanco = sin(uTempo * 1.7 + position.x * 1.3 + position.z * 0.9) + 0.5 * sin(uTempo * 3.1 + position.x * 2.7); transformed.xz += vec2(0.5, 0.86) * balanco * aTinta.x * 0.12;' : ''}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec4 vBorda; varying vec4 vTinta; varying vec3 vCor; varying vec3 vPe; varying vec3 vNo; uniform sampler2D uDesgaste; uniform float uAceso; uniform float uTraco; uniform vec4 uCorte[3]; uniform float uAltoCorte, uPerto; float risco = 0.0;`)
      .replace('#include <map_fragment>', `if (vPe.y > 0.6 && 1.0 / gl_FragCoord.w < uPerto) discard; // colado na câmera: some inteiro
      if (vPe.y > uAltoCorte) for (int i = 0; i < 3; i++) if (vPe.x > uCorte[i].x && vPe.x < uCorte[i].z && vPe.z > uCorte[i].y && vPe.z < uCorte[i].w) discard;
      #include <map_fragment>
      diffuseColor.rgb *= vCor;
      ${recorte ? '' : `
      vec2 dB = min(vBorda.xy, vBorda.zw - vBorda.xy); float dist = min(dB.x, dB.y);
      if (vTinta.x + vTinta.y + vTinta.w > 0.01) {
        float vTopo = vNo.y; vec2 muv = vTopo > 0.5 ? vPe.xz : vec2(abs(vNo.z) > 0.5 ? vPe.x : vPe.z + 3.3, vPe.y);
        vec4 dg = texture2D(uDesgaste, muv * 0.16), dm = texture2D(uDesgaste, muv * 0.55 + 0.37);
        float alto = vBorda.w - vBorda.y;
        // tijolo sem reboco (tipo 1) ou aparecendo no descascado
        vec2 tj = muv / vec2(0.42, 0.21); tj.x += step(1.0, mod(tj.y, 2.0)) * 0.5; vec2 tf = fract(tj); float junta = 1.0 - step(0.07, tf.x) * step(0.13, tf.y);
        vec3 barro = mix(vec3(0.42, 0.13, 0.055) * (0.75 + 0.5 * fract(sin(dot(floor(tj), vec2(12.99, 78.23))) * 437.5)), vec3(0.33, 0.30, 0.27), junta);
        float velho = dg.r * 0.86 + dm.r * 0.14;
        if (vTopo < 0.5) {
          diffuseColor.rgb = mix(diffuseColor.rgb, barro, step(0.5, vTinta.w));
          diffuseColor.rgb *= mix(1.0, 0.80 + 0.32 * dg.g + 0.12 * dm.r, min(1.0, vTinta.x * 1.6));
          // reboco caído: miolo cinza com beirada escura (a tinta quebra em placas)
          float lim = 1.0 - 0.52 * vTinta.x + (vBorda.y > 1.4 ? 0.05 : -0.05 * vTinta.x); float falha = velho + dm.g * 0.05; 
          float dentro = smoothstep(lim - 0.012, lim + 0.012, falha), beira = smoothstep(lim - 0.05, lim - 0.02, falha) - dentro;
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(mix(vec3(0.36, 0.33, 0.29), barro, smoothstep(lim + 0.05, lim + 0.07, falha)), vec3(0.23, 0.075, 0.025) * (0.7 + 0.7 * dm.g), step(0.15, vTinta.w)), dentro * (1.0 - step(0.5, vTinta.w)));
          risco = max(risco, beira * 0.55 * (1.0 - step(0.5, vTinta.w)));
          // rachadura fina
          risco = max(risco, (1.0 - smoothstep(0.03, 0.09, dg.b)) * step(0.56, dm.r) * 0.6 * vTinta.x);
          // sujeira que sobe do chão e escorre da laje
          diffuseColor.rgb *= 1.0 - 0.38 * vTinta.x * (1.0 - smoothstep(0.1, 0.55 + dg.a * 0.5, vBorda.y));
          diffuseColor.rgb *= 1.0 - 0.30 * vTinta.x * (1.0 - smoothstep(0.0, 0.4 + dm.a * 1.6, alto));
          // musgo escorrendo de cima, em dentes
          float gota = texture2D(uDesgaste, vec2(muv.x * 0.21, 0.5)).a, gota2 = texture2D(uDesgaste, vec2(muv.x * 0.043 + 0.4, 0.5)).a; float dente = (smoothstep(0.42, 0.78, gota) * 1.0 * gota2 + smoothstep(0.3, 0.8, gota2) * 0.32 + (dm.g - 0.5) * 0.16) * vTinta.y * 1.5 * min(1.0, vBorda.w * 0.55 + 0.12), d2 = dente - alto; 
          float mg = smoothstep(0.0, 0.03, d2); vec3 verde = mix(vec3(0.075, 0.14, 0.022), vec3(0.17, 0.27, 0.045), step(0.6, dm.g));
          diffuseColor.rgb = mix(diffuseColor.rgb, verde, mg); risco = max(risco, (smoothstep(-0.035, 0.0, d2) - mg) * 0.55);
        } else {
          diffuseColor.rgb *= 0.78 + 0.4 * dg.g; float lim = 1.0 - 0.56 * vTinta.y - 0.10 * (1.0 - smoothstep(0.0, 0.5, dist)), f2 = velho + dm.g * 0.06; float mg = smoothstep(lim - 0.01, lim + 0.01, f2);
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.075, 0.14, 0.022), vec3(0.17, 0.27, 0.045), step(0.6, dm.g)), mg); risco = max(risco, (smoothstep(lim - 0.035, lim - 0.01, f2) - mg) * 0.5);
          risco = max(risco, (1.0 - smoothstep(0.03, 0.1, dg.b)) * step(0.5, dm.r) * 0.55 * vTinta.x * (1.0 - mg));
        }
      }
      float px = fwidth(dist) * 0.8, lw = uTraco * clamp(vViewPosition.z / 9.0, 0.6, 2.4);
      risco = max(risco, (1.0 - smoothstep(lw - px, lw + px, dist)) * 0.92);`}
      if (vTinta.z > 0.95) diffuseColor.rgb = mix(dot(diffuseColor.rgb, vec3(0.3, 0.5, 0.2)) * vec3(0.32, 0.5, 0.62), diffuseColor.rgb, ${recorte ? '1.0' : 'uAceso'});`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance += diffuseColor.rgb * vTinta.z * uAceso * ${recorte ? '0.7' : '0.95'};`)
      .replace('#include <opaque_fragment>', `outgoingLight = mix(outgoingLight, vec3(0.012, 0.008, 0.018), risco);
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'cidade' + recorte; return m;
}
