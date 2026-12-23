// Tipos de preparo3d.js (para os testes em TypeScript).

export type PrepStep = (() => void) & { heavy?: boolean; kind?: string; fresh?: boolean; wait?: () => boolean };

/** Uma tarefa do chão (floorTilesLazy, chao3d.js): devolve a textura do pedaço quando termina ele. */
export type PrepJob = (() => unknown) & { floor?: string; fresh?: boolean };

/** A lista da preparação, na ordem: o chão fino, os bonecos, o chão grosso e o resto (`tail`). */
export function prepList(p: { jobs: PrepJob[]; figures?: () => void; tail?: PrepStep[]; onTex: (tex: unknown) => void }): PrepStep[];

export function prepRun(
  q: { steps: PrepStep[]; heavyQ: Array<() => void>; slowKinds: Set<string>; fastKinds: Set<string>; strikes: Map<string, number> },
  o: { heavyOk: boolean; until: number; heavyMs: number; now?: () => number },
): boolean;
