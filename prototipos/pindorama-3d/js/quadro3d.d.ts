// Tipos do quadro3d.js (só para os testes em TypeScript).
type Size = { w: number; h: number };
export function packShelves(sizes: Size[], W: number, maxH: number, pad?: number): { at: ({ x: number; y: number } | null)[]; height: number };
export function atlasSize(sizes: Size[], maxH: number, pad?: number): { W: number; H: number; at: ({ x: number; y: number } | null)[] };
export class Boards {
  constructor(scene: unknown);
}
export class StaticBoards {
  constructor(scene: unknown, maxTexture?: number, opts?: { order?: [number, number]; always?: boolean });
}
