// O teste 3D (prototipos/pindorama-3d/, da [arte]), etapa 3: a Cuca 3D aquecida antes da porta da Toca (26/12). O 1º
// quadro dela montava tudo de uma vez, com o navegador ainda sem compilar o código: um tranco na chegada da chefe. Aqui, a
// preparação de verdade (view3d.js: _prepSteps, _prepSome) com a Cuca de verdade do 2.5D (cuca.js) e a montagem de
// verdade (bicho3d.js); só o que é do navegador (a tela, o chão, os bonecos) é de mentira. A ordem dos pedaços:
// teste3d-preparo.
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import * as THREE from 'three';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { captureCreature } from '../prototipos/pindorama-3d/js/gravacao3d.js';
import type { CaptureFrame } from '../prototipos/pindorama-3d/js/gravacao3d.js';
import { paintMaterials } from '../prototipos/pindorama-3d/js/pintura3d.js';
import { CUCA_ROUNDS, cucaPose, paintOnly } from '../prototipos/pindorama-3d/js/preparo3d.js';

type Vec = { x: number; y: number; z: number };
type Group = { paint: (ctx: unknown, flash: number) => void };
type Parts = { groups: Group[]; paint: (ctx: unknown, flash: number) => void; after?: unknown };
type Cuca = {
  pos: Vec;
  yaw: number;
  seed: number;
  time: number;
  label: string;
  size: number;
  act: { kind: string } | null;
  cauldron: unknown;
  __parts?: Parts;
  update: (dt: number, near: { hero: { x: number; y: number } } | null) => void;
  setCauldron: (c: { x: number; y: number; r?: number } | null) => void;
  setBoss: (on: boolean) => void;
  action: (kind: string, yaw?: number) => void;
  faintNow: () => void;
  parts: (cam: unknown) => Parts;
};
type Cam = { zoom: number; toCamera: Vec; cosP: number };
type Actor = { id: number; type?: string; creature?: Cuca; ch?: { pos: { x: number; y: number }; vel: { x: number; y: number } } };
/** O que o teste lê do three (nos testes ele entra sem tipos: three.d.ts). */
type Attribute = { itemSize: number; getX(i: number): number; getComponent(i: number, k: number): number };
type Mesh = { geometry: { drawRange: { count: number }; index: Attribute | null; attributes: Record<string, Attribute> } };
type Body = { group: { visible: boolean }; mesh: Mesh; rebuilds: number };
/** O que o teste usa da View3D (view3d.js não tem tipos). */
type View = {
  actors: Map<number, Actor>;
  bichos: Map<number, Body>;
  scene: { children: unknown[] };
  cam: Cam;
  cucaCartaz: boolean;
  broken: boolean;
  _warmup: { round: number; pending: boolean } | null;
  _idle: unknown[];
  _steps: unknown[];
  _slowKinds: Set<string>;
  _prepSteps(): unknown[];
  _prepSome(): void;
  _warmupStep(real: boolean): boolean;
  _updateBichos(list: unknown[]): void;
  _release3d(): void;
  [name: string]: unknown;
};
type Game = {
  IsoCamera: new () => Cam;
  creatures: { create: (type: string, x: number, y: number, yaw: number) => Cuca };
  View3D: { prototype: object };
  [name: string]: unknown;
};

/** Os bichos 3D feitos e ainda não soltos (cada um tem duas malhas na memória da placa de vídeo) e cada gravação feita. */
const { alive, count, captures } = vi.hoisted(() => ({ alive: new Set<object>(), count: { made: 0 }, captures: [] as Array<{ c: unknown; view: Vec; zoom?: number }> }));
vi.mock('../prototipos/pindorama-3d/js/bicho3d.js', async (original) => {
  const m = await original<typeof import('../prototipos/pindorama-3d/js/bicho3d.js')>();
  class Counted extends m.Bicho3D {
    constructor(mats: ConstructorParameters<typeof m.Bicho3D>[0]) {
      super(mats);
      alive.add(this);
      count.made++;
    }
    override dispose() {
      super.dispose();
      alive.delete(this);
    }
  }
  return { ...m, Bicho3D: Counted };
});
vi.mock('../prototipos/pindorama-3d/js/gravacao3d.js', async (original) => {
  const m = await original<typeof import('../prototipos/pindorama-3d/js/gravacao3d.js')>();
  const captureCreature: typeof m.captureCreature = (pd, c, view, old, zoom) => {
    captures.push({ c, view: view as Vec, zoom });
    return m.captureCreature(pd, c, view, old, zoom);
  };
  return { ...m, captureCreature };
});

