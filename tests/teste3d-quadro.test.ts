// O teste 3D (prototipos/pindorama-3d/, da [arte]), etapa 2: os objetos parados da Toca (estantes, barris, caixote,
// caldeirão, cogumelos) vão todos numa tela só (quadro3d.js, StaticBoards), arrumados em prateleiras. Ninguém pode
// encostar no outro (a beirada de um vazaria no vizinho) nem sair da tela; o que não cabe fica de fora (vira um quadro
// comum).

import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Boards, FX_FLOOR, FX_PUSH, StaticBoards, atlasPick, atlasSize, fxParts, packShelves, paintBounds } from '../prototipos/pindorama-3d/js/quadro3d.js';

type Size = { w: number; h: number };
const overlap = (a: { x: number; y: number } & Size, b: { x: number; y: number } & Size) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe('a tela dos objetos parados', () => {
  it('cabe todo mundo sem encostar, dentro da tela', () => {
    // os tamanhos de uma Toca de verdade (px, densidade 2): estantes, caldeirão, barris, caixote e 7 cogumelos
    const sizes: Size[] = [
      { w: 560, h: 600 }, { w: 560, h: 600 }, { w: 600, h: 520 }, { w: 180, h: 260 }, { w: 180, h: 260 }, { w: 220, h: 200 },
      ...Array.from({ length: 7 }, () => ({ w: 200, h: 160 })),
    ];
    const pad = 2;
    const { at, height } = packShelves(sizes, 2048, 4096, pad);
    expect(at.every(Boolean)).toBe(true);
    const boxes = at.map((p, i) => ({ ...p!, w: sizes[i].w + pad, h: sizes[i].h + pad }));
    for (const b of boxes) {
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.y).toBeGreaterThanOrEqual(0);
      expect(b.x + b.w).toBeLessThanOrEqual(2048);
      expect(b.y + b.h).toBeLessThanOrEqual(height);
    }
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) expect(overlap(boxes[i], boxes[j])).toBe(false);
    // (as prateleiras não desperdiçam: a altura usada é bem menos que a soma das alturas)
    expect(height).toBeLessThan(1400);
  });

  it('o que não cabe fica de fora (largo demais, ou passou da altura)', () => {
    const r = packShelves([{ w: 3000, h: 10 }, { w: 100, h: 100 }], 2048, 4096);
    expect(r.at[0]).toBe(null);
    expect(r.at[1]).not.toBe(null);
    const tall = packShelves([{ w: 2000, h: 300 }, { w: 2000, h: 300 }, { w: 2000, h: 300 }], 2048, 700);
    expect(tall.at.filter(Boolean).length).toBe(2);
    expect(tall.height).toBeLessThanOrEqual(700);
  });

  it('a mesma arrumação para os mesmos tamanhos (a tela não pisca)', () => {
    const sizes = [{ w: 300, h: 200 }, { w: 300, h: 200 }, { w: 120, h: 90 }];
    expect(packShelves(sizes, 512, 1024)).toEqual(packShelves(sizes, 512, 1024));
  });

  it('a tela do tamanho do que está nela: a menor área onde tudo cabe (largura de 256 a 2048, altura de 64 em 64)', () => {
    const few = atlasSize([{ w: 100, h: 50 }, { w: 80, h: 40 }], 4096);
    expect([few.W, few.H]).toEqual([256, 64]);
    expect(few.at.every(Boolean)).toBe(true);
    const sizes = Array.from({ length: 27 }, (_, i) => ({ w: 120 + (i % 5) * 60, h: 160 + (i % 3) * 90 }));
    const many = atlasSize(sizes, 4096);
    expect(many.at.every(Boolean)).toBe(true);
    expect(many.H % 64).toBe(0);
    for (const W of [256, 512, 1024, 2048]) {
      const r = packShelves(sizes, W, 4096);
      if (r.at.every(Boolean)) expect(many.W * many.H).toBeLessThanOrEqual(W * Math.max(64, Math.ceil(r.height / 64) * 64));
    }
  });

  it('o que não cabe em largura nenhuma: a maior largura, e só ele fica de fora', () => {
    const r = atlasSize([{ w: 3000, h: 10 }, { w: 10, h: 10 }], 4096);
    expect(r.W).toBe(2048);
    expect(r.at[0]).toBe(null);
    expect(r.at[1]).not.toBe(null);
  });
});

