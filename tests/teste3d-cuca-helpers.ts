// O que os testes da Cuca 3D (teste3d-cuca*.test.ts, da [arte]) têm em comum: o desenho 2.5D dela numa caixa de areia, as
// poses, a câmera do jogo girada, um canvas de mentira que anota a pintura e uma tela de pontos, onde o desenho 2.5D e a
// malha 3D são pintados para comparar um com o outro.

import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import * as THREE from 'three';
import type { Bicho3D } from '../prototipos/pindorama-3d/js/bicho3d.js';
import { INK_MAX, paintMaterials } from '../prototipos/pindorama-3d/js/pintura3d.js';

export type Vec = { x: number; y: number; z: number };
export type Rig = { side: number; hf: Vec; s: Vec; sh: Vec[]; handR: Vec; handL: Vec; chest: Vec; bowl: Vec };
type Near = { hero: { x: number; y: number } } | null;
export type Cuca = {
  pos: Vec;
  yaw: number;
  seed: number;
  time: number;
  size: number;
  groundZ: number;
  dying: number | null;
  __parts?: unknown;
  update: (dt: number, near: Near) => void;
  setCauldron: (c: { x: number; y: number; r?: number } | null) => void;
  moveTo: (x: number, y: number, yaw: number, durationMs: number) => void;
  cauldron?: { x: number; y: number; r: number } | null;
  action: (kind: string, yaw?: number) => void;
  faintNow: () => void;
  talk: () => void;
  setBoss: (on: boolean) => void;
  flash: () => number;
  parts: (cam: unknown) => { paint?: (ctx: unknown, flash: number) => void; after?: ((ctx: unknown) => void) | null };
  _rig: (cam?: unknown) => Rig;
};
export type Cam = { zoom: number; toCamera: Vec; lightScreen: { x: number; y: number }; p: (q: Vec) => { x: number; y: number } };
export type World = { PD: unknown; create: (yaw: number) => Cuca; Camera: new () => Cam; paint: Record<string, unknown> };

/** Um caminho de mentira (o Path2D do navegador): aceita qualquer traço. */
class FakePath {
  constructor() {
    return new Proxy(this, { get: (target, prop) => (prop in target ? (target as Record<string | symbol, unknown>)[prop] : () => undefined) });
  }
}

/**
 * O 2.5D numa caixa de areia (cada chamada, um novo: a gravação instalada num não vaza para o outro); `more`: outros
 * arquivos dele, depois do da Cuca.
 */
