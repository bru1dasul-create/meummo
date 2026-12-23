// Tipos do qualidade3d.js (só para os testes em TypeScript).
export type Level = 'alta' | 'media' | 'baixa';
export const LEVELS: Level[];
export const LEVEL_DPR: Record<Level, number>;
export function levelFromUrl(text: string): Level | null;
export const AUTO: { waitMs: number; windowMs: number; limitMs: number };
export class AutoQuality {
  constructor(level?: Level, fixed?: boolean);
  level: Level;
  fixed: boolean;
  drops: number;
  note(intervalMs: number, now: number): Level | null;
  pause(): void;
}
export function median(list: number[]): number;