describe('a pintura de cada um na tela dos objetos', () => {
  it('cada um pinta 1 ponto além do lugar dele, sem chegar no do vizinho (a emenda das partes do efeito sem costura)', () => {
    // uma tela de mentira: anota os recortes (o lugar de cada um) e as transformações
    const clips: { x: number; y: number; w: number; h: number }[] = [];
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (t, k) => (k === 'rect' ? (x: number, y: number, w: number, h: number) => clips.push({ x, y, w, h }) : k in t ? t[k as string] : () => {}),
      set: (t, k, v) => ((t[k as string] = v), true),
    });
    const canvas = { width: 0, height: 0, getContext: () => ctx };
    const g = globalThis as { document?: unknown };
    const had = g.document;
    g.document = { createElement: () => canvas };
    try {
      const sb = new StaticBoards(new THREE.Scene(), 4096, { always: true });
      const boards = { dpr: 2, cosP: Math.sqrt(0.75), cam: { zoom: 1, p: (a: { x: number; y: number }) => ({ x: a.x, y: a.y }) }, show: () => {} };
      sb.begin(boards, 'k');
      // as duas partes de trás do efeito (uma em cima da outra, na tela) e um objeto qualquer
      const anchor = { x: 0, y: 100, z: 0 };
      sb.add({ key: 'fx1t', anchor, box: { x0: -40, y0: -200, x1: 40, y1: 79 }, paint: () => {}, push: -45 });
      sb.add({ key: 'fx1b', anchor, box: { x0: -40, y0: 79, x1: 40, y1: 110 }, paint: () => {}, push: [27, -45] });
      sb.add({ key: 'barril', anchor: { x: 300, y: 50, z: 0 }, box: { x0: 260, y0: -20, x1: 340, y1: 60 }, paint: () => {}, push: 22 });
      sb.end();
      expect(clips.length).toBe(3);
      const slots = sb.slots as { u0: number; u1: number; v0: number; v1: number }[];
      clips.forEach((c, i) => {
        // o lugar na tela (u, v) é o de sempre; o recorte, 1 ponto maior de cada lado
        const s0 = slots[i];
        expect(c.x + 1).toBeCloseTo(s0.u0 * canvas.width, 6);
        expect(c.x + c.w - 1).toBeCloseTo(s0.u1 * canvas.width, 6);
        expect(c.y + c.h - 1).toBeCloseTo((1 - s0.v0) * canvas.height, 6);
        expect(c.y + 1).toBeCloseTo((1 - s0.v1) * canvas.height, 6);
      });
      for (let i = 0; i < clips.length; i++)
        for (let j = i + 1; j < clips.length; j++) {
          const a = clips[i], b = clips[j];
          expect(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h).toBe(false);
        }
      sb.dispose();
    } finally {
      g.document = had;
    }
  });
});

