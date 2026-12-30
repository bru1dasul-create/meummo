// As peças da mata, modeladas por código (só contas: roda no Node ou no navegador). Cada peça é uma malha só, com cor
// por vértice e 4 números por vértice (aDados): borda (-1..1, a tinta escura sai onde |borda| chega a 1), vento (0..1),
// tipo (0 pintado, 1 casco do contorno, 2 brilha sozinho) e fase (sorteio da folha, para cada uma balançar diferente).
import * as THREE from 'three';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), PI = Math.PI, TAU = PI * 2;
export const rng = (s) => () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const C = (h) => new THREE.Color(h); // já sai em luz linear
const shade = (c, k) => c.clone().multiplyScalar(k);
const mix = (a, b, t) => a.clone().lerp(b, Math.min(1, Math.max(0, t)));

const LOBOS = 6; // (a beira do tufo em gomos redondos, como a moita da arte aprovada)
export class Malha {
  constructor(seed = 1) { this.p = []; this.n = []; this.c = []; this.d = []; this.u = []; this.i = []; this.hull = []; this.r = rng(seed); }
  get tris() { return (this.i.length + this.hull.length) / 3; }
  R(a, b) { return a + (b - a) * this.r(); }
  v(p, n, c, borda = 0, vento = 0, tipo = 0, fase = 0, ux = 0, uy = 0) { this.u.push(ux, uy); this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.c.push(c.r, c.g, c.b); this.d.push(borda, vento, tipo, fase); return this.p.length / 3 - 1; }
  t(a, b, c) { this.i.push(a, b, c); }
  q(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  /** O casco do contorno das faces de `from` em diante (cópia do avesso, com a tinta). */
  casco(from) {
    const map = new Map(), g = (k) => { if (!map.has(k)) { const o = k * 3; map.set(k, this.v(V(this.p[o], this.p[o + 1], this.p[o + 2]), V(this.n[o], this.n[o + 1], this.n[o + 2]), C(0x000000), 0, this.d[k * 4 + 1], 1, this.d[k * 4 + 3])); } return map.get(k); };
    const end = this.i.length; for (let k = from; k < end; k += 3) this.hull.push(g(this.i[k]), g(this.i[k + 2]), g(this.i[k + 1]));
  }

  /** Tubo por uma linha de pontos. `raio(t)` e `cor(t, k)`; k = lado. */
  tubo(pts, raio, lados, cor, { casco = true, vento = () => 0, tampa = false, nervura = 0, fase = 0 } = {}) {
    const from = this.i.length, n = pts.length, rows = [], risca = casco && lados >= 5 && raio(0.5) > 0.12 && raio(0.5) < 0.45; let side = null, comp = 0;
    for (let j = 0; j < n; j++) {
      const t = j / (n - 1), dir = pts[Math.min(n - 1, j + 1)].clone().sub(pts[Math.max(0, j - 1)]).normalize();
      if (!side) side = (Math.abs(dir.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0)).cross(dir).normalize(); else side = side.addScaledVector(dir, -side.dot(dir)).normalize();
      const up = dir.clone().cross(side), row = [], r = raio(t); if (j) comp += pts[j].distanceTo(pts[j - 1]);
      for (let k = 0; k <= (risca ? lados : lados - 1); k++) { const a = (k / lados) * TAU, nn = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a)); row.push(this.v(pts[j].clone().addScaledVector(nn, r * (1 + nervura * (k % 2 ? -1 : 1))), nn, cor(t, k % lados), 0, vento(t), risca ? 4 : 0, risca ? r : fase, k / lados, Math.min(1, comp / 8))); }
      rows.push(row);
    }
    for (let j = 0; j < n - 1; j++) for (let k = 0; k < lados; k++) { const a = rows[j][k], b = rows[j][(k + 1) % rows[j].length], c = rows[j + 1][(k + 1) % rows[j].length], d = rows[j + 1][k]; this.q(a, b, c, d); }
    if (tampa) { const l = rows[n - 1]; for (let k = 1; k < lados - 1; k++) this.t(l[0], l[k], l[k + 1]); }
    if (casco) this.casco(from); return this;
  }

  /** Bola amassada (miolo escuro da copa, pedra, chapéu). */
  bola(c, r, cor, { det = 1, amassa = 0, casco = false, corte = -9, vento = 0, faceta = false, tipo = 0, folhagem = false } = {}) {
    const fb = this.r();
    const from = this.i.length, g = new THREE.IcosahedronGeometry(1, det), pos = g.getAttribute('position'), seen = new Map(), j = new Map();
    const idx = []; for (let k = 0; k < pos.count; k++) {
      const u = V().fromBufferAttribute(pos, k), key = u.toArray().map((x) => Math.round(x * 999)).join();
      if (!j.has(key)) j.set(key, 1 + (this.r() - 0.5) * 2 * amassa);
      const m = j.get(key), p = V(c.x + u.x * r.x * m, c.y + Math.max(corte, u.y) * r.y * m, c.z + u.z * r.z * m);
      if (!faceta && seen.has(key)) { idx.push(seen.get(key)); continue; }
      const nn = V(u.x / r.x, u.y / r.y, u.z / r.z).normalize().addScaledVector(UP, casco || faceta ? 0 : 0.5).normalize(), id = this.v(p, nn, cor(u, p), 0, vento, folhagem ? 3 : tipo, folhagem ? fb : 0, folhagem ? ((u.x + u.z * 0.6) * r.x) / 2 : 0, folhagem ? ((u.y * r.y + (u.z - u.x) * 0.4 * r.z)) / 2 : 0); seen.set(key, id); idx.push(id);
    }
    for (let k = 0; k < idx.length; k += 3) {
      const u = [0, 1, 2].map((e) => V().fromBufferAttribute(pos, k + e)); if (u.every((x) => x.y <= corte)) continue;
      this.t(idx[k], idx[k + 1], idx[k + 2]);
      if (faceta) { const P = [0, 1, 2].map((e) => V(...this.p.slice(idx[k + e] * 3, idx[k + e] * 3 + 3))), fn = P[1].clone().sub(P[0]).cross(P[2].clone().sub(P[0])).normalize(); for (let e = 0; e < 3; e++) { const o = idx[k + e] * 3, m = fn.clone().multiplyScalar(0.75).add(V(this.n[o], this.n[o + 1], this.n[o + 2]).multiplyScalar(0.25)).normalize(); this.n[o] = m.x; this.n[o + 1] = m.y; this.n[o + 2] = m.z; } }
    }
    if (casco) this.casco(from); return this;
  }

  /** Um tufo: maço de folhas visto como uma "telha" de beira recortada. É ele que faz a copa de quadrinho. */
  tufo(c, normal, r, cor, { folhas = 8, vale = 0.76, barriga = 0.3, caida = 0.12, massa = null, vento = 0.6, claro = 0.4, giro = null, alongado = 1, tipo = 0, lobos = 0 } = {}) {
    const n = normal.clone().normalize(); let up = UP.clone().addScaledVector(n, -n.y); if (up.lengthSq() < 0.02) up = V(1, 0, 0).addScaledVector(n, -n.x); up.normalize(); const sd = up.clone().cross(n);
    const fase = this.r(), a0 = giro ?? this.r() * TAU, mid = this.v(c.clone().addScaledVector(n, barriga * r), (massa ? massa.clone().lerp(n, 0.35) : n).normalize(), cor, 0, vento * 0.8, tipo || (r > 0.4 ? 3 : 0), fase, 0, 0), rim = [];
    let gordo = 1; // (lobos > 0: a beira é de gomos redondos, como a moita da arte aprovada; 0: folhas pontudas)
    for (let k = 0; k < (lobos ? lobos * 3 : folhas * 2); k++) {
      const j = k % 3; if (lobos && j === 0) gordo = this.R(0.9, 1.12);
      const tip = lobos ? j > 0 : k % 2 === 0, a = a0 + (lobos ? (Math.floor(k / 3) + [0, 0.27, 0.73][j]) / lobos : (k + (tip ? this.R(-0.38, 0.38) : 0)) / (folhas * 2)) * TAU, q = r * (tip ? (lobos ? gordo : this.R(0.86, 1.16)) : (lobos ? 0.8 : vale * this.R(0.92, 1.08))), y = Math.sin(a), d = sd.clone().multiplyScalar(Math.cos(a) * alongado).addScaledVector(up, y);
      const p = c.clone().addScaledVector(d, q).addScaledVector(n, tip ? -caida * r : caida * 0.4 * r), nn = (massa ? massa.clone().lerp(n, 0.35) : n.clone()).addScaledVector(d, 0.45).normalize();
      rim.push(this.v(p, nn, shade(cor, (tip ? 1.1 : 0.9) * (1 + claro * (y > 0 ? y * 1.25 : y * 1.1))), 1, vento, tipo || (r > 0.4 ? 3 : 0), fase, (Math.cos(a) * q) / 2, (y * q) / 2));
    }
    for (let k = 0; k < rim.length; k++) this.t(mid, rim[k], rim[(k + 1) % rim.length]); return this;
  }

  /** Copa: uma ou mais massas (elipsoides) com miolo escuro e telhas de folha por fora. */
  copa(massas, { tufo = 0.7, quantos = 34, cor, miolo, folhas = 8, vale = 0.77, telha = 0.42, varia = 0.12, det = 1, claro = 0.4, fundo = -0.55, vento = 0.6, barriga = 0.3 }) {
    const area = massas.map((m) => m.r.x * m.r.y + m.r.x * m.r.z + m.r.z * m.r.y), tot = area.reduce((a, b) => a + b, 0), topo = Math.max(...massas.map((m) => m.c.y + m.r.y)), base = Math.min(...massas.map((m) => m.c.y - m.r.y));
    massas.forEach((m, mi) => {
      if (miolo) this.bola(m.c, m.r.clone().multiplyScalar(0.84), (u) => shade(miolo, 0.62 + 0.42 * u.y), { det: m.det ?? det, vento: vento * 0.5, folhagem: true });
      const N = Math.round((quantos * area[mi]) / tot * 1.35), ga = PI * (3 - Math.sqrt(5)), a0 = this.r() * TAU;
      for (let k = 0; k < N; k++) {
        const y = 1 - ((k + 0.5) / N) * 2; if (y < fundo) continue;
        const q = Math.sqrt(1 - y * y), a = a0 + k * ga + this.R(-0.15, 0.15), u = V(Math.cos(a) * q, y, Math.sin(a) * q), p = m.c.clone().add(u.clone().multiply(m.r));
        if (massas.some((o, oi) => oi !== mi && p.clone().sub(o.c).divide(o.r).length() < 0.86)) continue;
        const mn = V(u.x / m.r.x, u.y / m.r.y, u.z / m.r.z).normalize(), tn = mn.clone().addScaledVector(UP, telha * (1 - Math.abs(mn.y) * 0.4)).add(V(this.R(-0.22, 0.22), 0, this.R(-0.22, 0.22))).normalize();
        const alto = (p.y - base) / (topo - base), cc = mix(cor[0], cor[1], alto * 1.15 - 0.1 + this.R(-varia, varia)); if (cor[2] && this.r() < 0.36 * alto) cc.lerp(cor[2], this.R(0.25, 0.6));
        this.tufo(p, tn, tufo * this.R(0.85, 1.2), cc, { folhas, vale, massa: mn, vento, claro, barriga, lobos: LOBOS });
      }
    }); return this;
  }

  /** Folha comprida com nervura (bananeira, helicônia, broto): de `o` na direção `dir`, com peso. */
  folha(o, dir, comp, larg, cor, { seg = 4, peso = 0.6, calha = 0.25, rasgo = 0, nerv = null, vento = 0.9, base = 0.25, tipo = 0 } = {}) {
    const rows = [], fase = this.r(), side = dir.clone().cross(UP).normalize(); if (side.lengthSq() < 0.1) side.set(1, 0, 0); let p = o.clone(), d = dir.clone().normalize();
    for (let j = 0; j <= seg; j++) {
      const t = j / seg, w = larg * Math.pow(Math.sin(PI * (base + (0.985 - base) * t)), 0.7), nn = side.clone().cross(d).normalize(), sh = 0.82 + 0.3 * t, rg = rasgo && j > 0 && j < seg ? (j % 2 ? rasgo : -rasgo * 0.4) : 0;
      const L = p.clone().addScaledVector(side, -w * (1 - rg)).addScaledVector(nn, calha * w), Rr = p.clone().addScaledVector(side, w * (1 - rg * 0.8)).addScaledVector(nn, calha * w);
      rows.push([this.v(L, nn.clone().addScaledVector(side, -0.35).normalize(), shade(cor, sh * 0.92), -1, vento * t, tipo, fase), this.v(p, nn, nerv ? mix(cor, nerv, 0.75) : shade(cor, sh * 1.2), 0, vento * t, tipo, fase), this.v(Rr, nn.clone().addScaledVector(side, 0.35).normalize(), shade(cor, sh * 1.08), 1, vento * t, tipo, fase)]);
      d.addScaledVector(UP, -peso / seg * (0.5 + 1.2 * t)).normalize(); p = p.clone().addScaledVector(d, comp / seg);
    }
    for (let j = 0; j < seg; j++) { const a = rows[j], b = rows[j + 1]; this.q(a[0], a[1], b[1], b[0]); this.q(a[1], a[2], b[2], b[1]); } return this;
  }
  /** Lâmina fina (capim, taboa, bromélia). */
  lamina(o, dir, comp, larg, cor, { seg = 2, peso = 0.5, vento = 1, ponta = null, tipo = 0 } = {}) {
    const fase = this.r(), side = dir.clone().cross(UP).normalize(); if (side.lengthSq() < 0.1) { const a = this.r() * TAU; side.set(Math.cos(a), 0, Math.sin(a)); } let p = o.clone(), d = dir.clone().normalize(), prev = null; const rows = [];
    for (let j = 0; j <= seg; j++) { const t = j / seg, w = larg * (j === 0 ? 0.8 : 1 - 0.35 * t), nn = side.clone().cross(d).normalize().addScaledVector(UP, 0.35).normalize(), cc = shade(ponta ? mix(cor, ponta, t) : cor, 0.62 + 0.55 * t); if (j < seg) rows.push([this.v(p.clone().addScaledVector(side, -w), nn, cc, -1, vento * t * t, tipo, fase), this.v(p.clone().addScaledVector(side, w), nn, shade(cc, 1.1), 1, vento * t * t, tipo, fase)]); else rows.push([this.v(p, nn, cc, 0, vento, tipo, fase)]); d.addScaledVector(UP, -peso / seg).normalize(); p = p.clone().addScaledVector(d, comp / seg); }
    for (let j = 0; j < seg; j++) { const a = rows[j], b = rows[j + 1]; if (b.length === 2) this.q(a[0], a[1], b[1], b[0]); else this.t(a[0], a[1], b[0]); } return this;
  }
  /** Fronde de folíolos (palmeira, samambaia, xaxim): nervura curva com dentes dos dois lados. */
  fronde(o, dir, comp, larg, cor, { seg = 7, peso = 0.9, queda = 0.35, vento = 1, ponta = 0.25, avanca = 0.9 } = {}) {
    const fase = this.r(), side = dir.clone().cross(UP).normalize(); let p = o.clone(), d = dir.clone().normalize(); const mid = [];
    for (let j = 0; j <= seg; j++) { const t = j / seg; mid.push({ p: p.clone(), d: d.clone(), nn: side.clone().cross(d).normalize(), t }); d.addScaledVector(UP, -peso / seg * (0.6 + t)).normalize(); p = p.clone().addScaledVector(d, comp / seg); }
    for (const s of [-1, 1]) for (let j = 0; j < seg; j++) {
      const a = mid[j], b = mid[j + 1], t = (j + 0.5) / seg, w = larg * (ponta + (1 - ponta) * Math.pow(Math.sin(PI * Math.min(1, 0.2 + 0.8 * t)), 0.8)) * (1 + this.R(-0.08, 0.08)), nn = a.nn.clone().addScaledVector(side, s * 0.4).normalize(), cc = shade(cor, (s > 0 ? 1.06 : 0.86) * (0.8 + 0.35 * t));
      const tip = b.p.clone().addScaledVector(side, s * w).addScaledVector(a.d, comp / seg * avanca).addScaledVector(UP, -queda * w);
      const i0 = this.v(a.p, nn, shade(cc, 0.8), -1, vento * a.t, 0, fase), i1 = this.v(a.p.clone().lerp(b.p, 0.72), nn, shade(cc, 0.95), 1, vento * b.t, 0, fase), i2 = this.v(tip, nn, shade(cc, 1.2), 1, vento * t, 0, fase); s > 0 ? this.t(i0, i1, i2) : this.t(i0, i2, i1);
    } return this;
  }

  /** `casco: false` tira o contorno embutido (para ver a peça sozinha com o dress() do estilo). */
  geometria({ casco = true } = {}) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c.map((x) => Math.min(1, x)), 3)); g.setAttribute('aDados', new THREE.Float32BufferAttribute(this.d, 4)); g.setAttribute('aFolha', new THREE.Float32BufferAttribute(this.u, 2)); g.setIndex(casco ? [...this.i, ...this.hull] : this.i); return g;
  }
}

