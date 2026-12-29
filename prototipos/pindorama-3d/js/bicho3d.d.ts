// Tipos do bicho3d.js (o teste 3D é JavaScript, como o protótipo; isto é só para os testes em TypeScript).
import type * as THREE from 'three';
import type { CaptureFrame } from './gravacao3d.js';

export class Bicho3D {
  /** `mats`: os materiais da pintura (paintMaterials, pintura3d.js). */
  constructor(mats: { color: THREE.ShaderMaterial; depth: THREE.ShaderMaterial; ghost: THREE.ShaderMaterial });
  group: THREE.Group;
  /** A passada da cor e a do fundo (a mesma geometria). */
  mesh: THREE.Mesh;
  depthMesh: THREE.Mesh;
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
  /** Quantas listas subiram para a placa de vídeo no último quadro (2 a 7: as cores, os triângulos e o puxão do caldeirão só quando mudam). */
  uploads: number;
  /** A transparência do bicho todo (1: opaco). */
  fade: number;
  /** Muda a transparência (sumindo, ele não esconde ninguém); `late`: pintado com as camadas transparentes. */
  setFade(k: number, late?: boolean): void;
  /** O volume, braço ou null de cada peça do quadro: o trecho dele nos pontos (vS a vE) e nos triângulos (iS a iE). */
  owners: ({ vS: number; vE: number; iS: number; iE: number } | null)[];
  /** O lugar dela na ordem de desenho: a cor e, logo depois, o fundo. */
  setOrder(n: number): void;
  /**
   * Monta a pose do quadro gravado; `pull`: a boca do caldeirão (a colher e o que fica dentro dela vão para a frente do
   * quadro dele, só na profundidade e na mesma ordem: o atributo `aPull`, em cm). `rim`: a altura da borda; com o pé do
   * bicho atrás do caldeirão, só o que passa dela para cima vai.
   */
  update(frame: CaptureFrame, pull?: { x: number; y: number; r: number; front: number; rim?: number } | null): void;
  dispose(): void;
}
