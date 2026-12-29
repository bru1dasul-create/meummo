// Os quadros em pé do teste 3D (etapa 2; [arte], 22/12): o que o 3D ainda não modela (os bichos, a Cuca, a fumaça de
// virar e os objetos pequenos da Toca: o caldeirão com o fogo, as estantes, os barris, o caixote, os cogumelos) é pintado
// pelo PRÓPRIO 2.5D, com a câmera de agora (girada também: os pintores do 2.5D projetam cada ponto pela câmera), numa tela
// pequena, e posto de pé no 3D.
//
// O quadro é um plano em pé, virado para a câmera, preso num ponto do chão (o pé): cada ponto da pintura cai exatamente
// onde o 2.5D o pintaria (um passo de lado = zoom px; um cm de altura = zoom·cos(30°) px), e a profundidade cresce com a
// altura como a de um corpo de pé (nunca uma profundidade só: a cabeça da Cuca não é cortada pela pedra de trás). Ele é
// puxado alguns cm para a câmera pela linha de visão (a imagem não sai do lugar), para o bicho não entrar na pedra.
// Duas passadas: o miolo (o que é cheio: MIDDLE) escreve a profundidade; o resto (a beirada, a fumaça, o que está aberto
// pela janela) vem misturado por cima, depois dos bichos 3D. Até 29/12 o miolo ia de 0,5 para cima: a fumaça da frente
// escondia a Cuca 3D inteira e mostrava o chão no lugar dela, com a beirada dura.
import * as THREE from 'three';
import { LIGHT_GLSL, withLight } from './luz3d.js';
import { ORDER, WINDOW, WINDOW_GLSL } from './toca3d.js';

/** De quanta opacidade para cima um ponto do quadro é miolo: esconde o que está atrás, em vez de misturar. */
export const MIDDLE = 0.9;
const PASS_GLSL = /* glsl */ `if (uPass == 0 ? a < ${MIDDLE.toFixed(2)} : (a >= ${MIDDLE.toFixed(2)} || a < 0.004)) discard;`;

