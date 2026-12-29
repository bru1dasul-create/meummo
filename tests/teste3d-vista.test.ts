// O teste 3D (prototipos/pindorama-3d/, da [arte]), etapa 3: o que o view3d.js guarda de um quadro para o outro e de quem
// ele cuida na sombra do fogo. O arquivo é carregado de verdade, por cima do 2.5D de verdade (o Birim inteiro e a Cuca); a
// PD.View3D não é criada inteira (sem placa de vídeo).

import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { installYaw } from '../prototipos/pindorama-3d/js/camera3d.js';
import { mergedMaterials } from '../prototipos/pindorama-3d/js/figura3d.js';
import { LIGHT } from '../prototipos/pindorama-3d/js/luz3d.js';
import { POSES, loadPD } from './teste3d-cuca-helpers';
import type { Cuca, World } from './teste3d-cuca-helpers';

type Dot = { x: number; y: number };
type Hero = { pos: Dot; equipped: Record<string, string>; equip(slot: string, id: string): void; unequip(slot: string): void; update(dt: number, o: object): void; pose(): object; secondary(rig: object, dt: number): void };
type Look = { paleta: object; classe?: string };
type Actor = { id: string; ch?: Hero; creature?: Cuca; renderer?: object; rig?: object | null; appearance?: Look; view?: View };
type Figure = { fig: { pieces: Map<string, { on: boolean }>; update(...a: unknown[]): void } };
type View = { figures: Map<string, Figure>; actors: Map<string, Actor>; auto: { level: string }; _updateFigures(): void; _updateSpheres(list: { actor: Actor; seen: boolean; primary?: boolean }[]): void };
type Game = {
  View3D: { prototype: object };
  IsoCamera: new () => object;
  Character: new (x: number, y: number, yaw: number) => Hero;
  CharacterRenderer: new (cam: object) => object;
  rig: { buildRig(pose: object): object };
  classes: { playerAppearance(ch: Hero): Look };
  equipment: { define(item: object): void; catalog: Map<string, object> };
  World: { prototype: object };
};
/** Do mundo do 2.5D (world.js), só a poeira. */
type Dust = { particles: { kind: string; x: number; y: number; z: number; r: number; t: number; life: number }[]; _dust(x: number, y: number, z: number, strength: number): void };

let W: World;
let PD: Game;
beforeAll(async () => {
  const body = ['body', 'rig', 'animator', 'renderer', 'equipment', 'classes', 'birim'].map((n) => `character/${n}.js`);
  W = loadPD(undefined, [...body, 'slingshot.js', 'guard.js', 'world/world.js', 'view.js']);
  PD = W.PD as unknown as Game;
  vi.stubGlobal('window', { PD: W.PD });
  // @ts-expect-error (o view3d.js é JavaScript, sem tipos)
  await import('../prototipos/pindorama-3d/js/view3d.js');
  return () => vi.unstubAllGlobals();
});

/** A View3D só com o que monta os bonecos e as sombras, na tela de um celular. */
function view(zoom = 0.43): View & { cam: object } {
  const cam = Object.assign(installYaw(new PD.IsoCamera() as never), { viewW: 390, viewH: 800, dpr: 2, zoom, viewX: -195, viewY: -400 });
  const up = new THREE.Vector3(0, 1, 0);
  const own = { cam, actors: new Map(), figures: new Map(), figuresMade: 0, figMats: mergedMaterials(up), scene: new THREE.Scene(), light: up, dpr3: 1.5, timing: { prepare: 0, encaixe: 0 }, auto: { level: 'alta' }, fire: { x: 0, z: 0 } };
  return Object.assign(Object.create(PD.View3D.prototype) as View, own);
}

