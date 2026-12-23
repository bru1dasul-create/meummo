// O teste 3D (prototipos/pindorama-3d/, da [arte]), etapa 2: a pedra 3D da Toca é a MESMA pedra do 2.5D. O desenho do
// 2.5D (facetRock e ringRock, internos do world/sul.js, do [mundo]) roda aqui de verdade com uma câmera espiã, e cada
// pedra da caverna sai com os mesmos 25 pontos, as mesmas faces e o mesmo tom em cada face. Se o [mundo] mudar a pedra
// (os sorteios, as voltas, a luz ou as cores), este teste avisa que a cópia do 3D (rocha3d.js) precisa acompanhar.

import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { DARK_ROCK, rockFaces, rockGeometry, rockOf, rockPoints, rocksOf, rockTone, type RockSpec } from '../prototipos/pindorama-3d/js/rocha3d.js';

type P3 = { x: number; y: number; z: number };
type RockProp = { kind: string; x: number; y: number; r: number; h: number; moss?: boolean; dark?: boolean };
type Spy = { zoom: number; dpr: number; toCamera: P3; light: P3; p(pt: P3): { x: number; y: number }; depth(pt: P3): number };
type PD2 = {
  math: { rng(seed: number): () => number };
  tmj: { toMap(tmj: unknown): { props: RockProp[] } };
  city: { small: { rocha: { paint(ctx: unknown, cam: Spy, d: RockProp, z0: number, ink: number): void } } };
};

/** Uma tela 2D de mentira que só anota as cores de preencher (as faces da pedra são `rgb(r,g,b)`). */
function fakeCtx(fills: string[] = []) {
  const state: Record<string, unknown> = {};
  return new Proxy(state, {
    get(t, p) {
      if (p in t) return t[p as string];
      if (typeof p === 'string' && p.startsWith('create')) return () => ({ addColorStop() {} });
      return () => {};
    },
    set(t, p, v) {
      if (p === 'fillStyle' && typeof v === 'string') fills.push(v);
      t[p as string] = v;
      return true;
    },
  });
}

/** O 2.5D de verdade: as contas, o leitor do mapa e o sul.js (com o mínimo do props.js que ele usa ao carregar). */
function load2d(): PD2 {
  class Path2D {
    moveTo() {}
    lineTo() {}
    closePath() {}
    arc() {}
    ellipse() {}
    rect() {}
    bezierCurveTo() {}
    quadraticCurveTo() {}
    addPath() {}
  }
  const noop = () => {};
  const sandbox = {
    window: { PD: { props: { help: { INK: '#1b100d', onWall: noop, box: noop, circleShadow: noop, boxShadow: noop, lineShadow: noop, roofTree: noop }, poly: noop }, city: { small: {} } } },
    Path2D,
    document: { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx() }) },
    performance: { now: () => 0 },
  };
  for (const file of ['core/math.js', 'world/tmj.js', 'world/sul.js']) {
    runInNewContext(readFileSync(new URL(`../prototipos/pindorama-25d/js/${file}`, import.meta.url), 'utf8'), sandbox);
  }
  return sandbox.window.PD as unknown as PD2;
}

const PD = load2d();
const map = PD.tmj.toMap(JSON.parse(readFileSync(new URL('../public/assets/maps-iso/caverna.tmj', import.meta.url), 'utf8')));
const rocks = map.props.filter((p) => p.kind === 'rocha');
const inToca = (d: RockProp) => d.x >= 3700 && d.x <= 6300 && d.y >= 200 && d.y <= 2000;
/** A luz do dia do 2.5D (iso.js: norm(-0,62; 0,26; 0,74)), fixa no mundo. */
const L = (() => {
  const v = { x: -0.62, y: 0.26, z: 0.74 };
  const l = Math.hypot(v.x, v.y, v.z);
  return { x: v.x / l, y: v.y / l, z: v.z / l };
})();

/** Os 25 pontos que o desenho do 2.5D projeta: com a câmera "de costas para tudo", ele só passa pelo casco. */
function spyPoints(d: RockProp): P3[] {
  const rec: P3[] = [];
  const spy: Spy = {
    zoom: 1,
    dpr: 1,
    toCamera: { x: 0, y: 0, z: 0 },
    light: { x: 0, y: 0, z: 0 },
    p(pt) {
      rec.push({ x: pt.x, y: pt.y, z: pt.z });
      return { x: pt.x, y: pt.y };
    },
    depth: () => 0,
  };
  PD.city.small.rocha.paint(fakeCtx(), spy, d, 0, 1);
  return rec;
}