const BOARD_V = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vW;
  void main() {
    vUv = uv;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;
const BOARD_F = /* glsl */ `
  uniform sampler2D map;
  uniform vec2 uUvScale;
  uniform vec3 uNormal, uRight;
  uniform float uFade, uShadowed;
  uniform int uPass;
  varying vec2 vUv;
  varying vec3 vW;
  ${LIGHT_GLSL}
  ${WINDOW_GLSL}
  void main() {
    vec2 uv = vec2(vUv.x * uUvScale.x, 1.0 - (1.0 - vUv.y) * uUvScale.y);
    vec4 t = texture2D(map, uv);
    float a = t.a * windowAlpha(vW, uFade);
    ${PASS_GLSL}
    vec3 c = t.rgb;
    // o lado do quadro virado para o fogo acende mais (o quadro é chato: a normal vira para o lado com o u)
    vec3 nb = normalize(uNormal * 0.55 + uRight * (vUv.x - 0.5) * 1.6 + vec3(0.0, 0.25, 0.0));
    float vis = uShadowed > 0.5 ? fireVis(vW, nb) : 1.0;
    float E = fireAt(vW, nb, 0.35, 0.0, vis);
    c = fireAdd(c, E);
    gl_FragColor = vec4(darken(toSRGB(c), E) * a, a);
  }`;

const PLANE = new THREE.PlaneGeometry(1, 1);
const R = new THREE.Vector3(), U = new THREE.Vector3(0, 1, 0), D = new THREE.Vector3(), N = new THREE.Vector3();
const A = new THREE.Vector3(), C = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3();
const P = new THREE.Vector3(), Q = new THREE.Vector3(), M3 = new THREE.Vector3();

/** Um quadro: a tela, a textura e as duas malhas (o miolo e a beirada). */
/** O material de um quadro: passada 0 (o miolo, que escreve a profundidade) ou 1 (a beirada, misturada). */
function boardMaterial(pass) {
  return new THREE.ShaderMaterial({
    uniforms: withLight({
      ...WINDOW,
      map: { value: null },
      uUvScale: { value: new THREE.Vector2(1, 1) },
      uNormal: { value: new THREE.Vector3(0, 0, 1) },
      uRight: { value: new THREE.Vector3(1, 0, 0) },
      uFade: { value: 0 },
      uShadowed: { value: 1 },
      uPass: { value: pass },
    }),
    vertexShader: BOARD_V,
    fragmentShader: BOARD_F,
    // (a cor sai pré-multiplicada; o miolo mistura também, na lista dos opacos: three só mistura o "Normal" nos
    // transparentes, por isso a mistura escrita à mão)
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    transparent: pass === 1,
    depthWrite: pass === 0,
  });
}

/**
 * O plano de um quadro: preso no pé (o ponto `anchor`), de pé, virado para a câmera, do tamanho da caixa. Com `plane` (a
 * estante encostada na parede), o plano é o da frente dela: cada canto da caixa vai pela linha de visão até ele (a imagem
 * não sai do lugar; muda só a profundidade). Quase de lado para a câmera, volta a ser o virado para ela. Depois, o
 * `push` (cm para a câmera, pela linha de visão; [embaixo, em cima]: os cantos de baixo e os de cima cada um o seu, o
 * quadro inclinado). Sai em C (o canto de baixo à esquerda), X (o lado de baixo) e Y (o lado da esquerda); usa R, D e N
 * do `begin` dos quadros.
 */
function planeOf(spec, cam, cosP) {
  const z = cam.zoom, bx = spec.box;
  const anchor = spec.anchor;
  const fs = cam.p(anchor);
  A.set(anchor.x, anchor.z || 0, anchor.y);
  const pz = cosP * z;
  const push = spec.push || 0;
  const pushLow = Array.isArray(push) ? push[0] : push, pushHigh = Array.isArray(push) ? push[1] : push;
  const corner = (sx, sy, pushed, out) => {
    out.copy(A).addScaledVector(R, (sx - fs.x) / z).addScaledVector(U, (fs.y - sy) / pz);
    const pl = spec.plane;
    if (pl) {
      P.set(pl.x, 0, pl.y).normalize();
      const facing = Math.abs(P.dot(N));
      if (facing > 0.35) {
        Q.set(pl.at.x, 0, pl.at.y);
        const t = (Q.sub(out).dot(P)) / D.dot(P);
        out.addScaledVector(D, t);
      }
    }
    return out.addScaledVector(D, -pushed);
  };
  corner(bx.x0, bx.y1, pushLow, C);
  corner(bx.x1, bx.y1, pushLow, X).sub(C);
  corner(bx.x0, bx.y0, pushHigh, Y).sub(C);
}

class Board {
  constructor(scene, order) {
    this.canvas = document.createElement('canvas');
    this.ctx = this.canvas.getContext('2d');
    this.tex = null;
    this.mats = [0, 1].map((pass) => boardMaterial(pass));
    this.meshes = this.mats.map((m, pass) => {
      const mesh = new THREE.Mesh(PLANE, m);
      mesh.matrixAutoUpdate = false;
      mesh.frustumCulled = false;
      scene.add(mesh);
      return mesh;
    });
    this.order = order;
    this.under = null;
    this.stamp = null;
    this.used = true;
    this.idle = 0;
  }
  /** A tela com folga (só cresce: a textura do WebGL2 não muda de tamanho). */
  _fit(w, h) {
    const c = this.canvas;
    if (c.width >= w && c.height >= h && this.tex) return false;
    c.width = Math.max(c.width, Math.ceil(w / 64) * 64);
    c.height = Math.max(c.height, Math.ceil(h / 64) * 64);
    if (this.tex) this.tex.dispose();
    this.tex = new THREE.CanvasTexture(c);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.generateMipmaps = false;
    this.tex.minFilter = THREE.LinearFilter;
    this.tex.magFilter = THREE.LinearFilter;
    for (const m of this.mats) m.uniforms.map.value = this.tex;
    return true;
  }
  set visible(v) {
    for (const m of this.meshes) m.visible = v;
  }
  /** `under`: o que é macio vai antes dos bichos 3D (ORDER.under), e não depois de tudo. */
  place(under) {
    if (this.under === under) return;
    this.under = under;
    this.meshes[0].renderOrder = ORDER.boards;
    softOrder(this.meshes[1], under, 30 + this.order);
  }
  dispose() {
    for (const m of this.meshes) if (m.parent) m.parent.remove(m);
    for (const m of this.mats) m.dispose();
    if (this.tex) this.tex.dispose();
  }
}

/**
 * A ordem da passada macia (`mesh`): depois de tudo (`order`, com os transparentes) ou, com `under`, antes dos bichos 3D,
 * com os opacos. É para o que está ATRÁS de um bicho que some ou aparece: ele mistura por cima do que já está pintado e
 * escreve a profundidade, então o que fica atrás dele tem de vir antes.
 */
function softOrder(mesh, under, order) {
  mesh.material.transparent = !under;
  mesh.renderOrder = under ? ORDER.under : order;
}

/**
 * Os quadros de um quadro (frame) do jogo: `begin(cam, camera3, dpr)`, um `show(spec)` para cada coisa e `end()` (some
 * quem não veio). `spec`: { key, anchor: {x, y, z} (cm do jogo), box: {x0, y0, x1, y1} (px da tela do mundo),
 * paint(ctx) (pinta em px da tela do mundo), stamp (repinta quando muda; null = todo quadro), push (cm para a câmera; ou
 * [embaixo, em cima], o quadro inclinado: planeOf),
 * fade (a janela), shadowed (a sombra do fogo vale), order (a ordem entre as beiradas), under (o que é macio vem antes dos
 * bichos 3D: softOrder) }.
 */
export class Boards {
  constructor(scene) {
    this.scene = scene;
    this.list = new Map();
    this.painted = 0;
  }
  /** Os dois materiais de um quadro, para compilar antes do primeiro (quem chama solta depois). */
  sampleMaterials() {
    return [boardMaterial(0), boardMaterial(1)];
  }
  begin(cam, camera3, dpr) {
    this.cam = cam;
    this.dpr = dpr;
    camera3.updateMatrixWorld();
    const e = camera3.matrixWorld.elements;
    R.set(e[0], 0, e[2]).normalize();
    // a linha de visão (a câmera olha para o -z dela)
    D.set(-e[8], -e[9], -e[10]).normalize();
    // o quadro olha para a câmera, de pé
    N.set(-D.x, 0, -D.z).normalize();
    this.cosP = Math.sqrt(1 - cam.sinP * cam.sinP);
    for (const b of this.list.values()) b.used = false;
    this.painted = 0;
  }
  show(spec) {
    const cam = this.cam, dpr = this.dpr, z = cam.zoom;
    let b = this.list.get(spec.key);
    if (!b) {
      b = new Board(this.scene, spec.order || 0);
      this.list.set(spec.key, b);
    }
    b.used = true;
    b.idle = 0;
    b.visible = true;
    b.place(!!spec.under);
    const bx = spec.box;
    const w = Math.max(1, Math.ceil((bx.x1 - bx.x0) * dpr)), h = Math.max(1, Math.ceil((bx.y1 - bx.y0) * dpr));
    const grew = b._fit(w, h);
    const stamp = spec.stamp == null ? null : `${spec.stamp}|${bx.x0.toFixed(1)}|${bx.y0.toFixed(1)}|${w}x${h}`;
    if (grew || stamp === null || stamp !== b.stamp) {
      b.stamp = stamp;
      const ctx = b.ctx;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, Math.min(b.canvas.width, Math.max(w, b._lastW || 0) + 2), Math.min(b.canvas.height, Math.max(h, b._lastH || 0) + 2));
      b._lastW = w;
      b._lastH = h;
      ctx.setTransform(dpr, 0, 0, dpr, -bx.x0 * dpr, -bx.y0 * dpr);
      ctx.globalAlpha = 1;
      spec.paint(ctx);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      b.tex.needsUpdate = true;
      this.painted++;
    }
    planeOf(spec, cam, this.cosP);
    // (o centro: o canto de baixo à esquerda mais metade de cada lado)
    M3.copy(C).addScaledVector(X, 0.5).addScaledVector(Y, 0.5);
    for (const m of b.meshes) {
      const el = m.matrix.elements;
      el[0] = X.x; el[1] = X.y; el[2] = X.z; el[3] = 0;
      el[4] = Y.x; el[5] = Y.y; el[6] = Y.z; el[7] = 0;
      el[8] = N.x; el[9] = N.y; el[10] = N.z; el[11] = 0;
      el[12] = M3.x; el[13] = M3.y; el[14] = M3.z; el[15] = 1;
      m.matrixWorldNeedsUpdate = true;
    }
    for (const m of b.mats) {
      const u = m.uniforms;
      u.uUvScale.value.set(w / b.canvas.width, h / b.canvas.height);
      u.uNormal.value.copy(N);
      u.uRight.value.copy(R);
      u.uFade.value = spec.fade || 0;
      u.uShadowed.value = spec.shadowed === false ? 0 : 1;
    }
    return b;
  }
  end() {
    for (const [key, b] of this.list) {
      if (b.used) continue;
      b.visible = false;
      // (some de vez depois de uns 2 s fora: quem volta logo não refaz a tela)
      if (++b.idle > 120) {
        b.dispose();
        this.list.delete(key);
      }
    }
  }
  dispose() {
    for (const b of this.list.values()) b.dispose();
    this.list.clear();
  }
}

