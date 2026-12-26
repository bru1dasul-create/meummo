// A luz da Toca no teste 3D (etapa 2; [arte], 22/12): o fogo do caldeirão e o escuro do 2.5D, os mesmos em todo
// material 3D (chão, pedras, objetos, bonecos e quadros dos bichos).
//
// O fogo é uma conta nossa em cada material, sem as luzes do three (que recompilam os materiais quando muda o número de
// luzes): força (que treme) × queda com a distância × o quanto a face olha para o fogo × a sombra.
// O escuro é a camada do próprio 2.5D (view.js, _drawAtmosphere: o escuro da área, a névoa, o poente, a noite, os
// brilhos dos cogumelos e da poção e a luz da Cuca), feita pelo mesmo código e aplicada aqui em cada ponto com a mesma
// conta do canvas (a camada por cima, "source-over"). A diferença: onde a luz do fogo chega, o escuro abre na mesma
// medida (no 2.5D o fogo abria um buraco redondo de 1,9 m e pintava laranja por cima; aqui o brilho 2D do fogo sai e a
// luz conta uma vez só).
//
// Cores: os materiais calculam em linear (como o three) e convertem para sRGB no fim, à mão, porque o escuro do 2.5D se
// mistura em sRGB (é um canvas). Por isso nenhum material daqui inclui o colorspace_fragment do three.
import * as THREE from 'three';

/**
 * Quantas bolas e quantos grupos (bonecos) cabem nas sombras dos bonecos: o herói (14 bolas), dois outros jogadores (10
 * cada) e a Cuca (5 ou 6), todos de uma vez.
 */
export const MAX_SPHERES = 40;
export const MAX_GROUPS = 4;

/** Os números da luz que todo material 3D lê. São os mesmos objetos em todos: mudar aqui muda em todos. */
export const LIGHT = {
  /** Onde está o fogo (three, cm). Longe = sem fogo. */
  uFirePos: { value: new THREE.Vector3(0, -1e7, 0) },
  /** A cor do fogo (a do brilho do caldeirão no 2.5D, flora.js), em linear. */
  uFireColor: { value: new THREE.Color('#ff9a3c') },
  /** A força agora (com o tremor); 0 apaga. */
  uFireK: { value: 0 },
  /** O quanto o fogo soma na cor (calibrado na foto: o chão escuro perto do fogo fica laranja como o brilho do 2.5D). */
  uFireGain: { value: 8 },
  /** A meia distância (cm: a luz cai pela metade) e o alcance (some de 75% até 100% dele). */
  uFireHalf: { value: 380 },
  uFireR: { value: 1400 },
  /** A camada do escuro do 2.5D (textura do canvas, pré-multiplicada) e se ela vale. */
  uDark: { value: null },
  uDarkOn: { value: 0 },
  /** O tamanho da tela WebGL em px (para achar o ponto da camada). */
  uViewPx: { value: new THREE.Vector2(1, 1) },
  /** O quanto a luz do fogo abre o escuro (0 = nada, como o 2.5D sem o brilho; 1 = tudo). */
  uDarkOpen: { value: 0.77 },
  /** O tom do escuro do 2.5D (sRGB): o de dia rgb(4, 14, 18), o da noite rgb(6, 12, 34), na proporção de cada um. */
  uDarkTint: { value: new THREE.Vector3(0.016, 0.055, 0.071) },
  /** A sombra do fogo: a distância até a primeira coisa parada em cada direção (cubo feito uma vez; sombra3d.js). */
  uFireShadow: { value: null },
  uFireShadowOn: { value: 0 },
  uFireFar: { value: 3000 },
  /**
   * As sombras dos bonecos pelo fogo (eles se mexem: não cabem no cubo). Cada boneco é um grupo de bolas (three, cm; o
   * raio em w): `uGrp` = a bola que envolve o grupo e `uGrpIdx` = [início, fim) das bolas dele em `uSph`.
   */
  uSph: { value: Array.from({ length: MAX_SPHERES }, () => new THREE.Vector4(0, -1e6, 0, 0)) },
  uGrp: { value: Array.from({ length: MAX_GROUPS }, () => new THREE.Vector4(0, -1e6, 0, 0)) },
  uGrpIdx: { value: Array.from({ length: MAX_GROUPS }, () => new THREE.Vector2(0, 0)) },
  uGrpN: { value: 0 },
};

