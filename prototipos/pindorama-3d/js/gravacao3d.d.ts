// Tipos do gravacao3d.js (o teste 3D é JavaScript, como o protótipo; isto é só para os testes em TypeScript).

export type GamePoint = { x: number; y: number; z: number };
/** Cor [r, g, b, a]: 0-255 e a transparência de 0 a 1. */
export type Rgba = [number, number, number, number];
export type Look = { base: string; shade?: string; light?: string };
/**
 * Uma peça gravada. Os números dela ficam nas listas do quadro; `pts` (e `c`, `u`, `v`: o meio e os eixos da elipse, do
 * anel e do brilho) monta os pontos em objetos a cada leitura, para os testes.
 */
export type CaptureItem = {
  /** Volume, braço, pelo, polígono, risco, risco com contorno, elipse, anel (elipse riscada) ou degradê redondo. */
  kind: 'vol' | 'limb' | 'fur' | 'poly' | 'line' | 'tube' | 'ell' | 'ring' | 'glow';
  /** O lugar dela em `items`. */
  id: number;
  /** De que parte do desenho do 2.5D ela é (0, 1, 2...); -1: fora delas; -2: por cima do bicho pronto (as notas, as faíscas). */
  group: number;
  /** O primeiro ponto dela na lista do quadro (`P`, do volume; `Q`, do resto) e quantos são. */
  at: number;
  np: number;
  readonly pts: GamePoint[];
  readonly c: GamePoint;
  readonly u: GamePoint;
  readonly v: GamePoint;
  /** Do volume, do braço e do pelo: os tons, e os mesmos clareados pelo clarão do golpe. */
  look: Look | null;
  tint: Look | null;
  /** Do braço: os raios das duas pontas (cm) e se a de cá é reta (a boca da manga). */
  r0: number;
  r1: number;
  blunt: boolean;
  /** Do detalhe: o volume onde foi pintado (o lugar dele em `items`; -1: solto) e se por dentro dele (pega a sombra dele). */
  owner: number;
  shaded: boolean;
  /** A cor (do volume, null), a transparência e o número do caminho do canvas. */
  col: Rgba | null;
  a: number;
  path: number;
  /** A largura do risco e a do contorno (cm), a cor do contorno (null: a tinta de sempre) e a transparência dele. */
  w: number;
  ink: number;
  inkCol: Rgba | null;
  inkA: number;
  inkLine: boolean;
  /** Da elipse e do anel: o giro na tela e o achatado. */
  rot: number;
  ratio: number;
  /** Do risco: onde começam os trechos dele em `R` e quantos são. */
  run: number;
  nr: number;
  /** O brilho em volta: o alcance (cm) e a cor. Do degradê: a cor da beirada. */
  glow: number;
  glowCol: Rgba | null;
  /** Soma luz (o 'lighter' do canvas). */
  add: boolean;
};
export type CaptureFrame = {
  items: CaptureItem[];
  /** Os pontos dos volumes e os das outras peças (cm, do jogo, de 3 em 3). */
  P: Float64Array;
  Q: Float64Array;
  /** O fim de cada trecho dos riscos, em pontos da peça. */
  R: Int32Array;
  /** A ordem da pintura: o lugar em `items` de cada peça (só as `nseq` primeiras valem). */
  seq: Int32Array;
  nseq: number;
  /** Quantas coisas do desenho a gravação não entendeu (0: o desenho inteiro está aqui). */
  miss: number;
  foot: GamePoint;
  size: number;
  /** De onde a câmera que gravou olhava (unitário, para a câmera). */
  view: GamePoint | null;
  /** A colher: a parte do desenho que é ela com a mão (-1: não tem) e o lugar da concha (cm, do jogo). */
  tool: { group: number; x: number; y: number; z: number };
};

/** A `group` do que o 2.5D pinta por cima do bicho pronto. */
export const AFTER: -2;
export function parseColor(s: unknown): Rgba | null;
/** A lista `L` com lugar para `need` números (ela mesma, ou uma maior com o que ela tinha). */
export function room<T extends Float64Array | Int32Array>(L: T, need: number): T;
/** Põe a gravação no desenho dos bichos do 2.5D (uma vez por PD). */
export function installCapture(PD: unknown): void;
/**
 * Grava um quadro do desenho do bicho (sem mudar nada dele); `view`: de onde a câmera do jogo olha (sem ela, a cara);
 * `old`: um quadro que ninguém usa mais, para reaproveitar (ele passa a ser o novo; sem ele, um quadro novo); `zoom`: o
 * da câmera do jogo (px por cm; 1 sem ele): a grossura dos riscos e os detalhes que o 2.5D pinta nele.
 */
export function captureCreature(PD: unknown, creature: unknown, view?: GamePoint | null, old?: CaptureFrame | null, zoom?: number): CaptureFrame;
/** Roda `fn` com o lado do bicho (a mão da colher) escolhido pela câmera de sempre, como na gravação. */
export function withRestSide<T>(PD: unknown, creature: unknown, fn: () => T): T;
/** Quantas peças de cada tipo (os detalhes pintados num volume com `@`: 'ell@'). */
export function summarize(frame: CaptureFrame): Record<string, number>;