// ---------------------------------------------------------------- os objetos parados: uma tela e uma malha só
// Os objetos da Toca (estantes, barris, caixote, caldeirão, cogumelos) só mudam quando a câmera gira ou dá zoom: em vez
// de um quadro (e duas chamadas) para cada, todos vão numa tela só (o atlas) e numa malha só, com os mesmos shaders do
// quadro (o miolo e a beirada): duas chamadas para todos. O que não couber na tela volta a ser um quadro comum.
const ATLAS_V = /* glsl */ `
  attribute vec2 aLocal;
  attribute vec3 aNormal, aRight;
  attribute vec2 aFadeShadow;
  varying vec2 vUv, vLocal, vFS;
  varying vec3 vW, vNormal, vRight;
  void main() {
    vUv = uv;
    vLocal = aLocal;
    vNormal = aNormal;
    vRight = aRight;
    vFS = aFadeShadow;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;
const ATLAS_F = /* glsl */ `
  uniform sampler2D map;
  uniform int uPass;
  varying vec2 vUv, vLocal, vFS;
  varying vec3 vW, vNormal, vRight;
  ${LIGHT_GLSL}
  ${WINDOW_GLSL}
  void main() {
    vec4 t = texture2D(map, vUv);
    float a = t.a * windowAlpha(vW, vFS.x);
    ${PASS_GLSL}
    vec3 c = t.rgb;
    vec3 nb = normalize(vNormal * 0.55 + vRight * (vLocal.x - 0.5) * 1.6 + vec3(0.0, 0.25, 0.0));
    float vis = vFS.y > 0.5 ? fireVis(vW, nb) : 1.0;
    float E = fireAt(vW, nb, 0.35, 0.0, vis);
    c = fireAdd(c, E);
    gl_FragColor = vec4(darken(toSRGB(c), E) * a, a);
  }`;

function atlasMaterial(pass) {
  return new THREE.ShaderMaterial({
    uniforms: withLight({ ...WINDOW, map: { value: null }, uPass: { value: pass } }),
    vertexShader: ATLAS_V,
    fragmentShader: ATLAS_F,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    transparent: pass === 1,
    depthWrite: pass === 0,
    side: THREE.DoubleSide,
  });
}

/**
 * Quantos objetos cabem na malha e as larguras que a tela pode ter: a menor onde tudo cabe com a menor área (a altura de
 * 64 em 64). A tela do tamanho do que está nela: com 2048 de largura fixa, eram 4 MB subindo a cada repintura.
 */
const ATLAS_MAX = 48;
const ATLAS_WIDTHS = [256, 512, 1024, 2048];
const ATLAS_PAD = 2;
const ATLAS_ATTRS = ['position', 'uv', 'aNormal', 'aRight', 'aFadeShadow'];

/**
 * Arruma as caixas (w × h px) em prateleiras, das mais altas para as mais baixas, numa tela de largura `W`: devolve
 * { at: [{x, y} ou null para a que não coube], height } (a altura usada; nada passa de `maxH`).
 */
export function packShelves(sizes, W, maxH, pad = ATLAS_PAD) {
  const order = sizes.map((s, i) => i).sort((p, q) => sizes[q].h - sizes[p].h || sizes[q].w - sizes[p].w);
  const at = sizes.map(() => null);
  let x = 0, y = 0, shelf = 0;
  for (const i of order) {
    const w = sizes[i].w + pad, h = sizes[i].h + pad;
    if (w > W) continue;
    if (x + w > W) {
      y += shelf;
      x = 0;
      shelf = 0;
    }
    if (y + h > maxH) continue;
    at[i] = { x, y };
    x += w;
    shelf = Math.max(shelf, h);
  }
  return { at, height: y + shelf };
}

/**
 * O tamanho da tela para as caixas `sizes`: a largura (de ATLAS_WIDTHS) e a altura (de 64 em 64, até `maxH`) com a menor
 * área onde todas cabem; se nenhuma serve, a maior. Devolve { W, H, at } (at: o lugar de cada uma, como packShelves).
 */
export function atlasSize(sizes, maxH, pad = ATLAS_PAD) {
  let best = null;
  for (const W of ATLAS_WIDTHS) {
    const r = packShelves(sizes, W, maxH, pad);
    const H = Math.max(64, Math.ceil(r.height / 64) * 64);
    const all = r.at.every(Boolean);
    if (all && (!best || !best.all || W * H < best.W * best.H)) best = { W, H, at: r.at, all };
    else if (!best) best = { W, H, at: r.at, all };
  }
  if (!best.all) {
    const W = ATLAS_WIDTHS[ATLAS_WIDTHS.length - 1];
    const r = packShelves(sizes, W, maxH, pad);
    best = { W, H: Math.max(64, Math.ceil(r.height / 64) * 64), at: r.at, all: false };
  }
  return { W: best.W, H: best.H, at: best.at };
}

/**
 * A caixa (px da tela) do que `paint(ctx)` pinta, sem pintar nada: um contexto de mentira anota cada caminho (com a
 * grossura do traço), retângulo, imagem e texto, no lugar da tela em que cairiam (com as transformações). Sempre para
 * mais, nunca para menos: as curvas contam pelos pontos de controle, os arcos pelo quadrado em volta, o recorte (clip)
 * não corta e o texto conta folgado. Devolve null se nada foi pintado e undefined se não deu para saber (um caminho
 * pronto, Path2D, que o contexto de mentira não enxerga: quem chama usa a caixa inteira).
 */
export function paintBounds(paint) {
  let m = [1, 0, 0, 1, 0, 0];
  // (o estado que conta para a caixa, mais o que o desenho pode ler e fazer conta: `const A = ctx.globalAlpha`)
  const st = {
    lineWidth: 1, lineJoin: 'miter', lineCap: 'butt', miterLimit: 10, shadowBlur: 0, shadowOffsetX: 0, shadowOffsetY: 0, font: '10px sans-serif',
    globalAlpha: 1, globalCompositeOperation: 'source-over', fillStyle: '#000000', strokeStyle: '#000000', shadowColor: 'rgba(0, 0, 0, 0)',
    textAlign: 'start', textBaseline: 'alphabetic', filter: 'none', imageSmoothingEnabled: true, lineDashOffset: 0,
  };
  const stack = [];
  let path = null;
  let box = null, unknown = false;
  const at = (x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  const scale = () => Math.max(Math.hypot(m[0], m[1]), Math.hypot(m[2], m[3]));
  const addPt = (x, y) => {
    const [X, Y] = at(x, y);
    if (!path) path = { x0: X, y0: Y, x1: X, y1: Y };
    else {
      if (X < path.x0) path.x0 = X;
      if (X > path.x1) path.x1 = X;
      if (Y < path.y0) path.y0 = Y;
      if (Y > path.y1) path.y1 = Y;
    }
  };
  const addBox = (x, y, w, h) => {
    addPt(x, y);
    addPt(x + w, y);
    addPt(x, y + h);
    addPt(x + w, y + h);
  };
  /** Junta a caixa `b` (já na tela) com `grow` px em volta, mais a sombra (que não segue a transformação). */
  const paintBox = (b, grow) => {
    if (!b) return;
    const sb = st.shadowBlur > 0 || st.shadowOffsetX || st.shadowOffsetY ? st.shadowBlur * 2 : 0;
    const out = { x0: b.x0 - grow, y0: b.y0 - grow, x1: b.x1 + grow, y1: b.y1 + grow };
    const sh = { x0: out.x0 + st.shadowOffsetX - sb, y0: out.y0 + st.shadowOffsetY - sb, x1: out.x1 + st.shadowOffsetX + sb, y1: out.y1 + st.shadowOffsetY + sb };
    for (const q of sb || st.shadowOffsetX || st.shadowOffsetY ? [out, sh] : [out]) {
      if (!box) box = { ...q };
      else {
        box.x0 = Math.min(box.x0, q.x0);
        box.y0 = Math.min(box.y0, q.y0);
        box.x1 = Math.max(box.x1, q.x1);
        box.y1 = Math.max(box.y1, q.y1);
      }
    }
  };
  /** Meia grossura do traço na tela (a quina em ponta pode passar um pouco da grossura: até 2,5×). */
  const half = () => (st.lineWidth / 2) * scale() * (st.lineJoin === 'miter' ? Math.min(st.miterLimit, 2.5) : 1) * (st.lineCap === 'square' ? 1.42 : 1);
  const fontPx = () => {
    const f = /([\d.]+)px/.exec(st.font);
    return f ? Number(f[1]) : 10;
  };
  const mul = (a, b, c, d, e, f) => {
    m = [m[0] * a + m[2] * b, m[1] * a + m[3] * b, m[0] * c + m[2] * d, m[1] * c + m[3] * d, m[0] * e + m[2] * f + m[4], m[1] * e + m[3] * f + m[5]];
  };
  const grad = { addColorStop() {} };
  const api = {
    canvas: { width: 1, height: 1 },
    save() {
      stack.push({ m: m.slice(), st: { ...st } });
    },
    restore() {
      const top = stack.pop();
      if (top) {
        m = top.m;
        Object.assign(st, top.st);
      }
    },
    setTransform(a, b, c, d, e, f) {
      if (a && typeof a === 'object') m = [a.a ?? 1, a.b ?? 0, a.c ?? 0, a.d ?? 1, a.e ?? 0, a.f ?? 0];
      else if (a === undefined) m = [1, 0, 0, 1, 0, 0];
      else m = [a, b, c, d, e, f];
    },
    resetTransform() {
      m = [1, 0, 0, 1, 0, 0];
    },
    getTransform() {
      return { a: m[0], b: m[1], c: m[2], d: m[3], e: m[4], f: m[5] };
    },
    transform: mul,
    translate(x, y) {
      mul(1, 0, 0, 1, x, y);
    },
    scale(x, y) {
      mul(x, 0, 0, y, 0, 0);
    },
    rotate(r) {
      const c = Math.cos(r), s = Math.sin(r);
      mul(c, s, -s, c, 0, 0);
    },
    beginPath() {
      path = null;
    },
    moveTo: addPt,
    lineTo: addPt,
    closePath() {},
    quadraticCurveTo(cx, cy, x, y) {
      addPt(cx, cy);
      addPt(x, y);
    },
    bezierCurveTo(ax, ay, bx, by, x, y) {
      addPt(ax, ay);
      addPt(bx, by);
      addPt(x, y);
    },
    arcTo(ax, ay, bx, by) {
      addPt(ax, ay);
      addPt(bx, by);
    },
    arc(x, y, r) {
      addBox(x - r, y - r, 2 * r, 2 * r);
    },
    ellipse(x, y, rx, ry) {
      const r = Math.max(Math.abs(rx), Math.abs(ry));
      addBox(x - r, y - r, 2 * r, 2 * r);
    },
    rect(x, y, w, h) {
      addBox(x, y, w, h);
    },
    roundRect(x, y, w, h) {
      addBox(x, y, w, h);
    },
    fill(p) {
      if (p && typeof p === 'object') unknown = true;
      else paintBox(path, 0);
    },
    stroke(p) {
      if (p && typeof p === 'object') unknown = true;
      else paintBox(path, half());
    },
    clip() {},
    fillRect(x, y, w, h) {
      const keep = path;
      path = null;
      addBox(x, y, w, h);
      paintBox(path, 0);
      path = keep;
    },
    strokeRect(x, y, w, h) {
      const keep = path;
      path = null;
      addBox(x, y, w, h);
      paintBox(path, half());
      path = keep;
    },
    drawImage(img, ...a) {
      const [x, y, w, h] = a.length >= 8 ? a.slice(4, 8) : a.length >= 4 ? a.slice(0, 4) : [a[0], a[1], (img && img.width) || 0, (img && img.height) || 0];
      api.fillRect(x, y, w, h);
    },
    fillText(text, x, y, maxW) {
      const fs = fontPx();
      const w = maxW ?? String(text).length * fs;
      api.fillRect(x - w, y - fs * 1.5, 2 * w, fs * 3);
    },
    strokeText(text, x, y, maxW) {
      api.fillText(text, x, y, maxW);
    },
    measureText(text) {
      return { width: String(text).length * fontPx() * 0.6 };
    },
    createLinearGradient: () => grad,
    createRadialGradient: () => grad,
    createConicGradient: () => grad,
    createPattern: () => grad,
    isPointInPath: () => false,
    isPointInStroke: () => false,
    setLineDash() {},
    getLineDash: () => [],
  };
  const ctx = new Proxy(api, {
    get(t, k) {
      if (k in st) return st[k];
      if (k in t) return t[k];
      return () => {};
    },
    set(t, k, v) {
      if (k in st) st[k] = v;
      else t[k] = v;
      return true;
    },
  });
  paint(ctx);
  return unknown ? undefined : box;
}

/** Os efeitos em volta do boneco 3D: quanto o quadro de trás vai para trás do corpo e o da frente para a frente (cm). */
export const FX_PUSH = 45;
/**
 * A faixa de baixo da parte de trás fica deitada, a FX_FLOOR cm do chão: atrás de tudo do boneco que passa disso (o pé e a
 * canela, também na passada) e sem afundar no chão. Vai até onde o quadro de cima (FX_PUSH para trás) sai do chão.
 */
export const FX_FLOOR = 2;
/** Quanto a faixa de baixo passa do pé para baixo (cm): a grossura das linhas dos anéis no chão. */
const FX_LOW_BELOW = 10;

/**
 * Os quadros dos efeitos de um boneco 3D (subir de nível, beber), da caixa `box` deles na tela (o pé em `fs`): a parte de
 * trás em dois — em cima, FX_PUSH para trás (atrás do braço que balança); embaixo, uma faixa deitada a FX_FLOOR do chão —
 * e a da frente, FX_PUSH para a frente. Um quadro em pé, empurrado para trás pela linha de visão (a câmera olha de cima,
 * a 30°), afunda no chão: com 45 cm, a base da coluna de luz ficava cortada até ~22 cm acima do pé (3ª revisão, 23/12).
 * Em pé e com pouco empurrão, a faixa de baixo ficava na frente do pé de trás na passada (4ª revisão: a luz por cima do
 * sapato e da canela). Deitada, cada linha da tela vai para trás o tanto que a põe a FX_FLOOR do chão (`push`: [embaixo,
 * em cima]); as que mostram o chão perto do pé (os anéis) caem quase no lugar delas. A divisão (~24,5 cm acima do pé, onde
 * o quadro de cima sai do chão) cai na grade dos pontos da tela (`dpr`): as duas metades se encontram sem costura. Sai
 * `{ pass, key, box, push }` ('tras' ou 'frente'; a chave é o fim da do quadro).
 */
export function fxParts(box, fs, zoom, cosP, dpr) {
  const out = [];
  const sinP = Math.sqrt(1 - cosP * cosP);
  let split = fs.y - (FX_FLOOR + FX_PUSH * sinP) * cosP * zoom;
  split = Math.min(box.y1, Math.max(box.y0, box.y0 + Math.round((split - box.y0) * dpr) / dpr));
  const low = Math.min(box.y1, fs.y + FX_LOW_BELOW * zoom);
  if (split > box.y0) out.push({ pass: 'tras', key: 't', box: { x0: box.x0, y0: box.y0, x1: box.x1, y1: split }, push: -FX_PUSH });
  if (low > split) {
    // (o empurrão que põe a linha `y` da tela a FX_FLOOR do chão: a altura dela no quadro em pé, menos o que desce indo
    // para trás pela linha de visão)
    const lay = (y) => (FX_FLOOR - (fs.y - y) / (cosP * zoom)) / sinP;
    out.push({ pass: 'tras', key: 'b', box: { x0: box.x0, y0: split, x1: box.x1, y1: low }, push: [lay(low), lay(split)] });
  }
  out.push({ pass: 'frente', key: 'f', box, push: FX_PUSH });
  return out;
}

/**
 * Quem vai para a tela dos objetos parados neste quadro (as chaves de `keys` que ficam). Entra quem está até `join` tela
 * fora da tela (`near(i, k)`: o i-ésimo até k telas fora dela). Quem já estava (`was`) fica: até `keep` telas fora quando
 * alguém entra (a tela é repintada de qualquer jeito) e sempre se ninguém entra (só para tirar alguém, não vale repintar
 * e subir a tela inteira). Com a câmera nova (`newCam`: o giro, o zoom, a densidade), a tela é repintada de qualquer
 * jeito: só os de `join` (4ª revisão, 23/12: girando, os de longe da tela subiam junto, +46% no celular).
 */
export function atlasPick(keys, was, near, join, newCam, keep = 1.25) {
  const joins = keys.some((k, i) => !was.has(k) && near(i, join));
  const out = new Set();
  keys.forEach((k, i) => {
    if (near(i, join) || (!newCam && was.has(k) && (!joins || near(i, keep)))) out.add(k);
  });
  return out;
}

export class StaticBoards {
  /**
   * `opts.order`: a ordem de desenho das duas passadas (o miolo e a beirada); `opts.always`: repinta todo quadro (as
   * camadas que mexem, como o fogo e as bolhas do caldeirão: todas numa tela só, duas chamadas para todas).
   */
  constructor(scene, maxTexture = 4096, opts = {}) {
    this.maxH = Math.min(4096, maxTexture);
    this.always = !!opts.always;
    this._frame = 0;
    const order = opts.order || [ORDER.boards, 29];
    this.soft = order[1];
    this.canvas = document.createElement('canvas');
    this.canvas.width = 256;
    this.canvas.height = 64;
    this.ctx = this.canvas.getContext('2d');
    this.tex = null;
    // (o que está de pé no chão pode ir em dois pedaços: _mesh)
    const quads = ATLAS_MAX * 2, n = quads * 4;
    const g = new THREE.BufferGeometry();
    const attr = (size) => new THREE.BufferAttribute(new Float32Array(n * size), size).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', attr(3));
    g.setAttribute('uv', attr(2));
    g.setAttribute('aLocal', attr(2));
    g.setAttribute('aNormal', attr(3));
    g.setAttribute('aRight', attr(3));
    g.setAttribute('aFadeShadow', attr(2));
    const idx = new Uint16Array(quads * 6);
    for (let i = 0; i < quads; i++) idx.set([4 * i, 4 * i + 1, 4 * i + 2, 4 * i + 2, 4 * i + 1, 4 * i + 3], 6 * i);
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    // (o lugar de cada canto no quadro: 0 = embaixo à esquerda, 1 = embaixo à direita, 2 = em cima à esquerda, 3 = em cima à direita)
    const local = g.attributes.aLocal.array;
    for (let i = 0; i < quads; i++) local.set([0, 0, 1, 0, 0, 1, 1, 1], 8 * i);
    g.setDrawRange(0, 0);
    this.geometry = g;
    this.mats = [0, 1].map(atlasMaterial);
    this.meshes = this.mats.map((m, pass) => {
      const mesh = new THREE.Mesh(g, m);
      mesh.frustumCulled = false;
      mesh.renderOrder = order[pass];
      scene.add(mesh);
      return mesh;
    });
    this.items = [];
    this.sig = null;
    this.slots = [];
    this.painted = 0;
    this._fitTexture();
  }
  _fitTexture() {
    if (this.tex) this.tex.dispose();
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.generateMipmaps = false;
    this.tex.minFilter = THREE.LinearFilter;
    this.tex.magFilter = THREE.LinearFilter;
    for (const m of this.mats) m.uniforms.map.value = this.tex;
  }
  /** Os materiais (para compilar antes do primeiro quadro). */
  get materials() {
    return this.mats;
  }
  /** O que é macio antes dos bichos 3D (`true`) ou no lugar de sempre (softOrder). */
  setUnder(under) {
    softOrder(this.meshes[1], under, this.soft);
  }
  /**
   * Começa o quadro do jogo (depois do `begin` dos quadros comuns, que acha a câmera: `boards`). Com `hold` (a câmera
   * girando ou no zoom, perto da última repintura), a pintura de antes fica, presa no pé de cada um: sem repintar e subir
   * a tela a cada quadro do giro.
   */
  begin(boards, stamp, hold = false) {
    this.boards = boards;
    this.stamp = this.always ? `${stamp}#${++this._frame}` : stamp;
    this.hold = hold && !this.always;
    this.items = [];
    this.painted = 0;
  }
  /**
   * Um objeto: o mesmo `spec` do quadro comum (key, anchor, plane, box, paint, push, fade, shadowed) e `ground`: está de pé
   * no chão, e o que a pintura tem abaixo do pé (as pedras da frente da fogueira) fica deitado nele, em vez de afundar.
   * Com `skip` (girando, fora da tela), ele guarda o lugar dele sem ser pintado; sai pintado quando vier sem `skip` (a
   * câmera parou). `due`: está para aparecer (repinta também no meio do giro).
   */
  add(spec) {
    this.items.push(spec);
  }
  /** Pinta a tela se algo mudou, monta a malha e manda o que não coube para os quadros comuns. */
  end() {
    const B = this.boards, dpr = B.dpr, cam = B.cam;
    let items = this.items.slice(0, ATLAS_MAX);
    const extra = this.items.slice(ATLAS_MAX);
    const keys = items.map((it) => it.key).join(';');
    const due = this.hold && items.some((it, i) => it.due && this.slots[i] && this.slots[i].blank);
    if (this.hold && !due && keys === this.keys && this.dpr === dpr) {
      // a pintura de antes, cada caixa andando com o pé dela na tela (a imagem não sai do lugar em volta do pé)
      items = items.map((it, i) => {
        const sl = this.slots[i];
        if (!sl) return it;
        const f = cam.p(it.anchor);
        const dx = f.x - sl.fs.x, dy = f.y - sl.fs.y;
        return { ...it, box: { x0: sl.box.x0 + dx, y0: sl.box.y0 + dy, x1: sl.box.x1 + dx, y1: sl.box.y1 + dy } };
      });
    } else {
      this._paint(items, keys, dpr, cam);
    }
    return this._mesh(items, extra, B, cam);
  }

  /** Repinta a tela se algo mudou (a câmera, a lista, o tamanho de algum); senão, pinta quem ficou por pintar no giro. */
  _paint(items, keys, dpr, cam) {
    const sizes = items.map((it) => ({ w: Math.max(1, Math.ceil((it.box.x1 - it.box.x0) * dpr)), h: Math.max(1, Math.ceil((it.box.y1 - it.box.y0) * dpr)) }));
    const sig = `${this.stamp}|${dpr}|` + items.map((it, i) => `${it.key}:${it.box.x0.toFixed(1)},${it.box.y0.toFixed(1)},${sizes[i].w}x${sizes[i].h}`).join(';');
    const ctx = this.ctx;
    let changed = false;
    if (sig !== this.sig) {
      changed = true;
      this.sig = sig;
      this.keys = keys;
      this.dpr = dpr;
      const { W, H, at } = atlasSize(sizes, this.maxH);
      if (W !== this.canvas.width || H !== this.canvas.height) {
        this.canvas.width = W;
        this.canvas.height = H;
        this._fitTexture();
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      this.slots = items.map((it, i) => {
        const p = at[i];
        if (!p) return null;
        const { w, h } = sizes[i];
        // (a tela sobe virada: a linha de cima dela é o v = 1; a caixa e o pé na tela, para a pintura ficar enquanto gira)
        return { u0: p.x / W, u1: (p.x + w) / W, v0: 1 - (p.y + h) / H, v1: 1 - p.y / H, box: { ...it.box }, fs: cam.p(it.anchor), x: p.x, y: p.y, w, h, blank: true };
      });
    }
    items.forEach((it, i) => {
      const sl = this.slots[i];
      if (!sl || !sl.blank || it.skip) return;
      sl.blank = false;
      ctx.save();
      ctx.beginPath();
      // (1 ponto além do lugar, dentro da borda: na beirada do quadro, o filtro lê a continuação da pintura e não o
      // transparente da borda. Sem isso, a emenda das duas partes de trás do efeito saía uma linha mais apagada, piscando
      // andando: 4ª revisão, 23/12. Vizinhos não se encostam: a borda é de ATLAS_PAD = 2)
      ctx.rect(sl.x - 1, sl.y - 1, sl.w + 2, sl.h + 2);
      ctx.clip();
      ctx.setTransform(dpr, 0, 0, dpr, sl.x - it.box.x0 * dpr, sl.y - it.box.y0 * dpr);
      ctx.globalAlpha = 1;
      try {
        it.paint(ctx);
      } finally {
        ctx.restore();
      }
      this.painted++;
      changed = true;
    });
    if (changed) this.tex.needsUpdate = true;
  }

  /**
   * A malha: os cantos de cada um (a câmera pode ter girado sem repintar: o plano sai sempre de novo). O quadro em pé fura o
   * chão abaixo do pé: a parte de baixo do que está no chão (`ground`) vai num pedaço só dela, da linha onde ele fura para
   * baixo, com cada canto trazido pela linha de visão até FX_FLOOR do chão (a imagem não sai do lugar). Até 26/12, as
   * pedras da frente da fogueira apareciam cortadas.
   */
  _mesh(items, extra, B, cam) {
    const g = this.geometry;
    const pos = g.attributes.position.array, uv = g.attributes.uv.array;
    const nor = g.attributes.aNormal.array, rig = g.attributes.aRight.array, fs = g.attributes.aFadeShadow.array;
    // (só sobe de novo o que mudou: parado, os objetos da Toca dão a mesma malha em todo quadro)
    const moved = new Set();
    const put = (list, at, v) => {
      const f = Math.fround(v);
      if (list[at] === f) return;
      list[at] = f;
      moved.add(list);
    };
    let k = 0;
    // (os quatro cantos: embaixo à esquerda, embaixo à direita, em cima à esquerda, em cima à direita)
    const quad = (it, sl, v0, v1) => {
      const fade = it.fade || 0, shade = it.shadowed === false ? 0 : 1;
      for (let j = 0; j < 4; j++) {
        const o3 = 12 * k + 3 * j, o2 = 8 * k + 2 * j;
        const ex = j & 1, ey = j >> 1;
        put(pos, o3, C.x + X.x * ex + Y.x * ey);
        put(pos, o3 + 1, C.y + X.y * ex + Y.y * ey);
        put(pos, o3 + 2, C.z + X.z * ex + Y.z * ey);
        put(uv, o2, ex ? sl.u1 : sl.u0);
        put(uv, o2 + 1, ey ? v1 : v0);
        put(nor, o3, N.x);
        put(nor, o3 + 1, N.y);
        put(nor, o3 + 2, N.z);
        put(rig, o3, R.x);
        put(rig, o3 + 1, R.y);
        put(rig, o3 + 2, R.z);
        put(fs, o2, fade);
        put(fs, o2 + 1, shade);
      }
      k++;
    };
    items.forEach((it, i) => {
      const sl = this.slots[i];
      if (!sl) {
        extra.push(it);
        return;
      }
      planeOf(it, cam, B.cosP);
      // (quanto falta para o lado de baixo chegar ao chão. O quadro no plano da parede, a estante, tem o lado de baixo torto
      // e acaba no chão: fica inteiro)
      const up = (it.anchor.z || 0) + FX_FLOOR - C.y;
      if (!it.ground || up <= 0 || up >= Y.y || Math.abs(X.y) > 0.01) {
        quad(it, sl, sl.v0, sl.v1);
        return;
      }
      const cut = up / Y.y, v = sl.v0 + (sl.v1 - sl.v0) * cut;
      M3.copy(Y);
      C.addScaledVector(M3, cut);
      Y.multiplyScalar(1 - cut);
      quad(it, sl, v, sl.v1);
      // (de baixo: do canto deitado até a linha do corte)
      Y.copy(M3).multiplyScalar(cut).addScaledVector(D, -up / D.y);
      C.sub(Y);
      quad(it, sl, sl.v0, v);
    });
    for (const name of ATLAS_ATTRS) {
      const a = g.attributes[name];
      if (!moved.has(a.array)) continue;
      // (e só a parte usada; sem limpar o que ficou por subir de um quadro que não foi desenhado)
      a.addUpdateRange(0, k * 4 * a.itemSize);
      a.needsUpdate = true;
    }
    g.setDrawRange(0, k * 6);
    // (o que não coube ou passou da conta: quadro comum)
    for (const it of extra) B.show(it);
    return k;
  }
  dispose() {
    for (const m of this.meshes) if (m.parent) m.parent.remove(m);
    for (const m of this.mats) m.dispose();
    this.geometry.dispose();
    if (this.tex) this.tex.dispose();
  }
}
