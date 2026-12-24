// O teste 3D (prototipos/pindorama-3d/, da [arte]), etapa 3, a prévia (23/12): a Cuca em 3D (bicho3d.js). O desenho
// 2.5D dela (cuca.js) roda inteiro com uma câmera que grava cada ponto junto com o ponto 3D de onde veio; cada volume
// vira um casco 3D, cada braço um tubo, a colher um tubo com contorno, e os olhos e a boca adesivos colados no volume
// onde o 2.5D pinta. Sem mexer no cuca.js: fora da gravação, o 2.5D pinta igual.

import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Bicho3D, captureCreature, installCapture, parseColor, summarize, withRestSide } from '../prototipos/pindorama-3d/js/bicho3d.js';
import type { CaptureFrame, CaptureItem } from '../prototipos/pindorama-3d/js/bicho3d.js';

type Vec = { x: number; y: number; z: number };
type Rig = { side: number; hf: Vec; s: Vec };
type Cuca = {
  pos: Vec;
  yaw: number;
  seed: number;
  time: number;
  size: number;
  groundZ: number;
  __parts?: unknown;
  update: (dt: number, near: { hero: { x: number; y: number } } | null) => void;
  setCauldron: (c: { x: number; y: number; r?: number } | null) => void;
  moveTo: (x: number, y: number, yaw: number, durationMs: number) => void;
  cauldron?: { x: number; y: number; r: number } | null;
  action: (kind: string, yaw?: number) => void;
  faintNow: () => void;
  setBoss: (on: boolean) => void;
  parts: (cam: unknown) => { paint?: (ctx: unknown, flash: number) => void };
  _rig: (cam?: unknown) => Rig;
};
type Cam = { zoom: number; toCamera: Vec };
type World = { PD: unknown; create: (yaw: number) => Cuca; Camera: new () => Cam; paint: Record<string, unknown> };

/** Um caminho de mentira (o Path2D do navegador): aceita qualquer traço. */
class FakePath {
  constructor() {
    return new Proxy(this, { get: (target, prop) => (prop in target ? (target as Record<string | symbol, unknown>)[prop] : () => undefined) });
  }
}

/** O 2.5D numa caixa de areia (cada chamada, um novo: a gravação instalada num não vaza para o outro). */
function loadPD(): World {
  const sandbox: { window: { PD?: Record<string, unknown> }; Path2D: typeof FakePath } = { window: {}, Path2D: FakePath };
  for (const file of ['core/math.js', 'core/iso.js', 'core/shapes.js', 'creatures/creature.js', 'creatures/cuca.js']) {
    runInNewContext(readFileSync(new URL(`../prototipos/pindorama-25d/js/${file}`, import.meta.url), 'utf8'), sandbox);
  }
  const PD = sandbox.window.PD as Record<string, unknown>;
  const C = PD.creatures as { create: (type: string, x: number, y: number, yaw: number) => Cuca; paint: Record<string, unknown> };
  return {
    PD,
    Camera: PD.IsoCamera as new () => Cam,
    paint: C.paint,
    create: (yaw) => {
      const t = C.create('cuca', 0, 0, yaw);
      t.seed = 0.37;
      t.time = 0.2;
      return t;
    },
  };
}

const DEG = Math.PI / 180;
const HERO_FAR = { hero: { x: 5000, y: 5000 } };
function step(t: Cuca, secs: number): void {
  for (let s = 0; s < secs - 1e-9; s += 1 / 60) t.update(1 / 60, HERO_FAR);
}
const POSES: Record<string, (c: Cuca) => void> = {
  parada: (c) => step(c, 0.7),
  mexendo: (c) => {
    c.setCauldron({ x: Math.cos(c.yaw) * 114, y: Math.sin(c.yaw) * 114, r: 70 });
    step(c, 1.5);
  },
  aviso: (c) => {
    step(c, 0.5);
    c.action('windup', c.yaw);
    step(c, 0.5);
  },
  cantando: (c) => {
    step(c, 0.5);
    c.action('song', c.yaw);
    step(c, 0.8);
  },
  caida: (c) => {
    c.faintNow();
    step(c, 3);
  },
  chefe: (c) => {
    c.setBoss(true);
    step(c, 1);
  },
};
const mats = () => ({ toon: new THREE.MeshBasicMaterial(), ink: new THREE.MeshBasicMaterial() });
const near = (c: [number, number, number, number] | readonly number[], hex: [number, number, number]) =>
  Math.abs(c[0] - hex[0]) < 2 && Math.abs(c[1] - hex[1]) < 2 && Math.abs(c[2] - hex[2]) < 2;
const EYE: [number, number, number] = [0xf3, 0xc8, 0x3a];

/** Um canvas de mentira que anota cada chamada e cada cor (para comparar duas pinturas). */
function recordingCtx(): { ctx: unknown; log: string[] } {
  const log: string[] = [];
  const state: Record<string | symbol, unknown> = { globalAlpha: 1 };
  const gradient = { addColorStop: () => undefined };
  const r = (v: unknown) => (typeof v === 'number' ? v.toFixed(3) : String(v));
  const ctx = new Proxy(state, {
    get(target, prop) {
      if (prop in target) return target[prop];
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient') return () => gradient;
      return (...args: unknown[]) => {
        log.push(`${String(prop)}(${args.map(r).join(',')})`);
      };
    },
    set(target, prop, value) {
      target[prop] = value;
      log.push(`${String(prop)}=${r(value)}`);
      return true;
    },
  });
  return { ctx, log };
}

