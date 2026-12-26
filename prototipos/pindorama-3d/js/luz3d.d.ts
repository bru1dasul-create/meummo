// Tipos do luz3d.js (só para os testes em TypeScript).
import type * as THREE from 'three';

export const LIGHT: {
  uFirePos: { value: THREE.Vector3 };
  uFireColor: { value: THREE.Color };
  uFireK: { value: number };
  uFireGain: { value: number };
  uFireHalf: { value: number };
  uFireR: { value: number };
  uDark: { value: THREE.Texture | null };
  uDarkOn: { value: number };
  uViewPx: { value: THREE.Vector2 };
  uDarkOpen: { value: number };
  uDarkTint: { value: THREE.Vector3 };
  uFireShadow: { value: THREE.Texture | null };
  uFireShadowOn: { value: number };
  uFireFar: { value: number };
  uSph: { value: THREE.Vector4[] };
  uGrp: { value: THREE.Vector4[] };
  uGrpIdx: { value: THREE.Vector2[] };
  uGrpN: { value: number };
};
export const MAX_SPHERES: number;
export const MAX_GROUPS: number;
export function fireFlicker(t: number): number;
type ScreenPoint = { x: number; y: number };
export function waterOnScreen<W>(
  agua: { screenWater(world: W, toScreen: (x: number, y: number) => ScreenPoint, q: number): unknown },
  world: W,
  toScreen: (x: number, y: number) => ScreenPoint,
  w: number,
  h: number,
  margin?: number,
): boolean;
export function darkTint(atm: { dark?: number; night?: number } | null | undefined, out?: number[]): number[];
export function fireFall(d: number, half?: number, R?: number): number;
export const LIGHT_GLSL: string;
export const SRGB_TO_LINEAR_GLSL: string;
export function withLight<T extends Record<string, { value: unknown }>>(own: T): T & typeof LIGHT;
