// Os materiais do bicho pintado em 3D (bicho3d.js): a malha inteira é desenhada na ordem da pintura do 2.5D.
//
// O 2.5D monta o bicho pintando as partes uma por cima da outra, cada uma com o contorno dela. A malha 3D faz igual: os
// triângulos saem na mesma ordem, cada parte com o contorno (uma cópia dela, alargada na tela) antes do preenchimento. A
// passada da cor confere a fundura só com o resto do mundo (não escreve a sua): dentro do bicho, quem foi pintado depois
// fica por cima, como no 2.5D, e duas partes nunca se atravessam. Logo depois, a passada do fundo escreve a fundura de
// verdade, para o que é desenhado depois dele. São 2 desenhos e 1 programa.
//
// Sumindo ou aparecendo (`uFade`), cada parte fica transparente, como no 2.5D. O contorno é uma cópia cheia embaixo do
// preenchimento, e o 2.5D só risca a beirada: o miolo da cópia some primeiro, senão o preto aparecia através da cor (o
// corpo ficava até 16% mais escuro que o do 2.5D no meio do sumiço; 29/12).
import * as THREE from 'three';
import { LIGHT_GLSL, SRGB_TO_LINEAR_GLSL, withLight } from './luz3d.js';

/**
 * O maior contorno que cabe no ponto (cm): a largura vai em 1 byte (cShade.a). O 2.5D nunca pinta um risco com menos de
 * 1 px: no celular em pé, 1 px são 2,3 a 3,1 cm; com os Olhos de Gavião (a câmera mais longe), 4 cm.
 */
export const INK_MAX = 6;

const PAINT_V = /* glsl */ `
  attribute vec4 cBase;
  attribute vec4 cShade;
  attribute vec4 cLit;
  attribute float aPull;
  uniform vec3 uLight;
  uniform float uInkScale, uFade, uDepthOnly;
  varying vec3 vN;
  varying vec3 vW;
  varying vec3 vB;
  varying vec3 vS;
  varying vec3 vL;
  varying vec3 vK;
  ${SRGB_TO_LINEAR_GLSL}
  void main() {
    vN = normal;
    vW = position;
    vB = toLinear(cBase.rgb);
    vS = toLinear(cShade.rgb);
    vL = toLinear(cLit.rgb);
    float ink = cShade.a * ${INK_MAX.toFixed(1)} * uInkScale;
    // vK: a transparência, se soma luz (o brilho) e se é tinta (o fogo não acende)
    vK = vec3(cBase.a * uFade, cLit.a, step(0.001, ink));
    vec4 p = viewMatrix * vec4(position, 1.0);
    if (ink > 0.0) {
      // o contorno alarga na tela (o mesmo tanto em volta de tudo) e mais do lado da sombra: paintLit, creature.js
      vec2 n = (viewMatrix * vec4(normal, 0.0)).xy;
      n /= max(length(n), 1e-3);
      vec2 s = -(viewMatrix * vec4(uLight, 0.0)).xy;
      s /= max(length(s), 1e-3);
      p.xy += n * ink * (1.0 + 0.5 * max(0.0, dot(n, s)));
    }
    // a boca do caldeirão (bicho3d.js): só a profundidade anda para a câmera; a luz fica a do lugar de verdade
    p.z += aPull;
    gl_Position = projectionMatrix * p;
    // o que é transparente ou brilho não esconde ninguém
    if (uDepthOnly > 0.5 && (cBase.a < 0.95 || cLit.a > 0.5)) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
  }`;
const PAINT_F = /* glsl */ `
  uniform vec3 uLight;
  uniform float uShadeAt, uLitAt, uFade;
  varying vec3 vN;
  varying vec3 vW;
  varying vec3 vB;
  varying vec3 vS;
  varying vec3 vL;
  varying vec3 vK;
  ${LIGHT_GLSL}
  void main() {
    vec3 n = normalize(vN);
    float d = dot(n, uLight);
    float w = max(fwidth(d), 1e-3) * 1.2;
    vec3 c = mix(vS, vB, smoothstep(uShadeAt - w, uShadeAt + w, d));
    c = mix(c, vL, smoothstep(uLitAt - w, uLitAt + w, d));
    float E = vK.z > 0.5 ? 0.0 : fireAt(vW, n, 0.0, 1.0, fireVis(vW, n));
    c = darken(toSRGB(fireAdd(c, E)), E);
    // (sumindo: o miolo do contorno, o que está de frente para a câmera, some no primeiro quarto)
    float a = vK.x;
    if (uFade < 1.0 && vK.z > 0.5) {
      float facing = dot(n, vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]));
      a *= 1.0 - min(1.0, (1.0 - uFade) * 4.0) * smoothstep(0.35, 0.75, facing);
    }
    // o brilho soma a luz dele (o 'lighter' do canvas); o resto cobre com a transparência (cores já pré-multiplicadas)
    if (vK.y > 0.5) gl_FragColor = vec4(max(c - darken(vec3(0.0), E), 0.0) * a, 0.0);
    else gl_FragColor = vec4(c * a, a);
  }`;

/**
 * Os materiais de um bicho: a cor (`color`) e o fundo (`depth`), com o mesmo programa. `uFade`: a transparência do bicho
 * todo; `uInkScale`: o tamanho dele (a chefe maior tem o contorno maior).
 */
export function paintMaterials(light) {
  const make = (depthOnly) => new THREE.ShaderMaterial({
    uniforms: withLight({
      uLight: { value: light },
      uShadeAt: { value: -0.2 },
      uLitAt: { value: 0.8 },
      uInkScale: { value: 1 },
      uFade: { value: 1 },
      uDepthOnly: { value: depthOnly ? 1 : 0 },
    }),
    vertexShader: PAINT_V,
    fragmentShader: PAINT_F,
    blending: depthOnly ? THREE.NoBlending : THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    depthWrite: depthOnly,
    colorWrite: !depthOnly,
  });
  return { color: make(false), depth: make(true) };
}
