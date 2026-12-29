// O teste 3D (prototipos/pindorama-3d/, da [arte]), etapa 3: a ligação da Cuca 3D com o jogo (view3d.js). O arquivo é
// carregado de verdade, por cima da view e da Cuca de verdade do 2.5D; a PD.View3D não é criada inteira (sem placa de
// vídeo), só o que cuida dos bichos, da fumaça e dos quadros. A preparação antes da porta: teste3d-cuca-porta.

import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { Bicho3D } from '../prototipos/pindorama-3d/js/bicho3d.js';
import { installYaw } from '../prototipos/pindorama-3d/js/camera3d.js';
import { FIG_LAYER } from '../prototipos/pindorama-3d/js/figura3d.js';
import { captureCreature } from '../prototipos/pindorama-3d/js/gravacao3d.js';
import { INK_MAX } from '../prototipos/pindorama-3d/js/pintura3d.js';
import { Boards, StaticBoards } from '../prototipos/pindorama-3d/js/quadro3d.js';
import { BOARD_PUSH, ORDER } from '../prototipos/pindorama-3d/js/toca3d.js';
import { DEG, POSES, loadPD, mats, sent, step } from './teste3d-cuca-helpers';
import type { Cuca, Sent, World } from './teste3d-cuca-helpers';

type Box = { x0: number; y0: number; x1: number; y1: number };
type Dot = { x: number; y: number };
type Cam = Parameters<typeof installYaw>[0] & { setYaw(rad: number): void; yaw: number; p(q: { x: number; y: number; z: number }): Dot };
type Actor = { id: string; type?: string; creature?: Cuca; ch?: { pos: Dot; groundZ?: number }; levelFx?: object; consumeFx?: object; __bicho3dFail?: boolean };
type Drawn = { actor?: Actor; seen: boolean; bounds?: Box; fp?: Box; draw?: () => void; smoke?: number };
type Quadro = { key: string; ground?: boolean };
type Drawable = Bicho3D['mesh'];
type View = {
  bichos: Map<string, Bicho3D>;
  scene: { children: unknown[] };
  _behind: { any: boolean; light: boolean };
  cam: Cam;
  map: { props: object[] };
  _smokes: object[];
  _drawables(): Drawn[];
  _updateBichos(actors: Drawn[]): void;
  _updateBoards(actors: Drawn[], time: number): void;
  _actorDrawable(a: Actor): Drawn;
};

let W: World;
let proto: object;
beforeAll(async () => {
  W = loadPD(undefined, ['smoke.js', 'view.js']);
  // (o pintor dos personagens: o view3d.js só mexe em dois pedaços dele ao abrir)
  (W.PD as { CharacterRenderer: unknown }).CharacterRenderer = class {
    circle() {}
    hull() {}
  };
  vi.stubGlobal('window', { PD: W.PD });
  // @ts-expect-error (o view3d.js é JavaScript, sem tipos)
  await import('../prototipos/pindorama-3d/js/view3d.js');
  proto = (W.PD as { View3D: { prototype: object } }).View3D.prototype;
  return () => vi.unstubAllGlobals();
});

