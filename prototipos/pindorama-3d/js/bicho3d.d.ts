// Tipos do bicho3d.js (o teste 3D é JavaScript, como o protótipo; isto é só para os testes em TypeScript).
import type * as THREE from 'three';

export type GamePoint = { x: number; y: number; z: number };
/** Cor [r, g, b, a]: 0-255 e a transparência de 0 a 1. */
export type Rgba = [number, number, number, number];
export type Look = { base: string; shade?: string; light?: string };
/** De que parte do desenho do 2.5D a peça é (a saia, o braço de lá, o tronco, a colher, a cabeça: 0, 1, 2...); -1: fora. */
type Part = { group: number };
type Owned = { owner: number; shaded: boolean; col: Rgba; a: number; path: number; ink: number } & Part;
/**
 * Uma peça gravada. `pts` (e `c`, `u`, `v`: o meio e os eixos da elipse e do anel) monta os pontos em objetos a cada
 * leitura, para os testes; a malha lê direto das listas do quadro. Do braço, `pts` são as duas pontas (raios r0 e r1).
 */
export type CaptureItem =
  | ({ kind: 'vol'; id: number; pts: GamePoint[]; look: Look } & Part)
  | ({ kind: 'limb'; id: number; pts: GamePoint[]; r0: number; r1: number; look: Look } & Part)
  | ({ kind: 'poly'; id: number; pts: GamePoint[] } & Owned)
  | ({ kind: 'ell' | 'ring'; id: number; c: GamePoint; u: GamePoint; v: GamePoint; pts: GamePoint[]; rot: number; ratio: number; w: number } & Owned)
  | ({ kind: 'line' | 'tube'; id: number; pts: GamePoint[]; w: number; inkLine: boolean } & Owned);
export type CaptureFrame = {
  items: CaptureItem[];
  /** Quantas vezes algo não bateu (0: a gravação entendeu o desenho inteiro). */
  miss: number;
  foot: GamePoint;
  size: number;
  /** De onde a câmera que gravou olhava (unitário, para a câmera). */
  view: GamePoint | null;
  /**
   * A ordem da pintura entre as partes vale para a câmera que gravou: a gravação troca, enquanto pinta, a conta da
   * ordem do 2.5D (`PD.creatures.byDepth`, feita sempre da câmera de sempre) pela mesma conta feita desta câmera. Sem a
   * troca (outro jeito de pintar, ou `PD.creatures` congelado), só perto da câmera de sempre.
   */
  restOrder: boolean;
  /**
   * A parte que o 2.5D pinta atrás do tronco (o braço de lá) e que, desta câmera, fica do lado de cá: a gravação deixa a
   * colher na mão que a câmera de sempre escolhe, e o 2.5D, desta câmera, a poria na outra. −1: nenhuma (a colher na mão
   * de sempre, ou um bicho sem esse lado); também quando essa parte não aceitou a troca do desenho e as peças dela ficaram
   * sem parte (aí `restOrder` é false).
   */
  nearPart: number;
};

export function parseColor(s: unknown): Rgba | null;
/** Põe a gravação no desenho dos bichos do 2.5D (uma vez por PD). */
export function installCapture(PD: unknown): void;
/**
 * Grava um quadro do desenho do bicho (sem mudar nada dele); `view`: de onde a câmera do jogo olha (sem ela, a cara);
 * `old`: um quadro que ninguém usa mais, para reaproveitar (ele passa a ser o novo; sem ele, um quadro novo).
 */
export function captureCreature(PD: unknown, creature: unknown, view?: GamePoint | null, old?: CaptureFrame | null): CaptureFrame;
/** Roda `fn` com o lado do bicho (a mão da colher) escolhido pela câmera de sempre, como na gravação. */
export function withRestSide<T>(PD: unknown, creature: unknown, fn: () => T): T;
/** Quantas peças de cada tipo (os detalhes pintados num volume com `@`: 'ell@'). */
export function summarize(frame: CaptureFrame): Record<string, number>;
export class Bicho3D {
  constructor(mats: { toon: THREE.Material; ink: THREE.Material });
  group: THREE.Group;
  mesh: THREE.Mesh;
  inkMesh: THREE.Mesh;
  verts: number;
  tris: number;
  /** Quantos cascos foram refeitos (o total) e no último quadro. */
  rebuilds: number;
  lastRebuilds: number;
  /** Os volumes guardados entre os quadros (a cor de cada um, quantos pontos tem e as formas de casco). */
  slots: { base: string | undefined; n: number; shapes: unknown[] }[];
  /** O último quadro gravado, para quem grava reaproveitar no próximo (captureCreature, `old`). */
  frame: CaptureFrame | null;
  /** Quantos pontos do último quadro foram puxados para a frente do quadro do caldeirão. */
  pulled: number;
  /** O quanto a malha avança no chão para o lado da câmera a partir do pé (cm), com o puxão do caldeirão. */
  front: number;
  /** Quantas peças do último quadro foram para a frente de quem estava embaixo delas (o caldo na concha, a mão no braço). */
  overPushed: number;
  /** Quantos atributos subiram para a placa de vídeo no último quadro (2 a 6: as cores e o índice só quando mudam). */
  uploads: number;
  /**
   * Monta a pose do quadro gravado; `inkW`: a largura do contorno do Birim (cm); `pull`: a boca do caldeirão (o que fica
   * dentro dela vai para a frente do quadro dele, só na profundidade e na mesma ordem).
   */
  update(frame: CaptureFrame, inkW?: number, pull?: { x: number; y: number; r: number; front: number } | null): void;
  dispose(): void;
}
