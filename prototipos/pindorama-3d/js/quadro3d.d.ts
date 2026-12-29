// Tipos do quadro3d.js (só para os testes em TypeScript).
import type * as THREE from 'three';

type Size = { w: number; h: number };
export function packShelves(sizes: Size[], W: number, maxH: number, pad?: number): { at: ({ x: number; y: number } | null)[]; height: number };
export function atlasSize(sizes: Size[], maxH: number, pad?: number): { W: number; H: number; at: ({ x: number; y: number } | null)[] };
/** Um quadro (o `spec` de show/add): a chave, o pé (cm do jogo), a caixa na tela do mundo, a pintura e o empurrão. */
type BoardSpec = {
  key: string;
  anchor: { x: number; y: number; z?: number };
  box: { x0: number; y0: number; x1: number; y1: number };
  paint: (ctx: CanvasRenderingContext2D) => void;
  /** cm para a câmera; ou [embaixo, em cima]: o quadro inclinado */
  push?: number | [number, number];
  plane?: { x: number; y: number; at: { x: number; y: number } } | null;
  /** De pé no chão: o que a pintura tem abaixo do pé fica deitado nele (só na tela dos objetos, StaticBoards). */
  ground?: boolean;
  stamp?: string | null;
  order?: number;
  /** O que é macio vem antes dos bichos 3D (ORDER.under), e não depois de tudo. */
  under?: boolean;
  fade?: number;
  shadowed?: boolean;
  /** (só na tela dos objetos) guarda o lugar sem pintar; e precisa estar pintado já */
  skip?: boolean;
  due?: boolean;
};
/** A câmera do 2.5D, no que os quadros usam. */
type BoardCam = { zoom: number; sinP: number; p(pt: { x: number; y: number; z?: number }): { x: number; y: number } };
/** De quanta opacidade para cima um ponto do quadro é miolo (esconde o que está atrás, em vez de misturar). */
export const MIDDLE: number;
export class Boards {
  constructor(scene: unknown);
  /** Cada quadro, pela chave: as malhas do miolo e do que é macio. */
  list: Map<string, { meshes: THREE.Mesh[] }>;
  /** Os dois materiais de um quadro (o miolo e o que é macio). */
  sampleMaterials(): THREE.ShaderMaterial[];
  begin(cam: BoardCam, camera3: unknown, dpr: number): void;
  show(spec: BoardSpec): void;
  end(): void;
  dispose(): void;
}
export class StaticBoards {
  constructor(scene: unknown, maxTexture?: number, opts?: { order?: [number, number]; always?: boolean });
  /** O lugar de cada um na tela (u, v; a tela sobe virada), da última pintura. */
  slots: ({ u0: number; u1: number; v0: number; v1: number } | null)[];
  meshes: THREE.Mesh[];
  mats: THREE.ShaderMaterial[];
  /** O que é macio antes dos bichos 3D, ou no lugar de sempre. */
  setUnder(under: boolean): void;
  geometry: { attributes: { position: { array: ArrayLike<number> }; uv: { array: ArrayLike<number> } } };
  begin(boards: unknown, stamp: string, hold?: boolean): void;
  add(spec: BoardSpec): void;
  /** Quantos quadros foram na malha (o que está de pé no chão pode ir em dois). */
  end(): number;
  dispose(): void;
}

type Box = { x0: number; y0: number; x1: number; y1: number };
/**
 * A caixa (px da tela) do que `paint` pinta numa tela de mentira: null se não pinta nada, undefined se pinta algo que a
 * conta não sabe medir (aí vale a caixa inteira).
 */
export function paintBounds(paint: (ctx: CanvasRenderingContext2D) => void): Box | null | undefined;
/** O quanto o efeito de nível vai para trás (a parte 'tras') ou para a câmera (a 'frente'), cm. */
export const FX_PUSH: number;
/** A altura do chão (cm) em que a faixa de baixo da parte de trás fica deitada. */
export const FX_FLOOR: number;
/** As caixas do efeito de nível: a parte de trás em duas (o alto e a faixa de baixo) e a da frente. */
export function fxParts(
  box: Box,
  fs: { x: number; y: number },
  zoom: number,
  cosP: number,
  dpr: number,
): { pass: 'tras' | 'frente'; key: string; box: Box; push: number | [number, number] }[];

export function atlasPick(keys: string[], was: Set<string>, near: (i: number, k: number) => boolean, join: number, newCam: boolean, keep?: number): Set<string>;