describe('a malha dos quadros do efeito, na câmera do jogo', () => {
  it('a faixa de baixo sai deitada a FX_FLOOR do chão, e a de cima encosta nela', () => {
    const canvas = () => ({ width: 0, height: 0, getContext: () => new Proxy({}, { get: () => () => {}, set: () => true }) });
    const g = globalThis as { document?: unknown };
    const had = g.document;
    g.document = { createElement: canvas };
    try {
      const scene = new THREE.Scene();
      // a câmera do jogo: olha 30° para baixo (a linha de visão é a mesma de qualquer ponto: ortográfica)
      const camera3 = new THREE.OrthographicCamera(-500, 500, 500, -500, 1, 5000);
      camera3.position.set(0, 1000 * 0.5, 1000 * Math.sqrt(0.75));
      camera3.lookAt(0, 0, 0);
      const zoom = 0.7, cosP = Math.sqrt(0.75);
      const fs = { x: 300, y: 240 };
      const cam = { zoom, sinP: 0.5, p: () => fs };
      const boards = new Boards(scene);
      boards.begin(cam, camera3, 2);
      const sb = new StaticBoards(scene, 4096, { always: true });
      sb.begin(boards, 'k');
      const box = { x0: fs.x - 95 * zoom, y0: fs.y - (330 * cosP + 47.5) * zoom, x1: fs.x + 95 * zoom, y1: fs.y + 47.5 * zoom };
      const anchor = { x: 120, y: 80, z: 0 };
      const back = (fxParts(box, fs, zoom, cosP, 2) as { pass: string; key: string; box: typeof box; push: number | [number, number] }[]).filter((p) => p.pass === 'tras');
      for (const q of back) sb.add({ key: q.key, anchor, box: q.box, paint: () => {}, push: q.push });
      expect(sb.end()).toBe(2);
      const pos = sb.geometry.attributes.position.array as Float32Array;
      // (os quatro cantos de cada um: embaixo à esquerda, embaixo à direita, em cima à esquerda, em cima à direita; y é a altura)
      const heights = (k: number) => [0, 1, 2, 3].map((j) => pos[12 * k + 3 * j + 1]);
      const [top, low] = [heights(0), heights(1)];
      for (const h of low) expect(h).toBeCloseTo(FX_FLOOR, 4);
      // a de cima: embaixo, a altura da divisão menos o que desce indo FX_PUSH para trás (no chão ou acima dele) e igual à
      // de baixo, se encontrando
      const split = (fs.y - back[0].box.y1) / (cosP * zoom) - FX_PUSH * 0.5;
      expect(top[0]).toBeCloseTo(split, 4);
      expect(top[0]).toBeGreaterThanOrEqual(0);
      expect(top[2]).toBeGreaterThan(top[0]);
      sb.dispose();
      boards.dispose?.();
    } finally {
      g.document = had;
    }
  });
});