export function loadPD(Path2D: unknown = FakePath, more: string[] = []): World {
  const sandbox: { window: { PD?: Record<string, unknown> }; Path2D: unknown } = { window: {}, Path2D };
  for (const file of ['core/math.js', 'core/iso.js', 'core/shapes.js', 'creatures/creature.js', 'creatures/cuca.js', ...more]) {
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

export const DEG = Math.PI / 180;
/** O herói longe: ela fica no lugar dela, olhando para a frente. */
export const HERO_FAR = { hero: { x: 5000, y: 5000 } };
export function step(t: Cuca, secs: number, near: Near = HERO_FAR): void {
  for (let s = 0; s < secs - 1e-9; s += 1 / 60) t.update(1 / 60, near);
}
export const POSES: Record<string, (c: Cuca, near?: Near) => void> = {
  parada: (c, near) => step(c, 0.7, near),
  mexendo: (c, near) => {
    c.setCauldron({ x: Math.cos(c.yaw) * 114, y: Math.sin(c.yaw) * 114, r: 70 });
    step(c, 1.5, near);
  },
  aviso: (c, near) => {
    step(c, 0.5, near);
    c.action('windup', c.yaw);
    step(c, 0.5, near);
  },
  cantando: (c, near) => {
    step(c, 0.5, near);
    c.action('song', c.yaw);
    step(c, 0.8, near);
  },
  caida: (c, near) => {
    c.faintNow();
    step(c, 3, near);
  },
  chefe: (c, near) => {
    c.setBoss(true);
    step(c, 1, near);
  },
};
/** Apanhando, com o clarão do golpe ainda claro. */
export const hit = (c: Cuca, near?: Near): void => {
  step(c, 0.5, near);
  c.action('hurt', c.yaw);
  step(c, 0.03, near);
};
/** O resto do que ela faz: fala, acorda confusa (esfrega o olho), levanta e, a chefe de antes, some em faíscas. */
export const MORE: Record<string, (c: Cuca, near?: Near) => void> = {
  falando: (c, near) => {
    step(c, 0.5, near);
    c.talk();
    step(c, 0.4, near);
  },
  acordando: (c, near) => {
    step(c, 0.7, near);
    c.action('wake', c.yaw);
    step(c, 0.45, near);
  },
  levantando: (c, near) => {
    c.faintNow();
    step(c, 1, near);
    c.action('revive', c.yaw);
    step(c, 0.35, near);
  },
  sumindo: (c, near) => {
    step(c, 0.5, near);
    c.action('die', c.yaw);
    step(c, 0.3, near);
  },
};
/** Um pouco de tudo o que ela faz na luta, em `n` quadros: mexe, anda, avisa, joga o caldo, apanha, canta, cai, levanta. */
export function fight(W: World, n: number, each: (c: Cuca, i: number) => void): void {
  const c = W.create(0.8);
  const cauldron = () => c.setCauldron({ x: c.pos.x + Math.cos(c.yaw) * 114, y: c.pos.y + Math.sin(c.yaw) * 114, r: 70 });
  c.setBoss(true);
  cauldron();
  step(c, 0.5);
  for (let i = 0; i < n; i++) {
    const k = Math.round((i / n) * 100);
    const was = Math.round(((i - 1) / n) * 100);
    const at = (x: number) => was < x && k >= x;
    if (at(12)) c.setCauldron(null);
    if (at(14)) c.moveTo(c.pos.x + 160, c.pos.y + 60, c.yaw + 0.6, 1400);
    if (at(28)) c.action('windup', c.yaw);
    if (at(38)) c.action('shoot', c.yaw);
    if (at(44)) c.action('hurt', c.yaw);
    if (at(50)) c.action('song', c.yaw);
    if (at(70)) c.action('faint', c.yaw);
    if (at(88)) c.action('revive', c.yaw);
    if (at(94)) cauldron();
    // (12 segundos de luta, no passo do jogo)
    for (let s = 0; s < 12 / n; s += 1 / 60) c.update(1 / 60, HERO_FAR);
    each(c, i);
  }
}
/** A boca do caldeirão dela, como o view3d a passa para a malha (Bicho3D.update, `pull`). */
export const pullOf = (c: Cuca) => (c.cauldron ? { x: c.cauldron.x, y: c.cauldron.y, r: c.cauldron.r || 70, rim: 92, front: 45 * Math.cos(30 * DEG) + 10 } : null);

/** Os materiais de verdade da pintura (sem placa de vídeo, ninguém os compila). */
export const mats = () => paintMaterials(new THREE.Vector3(-0.62, 0.74, 0.26).normalize());

/** Um canvas de mentira que anota cada chamada e cada cor (para comparar duas pinturas). */
export function recordingCtx(): { ctx: unknown; log: string[] } {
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

/** De onde a câmera do jogo olha girada `deg` graus em volta da Cuca (os botões de girar do teste 3D). */
export function turnedView(W: World, deg: number): Vec {
  const t = new W.Camera().toCamera;
  const c = Math.cos(deg * DEG), s = Math.sin(deg * DEG);
  return { x: t.x * c + t.y * s, y: -t.x * s + t.y * c, z: t.z };
}
/** A colher ficou na mão do outro lado, vista de `view`? (O 2.5D a põe na mão do lado da câmera.) */
export function otherHand(W: World, c: Cuca, view: Vec): boolean {
  const R = c._rig(new W.Camera());
  return (R.s.x * view.x + R.s.y * view.y + (R.s.z ?? 0) * view.z > 0 ? 1 : -1) !== R.side;
}

export type Rgb = readonly [number, number, number];
/** As duas cores são a mesma (a menos de um arredondamento)? */
export const near = (c: ArrayLike<number>, hex: Rgb) => Math.abs(c[0] - hex[0]) < 2 && Math.abs(c[1] - hex[1]) < 2 && Math.abs(c[2] - hex[2]) < 2;
/** Cores do desenho dela (cuca.js), em sRGB. */
export const EYE: Rgb = [0xf3, 0xc8, 0x3a];
export const CLAW: Rgb = [0xec, 0xe4, 0xc4];
export const INK: Rgb = [0x1b, 0x10, 0x0d];

/** A linha de visão (V, para a câmera) e a tela de quem olha de `view`, em coordenadas do three. */
export function viewAxes(view: Vec) {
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

type Attr = { array: ArrayLike<number> & { slice: (a: number, b: number) => ArrayLike<number> } };
/**
 * A malha que foi para a placa: o lugar (P) e a normal (N) de cada ponto, a base com a transparência (C0), a sombra com a
 * largura do contorno (C1), a luz com a marca de somar luz (C2), o puxão da boca do caldeirão (T) e os triângulos (I).
 */
export type Sent = Record<'P' | 'N' | 'C0' | 'C1' | 'C2' | 'T' | 'I', ArrayLike<number>>;
export function sent(b: Bicho3D): Sent {
  const g = b.mesh.geometry as unknown as { attributes: Record<string, Attr>; index: Attr };
  const cut = (k: string, w: number) => g.attributes[k].array.slice(0, b.verts * w);
  return { P: cut('position', 3), N: cut('normal', 3), C0: cut('cBase', 4), C1: cut('cShade', 4), C2: cut('cLit', 4), T: cut('aPull', 1), I: g.index.array.slice(0, b.tris * 3) };
}

/** Onde cada ponto fica depois do puxão da boca do caldeirão (o `aPull` da malha, pela linha de visão: pintura3d.js). */
export function pulledTo(b: Bicho3D, view: Vec): { P: ArrayLike<number>; T: ArrayLike<number> } {
  const m = sent(b), T = m.T, P = Float64Array.from(m.P);
  for (let i = 0; i < b.verts; i++) {
    P[i * 3] += view.x * T[i];
    P[i * 3 + 1] += view.z * T[i];
    P[i * 3 + 2] += view.y * T[i];
  }
  return { P, T };
}

// ---------------------------------------------------------------- a tela de pontos
/** Um caminho do canvas em trechos de pontos (x, y), com as curvas picadas. Serve de Path2D na caixa de areia. */
export class DotPath {
  subs: { xy: number[]; closed: boolean }[] = [];
  private get last() {
    if (!this.subs.length) this.subs.push({ xy: [], closed: false });
    return this.subs[this.subs.length - 1];
  }
  moveTo(x: number, y: number) {
    this.subs.push({ xy: [x, y], closed: false });
  }
  lineTo(x: number, y: number) {
    this.last.xy.push(x, y);
  }
  private curve(at: (t: number) => [number, number]) {
    for (let i = 1; i <= 8; i++) this.lineTo(...at(i / 8));
  }
  quadraticCurveTo(cx: number, cy: number, x: number, y: number) {
    const [x0, y0] = this.last.xy.slice(-2);
    this.curve((t) => [(1 - t) * (1 - t) * x0 + 2 * (1 - t) * t * cx + t * t * x, (1 - t) * (1 - t) * y0 + 2 * (1 - t) * t * cy + t * t * y]);
  }
  bezierCurveTo(ax: number, ay: number, bx: number, by: number, x: number, y: number) {
    const [x0, y0] = this.last.xy.slice(-2);
    const at = (p: number, a: number, b: number, q: number, t: number) => (1 - t) ** 3 * p + 3 * (1 - t) ** 2 * t * a + 3 * (1 - t) * t * t * b + t ** 3 * q;
    this.curve((t) => [at(x0, ax, bx, x, t), at(y0, ay, by, y, t)]);
  }
  ellipse(x: number, y: number, rx: number, ry: number, rot = 0, a0 = 0, a1 = Math.PI * 2) {
    const whole = Math.abs(a1 - a0) >= Math.PI * 2 - 1e-6, c = Math.cos(rot), s = Math.sin(rot);
    if (whole) this.subs.push({ xy: [], closed: true });
    for (let i = 0; i <= 24; i++) {
      const t = a0 + ((a1 - a0) * i) / 24, u = Math.cos(t) * rx, v = Math.sin(t) * ry;
      this.lineTo(x + u * c - v * s, y + u * s + v * c);
    }
    if (whole) this.subs.push({ xy: [], closed: false });
  }
  arc(x: number, y: number, r: number, a0 = 0, a1 = Math.PI * 2) {
    this.ellipse(x, y, r, r, 0, a0, a1);
  }
  rect(x: number, y: number, w: number, h: number) {
    this.subs.push({ xy: [x, y, x + w, y, x + w, y + h, x, y + h], closed: true });
  }
  closePath() {
    this.last.closed = true;
  }
  /** Os tracinhos do caminho: `on` com risco, `off` sem. */
  dashed(on: number, off: number): DotPath {
    const out = new DotPath();
    for (const { xy, closed } of this.subs) {
      const n = xy.length;
      let s = 0;
      for (let i = 0; i + 3 < n + (closed ? 2 : 0); i += 2) {
        const ax = xy[i], ay = xy[i + 1], dx = xy[(i + 2) % n] - ax, dy = xy[(i + 3) % n] - ay, l = Math.hypot(dx, dy);
        for (let t = -(s % (on + off)); t < l; t += on + off) {
          const a = Math.max(0, t), b = Math.min(l, t + on);
          if (b > a) out.subs.push({ xy: [ax + (dx * a) / l, ay + (dy * a) / l, ax + (dx * b) / l, ay + (dy * b) / l], closed: false });
        }
        s += l;
      }
    }
    return out;
  }
  addPath(p: DotPath, m: { a: number; b: number; c: number; d: number; e: number; f: number } = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }) {
    for (const { xy, closed } of p.subs) {
      const out: number[] = [];
      for (let i = 0; i < xy.length; i += 2) out.push(xy[i] * m.a + xy[i + 1] * m.c + m.e, xy[i] * m.b + xy[i + 1] * m.d + m.f);
      this.subs.push({ xy: out, closed });
    }
  }
}

/** A cor do canvas em número (0xrrggbb) e a transparência, ou null (um degradê). */
function solid(s: unknown): { rgb: number; a: number } | null {
  if (typeof s !== 'string') return null;
  if (s[0] === '#') return { rgb: parseInt(s.length === 4 ? s.slice(1).replace(/./g, '$&$&') : s.slice(1), 16), a: 1 };
  const m = s.match(/[\d.]+/g);
  return m ? { rgb: (Math.round(+m[0]) << 16) | (Math.round(+m[1]) << 8) | Math.round(+m[2]), a: m.length > 3 ? +m[3] : 1 } : null;
}
/** O quase opaco conta como a cor do ponto; o transparente (a sombra, o brilho, o borrão) não troca quem está ali. */
const SOLID = 0.9;

/** Uma tela de pontos (de `h` em `h` cm, com o pé dela em `ox`, `oy`): em cada um, a última cor opaca pintada (-1: nada). */
export class Dots {
  readonly color: Int32Array;
  constructor(readonly ox: number, readonly oy: number, readonly nx: number, readonly ny: number, readonly h: number) {
    this.color = new Int32Array(nx * ny).fill(-1);
  }
  /** Os pontos dentro do caminho, linha por linha (`paint` recebe o lugar de cada um). */
  private inPath(p: DotPath, evenodd: boolean, paint: (i: number) => void) {
    const { ox, oy, nx, ny, h } = this;
    const rows: { x: number; w: number }[][] = [];
    for (const { xy } of p.subs) {
      const n = xy.length;
      for (let i = 0; i < n; i += 2) {
        const ax = xy[i], ay = xy[i + 1], bx = xy[(i + 2) % n], by = xy[(i + 3) % n];
        if (ay === by) continue;
        const j0 = Math.max(0, Math.ceil((Math.min(ay, by) - oy) / h)), j1 = Math.min(ny - 1, Math.ceil((Math.max(ay, by) - oy) / h) - 1);
        for (let j = j0; j <= j1; j++) (rows[j] ??= []).push({ x: ax + ((bx - ax) * (oy + j * h - ay)) / (by - ay), w: by > ay ? 1 : -1 });
      }
    }
    rows.forEach((row, j) => {
      row.sort((a, b) => a.x - b.x);
      let w = 0;
      for (let k = 0; k + 1 < row.length; k++) {
        w += row[k].w;
        if (evenodd ? k % 2 : !w) continue;
        const i1 = Math.min(nx - 1, Math.floor((row[k + 1].x - ox) / h));
        for (let i = Math.max(0, Math.ceil((row[k].x - ox) / h)); i <= i1; i++) paint(j * nx + i);
      }
    });
  }
  /** Os pontos a menos de `r` do risco do caminho. */
  private onLine(p: DotPath, r: number, paint: (i: number) => void) {
    const { ox, oy, nx, ny, h } = this;
    for (const { xy, closed } of p.subs) {
      const n = xy.length;
      for (let i = 0; i + 3 < n + (closed ? 2 : 0); i += 2) {
        const ax = xy[i], ay = xy[i + 1], bx = xy[(i + 2) % n], by = xy[(i + 3) % n];
        const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
        const i1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx) + r - ox) / h)), j1 = Math.min(ny - 1, Math.floor((Math.max(ay, by) + r - oy) / h));
        for (let q = Math.max(0, Math.ceil((Math.min(ay, by) - r - oy) / h)); q <= j1; q++) {
          for (let k = Math.max(0, Math.ceil((Math.min(ax, bx) - r - ox) / h)); k <= i1; k++) {
            const x = ox + k * h - ax, y = oy + q * h - ay, t = L > 0 ? Math.max(0, Math.min(1, (x * dx + y * dy) / L)) : 0;
            if ((x - dx * t) ** 2 + (y - dy * t) ** 2 <= r * r) paint(q * nx + k);
          }
        }
      }
    }
  }
  /** O contexto de canvas que pinta aqui (só o que o desenho dos bichos usa). */
  ctx(): unknown {
    type State = { fillStyle: unknown; strokeStyle: unknown; lineWidth: number; globalAlpha: number; globalCompositeOperation: string; dash: number[]; clip: Uint8Array | null };
    let st: State = { fillStyle: '#000', strokeStyle: '#000', lineWidth: 1, globalAlpha: 1, globalCompositeOperation: 'source-over', dash: [], clip: null };
    const stack: State[] = [];
    let path = new DotPath();
    const put = (style: unknown, run: (paint: (i: number) => void) => void) => {
      const c = solid(style);
      if (!c || c.a * st.globalAlpha < SOLID || st.globalCompositeOperation !== 'source-over') return;
      run((i) => {
        if (!st.clip || st.clip[i]) this.color[i] = c.rgb;
      });
    };
    const box = (...r: [number, number, number, number]) => {
      const p = new DotPath();
      p.rect(...r);
      return p;
    };
    const line = (p: DotPath) => put(st.strokeStyle, (paint) => this.onLine(st.dash.length ? p.dashed(st.dash[0], st.dash[1]) : p, st.lineWidth / 2, paint));
    const own: Record<string, unknown> = {
      save: () => stack.push({ ...st }),
      restore: () => {
        st = stack.pop() ?? st;
      },
      beginPath: () => {
        path = new DotPath();
      },
      setLineDash: (d: number[]) => {
        st.dash = [...d];
      },
      fill: (a?: unknown, b?: unknown) => {
        const p = a instanceof DotPath ? a : path;
        put(st.fillStyle, (paint) => this.inPath(p, a === 'evenodd' || b === 'evenodd', paint));
      },
      stroke: (a?: unknown) => line(a instanceof DotPath ? a : path),
      fillRect: (...r: [number, number, number, number]) => put(st.fillStyle, (paint) => this.inPath(box(...r), false, paint)),
      strokeRect: (...r: [number, number, number, number]) => line(box(...r)),
      clip: (a?: unknown) => {
        const was = st.clip, mask = new Uint8Array(this.color.length);
        this.inPath(a instanceof DotPath ? a : path, false, (i) => {
          if (!was || was[i]) mask[i] = 1;
        });
        st.clip = mask;
      },
      createRadialGradient: () => ({ addColorStop: () => undefined }),
      createLinearGradient: () => ({ addColorStop: () => undefined }),
    };
    return new Proxy({}, {
      get: (_, k: string) => {
        if (k in own) return own[k];
        if (k in st) return st[k as keyof State];
        const f = (path as unknown as Record<string, unknown>)[k];
        if (typeof f === 'function') return (...args: unknown[]) => (path as unknown as Record<string, (...a: unknown[]) => void>)[k](...args);
        return undefined;
      },
      set: (_, k: string, v) => {
        (st as Record<string, unknown>)[k] = v;
        return true;
      },
    });
  }
  /**
   * Pinta a malha da Cuca como a placa: os triângulos na ordem deles, os de costas fora, e o contorno alargado na tela
   * (a conta do pintura3d.js). `deg`: o giro da câmera (a malha gira junto, e a câmera fica a de sempre); `fr`: o quadro
   * gravado (a chefe volta ao tamanho das outras, em volta do pé).
   */
  mesh(m: Sent, cam: Cam, fr: { foot: Vec; size: number }, deg = 0) {
    const { ox, oy, nx, ny, h, color } = this, f0 = fr.foot;
    const c = Math.cos(deg * DEG), s = Math.sin(deg * DEG);
    const project = (x: number, y: number, z: number) => cam.p({ x: x * c - z * s, y: x * s + z * c, z: y });
    const back = (v: number, at: number) => at + (v - at) / fr.size;
    const nv = m.P.length / 3, X = new Float64Array(nv), Y = new Float64Array(nv), L = cam.lightScreen;
    for (let v = 0; v < nv; v++) {
      const q = project(back(m.P[v * 3], f0.x), back(m.P[v * 3 + 1], f0.z), back(m.P[v * 3 + 2], f0.y));
      const ink = (m.C1[v * 4 + 3] / 255) * INK_MAX;
      if (ink > 0) {
        const n = project(m.N[v * 3], m.N[v * 3 + 1], m.N[v * 3 + 2]), l = Math.max(1e-3, Math.hypot(n.x, n.y));
        const k = (ink * (1 + 0.5 * Math.max(0, -(n.x * L.x + n.y * L.y) / l))) / l;
        q.x += n.x * k;
        q.y += n.y * k;
      }
      X[v] = q.x;
      Y[v] = q.y;
    }
    for (let f = 0; f < m.I.length; f += 3) {
      const a = m.I[f], b = m.I[f + 1], d = m.I[f + 2];
      if (m.C0[a * 4 + 3] < SOLID * 255 || m.C2[a * 4 + 3]) continue;
      // (a frente: a volta ao contrário do relógio, com o y da tela para baixo)
      const area = (X[b] - X[a]) * (Y[d] - Y[a]) - (X[d] - X[a]) * (Y[b] - Y[a]);
      if (!(area < 0)) continue;
      const rgb = (m.C0[a * 4] << 16) | (m.C0[a * 4 + 1] << 8) | m.C0[a * 4 + 2];
      const i1 = Math.min(nx - 1, Math.floor((Math.max(X[a], X[b], X[d]) - ox) / h)), j1 = Math.min(ny - 1, Math.floor((Math.max(Y[a], Y[b], Y[d]) - oy) / h));
      for (let j = Math.max(0, Math.ceil((Math.min(Y[a], Y[b], Y[d]) - oy) / h)); j <= j1; j++) {
        for (let i = Math.max(0, Math.ceil((Math.min(X[a], X[b], X[d]) - ox) / h)); i <= i1; i++) {
          const x = ox + i * h, y = oy + j * h;
          const u = (X[b] - X[a]) * (y - Y[a]) - (x - X[a]) * (Y[b] - Y[a]), w = (X[d] - X[b]) * (y - Y[b]) - (x - X[b]) * (Y[d] - Y[b]);
          if (u > 0 || w > 0 || (X[a] - X[d]) * (y - Y[d]) - (x - X[d]) * (Y[a] - Y[d]) > 0) continue;
          color[j * nx + i] = rgb;
        }
      }
    }
  }
}
/** Uma tela em volta do pé da Cuca, onde cabe ela com a colher erguida e as notas (cm). */
export function dotsAround(cam: Cam, foot: Vec): Dots {
  const f = cam.p(foot);
  return new Dots(f.x - 130, f.y - 230, 300, 340, 0.9);
}
/** O que o 2.5D pinta: `c` na câmera `cam`, com o que vem por cima do bicho pronto (as notas, as faíscas). */
export function paint25(c: Cuca, cam: Cam): Dots {
  const dots = dotsAround(cam, { ...c.pos, z: c.groundZ }), ctx = dots.ctx(), p = c.parts(cam);
  p.paint!(ctx, c.flash());
  if (p.after) p.after(ctx);
  return dots;
}
/**
 * A mesma Cuca vista da câmera girada `deg` graus, desenhada pelo 2.5D: ela, o herói e o caldeirão girados junto na câmera
 * de sempre, com a colher na mão que ela tem sem girar (o `_rig` vê a câmera de sempre girada com ela).
 */