describe('a gravação do desenho da Cuca', () => {
  it('entende o desenho inteiro, em todas as poses e de todos os lados (nada fica sem par)', () => {
    const W = loadPD();
    for (const [name, set] of Object.entries(POSES)) {
      for (const yaw of [0, 135, 250]) {
        const c = W.create(yaw * DEG);
        set(c);
        const fr = captureCreature(W.PD, c);
        const n = summarize(fr);
        expect(fr.miss, `${name} ${yaw}°`).toBe(0);
        // os volumes (a saia, o vestido, o xale, a cabeça, o queixo, os olhos, o coque, os pés, as mãos...) e os 4 tubos
        // dos braços; a colher, um tubo com contorno
        expect(n.vol, `${name} ${yaw}°`).toBeGreaterThanOrEqual(12);
        expect(n.limb, `${name} ${yaw}°`).toBe(4);
        expect(n.tube, `${name} ${yaw}°`).toBeGreaterThanOrEqual(1);
        // e os detalhes pintados dentro dos volumes (o avental, a boca, as escamas, os olhos)
        expect((n['ell@'] || 0) + (n['poly@'] || 0) + (n['line@'] || 0), `${name} ${yaw}°`).toBeGreaterThan(10);
      }
    }
  });

  it('os dois olhos ficam no rosto, de qualquer lado: a câmera que grava olha a cara dela', () => {
    const W = loadPD();
    for (const yaw of [0, 90, 180, 270]) {
      const c = W.create(yaw * DEG);
      POSES.parada(c);
      const fr = captureCreature(W.PD, c);
      const eyes = fr.items.filter((it) => it.kind === 'ell' && it.owner >= 0 && near(it.col, EYE));
      expect(eyes.length, `${yaw}°`).toBe(2);
      // cada olho no seu calombo (dois volumes diferentes), e longe um do outro
      expect(new Set(eyes.map((e) => (e as { owner: number }).owner)).size).toBe(2);
      const [a, b] = eyes.map((e) => (e as { c: Vec }).c);
      expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)).toBeGreaterThan(5);
      // a linha da boca (tinta escura) pintada no volume da cabeça
      const dark = fr.items.filter((it) => it.kind === 'line' && it.owner >= 0 && (it.col[0] + it.col[1] + it.col[2]) / 3 < 50);
      expect(dark.length).toBeGreaterThan(0);
    }
  });

  it('com a câmera do jogo, grava o que o 2.5D mostraria daquele ângulo (de costas: sem o avental, com o remendo)', () => {
    const W = loadPD();
    const view = new W.Camera().toCamera; // a câmera de sempre: olha do sudeste
    const PATCH = '#7a2e3a', APRON = '#cdbd8c', EYE_HEX = '#f3c83a';
    const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16)) as [number, number, number];
    const captured = (fr: CaptureFrame, hex: string) => fr.items.filter((it) => it.kind !== 'vol' && it.kind !== 'limb' && near(it.col, rgb(hex))).length;
    // o que o 2.5D pinta com a mesma câmera: quantas vezes preenche com a cor
    const painted = (c: Cuca, hex: string) => {
      const { ctx, log } = recordingCtx();
      const p = c.parts(new W.Camera());
      if (p.paint) p.paint(ctx, 0);
      let fill = '', n = 0;
      for (const l of log) {
        if (l.startsWith('fillStyle=')) fill = l.slice(10);
        else if ((l.startsWith('fill(') || l.startsWith('fillRect(')) && fill === hex) n++;
      }
      return n;
    };
    // de costas para a câmera (olhando o noroeste, e o herói longe lá no noroeste: ela vira a cabeça para ele)
    const back = W.create(225 * DEG);
    for (let s = 0; s < 0.7; s += 1 / 60) back.update(1 / 60, { hero: { x: -5000, y: -5000 } });
    const fb = captureCreature(W.PD, back, view);
    expect(fb.miss).toBe(0);
    expect(captured(fb, APRON)).toBe(0);
    expect(captured(fb, PATCH)).toBeGreaterThan(0);
    // (os olhos ficam em cima da cabeça, como os de um jacaré: de cima, aparecem até de costas, como no 2.5D)
    expect(captured(fb, EYE_HEX)).toBe(painted(back, EYE_HEX));
    // de frente: os dois olhos e o avental
    const front = W.create(45 * DEG);
    POSES.parada(front);
    const ff = captureCreature(W.PD, front, view);
    expect(ff.miss).toBe(0);
    expect(captured(ff, EYE_HEX)).toBe(2);
    expect(captured(ff, APRON)).toBeGreaterThan(0);
    expect(painted(front, APRON)).toBeGreaterThan(0);
    // (a câmera que gravou olhava de onde a do jogo olha)
    expect(ff.view!.x).toBeCloseTo(view.x, 6);
    expect(ff.view!.z).toBeCloseTo(view.z, 6);
  });

  it('a mão da colher é a que o 2.5D escolhe na câmera de sempre (girar a câmera 3D não troca a colher de mão)', () => {
    const W = loadPD();
    const rest = new W.Camera().toCamera;
    const sides = new Set<number>();
    for (const yaw of [0, 60, 120, 180, 240, 300]) {
      const c = W.create(yaw * DEG);
      POSES.mexendo(c);
      const own = c._rig;
      const seen: { to: Vec; side: number }[] = [];
      c._rig = function (this: Cuca, cm?: unknown) {
        const R = own.call(this, cm);
        seen.push({ to: { ...(cm as Cam).toCamera }, side: R.side });
        return R;
      };
      captureCreature(W.PD, c);
      const ref = own.call(c, new W.Camera());
      expect(seen.length).toBeGreaterThan(0);
      for (const s of seen) {
        expect(s.to.x).toBeCloseTo(rest.x, 9);
        expect(s.to.y).toBeCloseTo(rest.y, 9);
        expect(s.to.z).toBeCloseTo(rest.z, 9);
        expect(s.side).toBe(ref.side);
      }
      sides.add(ref.side);
    }
    // (de algum lado ela segura com a direita, de outro com a esquerda: o teste não passa à toa)
    expect(sides.size).toBe(2);
  });

  it('o desenho 2.5D que vai junto com a malha (contorno, sombras) põe a colher na mesma mão, com a câmera girada', () => {
    const W = loadPD();
    const rest = new W.Camera().toCamera;
    let flipped = 0;
    for (const yaw of [0, 60, 120, 180, 240, 300]) {
      const c = W.create(yaw * DEG);
      POSES.mexendo(c);
      // a câmera girada 180°: olha do outro lado
      const turned = new W.Camera();
      turned.toCamera = { x: -rest.x, y: -rest.y, z: rest.z };
      const ref = c._rig(new W.Camera()).side;
      if (c._rig(turned).side !== ref) flipped++;
      const seen: Vec[] = [];
      const R = withRestSide(W.PD, c, () => {
        // (o resto do desenho segue a câmera girada: só o _rig vê a de sempre)
        c.parts(turned);
        return c._rig(turned);
      });
      expect(R.side, `${yaw}°`).toBe(ref);
      const own = c._rig;
      c._rig = function (this: Cuca, cm?: unknown) {
        seen.push({ ...(cm as Cam).toCamera });
        return own.call(this, cm);
      };
      const spy = c._rig;
      withRestSide(W.PD, c, () => c.parts(turned));
      expect(seen.length).toBeGreaterThan(0);
      for (const v of seen) expect([v.x, v.y, v.z].map((n) => +n.toFixed(9))).toEqual([rest.x, rest.y, rest.z].map((n) => +n.toFixed(9)));
      // devolve o _rig de antes (o próprio, se tinha; nenhum, se não tinha)
      expect(c._rig).toBe(spy);
      delete (c as Partial<Cuca>)._rig;
      withRestSide(W.PD, c, () => c.parts(turned));
      expect(Object.prototype.hasOwnProperty.call(c, '_rig')).toBe(false);
      expect(turned.toCamera.x).toBeCloseTo(-rest.x, 9);
    }
    // (sem o embrulho, girar troca a colher de mão em algum lado: o teste não passa à toa)
    expect(flipped).toBeGreaterThan(0);
  });

  it('as dobras pintadas dentro de um volume não pulam de profundidade entre pontos vizinhos (sem zigue-zague)', () => {
    const W = loadPD();
    const view = new W.Camera().toCamera;
    // (a linha de visão e a tela, nas coordenadas do jogo)
    const l = Math.hypot(view.x, view.y, view.z);
    const V = [view.x / l, view.y / l, view.z / l];
    const e = Math.hypot(V[0], V[1]);
    const E1 = [-V[1] / e, V[0] / e, 0];
    const E2 = [V[1] * E1[2] - V[2] * E1[1], V[2] * E1[0] - V[0] * E1[2], V[0] * E1[1] - V[1] * E1[0]];
    let segs = 0, jumps = 0, worst = 0;
    for (const yaw of [0, 45, 90, 135, 180, 225, 270, 315]) {
      const c = W.create(yaw * DEG);
      POSES.parada(c);
      const fr = captureCreature(W.PD, c, view);
      for (const it of fr.items) {
        if (it.kind !== 'line' || it.owner < 0) continue;
        for (let i = 1; i < it.pts.length; i++) {
          const a = it.pts[i - 1], b = it.pts[i];
          const d = [b.x - a.x, b.y - a.y, b.z - a.z];
          const ds = Math.hypot(d[0] * E1[0] + d[1] * E1[1] + d[2] * E1[2], d[0] * E2[0] + d[1] * E2[1] + d[2] * E2[2]);
          const dd = Math.abs(d[0] * V[0] + d[1] * V[1] + d[2] * V[2]);
          // (numa casca lisa, a profundidade muda no máximo uma vez e meia o passo na tela, mais 1 cm)
          const over = dd - (1.5 * ds + 1);
          segs++;
          if (over > 0) jumps++;
          worst = Math.max(worst, over);
        }
      }
    }
    expect(segs).toBeGreaterThan(300);
    // (antes da revisão de 23/12, o ponto do meio da curva pegava a fundura de outra dobra: 12% dos passos pulavam, até
    // 22 cm; hoje, 4%, até 3 cm)
    expect(worst).toBeLessThan(6);
    expect(jumps / segs).toBeLessThan(0.07);
  });

  it('não muda nada da Cuca (a pose só é lida; o que o view3d guarda para a sombra no fogo fica o de antes)', () => {
    const W = loadPD();
    const c = W.create(30 * DEG);
    POSES.mexendo(c);
    const marker = { groups: [] };
    c.__parts = marker;
    const snap = () => JSON.stringify({ pos: c.pos, yaw: c.yaw, time: c.time, size: c.size, groundZ: c.groundZ });
    const before = snap();
    captureCreature(W.PD, c);
    expect(c.__parts).toBe(marker);
    expect(Object.prototype.hasOwnProperty.call(c, '_rig')).toBe(false);
    expect(snap()).toBe(before);
  });

  it('fora da gravação, o 2.5D pinta igualzinho (com a gravação instalada e depois de gravar)', () => {
    const W = loadPD();
    const paintOnce = (c: Cuca) => {
      const cam = new W.Camera();
      cam.zoom = 1.3;
      const { ctx, log } = recordingCtx();
      const p = c.parts(cam);
      if (p.paint) p.paint(ctx, 0);
      return log;
    };
    const a = W.create(40 * DEG);
    POSES.mexendo(a);
    const before = paintOnce(a);
    installCapture(W.PD);
    captureCreature(W.PD, a);
    const after = paintOnce(a);
    expect(after.length).toBeGreaterThan(200);
    expect(after).toEqual(before);
  });

  it('um erro no meio da gravação não deixa a gravação ligada (o 2.5D volta a pintar)', () => {
    const W = loadPD();
    const c = W.create(0);
    POSES.parada(c);
    const broken = Object.create(c) as Cuca;
    broken.parts = () => {
      throw new Error('desenho quebrado');
    };
    expect(() => captureCreature(W.PD, broken)).toThrow('desenho quebrado');
    const cam = new W.Camera();
    const { ctx, log } = recordingCtx();
    const p = c.parts(cam);
    if (p.paint) p.paint(ctx, 0);
    expect(log.filter((l) => l.startsWith('fill(')).length).toBeGreaterThan(20);
  });

  it('se uma parte não aceita a troca do desenho, ou o desenho dela dá erro, a gravação desliga e o 2.5D pinta igual', () => {
    const W = loadPD();
    type Parts = { paint?: (ctx: unknown, flash: number) => void; groups?: { paint: unknown }[] };
    const fills = (c: Cuca) => {
      const { ctx, log } = recordingCtx();
      const p = c.parts(new W.Camera());
      if (p.paint) p.paint(ctx, 0);
      return log.filter((l) => l.startsWith('fill(')).length;
    };
    const c = W.create(30 * DEG);
    POSES.parada(c);
    const before = fills(c);
    expect(before).toBeGreaterThan(20);
    // a parte congelada: grava assim mesmo (as peças dela ficam sem parte, -1) e devolve o `_rig`
    const frozen = Object.create(c) as Cuca;
    frozen.parts = function (cam: unknown) {
      const p = c.parts.call(this, cam) as Parts;
      Object.freeze(p.groups![1]);
      return p;
    };
    const fr = captureCreature(W.PD, frozen, new W.Camera().toCamera);
    expect(fr.items.length).toBeGreaterThan(20);
    expect(fr.items.some((it) => it.group === 1)).toBe(false);
    expect(fr.items.some((it) => it.group === -1)).toBe(true);
    expect(Object.prototype.hasOwnProperty.call(frozen, '_rig')).toBe(false);
    expect(fills(c)).toBe(before);
    // com a câmera do outro lado da colher, a parte congelada é o braço de lá, que fica do lado de cá: sem saber quais
    // peças são dele, a ordem entre as partes não vale (só a mesma parte empurra, e ele é teto), e nada passa por cima
    // dele (na verificação da revisão final, a franja o atravessava até 21 cm)
    const c0 = W.create(0);
    POSES.parada(c0);
    const frozen0 = Object.create(c0) as Cuca;
    frozen0.parts = function (cam: unknown) {
      const p = c0.parts.call(this, cam) as Parts;
      Object.freeze(p.groups![1]);
      return p;
    };
    const back = turnedView(W, 180);
    const ok = captureCreature(W.PD, c0, back), fz = captureCreature(W.PD, frozen0, back);
    expect(ok.nearPart, 'a colher na mão do outro lado').toBe(1);
    expect(fz.nearPart).toBe(-1);
    expect(fz.restOrder).toBe(false);
    expect(fz.items.map((it) => it.kind)).toEqual(ok.items.map((it) => it.kind));
    const over = overArm(fz, viewAxes(back).V, (id) => (ok.items[id] as { group: number }).group === 1);
    expect(over.bad.slice(0, 6)).toEqual([]);
    expect(over.checked, 'pontos atrás do braço').toBeGreaterThan(20);
    // o desenho de uma parte dá erro: o erro sai e cada parte volta com o desenho que tinha
    const seen: { p: Parts | null } = { p: null };
    const boom = () => {
      throw new Error('parte quebrada');
    };
    const broken = Object.create(c) as Cuca;
    broken.parts = function (cam: unknown) {
      const p = c.parts.call(this, cam) as Parts;
      p.groups![2].paint = boom;
      seen.p = p;
      return p;
    };
    expect(() => captureCreature(W.PD, broken, new W.Camera().toCamera)).toThrow('parte quebrada');
    expect(seen.p!.groups![2].paint).toBe(boom);
    expect(Object.prototype.hasOwnProperty.call(broken, '_rig')).toBe(false);
    expect(fills(c)).toBe(before);
  });
});

/**
 * Com a câmera do outro lado da colher: os pontos das peças soltas que não são do braço de lá (`arm`, pelo índice da
 * peça) e ficam atrás dele, conferidos (`checked`), e os que o empurrão passou para a frente dele (mais de 0,5 mm).
 */
