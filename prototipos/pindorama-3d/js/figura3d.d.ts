// Tipos do figura3d.js (o teste 3D é JavaScript, como o protótipo; isto é só para os testes em TypeScript).
import type * as THREE from 'three';

export type GamePoint = { x: number; y: number; z: number };
export type Ball = { c: THREE.Vector3; r: number };
export type Paint = { base: string; shade?: string; light?: string };
export type Part = { key: string; balls: Ball[]; mat: Paint };

export function toThree(p: GamePoint): THREE.Vector3;
export const FIG_LAYER: number;
export function hullGeometry(balls: Ball[], detail?: number): THREE.BufferGeometry | null;
export function detailFor(balls: Ball[], pxPerCm?: number): number;
export function lightOf(cam: { light: GamePoint }): THREE.Vector3;
export function toonMaterial(light: THREE.Vector3, mat: Paint, opts?: Record<string, unknown>): THREE.ShaderMaterial;
export function setToonColors(m: THREE.ShaderMaterial, mat: Paint): void;
export function inkMaterial(light: THREE.Vector3, opts?: Record<string, unknown>): THREE.ShaderMaterial;
export function rigidFit(a: THREE.Vector3[], b: THREE.Vector3[]): { q: THREE.Quaternion; t: THREE.Vector3; err: number };
export const FIT_TOL: number;
export function gapsOf(pts: GamePoint[]): number[];
export function apart(a: number[], b: number[], tol: number): boolean;
export function tonesOf(mat: Paint): Uint8Array;
export function mergedMaterials(light: THREE.Vector3): { toon: THREE.ShaderMaterial; ink: THREE.ShaderMaterial };
export class Figure3D {
  constructor(mats: { toon: THREE.ShaderMaterial; ink: THREE.ShaderMaterial }, opts?: { tol?: number });
  group: THREE.Group;
  mesh: THREE.Mesh;
  inkMesh: THREE.Mesh;
  tol: number;
  rebuilds: number;
  verts: number;
  tris: number;
  pieces: Map<string, { g: THREE.BufferGeometry; m: THREE.Matrix4; ref: THREE.Vector3[]; radii: number[]; detail: number; on: boolean; shapes: unknown[] }>;
  setInkWidth(cm: number): void;
  /** Quantos cascos o último `buildSome` fez. */
  made: number;
  /** Encaixa a pose do quadro (refaz o casco do pedaço que mudou de forma) e junta tudo numa malha. */
  update(parts: Part[], pxPerCm?: number): void;
  /**
   * A preparação: faz os cascos que faltam até o relógio passar do `deadline`, sem encaixar nem juntar (`force`: ao menos
   * um antes de olhar o relógio). Devolve se não falta nenhum.
   */
  buildSome(parts: Part[], pxPerCm?: number, deadline?: number, force?: boolean): boolean;
  meshOf(key: string): THREE.Mesh | null;
  dispose(): void;
}
export function skinY(model: { HEAD: { spheres?: { p: number[]; r: number; apart?: boolean }[] } }, x: number, z: number): number;
export class HeadExtras3D {
  constructor(light: THREE.Vector3, birim: unknown);
  group: THREE.Group;
  /** Onde os olhos e as sobrancelhas encostam no rosto (unidades da cabeça); null até o raio achar o casco. */
  faceY: { eye: number; brow: number } | null;
  whites: THREE.Mesh[];
  irises: THREE.Mesh[];
  brows: THREE.Mesh[];
  /** As 11 peças pequenas (fora da cena: o desenho é o `inst`). */
  pieces: THREE.Mesh[];
  inst: THREE.InstancedMesh;
  setInkWidth(cm: number): void;
  update(head: unknown, headMesh: THREE.Mesh | null, model: unknown, look?: { blink?: number; gazeX?: number; gazeY?: number }): void;
  dispose(): void;
}
