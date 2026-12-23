// O teste 3D (prototipos/pindorama-3d/, da [arte]), etapa 2: a pedra 3D da Toca é a MESMA pedra do 2.5D. O desenho do
// 2.5D (facetRock e ringRock, internos do world/sul.js, do [mundo]) roda aqui de verdade com uma câmera espiã, e cada
// pedra (umas inventadas e as da caverna) sai com os mesmos 25 pontos, as mesmas faces e o mesmo tom em cada face.
// Enquanto o 2.5D desenhar as pedras inventadas como hoje (a impressão `ROCK_2D`, tirada do que ele desenha), uma
// diferença nelas quer dizer que a cópia do 3D (rocha3d.js, da [arte]) quebrou: o teste FALHA. Se o [mundo] mudar a
// pedra (os sorteios, as voltas, a luz ou as cores) e o 3D não acompanhar sozinho, o teste só AVISA (fica "pulado", com
// o que mudou), sem travar o `npm run check` dele: a cópia do 3D é que precisa acompanhar (e a impressão, ser trocada).
// As pedras do mapa de hoje (do [mundo]) só avisam. Achou o aviso? PEDIDO PARA [arte].

import { createHash } from 'node:crypto';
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

/** O 2.5D e o mapa (se o [mundo] mudou algo que este teste usa para carregar, null: só avisa). */
const loaded = (() => {
  try {
    const pd = load2d();
    const m = pd.tmj.toMap(JSON.parse(readFileSync(new URL('../public/assets/maps-iso/caverna.tmj', import.meta.url), 'utf8')));
    return { PD: pd, map: m };
  } catch (error) {
    console.warn(`Teste 3D: não carregou a pedra do 2.5D ou o mapa da caverna (PEDIDO PARA [arte]): ${(error as Error).message}`);
    return null;
  }
})();
/**
 * Pedras inventadas (comparadas mesmo se o mapa mudar): a clara, a escura alta, a baixa com musgo e a escura com musgo, e
 * duas em que o arredondamento da semente (x·3 + y·7) faz diferença: uma com a conta em ,75 e uma com o resto de conta do
 * mapa (3422,9999999999995, como uma pedra da caverna de hoje), que só o Math.round acerta (a 5ª verificação, 23/12, viu
 * as quatro primeiras passarem com o Math.floor).
 */