/** A queda da luz com a distância d (cm), a mesma conta do `fireFall` dos shaders. */
export function fireFall(d, half = LIGHT.uFireHalf.value, R = LIGHT.uFireR.value) {
  const q = d / half;
  const t = Math.min(1, Math.max(0, (d - 0.75 * R) / (0.25 * R)));
  return (1 - t * t * (3 - 2 * t)) / (1 + q * q);
}

/**
 * O tom do escuro do 2.5D nesta hora (sRGB, 0 a 1): o do escuro da caverna, rgb(4, 14, 18), com alfa a = min(0,7;
 * escuro × 1,15), e o da noite, rgb(6, 12, 34), com alfa n = min(0,78; noite × 0,78), cada um só a partir de 0,01
 * (view.js, _drawAtmosphere). A noite é pintada POR CIMA do escuro (source-over): na camada, a cor dela pesa n e a do
 * escuro a·(1 − n), e o tom (a cor sobre o alfa) leva a noite com o peso n / (n + a·(1 − n)). A parte da camada que
 * passa desse tom é brilho (luz3d: darken).
 */
export function darkTint(atm, out = [0, 0, 0]) {
  const dark = (atm && atm.dark) || 0, night = (atm && atm.night) || 0;
  const a = dark >= 0.01 ? Math.min(0.7, dark * 1.15) : 0;
  const n = night >= 0.01 ? Math.min(0.78, night * 0.78) : 0;
  const w = n > 0 ? n / (n + a * (1 - n)) : 0;
  out[0] = (4 + 2 * w) / 255;
  out[1] = (14 - 2 * w) / 255;
  out[2] = (18 + 16 * w) / 255;
  return out;
}

/**
 * Tem água na tela (`w` × `h` px)? Pela conta do próprio 2.5D (agua.js, `screenWater`), que pede a `toScreen(x, y)` (cm →
 * px da tela) cada ponto da água que pode aparecer: vale a caixa de todos, com `margin` px de folga (a camada da noite é
 * menor que a tela, e o último ponto dela passa um pouco da beirada). Na dúvida, tem.
 */
export function waterOnScreen(agua, world, toScreen, w, h, margin = 16) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  agua.screenWater(world, (x, y) => {
    const p = toScreen(x, y);
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
    return p;
  }, 1);
  return x1 > -margin && x0 < w + margin && y1 > -margin && y0 < h + margin;
}

/** O tremor do fogo no tempo t (s): 1 ± 13% (o 9t é o das chamas do 2.5D, sul.js). */
export function fireFlicker(t) {
  return 1 + 0.08 * Math.sin(9 * t) + 0.05 * Math.sin(23 * t + 1.3);
}

