// A Toca da Cuca em 3D (teste 3D, etapa 2; [arte], 22/12): o palco lido do mesmo mapa do 2.5D, sem mudar o mapa.
//  - o chão: o desenho do 2.5D pintado visto de cima (chao3d.js), fino na Toca e grosso no resto da caverna;
//  - as pedras: a mesma forma e o mesmo tom do 2.5D (rocha3d.js), com o acabamento do facetRock (degradê, riscos entre as
//    faces, filete claro do topo, pé escuro, musgo) e a casca de tinta;
//  - a sombra do fogo: o cubo de distâncias, feito uma vez (só as coisas paradas: pedras, panela, estantes, barris).
// Todo material daqui recebe a luz do fogo e o escuro do 2.5D (luz3d.js).
import * as THREE from 'three';
import { LIGHT, LIGHT_GLSL, SRGB_TO_LINEAR_GLSL, withLight } from './luz3d.js';
import { rockGeometry, rocksOf } from './rocha3d.js';
import { floorTilesLazy, paintSunMask } from './chao3d.js';

/** O nome da área da Toca no mapa (caverna.tmj, camada "areas"). */
export const TOCA_AREA = 'Toca da Cuca';

/** O retângulo da Toca (cm do jogo) ou null (outro mapa). */
export function tocaRect(map) {
  const a = (map.areas || []).find((q) => q.name === TOCA_AREA);
  return a ? { x0: a.x0, y0: a.y0, x1: a.x1, y1: a.y1 } : null;
}

const NOISE_GLSL = /* glsl */ `
  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y);
  }
`;

// ---------------------------------------------------------------- girando: as pedras altas da frente abaixam
/**
 * O quanto a pedra `o` (cm: x, y, h) abaixa com a câmera girada `yaw`, olhando na direção `fwd` (no chão), na Toca
 * `rect`: até 60% nas pedras com mais de 1,5 m que ficam do lado da câmera. s(0) = 0 exato: na câmera de sempre, nenhuma
 * pedra muda (fica igual à do 2.5D). Abaixar, nunca cortar: o vértice encolhe na altura (o shader das pedras).
 */
export function rockThin(o, yaw, fwd, rect) {
  if (!rect || !(o.h > 150)) return 0;
  const a = Math.abs(Math.atan2(Math.sin(yaw), Math.cos(yaw)));
  const s = smooth(0, Math.PI / 4, a);
  // (girar 4 × 90° volta em 2π, com resto de arredondamento: conta como a câmera de sempre)
  if (s < 1e-6) return 0;
  const cx = (rect.x0 + rect.x1) / 2, cy = (rect.y0 + rect.y1) / 2;
  const rad = Math.max(rect.x1 - rect.x0, rect.y1 - rect.y0) / 2;
  // (do lado da câmera = o contrário de para onde ela olha)
  const front = -((o.x - cx) * fwd.x + (o.y - cy) * fwd.y) / rad;
  return 0.6 * s * smooth(0.2, 0.6, front);
}
function smooth(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// ---------------------------------------------------------------- o que entra no 3D
/**
 * Até onde o 3D monta o chão grosso, as pedras e os objetos em volta da Toca (cm): o que a câmera alcança com o herói lá
 * dentro, também no PC largo com o zoom mais longe e os Olhos de Gavião. (Com 20 m, a 3ª revisão, 23/12, viu as pedras
 * da parede oeste do Salão sumirem na beirada da tela; com 30 m, 156 das 159 pedras do mapa, 40 triângulos cada.)
 */
export const NEAR = 3000;
/**
 * Quanto o quadro de cada objeto vem para a câmera (cm), para ele não entrar na pedra de trás; os outros tipos (os
 * menires, as oferendas e as pedrinhas perto da Toca), `BOARD_PUSH_DEFAULT`. As pedras (`rocha`) são 3D, nunca quadro.
 */
export const BOARD_PUSH = { caldeirao: 45, 'estante-potes': 10, barril: 22, caixote: 22, 'planta-cogumelo': 12 };
export const BOARD_PUSH_DEFAULT = 15;
/** A altura da borda do caldeirão (cm): a do desenho do 2.5D (`cauldronGeom`, sul.js). */
export const CAULDRON_RIM = 92;
/** O retângulo `R` com `m` cm de folga, dentro do mapa. */
export function grow(R, m, map) {
  return { x0: Math.max(0, R.x0 - m), y0: Math.max(0, R.y0 - m), x1: Math.min(map.w, R.x1 + m), y1: Math.min(map.h, R.y1 + m) };
}
/** A caixa de uma forma do chão do mapa (world/tmj.js: rect, ellipse, poly, line com a largura, point com o raio). */
function shapeBox(s) {
  if (s.kind === 'rect') return { x0: s.x0, y0: s.y0, x1: s.x1, y1: s.y1 };
  if (s.kind === 'ellipse') return { x0: s.cx - s.rx, y0: s.cy - s.ry, x1: s.cx + s.rx, y1: s.cy + s.ry };
  if (s.kind === 'point') {
    const r = s.r || 0;
    return { x0: s.x - r, y0: s.y - r, x1: s.x + r, y1: s.y + r };
  }
  if (!s.pts || !s.pts.length) return null;
  const w = s.kind === 'line' ? (s.width || 0) / 2 : 0;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of s.pts) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  return { x0: x0 - w, y0: y0 - w, x1: x1 + w, y1: y1 + w };
}
/**
 * O chão fino: a Toca com 1 m de folga, só até onde vai o chão dela (as formas do mapa que cruzam a Toca, menos as do
 * mapa inteiro, com 1,5 m de folga): fora disso é a rocha escura atrás das paredes, que fica no chão grosso. Medido no
 * 23/12: o chão fino era 25 MB dos 34 MB de texturas no celular; assim, uns 19 MB, com a mesma nitidez dentro.
 */