/** Um caminho de mentira (o Path2D do navegador): aceita qualquer traço. */
class FakePath {
  constructor() {
    return new Proxy(this, { get: (target, prop) => (prop in target ? (target as Record<string | symbol, unknown>)[prop] : () => undefined) });
  }
}

let PD: Game;
beforeAll(async () => {
  const sandbox: { window: { PD?: Game }; Path2D: typeof FakePath } = { window: {}, Path2D: FakePath };
  for (const file of ['core/math.js', 'core/iso.js', 'core/shapes.js', 'creatures/creature.js', 'creatures/cuca.js']) {
    runInNewContext(readFileSync(new URL(`../prototipos/pindorama-25d/js/${file}`, import.meta.url), 'utf8'), sandbox);
  }
  PD = sandbox.window.PD as Game;
  // (a view e o pintor dos personagens do 2.5D: aqui, só para o view3d.js abrir)
  PD.View = class {
    // (o objeto do mapa mais perto: view.js. Aqui não há mapa)
    _nearProp() {
      return null;
    }
  };
  PD.CharacterRenderer = class {
    circle() {
      return {};
    }
    hull() {
      return [];
    }
  };
  vi.stubGlobal('window', { PD });
  // @ts-expect-error (o view3d.js é JavaScript, sem tipos)
  await import('../prototipos/pindorama-3d/js/view3d.js');
});

afterEach(() => {
  vi.restoreAllMocks();
  alive.clear();
  count.made = captures.length = 0;
});

const FAR = { hero: { x: 1e5, y: 1e5 } };
function step(c: Cuca, secs: number): void {
  for (let s = 0; s < secs - 1e-9; s += 1 / 30) c.update(1 / 30, FAR);
}
/** Uma Cuca do jogo, sempre a mesma, no lugar dela na Toca, na pose. */
function cuca(pose = 'mexendo'): Cuca {
  const c = PD.creatures.create('cuca', 1000, 600, 0.8);
  c.seed = 0.37;
  c.time = 0.2;
  if (pose === 'mexendo') c.setCauldron({ x: 1080, y: 681, r: 70 });
  if (pose === 'chefe') c.setBoss(true);
  if (pose === 'desmaiada') c.faintNow();
  step(c, 1);
  if (pose === 'cantando') {
    c.action('song', c.yaw);
    step(c, 0.6);
  }
  return c;
}
const CUCA_ID = 7;

/**
 * Uma View3D pronta para a preparação, sem o construtor (que pede o navegador), e a lista do que ela fez, na ordem. `ms`:
 * quanto o relógio anda a cada consulta (0: os passos leves cabem todos num quadro). A preparação que não anda é erro, não
 * um teste travado.
 */
function open({ creature = null as Cuca | null, at = { x: 1200, y: 900 }, cartaz = false, ms = 0 } = {}) {
  let calls = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => {
    if (++calls > 5000) throw new Error('a preparação não acaba');
    return calls * ms;
  });
  const did: string[] = [];
  const v = Object.create(PD.View3D.prototype) as View;
  const hero: Actor = { id: 1, ch: { pos: { ...at }, vel: { x: 0, y: 0 } } };
  const note = (name: string, out?: unknown) => () => {
    did.push(name);
    return out;
  };
  Object.assign(v, {
    actors: new Map<number, Actor>([[1, hero]]),
    followId: 1,
    cam: new PD.IsoCamera(),
    scene: new THREE.Scene(),
    bichos: new Map(),
    cucaCartaz: cartaz,
    figMats: { toon: new THREE.MeshBasicMaterial(), ink: new THREE.MeshBasicMaterial() },
    paintMats: paintMaterials(new THREE.Vector3(0, 0, 1)),
    timing: { cuca: 0 },
    toca: { rect: { x0: 500, y0: 300, x1: 2000, y1: 1500 }, jobs: [], sunTex: null, dispose: note('toca solta') },
    broken: false,
    _heavyQ: [],
    _idle: [],
    _slowKinds: new Set(),
    _fastKinds: new Set(),
    _strikes: new Map(),
    _compiled: true,
    // o que é do navegador: a tela, o escuro, os bonecos, o aquecimento e a tela dos objetos
    figuresMade: 0,
    staticBoards: { tex: null, dispose() {} },
    overlayBoards: { tex: null, dispose() {} },
    _dpr3Now: () => 1,
    _updateFigures: () => true,
    _syncGl: () => 1,
    _updateDark: note('escuro'),
    _updateDecal: note('avisos'),
    _drawables: () => [],
    _warmSteps: () => [note('aquecer')],
    _warmDone: () => {},
    _updateBoards: note('objetos'),
    _checkReady: note('pronto'),
    // (o 3D que cairia para o 2.5D: aqui, o teste falha)
    _fail: (_why: string, error: unknown) => {
      throw error;
    },
  });
  if (creature) v.actors.set(CUCA_ID, { id: CUCA_ID, type: 'cuca', creature });
  v._steps = v._prepSteps();
  /** Um quadro da preparação; devolve se ela ainda não acabou. */
  const frame = () => {
    v._prepSome();
    return !did.includes('pronto');
  };
  return { v, hero, did, frame };
}