// ------------------------------------------------------------------------------------------------ paleta (da referência)
const K = { mata: [C('#0d6048'), C('#48b548'), C('#84d656')], mata2: [C('#0a5d56'), C('#35a862'), C('#72cf72')], mioloMata: C('#1a6a54'), casca: C('#6f4d3a'), cascaEsc: C('#4a2f28'), cascaClara: C('#a87b4c'), musgo: C('#5c8f3a'), palma: C('#3f9a48'), feto: C('#3c9a44'), banana: C('#5fb040'), nervBanana: C('#b4e488'), prata: C('#a9c79a'), roxo: C('#8a2f5e'), pedra: C('#8f9096'), pedraEsc: C('#5d6070') };
const reta = (a, b, n = 2) => Array.from({ length: n + 1 }, (_, i) => a.clone().lerp(b, i / n));
const curva = (m, a, b, n, torto) => reta(a, b, n).map((p, i) => (i && i < n ? p.add(V(m.R(-torto, torto), 0, m.R(-torto, torto))) : p));
const casca = (base = K.casca, musgo = 0) => (t, k) => mix(shade(base, k % 2 ? 0.78 : 1.12), K.musgo, musgo * Math.max(0, 1 - t * 2.4)).multiplyScalar(0.8 + 0.3 * t);