export function fineRect(map, rect) {
  const R = { x0: rect.x0 - 100, y0: rect.y0 - 100, x1: rect.x1 + 100, y1: rect.y1 + 100 };
  let b = null;
  for (const s of map.shapes || []) {
    const bb = shapeBox(s);
    if (!bb) continue;
    const whole = bb.x0 <= 0 && bb.y0 <= 0 && bb.x1 >= map.w && bb.y1 >= map.h;
    if (whole || bb.x1 < rect.x0 || bb.x0 > rect.x1 || bb.y1 < rect.y0 || bb.y0 > rect.y1) continue;
    b = b ? { x0: Math.min(b.x0, bb.x0), y0: Math.min(b.y0, bb.y0), x1: Math.max(b.x1, bb.x1), y1: Math.max(b.y1, bb.y1) } : bb;
  }
  if (b) {
    R.x0 = Math.max(R.x0, b.x0 - 150);
    R.y0 = Math.max(R.y0, b.y0 - 150);
    R.x1 = Math.min(R.x1, b.x1 + 150);
    R.y1 = Math.min(R.y1, b.y1 + 150);
  }
  return { x0: Math.max(0, R.x0), y0: Math.max(0, R.y0), x1: Math.min(map.w, R.x1), y1: Math.min(map.h, R.y1) };
}
/** O ponto do objeto `d` do mapa (o centro: os de ponto têm x e y; os de caixa, x0 a x1 e y0 a y1). */
export function propCenter(d) {
  return { x: d.x ?? (d.x0 + d.x1) / 2, y: d.y ?? (d.y0 + d.y1) / 2 };
}
const inside = (p, R) => p.x >= R.x0 && p.x <= R.x1 && p.y >= R.y0 && p.y <= R.y1;
/**
 * Os objetos do mapa que vão em quadro no 3D: os de `props` dentro de `R` que o 2.5D sabe pintar (`find(kind)` dá o
 * desenho dele, com `paint` e `box`), menos as pedras. Os que o 2.5D redesenha a cada quadro (`live`, como o Véu, a
 * 28 m da Toca) também ficam de fora: o quadro deles sairia vazio, e repintar o Véu (5 × 6 m) a cada quadro custaria
 * MB de textura subindo por quadro. Devolve { list: [{ d, fl, x, y, push }], missing: [tipos sem desenho] } (os que
 * faltam não aparecem no 3D: o teste3d-toca avisa).
 */
export function boardProps(props, R, find) {
  const list = [], missing = new Set();
  for (const d of props || []) {
    if (d.kind === 'rocha') continue;
    const c = propCenter(d);
    if (!R || !inside(c, R)) continue;
    const fl = find(d.kind);
    if (!fl || !fl.paint || !fl.box || fl.live) {
      missing.add(fl && fl.live ? `${d.kind} (a cada quadro)` : d.kind);
      continue;
    }
    list.push({ d, fl, x: c.x, y: c.y, push: BOARD_PUSH[d.kind] ?? BOARD_PUSH_DEFAULT });
  }
  return { list, missing: [...missing] };
}