const POT = { kind: 'caldeirao', x: 0, y: 0, r: 70 };
/** A View3D só com o que cuida dos bichos, com a câmera girada `deg` graus. */
function view(deg = 0, zoom = 1.3): View {
  const cam = installYaw(new W.Camera() as unknown as Cam) as Cam;
  cam.zoom = zoom;
  cam.setYaw(deg * DEG);
  // (o 3D ligado e pronto, com o herói na Toca: `active3d`)
  const own = { bichos: new Map(), scene: new THREE.Scene(), cam, paintMats: mats(), cucaCartaz: false, timing: { cuca: 0 }, mode3d: true, inToca: true, _ready: true, map: { props: [] } };
  return Object.assign(Object.create(proto) as View, own);
}
const cuca = (pose: (c: Cuca) => void, id = 'cuca-1', yaw = 40): Actor & { creature: Cuca } => {
  const creature = W.create(yaw * DEG);
  pose(creature);
  return { id, type: 'cuca', creature };
};
const on = (...actors: Actor[]): Drawn[] => actors.map((a) => ({ actor: a, seen: true, bounds: { x0: -80, y0: -200, x1: 80, y1: 20 } }));
/** Onde as duas malhas são diferentes (vazio: iguais). */
function unlike(a: Sent, b: Sent): string {
  for (const k of Object.keys(a) as (keyof Sent)[]) {
    if (a[k].length !== b[k].length) return `${k}: ${a[k].length} e ${b[k].length} números`;
    for (let i = 0; i < a[k].length; i++) if (a[k][i] !== b[k][i]) return `${k}[${i}]: ${a[k][i]} e ${b[k][i]}`;
  }
  return '';
}

