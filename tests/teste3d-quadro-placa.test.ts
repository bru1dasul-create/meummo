// O teste 3D (prototipos/pindorama-3d/, da [arte]), etapa 3: o que a malha dos objetos parados da Toca (quadro3d.js,
// StaticBoards) manda para a placa de vídeo. Só sobe a parte usada das listas: se faltar um pedaço, um objeto fica no
// lugar de antes ou some.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Boards, MIDDLE, StaticBoards } from '../prototipos/pindorama-3d/js/quadro3d.js';

type List = { array: Float32Array; itemSize: number; version: number; updateRanges: { start: number; count: number }[] };
const g = globalThis as { document?: unknown };
let had: unknown;
beforeAll(() => {
  had = g.document;
  g.document = { createElement: () => ({ width: 0, height: 0, getContext: () => new Proxy({}, { get: () => () => undefined, set: () => true }) }) };
});
afterAll(() => {
  g.document = had;
});

describe('a malha dos objetos parados na placa', () => {
  it('sobe inteira, com lugar para os dois pedaços de cada um, quando a lista cresce e quando um deles anda', () => {
    const scene = new THREE.Scene(), camera3 = new THREE.OrthographicCamera(-500, 500, 500, -500, 1, 5000);
    camera3.position.set(0, 500, 1000 * Math.sqrt(0.75));
    camera3.lookAt(0, 0, 0);
    camera3.updateMatrixWorld();
    const boards = new Boards(scene), sb = new StaticBoards(scene, 4096, {});
    const attrs = (sb.geometry as unknown as { attributes: Record<string, List> }).attributes;
    // a placa de mentira: a 1ª vez copia a lista inteira; depois, só o que foi marcado para subir
    const card = new Map<string, { version: number; array: Float32Array }>();
    const draw = (count: number, move: number) => {
      boards.begin({ zoom: 0.7, sinP: 0.5, p: (q) => ({ x: q.x, y: q.y / 2 }) }, camera3, 1);
      sb.begin(boards, 'k');
      for (let i = 0; i < count; i++) {
        const x = 60 * (i % 8) + move, y = 40 * Math.floor(i / 8);
        sb.add({ key: `o${i}`, anchor: { x, y, z: 0 }, box: { x0: x - 20, y0: y / 2 - 40, x1: x + 20, y1: y / 2 + 12 }, paint: () => undefined, push: 22, ground: true });
      }
      const n = sb.end();
      // (cada um em dois pedaços: o de pé e o deitado no chão)
      expect(n).toBe(count * 2);
      for (const [name, a] of Object.entries(attrs)) {
        const was = card.get(name);
        if (!was) card.set(name, { version: a.version, array: a.array.slice() });
        else if (was.version < a.version) {
          for (const { start, count: k } of a.updateRanges.length ? a.updateRanges : [{ start: 0, count: a.array.length }]) was.array.set(a.array.subarray(start, start + k), start);
          was.version = a.version;
        }
        const used = n * 4 * a.itemSize, up = card.get(name)!.array;
        expect(a.array.length, name).toBeGreaterThanOrEqual(used);
        for (let i = 0; i < used; i++) if (up[i] !== a.array[i]) throw new Error(`${count} objetos, ${name}, número ${i}: a placa tem ${up[i]}, a malha ${a.array[i]}`);
      }
    };
    draw(3, 0);
    // (48: o que cabe numa tela só)
    draw(48, 0);
    draw(48, 7);
    draw(5, 14);
    draw(6, 21);
    sb.dispose();
    boards.dispose();
  });

  it('cada ponto de um quadro vai em uma passada só: o cheio esconde o que está atrás; o meio transparente mistura, depois dos bichos', () => {
    const scene = new THREE.Scene(), boards = new Boards(scene), sb = new StaticBoards(scene, 4096, {});
    for (const [name, mats] of [['quadro', boards.sampleMaterials()], ['tela dos objetos', sb.mats]] as const) {
      const cut = mats.map((m, pass) => {
        const rule = /if \(uPass == 0 \? a < ([\d.]+) : \(a >= ([\d.]+) \|\| a < ([\d.]+)\)\) discard;/.exec(m.fragmentShader as string);
        expect(rule, name).not.toBeNull();
        const [full, soft, none] = rule!.slice(1).map(Number);
        return (a: number) => (pass === 0 ? a >= full : a < soft && a >= none);
      });
      for (let a = 0.01; a <= 1; a += 0.01) expect(cut.filter((q) => q(a)).length, `${name}, ${a.toFixed(2)}`).toBe(1);
      // (o miolo escreve a profundidade: com o corte em 0,5, até 29/12, a fumaça da frente mostrava o chão no lugar da Cuca,
      // e o anel da janela da estante, 0,55, também)
      const [full, soft] = cut;
      for (const a of [0.55, 0.7, 0.85]) expect(soft(a), `${name}, ${a}`).toBe(true);
      for (const a of [0.95, 1]) expect(full(a), `${name}, ${a}`).toBe(true);
      expect(mats.map((m) => [m.depthWrite, m.transparent]), name).toEqual([[true, false], [false, true]]);
    }
    expect(MIDDLE).toBeGreaterThan(0.85);
    sb.dispose();
    boards.dispose();
  });
});