// O caldeirão é pintado com a fogueira e as pedras em volta dela: as da frente ficam abaixo do pé dele na tela. O quadro em
// pé, ali, passa por baixo do chão, e até 26/12 essas pedras apareciam cortadas (o chão guarda a profundidade).
describe('o que a pintura tem abaixo do pé, no chão', () => {
  const zoom = 0.7, cosP = Math.sqrt(0.75), fs = { x: 300, y: 240 };
  const anchor = { x: 120, y: 80, z: 0 };
  type Corner = { x: number; y: number; h: number; v: number };
  /** Os cantos de cada pedaço da malha: o lugar na tela (px), a altura (cm) e a linha da pintura (0 = embaixo, 1 = em cima). */
  const pieces = (spec: Record<string, unknown>): Corner[][] => {
    const canvas = () => ({ width: 0, height: 0, getContext: () => new Proxy({}, { get: () => () => {}, set: () => true }) });
    const g = globalThis as { document?: unknown };
    const had = g.document;
    g.document = { createElement: canvas };
    try {
      const scene = new THREE.Scene();
      const camera3 = new THREE.OrthographicCamera(-500, 500, 500, -500, 1, 5000);
      camera3.position.set(0, 1000 * 0.5, 1000 * cosP);
      camera3.lookAt(0, 0, 0);
      camera3.updateMatrixWorld();
      const boards = new Boards(scene);
      boards.begin({ zoom, sinP: 0.5, p: () => fs }, camera3, 2);
      const sb = new StaticBoards(scene, 4096, {});
      sb.begin(boards, 'k');
      const box = { x0: fs.x - 60, y0: fs.y - 80, x1: fs.x + 70, y1: fs.y + 40 };
      sb.add({ key: 'caldeirao', anchor, box, paint: () => {}, ...spec } as Parameters<StaticBoards['add']>[0]);
      const n = sb.end(), sl = sb.slots[0]!;
      const P = sb.geometry.attributes.position.array, uv = sb.geometry.attributes.uv.array;
      const foot = new THREE.Vector3(anchor.x, 0, anchor.y).project(camera3);
      const out = Array.from({ length: n }, (_, k) => [0, 1, 2, 3].map((j) => {
        const o = 12 * k + 3 * j, q = new THREE.Vector3(P[o], P[o + 1], P[o + 2]).project(camera3);
        return { x: fs.x + (q.x - foot.x) * 500 * zoom, y: fs.y - (q.y - foot.y) * 500 * zoom, h: P[o + 1], v: (uv[8 * k + 2 * j + 1] - sl.v0) / (sl.v1 - sl.v0) };
      }));
      sb.dispose();
      boards.dispose();
      return out;
    } finally {
      g.document = had;
    }
  };

  for (const push of [0, 22]) {
    it(`fica deitado nele, sem a imagem sair do lugar (empurrão de ${push} cm)`, () => {
      const whole = pieces({ push }), cut = pieces({ push, ground: true });
      expect(whole.length).toBe(1);
      expect(cut.length).toBe(2);
      // num quadro só, o lado de baixo passa por baixo do chão
      expect(whole[0][0].h).toBeLessThan(-20);
      const [top, low] = cut;
      for (const c of [...top, ...low]) expect(c.h).toBeGreaterThanOrEqual(FX_FLOOR - 1e-3);
      for (const c of low) expect(c.h).toBeCloseTo(FX_FLOOR, 3);
      // cada canto no mesmo ponto da tela, com a mesma linha da pintura: a caixa inteira, dividida numa linha só
      const at = (c: Corner, x: number, y: number) => {
        expect(c.x).toBeCloseTo(x, 2);
        expect(c.y).toBeCloseTo(y, 2);
        expect(c.v).toBeCloseTo((fs.y + 40 - y) / 120, 4);
      };
      const line = top[0].y;
      expect(line).toBeGreaterThan(fs.y - 80);
      expect(line).toBeLessThan(fs.y + 40);
      at(low[0], fs.x - 60, fs.y + 40);
      at(low[1], fs.x + 70, fs.y + 40);
      at(low[2], fs.x - 60, line);
      at(low[3], fs.x + 70, line);
      at(top[0], fs.x - 60, line);
      at(top[1], fs.x + 70, line);
      at(top[2], fs.x - 60, fs.y - 80);
      at(top[3], fs.x + 70, fs.y - 80);
      // (a parte de cima continua em pé, no plano de antes)
      expect(top[2].h).toBeCloseTo(whole[0][2].h, 3);
    });
  }

  it('num pedaço só: o que não passa do chão, a camada em pé que não é do chão e a estante na parede', () => {
    const above = { x0: fs.x - 60, y0: fs.y - 80, x1: fs.x + 70, y1: fs.y - 3 };
    expect(pieces({ push: 22, ground: true, box: above }).length).toBe(1);
    expect(pieces({ push: 22 }).length).toBe(1);
    // (uma parede na diagonal: o lado de baixo do quadro dela sai torto, e a parte de baixo já acaba no chão)
    const plane = { x: Math.SQRT1_2, y: Math.SQRT1_2, at: { x: anchor.x, y: anchor.y } };
    expect(pieces({ push: 0, ground: true, plane }).length).toBe(1);
  });
});