describe('a Cuca 3D no jogo (view3d.js)', () => {
  it('entra na cena, gravada do ângulo e no zoom da câmera do jogo, com a colher na frente do quadro do caldeirão', () => {
    for (const [deg, zoom] of [[0, 1.3], [120, 1], [0, 0.35], [200, 0.7]]) {
      const v = view(deg, zoom), a = cuca(POSES.mexendo);
      v._updateBichos(on(a));
      const b = v.bichos.get(a.id)!;
      expect(b.group.parent).toBe(v.scene);
      expect(b.group.visible).toBe(true);
      // a mesma malha de quem chama direto, com a câmera e a boca do caldeirão certas (a borda dele, a 92 cm)
      const cd = a.creature.cauldron!, ref = new Bicho3D(mats());
      const pull = { x: cd.x, y: cd.y, r: cd.r!, rim: 92, front: BOARD_PUSH.caldeirao * v.cam.cosP + 10 };
      ref.update(captureCreature(W.PD, a.creature, v.cam.toCamera, null, zoom), pull);
      expect(unlike(sent(b), sent(ref)), `câmera ${deg}°, zoom ${zoom}`).toBe('');
      expect(b.pulled).toBeGreaterThan(50);
    }
  });

  it('a chefe luta em volta do caldeirão sem ele ser dela: o mais perto também não corta o focinho e a colher', () => {
    const near = view(), far = view(), a = cuca(POSES.chefe);
    expect(a.creature.cauldron).toBeNull();
    // (como na Toca: 114 cm entre os pés; e um caldeirão do outro lado do salão)
    near.map.props = [{ ...POT, x: a.creature.pos.x + 900, y: a.creature.pos.y }, { ...POT, x: a.creature.pos.x + 80, y: a.creature.pos.y + 81 }];
    far.map.props = [{ ...POT, x: a.creature.pos.x + 900, y: a.creature.pos.y }];
    near._updateBichos(on(a));
    far._updateBichos(on(a));
    expect(near.bichos.get(a.id)!.pulled).toBeGreaterThan(20);
    expect(far.bichos.get(a.id)!.pulled).toBe(0);
  });

  it('é desenhada depois dos quadros, com a cor e o fundo dela antes da próxima; quem chega nunca cai no lugar de outra', () => {
    const v = view(), all = ['a', 'b', 'c', 'd'].map((id) => cuca(POSES.parada, id));
    const orders = () => [...v.bichos.values()].flatMap((b) => [b.mesh.renderOrder, b.depthMesh.renderOrder]).sort((p, q) => p - q);
    v._updateBichos(on(all[0], all[1], all[2]));
    const [a, b] = [...v.bichos.values()];
    expect(a.mesh.renderOrder).toBeGreaterThan(ORDER.boards);
    expect(a.depthMesh.renderOrder).toBeGreaterThan(a.mesh.renderOrder);
    expect(b.mesh.renderOrder).toBeGreaterThan(a.depthMesh.renderOrder);
    // (a 1ª sai do mapa e chega outra: a revisão de 26/12 achou as duas na mesma ordem, uma pintada dentro da outra)
    v._updateBichos(on(all[1], all[2]));
    v._updateBichos(on(all[1], all[2], all[3]));
    const now = orders();
    expect(now).toHaveLength(6);
    for (let i = 1; i < now.length; i++) expect(now[i] - now[i - 1]).toBeGreaterThan(0.005);
    // (a luz do fogo tem uma sombra de verdade só das pedras: a malha dela fica na camada dos bonecos, que o fogo não vê)
    for (const m of [a.mesh, a.depthMesh]) expect(m.layers.mask).toBe(1 << FIG_LAYER);
  });

  it('com mais de uma, vêm da mais longe para a mais perto, de qualquer lado: a que some na frente cobre a de trás', () => {
    for (const deg of [0, 90, 180, 270]) {
      const v = view(deg), t = v.cam.toCamera, h = Math.hypot(t.x, t.y);
      const all = [60, -120, 0].map((d, i) => {
        const a = cuca(POSES.parada, `d${i}`);
        a.creature.pos.x += (t.x / h) * d;
        a.creature.pos.y += (t.y / h) * d;
        return a;
      });
      // (a da frente chegou primeiro e está sumindo)
      all[0].creature.action('die', 0);
      step(all[0].creature, 0.5);
      v._updateBichos(on(...all));
      const order = (i: number) => v.bichos.get(all[i].id)!.mesh.renderOrder;
      expect(v.bichos.get('d0')!.fade).toBeLessThan(1);
      expect(order(1), `${deg}°`).toBeLessThan(order(2));
      expect(order(2), `${deg}°`).toBeLessThan(order(0));
    }
  });

  it('de longe (o celular), o contorno nunca fica mais fino que 1 pixel', () => {
    for (const zoom of [0.32, 0.43, 0.7, 1.3, 2.5]) {
      const v = view(0, zoom), a = cuca(POSES.parada);
      v._updateBichos(on(a));
      const { C1 } = sent(v.bichos.get(a.id)!);
      let most = 0;
      for (let i = 3; i < C1.length; i += 4) most = Math.max(most, C1[i]);
      // (o dos volumes, o mais grosso dela: em 1 byte, com um erro de até meio passo)
      expect(Math.abs((most / 255) * INK_MAX * zoom - Math.max(1, 1.1 * zoom)), `zoom ${zoom}`).toBeLessThan((0.6 * INK_MAX * zoom) / 255);
    }
  });

  it('vencida, some aos poucos (como no 2.5D), sem deixar o que está atrás passar por cima, e só então deixa de ser desenhada', () => {
    const v = view(), a = cuca(POSES.parada), fades: number[] = [];
    a.creature.action('die', a.creature.yaw);
    for (let i = 0; i < 90; i++) {
      step(a.creature, 1 / 60);
      v._updateBichos(on(a));
      const b = v.bichos.get(a.id)!;
      fades.push(b.group.visible ? b.fade : 0);
      // (a fundura dela continua: sem ela, a beirada e o fogo do caldeirão de trás apareciam no corpo dela de repente)
      if (b.group.visible) expect(b.depthMesh.visible, `quadro ${i}`).toBe(true);
    }
    expect(fades[0]).toBe(1);
    expect(fades[89]).toBe(0);
    // (de um quadro para o outro, nunca um pulo)
    for (let i = 1; i < 90; i++) expect(Math.abs(fades[i - 1] - fades[i]), `quadro ${i}`).toBeLessThan(0.2);
  });

  it('fora da tela some, volta com a tela, e quem sai do mapa sai da cena e da placa', () => {
    const v = view(), a = cuca(POSES.parada);
    v._updateBichos(on(a));
    const b = v.bichos.get(a.id)!, freed = vi.fn();
    b.mesh.geometry.addEventListener('dispose', freed);
    v._updateBichos([{ actor: a, seen: false }]);
    expect(b.group.visible).toBe(false);
    v._updateBichos(on(a));
    expect(v.bichos.get(a.id)).toBe(b);
    expect(b.group.visible).toBe(true);
    v._updateBichos([]);
    expect(v.bichos.size).toBe(0);
    expect(v.scene.children).toHaveLength(0);
    expect(freed).toHaveBeenCalledTimes(1);
  });

  it('se o desenho dela der erro, só ela sai do 3D (volta para o quadro), com um aviso só', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const v = view(), a = cuca(POSES.parada), ok = cuca(POSES.parada, 'outra');
    a.creature.parts = () => {
      throw new Error('desenho novo');
    };
    for (let i = 0; i < 3; i++) v._updateBichos(on(a, ok));
    expect(a.__bicho3dFail).toBe(true);
    expect([...v.bichos.keys()]).toEqual(['outra']);
    expect(v.scene.children).toHaveLength(1);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('girando, o 2.5D que vai junto (as sombras, os Olhos de Gavião) tem a colher na mesma mão da malha', () => {
    const own = Object.getPrototypeOf(proto) as { _actorDrawable: (this: View, a: Actor) => unknown };
    const spy = vi.spyOn(own, '_actorDrawable').mockImplementation(function (this: View, a) {
      return a.creature!._rig(this.cam).side;
    });
    let flips = 0;
    for (const yaw of [0, 90, 180, 270]) {
      const v = view(180), a = cuca(POSES.parada, 'c', yaw), rest = a.creature._rig(new W.Camera()).side;
      if (a.creature._rig(v.cam as never).side !== rest) flips++;
      expect(v._actorDrawable(a)).toBe(rest);
    }
    expect(flips).toBeGreaterThan(0);
    spy.mockRestore();
  });
});

describe('os quadros em volta da Cuca 3D (view3d.js)', () => {
  /** As três malhas de quadros de mentira: `shown`, o que vai na tela de quem anda; `props`, os objetos. */
  function boards(v: View, extra: object = {}) {
    const shown: Quadro[] = [], props: Quadro[] = [], none = () => undefined;
    const pages = (add: (q: Quadro) => void) => ({ begin: none, end: () => 0, show: add, add, setUnder: none, painted: 0, cosP: v.cam.cosP });
    Object.assign(v, { boards: pages((q) => shown.push(q)), staticBoards: pages((q) => props.push(q)), overlayBoards: pages(none), dpr3: 1, props3d: [], _behind: { any: false, light: false }, ...extra });
    return { shown, props };
  }
  const box = { x0: -50, y0: -50, x1: 50, y1: 20 };

  it('ela não vai também em quadro; os objetos da Toca vão, de pé no chão', () => {
    const v = view(), none = () => undefined;
    const { shown, props } = boards(v, {
      props3d: [{ key: 'fogueira', x: 0, y: 0, plane: null, push: 0, fade: null, d: { kind: 'fogueira' }, fl: { box: () => box, paint: none } }],
    });
    const drawn = { seen: true, bounds: box, fp: box, draw: none };
    v._updateBoards([{ actor: cuca(POSES.parada), ...drawn }, { actor: { ...cuca(POSES.parada, 'capivara'), type: 'capivara' }, ...drawn }], 0);
    expect(shown.map((q) => q.key)).toEqual(['bcapivara']);
    expect(props.map((p) => [p.key, p.ground])).toEqual([['fogueira', true]]);
  });

  it('a fumaça de virar envolve ela de qualquer lado: metade atrás, metade na frente, cada uma no quadro dela', () => {
    const at = { x: 1000, y: 600 };
    for (const deg of [0, 90, 180, 270]) {
      const v = view(deg), t = v.cam.toCamera, h = Math.hypot(t.x, t.y);
      const all = () => ({ actors: new Map(), last: 5000, _onScreen: () => () => true });
      Object.assign(v, all(), { _smokes: [{ ...at, z: 0, at: 4880, seed: 0.3 }, { x: 4000, y: 600, z: 0, at: 4700, seed: 0.6 }] });
      const list = v._drawables();
      expect(list).toHaveLength(4);
      // (quanto o meio da pegada de cada metade está do lado da câmera, a partir do lugar da fumaça, e quanto sai para o lado)
      const off = list.slice(0, 2).map(({ fp }) => [(fp!.x0 + fp!.x1) / 2 - at.x, (fp!.y0 + fp!.y1) / 2 - at.y]);
      const [back, front] = off.map(([x, y]) => (x * t.x + y * t.y) / h), aside = off.map(([x, y]) => (x * t.y - y * t.x) / h);
      expect(back, `${deg}°`).toBeLessThan(-50);
      expect(front, `${deg}°`).toBeGreaterThan(100);
      for (const s of aside) expect(Math.abs(s), `${deg}°`).toBeLessThan(1e-6);
      // cada metade de cada fumaça no quadro dela, o mesmo enquanto dura (a tela dele não troca de dona no meio)
      const { shown } = boards(v);
      v._updateBoards(list, 0);
      const keys = shown.map((q) => q.key);
      expect(new Set(keys).size).toBe(4);
      Object.assign(v, { last: 5100 });
      shown.length = 0;
      v._updateBoards(v._drawables(), 0);
      expect(shown.map((q) => q.key)).toEqual(keys);
    }
  });

  /** Os quadros de verdade (quadro3d.js), numa tela de mentira: o que interessa é a ordem em que cada malha é pintada. */
  function real(v: View) {
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => new Proxy({}, { get: () => () => undefined, set: () => true }) }) });
    const camera3 = new THREE.OrthographicCamera(-500, 500, 500, -500, 1, 5000), t = v.cam.toCamera, h = Math.hypot(t.x, t.y);
    camera3.position.set((t.x / h) * 866, 500, (t.y / h) * 866);
    camera3.lookAt(0, 0, 0);
    const B = new Boards(v.scene), SB = new StaticBoards(v.scene, 4096, {}), OB = new StaticBoards(v.scene, 4096, { order: [10, 32], always: true });
    Object.assign(v, { camera3, boards: B, staticBoards: SB, overlayBoards: OB, dpr3: 1, props3d: [], actors: new Map(), last: 5000, _onScreen: () => () => true });
    return { B, SB, OB };
  }
  /** Em que vez a malha é pintada, como o three ordena: os opacos, depois os transparentes; em cada lista, pela ordem. */
  const turn = (m: Drawable) => ((m.material as { transparent: boolean }).transparent ? 1000 : 0) + m.renderOrder;
  const soft = (q: { meshes: Drawable[] }) => turn(q.meshes[1]);

  it('o que é macio (a fumaça da frente, a beirada, as luzes) é pintado depois dela; aparecendo ou sumindo, a fumaça de trás vem antes', () => {
    for (const deg of [0, 180]) {
      const v = view(deg), a = cuca(POSES.parada), { B, SB, OB } = real(v), at = a.creature.pos;
      Object.assign(v, { _smokes: [{ x: at.x, y: at.y, z: 0, at: 4880, seed: 0.3 }] });
      const frame = () => {
        const smokes = v._drawables().map((s) => ({ ...s, draw: () => undefined })), list = [...on(a), ...smokes];
        v._updateBichos(list);
        v._updateBoards(list, 0);
        const her = v.bichos.get(a.id)!, [back, front] = ['smoke0', 'smoke1'].map((k) => B.list.get(k)!);
        return { her: turn(her.mesh), deep: turn(her.depthMesh), back, front };
      };
      let f = frame();
      expect(v.bichos.get(a.id)!.fade).toBe(1);
      // (o miolo dos quadros mistura a beirada com o chão, que precisa estar pintado, e vem antes de tudo o que é macio)
      for (const q of [f.back, f.front, SB, OB]) {
        expect(turn(q.meshes[0]), `${deg}°`).toBeGreaterThan(ORDER.back);
        expect(turn(q.meshes[0]), `${deg}°`).toBeLessThan(ORDER.under);
      }
      // (inteira, a fundura dela já esconde o que está atrás: tudo o que é macio vem depois)
      for (const [k, q] of Object.entries({ back: f.back, front: f.front, objetos: SB, luzes: OB })) expect(soft(q), `${deg}°, ${k}`).toBeGreaterThan(f.deep);
      a.creature.action('die', a.creature.yaw);
      step(a.creature, 0.5);
      f = frame();
      expect(v.bichos.get(a.id)!.fade).toBeLessThan(1);
      expect(soft(f.back), `${deg}°: a de trás aparece através dela`).toBeLessThan(f.her);
      expect(soft(f.back)).toBeGreaterThan(turn(f.back.meshes[0]));
      for (const [k, q] of Object.entries({ front: f.front, objetos: SB, luzes: OB })) expect(soft(q), `${deg}°, sumindo, ${k}`).toBeGreaterThan(f.deep);
      // (sem ela, a fumaça volta para o lugar de sempre)
      v._updateBichos([]);
      v._updateBoards(v._drawables().map((s) => ({ ...s, draw: () => undefined })), 0);
      expect(soft(f.back)).toBeGreaterThan(1000);
      vi.unstubAllGlobals();
    }
  });

  it('sumindo na frente de uma luz (quem sobe de nível atrás dela), a luz vem antes e aparece através dela', () => {
    for (const deg of [0, 180]) {
      const v = view(deg), a = cuca(POSES.parada), { OB } = real(v), t = v.cam.toCamera, h = Math.hypot(t.x, t.y), at = a.creature.pos;
      /** Um jogador a `d` cm dela, para o lado da câmera (menos: atrás), com a luz do que `fx` disser. */
      const hero = (d: number, fx: object, aside = 0): Actor => ({ id: 'eu', ch: { pos: { x: at.x + (t.x * d - t.y * aside) / h, y: at.y + (t.y * d + t.x * aside) / h } }, ...fx });
      const p = v.cam.p({ ...at, z: 0 }), body = { x0: p.x - 60, y0: p.y - 200, x1: p.x + 60, y1: p.y + 20 };
      /** A luz é pintada antes dela? */
      const under = (o: Actor) => {
        const list = [{ actor: a, seen: true, bounds: body }, { actor: o, seen: true }];
        v._updateBichos(list);
        v._updateBoards(list, 0);
        return soft(OB) < turn(v.bichos.get(a.id)!.mesh);
      };
      const up = { levelFx: {} };
      // (inteira, a ordem é a de sempre: ela esconde quem está atrás)
      expect(under(hero(-90, up)), `${deg}°`).toBe(false);
      a.creature.action('die', a.creature.yaw);
      step(a.creature, 0.5);
      expect(under(hero(-90, up)), `${deg}°: a luz atrás`).toBe(true);
      expect(under(hero(-90, { consumeFx: {} })), `${deg}°: a garrafada atrás`).toBe(true);
      expect(under(hero(90, up)), `${deg}°: a luz na frente`).toBe(false);
      expect(under(hero(-90, {})), `${deg}°: ninguém brilhando`).toBe(false);
      expect(under(hero(-90, up, 900)), `${deg}°: a luz longe, do lado`).toBe(false);
      // (outra que também some, longe da luz e depois dela na lista, não apaga a conta da primeira)
      const far = cuca(POSES.parada, 'outra');
      far.creature.pos.x += 4000;
      far.creature.action('die', 0);
      step(far.creature, 0.5);
      v._updateBichos([{ actor: a, seen: true, bounds: body }, { actor: hero(-90, up), seen: true }, { actor: far, seen: true, bounds: { x0: 9e3, y0: 0, x1: 9100, y1: 100 } }]);
      expect(v._behind, `${deg}°`).toEqual({ any: true, light: true });
      vi.unstubAllGlobals();
    }
  });
});