/** O que a malha do bicho 3D desenha (até onde ela usa), na ordem. */
function meshOf(b: Body): Record<string, number[]> {
  const g = b.mesh.geometry;
  const n = g.drawRange.count;
  const index = g.index;
  const out: Record<string, number[]> = { quantos: [n] };
  for (const [key, a] of Object.entries(g.attributes)) {
    const list: number[] = [];
    for (let i = 0; i < n; i++) {
      const k = index ? index.getX(i) : i;
      for (let j = 0; j < a.itemSize; j++) list.push(a.getComponent(k, j));
    }
    out[key] = list;
  }
  return out;
}

/** As peças gravadas, com os pontos, sem o número de cada traço (`path`: segue contando de uma gravação para a outra). */
function itemsOf(fr: CaptureFrame): object[] {
  return fr.items.map((it) => ({ ...it, frame: null, path: 0, pts: it.pts }));
}

/** Quantas chamadas cada parte do corpo faz ao pintar (0: não pinta nada). */
function painted(parts: Parts): number[] {
  return parts.groups.map((g) => {
    let n = 0;
    const gradient = { addColorStop: () => undefined };
    const ctx = new Proxy({ globalAlpha: 1 } as Record<string | symbol, unknown>, {
      get: (t, p) => (p in t ? t[p] : p === 'createLinearGradient' || p === 'createRadialGradient' ? () => gradient : () => void n++),
      set: (t, p, x) => ((t[p] = x), true),
    });
    g.paint(ctx, 0);
    return n;
  });
}