// Parado, a malha dos objetos subia inteira em todo quadro sem nada mudar (cinco listas, 9,75 KB); girando, 40% da pintura
// era de objetos fora da tela (26/12). As duas economias não podem mudar o desenho.
describe('a tela dos objetos parados só trabalha pelo que muda', () => {
  /** Uma tela de mentira que conta as pinturas por objeto, com a câmera que o teste mexe. */
  const withBoards = (run: (k: { sb: StaticBoards; cam: { yaw: number }; frame: (o?: { hold?: boolean; skip?: string[]; due?: string[]; walk?: number }) => void; paints: Record<string, number>; versions: () => number[] }) => void) => {
    const g = globalThis as { document?: unknown };
    const had = g.document;
    g.document = { createElement: () => ({ width: 0, height: 0, getContext: () => new Proxy({}, { get: () => () => {}, set: () => true }) }) };
    try {
      const sb = new StaticBoards(new THREE.Scene(), 4096);
      const cam = { yaw: 0, zoom: 1, p: (a: { x: number; y: number }) => ({ x: a.x * Math.cos(cam.yaw), y: a.y }) };
      const boards = { dpr: 2, cosP: Math.sqrt(0.75), cam, show: () => {} };
      const paints: Record<string, number> = { menir: 0, barril: 0, caixote: 0 };
      const frame = ({ hold = false, skip = [] as string[], due = [] as string[], walk = 0 } = {}) => {
        sb.begin(boards, `giro ${cam.yaw}`, hold);
        Object.keys(paints).forEach((key, i) => {
          const x = 200 * i * Math.cos(cam.yaw);
          sb.add({ key, anchor: { x: 200 * i, y: 50, z: 0 }, box: { x0: x - 30, y0: -40, x1: x + 30 + 10 * i, y1: 60 }, paint: () => paints[key]++, push: 10 + (key === 'barril' ? walk : 0), skip: skip.includes(key), due: due.includes(key) });
        });
        sb.end();
      };
      const attrs = (sb.geometry as unknown as { attributes: Record<string, { version: number }> }).attributes;
      run({ sb, cam, frame, paints, versions: () => ['position', 'uv', 'aNormal', 'aRight', 'aFadeShadow'].map((n) => attrs[n].version) });
      sb.dispose();
    } finally {
      g.document = had;
    }
  };

  it('parado, nada é pintado nem sobe de novo; mudou um, só sobe o que mudou', () => {
    withBoards(({ frame, paints, versions }) => {
      frame();
      const v = versions();
      for (let i = 0; i < 5; i++) frame();
      expect(versions()).toEqual(v);
      expect(paints).toEqual({ menir: 1, barril: 1, caixote: 1 });
      // (o barril um tico mais para a frente: as posições sobem; as normais e o lugar na tela, não)
      frame({ walk: 3 });
      expect(versions()).toEqual([v[0] + 1, ...v.slice(1)]);
      expect(paints.barril).toBe(1);
    });
  });

  it('girando, quem está fora da tela guarda o mesmo lugar sem ser pintado, e é pintado quando a câmera para', () => {
    const slotsOf = (sb: StaticBoards) => sb.slots.map((s) => s && [s.u0, s.u1, s.v0, s.v1]);
    let all: unknown = null;
    withBoards(({ sb, cam, frame }) => {
      cam.yaw = 0.3;
      frame();
      all = slotsOf(sb);
    });
    withBoards(({ sb, cam, frame, paints }) => {
      frame();
      cam.yaw = 0.3;
      frame({ skip: ['menir'] });
      expect(slotsOf(sb)).toEqual(all);
      expect(paints).toEqual({ menir: 1, barril: 2, caixote: 2 });
      // parou no mesmo ângulo: só quem faltava
      frame();
      expect(paints).toEqual({ menir: 2, barril: 2, caixote: 2 });
      expect(slotsOf(sb)).toEqual(all);
      frame();
      expect(paints).toEqual({ menir: 2, barril: 2, caixote: 2 });
    });
  });

  it('entre duas repinturas do giro, quem ficou por pintar e está para aparecer puxa a repintura', () => {
    withBoards(({ cam, frame, paints }) => {
      frame();
      cam.yaw = 0.3;
      frame({ skip: ['menir'] });
      cam.yaw = 0.31;
      frame({ hold: true, skip: ['menir'] });
      expect(paints).toEqual({ menir: 1, barril: 2, caixote: 2 });
      cam.yaw = 0.32;
      frame({ hold: true, due: ['menir', 'barril'] });
      expect(paints).toEqual({ menir: 2, barril: 3, caixote: 3 });
      // (quem já está pintado não puxa)
      cam.yaw = 0.33;
      frame({ hold: true, due: ['menir', 'barril'] });
      expect(paints).toEqual({ menir: 2, barril: 3, caixote: 3 });
    });
  });
});