describe('o boneco 3D parado (view3d.js)', () => {
  /** O herói parado, um quadro depois do outro. */
  function idle(zoom: number) {
    const v = view(zoom), ch = new PD.Character(0, 0, 0.7), a: Actor = { id: 'eu', ch, renderer: new PD.CharacterRenderer((v as unknown as { cam: object }).cam), rig: null, view: v };
    v.actors.set('eu', a);
    const frame = () => {
      ch.update(1 / 60, { agile: true });
      a.rig = PD.rig.buildRig(ch.pose());
      ch.secondary(a.rig, 1 / 60);
      v._updateFigures();
    };
    for (let i = 0; i < 90; i++) frame();
    const fig = v.figures.get('eu')!.fig;
    return { a, ch, frame, fig, bow: () => [...fig.pieces].some(([k, p]) => p.on && k.startsWith('arco')) };
  }

  it('equipar ou tirar o arco aparece no mesmo quadro (antes, até 0,8 s depois, quando a respiração mexia o corpo)', () => {
    for (const zoom of [0.43, 1.3]) {
      const { ch, frame, bow } = idle(zoom);
      expect(bow()).toBe(false);
      for (let i = 0; i < 3; i++) {
        ch.equip('maoE', 'arco');
        frame();
        expect(bow(), `zoom ${zoom}: pôs`).toBe(true);
        for (let k = 0; k < 7; k++) frame();
        ch.unequip('maoE');
        frame();
        expect(bow(), `zoom ${zoom}: tirou`).toBe(false);
        for (let k = 0; k < 5; k++) frame();
      }
    }
  });

  it('trocar uma peça por outra do mesmo encaixe (que não muda a pose), também', () => {
    const { ch, frame, fig } = idle(0.43);
    // (as armas de hoje mudam o jeito de segurar, e aí a pose já avisa; um colar ou uma bota, não)
    const colors = { 'teste-azul': '#2040c0', 'teste-verde': '#20a040' };
    for (const [id, base] of Object.entries(colors)) PD.equipment.define({ id, slot: 'acessorios', nome: id, material: { base, shade: '#102020' }, pecas: [{ osso: 'peito', esferas: [{ p: [0, 9, 4], r: 5 }] }] });
    const on = (id: string) => [...fig.pieces].some(([k, p]) => p.on && k.includes(id));
    for (let i = 0; i < 3; i++) for (const [id, other] of [['teste-azul', 'teste-verde'], ['teste-verde', 'teste-azul']]) {
      ch.equip('acessorios', id);
      frame();
      expect([on(id), on(other)], id).toEqual([true, false]);
    }
    for (const id of Object.keys(colors)) PD.equipment.catalog.delete(id);
  });

  it('sem trocar nada, ele não é montado de novo a cada quadro; mudando a aparência (outra paleta), é, uma vez', () => {
    const { a, ch, frame, fig } = idle(0.43);
    const made = vi.spyOn(fig, 'update');
    for (let i = 0; i < 120; i++) frame();
    expect(made.mock.calls.length).toBeLessThan(30);
    const look = PD.classes.playerAppearance(ch);
    for (const change of [{ paleta: { ...look.paleta } }, { classe: 'outra' }]) {
      a.appearance = { ...(a.appearance || look), ...change };
      // (a mesma pose: só a aparência mudou)
      made.mockClear();
      const { _updateFigures } = PD.View3D.prototype as View;
      _updateFigures.call(a.view);
      _updateFigures.call(a.view);
      expect(made.mock.calls.length, Object.keys(change)[0]).toBe(1);
    }
  });
});