describe('a Cuca antes da porta da Toca (view3d.js)', () => {
  it('quando o 3D liga, a Cuca já está montada: o 1º quadro dela não refaz casco nenhum, e o desenho é o mesmo de sempre', () => {
    const c = cuca();
    const { v, frame } = open({ creature: c });
    while (frame());
    const b = v.bichos.get(CUCA_ID) as Body;
    expect(b.rebuilds).toBeGreaterThanOrEqual(3);
    // (escondida: até o 3D ligar, quem aparece é a do 2.5D)
    expect(b.group.visible).toBe(false);
    const before = b.rebuilds;
    v._updateBichos([{ actor: v.actors.get(CUCA_ID), seen: true }]);
    expect(b.group.visible).toBe(true);
    expect(b.rebuilds).toBe(before);
    // a mesma malha de uma Cuca montada de uma vez só, sem preparação
    const cold = open({ creature: cuca() });
    cold.v._updateBichos([{ actor: cold.v.actors.get(CUCA_ID), seen: true }]);
    expect(meshOf(b)).toEqual(meshOf(cold.v.bichos.get(CUCA_ID) as Body));
  });

  it('a de verdade não muda: o 2.5D segue pintando ela inteira, e as partes ficam guardadas (a sombra no fogo e as notas)', () => {
    const cam = new PD.IsoCamera();
    for (const pose of ['mexendo', 'chefe', 'cantando', 'desmaiada']) {
      const c = cuca(pose), twin = cuca(pose);
      // (desenhada uma vez pelo 2.5D, como no jogo: o desenho anota nela onde fica o alto da cabeça)
      c.parts(cam);
      const state = () => JSON.stringify(c, (k, x) => (k === '__parts' || k === '__keepParts' ? undefined : x));
      const before = state();
      const { v, frame } = open({ creature: c });
      while (frame());
      expect((v.bichos.get(CUCA_ID) as Body).rebuilds, pose).toBeGreaterThanOrEqual(3);
      expect(state(), pose).toBe(before);
      const p = c.parts(cam);
      expect(painted(p), pose).toEqual(painted(twin.parts(cam)));
      expect(c.__parts, pose).toBe(p);
      expect(!!p.after, pose).toBe(pose === 'cantando');
    }
  });

  it('a de mentira nunca entra na cena nem na lista de atores, e tudo dela é solto antes de o 3D ligar', () => {
    // (parado a 10 m da Toca até acabarem as voltas; depois, a porta)
    const { v, hero, frame } = open({ creature: cuca(), at: { x: 3000, y: 900 }, ms: 7 });
    let fakes = 0;
    const look = () => {
      expect(v.scene.children.length).toBeLessThanOrEqual(1);
      expect([...v.actors.keys()]).toEqual([1, CUCA_ID]);
      fakes = Math.max(fakes, alive.size - v.bichos.size);
    };
    while ((v._warmup as NonNullable<View['_warmup']>).pending && frame()) look();
    (hero.ch as NonNullable<Actor['ch']>).pos.x = 2200;
    while (frame()) look();
    // (um bicho 3D novo por volta, um de cada vez, e o da de verdade)
    expect(fakes).toBe(1);
    expect(count.made).toBe(CUCA_ROUNDS.length + 1);
    const b = v.bichos.get(CUCA_ID) as Body;
    expect([v.scene.children.length, v.scene.children[0] === b.group]).toEqual([1, true]);
    expect([alive.size, alive.has(b)]).toEqual([1, true]);
    expect([v._warmup === null, v._idle.length]).toEqual([true, 0]);
  });

  it('a de verdade é gravada da câmera do jogo; a de mentira passa também pelo desenho com a câmera do outro lado', () => {
    const c = cuca();
    const { v, frame } = open({ creature: c });
    while (frame());
    const side = (view: Vec) => {
      const t = v.cam.toCamera;
      expect(view.z).toBeCloseTo(t.z, 9);
      return Math.round((100 * (view.x * t.x + view.y * t.y)) / (t.x * t.x + t.y * t.y)) / 100;
    };
    expect(new Set(captures.filter((x) => x.c === c).map((x) => side(x.view)))).toEqual(new Set([1]));
    expect(new Set(captures.filter((x) => x.c !== c).map((x) => side(x.view)))).toEqual(new Set([1, -1]));
  });

  it('andando até a porta: um pedaço frio por vez, quadro sim, quadro não, e nada do resto espera por ele', () => {
    // (longe da porta, a 10 m da Toca; cada consulta ao relógio anda 7 ms: um pedaço enche o quadro)
    const { v, hero, did } = open({ at: { x: 3000, y: 900 }, ms: 7 });
    (hero.ch as NonNullable<Actor['ch']>).vel.x = -450;
    const rounds: number[] = [];
    const steps = vi.spyOn(v, '_warmupStep');
    const perFrame: number[] = [];
    for (let i = 0; i < 24; i++) {
      const n = steps.mock.calls.length;
      v._prepSome();
      perFrame.push(steps.mock.calls.length - n);
      rounds.push((v._warmup as NonNullable<View['_warmup']>).round);
    }
    // a 1ª volta (5 partes, gravar e montar): 10 pedaços em 19 quadros; daí em diante, todo quadro
    expect(perFrame.slice(0, 19)).toEqual(Array.from({ length: 19 }, (_, i) => (i % 2 ? 0 : 1)));
    expect([rounds[17], rounds[18]]).toEqual([0, 1]);
    expect(perFrame.slice(19)).toEqual([1, 1, 1, 1, 1]);
    // (os pesados da lista esperam o herói parar ou a porta)
    expect(did).toEqual([]);
  });

  it('no celular lento: o começo frio não conta contra ela; se seguir lenta, espera o herói parar', () => {
    // (cada pedaço demora 25 ms, mais que os 20 do passo leve)
    const { v, hero } = open({ at: { x: 3000, y: 900 }, ms: 25 });
    const vel = (hero.ch as NonNullable<Actor['ch']>).vel;
    vel.x = -450;
    const steps = vi.spyOn(v, '_warmupStep');
    const slow = v._slowKinds;
    for (let i = 0; i < 60 && !slow.has('cuca'); i++) v._prepSome();
    // (os 10 da 1ª volta e mais dois)
    expect(steps.mock.calls.length).toBe(12);
    for (let i = 0; i < 10; i++) v._prepSome();
    expect(steps.mock.calls.length).toBe(12);
  });

  it('entrando direto, sem hora vaga nenhuma: o que falta da Cuca vem antes da tela dos objetos, um pedaço por quadro', () => {
    const { v, did, frame } = open({ creature: cuca(), ms: 7 });
    v._idle.length = 0;
    const own = v._warmupStep;
    v._warmupStep = (real) => {
      const ran = own.call(v, real);
      if (ran) did.push('cuca');
      return ran;
    };
    let frames = 0;
    while (frame()) frames++;
    expect(did).toEqual(['escuro', 'avisos', 'aquecer', 'cuca', 'cuca', 'cuca', 'cuca', 'objetos', 'pronto']);
    // (pesados: um a cada dois quadros)
    expect(frames).toBeGreaterThan(12);
    expect(alive.size).toBe(1);
    expect((v.bichos.get(CUCA_ID) as Body).rebuilds).toBeGreaterThanOrEqual(3);
  });

  it('de noite, a chefe chega do servidor com o herói já perto: ela também sai montada', () => {
    const { v, hero, did, frame } = open({ at: { x: 3000, y: 900 } });
    for (let i = 0; i < 30; i++) frame();
    // (as voltas da de mentira acabaram; a lista espera a porta)
    expect([v._warmup?.pending, v.bichos.size, did.includes('objetos')]).toEqual([false, 0, false]);
    const c = cuca('chefe');
    v.actors.set(9, { id: 9, type: 'cuca', creature: c });
    expect(v._warmup?.pending).toBe(true);
    frame();
    expect((v.bichos.get(9) as Body).rebuilds).toBeGreaterThanOrEqual(3);
    (hero.ch as NonNullable<Actor['ch']>).pos.x = 2200;
    while (frame());
    const b = v.bichos.get(9) as Body;
    const before = b.rebuilds;
    v._updateBichos([{ actor: v.actors.get(9), seen: true }]);
    expect(b.rebuilds).toBe(before);
  });

  it('com ?cuca=cartaz (a Cuca em quadro), não esquenta nem monta nada', () => {
    const create = vi.spyOn(PD.creatures, 'create');
    const c = cuca();
    create.mockClear();
    const { v, did, frame } = open({ creature: c, cartaz: true });
    while (frame());
    expect(did).toEqual(['escuro', 'avisos', 'aquecer', 'objetos', 'pronto']);
    expect(create).not.toHaveBeenCalled();
    expect([alive.size, v.bichos.size, v._warmup ?? null]).toEqual([0, 0, null]);
  });

  it('o 3D solto no meio da preparação, em qualquer pedaço: não sobra bicho 3D nenhum', () => {
    let done = false;
    let most = 0;
    for (let n = 1; n < 200 && !done; n++) {
      const { v, frame } = open({ creature: cuca(), ms: 7 });
      for (let i = 0; i < n && !done; i++) done = !frame();
      most = Math.max(most, alive.size);
      v._release3d();
      expect(alive.size, `depois de ${n} quadros`).toBe(0);
      expect(v._idle.length).toBe(0);
      expect(v._warmup).toBe(null);
      v._release3d();
    }
    expect([done, most]).toEqual([true, 2]);
  });

  it('um erro na de mentira não derruba o 3D: avisa uma vez e a preparação segue', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const c = cuca();
    vi.spyOn(PD.creatures, 'create').mockImplementation(() => {
      throw new Error('a Cuca mudou');
    });
    const { v, did, frame } = open({ creature: c });
    while (frame());
    expect(warn).toHaveBeenCalledTimes(1);
    expect(did).toEqual(['escuro', 'avisos', 'aquecer', 'objetos', 'pronto']);
    expect(alive.size).toBe(0);
    // (ela chega fria: montada no 1º quadro 3D, como antes)
    v._updateBichos([{ actor: v.actors.get(CUCA_ID), seen: true }]);
    expect((v.bichos.get(CUCA_ID) as Body).group.visible).toBe(true);
  });
});

