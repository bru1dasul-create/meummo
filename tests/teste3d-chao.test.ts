// O teste 3D (prototipos/pindorama-3d/, da [arte]), etapa 2: o chão da Toca 3D é o MESMO desenho do chão do 2.5D,
// pintado visto de cima. O pintor do 2.5D (ground.js, _paintShapes) aplica a matriz do chão da câmera (iso.js,
// groundMatrix); antes dela o 3D põe a que a desfaz (chao3d.js, floorMatrix), e juntas sobra só "s px por cm, a partir do
// canto do pedaço". Se não sobrar, o chão do 3D sai torto ou deslocado embaixo das pedras e dos bonecos, sem erro.
// A conta da [arte] é conferida contra a groundMatrix de hoje, copiada aqui: se a floorMatrix quebrar, o teste FALHA. A
// do iso.js de verdade só AVISA se mudar (fica "pulado"), sem travar o `npm run check` do [mundo]: PEDIDO PARA [arte].
// (O encaixe, teste3d-encaixe, confere também que a linha do return da groundMatrix continua a mesma.)

import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { floorMatrix, floorTilesLazy } from '../prototipos/pindorama-3d/js/chao3d.js';

type M6 = [number, number, number, number, number, number];
type Cam = { zoom: number; sinP: number; groundMatrix(s?: number, ox?: number, oy?: number): M6 };

/** A groundMatrix do iso.js de 23/12, tal e qual (chamada sem nada, como o _paintShapes do ground.js faz). */
const K = Math.SQRT1_2;
const groundToday = (cam: { zoom: number; sinP: number }): M6 => {
  const z = cam.zoom;
  return [K * z, K * cam.sinP * z, -K * z, K * cam.sinP * z, 0, 0];
};

/** A matriz da tela 2D ([a, b, c, d, e, f]) que fica com `ctx.setTransform(...F)` e depois `ctx.transform(...G)`. */
const compose = (F: M6, G: M6): M6 => [
  F[0] * G[0] + F[2] * G[1],
  F[1] * G[0] + F[3] * G[1],
  F[0] * G[2] + F[2] * G[3],
  F[1] * G[2] + F[3] * G[3],
  F[0] * G[4] + F[2] * G[5] + F[4],
  F[1] * G[4] + F[3] * G[5] + F[5],
];
/** O que tem de sobrar: s px por cm, com o canto (x0, y0) do pedaço no canto da tela. */
const topDown = (s: number, R: { x0: number; y0: number }): M6 => [s, 0, 0, s, -s * R.x0, -s * R.y0];
const close = (a: M6, b: M6) => a.every((v, i) => Math.abs(v - b[i]) <= 1e-9 * Math.max(1, Math.abs(b[i])));

/** Pedaços e câmeras: o chão fino e o grosso de hoje, um canto quebrado e uma inclinação diferente. */
const CASES = [
  { zoom: 1, sinP: 0.5, s: 0.25, R: { x0: 3700, y0: 200, x1: 6300, y1: 2000 } },
  { zoom: 1, sinP: 0.5, s: 1 / 16, R: { x0: 0, y0: 0, x1: 6600, y1: 5400 } },
  { zoom: 0.458, sinP: 0.5, s: 0.5, R: { x0: -120.5, y0: 77.25, x1: 400, y1: 900 } },
  { zoom: 1.4, sinP: Math.sin((35 * Math.PI) / 180), s: 0.3, R: { x0: 1234.5, y0: 987.25, x1: 2000, y1: 1500 } },
];

