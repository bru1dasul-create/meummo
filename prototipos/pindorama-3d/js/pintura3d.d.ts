// Tipos do pintura3d.js (o teste 3D é JavaScript, como o protótipo; isto é só para os testes em TypeScript).
import type * as THREE from 'three';

/** O maior contorno que cabe no ponto (cm). */
export const INK_MAX: number;
/**
 * Os materiais de um bicho (o mesmo programa): a cor, na ordem da pintura; o fundo, logo depois; e a cor de quem some na
 * frente de uma luz (`ghost`), desenhada com as camadas transparentes.
 */
export function paintMaterials(light: THREE.Vector3): { color: THREE.ShaderMaterial; depth: THREE.ShaderMaterial; ghost: THREE.ShaderMaterial };