describe('a Cuca que o 3D não entende', () => {
  it('uma pintura nova que a gravação não sabe guardar devolve ela ao quadro do 2.5D, com um aviso só', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const c = cuca(), { v } = open({ creature: c });
    const a = v.actors.get(CUCA_ID) as Actor;
    const frame = () => v._updateBichos([{ actor: a, seen: true }]);
    frame();
    expect((v.bichos.get(CUCA_ID) as Body).group.visible).toBe(true);
    expect((v as unknown as { _isBicho3d(a: Actor): boolean })._isBicho3d(a)).toBe(true);
    // (amanhã alguém pinta um letreiro nela)
    const own = c.parts;
    c.parts = function (cam) {
      const p = own.call(this, cam), g = p.groups[2], was = g.paint;
      g.paint = (ctx, flash) => {
        was.call(g, ctx, flash);
        (ctx as CanvasRenderingContext2D).fillText('Cuca', 0, 0);
      };
      return p;
    };
    for (let i = 0; i < 5; i++) frame();
    expect(v.bichos.has(CUCA_ID)).toBe(false);
    expect((v as unknown as { _isBicho3d(a: Actor): boolean })._isBicho3d(a)).toBe(false);
    expect(alive.size).toBe(0);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][1])).toContain('não entendeu 1 coisa');
  });
});

