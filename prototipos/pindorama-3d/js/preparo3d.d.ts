// Tipos de preparo3d.js (para os testes em TypeScript).

export type PrepStep = (() => void) & { heavy?: boolean; kind?: string; fresh?: boolean; wait?: () => boolean };

/** Uma tarefa do chão (floorTilesLazy, chao3d.js): devolve a textura do pedaço quando termina ele. */
export type PrepJob = (() => unknown) & { floor?: string; fresh?: boolean };

/** A lista da preparação, na ordem: o chão fino, os bonecos, o chão grosso e o resto (`tail`). */
export function prepList(p: { jobs: PrepJob[]; figures?: () => void; tail?: PrepStep[]; onTex: (tex: unknown) => void }): PrepStep[];

export function prepRun(
  q: { steps: PrepStep[]; heavyQ: Array<() => void>; idle?: PrepStep[]; slowKinds: Set<string>; fastKinds: Set<string>; strikes: Map<string, number> },
  o: { heavyOk: boolean; until: number; heavyMs: number; now?: () => number },
): boolean;

/** Uma volta da Cuca de mentira: a pose, o giro da câmera (graus) e se, depois das partes, vem o corpo inteiro. */
export type CucaRound = { pose: string; turn?: number; whole?: boolean };
export const CUCA_ROUNDS: CucaRound[];
/** As partes do corpo de cada volta e as da de verdade (null: o corpo inteiro). */
export const CUCA_PARTS: number[];
export const CUCA_REAL: Array<number | null>;

/** Uma Cuca de mentira (o bicho do 2.5D) já na pose: 'mexendo', 'aviso' ou 'cantando'. */
export function cucaPose(PD: unknown, pose: string): unknown;
/** Roda `fn` com o bicho pintando só a parte `k` do corpo (null: o corpo inteiro). */
export function paintOnly<T>(creature: unknown, k: number | null, fn: () => T): T;

export type CucaWarmupDeps<C, F, B extends { dispose(): void }> = {
  fake: (pose: string) => C;
  real: (done: Set<unknown>) => { id: unknown; c: C } | null;
  bicho: (id?: unknown) => B;
  capture: (c: C, part: number | null, turn: number) => F;
  update: (b: B, frame: F, c: C) => void;
};
export class CucaWarmup<C, F, B extends { dispose(): void }> {
  constructor(d: CucaWarmupDeps<C, F, B>, o?: { rounds?: CucaRound[]; parts?: number[]; real?: Array<number | null>; realAfter?: number });
  /** Quantas voltas da de mentira acabaram. */
  round: number;
  /** As de verdade já montadas (os ids). */
  built: Set<unknown>;
  /** O último pedaço rodou algum código pela primeira vez. */
  fresh: boolean;
  get pending(): boolean;
  get cold(): boolean;
  step(realOnly?: boolean): boolean;
  dispose(): void;
}