/** Cipó pendurado, com folhinhas. */
function pendura(m, p, comp, { folhas = 3, cor = C('#4c7a35') } = {}) { const b = p.clone().add(V(m.R(-0.15, 0.15), -comp, m.R(-0.15, 0.15))); m.tubo([p, p.clone().lerp(b, 0.5).add(V(m.R(-0.1, 0.1), 0, m.R(-0.1, 0.1))), b], () => 0.022, 3, (t) => shade(cor, 0.6 + 0.4 * t), { casco: false, vento: (t) => t * 0.6 }); for (let k = 0; k < folhas; k++) m.tufo(p.clone().lerp(b, (k + 0.7) / folhas), V(m.R(-1, 1), 0.3, m.R(-1, 1)), 0.13, cor, { folhas: 3, vale: 0.5, vento: 0.5 }); }

export const PECAS = {
  mataA: { nota: 'árvore da mata (copa larga)', altura: 7, copa: 2, arvore: true, faz() {
    const m = new Malha(11), t = V(0.15, 4.3, 0.05);
    m.tubo([V(0, -0.1, 0), V(0.02, 0.5, 0), V(0.18, 2.3, 0.05), t], (u) => (u < 0.05 ? 0.5 : 0.34 - 0.14 * u), 7, casca(K.casca, 0.7));
    for (const [x, y, z] of [[1.15, 5.1, 0.3], [-1.0, 5.2, 0.6], [0.0, 5.3, -1.0]]) m.tubo([V(0.15, 3.3, 0.05), V(x * 0.6, 4.3, z * 0.6), V(x, y, z)], (u) => 0.17 - 0.09 * u, 4, casca());
    m.copa([{ c: V(0.0, 5.75, 0), r: V(1.45, 1.1, 1.4) }, { c: V(1.1, 5.0, 0.35), r: V(0.95, 0.72, 0.95), det: 0 }, { c: V(-1.05, 5.1, 0.55), r: V(0.95, 0.75, 0.9), det: 0 }, { c: V(-0.1, 5.15, -1.05), r: V(1.0, 0.75, 0.9), det: 0 }], { cor: K.mata, miolo: K.mioloMata, tufo: 0.75, quantos: 36 });
    pendura(m, V(1.2, 4.5, 0.6), 1.5); pendura(m, V(-1.0, 4.5, 1.0), 1.1, { folhas: 2 }); return m; } },
  mataB: { nota: 'árvore da mata (alta)', altura: 7, copa: 2, arvore: true, faz() {
    const m = new Malha(23);
    m.tubo([V(0, -0.1, 0), V(-0.03, 0.45, 0), V(-0.2, 2.4, 0.1), V(0.05, 4.8, 0)], (u) => (u < 0.05 ? 0.48 : 0.32 - 0.15 * u), 7, casca(C('#6d5748'), 0.6));
    m.tubo([V(-0.18, 2.9, 0.08), V(0.6, 3.7, 0.3), V(1.0, 4.2, 0.4)], (u) => 0.14 - 0.06 * u, 4, casca(C('#6d5748')));
    m.tubo([V(-0.1, 3.4, 0.08), V(-0.7, 4.2, -0.2), V(-0.9, 4.6, -0.3)], (u) => 0.14 - 0.06 * u, 4, casca(C('#6d5748')));
    m.copa([{ c: V(0.05, 6.0, 0), r: V(1.2, 1.0, 1.2) }, { c: V(1.0, 4.75, 0.4), r: V(1.0, 0.85, 0.95), det: 0 }, { c: V(-0.95, 5.0, -0.35), r: V(1.05, 0.9, 1.0), det: 0 }, { c: V(0.0, 4.9, 1.0), r: V(0.85, 0.6, 0.75), det: 0 }], { cor: K.mata2, miolo: K.mioloMata, tufo: 0.7, quantos: 38 });
    pendura(m, V(-1.1, 4.4, -0.5), 1.6); return m; } },
  mataC: { nota: 'árvore da mata (nova, redonda)', altura: 7, copa: 2, arvore: true, faz() {
    const m = new Malha(37);
    m.tubo([V(0, -0.1, 0), V(0.05, 0.4, 0), V(0.25, 2, -0.1), V(0.1, 3.8, 0)], (u) => (u < 0.05 ? 0.44 : 0.3 - 0.1 * u), 6, casca(C('#80603f'), 0.5));
    m.tubo([V(0.2, 2.6, -0.05), V(-0.5, 3.5, 0.4), V(-0.8, 4.2, 0.6)], (u) => 0.13 - 0.05 * u, 4, casca(C('#80603f')));
    m.copa([{ c: V(0.15, 5.2, -0.1), r: V(1.65, 1.55, 1.6) }, { c: V(-0.9, 4.4, 0.75), r: V(0.95, 0.75, 0.9), det: 0 }], { cor: [C('#17703f'), C('#56b040'), C('#a6da4c')], miolo: K.mioloMata, tufo: 0.76, quantos: 34 }); return m; } },
  embauba: { nota: 'embaúba (folha de mão, prateada)', altura: 7, copa: 2, arvore: true, faz() {
    const m = new Malha(5), cc = C('#b9b3a2'), cor = (t, k) => shade(cc, (k % 2 ? 0.86 : 1.06) * (0.8 + 0.25 * t));
    m.tubo([V(0, -0.1, 0), V(0.04, 0.3, 0), V(0.1, 3, 0.05), V(0, 5.9, 0)], (u) => (u < 0.05 ? 0.3 : 0.2 - 0.09 * u), 6, cor);
    const pontas = [V(0, 6.2, 0)]; for (const [a, y, l] of [[0.4, 3.9, 1.3], [2.5, 4.3, 1.25], [4.5, 4.7, 1.1]]) { const b = V(Math.cos(a) * l, y + 1.0, Math.sin(a) * l); m.tubo([V(0.06, y, 0.03), V(Math.cos(a) * l * 0.75, y + 0.25, Math.sin(a) * l * 0.75), b], (u) => 0.1 - 0.04 * u, 4, cor); pontas.push(b); }
    for (const p of pontas) for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU + m.R(-0.3, 0.3), alto = k % 2 ? 0.35 : 0.0, l = 0.62; const c = p.clone().add(V(Math.cos(a) * l, 0.12 + alto, Math.sin(a) * l)); m.tufo(c, V(Math.cos(a) * 0.55, 1, Math.sin(a) * 0.55), 0.6, mix(C('#3f9a68'), C('#a6dcae'), 0.25 + 0.75 * m.r()), { folhas: 8, vale: 0.4, barriga: 0.05, caida: 0.3, vento: 0.9, claro: 0.15 }); }
    return m; } },
  jeriva: { nota: 'jerivá (palmeira)', altura: 7, copa: 2.2, arvore: true, faz() {
    const m = new Malha(8), pts = Array.from({ length: 8 }, (_, i) => V(0.25 * Math.sin((i / 7) * 1.6), i * 0.79 - 0.05, 0));
    m.tubo(pts, (u) => (u < 0.05 ? 0.27 : 0.17 - 0.04 * u), 7, (t, k) => shade(C('#a39079'), (Math.round(t * 7) % 2 ? 0.72 : 1.08) * (k % 2 ? 0.94 : 1.05)));
    const o = pts[7].clone(); m.tubo([o.clone(), o.clone().add(V(0, 0.45, 0))], (u) => 0.17 - 0.08 * u, 6, () => C('#7ea64a'));
    const c = o.clone().add(V(0, 0.42, 0)); for (let k = 0; k < 13; k++) { const a = k * 2.4, e = k < 5 ? m.R(0.9, 1.25) : k < 10 ? m.R(0.35, 0.6) : m.R(-0.15, 0.1); m.fronde(c, V(Math.cos(a), e, Math.sin(a)), m.R(2.7, 3.1), 0.62, mix(C('#178248'), C('#68c04e'), k < 5 ? m.R(0.4, 0.9) : m.R(0, 0.4)), { seg: 9, peso: 1.5, queda: 0.55 }); }
    for (let k = 0; k < 2; k++) m.bola(o.clone().add(V(k ? 0.28 : -0.25, -0.15, 0.22)), V(0.15, 0.32, 0.15), (u) => shade(C('#f0a02c'), 0.85 + 0.25 * u.y), { det: 0, casco: true, amassa: 0.1 }); return m; } },
  bananeiraA: { nota: 'bananeira com cacho', altura: 3.5, copa: 1.5, arvore: true, faz() { return bananeira(3, 8, true); } },
  bananeiraB: { nota: 'bananeira em touceira', altura: 3.5, copa: 1.5, arvore: true, faz() { const m = bananeira(17, 7, false); bananeira(19, 5, false, m, V(0.75, 0, 0.35), 0.62); return m; } },
  seca: { nota: 'árvore seca', altura: 6, copa: 1.8, arvore: true, faz() {
    const m = new Malha(41), cc = casca(C('#8b8078'), 0.35);
    m.tubo([V(0, -0.1, 0), V(0.05, 0.4, 0), V(-0.15, 2, 0.1), V(0.2, 3.7, 0), V(0.0, 5.2, 0.2)], (u) => (u < 0.05 ? 0.46 : 0.3 - 0.26 * u), 6, cc);
    const g = (a, y, l, h, r) => { const o = V(-0.05, y, 0.05), b = V(Math.cos(a) * l, y + h, Math.sin(a) * l), md = o.clone().lerp(b, 0.55).add(V(0, -0.15, 0)); m.tubo([o, md, b], (u) => r * (1 - 0.8 * u), 4, cc); for (const s of [-0.7, 0.8]) { const a2 = a + s; m.tubo([md.clone().lerp(b, s > 0 ? 0.1 : 0.45), md.clone().lerp(b, 0.4).add(V(Math.cos(a2) * l * 0.55, h * 0.45, Math.sin(a2) * l * 0.55))], (u) => r * 0.5 * (1 - 0.8 * u), 3, cc); } };
    g(0.3, 2.1, 1.7, 1.5, 0.15); g(2.4, 2.7, 1.6, 1.4, 0.14); g(4.3, 3.2, 1.4, 1.4, 0.12); g(5.6, 3.9, 1.0, 1.1, 0.09);
    for (const [x, y, z] of [[1.1, 3.0, 0.35], [-0.9, 3.5, 0.7]]) m.tufo(V(x, y, z), V(x, 1.2, z), 0.32, K.musgo, { folhas: 5, caida: 0.5 }); pendura(m, V(1.0, 3.0, 0.3), 0.9, { folhas: 2, cor: C('#7d9950') }); pendura(m, V(-0.95, 3.6, 0.8), 1.2, { folhas: 2, cor: C('#7d9950') }); return m; } },
  xaxim: { nota: 'xaxim (samambaia-árvore)', altura: 2.5, copa: 1.2, arvore: true, faz() {
    const m = new Malha(43); m.tubo([V(0, -0.05, 0), V(0.03, 0.8, 0), V(0, 1.65, 0)], (u) => 0.24 - 0.06 * u, 7, (t, k) => shade(C('#5d3b2a'), (k % 2 ? 0.7 : 1.15) * (0.75 + 0.35 * t)), { nervura: 0.12 });
    for (let k = 0; k < 13; k++) { const a = k * 2.4, e = k < 5 ? 1.2 : k < 9 ? 0.6 : 0.15; m.fronde(V(0, 1.6, 0), V(Math.cos(a), e, Math.sin(a)), 1.45, 0.34, mix(C('#2b8a45'), C('#83bd48'), k < 5 ? 0.8 : m.R(0, 0.45)), { seg: 8, peso: 1.7, queda: 0.3 }); } return m; } },
  sibipiruna: { nota: 'sibipiruna da praça', altura: 6.5, copa: 3.6, arvore: true, faz() { return redonda(51, [C('#187a42'), C('#55b444'), C('#a6dc52')]); } },
  paineira: { nota: 'paineira florida', altura: 8, copa: 4, arvore: true, faz() { return redonda(57, [C('#b0507f'), C('#ec9cbd'), C('#ffd0de')], 6.5, 3.6, C('#5b2f48')); } },
  figueira: { nota: 'Figueira dos Despertos', altura: 8.5, copa: 5.6, arvore: true, faz() { return figueira(); } },
  bambu: { nota: 'touceira de bambu', altura: 7, copa: 1.1, arvore: true, faz() {
    const m = new Malha(61); for (let k = 0; k < 8; k++) { const a = k * 2.4, r = 0.16 + 0.09 * Math.sqrt(k), h = m.R(5.2, 6.9), l = m.R(0.5, 1.2), o = V(Math.cos(a) * r * 1.6, -0.05, Math.sin(a) * r * 1.6), d = V(Math.cos(a), 0, Math.sin(a)), pts = Array.from({ length: 6 }, (_, i) => { const t = i / 5; return o.clone().addScaledVector(d, l * t * t).add(V(0, h * t * (1 - 0.07 * t * t), 0)); }), cc = mix(C('#7da23a'), C('#c3c24e'), m.r());
      m.tubo(pts, (u) => 0.062 - 0.03 * u, 4, (t, q) => shade(cc, (Math.round(t * 5) % 2 ? 0.72 : 1.05) * (0.8 + 0.3 * t)), { casco: k < 6, vento: (t) => t * t * 0.7, fase: 0.3 });
      for (let j = 0; j < 4; j++) { const t = 0.5 + j * 0.16, p = o.clone().addScaledVector(d, l * t * t).add(V(m.R(-0.3, 0.3), h * t * (1 - 0.07 * t * t), m.R(-0.3, 0.3))); m.tufo(p, d.clone().multiplyScalar(0.8).add(V(m.R(-0.5, 0.5), 0.8, m.R(-0.5, 0.5))), m.R(0.4, 0.55), mix(C('#4d8f35'), C('#a5c84c'), m.r()), { folhas: 5, vale: 0.26, barriga: 0.02, caida: 0.35, vento: 0.9 }); } } return m; } },
  arbustoA: { nota: 'arbusto', raio: 1, faz() { return arbusto(71, K.mata, 10, 0.5, 5); } },
  arbustoB: { nota: 'arbusto de folha larga', raio: 1, faz() { const m = arbusto(73, K.mata2, 8, 0.5, 5); for (let k = 0; k < 2; k++) { const a = k * 2.7 + 0.8; m.folha(V(Math.cos(a) * 0.25, 0.35, Math.sin(a) * 0.25), V(Math.cos(a), 1.0, Math.sin(a)), 0.85, 0.17, C('#4f9f4c'), { seg: 2, peso: 0.9, nerv: C('#a9cf6e') }); } return m; } },
  samambaiaA: { nota: 'samambaia', raio: 0.55, faz() { return feto(81, 7, C('#1c9050'), C('#6cc856')); } },
  samambaiaB: { nota: 'samambaia alta', raio: 0.55, faz() { return feto(83, 7, C('#157c5c'), C('#4fb870'), 1.3); } },
  taboa: { nota: 'taboa do brejo', raio: 0.5, faz() {
    const m = new Malha(87); for (let k = 0; k < 11; k++) { const a = k * 2.4, r = 0.06 + 0.07 * Math.sqrt(k); m.lamina(V(Math.cos(a) * r, 0, Math.sin(a) * r), V(Math.cos(a) * 0.28, 1, Math.sin(a) * 0.28), m.R(1.1, 1.7), 0.035, mix(C('#3c9a4c'), C('#a0c455'), m.r()), { seg: 3, peso: k % 3 ? 0.35 : 0.9 }); }
    for (let k = 0; k < 3; k++) { const a = k * 2.1, x = Math.cos(a) * 0.14, z = Math.sin(a) * 0.14, h = 1.25 + 0.16 * k, vt = () => 0.4; m.tubo([V(x, 0, z), V(x * 1.4, h, z * 1.4)], () => 0.012, 3, () => C('#6f8f3e'), { casco: false, vento: (t) => t * 0.4 }); m.tubo([V(x * 1.4, h - 0.02, z * 1.4), V(x * 1.42, h + 0.3, z * 1.42)], () => 0.045, 4, (t, q) => shade(C('#8a4a26'), q % 2 ? 0.8 : 1.1), { casco: false, vento: vt, tampa: true }); } return m; } },
  capimA: { nota: 'capim', raio: 0.28, faz() { return capim(91, 9, C('#2f8f48'), C('#9fd258')); } },
  capimB: { nota: 'capim baixo com flor', raio: 0.28, faz() { const m = capim(93, 7, C('#24854c'), C('#80c85c'), 0.75); for (let k = 0; k < 2; k++) m.tufo(V(k ? 0.12 : -0.1, 0.24 + 0.05 * k, k ? 0.05 : -0.1), V(0.2, 1, 0.3), 0.055, C(k ? '#ffd24a' : '#ff8fa8'), { folhas: 4, vale: 0.45, claro: 0 }); return m; } },
  heliconia: { nota: 'helicônia', raio: 0.6, faz() {
    const m = new Malha(97); for (let k = 0; k < 6; k++) { const a = k * 2.4; m.folha(V(Math.cos(a) * 0.06, 0.05, Math.sin(a) * 0.06), V(Math.cos(a) * 0.5, 1.2, Math.sin(a) * 0.5), m.R(1.15, 1.55), 0.17, mix(C('#1a8a4e'), C('#58be58'), m.r()), { seg: 3, peso: 0.9, base: 0.06, nerv: C('#a9d070') }); }
    for (let k = 0; k < 2; k++) { const a = 0.9 + k * 2.6, dx = Math.cos(a), dz = Math.sin(a); for (let j = 0; j < 5; j++) { const s = j % 2 ? 1 : -1, y = 0.95 + k * 0.12 - 0.0 + j * 0.13, x = dx * (0.18 + 0.05 * j), z = dz * (0.18 + 0.05 * j), n = V(dx * 0.4, 0.1, dz * 0.4); const i = [V(x, y, z), V(x, y + 0.17, z), V(x - dz * s * 0.3 + dx * 0.05, y + 0.2, z + dx * s * 0.3 + dz * 0.05)].map((p, q) => m.v(p, n.clone().normalize(), q === 2 ? C('#ffcf3a') : C('#ea3a2c'), q === 1 ? -1 : 1, 0.4, 0, 0.2)); m.t(...i); } } return m; } },
  cogumelo: { nota: 'cogumelo que brilha', raio: 0.4, tinta: true, faz() {
    const m = new Malha(101); [[0, 0, 0.5, 0.21], [0.24, 0.1, 0.3, 0.14], [-0.2, 0.16, 0.24, 0.12]].forEach(([x, z, h, r], k) => { m.tubo([V(x * 0.9, 0, z * 0.9), V(x, h, z)], (t) => r * 0.3 * (1 - 0.3 * t), 4, () => C('#d9ead8'), { casco: false }); const f = m.i.length, top = m.v(V(x, h + r * 0.75, z), UP, C('#8ff5e2'), 0, 0, 2), n = k ? 5 : 7, a = [], b = []; for (let q = 0; q < n; q++) { const w = (q / n) * TAU, d = V(Math.cos(w), 0, Math.sin(w)); a.push(m.v(V(x + d.x * r * 0.75, h + r * 0.45, z + d.z * r * 0.75), d.clone().add(V(0, 0.8, 0)).normalize(), C('#45d6c6'), 0, 0, 2)); b.push(m.v(V(x + d.x * r, h, z + d.z * r), d, C('#1c8f9c'), 1, 0, 2)); } for (let q = 0; q < n; q++) { const w = (q + 1) % n; m.t(top, a[w], a[q]); m.q(a[q], a[w], b[w], b[q]); } }); return m; } },
  aguape: { nota: 'aguapé', raio: 0.7, faz() {
    const m = new Malha(103); for (let k = 0; k < 9; k++) { const a = k * 2.4, r = 0.17 * Math.sqrt(k) + 0.04; m.tufo(V(Math.cos(a) * r, 0.07 + m.R(0, 0.12), Math.sin(a) * r), V(Math.cos(a) * 0.45, 1, Math.sin(a) * 0.45), 0.2, mix(C('#3d9a4a'), C('#8acb58'), m.r()), { folhas: 3, vale: 0.86, barriga: -0.12, caida: -0.05, vento: 0.15, claro: 0.15 }); }
    for (const [x, z] of [[0.08, 0.05], [-0.25, 0.2]]) { m.tufo(V(x, 0.36, z), V(0.3, 0.7, 0.5), 0.13, C('#a77be0'), { folhas: 5, vale: 0.5, vento: 0.2, claro: 0.2 }); m.tufo(V(x, 0.47, z), V(-0.3, 0.9, 0.2), 0.09, C('#cda6f5'), { folhas: 4, vale: 0.5, vento: 0.2, claro: 0.1 }); } return m; } },
  rochaA: { nota: 'rocha com musgo', raio: 1, alturaRaio: 1.15, tinta: true, faz() { return rocha(107, 1); } },
  rochaB: { nota: 'pedra baixa', raio: 1, alturaRaio: 0.95, tinta: true, faz() { return rocha(113, 0.72); } },
  bromelia: { nota: 'bromélia', raio: 0.6, faz() {
    const m = new Malha(109); for (let k = 0; k < 14; k++) { const a = k * 2.4, e = k < 5 ? 1.4 : k < 10 ? 0.7 : 0.25; m.lamina(V(Math.cos(a) * 0.05, 0.04, Math.sin(a) * 0.05), V(Math.cos(a), e, Math.sin(a)), m.R(0.5, 0.72), 0.062, k < 5 ? C('#ff5d86') : C('#c22a5e'), { seg: 3, peso: 0.9, vento: 0.4, ponta: k < 10 ? C('#ff9db0') : C('#6f2a5c') }); } return m; } },
  cipo: { nota: 'cipó pendurado (1 m)', raio: 0.25, faz() {
    const m = new Malha(127); for (let q = 0; q < 2; q++) { const pts = Array.from({ length: 4 }, (_, i) => V(0.07 * Math.sin(i * 1.9 + q * 2) + q * 0.1, -i / 3 * (q ? 0.8 : 1), 0.07 * Math.cos(i * 2.3 + q))); m.tubo(pts, () => 0.028, 3, () => C('#4e6b34'), { casco: false, vento: (t) => t * 0.5 }); } for (let k = 0; k < 9; k++) { const y = -(k + 0.4) / 9; m.tufo(V(m.R(-0.1, 0.14), y, m.R(-0.1, 0.1)), V(m.R(-1, 1), 0.5, m.R(-1, 1)), 0.13, mix(C('#3b8a3c'), C('#86be4a'), m.r()), { folhas: 3, vale: 0.55, vento: 0.5 }); } return m; } },
  tronco: { nota: 'tronco caído (1 m de altura, 5 m)', raio: 1, tinta: true, faz() {
    const m = new Malha(131); m.tubo([V(-0.5, 0.45, 0), V(-0.2, 0.47, 0.03), V(0.2, 0.45, -0.02), V(0.5, 0.42, 0)], (u) => 0.46 - 0.08 * u, 8, casca(C('#7a5a40'), 0), { tampa: true }); for (const x of [-0.5, 0.5]) { const s = x < 0 ? -1 : 1, c = m.v(V(x, 0.45, 0), V(s, 0, 0), C('#c99d66')), rim = Array.from({ length: 8 }, (_, k) => m.v(V(x + s * 0.004, 0.45 + Math.sin((k / 8) * TAU) * 0.4, Math.cos((k / 8) * TAU) * 0.4), V(s, 0.1, 0), C('#8a6240'), 1)); for (let k = 0; k < 8; k++) m.t(c, rim[k], rim[(k + 1) % 8]); } for (let k = 0; k < 4; k++) m.tufo(V(-0.4 + k * 0.25, 0.86, 0.1 - 0.05 * k), V(0, 1, 0.2), 0.2, K.musgo, { folhas: 5, vale: 0.7, caida: 0.3, vento: 0, alongado: 0.45 }); return m; } },
  raiz: { nota: 'raiz no chão (1 m, repete)', raio: 0.5, tinta: true, faz() { const m = new Malha(137); m.tubo([V(0, 0.1, -0.02), V(0, 0.25, 0.5), V(0, 0.12, 1.02)], () => 0.5, 5, casca(K.casca, 0)); return m; } },
  raizPonta: { nota: 'ponta da raiz: afina e entra no chão (1 m)', raio: 0.5, tinta: true, faz() { const m = new Malha(138); m.tubo([V(0, 0.12, -0.04), V(0.1, 0.22, 0.28), V(-0.12, 0.16, 0.56), V(0.1, 0.02, 0.8), V(0.02, -0.16, 1.0)], (t) => 0.5 * (1 - 0.86 * t * (0.6 + 0.4 * t)), 5, casca(K.casca, 0)); return m; } },
  mataLonge: { nota: 'árvore da mata vista de longe (troca a 30 m)', altura: 7, copa: 2, arvore: true, faz() {
    const m = new Malha(151); m.tubo([V(0, -0.1, 0), V(0, 2, 0), V(0.1, 4.6, 0)], (u) => 0.4 - 0.2 * u, 5, casca(), { casco: false });
    m.copa([{ c: V(0, 5.6, 0), r: V(1.5, 1.3, 1.45), det: 0 }, { c: V(0.7, 4.7, 0.5), r: V(1.15, 0.95, 1.0), det: 0 }], { cor: K.mata, miolo: K.mioloMata, tufo: 0.95, quantos: 18, folhas: 6, fundo: -0.7 }); return m; } },
  paredeLonge: { nota: 'parede de mata vista de longe', altura: 10, arvore: true, faz() { return parede(157, true); } },
  paredeA: { nota: 'parede de mata (módulo de 7 m)', altura: 10, arvore: true, faz() { return parede(141); } },
  paredeB: { nota: 'parede de mata (outra)', altura: 10, arvore: true, faz() { return parede(149); } },
};