// ---------------------------------------------------------------- a janela (o personagem atrás das pedras)
// Como no 2.5D (world.js): em volta de quem está coberto, um círculo (r = 0,62 × o maior lado do corpo) onde o que está
// NA FRENTE dele fica transparente: a borda (de 80% a 100% do raio) a 1 − 0,45·fade e o miolo a 1 − 0,78·fade. Até 6
// janelas, a do herói primeiro. Aqui o "na frente" é de cada ponto (a profundidade de lado), não de cada objeto: girando,
// vale de qualquer lado. O fade de cada objeto sobe e desce como no 2.5D (λ 10) e vem numa textura (um ponto por objeto).
export const MAX_WINDOWS = 6;
export const WINDOW = {
  /** [x, y, r, profundidade do pé] por janela, em px da tela WebGL (y de baixo para cima) e cm. */
  uWin: { value: Array.from({ length: MAX_WINDOWS }, () => new THREE.Vector4(0, 0, 0, 0)) },
  uWinCount: { value: 0 },
  /** A direção da câmera no chão (three: x, z), para a profundidade de lado. */
  uFwd: { value: new THREE.Vector2(0, 1) },
  /** O fade de cada objeto (textura N × 1, canal R) e quantos são. */
  uFades: { value: null },
  uFadeN: { value: 1 },
};
export const WINDOW_GLSL = /* glsl */ `
  uniform vec4 uWin[${MAX_WINDOWS}];
  uniform int uWinCount;
  uniform vec2 uFwd;
  // o quanto este ponto aparece (1 = inteiro), com o fade do objeto dele
  float windowAlpha(vec3 w, float fade) {
    if (fade < 0.02) return 1.0;
    float a = 1.0;
    float depth = dot(w.xz, uFwd);
    for (int i = 0; i < ${MAX_WINDOWS}; i++) {
      if (i >= uWinCount) break;
      vec4 W = uWin[i];
      // só o que está na frente do pé de quem está coberto (com 12 cm de folga)
      if (depth > W.w - 12.0) continue;
      float d = distance(gl_FragCoord.xy, W.xy);
      float aw = d > W.z ? 1.0 : d > W.z * 0.8 ? 1.0 - fade * 0.45 : 1.0 - fade * 0.78;
      a = min(a, aw);
    }
    return a;
  }
`;
/**
 * Quem ganha as `max` janelas: primeiro quem alguma coisa cobre (o herói antes), depois o herói, depois os mais perto
 * dele. `list`: [{ x, y (cm do jogo), hero, covered }]. No 2.5D cada objeto dá as suas 6 janelas (world.js); aqui as 6
 * valem para tudo, então vão para quem precisa.
 */
export function pickWindows(list, max = MAX_WINDOWS) {
  const hero = list.find((w) => w.hero);
  const d2 = (w) => (hero ? (w.x - hero.x) ** 2 + (w.y - hero.y) ** 2 : 0);
  const rank = (w) => (w.covered ? 0 : 2) + (w.hero ? 0 : 1);
  return list.slice().sort((p, q) => rank(p) - rank(q) || d2(p) - d2(q)).slice(0, max);
}
// por objeto: r = o fade da janela, g = o quanto a pedra abaixa (girando, as altas da frente: view3d.js)
const FADE_V_GLSL = /* glsl */ `
  uniform sampler2D uFades;
  uniform float uFadeN;
  vec2 fadeOf(float id) {
    return texture2D(uFades, vec2((id + 0.5) / uFadeN, 0.5)).rg;
  }
`;

// ---------------------------------------------------------------- as pedras
const ROCK_V = /* glsl */ `
  attribute vec3 aEdge;
  attribute vec4 aInfo;
  attribute float aRock;
  varying vec3 vColor;
  varying vec3 vN;
  varying vec3 vW;
  varying vec3 vEdge;
  varying vec4 vInfo;
  varying float vFade;
  uniform int uPass;
  ${FADE_V_GLSL}
  void main() {
    vec2 ft = fadeOf(aRock);
    // (abaixar, nunca cortar: a pedra encolhe na altura a partir do chão)
    vec3 p = vec3(position.x, position.y * (1.0 - ft.y), position.z);
    vColor = color;
    vN = normal;
    vW = p;
    vEdge = aEdge;
    vInfo = aInfo;
    vFade = ft.x;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    // passada 0: só as pedras que não estão transparentes (sem descartar ponto: a placa do celular testa a profundidade
    // antes); 1 e 2: só as que estão (1 = o que fica inteiro, 2 = o que fica transparente)
    if ((uPass == 0) != (vFade < 0.02)) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }`;
