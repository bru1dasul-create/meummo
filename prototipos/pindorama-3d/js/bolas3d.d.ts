// Tipos do bolas3d.js (só para os testes em TypeScript).
type P3 = { x: number; y: number; z: number };
type Frame = P3 & { o?: P3; u?: P3 };
export function rigBalls(rig: Record<string, unknown>, hs: number, out: number[], lite?: boolean): number[];
export function creatureBalls(parts: { groups: { noShadow?: boolean; balls: { c: P3; r: number }[] }[] } | null | undefined, max: number, out: number[], size?: number, foot?: P3 | null): number[];
export function groupSphere(balls: number[]): { cx: number; cy: number; cz: number; R: number };
export type ShadowGroup = { balls: number[]; dist: number; hero: boolean; away?: boolean };
export function pickShadowGroups<T extends ShadowGroup>(groups: T[], maxSpheres: number, maxGroups: number): T[];
export type { Frame };