describe('a Cuca de mentira (cucaPose e paintOnly)', () => {
  it('as três poses são as da luta, de verdade, e a gravação entende todas', () => {
    const boss = { mexendo: false, aviso: true, cantando: true };
    const labels = { mexendo: 'mexendo o caldeirão', aviso: 'enchendo a colher', cantando: 'cantando' };
    for (const [pose, label] of Object.entries(labels)) {
      const c = cucaPose(PD, pose) as Cuca;
      expect(c.label, pose).toBe(label);
      expect(c.size > 1, pose).toBe(boss[pose as keyof typeof boss]);
      const fr = captureCreature(PD, c, new PD.IsoCamera().toCamera);
      expect(fr.miss, pose).toBe(0);
      expect(fr.items.length, pose).toBeGreaterThan(20);
      // (sempre igual: o 2.5D sorteia a semente e a hora de cada bicho)
      expect(itemsOf(captureCreature(PD, cucaPose(PD, pose), new PD.IsoCamera().toCamera)), pose).toEqual(itemsOf(fr));
    }
  });

  it('uma parte só: grava as peças dela e de mais ninguém; as cinco juntas dão o corpo inteiro', () => {
    const view = new PD.IsoCamera().toCamera;
    const c = cucaPose(PD, 'mexendo') as Cuca;
    const all = captureCreature(PD, c, view);
    let n = 0;
    for (let k = 0; k < 5; k++) {
      const items = paintOnly(c, k, () => captureCreature(PD, c, view)).items;
      expect(new Set(items.map((it) => it.group)), `parte ${k}`).toEqual(new Set([k]));
      n += items.length;
    }
    expect(n).toBe(all.items.length);
    expect(itemsOf(paintOnly(c, null, () => captureCreature(PD, c, view)))).toEqual(itemsOf(all));
  });

  it('nem o que vai por cima do bicho (as notas da cantiga) entra na parte; no corpo inteiro, entra', () => {
    const c = cucaPose(PD, 'cantando') as Cuca;
    const cam = new PD.IsoCamera();
    expect([!!paintOnly(c, 2, () => c.parts(cam)).after, !!paintOnly(c, null, () => c.parts(cam)).after]).toEqual([false, true]);
  });

  it('devolve o bicho como estava, também quando a gravação dá erro', () => {
    const c = cuca();
    const twin = cuca();
    const cam = new PD.IsoCamera();
    expect(() =>
      paintOnly(c, 2, () => {
        throw new Error('não gravou');
      }),
    ).toThrow('não gravou');
    expect(Object.prototype.hasOwnProperty.call(c, 'parts')).toBe(false);
    expect(painted(c.parts(cam))).toEqual(painted(twin.parts(cam)));
    // com um `parts` próprio (o que guarda as partes para a sombra), volta o próprio
    const own = c.parts;
    const mine = function (this: Cuca, cm: unknown) {
      return own.call(this, cm);
    };
    c.parts = mine;
    paintOnly(c, 0, () => c.parts(cam));
    expect(c.parts).toBe(mine);
  });
});