const ROCK_F = /* glsl */ `
  uniform vec3 uSun;
  uniform float uEdgeW, uRimW;
  uniform int uPass;
  varying vec3 vColor;
  varying vec3 vN;
  varying vec3 vW;
  varying vec3 vEdge;
  varying vec4 vInfo;
  varying float vFade;
  ${LIGHT_GLSL}
  ${SRGB_TO_LINEAR_GLSL}
  ${NOISE_GLSL}
  ${WINDOW_GLSL}
  void main() {
    float alpha = uPass == 0 ? 1.0 : windowAlpha(vW, vFade);
    if (uPass == 1 && alpha < 0.999) discard;
    if (uPass == 2 && alpha >= 0.999) discard;
    vec3 n = normalize(vN);
    // o tom do 2.5D e, por cima, o acabamento do facetRock (tudo em sRGB, como o canvas)
    vec3 s = toSRGB(vColor);
    bool quad = vEdge.z < -0.5;
    float wv = quad ? vEdge.y : 1.0 - vEdge.z;
    s = mix(s, mix(vec3(1.0, 0.980, 0.910), vec3(0.094, 0.118, 0.157), wv), mix(0.16, 0.2, wv));
    float e = quad ? min(min(vEdge.x, 1.0 - vEdge.x), min(vEdge.y, 1.0 - vEdge.y)) : min(vEdge.x, min(vEdge.y, vEdge.z));
    float px = e / max(fwidth(e), 1e-5);
    s = mix(s, vec3(0.094, 0.086, 0.078), 0.32 * (1.0 - smoothstep(uEdgeW * 0.5 - 0.5, uEdgeW * 0.5 + 0.5, px)));
    if (quad && vInfo.w > 0.5) {
      float pv = vEdge.y / max(fwidth(vEdge.y), 1e-5);
      s = mix(s, vec3(0.965, 0.949, 0.886), 0.5 * (1.0 - smoothstep(uRimW * 0.5 - 0.5, uRimW * 0.5 + 0.5, pv)));
    }
    // o pé assentado no chão: mais escuro e esverdeado
    float foot = clamp(1.0 - vW.y / (0.4 * vInfo.x + 0.46 * vInfo.y), 0.0, 1.0);
    s = mix(s, vec3(0.118, 0.173, 0.110), 0.42 * foot);
    // o musgo nas faces de cima que pegam luz
    if (vInfo.z > 0.5 && n.y > 0.62 && 0.42 + 0.62 * dot(n, uSun) > 0.45) {
      float m = vnoise(vW.xz / 16.0) * 0.65 + vnoise(vW.xz / 6.0) * 0.35;
      vec3 mc = mix(vec3(0.275, 0.451, 0.227), vec3(0.478, 0.647, 0.302), smoothstep(0.6, 0.75, m));
      s = mix(s, mc, smoothstep(0.52, 0.58, m));
    }
    vec3 lin = toLinear(s);
    // (as sombras são a conta cara de cada ponto: só onde o fogo chega. Medido no 26/12: em 58% dos pontos das pedras ele
    // não chega, por estarem de costas para ele ou longe)
    float E = fireAt(vW, n, 0.0, 0.0, 1.0);
    if (E > 0.0) E *= fireVis(vW, n) * figureVis(vW);
    lin = fireAdd(lin, E);
    gl_FragColor = vec4(darken(toSRGB(lin), E), alpha);
  }`;
// a casca de tinta: a pedra um pouco maior (pela normal média), só as costas, na cor da tinta do 2.5D
const ROCK_INK_V = /* glsl */ `
  attribute vec3 aSmooth;
  attribute float aRock;
  uniform float uW;
  uniform int uPass;
  varying vec3 vW;
  varying float vFade;
  ${FADE_V_GLSL}
  void main() {
    vec2 ft = fadeOf(aRock);
    vec3 p = vec3(position.x, position.y * (1.0 - ft.y), position.z) + aSmooth * uW;
    vW = p;
    vFade = ft.x;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    if ((uPass == 0) != (vFade < 0.02)) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }`;
