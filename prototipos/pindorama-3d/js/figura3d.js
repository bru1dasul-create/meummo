// O Birim em 3D (teste 3D, etapa 1; [arte], 17/12, "pode seguir, a arte faz tudo").
//
// O desenho 2.5D (character/renderer.js) já monta cada parte do corpo como bolas em 3D (centro em cm e raio) antes de
// achatar para a tela. Aqui cada pedaço vira um volume 3D: o casco das bolas, com a normal de cada ponto tirada da bola
// de onde ele veio (fica liso), pintado em 3 tons da paleta (luz, base e sombra, a mesma "meia-lua" do 2.5D) e com o
// contorno de tinta (a casca virada do avesso, um pouco maior, mais grossa do lado da sombra).
//
// O casco é montado UMA vez por pedaço; a cada quadro o pedaço só é movido e girado (o melhor encaixe rígido das bolas
// de agora sobre as do casco, pelo método de Horn). Pedaço que mudou de forma (o pescoço, a ponte do ombro, a bermuda
// no joelho) tem o casco refeito. Mesmo esqueleto e mesmas animações do 2.5D: nada de animação nova.
//
// Coordenadas: o jogo usa x leste, y sul, z cima (cm). O three usa X leste, Y cima, Z sul: (x, z, y). As duas bases são
// da mesma "mão" (leste × cima = sul), então nada sai espelhado.
import * as THREE from 'three';
import { HULL_MAX, hullTris } from './casco3d.js';
import { LIGHT_GLSL, SRGB_TO_LINEAR_GLSL, withLight } from './luz3d.js';

export const toThree = (p) => new THREE.Vector3(p.x, p.z, p.y);
/**
 * A camada (layers do three) dos bonecos: a cena desenha o palco (camada 0) e os bonecos separados — na câmera de sempre
 * só eles, e girando o vulto de quem está atrás de uma pedra (view3d.js).
 */
export const FIG_LAYER = 1;