/** As contas da luz, para pôr no começo de todo shader de fragmento (e o `fireShadow` de cada um, antes). */
export const LIGHT_GLSL = /* glsl */ `
  uniform vec3 uFirePos;
  uniform vec3 uFireColor;
  uniform float uFireK, uFireGain, uFireHalf, uFireR;
  uniform sampler2D uDark;
  uniform float uDarkOn, uDarkOpen;
  uniform vec3 uDarkTint;
  uniform vec2 uViewPx;
  uniform samplerCube uFireShadow;
  uniform float uFireShadowOn, uFireFar;
  uniform vec4 uSph[${MAX_SPHERES}];
  uniform vec4 uGrp[${MAX_GROUPS}];
  uniform vec2 uGrpIdx[${MAX_GROUPS}];
  uniform int uGrpN;

  // a queda com a distância: metade na meia distância e some no alcance
  float fireFall(float d) {
    float q = d / uFireHalf;
    return (1.0 - smoothstep(0.75 * uFireR, uFireR, d)) / (1.0 + q * q);
  }
  // a luz do fogo que chega no ponto w (mundo do three, cm), com a normal n (unitária):
  //  wrap = o quanto chega mesmo de raspão (o chão: um fogo baixo quase não bate de frente nele);
  //  band = 1 para os bonecos (a luz em faixa, como o desenho), 0 para o resto (liso)
  float fireAt(vec3 w, vec3 n, float wrap, float band, float vis) {
    vec3 L = uFirePos - w;
    float d = length(L);
    float ndl = dot(n, L / max(d, 1.0));
    float face = mix(max(ndl, 0.0), smoothstep(0.0, 0.25, ndl), band);
    return uFireK * fireFall(d) * (wrap + (1.0 - wrap) * face) * vis;
  }
  // o fogo chega no ponto w (a normal n afasta um pouco, sem a "acne")? 1 = sim; 0 = há uma coisa parada no caminho
  float fireVis(vec3 w, vec3 n) {
    if (uFireShadowOn < 0.5) return 1.0;
    vec3 d = w + n * 4.0 - uFirePos;
    float dist = length(d);
    vec4 v = textureCube(uFireShadow, d);
    float stored = dot(v, vec4(1.0, 1.0 / 255.0, 1.0 / 65025.0, 1.0 / 16581375.0)) * uFireFar;
    return 1.0 - smoothstep(stored - 4.0, stored + 10.0, dist);
  }  // o fogo chega no ponto w sem passar por um boneco? Cada bola no caminho (do ponto até o fogo) tapa até 85%, com a
  // beirada macia que alarga com a distância. Primeiro a bola do grupo: só quem pode tapar é testado bola a bola.
  float figureVis(vec3 w) {
    float vis = 1.0;
    if (uGrpN == 0) return vis;
    vec3 d = uFirePos - w;
    float L = length(d);
    vec3 u = d / max(L, 1.0);
    for (int g = 0; g < ${MAX_GROUPS}; g++) {
      if (g >= uGrpN) break;
      vec4 G = uGrp[g];
      vec3 c = G.xyz - w;
      float t = dot(c, u);
      if (t <= -G.w || length(c - u * clamp(t, 0.0, L)) > G.w * 1.3) continue;
      int i1 = int(uGrpIdx[g].y);
      for (int i = int(uGrpIdx[g].x); i < i1; i++) {
        vec4 S = uSph[i];
        vec3 cs = S.xyz - w;
        float ts = dot(cs, u);
        if (ts <= 0.0 || ts >= L) continue;
        float dist = length(cs - u * ts);
        float occ = 1.0 - smoothstep(0.6 * S.w, 1.15 * S.w + 0.05 * ts, dist);
        vis *= 1.0 - 0.85 * occ;
      }
    }
    return vis;
  }

  // a cor (linear) com a luz do fogo somada: cresce reto no começo e satura sem estourar (no chão escuro a luz precisa ser
  // forte para aparecer; na pele clara ela não pode passar do branco)
  vec3 fireAdd(vec3 lin, float E) {
    return 1.0 - (1.0 - lin) * exp(-lin * uFireColor * (E * uFireGain));
  }
  vec3 toSRGB(vec3 c) {
    c = max(c, vec3(0.0));
    return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
  }
  // o escuro do 2.5D neste pixel (a camada por cima, já pré-multiplicada), aberto pela luz do fogo E. Só o escuro abre:
  // a cor dos brilhos que a camada tem (a poção verde, os cogumelos, a luz da Cuca) fica (senão o fogo apagava o verde
  // da poção bem do lado dele). Sem fogo (k = 1) é a conta do 2.5D: a camada pré-multiplicada por cima (source-over).
  vec3 darken(vec3 srgb, float E) {
    if (uDarkOn < 0.5) return srgb;
    vec4 D = texture2D(uDark, gl_FragCoord.xy / uViewPx);
    float k = 1.0 - uDarkOpen * (1.0 - exp(-3.2 * E));
    return srgb * (1.0 - D.a * k) + max(D.rgb - D.a * uDarkTint * (1.0 - k), 0.0);
  }
`;

/** sRGB (0-1) → linear, para o shader de vértice (as cores guardadas nos pontos são sRGB, como as do 2.5D). */
export const SRGB_TO_LINEAR_GLSL = /* glsl */ `
  vec3 toLinear(vec3 c) {
    return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c));
  }
`;

/** Os uniforms da luz junto com os de um material (os da luz são os mesmos objetos: não copiar). */
export function withLight(own) {
  return { ...LIGHT, ...own };
}
