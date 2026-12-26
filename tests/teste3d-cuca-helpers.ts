// O que os testes da Cuca 3D (teste3d-cuca*.test.ts, da [arte]) têm em comum: o desenho 2.5D dela numa caixa de areia, as
// poses, a câmera do jogo girada e um canvas de mentira que anota a pintura.

import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import * as THREE from 'three';

export type Vec = { x: number; y: number; z: number };
export type Rig = { side: number; hf: Vec; s: Vec };
export type Cuca = {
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
export type Cam = { zoom: number; toCamera: Vec };
export type World = { PD: unknown; create: (yaw: number) => Cuca; Camera: new () => Cam; paint: Record<string, unknown> };

/** Um caminho de mentira (o Path2D do navegador): aceita qualquer traço. */
class FakePath {
  constructor() {
    return new Proxy(this, { get: (target, prop) => (prop in target ? (target as Record<string | symbol, unknown>)[prop] : () => undefined) });
  }
}

/** O 2.5D numa caixa de areia (cada chamada, um novo: a gravação instalada num não vaza para o outro). */
export function loadPD(): World {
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

export const DEG = Math.PI / 180;
/** O herói longe: ela fica no lugar dela, olhando para a frente. */
export const HERO_FAR = { hero: { x: 5000, y: 5000 } };
export function step(t: Cuca, secs: number): void {
  for (let s = 0; s < secs - 1e-9; s += 1 / 60) t.update(1 / 60, HERO_FAR);
}
export const POSES: Record<string, (c: Cuca) => void> = {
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
export const mats = () => ({ toon: new THREE.MeshBasicMaterial(), ink: new THREE.MeshBasicMaterial() });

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