export function turnedCuca(W: World, pose: (c: Cuca, near?: Near) => void, yaw: number, deg: number): Cuca {
  const c = Math.cos(deg * DEG), s = Math.sin(deg * DEG);
  const turn = (q: Vec) => ({ x: q.x * c - q.y * s, y: q.x * s + q.y * c, z: q.z });
  const t = W.create((yaw + deg) * DEG);
  pose(t, { hero: turn({ ...HERO_FAR.hero, z: 0 }) });
  const own = t._rig, toCamera = turn(new W.Camera().toCamera);
  t._rig = function (this: Cuca, cam?: unknown) {
    return own.call(this, cam ? Object.create(cam as object, { toCamera: { value: toCamera } }) : cam);
  };
  return t;
}
/**
 * Dos pontos de `a` que têm algo pintado aqui ou lá, quantos têm uma cor que não aparece em `b` a menos de `r` pontos
 * dali (a beirada de uma peça pode cair um pouco para o lado).
 */
export function unlikeDots(a: Dots, b: Dots, r: number): { n: number; bad: number[] } {
  const bad: number[] = [];
  let n = 0;
  const same = (p: number, q: number) => p === q || (p >= 0 && q >= 0 && [16, 8, 0].every((s) => Math.abs(((p >> s) & 255) - ((q >> s) & 255)) <= 6));
  for (let j = r; j < a.ny - r; j++) {
    for (let i = r; i < a.nx - r; i++) {
      const k = j * a.nx + i, c = a.color[k];
      if (c < 0 && b.color[k] < 0) continue;
      n++;
      let ok = false;
      for (let y = -r; y <= r && !ok; y++) for (let x = -r; x <= r && !ok; x++) ok = same(c, b.color[k + y * a.nx + x]);
      if (!ok) bad.push(k);
    }
  }
  return { n, bad };
}