describe('quem vai para a tela dos objetos parados (atlasPick)', () => {
  // a quantas telas fora da tela cada um está (0 = na tela)
  const keys = ['menir', 'caldeirao', 'barril', 'oferenda'];
  const pick = (dist: number[], was: string[], join: number, newCam: boolean) =>
    [...atlasPick(keys, new Set(was), (i, k) => dist[i] <= k, join, newCam)].sort();

  it('entra quem está até meia tela fora (uma inteira na preparação da porta)', () => {
    expect(pick([0, 0.4, 0.8, 3], [], 0.5, true)).toEqual(['caldeirao', 'menir']);
    expect(pick([0, 0.4, 0.8, 3], [], 1, true)).toEqual(['barril', 'caldeirao', 'menir']);
  });

  it('andando, só para tirar alguém não troca a lista (a pintura da porta vale no 1º quadro 3D)', () => {
    // o herói andou da porta até a entrada: o barril e a oferenda ficaram longe, ninguém novo chegou
    expect(pick([0, 0.2, 1.6, 2.4], ['menir', 'caldeirao', 'barril', 'oferenda'], 0.5, false)).toEqual(['barril', 'caldeirao', 'menir', 'oferenda']);
  });

  it('se alguém entra, a tela é repintada: quem passou de 1¼ de tela sai, quem está perto fica', () => {
    expect(pick([0.3, 1.1, 1.6, 9], ['caldeirao', 'barril', 'oferenda'], 0.5, false)).toEqual(['caldeirao', 'menir']);
  });

  it('com a câmera nova (girando, no zoom), a tela é repintada: só quem está na folga de entrar', () => {
    expect(pick([0, 0.4, 1.1, 1.2], ['menir', 'caldeirao', 'barril', 'oferenda'], 0.5, true)).toEqual(['caldeirao', 'menir']);
  });
});

