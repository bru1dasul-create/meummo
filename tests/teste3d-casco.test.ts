// O teste 3D (prototipos/pindorama-3d/, da [arte]), etapa 3, desempenho (26/12): o casco 3D dos volumes da Cuca e das
// peças do herói (casco3d.js). Ele dá os MESMOS triângulos, na mesma ordem, que o ConvexHull do three (o de antes, umas 5
// vezes mais lento): nas faces planas, outra diagonal muda o desenho (o puxão do caldeirão mexe a malha ponto a ponto).

import { IcosahedronGeometry, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { HULL_MAX, hullTris } from '../prototipos/pindorama-3d/js/casco3d.js';
import type { Hull } from '../prototipos/pindorama-3d/js/casco3d.js';
import { hullGeometry } from '../prototipos/pindorama-3d/js/figura3d.js';

// (sem tipos, como o three: o nome num texto, para o TypeScript não procurar)
const { ConvexHull } = await import('three/addons/math/ConvexHull.js' as string);

type P3 = [number, number, number];
const TAU = Math.PI * 2;

/** Um sorteio que é sempre o mesmo. */
function dice(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Um anel deitado de `n` pontos, de raio `r`, na altura `z`. */
const ring = (n: number, r: number, z: number, flat = 1): P3[] =>
  Array.from({ length: n }, (_, i) => [r * Math.cos((i / n) * TAU), r * flat * Math.sin((i / n) * TAU), z]);
/** Nuvens como as da Cuca, em cm: muitos pontos no mesmo plano, que é onde o arredondamento escolhe as diagonais. */
const CLOUDS: Record<string, (r: () => number) => P3[]> = {
  saia: () => [...ring(18, 62, 0, 0.9), ...ring(14, 34, 55, 0.8)],
  vestido: (r) => [0, 1, 2, 3, 4, 5].flatMap((k) => ring(32, 60 - 8 * k + 4 * r(), 26 * k, 0.8)),
  cabeça: (r) => [0, 1, 2, 3, 4, 5, 6, 7].flatMap((k) => ring(8, 20 * Math.sin(((k + 0.5) / 8) * Math.PI) * (1 + 0.1 * r()), 5 * k, 0.9)),
  cone: () => [[0, 0, 70], ...ring(24, 30, 0), ...ring(6, 15, 0)],
  bola: (r) => Array.from({ length: 60 }, () => [40 * (r() - r()), 40 * (r() - r()), 40 * (r() - r())]),
};
/** A nuvem girada e longe da origem (como no mapa), com um tiquinho de ruído, em fila. */
function place(P: P3[], r: () => number, noise = 0): Float64Array {
  const a = r() * TAU, b = r() * TAU, ox = (r() - 0.5) * 8000, oy = (r() - 0.5) * 8000;
  const cut = () => (r() - 0.5) * noise;
  return Float64Array.from(
    P.flatMap(([x, y, z]) => {
      const u = x * Math.cos(a) - y * Math.sin(a), v = x * Math.sin(a) + y * Math.cos(a);
      return [ox + u + cut(), v * Math.cos(b) - z * Math.sin(b) + cut(), oy + v * Math.sin(b) + z * Math.cos(b) + cut()];
    }),
  );
}
/** O casco do three, como o bicho3d.js o lia: os triângulos na ordem das faces dele. */
function threeHull(X: Float64Array): { tri: number[]; used: number[] } {
  const V = Array.from({ length: X.length / 3 }, (_, i) => new Vector3(X[i * 3], X[i * 3 + 1], X[i * 3 + 2]));
  const tri: number[] = [];
  for (const f of new ConvexHull().setFromPoints(V).faces) {
    let e = f.edge;
    do {
      tri.push(V.indexOf(e.head().point));
      e = e.next;
    } while (e !== f.edge);
  }
  return { tri, used: [...new Set(tri)].sort((a, b) => a - b) };
}
/** Confere sem confiar no casco: fechado, V - A + F = 2, e nenhum ponto a mais de `slack` do lado de fora de uma face. */
function expectSound(X: Float64Array, h: Hull | null, slack: number, name: string): void {
  if (!h) throw new Error(`${name}: sem casco`);
  const { tri, used } = h, edges = new Set<number>();
  for (let k = 0; k < tri.length; k++) edges.add(tri[k] * 65536 + tri[k - (k % 3) + ((k + 1) % 3)]);
  expect(edges.size, `${name}: aresta repetida`).toBe(tri.length);
  expect([...edges].every((e) => edges.has((e % 65536) * 65536 + Math.floor(e / 65536))), `${name}: aresta aberta`).toBe(true);
  expect(used.length - tri.length / 2 + tri.length / 3, name).toBe(2);
  expect([...used], name).toEqual([...new Set(tri)].sort((a, b) => a - b));
  const at = (i: number) => new Vector3(X[i * 3], X[i * 3 + 1], X[i * 3 + 2]);
  let out = 0;
  for (let k = 0; k < tri.length; k += 3) {
    const a = at(tri[k]), normal = at(tri[k + 1]).sub(a).cross(at(tri[k + 2]).sub(a));
    // (o plano de um triângulo fino demais é só arredondamento)
    if (normal.length() < 1e-3) continue;
    normal.normalize();
    for (let i = 0; i < X.length / 3; i++) out = Math.max(out, at(i).sub(a).dot(normal));
  }
  expect(out, `${name}: ponto do lado de fora (cm)`).toBeLessThan(slack);
}

describe('o casco 3D rápido', () => {
  it('dá os mesmos triângulos que o do three, na mesma ordem', () => {
    const r = dice(26);
    let clouds = 0;
    for (const [name, make] of Object.entries(CLOUDS)) {
      // (as faces planas de verdade; as que o arredondamento entorta; e as com 1 mm de ruído)
      for (const noise of [0, 1e-12, 1e-9, 0.1]) {
        for (let k = 0; k < 12; k++) {
          const X = place(make(r), r, noise), h = hullTris(X, X.length / 3), three = threeHull(X);
          expect(h && [...h.tri], `${name}, ruído ${noise}`).toEqual(three.tri);
          expect(h && [...h.used], `${name}, ruído ${noise}`).toEqual(three.used);
          expectSound(X, h, 1e-6, name);
          clouds++;
        }
      }
    }
    expect(clouds).toBe(240);
  });

  it('com pontos repetidos ou quase, o casco sai fechado e com todos dentro (o do three às vezes sai furado)', () => {
    const r = dice(7);
    for (const [name, make] of Object.entries(CLOUDS)) {
      for (const apart of [0, 1e-13, 1e-11, 1e-9, 1e-7, 1e-5]) {
        for (let k = 0; k < 12; k++) {
          const P = make(r), twins = P.filter(() => r() < 0.5).map((p) => p.map((v) => v + (r() - 0.5) * apart) as P3);
          const X = place([...P, ...twins], r);
          expectSound(X, hullTris(X, X.length / 3), 1e-5, `${name}, pontos a ${apart} cm`);
        }
      }
    }
  });

  it('sem volume (chata, alinhada, menos de 4 pontos distintos) ou com número inválido, é null', () => {
    const r = dice(3), line = ring(20, 40, 0).map(([x]): P3 => [x, 2 * x, -x]);
    const hull = (X: Float64Array, n = X.length / 3) => hullTris(X, n);
    expect(hull(place(ring(24, 40, 0), r))).toBeNull();
    expect(hull(place(line, r))).toBeNull();
    expect(hull(place([...ring(3, 40, 0), ...ring(3, 40, 0), ...ring(3, 40, 0)], r))).toBeNull();
    expect(hull(place(ring(20, 0, 5), r))).toBeNull();
    expect(hull(place(ring(3, 40, 0), r))).toBeNull();
    for (const bad of [NaN, Infinity, -Infinity]) {
      for (const at of [0, 40, 95]) {
        const X = place(CLOUDS.saia(r), r);
        X[at] = bad;
        expect(hull(X), `${bad} no lugar ${at}`).toBeNull();
      }
    }
    // (mais pontos do que cabem)
    expect(hull(place(Array.from({ length: HULL_MAX + 1 }, (): P3 => [r(), r(), r()]), r))).toBeNull();
  });

  it('as peças do herói (de 1 a 40 bolas, a perna da bermuda) saem com a mesma malha que o casco do three dava', () => {
    const r = dice(40);
    /** Os pontos de uma esfera de raio 1, sem repetir (como o figura3d.js). */
    const sphere = (detail: number): P3[] => {
      const at = new IcosahedronGeometry(1, detail).getAttribute('position'), seen = new Map<string, P3>();
      for (let i = 0; i < at.count; i++) {
        const p: P3 = [at.getX(i), at.getY(i), at.getZ(i)], key = p.map((v) => v.toFixed(4)).join();
        if (!seen.has(key)) seen.set(key, p);
      }
      return [...seen.values()];
    };
    for (const [balls, detail] of [[1, 2], [2, 2], [3, 1], [6, 2], [12, 1], [40, 1], [40, 0]]) {
      const unit = sphere(detail);
      for (let k = 0; k < 4; k++) {
        const ox = (r() - 0.5) * 8000, oy = (r() - 0.5) * 8000;
        const B = Array.from({ length: balls }, (_, i) => {
          const a = (i / balls) * TAU;
          return { c: new Vector3(ox + 9 * Math.cos(a) + r(), 60 + 25 * r(), oy + 7 * Math.sin(a) + r()), r: 2 + 6 * r() };
        });
        const X = Float64Array.from(B.flatMap(({ c, r: s }) => unit.flatMap(([x, y, z]) => [x * s + c.x, y * s + c.y, z * s + c.z])));
        const g = hullGeometry(B, detail)!, name = `${balls} bolas, nível ${detail}`;
        const P = g.getAttribute('position').array, N = g.getAttribute('normal').array, I = [...g.index!.array];
        // (cada ponto só uma vez, na ordem em que os triângulos usam)
        expect(I.reduce((top, i) => (i > top + 1 ? Infinity : Math.max(top, i)), -1), name).toBe(P.length / 3 - 1);
        const three = threeHull(X).tri;
        expect(I.flatMap((i) => [...P.slice(i * 3, i * 3 + 3)]), name).toEqual(three.flatMap((p) => [...Float32Array.from(X.slice(p * 3, p * 3 + 3))]));
        expect(I.flatMap((i) => [...N.slice(i * 3, i * 3 + 3)]), name).toEqual(three.flatMap((p) => unit[p % unit.length]));
      }
    }
    // (bolas demais para o casco: a peça sai com menos pontos por bola, e não some)
    const many = Array.from({ length: 60 }, (_, i) => ({ c: new Vector3(i, 2 * r(), 0), r: 5 }));
    expect(60 * 42).toBeGreaterThan(HULL_MAX);
    expect(hullGeometry(many, 1)!.index!.count).toBeGreaterThan(60);
  });

  it('só lê os n primeiros pontos, não mexe neles, e a resposta não depende das chamadas de antes', () => {
    const r = dice(11), X = place(CLOUDS.vestido(r), r), n = X.length / 3, before = X.slice();
    const first = hullTris(X, n), copy = first && { tri: first.tri.slice(), used: first.used.slice() };
    const longer = new Float64Array(X.length + 30).fill(NaN);
    longer.set(X);
    hullTris(longer, n + 5);
    for (const make of Object.values(CLOUDS)) hullTris(place(make(r), r), 30);
    expect(hullTris(longer, n)).toEqual(copy);
    // (o resultado é de quem chamou: as chamadas seguintes não mexem nele)
    expect(first).toEqual(copy);
    expect(X).toEqual(before);
  });
});