const ROCK_INK_F = /* glsl */ `
  uniform vec3 uInk;
  uniform int uPass;
  varying vec3 vW;
  varying float vFade;
  ${LIGHT_GLSL}
  ${WINDOW_GLSL}
  void main() {
    float alpha = uPass == 0 ? 1.0 : windowAlpha(vW, vFade);
    if (uPass == 1 && alpha < 0.999) discard;
    if (uPass == 2 && alpha >= 0.999) discard;
    gl_FragColor = vec4(darken(uInk, 0.0), alpha);
  }`;

function rockMaterials(sun, pass) {
  const transparent = pass === 2;
  const common = { uPass: { value: pass }, ...WINDOW };
  const body = new THREE.ShaderMaterial({
    uniforms: withLight({ ...common, uSun: { value: sun }, uEdgeW: { value: 1.4 }, uRimW: { value: 2.6 } }),
    vertexShader: ROCK_V,
    fragmentShader: ROCK_F,
    vertexColors: true,
    transparent,
    depthWrite: !transparent,
  });
  const ink = new THREE.ShaderMaterial({
    uniforms: withLight({ ...common, uW: { value: 1.2 }, uInk: { value: new THREE.Color('#1b100d') } }),
    vertexShader: ROCK_INK_V,
    fragmentShader: ROCK_INK_F,
    side: THREE.BackSide,
    transparent,
    depthWrite: !transparent,
  });
  // (a cor da tinta é usada como está: sRGB)
  ink.uniforms.uInk.value.setRGB(0x1b / 255, 0x10 / 255, 0x0d / 255, THREE.LinearSRGBColorSpace);
  return { body, ink };
}