// Os efeitos em volta do boneco 3D (subir de nível, beber): a parte de trás vai num quadro em pé atrás do corpo. Empurrado
// para trás pela linha de visão (a câmera olha de cima, a 30°), ele afunda no chão, e o chão (que é desenhado antes e
// guarda a profundidade) corta o que fica embaixo dele. A 3ª revisão (23/12) achou a base da coluna de luz cortada até
// ~22 cm acima do pé; desde a 4ª, a faixa de baixo vai deitada a FX_FLOOR do chão, atrás dos pés (fxParts, a parte 'b').
describe('os quadros dos efeitos do boneco 3D', () => {
  const sinP = 0.5, cosP = Math.sqrt(0.75);
  type Push = number | [number, number];
  type Part = { pass: string; key: string; box: { x0: number; y0: number; x1: number; y1: number }; push: Push };
  /** O empurrão na linha `y` da tela: o do quadro, ou, no inclinado ([embaixo, em cima]), o da reta entre os dois. */
  const pushAt = (q: Part, y: number) => (Array.isArray(q.push) ? q.push[0] + ((q.push[1] - q.push[0]) * (q.box.y1 - y)) / (q.box.y1 - q.box.y0) : q.push);
  /** A altura (cm) em que a linha `y` da tela cai num quadro preso no pé, `push` cm para a câmera (planeOf: a imagem não sai do lugar). */
  const heightOn = (y: number, fs: { y: number }, zoom: number, push: number) => (fs.y - y) / zoom / cosP + push * sinP;
  /** Do pé para cima, a altura (cm) que a linha `y` mostra no meio do corpo (onde a coluna de luz sobe). */
  const atFoot = (y: number, fs: { y: number }, zoom: number) => (fs.y - y) / zoom / cosP;
  /** A maior altura no meio do corpo que o chão corta, nas partes de trás (as linhas de ¼ de ponto). */
  const cutUpTo = (parts: Part[], fs: { y: number }, zoom: number) => {
    let worst = 0;
    for (const q of parts.filter((p) => p.pass === 'tras'))
      for (let y = q.box.y0; y <= q.box.y1; y += 0.25) if (heightOn(y, fs, zoom, pushAt(q, y)) < 0) worst = Math.max(worst, atFoot(y, fs, zoom));
    return worst;
  };

  for (const zoom of [0.458, 0.7, 1, 1.4]) {
    for (const dpr of [1, 1.25, 1.5, 2]) {
      it(`a coluna de luz aparece desde o pé, atrás do pé na passada (zoom ${zoom}, densidade ${dpr})`, () => {
        // a caixa como a view3d monta (_fxBox: até 95 cm em volta do pé, 3,3 m de altura), com o pé num lugar qualquer
        const fs = { x: 412.3, y: 377.7 };
        const box = { x0: fs.x - 95 * zoom, y0: fs.y - (330 * cosP + 47.5) * zoom, x1: fs.x + 95 * zoom, y1: fs.y + 47.5 * zoom };
        const parts = fxParts(box, fs, zoom, cosP, dpr) as Part[];
        const back = parts.filter((p) => p.pass === 'tras');
        expect(back.map((p) => p.key)).toEqual(['t', 'b']);
        const [top, low] = back;
        // as duas metades se encontram sem buraco nem sobra, na grade dos pontos
        expect(top.box.y1).toBe(low.box.y0);
        expect(top.box.y0).toBe(box.y0);
        const rows = (top.box.y1 - top.box.y0) * dpr;
        expect(Math.abs(rows - Math.round(rows))).toBeLessThan(1e-6);
        // a de cima, em pé, atrás do braço que balança (~44 cm do meio do corpo, andando)
        expect(top.push).toBe(-FX_PUSH);
        expect(FX_PUSH * cosP).toBeGreaterThanOrEqual(38);
        // a de baixo, deitada: cada linha dela cai a FX_FLOOR do chão
        expect(Array.isArray(low.push)).toBe(true);
        for (let y = low.box.y0; y <= low.box.y1; y += 0.25) expect(heightOn(y, fs, zoom, pushAt(low, y))).toBeCloseTo(FX_FLOOR, 6);
        // nada de trás afunda no chão (antes, num quadro só: até ~22 cm cortados; em pé com 14 cm, uns 7)
        expect(cutUpTo(parts, fs, zoom)).toBe(0);
        expect(cutUpTo([{ pass: 'tras', key: 't', box, push: -FX_PUSH }], fs, zoom)).toBeGreaterThan(20);
        // o pé e a canela na passada (de 4 cm do chão para cima, até 48 cm atrás do meio do corpo): na frente da faixa de
        // baixo sempre; na frente da de cima até ~39 cm atrás (como antes, com a parte de trás num quadro só)
        for (const h of [4, 8, 15, 30]) {
          for (const b of [0, 12, 24, 36, 48]) {
            const y = fs.y - (h * cosP + b * sinP) * zoom;
            const q = back.find((p) => y >= p.box.y0 && y <= p.box.y1);
            if (!q) continue;
            const inFront = h > heightOn(y, fs, zoom, pushAt(q, y));
            expect(inFront).toBe(q.key === 'b' ? true : b < FX_PUSH * cosP);
          }
        }
        // a da frente, a caixa inteira para a frente (nada dela afunda)
        const front = parts.filter((p) => p.pass === 'frente');
        expect(front).toEqual([{ pass: 'frente', key: 'f', box, push: FX_PUSH }]);
        expect(cutUpTo([{ ...front[0], pass: 'tras' }], fs, zoom)).toBe(0);
      });
    }
  }

  it('a faixa de baixo vai de onde o quadro de cima sai do chão até um pouco abaixo do pé (as linhas dos anéis)', () => {
    const zoom = 1, fs = { x: 0, y: 500 };
    const box = { x0: -95, y0: 0, x1: 95, y1: 600 };
    const low = (fxParts(box, fs, zoom, cosP, 2) as Part[]).find((p) => p.key === 'b')!;
    expect(low.box.y0).toBeCloseTo(fs.y - (FX_FLOOR + FX_PUSH * sinP) * cosP * zoom, 0);
    expect(low.box.y1).toBeLessThanOrEqual(fs.y + 12 * zoom);
    expect(low.box.y1).toBeGreaterThan(fs.y);
  });
});