/** Os tons das faces que o 2.5D pinta, vistas de `toCamera` (na ordem das faces: a profundidade é igual para todas). */
function spyTones(d: RockProp, toCamera: P3): string[] {
  const fills: string[] = [];
  const spy: Spy = { zoom: 1, dpr: 1, toCamera, light: L, p: (pt) => ({ x: pt.x, y: pt.y }), depth: () => 0 };
  PD.city.small.rocha.paint(fakeCtx(fills), spy, d, 0, 1);
  return fills.filter((f) => /^rgb\(\d+,\d+,\d+\)$/.test(f));
}

describe('a pedra 3D da Toca é a do 2.5D', () => {
  it('lê as pedras da caverna (as 44 da Toca, todas escuras)', () => {
    expect(rocks.length).toBeGreaterThan(100);
    const toca = rocks.filter(inToca);
    expect(toca.length).toBe(44);
    expect(toca.every((d) => d.dark)).toBe(true);
    expect(rockOf(toca[0]).colors).toBe(DARK_ROCK);
  });

  it('cada pedra tem os mesmos 25 pontos (3 voltas de 8 e a coroa), na mesma ordem', () => {
    let worst = 0;
    for (const d of rocks) {
      const spied = spyPoints(d);
      expect(spied.length).toBe(25);
      const { rings, crown } = rockPoints(rockOf(d), PD.math.rng);
      const mine = [...rings.flat(), crown];
      mine.forEach((q, i) => {
        worst = Math.max(worst, Math.abs(q.x - spied[i].x), Math.abs(q.y - spied[i].y), Math.abs(q.z - spied[i].z));
      });
    }
    expect(worst).toBeLessThan(1e-9);
  });

  it('as faces e os tons batem com o ringRock: vistas de cima e da câmera de sempre', () => {
    const fromTop = { x: 0, y: 0, z: 1 };
    const K = Math.SQRT1_2;
    const fromGame = { x: K * Math.cos(Math.PI / 6), y: K * Math.cos(Math.PI / 6), z: Math.sin(Math.PI / 6) };
    for (const d of rocks) {
      const o = rockOf(d);
      const faces = rockFaces(o, rockPoints(o, PD.math.rng));
      expect(faces.length).toBe(24);
      for (const toCamera of [fromTop, fromGame]) {
        const mine = faces
          .filter((f) => f.n.x * toCamera.x + f.n.y * toCamera.y + f.n.z * toCamera.z > 0)
          .map((f) => `rgb(${rockTone(f.n, L, o.colors).join(',')})`);
        expect(mine).toEqual(spyTones(d, toCamera));
      }
    }
  });

  it('a malha das pedras da Toca: 40 triângulos por pedra, todos virados para fora e com o tom do 2.5D', () => {
    const toca = rocksOf(map.props as unknown as Record<string, unknown>[], PD.math.rng, (d) => inToca(d as unknown as RockProp));
    expect(toca.length).toBe(44);
    const g = rockGeometry(toca, L);
    const pos = g.getAttribute('position');
    const nor = g.getAttribute('normal');
    const col = g.getAttribute('color');
    const idx = g.getAttribute('aRock');
    expect(pos.count).toBe(44 * 40 * 3);
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
    for (let t = 0; t < pos.count / 3; t++) {
      a.fromBufferAttribute(pos, t * 3);
      b.fromBufferAttribute(pos, t * 3 + 1);
      c.fromBufferAttribute(pos, t * 3 + 2);
      n.fromBufferAttribute(nor, t * 3);
      const face = b.clone().sub(a).cross(c.clone().sub(a));
      // a frente no three (anti-horária vista de fora) aponta para o mesmo lado da normal de fora
      expect(face.dot(n)).toBeGreaterThan(0);
      expect(idx.getX(t * 3)).toBe(idx.getX(t * 3 + 2));
    }
    // o tom da 1ª face da 1ª pedra, de volta para sRGB, é o rgb do 2.5D
    const f0 = toca[0].faces[0];
    const tone = rockTone(f0.n, L, toca[0].o.colors);
    const back = new THREE.Color(col.getX(0), col.getY(0), col.getZ(0)).getHexString(THREE.SRGBColorSpace);
    expect(back).toBe(tone.map((v: number) => v.toString(16).padStart(2, '0')).join(''));
  });

  it('a semente e o tamanho vêm da posição e do raio, como o small.rocha do sul.js', () => {
    const d = rocks.find(inToca) as RockProp;
    const o: RockSpec = rockOf(d);
    expect(o.seed).toBe(Math.round(d.x * 3 + d.y * 7));
    expect(o.rx).toBe(d.r);
    expect(o.ry).toBeCloseTo(d.r * 0.86, 9);
    expect(o.z0).toBe(0);
  });
});