function overArm(fr: CaptureFrame, V: number[], arm: (id: number) => boolean) {
  const b = new Bicho3D(mats()), b0 = new Bicho3D(mats());
  inside(b0)._overPaint = () => {};
  const spans = spySpans(b, '_free'), spans0 = spySpans(b0, '_free');
  b.update(fr, 0.88);
  b0.update(fr, 0.88);
  const { P, I } = inside(b).out, P0 = inside(b0).out.P;
  const owners = [...inside(b).owners.values()].filter((o) => arm(o.id));
  let checked = 0;
  const bad: string[] = [];
  spans.forEach((sp, si) => {
    if (arm(fr.items.indexOf(sp.it))) return;
    for (let q = 0; q < sp.v1 - sp.v0; q++) {
      const v = sp.v0 + q, w = spans0[si].v0 + q;
      const p = [P0[w * 3], P0[w * 3 + 1], P0[w * 3 + 2]];
      const s = (P[v * 3] - p[0]) * V[0] + (P[v * 3 + 1] - p[1]) * V[1] + (P[v * 3 + 2] - p[2]) * V[2];
      for (const o of owners) {
        const t = rayFront(P, I, o.iS, o.iE, p, V);
        if (t === null || t <= 0) continue;
        checked++;
        if (s > t + 0.05) bad.push(`${hexOf('col' in sp.it ? sp.it.col : [0, 0, 0])} passou ${(s - t).toFixed(1)} cm do braço`);
        break;
      }
    }
  });
  return { checked, bad };
}

/** Os triângulos da malha (posições na ordem dos índices) e as normais de cada ponto. */
function meshOf(b: InstanceType<typeof Bicho3D>) {
  const g = b.mesh.geometry as { attributes: Record<string, { array: ArrayLike<number> }>; index: { array: ArrayLike<number> }; drawRange: { count: number } };
  return { P: g.attributes.position.array, N: g.attributes.normal.array, I: g.index.array, count: g.drawRange.count };
}

