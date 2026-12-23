// Tipos do rocha3d.js (só para os testes em TypeScript).
import type * as THREE from 'three';
import type { GamePoint } from './figura3d.js';

export type RockColors = { dark: number[]; light: number[] };
export type RockSpec = { x: number; y: number; z0: number; rx: number; ry: number; h: number; seed: number; flat?: boolean; moss?: boolean; colors: RockColors };
export type RockPoints = { rings: GamePoint[][]; crown: GamePoint };
export type RockFace = { pts: GamePoint[]; c: GamePoint; n: GamePoint };
export type Rock = { d: Record<string, unknown>; o: RockSpec; pts: RockPoints; faces: RockFace[] };

export const DARK_ROCK: RockColors;
export const CAVE_ROCK: RockColors;
export function rockOf(d: { x: number; y: number; r: number; h: number; moss?: boolean; dark?: boolean }, z0?: number): RockSpec;
export function rockPoints(o: RockSpec, rng: (seed: number) => () => number): RockPoints;
export function rockFaces(o: RockSpec, pts: RockPoints): RockFace[];
export function rockLit(n: GamePoint, light: GamePoint): number;
export function rockTone(n: GamePoint, light: GamePoint, colors: RockColors): number[];
export function rockGeometry(rocks: Rock[], light: GamePoint): THREE.BufferGeometry;
export function rocksOf(props: Record<string, unknown>[], rng: (seed: number) => () => number, keep?: (d: Record<string, unknown>) => boolean): Rock[];
