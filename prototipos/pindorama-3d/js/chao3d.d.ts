// Tipos do chao3d.js (para os testes em TypeScript e para quem confere os nomes do 3D).
import type * as THREE from 'three';

export type FloorRect = { x0: number; y0: number; x1: number; y1: number };
/** A matriz que desfaz a do chão do 2.5D: composta com a groundMatrix da câmera, [s, 0, 0, s, −s·x0, −s·y0]. */
export function floorMatrix(cam: { zoom: number; sinP: number }, s: number, R: FloorRect): [number, number, number, number, number, number];
/** O chão do 2.5D de `R` visto de cima, `s` px por cm, numa tela. */
export function paintFloorTopDown(PD: unknown, map: unknown, props: unknown[], R: FloorRect, s: number, dpr?: number): HTMLCanvasElement;
/** Uma tarefa do chão aos poucos: pinta um bloco (a última de um pedaço devolve a textura dele). `fresh`: a do 1º bloco de
 * cada pedaço (o 1º desenho na tela dele); `floor`: de qual chão é ('fino' ou 'grosso'), posto por quem monta (toca3d.js). */
export type FloorJob = (() => THREE.Texture | null) & { fresh?: boolean; floor?: 'fino' | 'grosso' };
/** O chão de `R` aos poucos: os pedaços (no grupo) e as tarefas que pintam um bloco cada (a última de um pedaço devolve a textura dele). */
export function floorTilesLazy(
  PD: unknown,
  map: unknown,
  props: unknown[],
  R: FloorRect,
  s: number,
  maxPx: number,
  material: (tex: THREE.Texture) => THREE.Material,
  dpr?: number,
  block?: number,
): { group: THREE.Group; jobs: FloorJob[] };
/** A altura (px) de cada faixa da subida da textura do chão para a placa de vídeo. */
export const FLOOR_STRIP: number;
/** As subidas da textura de um pedaço do chão, uma faixa por tarefa (a última faz os mipmaps e solta a tela). */
export function floorUploadSteps(gl: THREE.WebGLRenderer, tex: THREE.Texture, strip?: number): (() => void)[];
/** A cor com que o 2.5D escurece o chão na sombra do sol (ground.js). */
export const SHADE_RGB: string;
/** A máscara das sombras do sol de `R`, `s` px por cm (branco, com as sombras na cor SHADE_RGB). */
export function paintSunMask(props: unknown[], R: FloorRect, s: number): HTMLCanvasElement;
/** O chão de `R` de uma vez (não usado no jogo: o preparo usa o floorTilesLazy). */
export function floorTiles(PD: unknown, map: unknown, props: unknown[], R: FloorRect, s: number, maxPx: number, material: (tex: THREE.Texture) => THREE.Material, dpr?: number): THREE.Group;