/** Pontos de uma esfera de raio 1 (icosfera: nível 2 = 92 pontos; nível 1 = 42; nível 0 = 12), para o casco. */
const spherePoints = (detail) => {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const a = g.getAttribute('position');
  const seen = new Set();
  const out = [];
  for (let i = 0; i < a.count; i++) {
    const k = `${a.getX(i).toFixed(4)},${a.getY(i).toFixed(4)},${a.getZ(i).toFixed(4)}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(new THREE.Vector3(a.getX(i), a.getY(i), a.getZ(i)));
  }
  g.dispose();
  return out;
};
const SPHERE_PTS = [spherePoints(0), spherePoints(1), spherePoints(2)];
/**
 * Peça de muitas bolas (os anéis da bermuda, o tronco): no máximo o nível 1. A silhueta vem do arranjo das bolas, e a
 * perna da bermuda, que muda de forma a cada passo (o joelho dobra), é refeita quase todo quadro andando.
 */
const MANY_BALLS = 6;
/**
 * O nível da esfera de um pedaço pelo tamanho dele na tela: a maior bola com menos de 4 px de raio, nível 0; menos de
 * 10 px, nível 1; senão, 2 (sem `pxPerCm`, o 2 de antes). Triângulo menor que um ponto da tela é o pior caso para a placa
 * de vídeo do celular: medido no 23/12, 148 dos 168 pedaços do Birim tinham menos de 8 px e somavam 87% dos triângulos.
 */
export function detailFor(balls, pxPerCm) {
  const many = balls.length > MANY_BALLS;
  if (!(pxPerCm > 0)) return many ? 1 : 2;
  let r = 0;
  for (const b of balls) if (b.r > r) r = b.r;
  const px = r * pxPerCm;
  const lv = px < 4 ? 0 : px < 10 ? 1 : 2;
  return many ? Math.min(1, lv) : lv;
}

/** Os pontos do casco em montagem e o lugar de cada um na malha, mais 1 (reaproveitados a cada chamada). */
const HULL_PTS = new Float64Array(3 * HULL_MAX);
const HULL_ID = new Uint16Array(HULL_MAX);
/**
 * O casco liso de um grupo de bolas ({c: Vector3 (three), r: cm}), com o nível de esfera `detail` (detailFor):
 * BufferGeometry com índice e a normal de cada ponto vinda da bola de onde ele saiu. null se não der casco.
 */
export function hullGeometry(balls, detail = detailFor(balls)) {
  const unit = SPHERE_PTS[Math.max(0, Math.min(2, detail))], per = unit.length, n = balls.length * per;
  // (bolas demais para a conta: com menos pontos em cada uma)
  if (n > HULL_MAX) return detail > 0 ? hullGeometry(balls, Math.min(2, detail) - 1) : null;
  let k = 0;
  for (const { c, r } of balls) {
    const s = Math.max(0.15, r);
    for (const u of unit) {
      HULL_PTS[k++] = u.x * s + c.x;
      HULL_PTS[k++] = u.y * s + c.y;
      HULL_PTS[k++] = u.z * s + c.z;
    }
  }
  const hull = hullTris(HULL_PTS, n);
  if (!hull) return null;
  // só os pontos do casco, na ordem em que os triângulos os usam
  const { tri, used } = hull, pos = new Float32Array(used.length * 3), nor = new Float32Array(used.length * 3);
  for (const p of used) HULL_ID[p] = 0;
  let made = 0;
  for (let i = 0; i < tri.length; i++) {
    const p = tri[i];
    if (!HULL_ID[p]) {
      const u = unit[p % per], at = made * 3;
      for (let a = 0; a < 3; a++) pos[at + a] = HULL_PTS[p * 3 + a];
      nor[at] = u.x;
      nor[at + 1] = u.y;
      nor[at + 2] = u.z;
      HULL_ID[p] = ++made;
    }
    tri[i] = HULL_ID[p] - 1;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setIndex(new THREE.BufferAttribute(tri, 1));
  g.computeBoundingSphere();
  return g;
}

// ---------------------------------------------------------------- materiais: 3 tons e tinta
// Os bonecos recebem a luz do fogo em faixa (como o desenho: acende do lado dele) e o escuro do 2.5D (luz3d.js).
// Com TOON_INST, a mesma malha é desenhada várias vezes num desenho só (InstancedMesh: as peças pequenas da cabeça), cada
// cópia com a sua matriz e os seus três tons.
const TOON_V = /* glsl */ `
  varying vec3 vN;
  varying vec3 vW;
  #ifdef TOON_INST
  attribute vec3 aBase, aShade, aLit;
  varying vec3 vBase, vShade, vLit;
  #endif
  #include <clipping_planes_pars_vertex>
  void main() {
    #ifdef TOON_INST
    mat4 mm = modelMatrix * instanceMatrix;
    vBase = aBase;
    vShade = aShade;
    vLit = aLit;
    #else
    mat4 mm = modelMatrix;
    #endif
    vN = normalize(transpose(inverse(mat3(mm))) * normal);
    vec4 wp = mm * vec4(position, 1.0);
    vW = wp.xyz;
    vec4 mvPosition = viewMatrix * wp;
    gl_Position = projectionMatrix * mvPosition;
    #include <clipping_planes_vertex>
  }`;
const TOON_F = /* glsl */ `
  uniform vec3 uLight, uBase, uShade, uLit;
  uniform float uShadeAt, uLitAt, uAlpha;
  varying vec3 vN;
  varying vec3 vW;
  #ifdef TOON_INST
  varying vec3 vBase, vShade, vLit;
  #define TONE_BASE vBase
  #define TONE_SHADE vShade
  #define TONE_LIT vLit
  #else
  #define TONE_BASE uBase
  #define TONE_SHADE uShade
  #define TONE_LIT uLit
  #endif
  ${LIGHT_GLSL}
  #include <clipping_planes_pars_fragment>
  void main() {
    #include <clipping_planes_fragment>
    vec3 n = normalize(vN);
    float d = dot(n, uLight);
    float w = max(fwidth(d), 1e-3) * 1.2;
    vec3 c = mix(TONE_SHADE, TONE_BASE, smoothstep(uShadeAt - w, uShadeAt + w, d));
    c = mix(c, TONE_LIT, smoothstep(uLitAt - w, uLitAt + w, d));
    // (a sombra das coisas paradas vale também no boneco: atrás da pedra ou do barril, o fogo não chega)
    float E = fireAt(vW, n, 0.0, 1.0, fireVis(vW, n));
    c = fireAdd(c, E);
    gl_FragColor = vec4(darken(toSRGB(c), E), uAlpha);
  }`;
const INK_V = /* glsl */ `
  uniform float uW;
  uniform vec3 uShadow;
  #include <clipping_planes_pars_vertex>
  void main() {
    // a casca é empurrada no espaço do mundo (em cm): as peças da cabeça são esferas de raio 1 esticadas pela matriz, e
    // empurrar antes da matriz deixava o traço do boné 5 a 10 vezes mais grosso (o "leque" escuro atrás da cabeça)
    vec3 nw = normalize(transpose(inverse(mat3(modelMatrix))) * normal);
    // o traço é mais grosso do lado da sombra (como no 2.5D)
    float heavy = 0.5 + 0.5 * clamp(dot(nw, uShadow), 0.0, 1.0);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    wp.xyz += nw * uW * (0.75 + 0.6 * heavy);
    vec4 mvPosition = viewMatrix * wp;
    gl_Position = projectionMatrix * mvPosition;
    #include <clipping_planes_vertex>
  }`;
const INK_F = /* glsl */ `
  uniform vec3 uInk;
  ${LIGHT_GLSL}
  #include <clipping_planes_pars_fragment>
  void main() {
    #include <clipping_planes_fragment>
    gl_FragColor = vec4(darken(toSRGB(uInk), 0.0), 1.0);
  }`;

/** A luz do dia do 2.5D (iso.js: do alto à esquerda da tela), no espaço do three. */
export function lightOf(cam) {
  return toThree(cam.light).normalize();
}

export function toonMaterial(light, mat, opts = {}) {
  const m = new THREE.ShaderMaterial({
    uniforms: withLight({
      uLight: { value: light },
      uBase: { value: new THREE.Color(mat.base) },
      uShade: { value: new THREE.Color(mat.shade || mat.base) },
      uLit: { value: new THREE.Color(mat.light || mat.base) },
      uShadeAt: { value: -0.2 },
      uLitAt: { value: 0.7 },
      uAlpha: { value: 1 },
    }),
    vertexShader: TOON_V,
    fragmentShader: TOON_F,
    ...opts,
  });
  return m;
}
export function setToonColors(m, mat) {
  const u = m.uniforms;
  if (m.userData.key === mat) return;
  m.userData.key = mat;
  u.uBase.value.set(mat.base);
  u.uShade.value.set(mat.shade || mat.base);
  u.uLit.value.set(mat.light || mat.base);
}
export function inkMaterial(light, opts = {}) {
  return new THREE.ShaderMaterial({
    uniforms: withLight({ uW: { value: 0.5 }, uInk: { value: new THREE.Color('#1b100d') }, uShadow: { value: light.clone().negate() } }),
    vertexShader: INK_V,
    fragmentShader: INK_F,
    side: THREE.BackSide,
    ...opts,
  });
}

// O boneco numa malha só (Figure3D): os pontos já vêm no mundo, com os 3 tons de cada pedaço em cada ponto (sRGB).
const MERGED_V = /* glsl */ `
  attribute vec3 cBase;
  attribute vec3 cShade;
  attribute vec3 cLit;
  varying vec3 vN;
  varying vec3 vW;
  varying vec3 vB;
  varying vec3 vS;
  varying vec3 vL;
  ${SRGB_TO_LINEAR_GLSL}
  void main() {
    vN = normal;
    vW = position;
    vB = toLinear(cBase);
    vS = toLinear(cShade);
    vL = toLinear(cLit);
    gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
  }`;
const MERGED_F = /* glsl */ `
  uniform vec3 uLight;
  uniform float uShadeAt, uLitAt;
  varying vec3 vN;
  varying vec3 vW;
  varying vec3 vB;
  varying vec3 vS;
  varying vec3 vL;
  ${LIGHT_GLSL}
  void main() {
    vec3 n = normalize(vN);
    float d = dot(n, uLight);
    float w = max(fwidth(d), 1e-3) * 1.2;
    vec3 c = mix(vS, vB, smoothstep(uShadeAt - w, uShadeAt + w, d));
    c = mix(c, vL, smoothstep(uLitAt - w, uLitAt + w, d));
    float E = fireAt(vW, n, 0.0, 1.0, fireVis(vW, n));
    c = fireAdd(c, E);
    gl_FragColor = vec4(darken(toSRGB(c), E), 1.0);
  }`;
const MERGED_INK_V = /* glsl */ `
  uniform float uW;
  uniform vec3 uShadow;
  void main() {
    // (o traço mais grosso do lado da sombra, como no 2.5D)
    float heavy = 0.5 + 0.5 * clamp(dot(normal, uShadow), 0.0, 1.0);
    vec3 p = position + normal * uW * (0.75 + 0.6 * heavy);
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }`;

/** Os materiais de um boneco numa malha só: { toon, ink }. */
export function mergedMaterials(light) {
  const toon = new THREE.ShaderMaterial({
    uniforms: withLight({ uLight: { value: light }, uShadeAt: { value: -0.2 }, uLitAt: { value: 0.7 } }),
    vertexShader: MERGED_V,
    fragmentShader: MERGED_F,
  });
  const ink = new THREE.ShaderMaterial({
    uniforms: withLight({ uW: { value: 0.5 }, uInk: { value: new THREE.Color('#1b100d') }, uShadow: { value: light.clone().negate() } }),
    vertexShader: MERGED_INK_V,
    fragmentShader: INK_F,
    side: THREE.BackSide,
  });
  return { toon, ink };
}

// ---------------------------------------------------------------- encaixe rígido (Horn, quatérnio)
/**
 * A rotação e o deslocamento que melhor levam os pontos A sobre os B (mesma ordem): {q, t, err} com err = o maior erro
 * (cm). Para 1 ponto, só desloca.
 */
export function rigidFit(A, B, prev) {
  // (com números soltos e sem criar objetos nas voltas: são ~190 pedaços por Birim a cada quadro)
  const n = A.length;
  let cax = 0, cay = 0, caz = 0, cbx = 0, cby = 0, cbz = 0;
  for (let i = 0; i < n; i++) {
    cax += A[i].x; cay += A[i].y; caz += A[i].z;
    cbx += B[i].x; cby += B[i].y; cbz += B[i].z;
  }
  cax /= n; cay /= n; caz /= n; cbx /= n; cby /= n; cbz /= n;
  let qw = 1, qx = 0, qy = 0, qz = 0;
  if (n === 2) {
    // um tubo de duas bolas: o giro que leva uma direção na outra (o giro em volta do próprio eixo não aparece)
    const da = new THREE.Vector3(A[1].x - A[0].x, A[1].y - A[0].y, A[1].z - A[0].z);
    const db = new THREE.Vector3(B[1].x - B[0].x, B[1].y - B[0].y, B[1].z - B[0].z);
    if (da.lengthSq() > 1e-12 && db.lengthSq() > 1e-12) {
      const q2 = new THREE.Quaternion().setFromUnitVectors(da.normalize(), db.normalize());
      qw = q2.w; qx = q2.x; qy = q2.y; qz = q2.z;
    }
  } else if (n >= 3) {
    let Sxx = 0, Sxy = 0, Sxz = 0, Syx = 0, Syy = 0, Syz = 0, Szx = 0, Szy = 0, Szz = 0;
    for (let i = 0; i < n; i++) {
      const ax = A[i].x - cax, ay = A[i].y - cay, az = A[i].z - caz;
      const bx = B[i].x - cbx, by = B[i].y - cby, bz = B[i].z - cbz;
      Sxx += ax * bx; Sxy += ax * by; Sxz += ax * bz;
      Syx += ay * bx; Syy += ay * by; Syz += ay * bz;
      Szx += az * bx; Szy += az * by; Szz += az * bz;
    }
    // a matriz de Horn (simétrica, 4×4) e o maior autovetor dela, por potência com deslocamento (o maior disco de
    // Gershgorin deixa tudo positivo), começando do giro do quadro anterior: o pedaço quase não muda e converge rápido
    const n00 = Sxx + Syy + Szz, n01 = Syz - Szy, n02 = Szx - Sxz, n03 = Sxy - Syx;
    const n11 = Sxx - Syy - Szz, n12 = Sxy + Syx, n13 = Szx + Sxz;
    const n22 = -Sxx + Syy - Szz, n23 = Syz + Szy;
    const n33 = -Sxx - Syy + Szz;
    const shift = Math.max(
      Math.abs(n00) + Math.abs(n01) + Math.abs(n02) + Math.abs(n03),
      Math.abs(n01) + Math.abs(n11) + Math.abs(n12) + Math.abs(n13),
      Math.abs(n02) + Math.abs(n12) + Math.abs(n22) + Math.abs(n23),
      Math.abs(n03) + Math.abs(n13) + Math.abs(n23) + Math.abs(n33),
    );
    let v0 = 1, v1 = 0, v2 = 0, v3 = 0;
    if (prev && Math.abs(prev.w) + Math.abs(prev.x) + Math.abs(prev.y) + Math.abs(prev.z) > 0.5) {
      v0 = prev.w; v1 = prev.x; v2 = prev.y; v3 = prev.z;
    }
    for (let it = 0; it < (prev ? 40 : 120); it++) {
      const w0 = n00 * v0 + n01 * v1 + n02 * v2 + n03 * v3 + shift * v0;
      const w1 = n01 * v0 + n11 * v1 + n12 * v2 + n13 * v3 + shift * v1;
      const w2 = n02 * v0 + n12 * v1 + n22 * v2 + n23 * v3 + shift * v2;
      const w3 = n03 * v0 + n13 * v1 + n23 * v2 + n33 * v3 + shift * v3;
      const l = Math.hypot(w0, w1, w2, w3) || 1;
      const d = Math.abs(w0 / l - v0) + Math.abs(w1 / l - v1) + Math.abs(w2 / l - v2) + Math.abs(w3 / l - v3);
      v0 = w0 / l; v1 = w1 / l; v2 = w2 / l; v3 = w3 / l;
      if (d < 1e-9) break;
    }
    const l = Math.hypot(v0, v1, v2, v3) || 1;
    qw = v0 / l; qx = v1 / l; qy = v2 / l; qz = v3 / l;
  }
  // girar um ponto pelo quatérnio (sem objetos)
  const rot = (x, y, z, out) => {
    const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
    out[0] = x + qw * tx + (qy * tz - qz * ty);
    out[1] = y + qw * ty + (qz * tx - qx * tz);
    out[2] = z + qw * tz + (qx * ty - qy * tx);
    return out;
  };
  const r = [0, 0, 0];
  rot(cax, cay, caz, r);
  const tx = cbx - r[0], ty = cby - r[1], tz = cbz - r[2];
  let err = 0;
  for (let i = 0; i < n; i++) {
    rot(A[i].x, A[i].y, A[i].z, r);
    const e = Math.hypot(r[0] + tx - B[i].x, r[1] + ty - B[i].y, r[2] + tz - B[i].z);
    if (e > err) err = e;
  }
  return { q: new THREE.Quaternion(qx, qy, qz, qw), t: new THREE.Vector3(tx, ty, tz), err };
}

// ---------------------------------------------------------------- o boneco
/** Quanto o encaixe pode errar (cm) antes de o casco ser refeito. */
export const FIT_TOL = 0.35;
/**
 * Quantas formas antigas cada pedaço guarda. O passo se repete (a perna do 3º passo é a do 1º), e encaixar numa forma
 * guardada custa bem menos que refazer o casco (medido no 22/12, andando sem parar: 4,45 → 3,2 ms por quadro).
 */
const KEEP_SHAPES = 12;

/**
 * As distâncias entre as bolas de um pedaço (todas até 8 bolas; com mais, três por bola). Girar e andar não mudam
 * nenhuma: se uma mudou mais que duas vezes a folga do encaixe, nenhum giro encaixa, e nem precisa tentar (`apart`).
 * Medido no 26/12, andando: 44 encaixes por quadro não serviam, quase todos nas formas guardadas da bermuda.
 */
export function gapsOf(pts) {
  const n = pts.length, out = [];
  const gap = (i, j) => out.push(Math.sqrt((pts[i].x - pts[j].x) ** 2 + (pts[i].y - pts[j].y) ** 2 + (pts[i].z - pts[j].z) ** 2));
  if (n <= 8) {
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) gap(i, j);
  } else {
    for (const step of [n >> 1, (n / 3) | 0, 1]) for (let i = 0; i < n; i++) gap(i, (i + step) % n);
  }
  return out;
}
/** Com as distâncias `a` e `b` (gapsOf), nenhum giro encaixa um no outro com o maior erro até `tol` cm. */
export function apart(a, b, tol) {
  // (a folga das contas: 0,001 cm)
  const most = 2 * tol + 1e-3;
  for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > most) return true;
  return false;
}

/** Os 3 tons de uma pintura em sRGB (0-255): [base, sombra, luz] × rgb, guardados pelas cores. */
const TONES = new Map();
const tmpColor = new THREE.Color();
export function tonesOf(mat) {
  const key = `${mat.base}|${mat.shade || ''}|${mat.light || ''}`;
  let t = TONES.get(key);
  if (!t) {
    t = new Uint8Array(9);
    [mat.base, mat.shade || mat.base, mat.light || mat.base].forEach((c, i) => {
      const n = tmpColor.set(c).getHex(THREE.SRGBColorSpace);
      t[i * 3] = (n >> 16) & 255;
      t[i * 3 + 1] = (n >> 8) & 255;
      t[i * 3 + 2] = n & 255;
    });
    TONES.set(key, t);
  }
  return t;
}
/** (a malha solta de um pedaço é só para contas: nunca é desenhada) */
const LOOSE_MAT = new THREE.MeshBasicMaterial();

/**
 * Um personagem em 3D, numa malha só (etapa 2). `update(parts)` recebe a lista do quadro: [{ key, balls: [{c: Vector3,
 * r}], mat: {base, shade, light} }]. Cada pedaço tem o seu casco (feito uma vez e depois só movido e girado pelo
 * encaixe), e todos os pedaços visíveis vão juntos para UMA geometria, já na pose: os pontos no mundo e os 3 tons em
 * cada ponto. São 2 chamadas de desenho por boneco (os tons e a tinta), no lugar de 2 por pedaço (334 a 432 andando,
 * na etapa 1: medido no 22/12, 237 chamadas viraram 15 com a cabeça). `mats` = { toon, ink } (mergedMaterials).
 */
export class Figure3D {
  constructor(mats, opts = {}) {
    this.group = new THREE.Group();
    this.mats = mats;
    this.tol = opts.tol || FIT_TOL;
    /** key → { g (casco), m (Matrix4: a pose), tones, ref: [Vector3] (os centros do casco), radii, detail, gaps, q, on, shapes } */
    this.pieces = new Map();
    this.rebuilds = 0;
    /** Quantas vezes cada pedaço teve o casco refeito, e por quê (para conferir: o ideal é quase sempre "moveu"). */
    this.why = new Map();
    this.capV = 0;
    this.capI = 0;
    this.verts = 0;
    this.tris = 0;
    const empty = new THREE.BufferGeometry();
    this.mesh = new THREE.Mesh(empty, mats.toon);
    this.inkMesh = new THREE.Mesh(empty, mats.ink);
    for (const m of [this.mesh, this.inkMesh]) {
      m.frustumCulled = false;
      m.matrixAutoUpdate = false;
      m.layers.set(FIG_LAYER);
      this.group.add(m);
    }
    this._loose = new Map();
    /** Os pedaços que não deram casco na preparação (chave → as bolas): não tenta de novo a cada vez. */
    this._noHull = new Map();
    this.made = 0;
  }
  setInkWidth(cm) {
    this.mats.ink.uniforms.uW.value = cm;
  }
  /**
   * `pxPerCm`: quantos pontos da tela WebGL cada cm ocupa agora (zoom × densidade), para o nível da esfera de cada
   * pedaço (detailFor). Um pedaço só é refeito por isso quando precisa de MAIS detalhe (o zoom aumentou): diminuir o
   * zoom não refaz nada. (A preparação do 3D, que não pode travar o quadro, monta pelo `buildSome`.)
   */
  update(parts, pxPerCm) {
    const seen = new Set();
    for (const p of parts) {
      seen.add(p.key);
      let pc = this.pieces.get(p.key);
      const centers = p.balls.map((b) => b.c);
      const detail = detailFor(p.balls, pxPerCm);
      const sameBalls = (e) => this._fits(e, p.balls, detail);
      let fit = null;
      let why = 'novo';
      // (só de quem já mudou de forma: os outros encaixam de primeira)
      const gaps = pc && pc.shapes.length ? gapsOf(centers) : null;
      if (pc) {
        if (pc.ref.length !== centers.length) why = 'contagem';
        else if (pc.detail < detail) why = 'detalhe';
        else if (!sameBalls(pc)) why = 'raio';
        else if (gaps && apart(pc.gaps || (pc.gaps = gapsOf(pc.ref)), gaps, this.tol)) why = 'forma';
        else {
          fit = rigidFit(pc.ref, centers, pc.q);
          if (fit.err > this.tol) {
            why = 'forma';
            fit = null;
          }
        }
        // uma forma guardada que encaixe (da mais nova para a mais velha): troca sem refazer o casco
        for (let i = pc.shapes.length - 1; !fit && i >= 0; i--) {
          const e = pc.shapes[i];
          if (!sameBalls(e) || apart(e.gaps || (e.gaps = gapsOf(e.ref)), gaps, this.tol)) continue;
          const f2 = rigidFit(e.ref, centers, null);
          if (f2.err > this.tol) continue;
          pc.shapes.splice(i, 1);
          pc.shapes.push({ g: pc.g, ref: pc.ref, radii: pc.radii, detail: pc.detail, gaps: pc.gaps });
          pc.g = e.g;
          pc.ref = e.ref;
          pc.radii = e.radii;
          pc.detail = e.detail;
          pc.gaps = e.gaps;
          fit = f2;
        }
      }
      if (!fit) {
        // (sem casco: o pedaço fica como estava)
        const made = this._rebuild(p, pc, detail, why);
        if (!made) continue;
        pc = made;
      } else {
        pc.q = fit.q;
        pc.m.compose(fit.t, fit.q, ONE);
      }
      pc.tones = tonesOf(p.mat);
      pc.on = true;
    }
    // o que não veio neste quadro (ex.: a franja virada para trás) some, sem apagar
    for (const [key, pc] of this.pieces) if (!seen.has(key)) pc.on = false;
    this._pack();
  }
  /**
   * A preparação do 3D (sem desenhar nada): faz os cascos que faltam para estas `parts`, um por vez, até o relógio
   * (performance.now, ms) passar do `deadline`. Não encaixa nem junta (o 1º quadro de verdade faz isso, na pose dele):
   * um pedaço que já tem o casco das mesmas bolas conta como pronto, então cada vez só custa os cascos novos, com a pose
   * mudando ou não. `force`: faz ao menos um antes de olhar o relógio (a preparação sempre anda, também no aparelho em
   * que o prazo já venceu antes). `made`: quantos fez agora. Devolve se não falta nenhum. (Achado da 3ª revisão, 23/12:
   * refazer a pose a cada vez, andando, podia nunca acabar num celular lento.)
   */
  buildSome(parts, pxPerCm, deadline = Infinity, force = false) {
    this.made = 0;
    for (const p of parts) {
      const detail = detailFor(p.balls, pxPerCm);
      const pc = this.pieces.get(p.key);
      if (pc && (this._fits(pc, p.balls, detail) || pc.shapes.some((e) => this._fits(e, p.balls, detail)))) continue;
      const tag = `${p.balls.length}|${detail}|${p.balls.map((b) => b.r.toFixed(2)).join(',')}`;
      if (this._noHull.get(p.key) === tag) continue;
      if ((this.made > 0 || !force) && performance.now() > deadline) return false;
      const made = this._rebuild(p, pc, detail, pc ? 'preparo' : 'novo');
      if (!made) {
        // (sem casco para estas bolas: não tenta de novo a cada vez)
        this._noHull.set(p.key, tag);
        continue;
      }
      made.tones = tonesOf(p.mat);
      // (fica escondido até o 1º encaixe de verdade)
      made.on = false;
      this.made++;
    }
    return true;
  }
  /** O casco `e` serve para estas bolas: o mesmo tanto, os mesmos raios e o detalhe pedido (ou mais). */
  _fits(e, balls, detail) {
    return e.ref.length === balls.length && e.detail >= detail && balls.every((b, i) => Math.abs(b.r - e.radii[i]) < 0.05);
  }
  /** Faz o casco novo do pedaço `p` (guardando o velho entre as formas). null se não der casco. */
  _rebuild(p, pc, detail, why) {
    const tag = `${p.key} ${why}`;
    this.why.set(tag, (this.why.get(tag) || 0) + 1);
    const g = hullGeometry(p.balls, detail);
    if (!g) return null;
    this.rebuilds++;
    if (!pc) {
      pc = { g, m: new THREE.Matrix4(), tones: null, ref: [], radii: [], detail, gaps: null, q: null, on: true, shapes: [] };
      this.pieces.set(p.key, pc);
    } else {
      pc.shapes.push({ g: pc.g, ref: pc.ref, radii: pc.radii, detail: pc.detail, gaps: pc.gaps });
      while (pc.shapes.length > KEEP_SHAPES) pc.shapes.shift().g.dispose();
      pc.g = g;
    }
    pc.ref = p.balls.map((b) => b.c.clone());
    pc.radii = p.balls.map((b) => b.r);
    // (feitas quando precisar: a maior parte dos pedaços nunca muda de forma)
    pc.gaps = null;
    pc.detail = detail;
    pc.q = null;
    pc.m.identity();
    return pc;
  }
  /** Junta os pedaços visíveis numa geometria só, já na pose (pontos e normais no mundo, os 3 tons em cada ponto). */
  _pack() {
    let nv = 0, ni = 0;
    const list = [];
    for (const pc of this.pieces.values()) {
      if (!pc.on) continue;
      list.push(pc);
      nv += pc.g.attributes.position.count;
      ni += pc.g.index.count;
    }
    // (também sem nenhum pedaço ainda: sem nada para juntar, a malha cresce do mesmo jeito e fica vazia)
    if (!this.capV || nv > this.capV || ni > this.capI) this._grow(Math.ceil(nv * 1.3) + 64, Math.ceil(ni * 1.3) + 192);
    const geo = this.mesh.geometry;
    const P = geo.attributes.position.array, N = geo.attributes.normal.array;
    const CB = geo.attributes.cBase.array, CS = geo.attributes.cShade.array, CL = geo.attributes.cLit.array;
    const I = geo.index.array;
    let v = 0, i = 0;
    for (const pc of list) {
      const g = pc.g;
      const p = g.attributes.position.array, n = g.attributes.normal.array, ix = g.index.array;
      const e = pc.m.elements;
      const t = pc.tones;
      const first = v;
      const cnt = g.attributes.position.count;
      for (let k = 0; k < cnt; k++) {
        const x = p[3 * k], y = p[3 * k + 1], z = p[3 * k + 2];
        const nx = n[3 * k], ny = n[3 * k + 1], nz = n[3 * k + 2];
        const o = 3 * v;
        P[o] = e[0] * x + e[4] * y + e[8] * z + e[12];
        P[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
        P[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
        // (a pose é rígida: girar a normal basta)
        N[o] = e[0] * nx + e[4] * ny + e[8] * nz;
        N[o + 1] = e[1] * nx + e[5] * ny + e[9] * nz;
        N[o + 2] = e[2] * nx + e[6] * ny + e[10] * nz;
        CB[o] = t[0];
        CB[o + 1] = t[1];
        CB[o + 2] = t[2];
        CS[o] = t[3];
        CS[o + 1] = t[4];
        CS[o + 2] = t[5];
        CL[o] = t[6];
        CL[o + 1] = t[7];
        CL[o + 2] = t[8];
        v++;
      }
      for (let k = 0; k < ix.length; k++) I[i++] = ix[k] + first;
    }
    for (const k of ['position', 'normal', 'cBase', 'cShade', 'cLit']) {
      const a = geo.attributes[k];
      a.clearUpdateRanges();
      a.addUpdateRange(0, v * 3);
      a.needsUpdate = true;
    }
    geo.index.clearUpdateRanges();
    geo.index.addUpdateRange(0, i);
    geo.index.needsUpdate = true;
    geo.setDrawRange(0, i);
    this.verts = v;
    this.tris = i / 3;
  }
  _grow(capV, capI) {
    const old = this.mesh.geometry;
    const geo = new THREE.BufferGeometry();
    const dyn = (a) => a.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', dyn(new THREE.BufferAttribute(new Float32Array(capV * 3), 3)));
    geo.setAttribute('normal', dyn(new THREE.BufferAttribute(new Float32Array(capV * 3), 3)));
    for (const k of ['cBase', 'cShade', 'cLit']) geo.setAttribute(k, dyn(new THREE.BufferAttribute(new Uint8Array(capV * 3), 3, true)));
    geo.setIndex(dyn(new THREE.BufferAttribute(new Uint32Array(capI), 1)));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e7);
    this.mesh.geometry = geo;
    this.inkMesh.geometry = geo;
    old.dispose();
    this.capV = capV;
    this.capI = capI;
  }
  /** A malha solta de um pedaço, na pose (só para contas, como o raio que acha o rosto): nunca vai para a cena. */
  meshOf(key) {
    const pc = this.pieces.get(key);
    if (!pc) return null;
    let m = this._loose.get(key);
    if (!m) {
      m = new THREE.Mesh(pc.g, LOOSE_MAT);
      m.matrixAutoUpdate = false;
      m.layers.set(FIG_LAYER);
      this._loose.set(key, m);
    }
    m.geometry = pc.g;
    m.matrix.copy(pc.m);
    return m;
  }
  dispose() {
    for (const pc of this.pieces.values()) {
      pc.g.dispose();
      for (const e of pc.shapes) e.g.dispose();
    }
    this.mesh.geometry.dispose();
    this.pieces.clear();
    this._loose.clear();
  }
}
const ONE = new THREE.Vector3(1, 1, 1);

// ---------------------------------------------------------------- a cabeça: boné, óculos, olhos e sobrancelhas
const UNIT_SPHERE = new THREE.SphereGeometry(1, 32, 20);
const SMALL_SPHERE = new THREE.SphereGeometry(1, 20, 12);
const EYE_WHITE = { base: '#f3d8ae', shade: '#d4b386', light: '#fff0d6' };
const IRIS = { base: '#2a1a12', shade: '#140c08', light: '#4b3022' };
const BROW = { base: '#2a1d17', shade: '#160f0b', light: '#3d2a20' };
const FRAME = { base: '#1b1412', shade: '#0d0908', light: '#3a2c26' };

/** A frente da pele (y, unidades da cabeça) no ponto (x, z): a mais de fora entre as esferas da cabeça (sem as à parte). */
export function skinY(MDL, x, z) {
  let best = -Infinity;
  for (const s of MDL.HEAD.spheres || []) {
    if (s.apart) continue;
    const q = s.r * s.r - (x - s.p[0]) ** 2 - (z - s.p[2]) ** 2;
    if (q > 0) best = Math.max(best, s.p[1] + Math.sqrt(q));
  }
  return Number.isFinite(best) ? best : 13.5;
}

/**
 * O que no 2.5D é pintura e não bola: a copa do boné (o elipsoide da casca cortado pela barra inclinada, CAP do
 * birim.js), as lentes laranja deitadas na copa, os olhos e as sobrancelhas assentados na superfície do rosto. Cada peça
 * é uma esfera de raio 1 com a matriz do quadro (centro + três eixos × raios), presa à cabeça.
 */
export class HeadExtras3D {
  constructor(light, birim) {
    this.birim = birim;
    this.group = new THREE.Group();
    this.light = light;
    this.plane = new THREE.Plane();
    const PAL = birim.PALETTE;
    const capMat = toonMaterial(light, PAL.cap, { clipping: true, side: THREE.DoubleSide });
    capMat.clippingPlanes = [this.plane];
    const capInk = inkMaterial(light, { clipping: true });
    capInk.clippingPlanes = [this.plane];
    this.capInk = capInk;
    const lens = { base: PAL.lens[1], light: PAL.lens[0], shade: PAL.lens[2] };
    const mk = (geo, mat) => {
      const m = new THREE.Mesh(geo, mat);
      m.matrixAutoUpdate = false;
      m.layers.set(FIG_LAYER);
      this.group.add(m);
      return m;
    };
    this.cap = mk(UNIT_SPHERE, capMat);
    this.capInkMesh = mk(UNIT_SPHERE, capInk);
    // as 11 peças pequenas (aros, lentes, ponte, olhos, íris e sobrancelhas): cada uma guarda a matriz dela (e o raio do
    // teste do rosto acerta nela), mas fica fora da cena (nem compila: o three compila até o que está escondido) e o
    // desenho é um só, com uma cópia por peça (`inst`)
    const tones = [];
    const piece = (mat) => {
      const m = new THREE.Mesh(SMALL_SPHERE, LOOSE_MAT);
      m.matrixAutoUpdate = false;
      m.layers.set(FIG_LAYER);
      tones.push(mat);
      return m;
    };
    const white = { ...EYE_WHITE, base: PAL.eyeWhite || EYE_WHITE.base };
    this.rims = [piece(PAL.frame || FRAME), piece(PAL.frame || FRAME)];
    this.lenses = [piece(lens), piece(lens)];
    this.bridge = piece(PAL.frame || FRAME);
    this.whites = [piece(white), piece(white)];
    this.irises = [piece(IRIS), piece(IRIS)];
    this.brows = [piece(BROW), piece(BROW)];
    this.pieces = [...this.rims, ...this.lenses, this.bridge, ...this.whites, ...this.irises, ...this.brows];
    const g = SMALL_SPHERE.clone();
    const n = this.pieces.length;
    const tone = (key) => {
      const a = new Float32Array(n * 3);
      const c = new THREE.Color();
      tones.forEach((t, i) => c.set(t[key] || t.base).toArray(a, i * 3));
      return new THREE.InstancedBufferAttribute(a, 3);
    };
    g.setAttribute('aBase', tone('base'));
    g.setAttribute('aShade', tone('shade'));
    g.setAttribute('aLit', tone('light'));
    this.inst = new THREE.InstancedMesh(g, toonMaterial(light, FRAME, { defines: { TOON_INST: 1 } }), n);
    this.inst.matrixAutoUpdate = false;
    this.inst.frustumCulled = false;
    this.inst.layers.set(FIG_LAYER);
    this.group.add(this.inst);
    /** Onde os olhos e as sobrancelhas encostam no rosto (unidades da cabeça), achado pelo raio; e em que casco. */
    this.faceY = null;
    this._faceGeo = null;
  }
  setInkWidth(cm) {
    this.capInk.uniforms.uW.value = cm;
  }
  /**
   * `H`: a base da cabeça do quadro ({ at(x,y,z) → ponto do jogo, r, f, u (unitários, jogo), hs }); `headMesh`: o casco;
   * `look`: o piscar e o olhar do quadro (os mesmos do 2.5D: `blink` 0 a 1, `gazeX`, `gazeY`).
   */
  update(H, headMesh, MDL, look = {}) {
    const CAP = this.birim.CAP;
    const R = toThree(H.r).normalize(), F = toThree(H.f).normalize(), U = toThree(H.u).normalize();
    const P = (x, y, z) => toThree(H.at(x, y, z));
    const hs = H.hs;
    /** Matriz de uma esfera de raio 1: centro e três eixos com os raios (cm). */
    const place = (mesh, c, a, b, d, ra, rb, rd) => {
      mesh.matrix.makeBasis(a.clone().multiplyScalar(ra), b.clone().multiplyScalar(rb), d.clone().multiplyScalar(rd)).setPosition(c);
    };
    // a copa: o elipsoide da casca nos eixos da cabeça, cortado pela barra (acima dela fica)
    const [cx, cy, cz] = CAP.c, [ax, ay, az] = CAP.a;
    place(this.cap, P(cx, cy, cz), R, F, U, (ax + 0.15) * hs, (ay + 0.15) * hs, (az + 0.15) * hs);
    this.capInkMesh.matrix.copy(this.cap.matrix);
    const n = R.clone().multiplyScalar(CAP.n[0]).addScaledVector(F, CAP.n[1]).addScaledVector(U, CAP.n[2]).normalize();
    this.plane.setFromNormalAndCoplanarPoint(n, P(CAP.n[0] * CAP.d, CAP.n[1] * CAP.d, CAP.n[2] * CAP.d));
    // os óculos: deitados na copa (o eixo fino ao longo da normal da casca)
    const capSurface = (x, z) => cy + ay * Math.sqrt(Math.max(0, 1 - ((x - cx) / ax) ** 2 - ((z - cz) / az) ** 2));
    const capNormal = (x, y, z) => R.clone().multiplyScalar((x - cx) / (ax * ax)).addScaledVector(F, (y - cy) / (ay * ay)).addScaledVector(U, (z - cz) / (az * az)).normalize();
    [-1, 1].forEach((sx, i) => {
      const x = sx * 5.4, z = 10.4, y = capSurface(x, z);
      const N = capNormal(x, y, z);
      const side = R.clone().addScaledVector(N, -R.dot(N)).normalize();
      const up = new THREE.Vector3().crossVectors(N, side).normalize();
      const base = P(x, y, z);
      place(this.rims[i], base.clone().addScaledVector(N, 0.35 * hs), side, up, N, 3.7 * hs, 3.0 * hs, 0.7 * hs);
      place(this.lenses[i], base.clone().addScaledVector(N, 0.9 * hs), side, up, N, 3.1 * hs, 2.45 * hs, 0.55 * hs);
    });
    {
      const x = 0, z = 11.2, y = capSurface(x, z);
      place(this.bridge, P(x, y, z).addScaledVector(capNormal(x, y, z), 0.6 * hs), R, U, capNormal(x, y, z), 1.7 * hs, 0.7 * hs, 0.6 * hs);
    }
    // olhos e sobrancelhas: onde o raio vindo da frente bate no casco da cabeça (uma vez para cada casco; depois, nos
    // eixos dela). O casco muda com o zoom (o detalhe sobe: a pele avança até meia unidade) e a 3ª revisão (23/12) achou
    // os olhos enterrados no casco novo, com o rosto do velho
    const E = MDL.HEAD.eye;
    if (headMesh && headMesh.geometry !== this._faceGeo) this.faceY = null;
    if (!this.faceY && headMesh) {
      headMesh.updateMatrixWorld(true);
      const ray = new THREE.Raycaster();
      // (o casco fica na camada dos bonecos, e o raio só acerta o que está na camada dele: sem isto ele nunca batia e os
      // olhos ficavam enterrados dentro da cabeça)
      ray.layers.set(FIG_LAYER);
      const hitY = (x, z) => {
        ray.set(P(x, 30, z), F.clone().negate());
        const h = ray.intersectObject(headMesh, false)[0];
        // a distância do ponto de partida até a batida, em unidades da cabeça
        return h ? 30 - h.distance / hs : null;
      };
      const eye = hitY(E.x, E.z), brow = hitY(E.x * 1.02, E.z + 3.4);
      // (sem batida, não guarda: tenta de novo no próximo quadro)
      if (eye !== null && brow !== null) {
        this.faceY = { eye, brow };
        this._faceGeo = headMesh.geometry;
      }
    }
    // (até achar: a pele das esferas da cabeça, a mesma conta do rosto do 2.5D — birim.js, faceY)
    const fy = this.faceY || { eye: skinY(MDL, E.x, E.z), brow: skinY(MDL, E.x * 1.02, E.z + 3.4) };
    // o piscar fecha o olho para o meio (como no 2.5D: a amêndoa baixa até 8% da altura e a íris some antes de fechar)
    const blink = Math.min(1, Math.max(0, look.blink || 0));
    const open = 1 - blink * 0.92;
    const gx = (look.gazeX || 0) * 0.9, gz = (look.gazeY || 0) * 0.5;
    [-1, 1].forEach((sx, i) => {
      const ex = sx * E.x;
      place(this.whites[i], P(ex, fy.eye - 0.2, E.z), R, U, F, E.w * 0.5 * hs, E.h * 0.62 * hs * open, 0.45);
      place(this.irises[i], P(ex + sx * 0.15 - gx, fy.eye + 0.1, E.z + gz), R, U, F, E.iris * 1.05 * hs, E.iris * hs * Math.min(1, open * 1.4), 0.3);
      place(this.brows[i], P(ex * 1.02, fy.brow, E.z + 3.4 - blink * 0.5), R, U, F, 3.3 * hs, 0.75 * hs, 0.4);
    });
    // as cópias: a matriz de cada peça (a íris escondida no piscar: encolhida a nada). (As peças ficam fora da cena: a
    // matriz no mundo é a própria, a cabeça fica no ponto zero)
    this.pieces.forEach((m, i) => {
      m.matrixWorld.copy(m.matrix);
      const hidden = (m === this.irises[0] || m === this.irises[1]) && blink >= 0.85;
      this.inst.setMatrixAt(i, hidden ? ZERO : m.matrix);
    });
    this.inst.instanceMatrix.needsUpdate = true;
  }
  dispose() {
    for (const m of this.group.children) m.material.dispose();
    this.inst.geometry.dispose();
  }
}
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