function bananeira(seed, n, cacho, m = new Malha(seed), o = V(), e = 1) {
  const r = m.r, topo = o.clone().add(V(0.05 * e, 1.7 * e, 0)); m.tubo([o.clone().add(V(0, -0.05, 0)), o.clone().add(V(0.02, 0.8 * e, 0)), topo], (u) => (0.2 - 0.08 * u) * e, 6, (t, k) => shade(mix(C('#8a7a45'), C('#a8c266'), t), k % 2 ? 0.8 : 1.08));
  for (let k = 0; k < n; k++) { const a = k * 2.4 + 0.5, up = k < 3 ? 1.7 : k < 6 ? 0.95 : 0.4; m.folha(topo.clone().add(V(0, -0.05, 0)), V(Math.cos(a), up, Math.sin(a)), m.R(1.75, 2.15) * e, 0.36 * e, mix(C('#149652'), C('#5ccb58'), k < 3 ? 0.8 : m.R(0.05, 0.6)), { seg: 5, peso: 1.45, rasgo: 0.16, nerv: K.nervBanana, base: 0.1 }); }
  if (cacho) { const b = topo.clone().add(V(0.35, -0.15, 0.4)); m.tubo([topo, b, b.clone().add(V(0.05, -0.75, 0.06))], () => 0.035, 3, () => C('#7f9a4a'), { casco: false }); for (let k = 0; k < 3; k++) m.tufo(b.clone().add(V(0.02 * k, -0.12 - 0.17 * k, 0.02 * k)), V(0.1, 1, 0.15), 0.23 - 0.03 * k, C('#f2c63c'), { folhas: 7, vale: 0.7, caida: 0.5, claro: 0.1, vento: 0.2 }); m.bola(b.clone().add(V(0.06, -0.86, 0.07)), V(0.1, 0.18, 0.1), () => K.roxo, { det: 0, casco: true }); }
  void r; return m;
}
function redonda(seed, cor, alt = 5.4, raio = 3.1, miolo = C('#1d6a40')) {
  const m = new Malha(seed), k = alt / 5.4;
  m.tubo([V(0, -0.1, 0), V(0, 0.35, 0), V(0.1, 1.5 * k, 0), V(0, 2.4 * k, 0)], (u) => (u < 0.05 ? 0.7 : 0.42 - 0.1 * u), 8, casca(K.casca, 0.4));
  for (let q = 0; q < 5; q++) { const a = q * 1.26 + 0.3; m.tubo([V(0.05, 1.9 * k, 0), V(Math.cos(a) * 1.0, 2.7 * k, Math.sin(a) * 1.0), V(Math.cos(a) * 1.8, 3.6 * k, Math.sin(a) * 1.8)], (u) => 0.2 - 0.1 * u, 4, casca()); }
  const ms = [{ c: V(0, 4.45 * k, 0), r: V(raio * 0.72, 1.75, raio * 0.72) }]; for (let q = 0; q < 6; q++) { const a = q * 1.047; ms.push({ c: V(Math.cos(a) * raio * 0.58, (3.75 + 0.25 * (q % 2)) * k, Math.sin(a) * raio * 0.58), r: V(raio * 0.4, 1.1, raio * 0.4), det: 0 }); }
  m.copa(ms, { cor, miolo, tufo: 0.92, quantos: 46, telha: 0.45, claro: 0.36 }); return m;
}
function arbusto(seed, cor, n, r, folhas) {
  const m = new Malha(seed); m.bola(V(0, 0.26, 0), V(0.6, 0.4, 0.6), (u) => shade(K.mioloMata, 0.9 + 0.4 * u.y), { det: 0 });
  for (let k = 0; k < n; k++) { const y = 0.95 - (k / n) * 0.95, q = Math.sqrt(1 - y * y), a = k * 2.4 + seed + m.R(-0.3, 0.3), u = V(Math.cos(a) * q, y, Math.sin(a) * q), e = m.R(0.82, 1.18); m.tufo(V(u.x * 0.62 * e, 0.16 + u.y * 0.56 * e, u.z * 0.62 * e), u.clone().add(V(m.R(-0.35, 0.35), 0.55, m.R(-0.35, 0.35))), r * m.R(0.85, 1.2), mix(cor[0], cor[1], y + m.R(-0.15, 0.3)), { folhas, vale: 0.55, barriga: 0.2, caida: 0.28, massa: u, vento: 0.35 }); } return m;
}
function feto(seed, n, a, b, alto = 1) { const m = new Malha(seed); for (let k = 0; k < n; k++) { const w = k * 2.4 + 0.3, e = (k < 3 ? 1.5 : 0.75) * alto; m.fronde(V(Math.cos(w) * 0.04, 0.02, Math.sin(w) * 0.04), V(Math.cos(w), e, Math.sin(w)), m.R(0.85, 1.05) * (0.8 + 0.2 * alto), 0.23, mix(a, b, k < 3 ? 0.85 : m.R(0, 0.6)), { seg: 8, peso: 1.6, queda: 0.25, vento: 0.6, avanca: 0.75 }); } return m; }
function capim(seed, n, a, b, h = 1) { const m = new Malha(seed); for (let k = 0; k < n; k++) { const w = k * 2.4, r = 0.03 + 0.03 * Math.sqrt(k); m.lamina(V(Math.cos(w) * r, 0, Math.sin(w) * r), V(Math.cos(w) * 0.55, 1, Math.sin(w) * 0.55), m.R(0.32, 0.55) * h, 0.042, a, { seg: 2, peso: 0.7, ponta: b }); } return m; }
function rocha(seed, h) {
  const m = new Malha(seed), pr = (u) => shade(mix(K.pedraEsc, K.pedra, 0.5 + 0.6 * u.y), 1), f0 = m.i.length;
  m.bola(V(0, 0.42 * h, 0), V(1, 0.8 * h, 0.86), pr, { det: 1, amassa: 0.13, corte: -0.5, faceta: true }); void f0;
  // contorno: um casco liso só (a malha de facetas abriria nas quinas)
  const q = new Malha(seed); q.bola(V(0, 0.42 * h, 0), V(1, 0.8 * h, 0.86), pr, { det: 1, amassa: 0.13, corte: -0.5, casco: true }); const off = m.p.length / 3; m.p.push(...q.p); m.n.push(...q.n); m.c.push(...q.c); m.d.push(...q.d); m.u.push(...q.u); m.hull.push(...q.hull.map((i) => i + off));
  for (let k = 0; k < 4; k++) { const a = k * 2.4 + 0.4, r = 0.17 * k; m.tufo(V(Math.cos(a) * r, (1.17 - 0.16 * k * k * 0.35) * h, Math.sin(a) * r), V(Math.cos(a) * 0.14 * k, 1, Math.sin(a) * 0.14 * k), 0.4 - 0.03 * k, shade(K.musgo, 1.05 - 0.05 * k), { folhas: 5, vale: 0.75, barriga: 0.12, caida: 0.4, vento: 0 }); } return m;
}
/** Módulo da parede de mata: troncos, massa de copas e samambaias grandes, já em verde-azulado (vai sumindo na névoa). */
function parede(seed, longe = false) {
  const m = new Malha(seed), tr = C('#2c4442'), t0 = C('#12524a'), t1 = C('#36946a');
  for (let k = 0; k < 4; k++) { const x = -3 + k * 2 + m.R(-0.5, 0.5), z = m.R(-1.4, 0.2), r = m.R(0.22, 0.45), dx = m.R(-0.5, 0.5); m.tubo([V(x, -0.2, z), V(x + dx * 0.3, 0.6, z), V(x + dx, 8, z)], (u) => (u < 0.05 ? r * 1.7 : r * (1 - 0.3 * u)), longe ? 3 : 5, (t, q) => shade(tr, (q % 2 ? 0.75 : 1.1) * (1.1 - 0.4 * t)), { casco: !longe && k < 2 }); if (!longe && k % 2) pendura(m, V(x + 0.8, 6.4, z + 0.8), m.R(2, 3.4), { folhas: 3, cor: C('#2c6b4c') }); }
  for (let k = 0; k < 12; k++) { const x = -3.6 + (k % 6) * 1.45, y = 6.2 + (k >= 6 ? 1.9 : 0) + m.R(-0.3, 0.3); m.tufo(V(x + (k >= 6 ? 0.7 : 0), y, m.R(-0.3, 0.8) - (k >= 6 ? 0.9 : 0)), V(m.R(-0.3, 0.3), 0.75, 1), m.R(1.35, 1.75), mix(t0, t1, (y - 5.6) / 3.4), { folhas: longe ? 6 : 12, vale: longe ? 0.78 : 0.86, vento: 0.4, barriga: 0.35, caida: 0.2 }); }
  for (let k = 0; k < 6; k++) m.tufo(V(-3.3 + k * 1.3, 0.75 + m.R(-0.1, 0.35), m.R(0.1, 0.7)), V(m.R(-0.3, 0.3), 0.7, 1), m.R(0.95, 1.25), mix(t0, C('#2f8a58'), m.R(0.2, 0.9)), { folhas: longe ? 5 : 9, vale: 0.8, vento: 0.3 });
  for (let k = 0; k < (longe ? 0 : 7); k++) { const a = PI / 2 + (k - 3) * 0.45, x = m.R(-2.6, 2.6); m.fronde(V(x, 0.3, 0.9), V(Math.cos(a), 1.1, Math.sin(a) * 0.9), 1.8, 0.4, mix(C('#236e4e'), C('#4aa562'), m.r()), { seg: 6, peso: 1.4, vento: 0.5 }); }
  // o fundo: pano escuro de beira recortada, para não ver o vazio entre os troncos
  const n = 9, lo = [], hi = []; for (let k = 0; k <= n; k++) { const x = -4 + (k / n) * 8; lo.push(m.v(V(x, -0.3, -1.9), V(0, 0.3, 1).normalize(), C('#0c3b3b'), 0, 0, 1.5)); hi.push(m.v(V(x, (k === 0 || k === n ? 0.2 : k === 1 || k === n - 1 ? 6.2 : 7.4) + (k % 2 ? 0.9 : 0) + m.R(-0.2, 0.2), -1.9), V(0, 0.6, 1).normalize(), C('#22776c'), 0, 0, 1.5)); } for (let k = 0; k < n; k++) m.q(lo[k], lo[k + 1], hi[k + 1], hi[k]);
  return m;
}
function figueira() {
  const m = new Malha(7), Q = 9, L = 30, alturas = [-0.15, 0.12, 0.4, 0.8, 1.35, 2.0, 2.8, 3.6, 4.4], bark = C('#8a5a38'), dark = C('#432a2a'), from = m.i.length, rows = [], ang = Array.from({ length: Q }, (_, k) => (k / Q) * TAU + m.R(-0.14, 0.14)), forca = ang.map(() => m.R(0.8, 1.2));
  const raioTronco = (a, y) => { let ridge = 0; for (let k = 0; k < Q; k++) { const d = Math.abs(Math.atan2(Math.sin(a - ang[k]), Math.cos(a - ang[k]))); ridge = Math.max(ridge, forca[k] * Math.exp(-((d / 0.2) ** 2))); } const base = 0.82 + 0.35 * Math.exp(-y / 0.8) + (y > 2.8 ? (y - 2.8) * 0.2 : 0); return [base + ridge * (0.16 + 1.25 * Math.exp(-Math.max(0, y) / 0.75)), ridge]; };
  for (const y of alturas) { const row = []; for (let k = 0; k <= L; k++) { const a = ((k % L) / L) * TAU, [r, rd] = raioTronco(a, y), [r1] = raioTronco(a - 0.08, y), [r2] = raioTronco(a + 0.08, y), n = V(Math.cos(a), 0, Math.sin(a)).addScaledVector(V(-Math.sin(a), 0, Math.cos(a)), -(r2 - r1) / 0.16 / r).add(V(0, y < 1.4 ? 0.45 : 0, 0)).normalize(); const cc = mix(dark, bark, 0.15 + rd * 0.95).lerp(K.musgo, y < 0.9 && rd < 0.5 ? 0.3 : 0); row.push(m.v(V(Math.cos(a) * r, y, Math.sin(a) * r), n, cc, 0, 0, 4, 1, k / L, Math.max(0, y) / 8)); } rows.push(row); }
  for (let j = 0; j < rows.length - 1; j++) for (let k = 0; k < L; k++) m.q(rows[j][k + 1], rows[j][k], rows[j + 1][k], rows[j + 1][k + 1]);
  m.casco(from);
  // raízes que correm pelo chão, saindo de cada sapopema, com um galho
  ang.forEach((a, k) => { const r0 = raioTronco(a, 0.1)[0] - 0.35, l = m.R(1.5, 2.8), w = m.R(-0.5, 0.5), pt = (t, da = 0) => { const q = r0 + l * t, b = a + (w * t * t + 0.16 * Math.sin(t * 5 + k)) + da * t; return V(Math.cos(b) * q, 0.26 * (1 - t) - 0.05 * t, Math.sin(b) * q); }; const cc = (t, s) => shade(mix(bark, dark, t * 0.5), s % 2 ? 0.8 : 1.1); m.tubo([0, 0.22, 0.45, 0.72, 1].map((t) => pt(t)), (t) => 0.25 * (1 - 0.85 * t), 5, cc); m.tubo([0.4, 0.7, 1].map((t) => pt(t, k % 2 ? 0.55 : -0.55)), (t) => 0.13 * (1 - 0.8 * t), 4, cc, { casco: false }); });
  // galhos grossos abrindo como taça
  const ms = [{ c: V(0, 7.3, 0), r: V(2.6, 1.25, 2.6) }];
  for (let k = 0; k < 7; k++) { const a = k * 0.8976 + 0.25, l = m.R(2.9, 3.5), y = m.R(5.5, 6.2), e = V(Math.cos(a) * l, y, Math.sin(a) * l); m.tubo([V(Math.cos(a) * 0.55, 3.5, Math.sin(a) * 0.55), V(Math.cos(a) * 1.35, 4.6, Math.sin(a) * 1.35), V(Math.cos(a) * 2.2, 5.2, Math.sin(a) * 2.2), e], (t) => 0.46 - 0.3 * t, 6, (t, s) => shade(bark, s % 2 ? 0.75 : 1.08)); ms.push({ c: e.clone().add(V(Math.cos(a) * 0.35, 0.3, Math.sin(a) * 0.35)), r: V(1.75, 1.0, 1.75) }); }
  m.copa(ms, { cor: [C('#0b5c4a'), C('#47b04c'), C('#7fd45c')], miolo: C('#1d7058'), tufo: 1.0, quantos: 93, telha: 0.4, fundo: -0.35 });
  // raízes aéreas: a cortina
  for (let g = 0; g < 9; g++) { const ga = g * 0.698 + m.R(-0.15, 0.15), gl = m.R(1.9, 3.5); if (Math.sin(ga) > 0.7) continue; for (let k = 0; k < 4; k++) { const a = ga + m.R(-0.16, 0.16), l = gl + m.R(-0.3, 0.3), h = m.R(4.7, 5.4), chao = k < 2, y1 = chao ? 0 : m.R(1.0, 2.8), p = V(Math.cos(a) * l, h, Math.sin(a) * l), b = V(Math.cos(ga) * gl + m.R(-0.18, 0.18), y1, Math.sin(ga) * gl + m.R(-0.18, 0.18)), md = (t, w) => p.clone().lerp(b, t).add(V(m.R(-w, w), 0, m.R(-w, w))); m.tubo([p, md(0.33, 0.2), md(0.68, 0.16), b], (t) => (k === 0 ? 0.05 + 0.07 * t * t : chao ? 0.03 + 0.03 * t : 0.03 * (1 - 0.7 * t)), 3, (t, s) => shade(mix(C('#5d3d33'), C('#94683f'), t), s ? 0.72 : 1.1), { casco: false, vento: chao ? (t) => 0.25 * Math.sin(t * PI) : (t) => 0.5 * t }); } }
  for (let k = 0; k < 5; k++) { const a = 0.7 + k * 1.25, l = 3.4; pendura(m, V(Math.cos(a) * l, 5.2, Math.sin(a) * l), m.R(1.2, 2.2), { folhas: 4 }); }
  // os símbolos que brilham no tronco (as marcas dos Despertos), do lado da clareira
  const glifo = (a, y, pts) => { for (let k = 0; k < pts.length - 1; k++) { const P = (q) => { const b = a + q[0], r = raioTronco(b, y + q[1])[0] + 0.05; return V(Math.cos(b) * r, y + q[1], Math.sin(b) * r); }, p = P(pts[k]), q = P(pts[k + 1]), d = q.clone().sub(p).normalize(), n = V(Math.cos(a), 0, Math.sin(a)), s = d.clone().cross(n).multiplyScalar(0.032), c = C('#5ff2dc'); const i = [p.clone().add(s), p.clone().sub(s), q.clone().sub(s), q.clone().add(s)].map((x) => m.v(x, n, c, 0, 0, 2)); m.q(...i); } };
  const arco = (cx, cy, r0, r1, a0, a1, n) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, w = a0 + (a1 - a0) * t, r = r0 + (r1 - r0) * t; return [cx + Math.cos(w) * r * 0.62, cy + Math.sin(w) * r]; });
  glifo(PI / 2 + 0.05, 2.45, arco(0, 0, 0.05, 0.3, 0, 9.5, 11)); glifo(PI / 2 - 0.62, 1.95, arco(0, 0, 0.2, 0.2, 0.5, 5.8, 6)); glifo(PI / 2 - 0.62, 1.95, [[-0.02, 0], [0.13, 0]]); glifo(PI / 2 + 0.72, 1.9, [[-0.12, 0.2], [0, 0], [0.12, 0.2]]); glifo(PI / 2 + 0.72, 1.9, [[0, 0], [0, -0.22]]); return m;
}