/** A câmera do 2.5D de verdade (core/math.js e core/iso.js) e o que não bate com o de hoje (vazio: tudo igual). */
const isoDrift: string[] = (() => {
  try {
    const sandbox: { window: { PD?: Record<string, unknown> } } = { window: {} };
    for (const file of ['core/math.js', 'core/iso.js']) {
      runInNewContext(readFileSync(new URL(`../prototipos/pindorama-25d/js/${file}`, import.meta.url), 'utf8'), sandbox);
    }
    const Cam = (sandbox.window.PD as Record<string, unknown>).IsoCamera as new () => Cam;
    const out: string[] = [];
    for (const c of CASES) {
      const cam = new Cam();
      cam.zoom = c.zoom;
      const got = compose(floorMatrix(cam, c.s, c.R), cam.groundMatrix());
      if (!close(got, topDown(c.s, c.R))) out.push(`zoom ${c.zoom}, s ${c.s}: sobra [${got.map((v) => +v.toFixed(6)).join(', ')}]`);
    }
    return out;
  } catch (error) {
    return [`não carregou a câmera do 2.5D: ${(error as Error).message}`];
  }
})();
if (isoDrift.length) console.warn(`Teste 3D: o chão do 3D não desfaz mais a matriz do chão do 2.5D (iso.js mudou?) — PEDIDO PARA [arte]:\n  ${isoDrift.join('\n  ')}`);

describe('o chão do 3D: a matriz que desfaz a do chão do 2.5D', () => {
  it('composta com a groundMatrix de hoje, sobra só a vista de cima (s px por cm, a partir do canto do pedaço)', () => {
    for (const c of CASES) {
      expect(close(compose(floorMatrix(c, c.s, c.R), groundToday(c)), topDown(c.s, c.R))).toBe(true);
    }
  });

  it('um ponto do chão cai no pixel certo do pedaço (o canto, o meio e o outro canto)', () => {
    for (const c of CASES) {
      const M = compose(floorMatrix(c, c.s, c.R), groundToday(c));
      for (const [x, y] of [[c.R.x0, c.R.y0], [(c.R.x0 + c.R.x1) / 2, (c.R.y0 + c.R.y1) / 2], [c.R.x1, c.R.y1]]) {
        const px = M[0] * x + M[2] * y + M[4], py = M[1] * x + M[3] * y + M[5];
        expect(px).toBeCloseTo((x - c.R.x0) * c.s, 6);
        expect(py).toBeCloseTo((y - c.R.y0) * c.s, 6);
      }
    }
  });

  it.skipIf(isoDrift.length > 0)('com a câmera do 2.5D de verdade (iso.js), também', () => {
    expect(isoDrift).toEqual([]);
  });
});

describe('o chão aos poucos: as tarefas de cada pedaço', () => {
  it('a do 1º bloco de cada pedaço vem marcada (`fresh`: o 1º desenho na tela dele) e a do último devolve a textura', () => {
    // (a tela e o 2.5D de mentira: aqui só conta quantos pedaços e blocos saem e o que cada tarefa devolve)
    const g = globalThis as { document?: unknown };
    const had = g.document;
    const ctx = new Proxy({}, { get: () => () => {} });
    g.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
    try {
      class IsoCamera {
        zoom = 1;
        dpr = 1;
        sinP = 0.5;
      }
      class Ground {
        _paintShapes() {}
      }
      const texs: unknown[] = [];
      const material = (tex: unknown) => {
        texs.push(tex);
        return new THREE.MeshBasicMaterial();
      };
      // 2 pedaços de 600 × 300 px (12 m por 3 m a 1 px por cm, no máximo 600 px), cada um com 3 × 2 blocos de 256 px
      const { group, jobs } = floorTilesLazy({ IsoCamera, Ground }, {}, [], { x0: 0, y0: 0, x1: 1200, y1: 300 }, 1, 600, material, 1, 256);
      expect(group.children.length).toBe(2);
      expect(jobs.map((j) => !!j.fresh)).toEqual([true, false, false, false, false, false, true, false, false, false, false, false]);
      expect(jobs.map((j) => j())).toEqual([null, null, null, null, null, texs[0], null, null, null, null, null, texs[1]]);
    } finally {
      g.document = had;
    }
  });
});