// As camadas que mexem (o fogo do caldeirão, a gravura acesa do menir) são repintadas e sobem para a placa de vídeo a cada
// quadro. A 3ª revisão (23/12) achou a caixa do menir inteiro só para o brilho da gravura (1,75 MB por quadro no celular,
// até 26 MB no PC): agora a caixa é a do que a camada pinta, medida por um contexto de mentira que não pinta nada.
describe('a caixa do que uma camada pinta (paintBounds)', () => {
  type Ctx = Record<string, any>;
  const B = (paint: (c: Ctx) => void) => paintBounds(paint as never) as { x0: number; y0: number; x1: number; y1: number } | null | undefined;

  it('nada pintado: nada; um caminho pronto (Path2D), que ele não enxerga: não sabe (quem chama usa a caixa inteira)', () => {
    expect(B(() => {})).toBe(null);
    expect(B((c) => { c.beginPath(); c.moveTo(0, 0); c.lineTo(9, 9); })).toBe(null);
    expect(B((c) => c.fill({}))).toBe(undefined);
    expect(B((c) => c.stroke({}))).toBe(undefined);
  });

  it('um traço com transformação: os pontos na tela, mais meia grossura do traço na escala dela', () => {
    const b = B((c) => {
      c.translate(100, 50);
      c.scale(2, 2);
      c.lineCap = 'round';
      c.lineJoin = 'round';
      c.lineWidth = 4;
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(10, 0);
      c.stroke();
    });
    expect(b).toEqual({ x0: 96, y0: 46, x1: 124, y1: 54 });
    // (girado 90°: o traço deitado fica em pé)
    const r = B((c) => {
      c.rotate(Math.PI / 2);
      c.beginPath();
      c.moveTo(10, 0);
      c.lineTo(20, 0);
      c.fill();
    })!;
    expect(r.x0).toBeCloseTo(0, 9);
    expect(r.x1).toBeCloseTo(0, 9);
    expect([r.y0, r.y1]).toEqual([10, 20]);
  });

  it('save e restore voltam a transformação e o traço; arcos, elipses, retângulos, imagens e curvas entram por inteiro', () => {
    const img = { width: 7, height: 9 };
    const b = B((c) => {
      c.save();
      c.translate(1000, 1000);
      c.lineWidth = 50;
      c.restore();
      c.beginPath();
      c.arc(10, 10, 5, 0, 1);
      c.fill();
      c.beginPath();
      c.ellipse(50, 50, 20, 8, 0, 0, 6.3);
      c.fill();
      c.drawImage(img, 200, 0);
      c.drawImage(img, 0, 0, 10, 10, 300, 0, 5, 5);
      c.beginPath();
      c.moveTo(0, 0);
      c.quadraticCurveTo(-30, 40, 0, 80);
      c.fill();
    })!;
    expect(b).toEqual({ x0: -30, y0: 0, x1: 305, y1: 80 });
    // (o traço depois do restore é o de antes do save: 1)
    expect(B((c) => { c.save(); c.lineWidth = 50; c.restore(); c.lineCap = 'round'; c.lineJoin = 'round'; c.strokeRect(0, 0, 10, 10); })).toEqual({ x0: -0.5, y0: -0.5, x1: 10.5, y1: 10.5 });
  });

  it('o que o desenho lê do contexto tem o valor de sempre (a gravura faz conta com o globalAlpha)', () => {
    let seen: unknown[] = [];
    B((c) => {
      seen = [c.globalAlpha, c.lineWidth, c.globalCompositeOperation];
      c.save();
      c.globalAlpha = 0.3;
      c.restore();
      seen.push(c.globalAlpha);
    });
    expect(seen).toEqual([1, 1, 'source-over', 1]);
  });

  it('a sombra do traço conta (ela não segue a transformação)', () => {
    const b = B((c) => {
      c.scale(3, 3);
      c.shadowBlur = 4;
      c.shadowOffsetX = 10;
      c.fillRect(0, 0, 10, 10);
    })!;
    expect(b.x0).toBe(0);
    expect(b.x1).toBe(30 + 10 + 8);
    expect(b.y1).toBe(30 + 8);
  });
});