describe('a sombra do fogo (view3d.js)', () => {
  const G = LIGHT as unknown as { uGrpN: { value: number }; uGrp: { value: { x: number }[] }; uGrpIdx: { value: { x: number; y: number }[] }; uSph: { value: { x: number; y: number; z: number; w: number }[] }; uFireR: { value: number } };
  /** A Cuca a `x` cm do fogo, com as bolas do corpo deste quadro. */
  const cuca = (x: number, set: (c: Cuca) => void = POSES.parada): Actor => {
    const creature = W.create(0) as Cuca & { __parts?: object };
    set(creature);
    creature.pos.x = x;
    creature.pos.y = 0;
    creature.__parts = creature.parts(new W.Camera());
    return { id: `c${x}`, creature };
  };
  /** Até onde as bolas do 1º grupo vão para cima (cm). */
  const top = () => {
    const at = G.uGrpIdx.value[0];
    return Math.max(...G.uSph.value.slice(at.x, at.y).map((b) => b.y + b.w));
  };

  it('quem está fora da tela continua fazendo sombra enquanto está na luz do fogo (ela atravessa o chão até a tela)', () => {
    const v = view();
    for (const [x, seen, n] of [[200, true, 1], [200, false, 1], [G.uFireR.value + 600, true, 0], [G.uFireR.value + 600, false, 0]] as const) {
      v._updateSpheres([{ actor: cuca(x), seen }]);
      expect(G.uGrpN.value, `a ${x} cm, ${seen ? 'na' : 'fora da'} tela`).toBe(n);
    }
    // (a vez é de quem está na tela, mesmo mais longe do fogo)
    v._updateSpheres([{ actor: cuca(150), seen: false }, { actor: cuca(300), seen: true }]);
    expect(G.uGrpN.value).toBe(2);
    expect(G.uGrp.value[0].x).toBeGreaterThan(250);
    expect(G.uGrp.value[1].x).toBeLessThan(200);
    // (na baixa, só a dos jogadores, como antes)
    v.auto.level = 'baixa';
    v._updateSpheres([{ actor: cuca(200), seen: true }]);
    expect(G.uGrpN.value).toBe(0);
  });

  it('a da chefe é do tamanho dela', () => {
    const v = view();
    v._updateSpheres([{ actor: cuca(200), seen: true }]);
    const witch = top();
    v._updateSpheres([{ actor: cuca(200, POSES.chefe), seen: true }]);
    const boss = top();
    expect(witch).toBeGreaterThan(120);
    expect(boss / witch).toBeCloseTo(1.35, 1);
    // (num degrau de 40 cm, a mesma sombra 40 cm acima: ela cresce do pé, não do nível 0)
    const up = cuca(200, (c) => {
      POSES.chefe(c);
      c.groundZ = 40;
    });
    v._updateSpheres([{ actor: up, seen: true }]);
    expect(top() - boss).toBeCloseTo(40, 5);
  });
});

describe('o chão do 3D (view3d.js, _updateDecal)', () => {
  it('a poeira de quem corre sai no pé, depois das sombras; o que não é poeira fica de fora', () => {
    const v = view() as unknown as { cam: { viewX: number; viewY: number; zoom: number; p(q: object): Dot }; [k: string]: unknown };
    const world: Dust = Object.assign(Object.create(PD.World.prototype) as object, { cam: v.cam, particles: [] }) as unknown as Dust;
    // a poeira de um passo de quem corre (a mesma chamada do 2.5D: world.js, update)
    world._dust(120, 40, 0, 0.35);
    const dust = [...world.particles];
    expect(dust.length).toBeGreaterThan(3);
    // (uma faísca, bem longe: a do 2.5D sai por cima de tudo, não no chão)
    world.particles.push({ ...dust[0]!, kind: 'faisca', x: 900 });
    // a tela do chão: guarda a ordem e onde cada bolinha cai (em px da tela do jogo)
    const did: string[] = [];
    const dots: (Dot & { alpha: number })[] = [];
    let m = [1, 0, 0, 1, 0, 0];
    const ctx = {
      globalAlpha: 1,
      setTransform: (...a: number[]) => void (m = a),
      clearRect: () => did.push('limpa'),
      beginPath() {},
      fill() {},
      arc(x: number, y: number) {
        did.push('poeira');
        dots.push({ x: (x * m[0]! + m[4]!) * 2, y: (y * m[3]! + m[5]!) * 2, alpha: ctx.globalAlpha });
      },
    };
    Object.assign(v, { world, decal: { width: 0, height: 0 }, decalCtx: ctx, decalTex: null, warnings: [], fire: null });
    (v._updateDecal as (list: object[]) => void)([{ seen: true, drawShadow: () => did.push('sombra') }]);
    // três bolinhas por nuvenzinha, por cima das sombras
    expect(did).toEqual(['limpa', 'sombra', ...dust.flatMap(() => ['poeira', 'poeira', 'poeira'])]);
    dots.forEach((q, i) => {
      const at = v.cam.p(dust[Math.floor(i / 3)]!);
      expect(Math.hypot(q.x - (at.x - v.cam.viewX), q.y - (at.y - v.cam.viewY)), `a bolinha ${i}`).toBeLessThan(10 * v.cam.zoom);
      expect(q.alpha).toBeCloseTo(0.55, 5);
    });
    expect(ctx.globalAlpha).toBe(1);
  });
});
