// Tipos do camera3d.js (só para os testes em TypeScript).
import type * as THREE from 'three';
import type { GamePoint } from './figura3d.js';

export type IsoCameraLike = {
  zoom: number;
  viewW: number;
  viewH: number;
  viewX: number;
  viewY: number;
  dpr: number;
  target: GamePoint;
  sinP: number;
  cosP: number;
  light: GamePoint;
  toCamera: GamePoint;
  p(pt: GamePoint): { x: number; y: number };
  follow(pt: GamePoint): void;
  toScreen(pt: GamePoint): { x: number; y: number };
  screenToGround(x: number, y: number): GamePoint;
  groundDir(dx: number, dy: number): GamePoint;
  pDir(d: GamePoint): { x: number; y: number };
  yaw?: number;
  setYaw?(rad: number): void;
};
export function installYaw<T extends IsoCameraLike>(cam: T): T & { yaw: number; setYaw(rad: number): void };
export function nearestAngle(from: number, to: number): number;
export function syncCamera(three: THREE.OrthographicCamera, cam: IsoCameraLike, viewW: number, viewH: number): void;
export function projectThree(three: THREE.OrthographicCamera, pt: GamePoint, viewW: number, viewH: number): { x: number; y: number };
