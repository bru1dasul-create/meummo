// A pedra da caverna em 3D (teste 3D, etapa 2; [arte], 22/12).
//
// É a MESMA pedra do 2.5D. O `facetRock` (world/sul.js, do [mundo]; interno, não exportado) sorteia a base irregular no
// chão, a barriga, o ombro e a coroa com o gerador repetível do 2.5D (PD.math.rng) e a semente da posição. Aqui os
// mesmos sorteios, na mesma ordem, dão os mesmos 25 pontos (3 voltas de 8 e a coroa) e as mesmas faces (16 de 4 lados e
// 8 triângulos até a coroa, sem fundo), com a mesma normal de cada face e o mesmo tom da luz do dia.
// O teste tests/teste3d-pedra.test.ts roda o sul.js de verdade com uma câmera espiã e confere ponto por ponto e tom por
// tom: se o [mundo] mudar a pedra, o teste avisa.
//
// Coordenadas do jogo (cm): x leste, y sul, z cima. No three: (x, z, y) (figura3d.js).
import * as THREE from 'three';

const TAU = Math.PI * 2;
/** As voltas da pedra comum e da chata (a laje da oferenda): [z, raio]. z < 0: cm abaixo do pé; senão fração da altura. */
const RINGS = [[-4, 1], [0.5, 0.97], [0.84, 0.68]];
const RINGS_FLAT = [[-4, 1], [0.72, 0.99], [1, 0.9]];

/** A pedra de dentro da caverna (`escura`) e a de fora (a da cachoeira, mais quente): os tons do lado escuro e do claro. */
export const DARK_ROCK = { dark: [26, 24, 24], light: [104, 98, 92] };
export const CAVE_ROCK = { dark: [58, 52, 46], light: [184, 172, 150] };

/** Uma `rocha` do mapa (map.props) nos termos do facetRock, como o `small.rocha` do sul.js. */
export function rockOf(d, z0 = 0) {
  return { x: d.x, y: d.y, z0, rx: d.r, ry: d.r * 0.86, h: d.h, seed: Math.round(d.x * 3 + d.y * 7), moss: !!d.moss, colors: d.dark ? DARK_ROCK : CAVE_ROCK };
}

/**
 * Os pontos da pedra, como o facetRock: `o` = { x, y, z0, rx, ry, h, seed, flat? } (cm); `rng(seed)` = PD.math.rng.
 * Devolve { rings: [[{x, y, z} ×8] ×3] (do pé para o alto), crown }.
 */
export function rockPoints(o, rng) {
  const rnd = rng(o.seed);
  const N = 8;
  const rot = rnd() * TAU;
  const R = o.flat ? RINGS_FLAT : RINGS;
  const jit = [];
  for (let k = 0; k < N; k++) jit.push([(rnd() - 0.5) * 0.45, 0.86 + rnd() * 0.2]);
  const rings = R.map(([zk, rk], ri) =>
    jit.map(([da, f], k) => {
      const a = rot + (k / N) * TAU + da + ri * 0.07;
      // (a ordem importa: no 2.5D o sorteio do raio vem antes do da altura)
      const rr = f * rk * (ri ? 0.94 + rnd() * 0.1 : 1);
      const z = zk < 0 ? o.z0 + zk : o.z0 + o.h * zk * (ri === R.length - 1 && !o.flat ? 0.92 + rnd() * 0.12 : 1);
      return { x: o.x + Math.cos(a) * o.rx * rr, y: o.y + Math.sin(a) * o.ry * rr, z };
    }),
  );
  const crown = { x: o.x + (rnd() - 0.5) * o.rx * 0.25, y: o.y + (rnd() - 0.5) * o.ry * 0.25, z: o.z0 + o.h };
  return { rings, crown };
}

const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;

/**
 * As faces da pedra, como o ringRock: cada uma com os pontos, o meio e a normal (dos 3 primeiros pontos, virada para fora
 * do centro (x, y, z0 + 0,35·h)). As 16 faixas entre as voltas vêm antes dos 8 triângulos da coroa.
 */
