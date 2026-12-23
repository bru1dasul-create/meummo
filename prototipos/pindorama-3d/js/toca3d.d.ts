// Tipos do toca3d.js (só para os testes em TypeScript).
type Rect = { x0: number; y0: number; x1: number; y1: number };
export const TOCA_AREA: string;
export function tocaRect(map: { areas?: ({ name: string } & Rect)[] }): Rect | null;
export function rockThin(o: { x: number; y: number; h: number }, yaw: number, fwd: { x: number; y: number }, rect: Rect | null): number;
export const MAX_WINDOWS: number;
export const WINDOW: Record<string, { value: unknown }>;
export const WINDOW_GLSL: string;
export const DECAL: { uDecal: { value: unknown }; uDecalOn: { value: number } };
export function bakeFireShadow(renderer: unknown, casters: unknown[], firePos: unknown, size: number): unknown;
export function buildToca(PD: unknown, view: unknown, opts?: { fine?: number; coarse?: number }): unknown;
