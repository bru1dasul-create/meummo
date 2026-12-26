// Tipos do casco3d.js (só para os testes em TypeScript).
/** Quantos pontos cabem numa nuvem. */
export const HULL_MAX: number;
export type Hull = { tri: Uint16Array; used: Uint16Array };
export function hullTris(X: ArrayLike<number>, n: number): Hull | null;