export function rockFaces(o, pts) {
  const { rings, crown } = pts;
  const N = rings[0].length;
  const top = rings[rings.length - 1];
  const list = [];
  for (let ri = 0; ri < rings.length - 1; ri++) {
    for (let k = 0; k < N; k++) {
      const j = (k + 1) % N;
      list.push([rings[ri][k], rings[ri][j], rings[ri + 1][j], rings[ri + 1][k]]);
    }
  }
  for (let k = 0; k < N; k++) list.push([top[k], top[(k + 1) % N], crown]);
  const center = { x: o.x, y: o.y, z: o.z0 + o.h * 0.35 };
  return list.map((f) => {
    const c = { x: 0, y: 0, z: 0 };
    for (const q of f) {
      c.x += q.x / f.length;
      c.y += q.y / f.length;
      c.z += q.z / f.length;
    }
    let n = cross(sub(f[1], f[0]), sub(f[2], f[0]));
    if (dot(n, sub(c, center)) < 0) n = { x: -n.x, y: -n.y, z: -n.z };
    const l = Math.hypot(n.x, n.y, n.z) || 1;
    return { pts: f, c, n: { x: n.x / l, y: n.y / l, z: n.z / l } };
  });
}

/** O quanto a face pega da luz do dia no 2.5D (0 a 1): a rampa contínua do ringRock. */
export function rockLit(n, L) {
  const v = 0.42 + 0.62 * dot(n, L);
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
/** O tom da face (rgb 0-255), como o ringRock pinta. */
export function rockTone(n, L, colors) {
  const lit = rockLit(n, L);
  return colors.dark.map((v, i) => Math.round(v + (colors.light[i] - v) * lit));
}

/**
 * Várias pedras numa malha só (uma chamada de desenho): triângulos soltos (cada face com a sua normal, chapada como no
 * 2.5D), a cor do tom do 2.5D (`color`, já em linear) e o número da pedra (`aRock`, para a janela de cada uma).
 * Para o acabamento do 2.5D (facetRock), cada ponto leva também:
 *  - `aEdge`: onde ele está na face (a quatro lados: u, v e -1, com v = 0 em cima; o triângulo do topo: as 3 partes), para
 *    o risco entre as faces e o degradê de cada face (claro em cima, escuro embaixo);
 *  - `aInfo`: a altura e o raio da pedra (o pé assentado no chão, mais escuro), se ela tem musgo e se a beirada de cima
 *    desta face pega a luz (o filete claro do topo);
 *  - `aSmooth`: a normal média do ponto (a casca de tinta é empurrada por ela: pelas normais chapadas a casca abria nas
 *    quinas).
 * `rocks`: [{ o (rockOf), pts (rockPoints), faces }]; `L`: a luz do dia em cm do jogo (cam.light).
 */
export function rockGeometry(rocks, L) {
  let tris = 0;
  for (const r of rocks) tris += r.faces.reduce((s, f) => s + f.pts.length - 2, 0);
  const pos = new Float32Array(tris * 9);
  const nor = new Float32Array(tris * 9);
  const col = new Float32Array(tris * 9);
  const idx = new Float32Array(tris * 3);
  const edge = new Float32Array(tris * 9);
  const info = new Float32Array(tris * 12);
  const smooth = new Float32Array(tris * 9);
  const tmp = new THREE.Color();
  let v = 0;
  const put = (q, n, c, i, e, inf, sm) => {
    pos[v * 3] = q.x;
    pos[v * 3 + 1] = q.z;
    pos[v * 3 + 2] = q.y;
    nor[v * 3] = n.x;
    nor[v * 3 + 1] = n.z;
    nor[v * 3 + 2] = n.y;
    col[v * 3] = c.r;
    col[v * 3 + 1] = c.g;
    col[v * 3 + 2] = c.b;
    idx[v] = i;
    edge.set(e, v * 3);
    info.set(inf, v * 4);
    smooth[v * 3] = sm.x;
    smooth[v * 3 + 1] = sm.z;
    smooth[v * 3 + 2] = sm.y;
    v++;
  };
  rocks.forEach((r, i) => {
    const o = r.o;
    const N = r.pts.rings[0].length;
    const bands = r.pts.rings.length - 1;
    // a normal média de cada ponto (pela posição: os pontos se repetem entre as faces)
    const sums = new Map();
    const keyOf = (q) => `${q.x.toFixed(3)},${q.y.toFixed(3)},${q.z.toFixed(3)}`;
    for (const f of r.faces) {
      for (const q of f.pts) {
        const k = keyOf(q);
        const s = sums.get(k) || { x: 0, y: 0, z: 0 };
        s.x += f.n.x;
        s.y += f.n.y;
        s.z += f.n.z;
        sums.set(k, s);
      }
    }
    for (const s of sums.values()) {
      const l = Math.hypot(s.x, s.y, s.z) || 1;
      s.x /= l;
      s.y /= l;
      s.z /= l;
    }
    r.faces.forEach((f, fi) => {
      const t = rockTone(f.n, L, o.colors);
      tmp.setRGB(t[0] / 255, t[1] / 255, t[2] / 255, THREE.SRGBColorSpace);
      const quad = f.pts.length === 4;
      // as partes da face em cada ponto: a quatro lados [ring ri][k], [ri][j], [ri+1][j], [ri+1][k] (ri+1 é o de cima)
      const params = quad ? [[0, 1, -1], [1, 1, -1], [1, 0, -1], [0, 0, -1]] : [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
      // o filete claro da beirada de cima (só nas faces da faixa de cima, do lado da luz: facetRock)
      let rim = 0;
      if (quad && Math.floor(fi / N) === bands - 1) {
        const a = f.pts[3], b = f.pts[2];
        const mx = (a.x + b.x) / 2 - o.x, my = (a.y + b.y) / 2 - o.y;
        if (mx * L.x + my * L.y > 0) rim = 1;
      }
      const inf = [o.h, o.ry, o.moss ? 1 : 0, rim];
      for (let k = 1; k < f.pts.length - 1; k++) {
        let ia = 0, ib = k, ic = k + 1;
        const a = f.pts[ia], b = f.pts[ib], c = f.pts[ic];
        // em leque a partir do 1º ponto; no three a frente é a volta anti-horária vista de fora (a troca y↔z do jogo para o
        // three espelha a volta: confere pela normal de fora)
        const nt = cross(sub({ x: b.x, y: b.z, z: b.y }, { x: a.x, y: a.z, z: a.y }), sub({ x: c.x, y: c.z, z: c.y }, { x: a.x, y: a.z, z: a.y }));
        if (nt.x * f.n.x + nt.y * f.n.z + nt.z * f.n.y < 0) [ib, ic] = [ic, ib];
        for (const ii of [ia, ib, ic]) {
          const q = f.pts[ii];
          put(q, f.n, tmp, i, params[ii], inf, sums.get(keyOf(q)));
        }
      }
    });
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aRock', new THREE.BufferAttribute(idx, 1));
  g.setAttribute('aEdge', new THREE.BufferAttribute(edge, 3));
  g.setAttribute('aInfo', new THREE.BufferAttribute(info, 4));
  g.setAttribute('aSmooth', new THREE.BufferAttribute(smooth, 3));
  g.computeBoundingSphere();
  return g;
}

/** Monta as pedras do mapa: { o, pts, faces } de cada `rocha` de `props` (filtradas por `keep`, se vier). */
export function rocksOf(props, rng, keep) {
  const out = [];
  for (const d of props) {
    if (d.kind !== 'rocha' || (keep && !keep(d))) continue;
    const o = rockOf(d);
    const pts = rockPoints(o, rng);
    out.push({ d, o, pts, faces: rockFaces(o, pts) });
  }
  return out;
}