const INVENTED: RockProp[] = [
  { kind: 'rocha', x: 4123, y: 987, r: 61, h: 240 },
  { kind: 'rocha', x: 5210, y: 1604, r: 48, h: 420, dark: true },
  { kind: 'rocha', x: 812, y: 3333, r: 35, h: 60, moss: true },
  { kind: 'rocha', x: 2950.5, y: 77.25, r: 90, h: 130, moss: true, dark: true },
  { kind: 'rocha', x: 1000.25, y: 2000, r: 55, h: 180 },
  { kind: 'rocha', x: 2425, y: 3422.9999999999995, r: 70, h: 310, dark: true },
];
const PD = loaded ? loaded.PD : (null as unknown as PD2);
const map = loaded ? loaded.map : { props: [] as RockProp[] };
const rocks = map.props.filter((p) => p.kind === 'rocha');
const inToca = (d: RockProp) => d.x >= 3700 && d.x <= 6300 && d.y >= 200 && d.y <= 2000;
/** Os sorteios do 2.5D (core/math.js); sem ele, os do mesmo jeito daqui (a malha do 3D segue testada). */
const rng = loaded ? PD.math.rng : (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
/** A luz do dia do 2.5D (iso.js: norm(-0,62; 0,26; 0,74)), fixa no mundo. */
const L = (() => {
  const v = { x: -0.62, y: 0.26, z: 0.74 };
  const l = Math.hypot(v.x, v.y, v.z);
  return { x: v.x / l, y: v.y / l, z: v.z / l };
})();

/** As duas vistas comparadas: de cima e a da câmera de sempre (30° de inclinação, olhando para o noroeste). */
const FROM_TOP = { x: 0, y: 0, z: 1 };
const FROM_GAME = { x: Math.SQRT1_2 * Math.cos(Math.PI / 6), y: Math.SQRT1_2 * Math.cos(Math.PI / 6), z: Math.sin(Math.PI / 6) };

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

/**
 * A impressão do desenho da pedra no 2.5D: o que ele desenha para as pedras inventadas (os 25 pontos e os tons das
 * faces, de cima e da câmera de sempre), em sha-256 (os 16 primeiros). Muda só se o desenho delas mudar de verdade: não
 * com comentários, nem com os outros desenhos do sul.js que usam o ringRock (o morro, as pedras molhadas), e muda com
 * qualquer conta que ele use (4ª revisão, 23/12: a impressão do texto deixava isso de fora). Mudou? Conferir o
 * rocha3d.js contra o 2.5D novo e trocar aqui (o aviso diz a nova).
 */
const ROCK_2D = '55c5585281f39faa';
function rockPrint(): string | null {
  if (!loaded) return null;
  try {
    const round = (v: number) => Math.round(v * 1e6) / 1e6;
    const drawn = INVENTED.map((d) => [spyPoints(d).map((q) => [round(q.x), round(q.y), round(q.z)]), spyTones(d, FROM_TOP), spyTones(d, FROM_GAME)]);
    return createHash('sha256').update(JSON.stringify(drawn)).digest('hex').slice(0, 16);
  } catch {
    return null;
  }
}
const print2d = rockPrint();
/** O 2.5D carregou, o pintor da pedra está onde o 3D procura e desenha as pedras inventadas como hoje. */
const same2d = (() => {
  if (!loaded || print2d !== ROCK_2D) return false;
  const pd = loaded.PD as Partial<PD2>;
  return typeof pd.math?.rng === 'function' && typeof pd.city?.small?.rocha?.paint === 'function';
})();
if (!same2d) {
  console.warn(`Teste 3D: o desenho da pedra no 2.5D mudou (impressão ${print2d}, era ${ROCK_2D}) ou não carregou: conferir a cópia do 3D (rocha3d.js) e trocar ROCK_2D no teste (PEDIDO PARA [arte])`);
}

/**
 * O que não bate entre a pedra do 2.5D e a cópia do 3D, pedra a pedra: os 25 pontos (3 voltas de 8 e a coroa, na mesma
 * ordem), as 24 faces e o tom de cada face vista de cima e da câmera de sempre. Vazio: tudo igual.
 */
function rockDrift(list: RockProp[]): string[] {
  if (!loaded) return ['não carregou a pedra do 2.5D'];
  const out: string[] = [];
  for (const d of list) {
    if (out.length >= 5) break;
    const at = `a pedra em ${d.x}, ${d.y}`;
    try {
      const spied = spyPoints(d);
      const o = rockOf(d);
      const pts = rockPoints(o, PD.math.rng);
      const mine = [...pts.rings.flat(), pts.crown];
      if (spied.length !== mine.length) {
        out.push(`${at}: ${spied.length} pontos no 2.5D, ${mine.length} no 3D`);
        continue;
      }
      const worst = Math.max(...mine.map((q, i) => Math.max(Math.abs(q.x - spied[i].x), Math.abs(q.y - spied[i].y), Math.abs(q.z - spied[i].z))));
      if (!(worst < 1e-9)) out.push(`${at}: um ponto mudou ${worst} cm`);
      const faces = rockFaces(o, pts);
      if (faces.length !== 24) out.push(`${at}: ${faces.length} faces (eram 24)`);
      for (const toCamera of [FROM_TOP, FROM_GAME]) {
        const tones = faces
          .filter((f) => f.n.x * toCamera.x + f.n.y * toCamera.y + f.n.z * toCamera.z > 0)
          .map((f) => `rgb(${rockTone(f.n, L, o.colors).join(',')})`);
        if (JSON.stringify(tones) !== JSON.stringify(spyTones(d, toCamera))) out.push(`${at}: os tons das faces mudaram`);
      }
    } catch (error) {
      out.push(`${at}: o desenho do 2.5D deu erro (${(error as Error).message})`);
    }
  }
  return out;
}

const drift = rockDrift(INVENTED);
/** As pedras do mapa de hoje (do [mundo]): o 2.5D pode ter um jeito delas que as inventadas não têm; só avisa. */
const mapDrift = rockDrift(rocks);
const toca2d = rocks.filter(inToca);
const mapChanged = !loaded || toca2d.length !== 44 || !toca2d.every((d) => d.dark);
// (com o desenho de hoje, a diferença das inventadas sai no teste que falha; com um desenho novo, só no aviso)
if (drift.length && !same2d) console.warn(`Teste 3D: a pedra do 2.5D mudou e a do 3D não acompanhou (PEDIDO PARA [arte]):\n  ${drift.join('\n  ')}`);
if (mapDrift.length) console.warn(`Teste 3D: uma pedra do mapa da caverna sai diferente no 3D (PEDIDO PARA [arte]):\n  ${mapDrift.join('\n  ')}`);
if (loaded && mapChanged) console.warn(`Teste 3D: a Toca tem ${toca2d.length} pedras (eram 44, todas escuras): conferir o 3D (PEDIDO PARA [arte])`);

describe('a pedra 3D da Toca é a do 2.5D', () => {
  it.skipIf(mapChanged)('lê as pedras da caverna (as 44 da Toca, todas escuras)', () => {
    expect(rocks.length).toBeGreaterThan(100);
    expect(toca2d.length).toBe(44);
    expect(toca2d.every((d) => d.dark)).toBe(true);
  });

  it('a pedra escura usa as cores escuras', () => {
    expect(rockOf({ x: 4000, y: 1000, r: 50, h: 200, dark: true }).colors).toBe(DARK_ROCK);
  });

  // (se o 2.5D mudou a pedra e o 3D acompanhou sozinho, como numa troca dos sorteios, que o 3D usa os mesmos: passa)
  it.skipIf(drift.length > 0 && !same2d)('com o desenho do 2.5D de hoje, cada pedra inventada tem os mesmos 25 pontos, as mesmas faces e os mesmos tons do ringRock', () => {
    // (uma diferença aqui é da cópia do 3D, rocha3d.js: o 2.5D desenha as inventadas como na impressão ROCK_2D)
    expect(drift).toEqual([]);
  });

  // (sem pedra nenhuma no mapa, não há o que comparar: o aviso das 44 da Toca já diz que o mapa mudou)
  it.skipIf(mapDrift.length > 0 || rocks.length === 0)('as pedras do mapa de hoje também', () => {
    expect(mapDrift).toEqual([]);
  });

  it('a malha das pedras da Toca: 40 triângulos por pedra, todos virados para fora e com o tom do 2.5D', () => {
    // (as da Toca do mapa; sem o mapa, uma de mentira)
    const props = (toca2d.length ? map.props : [{ kind: 'rocha', x: 4000, y: 1000, r: 50, h: 200, dark: true }]) as unknown as Record<string, unknown>[];
    const toca = rocksOf(props, rng, (d) => inToca(d as unknown as RockProp));
    expect(toca.length).toBeGreaterThan(0);
    const g = rockGeometry(toca, L);
    const pos = g.getAttribute('position');
    const nor = g.getAttribute('normal');
    const col = g.getAttribute('color');
    const idx = g.getAttribute('aRock');
    expect(pos.count).toBe(toca.length * 40 * 3);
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
    const d: RockProp = { kind: 'rocha', x: 4123, y: 987, r: 61, h: 240 };
    const o: RockSpec = rockOf(d);
    expect(o.seed).toBe(Math.round(d.x * 3 + d.y * 7));
    expect(o.rx).toBe(d.r);
    expect(o.ry).toBeCloseTo(d.r * 0.86, 9);
    expect(o.z0).toBe(0);
  });
});