/** O que o Bicho3D guarda por dentro durante o quadro (os testes da revisão de 23/12 olham a malha antes de subir). */
type Owner = { id: number; vS: number; vE: number; iS: number; iE: number; c0: number[]; ell: unknown };
type Inside = {
  out: { P: Float32Array; N: Float32Array; I: Uint32Array; n: number; ni: number };
  owners: Map<number, Owner>;
  slots: { last: unknown; shapes: unknown[] }[];
  _planes: (o: Owner) => Float32Array;
} & Record<string, unknown>;
const inside = (b: InstanceType<typeof Bicho3D>) => b as unknown as Inside;
type Span = { it: CaptureItem; o: Owner | null; v0: number; v1: number; i0: number; i1: number };
/** Anota o pedaço da malha (pontos e triângulos) que cada adesivo (`_decal`) ou peça solta (`_free`) fez. */
function spySpans(b: InstanceType<typeof Bicho3D>, method: '_decal' | '_free'): Span[] {
  const I = inside(b);
  const spans: Span[] = [];
  const own = (I[method] as (...a: unknown[]) => void).bind(b);
  I[method] = (...args: unknown[]) => {
    const it = args[args.length - 1] as CaptureItem;
    const o = args.length > 1 ? (args[0] as Owner) : null;
    const v0 = I.out.n, i0 = I.out.ni;
    own(...args);
    spans.push({ it, o, v0, v1: I.out.n, i0, i1: I.out.ni });
  };
  return spans;
}
/** A linha de visão (V, para a câmera) e a tela de quem olha de `view`, em coordenadas do three. */
function viewAxes(view: Vec) {
  const l = Math.hypot(view.x, view.y, view.z);
  const V = [view.x / l, view.z / l, view.y / l];
  const e = Math.hypot(V[2], V[0]);
  const E1 = [-V[2] / e, 0, V[0] / e];
  const E2 = [E1[1] * V[2] - E1[2] * V[1], E1[2] * V[0] - E1[0] * V[2], E1[0] * V[1] - E1[1] * V[0]];
  return {
    V,
    scr: (x: number, y: number, z: number): [number, number] => [x * E1[0] + y * E1[1] + z * E1[2], x * E2[0] + y * E2[1] + z * E2[2]],
  };
}
/** De onde a câmera do jogo olha girada `deg` graus em volta da Cuca (os botões de girar do teste 3D). */
function turnedView(W: World, deg: number): Vec {
  const t = new W.Camera().toCamera;
  const c = Math.cos(deg * DEG), s = Math.sin(deg * DEG);
  return { x: t.x * c + t.y * s, y: -t.x * s + t.y * c, z: t.z };
}
const hexOf = (col: readonly number[]) => '#' + col.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
const segDist = (q: number[], a: number[], b: number[]) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy;
  const t = L > 1e-12 ? Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / L)) : 0;
  return Math.hypot(q[0] - a[0] - dx * t, q[1] - a[1] - dy * t);
};
const pathDist = (q: number[], pts: number[][], closed: boolean) => {
  let d = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) d = Math.min(d, segDist(q, pts[i], pts[i + 1]));
  if (closed && pts.length > 2) d = Math.min(d, segDist(q, pts[pts.length - 1], pts[0]));
  return d;
};
const inPolygon = (q: number[], pts: number[][]) => {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if (a[1] > q[1] !== b[1] > q[1] && q[0] < ((b[0] - a[0]) * (q[1] - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
};
/** O furo mais para a câmera da reta q + s·V nos triângulos [i0, i1) da malha (o maior s), ou null. */
function rayFront(P: ArrayLike<number>, I: ArrayLike<number>, i0: number, i1: number, q: number[], V: number[]): number | null {
  let best: number | null = null;
  for (let f = i0; f < i1; f += 3) {
    const a = I[f] * 3, b = I[f + 1] * 3, d = I[f + 2] * 3;
    const e1 = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], e2 = [P[d] - P[a], P[d + 1] - P[a + 1], P[d + 2] - P[a + 2]];
    const p = [V[1] * e2[2] - V[2] * e2[1], V[2] * e2[0] - V[0] * e2[2], V[0] * e2[1] - V[1] * e2[0]];
    const det = e1[0] * p[0] + e1[1] * p[1] + e1[2] * p[2];
    if (Math.abs(det) < 1e-12) continue;
    const t0 = [q[0] - P[a], q[1] - P[a + 1], q[2] - P[a + 2]];
    const u = (t0[0] * p[0] + t0[1] * p[1] + t0[2] * p[2]) / det;
    if (u < 0 || u > 1) continue;
    const w = [t0[1] * e1[2] - t0[2] * e1[1], t0[2] * e1[0] - t0[0] * e1[2], t0[0] * e1[1] - t0[1] * e1[0]];
    const v = (V[0] * w[0] + V[1] * w[1] + V[2] * w[2]) / det;
    if (v < 0 || u + v > 1) continue;
    const t = (e2[0] * w[0] + e2[1] * w[1] + e2[2] * w[2]) / det;
    if (best === null || t > best) best = t;
  }
  return best;
}
/** Quantos triângulos dos cascos do quadro estão do avesso (a frente virada para o meio do volume). */
function invertedFaces(b: InstanceType<typeof Bicho3D>): number {
  const { out, owners } = inside(b);
  const P = out.P, I = out.I;
  let inv = 0;
  for (const o of owners.values()) {
    if (o.ell) continue;
    let mx = 0, my = 0, mz = 0;
    for (let v = o.vS; v < o.vE; v++) {
      mx += P[v * 3];
      my += P[v * 3 + 1];
      mz += P[v * 3 + 2];
    }
    const k = o.vE - o.vS;
    mx /= k;
    my /= k;
    mz /= k;
    for (let f = o.iS; f < o.iE; f += 3) {
      const a = I[f] * 3, bb = I[f + 1] * 3, d = I[f + 2] * 3;
      const e1 = [P[bb] - P[a], P[bb + 1] - P[a + 1], P[bb + 2] - P[a + 2]], e2 = [P[d] - P[a], P[d + 1] - P[a + 1], P[d + 2] - P[a + 2]];
      const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      const l = Math.hypot(n[0], n[1], n[2]);
      if (l < 1e-9) continue;
      const cx = (P[a] + P[bb] + P[d]) / 3 - mx, cy = (P[a + 1] + P[bb + 1] + P[d + 1]) / 3 - my, cz = (P[a + 2] + P[bb + 2] + P[d + 2]) / 3 - mz;
      if ((n[0] * cx + n[1] * cy + n[2] * cz) / l < -0.05) inv++;
    }
  }
  return inv;
}

describe('a Cuca em 3D (a malha)', () => {
  it('monta todas as poses com números de verdade, dentro do orçamento do celular', () => {
    const W = loadPD();
    for (const [name, set] of Object.entries(POSES)) {
      const c = W.create(100 * DEG);
      set(c);
      const b = new Bicho3D(mats());
      b.update(captureCreature(W.PD, c), 0.88);
      const { P, N, I, count } = meshOf(b);
      expect(b.tris, name).toBeGreaterThan(1500);
      // (o orçamento: +25 mil triângulos para a Cuca; a prévia fica bem abaixo)
      expect(b.tris, name).toBeLessThan(9000);
      expect(count).toBe(b.tris * 3);
      for (let i = 0; i < b.verts * 3; i++) {
        expect(Number.isFinite(P[i]) && Number.isFinite(N[i]), `${name}: ponto ${Math.floor(i / 3)}`).toBe(true);
      }
      for (let k = 0; k < count; k++) expect(I[k] < b.verts, name).toBe(true);
    }
  });

  it('a frente de cada triângulo fica para o lado da normal dele (a luz e o contorno de tinta saem certos)', () => {
    const W = loadPD();
    const c = W.create(200 * DEG);
    POSES.mexendo(c);
    const b = new Bicho3D(mats());
    b.update(captureCreature(W.PD, c), 0.88);
    const { P, N, I, count } = meshOf(b);
    let bad = 0, n = 0;
    const v = (i: number) => new THREE.Vector3(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
    for (let k = 0; k < count; k += 3) {
      const a = v(I[k]), bb = v(I[k + 1]), cc = v(I[k + 2]);
      const face = new THREE.Vector3().subVectors(bb, a).cross(new THREE.Vector3().subVectors(cc, a));
      if (face.length() < 1e-6) continue;
      const nn = new THREE.Vector3();
      for (const i of [I[k], I[k + 1], I[k + 2]]) nn.add(new THREE.Vector3(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]).normalize());
      n++;
      if (face.dot(nn) <= 0) bad++;
    }
    expect(n).toBeGreaterThan(1500);
    // (um triângulo ou outro quase de lado, onde a casca do volume dobra; nada que vire do avesso)
    expect(bad / n).toBeLessThan(0.01);
  });

  it('o olho fica colado na casca do calombo (nem enterrado, nem solto no ar)', () => {
    const W = loadPD();
    const c = W.create(300 * DEG);
    POSES.parada(c);
    const fr = captureCreature(W.PD, c);
    const b = new Bicho3D(mats());
    b.update(fr, 0.88);
    const eyes = fr.items.filter((it) => it.kind === 'ell' && it.owner >= 0 && near(it.col, EYE)) as Extract<CaptureItem, { kind: 'ell' | 'ring' }>[];
    expect(eyes.length).toBe(2);
    const [eye, other] = eyes;
    const bump = fr.items[eye.owner] as Extract<CaptureItem, { kind: 'vol' }>;
    // o meio do calombo e o raio dele (uma bola de pontos)
    const m = bump.pts.reduce((s, p) => ({ x: s.x + p.x / bump.pts.length, y: s.y + p.y / bump.pts.length, z: s.z + p.z / bump.pts.length }), { x: 0, y: 0, z: 0 });
    const r = Math.max(...bump.pts.map((p) => Math.hypot(p.x - m.x, p.y - m.y, p.z - m.z)));
    // os pontos da malha com a cor do olho (a íris, sem a sombra): na casca, a menos de 1,5 cm dela
    const g = b.mesh.geometry as { attributes: Record<string, { array: ArrayLike<number> }> };
    const P = g.attributes.position.array, CB = g.attributes.cBase.array;
    let found = 0;
    const dist = (i: number, q: Vec) => Math.hypot(P[i * 3] - q.x, P[i * 3 + 2] - q.y, P[i * 3 + 1] - q.z);
    for (let i = 0; i < b.verts; i++) {
      if (!near([CB[i * 3], CB[i * 3 + 1], CB[i * 3 + 2]], EYE)) continue;
      // (só os pontos deste olho: os mais perto dele que do outro. A malha é do three: x, z do jogo para cima, y)
      if (dist(i, eye.c) > dist(i, other.c)) continue;
      const d = dist(i, m);
      found++;
      expect(Math.abs(d - r), `ponto ${i}`).toBeLessThan(1.5);
    }
    expect(found).toBeGreaterThan(8);
  });

  it('mexendo o caldo, o casco de cada volume quase não é refeito (a forma guardada mais parecida volta)', () => {
    const W = loadPD();
    const c = W.create(30 * DEG);
    POSES.mexendo(c);
    const b = new Bicho3D(mats());
    let most = 0;
    b.update(captureCreature(W.PD, c), 0.88);
    const first = b.rebuilds;
    for (let i = 0; i < 180; i++) {
      c.update(1 / 60, HERO_FAR);
      b.update(captureCreature(W.PD, c), 0.88);
      most = Math.max(most, b.lastRebuilds);
    }
    // o 1º quadro faz todos os cascos de uma vez; depois, no máximo 3 por quadro, e poucos em 3 s
    expect(first).toBeGreaterThan(2);
    expect(most).toBeLessThanOrEqual(3);
    expect(b.rebuilds - first).toBeLessThan(40);
    // os volumes guardados não crescem sem parar
    expect(b.slots.length).toBeLessThan(30);
  });

  it('a saia fica um tronco de cone até a barra (não um ovo: os dois anéis dela não são uma bola)', () => {
    const W = loadPD();
    const c = W.create(0);
    POSES.parada(c);
    const fr = captureCreature(W.PD, c);
    const b = new Bicho3D(mats());
    b.update(fr, 0.88);
    const { P } = meshOf(b);
    // a saia: o volume que vai de perto do chão até a cintura
    const skirt = fr.items.find((it) => it.kind === 'vol' && Math.min(...it.pts.map((p) => p.z)) < 12 && Math.max(...it.pts.map((p) => p.z)) > 60)!;
    expect(skirt).toBeTruthy();
    const pts = (skirt as Extract<CaptureItem, { kind: 'vol' }>).pts;
    const z0 = Math.min(...pts.map((p) => p.z));
    // a largura da barra no 2.5D (os pontos dela) e a da malha 3D na mesma altura
    const span = (list: { x: number; y: number }[]) => Math.max(...list.map((p) => p.x)) - Math.min(...list.map((p) => p.x));
    const hem = pts.filter((p) => p.z < z0 + 3);
    const mesh: { x: number; y: number }[] = [];
    for (let i = 0; i < b.verts; i++) if (P[i * 3 + 1] >= z0 - 0.5 && P[i * 3 + 1] < z0 + 3) mesh.push({ x: P[i * 3], y: P[i * 3 + 2] });
    expect(span(hem)).toBeGreaterThan(40);
    expect(span(mesh)).toBeGreaterThan(0.85 * span(hem));
  });

  it('mexendo o caldo, a colher dentro da boca do caldeirão vai para a frente do quadro dele, sem sair do lugar na tela', () => {
    const W = loadPD();
    for (const yaw of [20, 110, 200, 290]) {
      const c = W.create(yaw * DEG);
      POSES.mexendo(c);
      const cd = (c as unknown as { cauldron: { x: number; y: number; r: number } }).cauldron;
      expect(cd).toBeTruthy();
      const view = new W.Camera().toCamera;
      const fr = captureCreature(W.PD, c, view);
      const plain = new Bicho3D(mats());
      plain.update(fr, 0.88);
      const pulled = new Bicho3D(mats());
      const front = 45 * Math.cos(30 * DEG) + 10;
      pulled.update(fr, 0.88, { x: cd.x, y: cd.y, r: cd.r, front });
      const A = meshOf(plain).P, B = meshOf(pulled).P;
      expect(pulled.verts).toBe(plain.verts);
      // (na tela: os eixos da câmera de sempre, em coordenadas do three)
      const R = [Math.SQRT1_2, 0, -Math.SQRT1_2];
      const D = [Math.SQRT1_2 * 0.5, -Math.cos(30 * DEG), Math.SQRT1_2 * 0.5];
      const nh = [Math.SQRT1_2, Math.SQRT1_2]; // o lado da câmera, na horizontal (x, y do jogo)
      let moved = 0;
      for (let i = 0; i < plain.verts; i++) {
        const a = [A[i * 3], A[i * 3 + 1], A[i * 3 + 2]], q = [B[i * 3], B[i * 3 + 1], B[i * 3 + 2]];
        const dd = [q[0] - a[0], q[1] - a[1], q[2] - a[2]];
        if (Math.hypot(dd[0], dd[1], dd[2]) < 1e-6) continue;
        moved++;
        // o mesmo lugar na tela (só a profundidade mudou)
        expect(Math.abs(dd[0] * R[0] + dd[1] * R[1] + dd[2] * R[2])).toBeLessThan(1e-3);
        expect(Math.abs(dd[0] * D[0] + dd[1] * D[1] + dd[2] * D[2])).toBeLessThan(1e-3);
        // o que estava dentro da boca (longe da borda) fica na frente do quadro do caldeirão
        const dx = q[0] - cd.x, dy = q[2] - cd.y;
        if (Math.hypot(a[0] - cd.x, a[2] - cd.y) < cd.r - 5) expect(dx * nh[0] + dy * nh[1]).toBeGreaterThan(front - 1e-3);
      }
      // (a colher está lá dentro: algo sempre muda)
      expect(moved, `${yaw}°`).toBeGreaterThan(10);
      expect(pulled.pulled).toBe(moved);
    }
  });

  it('mede quanto o corpo avança para a câmera (o quadro das notas e das faíscas vai logo na frente), com a colher puxada', () => {
    const W = loadPD();
    for (const yaw of [20, 110, 200, 290]) {
      for (const boss of [false, true]) {
        const c = W.create(yaw * DEG);
        if (boss) c.setBoss(true);
        POSES.mexendo(c);
        const cd = (c as unknown as { cauldron: { x: number; y: number; r: number } }).cauldron;
        const view = new W.Camera().toCamera;
        const fr = captureCreature(W.PD, c, view);
        const plain = new Bicho3D(mats());
        plain.update(fr, 0.88);
        const P = meshOf(plain).P;
        const hl = Math.hypot(view.x, view.y), nx = view.x / hl, ny = view.y / hl;
        let max = 0;
        for (let i = 0; i < plain.verts; i++) max = Math.max(max, (P[i * 3] - fr.foot.x) * nx + (P[i * 3 + 2] - fr.foot.y) * ny);
        expect(plain.front, `${yaw}° ${boss ? 'chefe' : ''}`).toBeCloseTo(max, 6);
        // (a saia, pelo menos: o quadro a 30 cm ficava atrás dela)
        expect(plain.front).toBeGreaterThan(30 * Math.cos(30 * DEG));
        // com a colher puxada para a frente do caldeirão, a frente conta o que foi puxado (as notas são pintadas depois da
        // Cuca no 2.5D: ficam na frente da colher dentro do caldeirão também)
        const pulled = new Bicho3D(mats());
        pulled.update(fr, 0.88, { x: cd.x, y: cd.y, r: cd.r, front: 45 * Math.cos(30 * DEG) + 10 });
        expect(pulled.pulled).toBeGreaterThan(0);
        const Q = meshOf(pulled).P;
        let maxQ = 0;
        for (let i = 0; i < pulled.verts; i++) maxQ = Math.max(maxQ, (Q[i * 3] - fr.foot.x) * nx + (Q[i * 3 + 2] - fr.foot.y) * ny);
        expect(pulled.front).toBeCloseTo(maxQ, 6);
        expect(pulled.front).toBeGreaterThanOrEqual(plain.front - 1e-6);
      }
    }
  });

  it('dentro da boca do caldeirão, quem estava na frente continua na frente (nada achatado num plano só)', () => {
    const W = loadPD();
    const rest = new W.Camera().toCamera;
    // (de frente para a câmera e de costas, com a câmera do outro lado: o focinho e a mão em cima do caldeirão)
    for (const [yaw, view] of [[20, rest], [200, { x: -rest.x, y: -rest.y, z: rest.z }]] as const) {
      const c = W.create(yaw * DEG);
      POSES.mexendo(c);
      const cd = c.cauldron!;
      const fr = captureCreature(W.PD, c, view);
      const plain = new Bicho3D(mats());
      plain.update(fr, 0.88);
      const pulled = new Bicho3D(mats());
      pulled.update(fr, 0.88, { x: cd.x, y: cd.y, r: cd.r, front: 45 * Math.cos(30 * DEG) + 10 });
      const A = meshOf(plain).P, B = meshOf(pulled).P;
      const hl = Math.hypot(view.x, view.y), nx = view.x / hl, ny = view.y / hl;
      const pairs: [number, number][] = [];
      for (let i = 0; i < plain.verts; i++) {
        const dx = A[i * 3] - cd.x, dy = A[i * 3 + 2] - cd.y;
        if (Math.hypot(dx, dy) >= cd.r - 5) continue;
        pairs.push([dx * nx + dy * ny, (B[i * 3] - cd.x) * nx + (B[i * 3 + 2] - cd.y) * ny]);
      }
      expect(pairs.length, `${yaw}°`).toBeGreaterThan(100);
      pairs.sort((p, q) => p[0] - q[0]);
      let swapped = 0, flattened = 0;
      for (let i = 1; i < pairs.length; i++) {
        if (pairs[i][1] < pairs[i - 1][1] - 1e-4) swapped++;
        // (antes da revisão de 23/12, 43 a 67 pares a mais de 2 mm viravam o mesmo plano e brigavam na profundidade)
        if (pairs[i][0] - pairs[i - 1][0] > 0.2 && pairs[i][1] - pairs[i - 1][1] < 0.02) flattened++;
      }
      expect(swapped, `${yaw}°`).toBe(0);
      expect(flattened, `${yaw}°`).toBe(0);
    }
  });

  it('cada adesivo (olho, boca, dobras, remendo) fica na tela onde o 2.5D pinta, de todos os lados', () => {
    const W = loadPD();
    const view = new W.Camera().toCamera;
    const { scr } = viewAxes(view);
    const devs: number[] = [];
    for (const yaw of [0, 45, 90, 135, 180, 225, 270, 315]) {
      const c = W.create(yaw * DEG);
      POSES.parada(c);
      const fr = captureCreature(W.PD, c, view);
      const b = new Bicho3D(mats());
      const spans = spySpans(b, '_decal');
      b.update(fr, 0.88);
      const P = inside(b).out.P;
      for (const sp of spans) {
        const it = sp.it;
        if (it.kind !== 'line' && it.kind !== 'poly') continue;
        const pts = it.pts.map((p) => scr(p.x, p.z, p.y));
        // (a largura do risco e o adesivo levantado da casca, até 0,9 cm pela normal)
        const pad = (it.kind === 'line' ? Math.max(0.25, it.w / 2) : 0) + 0.9;
        for (let v = sp.v0; v < sp.v1; v++) {
          const q = scr(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
          const d = it.kind === 'poly' && inPolygon(q, pts) ? 0 : pathDist(q, pts, it.kind === 'poly');
          devs.push(Math.max(0, d - pad));
        }
      }
    }
    devs.sort((a, b) => a - b);
    expect(devs.length).toBeGreaterThan(1000);
    // (antes da revisão de 23/12, colados pela reta que sai do meio do volume: 95% até 4,8 cm fora, o pior a 11 cm e 14%
    // a mais de 2 cm; hoje, pela linha de visão: 0,5 cm, 4,8 cm e 1%)
    expect(devs[Math.floor(devs.length * 0.95)]).toBeLessThan(1.2);
    expect(devs.filter((d) => d > 2).length / devs.length).toBeLessThan(0.04);
    expect(devs[devs.length - 1]).toBeLessThan(8);
  });

  it('o meio das fitas e dos remendos colados num casco não entra no volume (não só as pontas ficam na casca)', () => {
    const W = loadPD();
    const view = new W.Camera().toCamera;
    let tot = 0, buried = 0;
    for (const yaw of [45, 90, 200]) {
      const c = W.create(yaw * DEG);
      POSES.parada(c);
      const fr = captureCreature(W.PD, c, view);
      const b = new Bicho3D(mats());
      const spans = spySpans(b, '_decal');
      b.update(fr, 0.88);
      const { out } = inside(b);
      const P = out.P, I = out.I;
      for (const sp of spans) {
        const o = sp.o;
        if ((sp.it.kind !== 'line' && sp.it.kind !== 'poly') || !o || o.ell) continue;
        const pl = inside(b)._planes(o);
        for (let f = sp.i0; f < sp.i1; f += 3) {
          const x = [0, 1, 2].map((k) => (P[I[f] * 3 + k] + P[I[f + 1] * 3 + k] + P[I[f + 2] * 3 + k]) / 3);
          let sd = -Infinity;
          for (let k = 0; k < pl.length; k += 4) {
            if (!pl[k] && !pl[k + 1] && !pl[k + 2]) continue;
            sd = Math.max(sd, pl[k] * (x[0] - o.c0[0]) + pl[k + 1] * (x[1] - o.c0[1]) + pl[k + 2] * (x[2] - o.c0[2]) - pl[k + 3]);
          }
          tot++;
          if (sd < -0.02) buried++;
        }
      }
    }
    expect(tot).toBeGreaterThan(300);
    // (antes da revisão de 23/12: 20% dos triângulos, o punho da manga 71% dentro do braço; hoje, uns 4%)
    expect(buried / tot).toBeLessThan(0.08);
  });

  it('a peça solta pintada por cima fica na frente: o caldo verde aparece na concha da colher, de todos os lados', () => {
    const W = loadPD();
    const view = new W.Camera().toCamera;
    const { V } = viewAxes(view);
    for (const yaw of [0, 45, 100, 250]) {
      const c = W.create(yaw * DEG);
      POSES.parada(c);
      const fr = captureCreature(W.PD, c, view);
      const b = new Bicho3D(mats());
      const spans = spySpans(b, '_free');
      b.update(fr, 0.88);
      // o caldo: o elipsoide verde (a cor do caldo no cuca.js) maior que as gotas
      const bi = spans.findIndex((sp) => {
        const it = sp.it;
        return it.kind === 'ell' && near(it.col, [0x6f, 0xd1, 0x4e]) && Math.hypot(it.u.x, it.u.y, it.u.z) > 3;
      });
      expect(bi, `${yaw}°: o caldo`).toBeGreaterThanOrEqual(0);
      const brew = spans[bi], k = fr.items.indexOf(brew.it);
      // quem foi pintado antes dele: as peças soltas e os volumes
      const under: [number, number][] = spans.slice(0, bi).map((sp) => [sp.i0, sp.i1]);
      for (const o of inside(b).owners.values()) if (o.id < k) under.push([o.iS, o.iE]);
      const { P, I } = inside(b).out;
      let seen = 0, n = 0;
      for (let v = brew.v0; v < brew.v1; v++) {
        const q = [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]];
        let front = -Infinity;
        for (const [i0, i1] of under) {
          const t = rayFront(P, I, i0, i1, q, V);
          if (t !== null) front = Math.max(front, t);
        }
        n++;
        if (front < 0) seen++;
      }
      // (antes da revisão de 23/12, o caldo ficava inteiro dentro da concha: 0% à vista, de qualquer lado)
      expect(seen / n, `${yaw}°`).toBeGreaterThan(0.9);
      expect(b.overPushed, `${yaw}°`).toBeGreaterThan(0);
    }
  });

  it('a peça empurrada não passa na frente do volume que o 2.5D pinta por cima dela (a boca da Cuca caída; girando, a concha e o coque)', () => {
    const W = loadPD();
    const MOUTH = [0x5a, 0x1a, 0x14] as [number, number, number];
    let pushed = 0, checked = 0, mouth = 0;
    const bad: string[] = [];
    // (os giros de cada câmera, e os em que o teto contra um volume redondo, medido pela conta, deixava a peça passar da
    // frente desenhada dele — na beirada, a conta fica até 1,2 cm na frente dos triângulos: na revisão final, 0,21 cm)
    const cases: [string, number, number][] = [];
    for (const deg of [0, 90, 180, 270])
      for (const pose of Object.keys(POSES)) for (const yaw of [0, 90, 100, 180, 270, 330, 350]) cases.push([pose, yaw, deg]);
    cases.push(['aviso', 138, 180], ['cantando', 170, 0], ['cantando', 132, 270], ['aviso', 224, 0]);
    for (const [pose, yaw, deg] of cases) {
      const view = turnedView(W, deg);
      const { V, scr } = viewAxes(view);
      const c = W.create(yaw * DEG);
      POSES[pose](c);
      const fr = captureCreature(W.PD, c, view);
      const b = new Bicho3D(mats()), b0 = new Bicho3D(mats());
      inside(b0)._overPaint = () => {};
      const spans = spySpans(b, '_free'), spans0 = spySpans(b0, '_free');
      b.update(fr, 0.88);
      b0.update(fr, 0.88);
      const { P, I } = inside(b).out, P0 = inside(b0).out.P;
      expect(spans0.length).toBe(spans.length);
      // os volumes e braços, com a caixa deles na tela
      const owners = [...inside(b).owners.values()].map((o) => {
        const box = [Infinity, Infinity, -Infinity, -Infinity];
        for (let v = o.vS; v < o.vE; v++) {
          const [x, y] = scr(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
          box[0] = Math.min(box[0], x), box[1] = Math.min(box[1], y), box[2] = Math.max(box[2], x), box[3] = Math.max(box[3], y);
        }
        return { o, box, group: (fr.items[o.id] as { group: number }).group };
      });
      // (a ordem da pintura vale entre as partes quando a gravação a fez desta câmera; sem isso, só na mesma parte. O braço
      // de lá do lado de cá — a colher na mão do outro lado — fica por cima das outras partes)
      const nearPart = fr.nearPart;
      const orderOk = (a: number, b: number) => (fr.restOrder || a === b) && !(nearPart >= 0 && a === nearPart && b !== nearPart);
      // (o risco anda ponto a ponto; a placa e a elipse, inteiras)
      const moved = (q: number) => (P[q * 3] - P0[q * 3]) * V[0] + (P[q * 3 + 1] - P0[q * 3 + 1]) * V[1] + (P[q * 3 + 2] - P0[q * 3 + 2]) * V[2];
      spans.forEach((sp, si) => {
        let shift = 0, least = Infinity;
        for (let q = sp.v0; q < sp.v1; q++) {
          shift = Math.max(shift, moved(q));
          least = Math.min(least, moved(q));
        }
        if (sp.it.kind !== 'line' && shift > 0.01 && shift - least > 0.01)
          bad.push(`${pose} ${yaw}°, câmera ${deg}°: ${sp.it.kind} ${hexOf('col' in sp.it ? sp.it.col : [0, 0, 0])} andou em pedaços (${least.toFixed(1)} a ${shift.toFixed(1)} cm)`);
        // (a boca é conferida mesmo parada: o teste precisa vê-la atrás do focinho)
        const col = 'col' in sp.it ? sp.it.col : [0, 0, 0];
        const isMouth = near(col, MOUTH);
        if (!(shift > 0.01) && !isMouth) return;
        if (shift > 0.01) pushed++;
        const k = fr.items.indexOf(sp.it), g = (sp.it as { group: number }).group;
        for (const { o, box, group } of owners) {
          // quem pode empurrar: pintado antes (girada, se a ordem entre as partes vale). Os outros, onde estão na frente
          // da peça, são o que o 2.5D pinta por cima dela
          if (o.id < k && orderOk(group, g)) continue;
          for (let q = spans0[si].v0; q < spans0[si].v1; q++) {
            const p = [P0[q * 3], P0[q * 3 + 1], P0[q * 3 + 2]];
            const [x, y] = scr(p[0], p[1], p[2]);
            if (x < box[0] || x > box[2] || y < box[1] || y > box[3]) continue;
            const t = rayFront(P, I, o.iS, o.iE, p, V);
            if (t === null || t <= 0) continue;
            checked++;
            if (isMouth && pose === 'caida') mouth++;
            const s = moved(q - spans0[si].v0 + sp.v0);
            if (s > t + 0.05) bad.push(`${pose} ${yaw}°, câmera ${deg}°: ${hexOf(col)} andou ${s.toFixed(1)} cm e passou ${(s - t).toFixed(1)} cm da frente da peça ${o.id}`);
          }
        }
      });
    }
    // (na 2ª revisão de 23/12: a boca da Cuca caída andava 16,5 cm e cobria o focinho; com a câmera girada 180°, a concha
    // andava 24,6 cm e ficava por cima do coque, e as garras boiavam 55 cm na frente do xale)
    expect(bad.slice(0, 6)).toEqual([]);
    expect(pushed).toBeGreaterThan(500);
    expect(checked).toBeGreaterThan(500);
    expect(mouth, 'a boca da caída foi conferida, atrás do focinho').toBeGreaterThan(20);
  });

  it('com a câmera do outro lado da colher, o braço de lá fica do lado de cá e cobre o que é das outras partes (a franja, as sementes)', () => {
    const W = loadPD();
    const rest = new W.Camera();
    let flippedN = 0, sameN = 0, checked = 0;
    const bad: string[] = [];
    for (const deg of [0, 90, 180, 270]) {
      const view = turnedView(W, deg);
      const { V } = viewAxes(view);
      for (const [pose, set] of Object.entries(POSES))
        for (let yaw = 0; yaw < 360; yaw += 45) {
          const c = W.create(yaw * DEG);
          set(c);
          // a colher fica na mão que a câmera de sempre escolhe; desta câmera, o 2.5D a poria na outra?
          const R = c._rig(rest);
          const flipped = (R.s.x * view.x + R.s.y * view.y + (R.s.z ?? 0) * view.z > 0 ? 1 : -1) !== R.side;
          const fr = captureCreature(W.PD, c, view);
          expect(fr.nearPart, `${pose} ${yaw}°, câmera ${deg}°`).toBe(flipped ? 1 : -1);
          if (!flipped) {
            sameN++;
            continue;
          }
          flippedN++;
          // o braço de lá (parte 1): na frente, ele cobre as peças das outras partes que ficam atrás dele
          const r = overArm(fr, V, (id) => (fr.items[id] as { group: number }).group === 1);
          checked += r.checked;
          for (const e of r.bad) bad.push(`${pose} ${yaw}°, câmera ${deg}°: ${e}`);
        }
    }
    // (na revisão final: com a câmera girada 180°, a franja atravessava até 33 cm do braço que fica na frente)
    expect(bad.slice(0, 6)).toEqual([]);
    expect(flippedN, 'a colher na mão do outro lado').toBeGreaterThan(30);
    expect(sameN, 'a colher na mão de sempre').toBeGreaterThan(30);
    expect(checked).toBeGreaterThan(200);
  });

  it('o fundo da boca não vira uma placa por cima do focinho (no aviso, cantando e caída, nos giros em que virava)', () => {
    const W = loadPD();
    const MOUTH = [0x5a, 0x1a, 0x14] as [number, number, number];
    // o meio de cada triângulo também: cortado ponto a ponto, o triângulo entre um ponto que andou e um que ficou
    // atravessava o focinho e o queixo
    const GRID: [number, number][] = [];
    for (let i = 0; i <= 4; i++) for (let j = 0; i + j <= 4; j++) GRID.push([i / 4, j / 4]);
    let covered = 0;
    const bad: string[] = [];
    const cases: [string, number, number][] = [
      ['aviso', 148, 0], ['aviso', 300, 0], ['cantando', 157, 0], ['cantando', 291, 0], ['caida', 108, 0], ['caida', 342, 0],
      ['caida', 180, 90], ['cantando', 330, 135],
    ];
    for (const [pose, yaw, deg] of cases) {
      const view = turnedView(W, deg);
      const { V } = viewAxes(view);
      const c = W.create(yaw * DEG);
      POSES[pose](c);
      const fr = captureCreature(W.PD, c, view);
      const b = new Bicho3D(mats()), b0 = new Bicho3D(mats());
      inside(b0)._overPaint = () => {};
      const spans = spySpans(b, '_free'), spans0 = spySpans(b0, '_free');
      b.update(fr, 0.88);
      b0.update(fr, 0.88);
      const { P, I } = inside(b).out, P0 = inside(b0).out.P;
      const nearPart = fr.nearPart;
      const orderOk = (a: number, g: number) => (fr.restOrder || a === g) && !(nearPart >= 0 && a === nearPart && g !== nearPart);
      const owners = [...inside(b).owners.values()];
      spans.forEach((sp, si) => {
        if (!('col' in sp.it) || !near(sp.it.col, MOUTH)) return;
        const k = fr.items.indexOf(sp.it), g = (sp.it as { group: number }).group;
        // quem o 2.5D pinta por cima dela: o focinho, o queixo
        const caps = owners.filter((o) => !(o.id < k && orderOk((fr.items[o.id] as { group: number }).group, g)));
        const off = spans0[si].v0 - sp.v0;
        const moved = (v: number) => (P[v * 3] - P0[(v + off) * 3]) * V[0] + (P[v * 3 + 1] - P0[(v + off) * 3 + 1]) * V[1] + (P[v * 3 + 2] - P0[(v + off) * 3 + 2]) * V[2];
        for (let f = sp.i0; f < sp.i1; f += 3) {
          const ids = [I[f], I[f + 1], I[f + 2]];
          const sh = ids.map(moved);
          for (const [u, w] of GRID) {
            const z = 1 - u - w;
            const p = [0, 1, 2].map((d) => P0[(ids[0] + off) * 3 + d] * z + P0[(ids[1] + off) * 3 + d] * u + P0[(ids[2] + off) * 3 + d] * w);
            const s = sh[0] * z + sh[1] * u + sh[2] * w;
            for (const o of caps) {
              const t = rayFront(P, I, o.iS, o.iE, p, V);
              if (t === null || t <= 0) continue;
              covered++;
              if (s > t + 0.05) bad.push(`${pose} ${yaw}°, câmera ${deg}°: a boca passou ${(s - t).toFixed(1)} cm da frente da peça ${o.id}`);
              break;
            }
          }
        }
      });
    }
    // (na revisão final: o fundo da boca andava até 19 cm onde nada o segurava e ficava preso no queixo nos outros pontos;
    // uma placa escura de uns 2.000 px cobria o focinho e piscava com o giro)
    expect(bad.slice(0, 6)).toEqual([]);
    expect(covered, 'a boca conferida atrás do focinho e do queixo').toBeGreaterThan(100);
  });

  it('sem a ordem entre as partes (o 2.5D congelado), a peça solta de outra parte não segura o empurrão: os dentes da Cuca caída à vista', () => {
    const F = loadPD();
    Object.freeze((F.PD as unknown as { creatures: object }).creatures);
    const TOOTH = [0xfb, 0xf6, 0xe6] as [number, number, number];
    for (const [yaw, deg] of [[45, 270], [135, 5]]) {
      const view = turnedView(F, deg);
      const { V } = viewAxes(view);
      const c = F.create(yaw * DEG);
      POSES.caida(c);
      const fr = captureCreature(F.PD, c, view);
      expect(fr.restOrder, `${yaw}°, câmera ${deg}°`).toBe(false);
      const b = new Bicho3D(mats());
      const spans = spySpans(b, '_free');
      b.update(fr, 0.88);
      const { P, I } = inside(b).out;
      const owners = [...inside(b).owners.values()];
      // os pontos de dente que ninguém pintado depois cobre: quantos ficam dentro de quem é da parte deles e foi pintado
      // antes (o focinho, que é a base deles)
      let n = 0, hidden = 0;
      for (const sp of spans) {
        if (!('col' in sp.it) || !near(sp.it.col, TOOTH)) continue;
        const k = fr.items.indexOf(sp.it), g = (sp.it as { group: number }).group;
        const mine = owners.filter((o) => o.id < k && (fr.items[o.id] as { group: number }).group === g);
        for (let v = sp.v0; v < sp.v1; v++) {
          const q = [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]];
          if (owners.some((o) => o.id > k && (rayFront(P, I, o.iS, o.iE, q, V) ?? -1) > 0)) continue;
          n++;
          if (mine.some((o) => (rayFront(P, I, o.iS, o.iE, q, V) ?? -1) > 0.05)) hidden++;
        }
      }
      // (com a peça solta de outra parte servindo de teto, um dente a mais ficava inteiro dentro do focinho: de 4 para 10
      // pontos escondidos em 74, e de 0 para 12 em 76)
      expect(n, `${yaw}°, câmera ${deg}°: os dentes`).toBeGreaterThan(40);
      expect(hidden / n, `${yaw}°, câmera ${deg}°: pontos de dente dentro do focinho`).toBeLessThan(0.1);
    }
  });

  it('as garras ficam riscos curtos em 3D (na fundura da mão) e não pulam para longe da frente dela', () => {
    const W = loadPD();
    const CLAW = [0xec, 0xe4, 0xc4] as [number, number, number];
    let n = 0, longest = 0, farthest = -Infinity, pushedClaws = 0, checked = 0;
    for (const deg of [0, 90, 180, 270]) {
      const view = turnedView(W, deg);
      const { V } = viewAxes(view);
      for (const [pose, set] of Object.entries(POSES))
        for (let yaw = 0; yaw < 360; yaw += 45) {
          const c = W.create(yaw * DEG);
          set(c);
          const fr = captureCreature(W.PD, c, view);
          for (const it of fr.items) {
            if (it.kind !== 'line' || !near(it.col, CLAW)) continue;
            let L = 0;
            for (let i = 1; i < it.pts.length; i++) L += Math.hypot(it.pts[i].x - it.pts[i - 1].x, it.pts[i].y - it.pts[i - 1].y, it.pts[i].z - it.pts[i - 1].z);
            n++;
            if (L > longest) longest = L;
          }
          if (deg % 180) continue;
          const b = new Bicho3D(mats()), b0 = new Bicho3D(mats());
          inside(b0)._overPaint = () => {};
          const spans = spySpans(b, '_free'), spans0 = spySpans(b0, '_free');
          b.update(fr, 0.88);
          b0.update(fr, 0.88);
          const P = inside(b).out.P, P0 = inside(b0).out.P;
          const depth = (v: number) => P[v * 3] * V[0] + P[v * 3 + 1] * V[1] + P[v * 3 + 2] * V[2];
          spans.forEach((sp, si) => {
            if (sp.it.kind !== 'line' || !near(sp.it.col, CLAW)) return;
            const v = spans0[si].v0 * 3;
            const shift = (P[v] - P0[v]) * V[0] + (P[v + 1] - P0[v + 1]) * V[1] + (P[v + 2] - P0[v + 2]) * V[2];
            if (shift > 0.01) pushedClaws++;
            // a mão dela: o último volume verde da mesma parte pintado antes
            const k = fr.items.indexOf(sp.it), g = (sp.it as { group: number }).group;
            let hand: CaptureItem | null = null;
            for (let j = k - 1; j >= 0 && !hand; j--) {
              const it = fr.items[j];
              if (it.kind === 'vol' && it.group === g && it.look.base === '#74833f') hand = it;
            }
            if (!hand) return;
            const o = inside(b).owners.get(hand.id)!;
            let handFront = -Infinity, clawFront = -Infinity;
            for (let q = o.vS; q < o.vE; q++) handFront = Math.max(handFront, depth(q));
            for (let q = sp.v0; q < sp.v1; q++) clawFront = Math.max(clawFront, depth(q));
            checked++;
            if (clawFront - handFront > farthest) farthest = clawFront - handFront;
            expect(clawFront - handFront, `${pose} ${yaw}°, câmera ${deg}°`).toBeLessThan(4);
          });
        }
    }
    // (uma âncora por ponto deixava uma garra com até 30 cm de fundo; com a base errada, ela pulava 45 cm para a frente
    // do caldo cheio. As garras têm uns 2,5 cm; vão para a frente da mão, no máximo a folga da base e a do empurrão)
    expect(n).toBeGreaterThan(500);
    expect(longest).toBeLessThan(5);
    expect(pushedClaws).toBeGreaterThan(50);
    expect(checked).toBeGreaterThan(200);
  });

  it('a mão da colher fica à vista como no 2.5D, que a pinta por cima do braço (de frente e de costas)', () => {
    const W = loadPD();
    const view = new W.Camera().toCamera;
    const { V } = viewAxes(view);
    const cases: [string, number][] = [['parada', 0], ['parada', 90], ['parada', 180], ['parada', 270], ['mexendo', 30], ['mexendo', 180], ['chefe', 180]];
    for (const [pose, yaw] of cases) {
      const c = W.create(yaw * DEG);
      POSES[pose](c);
      const fr = captureCreature(W.PD, c, view);
      const b = new Bicho3D(mats());
      b.update(fr, 0.88);
      const { P, N, I } = inside(b).out;
      type Vol = Extract<CaptureItem, { kind: 'vol' }>;
      const hand = fr.items.find((it): it is Vol => it.kind === 'vol' && it.group === 3 && it.look.base === '#74833f');
      expect(hand, `${pose} ${yaw}°: a mão`).toBeTruthy();
      const o = inside(b).owners.get(hand!.id)!;
      // quem o 2.5D pinta antes dela (o antebraço, o braço do tronco, o xale) não fica na frente da casca dela
      const before = [...inside(b).owners.values()].filter((w) => w.id < hand!.id);
      let front = 0, shown = 0;
      for (let v = o.vS; v < o.vE; v++) {
        if (N[v * 3] * V[0] + N[v * 3 + 1] * V[1] + N[v * 3 + 2] * V[2] <= 0) continue;
        const q = [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]];
        front++;
        if (!before.some((w) => (rayFront(P, I, w.iS, w.iE, q, V) ?? -1) > 0.05)) shown++;
      }
      expect(front, `${pose} ${yaw}°`).toBeGreaterThan(5);
      // (antes, o casco do antebraço a cobria: de costas, 0% à vista; de frente, de um terço a dois terços)
      expect(shown / front, `${pose} ${yaw}°`).toBeGreaterThan(0.9);
    }
  });

  it('o teto do empurrão corta ponto a ponto e a base solta passa o limite adiante: os fiapos da franja, as folhas do coque e o crochê do nó à vista', () => {
    const W = loadPD();
    const FRINGE: [number, number, number] = [0x8f, 0x64, 0x20], LEAF: [number, number, number] = [0x5f, 0x9a, 0x2c];
    const CROCHET: [number, number, number] = [0x50, 0x30, 0x08];
    // de cada peça solta da cor: os pontos que ninguém pintado depois cobre, e quantos deles têm na frente quem o 2.5D
    // pinta antes dela (no 2.5D, ela fica por cima). `frees`: as peças soltas pintadas antes também contam
    const hiddenOf = (pose: string, yaw: number, col: [number, number, number], deg = 0, frees = false) => {
      const view = turnedView(W, deg);
      const { V } = viewAxes(view);
      const c = W.create(yaw * DEG);
      POSES[pose](c);
      const fr = captureCreature(W.PD, c, view);
      const b = new Bicho3D(mats());
      const spans = spySpans(b, '_free');
      b.update(fr, 0.88);
      const { P, I } = inside(b).out;
      const owners = [...inside(b).owners.values()];
      const loose = spans.map((sp) => ({ id: fr.items.indexOf(sp.it), iS: sp.i0, iE: sp.i1 }));
      const per: { bad: number; n: number }[] = [];
      for (const sp of spans) {
        if (!('col' in sp.it) || !near(sp.it.col, col)) continue;
        const k = fr.items.indexOf(sp.it);
        const before = [...owners, ...(frees ? loose : [])].filter((o) => o.id >= 0 && o.id < k);
        let bad = 0, n = 0;
        for (let v = sp.v0; v < sp.v1; v++) {
          const q = [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]];
          if (owners.some((o) => o.id > k && (rayFront(P, I, o.iS, o.iE, q, V) ?? -1) > 0)) continue;
          n++;
          if (before.some((o) => (rayFront(P, I, o.iS, o.iE, q, V) ?? -1) > 0.05)) bad++;
        }
        if (n) per.push({ bad, n });
      }
      return per;
    };
    // os fiapos por cima do braço: o antebraço, pintado depois, cobre um ponto de cada um, e esse ponto cortava o empurrão
    // do fiapo inteiro (de frente, dois fiapos sumiam atrás do braço; andando, piscavam)
    for (const [pose, yaw] of [['parada', 0], ['parada', 135], ['parada', 315], ['cantando', 0], ['aviso', 0]] as [string, number][]) {
      const per = hiddenOf(pose, yaw, FRINGE);
      expect(per.length, `${pose} ${yaw}°: os fiapos`).toBeGreaterThan(5);
      expect(per.filter((e) => e.bad > 0.5 * e.n).length, `${pose} ${yaw}°: fiapos escondidos atrás do braço`).toBe(0);
    }
    // a folha de cima do coque: a base dela é a folha de antes, e o limite parava nela (meio enterrada no coque). O que
    // sobra é o graveto, mais de 2 cm na frente do coque
    for (const [pose, yaw] of [['parada', 90], ['mexendo', 90], ['caida', 90]] as [string, number][]) {
      const per = hiddenOf(pose, yaw, LEAF);
      const bad = per.reduce((a, e) => a + e.bad, 0), n = per.reduce((a, e) => a + e.n, 0);
      expect(n, `${pose} ${yaw}°: as folhas`).toBeGreaterThan(50);
      expect(bad / n, `${pose} ${yaw}°: pontos de folha dentro do coque`).toBeLessThan(0.1);
    }
    // o crochê do nó do xale: cantando, girada 45°, a mão segura o nó (que anda inteiro, pelo menor corte, com o
    // elipsoide junto). Na 3ª revisão o nó andava só em parte, e o elipsoide no lugar do ponto que menos andou deixava o
    // crochê escondido dentro dele
    const knot = hiddenOf('cantando', 45, CROCHET, 45, true);
    expect(knot.length, 'o crochê do nó').toBeGreaterThan(0);
    for (const e of knot) expect(e.bad, 'pontos do crochê escondidos').toBe(0);
  });

  it('a gravação põe as partes na ordem vista da câmera dela (girada, igual ao bicho girado na de sempre) e diz de que parte é cada peça', () => {
    const W = loadPD();
    const c = W.create(30 * DEG);
    POSES.parada(c);
    const at = (deg: number) => captureCreature(W.PD, c, turnedView(W, deg));
    const fr = at(0);
    expect(fr.restOrder).toBe(true);
    for (const deg of [5, 45, 90, 180, 270]) expect(at(deg).restOrder, `${deg}°`).toBe(true);
    // girada, as partes vêm na ordem da conta do 2.5D feita da câmera que grava: a fundura do ponto de cada parte vista
    // dali (na de sempre, (x + y)·K + z·0,15 + bias)
    type Group = { ref?: Vec; balls: { c: Vec }[]; bias?: number; paint?: unknown };
    const seen: { groups: Group[] | null } = { groups: null };
    const spy = Object.create(c) as Cuca;
    spy.parts = function (cam: unknown) {
      const p = c.parts.call(this, cam);
      seen.groups = (p as { groups?: Group[] }).groups ?? null;
      return p;
    };
    const K = (W.PD as { ISO_K: number }).ISO_K * (new W.Camera() as unknown as { cosP: number }).cosP;
    const order = (f: CaptureFrame) => [...new Set(f.items.map((it) => it.group).filter((g) => g >= 0))];
    const orders: string[] = [];
    for (const deg of [0, 45, 90, 180, 270]) {
      const f = captureCreature(W.PD, spy, turnedView(W, deg));
      const v = f.view!, h = Math.hypot(v.x, v.y);
      const ux = (v.x / h) * Math.SQRT2, uy = (v.y / h) * Math.SQRT2;
      const depth = (q: Vec) => (q.x * ux + q.y * uy) * K + q.z * 0.15;
      const got = order(f);
      const want = seen.groups!.map((g, i) => ({ i, g })).filter(({ g }) => g.balls.length || g.paint)
        .map(({ i, g }) => ({ i, d: depth(g.ref ?? g.balls[0].c) + (g.bias ?? 0) }))
        .sort((a, b) => a.d - b.d).map((e) => e.i).filter((i) => got.includes(i));
      expect(got, `${deg}°`).toEqual(want);
      orders.push(got.join());
    }
    expect(new Set(orders).size, 'girando, a ordem muda').toBeGreaterThan(1);
    // a troca é só durante a gravação: o 2.5D volta a ter a conta dele
    const lib = (W.PD as unknown as { creatures: { byDepth: unknown } }).creatures;
    const own = lib.byDepth;
    at(90);
    expect(lib.byDepth).toBe(own);
    // sem a troca (congelado), a ordem só vale perto da câmera de sempre
    const F = loadPD();
    Object.freeze((F.PD as unknown as { creatures: object }).creatures);
    const f = F.create(30 * DEG);
    POSES.parada(f);
    expect(captureCreature(F.PD, f, turnedView(F, 0)).restOrder).toBe(true);
    for (const deg of [5, 90]) expect(captureCreature(F.PD, f, turnedView(F, deg)).restOrder, `congelado, ${deg}°`).toBe(false);
    // (a saia 0, o braço de lá 1, o tronco 2, a colher 3, a cabeça 4: cada peça com a parte em que o 2.5D a pinta)
    const parts = new Map<number, number>();
    for (const it of fr.items) parts.set(it.group, (parts.get(it.group) ?? 0) + 1);
    expect([...parts.keys()].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4]);
    const bowl = fr.items.find((it) => it.kind === 'ell' && near(it.col, [0x6e, 0x44, 0x21]));
    expect(bowl?.group).toBe(3);
    const eye = fr.items.find((it) => it.kind !== 'vol' && it.kind !== 'limb' && near(it.col, EYE));
    expect(eye?.group).toBe(4);
    // acordando, a mão que esfrega o olho é a parte 5: o antebraço, a mão e as 3 garras; o braço fica na parte 1
    const w = W.create(30 * DEG);
    step(w, 0.7);
    w.action('wake', w.yaw);
    step(w, 0.45);
    const fw = captureCreature(W.PD, w, new W.Camera().toCamera);
    const five = fw.items.filter((it) => it.group === 5);
    expect(five.some((it) => it.kind === 'limb'), 'o antebraço').toBe(true);
    expect(five.some((it) => it.kind === 'vol' && it.look.base === '#74833f'), 'a mão').toBe(true);
    expect(five.filter((it) => 'col' in it && it.kind === 'line' && near(it.col, [0xec, 0xe4, 0xc4])).length, 'as garras').toBe(3);
    expect(fw.items.some((it) => it.group === 1 && it.kind === 'limb'), 'o braço').toBe(true);
  });

  it('girada, a ordem das partes é a do 2.5D com a Cuca girada na câmera de sempre (com a colher na mesma mão, também do outro lado)', () => {
    const W = loadPD();
    type Group = { paint?: unknown };
    const lib = (W.PD as unknown as { creatures: { byDepth: (cam: unknown, gs: Group[]) => Group[] } }).creatures;
    const own = lib.byDepth;
    const rest = new W.Camera();
    const recorded = (f: CaptureFrame) => [...new Set(f.items.map((it) => it.group).filter((g) => g >= 0))];
    let compared = 0, flippedN = 0;
    const orders = new Set<string>();
    for (const [pose, set] of Object.entries(POSES))
      for (let yaw = 0; yaw < 360; yaw += 30)
        for (const deg of [45, 90, 180, 270]) {
          const c = W.create(yaw * DEG);
          set(c);
          const view = turnedView(W, deg);
          // (a colher na mão do outro lado? Pelo lado do 2.5D, e não pelo quadro gravado: é o que se confere)
          const R = c._rig(rest);
          if ((R.s.x * view.x + R.s.y * view.y + (R.s.z ?? 0) * view.z > 0 ? 1 : -1) !== R.side) flippedN++;
          const fr = captureCreature(W.PD, c, view);
          // o 2.5D de verdade: a mesma Cuca girada, na câmera de sempre, com a ordem que ele mesmo faz. A colher fica na
          // mesma mão da gravação: o `_rig` dela vê a câmera de sempre girada junto com ela (sem isso, do outro lado da
          // colher, o 2.5D girado a troca de mão, e a ordem não tem par)
          const t = W.create((yaw + deg) * DEG);
          set(t);
          const ownRig = t._rig, rv = rest.toCamera, cs = Math.cos(deg * DEG), sn = Math.sin(deg * DEG);
          const dv = { x: rv.x * cs - rv.y * sn, y: rv.x * sn + rv.y * cs, z: rv.z };
          t._rig = function (this: Cuca, cm?: unknown) {
            return ownRig.call(this, cm ? Object.create(cm as object, { toCamera: { value: dv } }) : cm);
          };
          let seen: number[] = [];
          lib.byDepth = function (this: unknown, cam: unknown, gs: Group[]) {
            const o = own.call(this, cam, gs);
            seen = o.map((g) => gs.indexOf(g));
            return o;
          };
          try {
            const p = t.parts(rest) as { paint?: (ctx: unknown, flash: number) => void };
            p.paint!(recordingCtx().ctx, 0);
          } finally {
            lib.byDepth = own;
            delete (t as Partial<Cuca>)._rig;
          }
          const got = recorded(fr);
          expect(got, `${pose} ${yaw}°, câmera ${deg}°`).toEqual(seen.filter((i) => got.includes(i)));
          compared++;
          orders.add(got.join());
        }
    // (na revisão final, este teste pulava os quadros com a colher do outro lado, justamente onde o braço de lá fica do
    // lado de cá: uma ordem errada só neles passava)
    expect(compared).toBe(288);
    expect(flippedN, 'a colher na mão do outro lado').toBeGreaterThan(100);
    expect(orders.size, 'girando, a ordem muda').toBeGreaterThan(2);
  });

  it('andando, golpeando e voltando a mexer, a forma nova fica guardada e nenhum triângulo de casco vira do avesso', () => {
    const W = loadPD();
    const view = new W.Camera().toCamera;
    const c = W.create(30 * DEG);
    const b = new Bicho3D(mats());
    let lost = 0, inverted = 0;
    const run = (frames: number) => {
      for (let f = 0; f < frames; f++) {
        c.update(1 / 60, HERO_FAR);
        b.update(captureCreature(W.PD, c, view), 0.88);
        for (const sl of inside(b).slots) if (sl.last && !sl.shapes.includes(sl.last)) lost++;
        inverted += invertedFaces(b);
      }
    };
    c.moveTo(500, 0, 0, 4000);
    run(240);
    c.action('windup', c.yaw);
    run(40);
    c.action('throw', c.yaw);
    run(40);
    c.setCauldron({ x: c.pos.x + Math.cos(c.yaw) * 114, y: c.pos.y + Math.sin(c.yaw) * 114, r: 70 });
    run(240);
    const r0 = b.rebuilds;
    run(240);
    // (antes da revisão de 23/12 a forma recém-feita era a 1ª a sair da lista: 1401 vezes em 900 quadros)
    expect(lost).toBe(0);
    expect(inverted).toBe(0);
    // mexendo de novo, as formas de mexer já estão guardadas
    expect(b.rebuilds - r0).toBeLessThan(12);
  }, 30000);

  it('a forma guardada que viraria uma fatia do corpete do avesso é refeita (andando na diagonal, como achou a revisão)', () => {
    const W = loadPD();
    const view = new W.Camera().toCamera;
    // (uma das sequências sorteadas da revisão de 23/12: antes, 4 triângulos do avesso a partir do 30º quadro)
    const c = W.create(235.969029 * DEG);
    const a = 4.119508, d = 443.704867;
    c.moveTo(Math.cos(a) * d, Math.sin(a) * d, a, (d / 120) * 1000);
    const b = new Bicho3D(mats());
    let inverted = 0;
    for (let f = 0; f < 73; f++) {
      c.update(1 / 60, HERO_FAR);
      b.update(captureCreature(W.PD, c, view), 0.88);
      inverted += invertedFaces(b);
    }
    expect(inverted).toBe(0);
  });

  it('parada, as cores e o índice não sobem de novo para a placa (só a posição e a normal); o que muda sobe', () => {
    const W = loadPD();
    const c = W.create(80 * DEG);
    POSES.mexendo(c);
    const b = new Bicho3D(mats());
    const fr = captureCreature(W.PD, c);
    b.update(fr, 0.88);
    expect(b.uploads).toBe(6);
    // (índice de 16 bits: a Cuca tem bem menos de 65 mil pontos)
    expect(meshOf(b).I).toBeInstanceOf(Uint16Array);
    b.update(fr, 0.88);
    expect(b.uploads).toBe(2);
    // a pose muda: o que mudou sobe, e a placa fica com a malha de agora
    step(c, 0.6);
    c.action('windup', c.yaw);
    step(c, 0.4);
    b.update(captureCreature(W.PD, c), 0.88);
    expect(b.uploads).toBeGreaterThan(2);
    const { out } = inside(b);
    const g = b.mesh.geometry as unknown as { attributes: Record<string, { array: ArrayLike<number> }>; index: { array: ArrayLike<number> } };
    for (let i = 0; i < out.ni; i++) if (g.index.array[i] !== out.I[i]) throw new Error(`índice ${i}`);
    const CB = (inside(b).out as unknown as { CB: Uint8Array }).CB;
    for (let i = 0; i < b.verts * 3; i++) if (g.attributes.cBase.array[i] !== CB[i]) throw new Error(`cor ${i}`);
  });

  it('a chefe é maior (1,35), em volta do pé', () => {
    const W = loadPD();
    const box = (boss: boolean) => {
      const c = W.create(0);
      if (boss) c.setBoss(true);
      step(c, 1);
      const fr: CaptureFrame = captureCreature(W.PD, c);
      const b = new Bicho3D(mats());
      b.update(fr, 0.88);
      const { P } = meshOf(b);
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i < b.verts; i++) {
        lo = Math.min(lo, P[i * 3 + 1]);
        hi = Math.max(hi, P[i * 3 + 1]);
      }
      return { lo, hi, size: fr.size };
    };
    const normal = box(false), boss = box(true);
    expect(boss.size).toBeCloseTo(1.35, 2);
    expect((boss.hi - boss.lo) / (normal.hi - normal.lo)).toBeCloseTo(1.35, 1);
    // (o pé no chão nos dois)
    expect(Math.abs(boss.lo - normal.lo * 1.35)).toBeLessThan(3);
  });
});

describe('as cores do canvas', () => {
  it('lê #rgb, #rrggbb, rgb() e rgba(); o que não é cor (um degradê) volta null', () => {
    expect(parseColor('#1b100d')).toEqual([0x1b, 0x10, 0x0d, 1]);
    expect(parseColor('#fff')).toEqual([255, 255, 255, 1]);
    expect(parseColor('rgba(24,34,8,0.45)')).toEqual([24, 34, 8, 0.45]);
    expect(parseColor('rgb(10, 20, 30)')).toEqual([10, 20, 30, 1]);
    expect(parseColor({})).toBeNull();
    expect(parseColor('nada')).toBeNull();
  });
});
