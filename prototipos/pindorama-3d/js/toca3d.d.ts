// Tipos do toca3d.js (só para os testes em TypeScript).
type Rect = { x0: number; y0: number; x1: number; y1: number };
export const TOCA_AREA: string;
export function tocaRect(map: { areas?: ({ name: string } & Rect)[] }): Rect | null;
export function rockThin(o: { x: number; y: number; h: number }, yaw: number, fwd: { x: number; y: number }, rect: Rect | null): number;
export const NEAR: number;
export const BOARD_PUSH: Record<string, number>;
export const BOARD_PUSH_DEFAULT: number;
export const CAULDRON_RIM: number;
export function grow(R: Rect, m: number, map: { w: number; h: number }): Rect;
export function fineRect(map: { w: number; h: number; shapes?: unknown[] }, rect: Rect): Rect;
export function propCenter(d: { x?: number; y?: number; x0?: number; y0?: number; x1?: number; y1?: number }): { x: number; y: number };
type Painter = { paint?: unknown; box?: unknown; fades?: boolean };
export function boardProps<D extends { kind: string; x?: number; y?: number; x0?: number; y0?: number; x1?: number; y1?: number }>(
  props: D[] | null | undefined,
  R: Rect | null,
  find: (kind: string) => Painter | null | undefined,
): { list: { d: D; fl: Painter; x: number; y: number; push: number }[]; missing: string[] };
export type WindowCandidate = { x: number; y: number; hero?: boolean; covered?: boolean };
export function pickWindows<T extends WindowCandidate>(list: T[], max?: number): T[];
export const ORDER: { rocks: number; figures: number; rocksWindow: number; fine: number; coarse: number; back: number; boards: number; bichos: number; ghosts: number };
export const MAX_WINDOWS: number;
export const WINDOW: Record<string, { value: unknown }>;
export const WINDOW_GLSL: string;
export const DECAL: { uDecal: { value: unknown }; uDecalOn: { value: number } };
export function openingGeometry(geo: unknown): {
  geometry: { attributes: Record<string, unknown>; index: { array: ArrayLike<number> }; drawRange: { start: number; count: number } };
  set(list: number[]): void;
};
export function bakeFireShadow(renderer: unknown, casters: unknown[], firePos: unknown, size: number): unknown;
export function buildToca(PD: unknown, view: unknown, opts?: { fine?: number; coarse?: number; fineMax?: number }): unknown;