// ---------------------------------------------------------------- o chão
const FLOOR_V = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vW;
  void main() {
    vUv = uv;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;
const FLOOR_F = /* glsl */ `
  uniform sampler2D map;
  uniform sampler2D uDecal;
  uniform sampler2D uSunMask;
  uniform vec4 uSunRect;
  uniform float uDecalOn, uWrap, uSunOn;
  varying vec2 vUv;
  varying vec3 vW;
  ${LIGHT_GLSL}
  void main() {
    vec3 lin = texture2D(map, vUv).rgb;
    // as sombras do sol do 2.5D (à parte: perto do fogo elas somem e ficam só as sombras do fogo, sem sombra dupla)
    if (uSunOn > 0.5) {
      vec3 m = texture2D(uSunMask, (vW.xz - uSunRect.xy) * uSunRect.zw).rgb;
      float w = 1.0 - smoothstep(0.27, 0.82, uFireK * fireFall(length(vW - uFirePos)));
      lin *= mix(vec3(1.0), m, w);
    }
    vec3 n = vec3(0.0, 1.0, 0.0);
    float E = fireAt(vW, n, uWrap, 0.0, 1.0);
    if (E > 0.0) E *= fireVis(vW, n) * figureVis(vW);
    lin = fireAdd(lin, E);
    vec3 s = toSRGB(lin);
    // por cima do chão, como no 2.5D: as sombras dos personagens e os avisos (a camada do chão, pré-multiplicada)
    if (uDecalOn > 0.5) {
      vec4 d = texture2D(uDecal, gl_FragCoord.xy / uViewPx);
      s = s * (1.0 - d.a) + d.rgb;
    }
    gl_FragColor = vec4(darken(s, E), 1.0);
  }`;
/** A camada do chão (sombras e avisos), a mesma em todos os pedaços do chão. */
export const DECAL = { uDecal: { value: null }, uDecalOn: { value: 0 } };
function floorMaterial(tex, sun) {
  return new THREE.ShaderMaterial({
    uniforms: withLight({
      map: { value: tex },
      uWrap: { value: 0.5 },
      uSunMask: { value: sun ? sun.tex : null },
      uSunRect: { value: sun ? new THREE.Vector4(sun.R.x0, sun.R.y0, 1 / (sun.R.x1 - sun.R.x0), 1 / (sun.R.y1 - sun.R.y0)) : new THREE.Vector4() },
      uSunOn: { value: sun ? 1 : 0 },
      ...DECAL,
    }),
    vertexShader: FLOOR_V,
    fragmentShader: FLOOR_F,
  });
}

// ---------------------------------------------------------------- a ordem de desenho (os opacos)
/**
 * Da frente para trás, para a placa de vídeo jogar fora antes de pintar o que fica escondido: as pedras, os bonecos, a
 * passada inteira das pedras da janela, o chão fino, o grosso (embaixo do fino) e por último o fundo. Os quadros ficam
 * em 10: o miolo deles mistura com o que já está atrás (o chão precisa estar pintado). Os bichos 3D (a Cuca), em 15,
 * depois deles: as beiradas e os brilhos dela misturam com o que está atrás (view3d.js: do mais longe para o mais perto,
 * cada um 0,02 depois do outro). O que é macio (a fumaça, as luzes) vem depois de tudo, com os transparentes (29 a 32);
 * só enquanto um bicho some ou aparece na frente dele é que vai antes, em `under` (quadro3d.js, softOrder).
 * Medido no 23/12: o chão era pintado duas vezes (o fundo, depois o grosso, depois o fino), e o quadro caiu de 250 para
 * 159 ms no desenho por software, com a mesma imagem.
 */
export const ORDER = { rocks: -3, figures: -2, rocksWindow: -1, fine: 0, coarse: 1, back: 2, boards: 10, under: 12, bichos: 15 };

// ---------------------------------------------------------------- o fundo (fora do mapa)
// a rocha escura da caverna (#171514, ground.js) num chão enorme por baixo de tudo, com o escuro do 2.5D por cima: o
// fundo do three não passaria pelo escuro (e sairia cinza claro à noite)
const BACK_F = /* glsl */ `
  ${LIGHT_GLSL}
  void main() {
    gl_FragColor = vec4(darken(vec3(0.0902, 0.0824, 0.0784), 0.0), 1.0);
  }`;
function backdrop() {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(200000, 200000),
    new THREE.ShaderMaterial({ uniforms: withLight({}), vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: BACK_F }),
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = -4;
  m.renderOrder = ORDER.back;
  m.frustumCulled = false;
  return m;
}

// ---------------------------------------------------------------- a sombra do fogo (o cubo)
const DIST_V = /* glsl */ `
  varying vec3 vW;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;
const DIST_F = /* glsl */ `
  uniform vec3 uFirePos;
  uniform float uFireFar;
  varying vec3 vW;
  void main() {
    float v = clamp(length(vW - uFirePos) / uFireFar, 0.0, 0.9999);
    vec4 r = fract(v * vec4(1.0, 255.0, 65025.0, 16581375.0));
    r.xyz -= r.yzw / 255.0;
    gl_FragColor = r;
  }`;

/**
 * Faz o cubo de distâncias do fogo: das coisas paradas (`casters`: malhas, ou { geometry, matrix }), a distância até o
 * fogo em cada direção. Feito uma vez; o fogo não sai do lugar.
 */
export function bakeFireShadow(renderer, casters, firePos, size) {
  const rt = new THREE.WebGLCubeRenderTarget(size, {
    type: THREE.UnsignedByteType,
    format: THREE.RGBAFormat,
    magFilter: THREE.NearestFilter,
    minFilter: THREE.NearestFilter,
    generateMipmaps: false,
  });
  const mat = new THREE.ShaderMaterial({
    uniforms: { uFirePos: LIGHT.uFirePos, uFireFar: LIGHT.uFireFar },
    vertexShader: DIST_V,
    fragmentShader: DIST_F,
    side: THREE.DoubleSide,
  });
  const scene = new THREE.Scene();
  for (const c of casters) {
    const m = new THREE.Mesh(c.geometry, mat);
    if (c.matrix) {
      m.matrixAutoUpdate = false;
      m.matrix.copy(c.matrix);
    }
    scene.add(m);
  }
  const cube = new THREE.CubeCamera(5, LIGHT.uFireFar.value, rt);
  cube.position.copy(firePos);
  scene.add(cube);
  const clear = new THREE.Color();
  renderer.getClearColor(clear);
  const alpha = renderer.getClearAlpha();
  renderer.setClearColor(0xffffff, 1);
  cube.update(renderer, scene);
  renderer.setClearColor(clear, alpha);
  mat.dispose();
  return rt;
}

// ---------------------------------------------------------------- as pedras que estão abrindo
/**
 * A malha das passadas da janela: os mesmos pontos das pedras (`geo`, sem índice, uma pedra depois da outra), com um
 * índice só das que estão abrindo. Uma pedra abrindo desenhava as 156 mais quatro vezes, todas menos ela jogadas para
 * fora no shader: medido no 26/12, 25 mil dos 70 mil triângulos do quadro. `set(list)`: as pedras (os números delas, na
 * ordem); sem nenhuma, a primeira fica (o aquecimento do 3D precisa de alguma coisa para desenhar; view3d.js).
 */
export function openingGeometry(geo) {
  const rock = geo.getAttribute('aRock').array;
  // (os pontos de cada pedra: de `from` até antes de `to`)
  const from = [], to = [];
  for (let v = 0; v < rock.length; v++) {
    if (from[rock[v]] === undefined) from[rock[v]] = v;
    to[rock[v]] = v + 1;
  }
  const g = new THREE.BufferGeometry();
  for (const name of Object.keys(geo.attributes)) g.setAttribute(name, geo.attributes[name]);
  const index = new THREE.BufferAttribute(rock.length > 65535 ? new Uint32Array(rock.length) : new Uint16Array(rock.length), 1);
  index.setUsage(THREE.DynamicDrawUsage);
  g.setIndex(index);
  let now = null;
  const set = (list) => {
    const use = list.length ? list : [0];
    const key = use.join(',');
    if (key === now) return;
    now = key;
    let n = 0;
    for (const i of use) for (let v = from[i]; v < to[i]; v++) index.array[n++] = v;
    index.addUpdateRange(0, n);
    index.needsUpdate = true;
    g.setDrawRange(0, n);
  };
  set([]);
  return { geometry: g, set };
}

// ---------------------------------------------------------------- montar
/**
 * Monta o palco da caverna: { group, rocks, rockMeshes, casters, rect, floorRect, dispose }. `opts.fine` = px por cm do
 * chão fino (PC 1,2, celular 0,92) e `opts.fineMax` o lado máximo de cada pedaço dele (px). As pedras: as da Toca e as
 * até NEAR em volta (156 das 159 do mapa, 40 triângulos cada), numa malha só.
 */
export function buildToca(PD, view, opts = {}) {
  const map = view.map;
  const sun = new THREE.Vector3(view.cam.light.x, view.cam.light.z, view.cam.light.y).normalize();
  const rect = tocaRect(map);
  const group = new THREE.Group();
  const t0 = performance.now();
  // o chão: fino na Toca (com 1 m de folga) e grosso em volta, um pouco abaixo (onde o fino cobre, ele ganha)
  // (os objetos do mundo, world.js: as sombras do sol no chão saem deles; sem a lista, o chão fica sem nenhuma, e avisa)
  const props = (view.world && view.world.props) || [];
  if (view.world && !Array.isArray(view.world.props)) console.warn('teste 3D: o mundo do 2.5D não tem a lista dos objetos (world.props): o chão do 3D fica sem as sombras do sol');
  const floorRect = rect ? fineRect(map, rect) : null;
  const floorMats = [];
  const mk = (sun) => (tex) => {
    const m = floorMaterial(tex, sun);
    floorMats.push(m);
    return m;
  };
  // o grosso (o resto do mapa em volta, longe do fogo) com as sombras do sol pintadas, como o 2.5D; só até NEAR da Toca
  // (mais longe a câmera não chega com o herói lá dentro)
  const jobs = [];
  const near = rect ? grow(rect, NEAR, map) : { x0: 0, y0: 0, x1: map.w, y1: map.h };
  const coarse = floorTilesLazy(PD, map, props, near, opts.coarse || 0.12, 2048, mk(null), 1);
  coarse.group.position.y = -1.5;
  for (const m of coarse.group.children) m.renderOrder = ORDER.coarse;
  group.add(coarse.group);
  // (cada tarefa diz de qual chão é: o preparo trata o grosso e o fino à parte, view3d.js)
  for (const j of coarse.jobs) j.floor = 'grosso';
  jobs.push(...coarse.jobs);
  const back = backdrop();
  group.add(back);
  // o fino: o chão limpo e as sombras do sol numa máscara à parte (4 cm por ponto: a beirada sai macia como no 2.5D)
  let sunTex = null;
  if (floorRect) {
    sunTex = new THREE.CanvasTexture(paintSunMask(props, floorRect, 0.25));
    sunTex.colorSpace = THREE.SRGBColorSpace;
    // (a linha de cima da tela é o norte, lida com v = (y − y0)/altura: sem virar, como os pedaços do chão não precisam)
    sunTex.flipY = false;
    sunTex.generateMipmaps = false;
    sunTex.minFilter = THREE.LinearFilter;
    const fine = floorTilesLazy(PD, map, [], floorRect, opts.fine || 1, opts.fineMax || 2048, mk({ tex: sunTex, R: floorRect }), 2);
    for (const m of fine.group.children) m.renderOrder = ORDER.fine;
    group.add(fine.group);
    for (const j of fine.jobs) j.floor = 'fino';
    jobs.push(...fine.jobs);
  }
  const tFloor = performance.now();
  // as pedras: as da Toca e as em volta que a câmera alcança (NEAR)
  const keepR = rect ? grow(rect, NEAR, map) : null;
  const rocks = rocksOf(map.props || [], PD.math.rng, keepR ? (d) => inside(d, keepR) : null);
  const geo = rockGeometry(rocks, view.cam.light);
  const opening = openingGeometry(geo);
  const rockMeshes = [];
  for (const pass of [0, 1, 2]) {
    const mats = rockMaterials(sun, pass);
    const g = pass === 0 ? geo : opening.geometry;
    const body = new THREE.Mesh(g, mats.body);
    const ink = new THREE.Mesh(g, mats.ink);
    for (const m of [body, ink]) {
      m.frustumCulled = false;
      m.matrixAutoUpdate = false;
      // as transparentes depois de tudo (os quadros dos bichos têm a sua ordem: quadro3d.js)
      m.renderOrder = pass === 2 ? 20 : pass === 1 ? ORDER.rocksWindow : ORDER.rocks;
      group.add(m);
    }
    rockMeshes.push(body, ink);
  }
  // o fade de cada pedra (a janela): uma textura de um ponto por pedra
  const fadeData = new Uint8Array(Math.max(1, rocks.length) * 4);
  const fadeTex = new THREE.DataTexture(fadeData, Math.max(1, rocks.length), 1, THREE.RGBAFormat);
  fadeTex.needsUpdate = true;
  WINDOW.uFades.value = fadeTex;
  WINDOW.uFadeN.value = Math.max(1, rocks.length);
  const fades = new Float32Array(rocks.length);
  const tRocks = performance.now();
  view.timing && (view.timing.montar = { chao: tFloor - t0, pedras: tRocks - tFloor });
  return {
    group,
    rocks,
    rockMeshes,
    rect,
    floorRect,
    fades,
    fadeTex,
    /** Quais pedras estão abrindo (a janela): as duas passadas dela são só delas, e somem quando não há nenhuma. */
    setOpening(list) {
      opening.set(list);
      for (let j = 2; j < rockMeshes.length; j++) rockMeshes[j].visible = list.length > 0;
    },
    /** O chão ainda por pintar: uma tarefa por bloco (view3d.js roda umas por quadro antes de ligar o 3D). */
    jobs,
    /** A máscara das sombras do sol do chão fino (sobe uma vez; view3d.js solta a tela dela depois). */
    sunTex,
    /** As coisas paradas que fazem sombra no fogo (as pedras; o resto vem dos quadros: quadro3d.js). */
    casters: [{ geometry: geo }],
    /** Larguras do traço (px da tela WebGL) e da casca (cm) para o zoom e a densidade de agora. */
    setInk(zoom, dpr) {
      const ink = Math.max(1, 1.05 * zoom);
      for (const m of rockMeshes) {
        const u = m.material.uniforms;
        if (u.uEdgeW) u.uEdgeW.value = Math.max(0.6, ink * 0.7) * dpr;
        if (u.uRimW) u.uRimW.value = Math.max(0.8, 1.3 * zoom) * dpr;
        if (u.uW) u.uW.value = (ink * 1.15) / zoom;
      }
    },
    dispose() {
      geo.dispose();
      opening.geometry.dispose();
      for (const m of rockMeshes) m.material.dispose();
      for (const m of floorMats) {
        if (m.uniforms.map.value) m.uniforms.map.value.dispose();
        m.dispose();
      }
      group.traverse((o) => o.geometry && o.geometry !== geo && o.geometry.dispose());
      fadeTex.dispose();
      if (sunTex) sunTex.dispose();
      back.material.dispose();
    },
  };
}
