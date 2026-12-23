// Os quadros em pé do teste 3D (etapa 2; [arte], 22/12): o que o 3D ainda não modela (os bichos, a Cuca, a fumaça de
// virar e os objetos pequenos da Toca: o caldeirão com o fogo, as estantes, os barris, o caixote, os cogumelos) é pintado
// pelo PRÓPRIO 2.5D, com a câmera de agora (girada também: os pintores do 2.5D projetam cada ponto pela câmera), numa tela
// pequena, e posto de pé no 3D.
//
// O quadro é um plano em pé, virado para a câmera, preso num ponto do chão (o pé): cada ponto da pintura cai exatamente
// onde o 2.5D o pintaria (um passo de lado = zoom px; um cm de altura = zoom·cos(30°) px), e a profundidade cresce com a
// altura como a de um corpo de pé (nunca uma profundidade só: a cabeça da Cuca não é cortada pela pedra de trás). Ele é
// puxado alguns cm para a câmera pela linha de visão (a imagem não sai do lugar), para o bicho não entrar na pedra.
// Duas passadas: o miolo (alfa de 0,5 para cima) escreve a profundidade; a beirada macia vem misturada por cima.
import * as THREE from 'three';
import { LIGHT_GLSL, withLight } from './luz3d.js';
import { WINDOW, WINDOW_GLSL } from './toca3d.js';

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
    if (uPass == 0 ? a < 0.5 : (a >= 0.5 || a < 0.004)) discard;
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
 * não sai do lugar; muda só a profundidade). Quase de lado para a câmera, volta a ser o virado para ela. Sai em C (o
 * canto de baixo à esquerda), X (o lado de baixo) e Y (o lado da esquerda); usa R, D e N do `begin` dos quadros.
 */
function planeOf(spec, cam, cosP) {
  const z = cam.zoom, bx = spec.box;
  const anchor = spec.anchor;
  const fs = cam.p(anchor);
  A.set(anchor.x, anchor.z || 0, anchor.y);
  const pz = cosP * z;
  const corner = (sx, sy, out) => {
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
    return out.addScaledVector(D, -(spec.push || 0));
  };
  corner(bx.x0, bx.y1, C);
  corner(bx.x1, bx.y1, X).sub(C);
  corner(bx.x0, bx.y0, Y).sub(C);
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
      mesh.renderOrder = pass === 0 ? 10 : 30 + order;
      scene.add(mesh);
      return mesh;
    });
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
  dispose() {
    for (const m of this.meshes) if (m.parent) m.parent.remove(m);
    for (const m of this.mats) m.dispose();
    if (this.tex) this.tex.dispose();
  }
}

/**
 * Os quadros de um quadro (frame) do jogo: `begin(cam, camera3, dpr)`, um `show(spec)` para cada coisa e `end()` (some
 * quem não veio). `spec`: { key, anchor: {x, y, z} (cm do jogo), box: {x0, y0, x1, y1} (px da tela do mundo),
 * paint(ctx) (pinta em px da tela do mundo), stamp (repinta quando muda; null = todo quadro), push (cm para a câmera),
 * fade (a janela), shadowed (a sombra do fogo vale), order (a ordem entre as beiradas) }.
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
    if (uPass == 0 ? a < 0.5 : (a >= 0.5 || a < 0.004)) discard;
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

export class StaticBoards {
  /**
   * `opts.order`: a ordem de desenho das duas passadas (o miolo e a beirada); `opts.always`: repinta todo quadro (as
   * camadas que mexem, como o fogo e as bolhas do caldeirão: todas numa tela só, duas chamadas para todas).
   */
  constructor(scene, maxTexture = 4096, opts = {}) {
    this.maxH = Math.min(4096, maxTexture);
    this.always = !!opts.always;
    this._frame = 0;
    const order = opts.order || [10, 29];
    this.canvas = document.createElement('canvas');
    this.canvas.width = 256;
    this.canvas.height = 64;
    this.ctx = this.canvas.getContext('2d');
    this.tex = null;
    const n = ATLAS_MAX * 4;
    const g = new THREE.BufferGeometry();
    const attr = (size) => new THREE.BufferAttribute(new Float32Array(n * size), size).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', attr(3));
    g.setAttribute('uv', attr(2));
    g.setAttribute('aLocal', attr(2));
    g.setAttribute('aNormal', attr(3));
    g.setAttribute('aRight', attr(3));
    g.setAttribute('aFadeShadow', attr(2));
    const idx = new Uint16Array(ATLAS_MAX * 6);
    for (let i = 0; i < ATLAS_MAX; i++) idx.set([4 * i, 4 * i + 1, 4 * i + 2, 4 * i + 2, 4 * i + 1, 4 * i + 3], 6 * i);
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    // (o lugar de cada canto no quadro: 0 = embaixo à esquerda, 1 = embaixo à direita, 2 = em cima à esquerda, 3 = em cima à direita)
    const local = g.attributes.aLocal.array;
    for (let i = 0; i < ATLAS_MAX; i++) local.set([0, 0, 1, 0, 0, 1, 1, 1], 8 * i);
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
  /** Um objeto: o mesmo `spec` do quadro comum (key, anchor, plane, box, paint, push, fade, shadowed). */
  add(spec) {
    this.items.push(spec);
  }
  /** Pinta a tela se algo mudou, monta a malha e manda o que não coube para os quadros comuns. */
  end() {
    const B = this.boards, dpr = B.dpr, cam = B.cam;
    let items = this.items.slice(0, ATLAS_MAX);
    const extra = this.items.slice(ATLAS_MAX);
    const keys = items.map((it) => it.key).join(';');
    if (this.hold && keys === this.keys && this.dpr === dpr) {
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

  /** Repinta a tela se algo mudou (a câmera, a lista, o tamanho de algum). */
  _paint(items, keys, dpr, cam) {
    const sizes = items.map((it) => ({ w: Math.max(1, Math.ceil((it.box.x1 - it.box.x0) * dpr)), h: Math.max(1, Math.ceil((it.box.y1 - it.box.y0) * dpr)) }));
    const sig = `${this.stamp}|${dpr}|` + items.map((it, i) => `${it.key}:${it.box.x0.toFixed(1)},${it.box.y0.toFixed(1)},${sizes[i].w}x${sizes[i].h}`).join(';');
    if (sig !== this.sig) {
      this.sig = sig;
      this.keys = keys;
      this.dpr = dpr;
      const { W, H, at } = atlasSize(sizes, this.maxH);
      if (W !== this.canvas.width || H !== this.canvas.height) {
        this.canvas.width = W;
        this.canvas.height = H;
        this._fitTexture();
      }
      const ctx = this.ctx;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      this.slots = items.map((it, i) => {
        const p = at[i];
        if (!p) return null;
        const { w, h } = sizes[i];
        ctx.save();
        ctx.beginPath();
        ctx.rect(p.x, p.y, w, h);
        ctx.clip();
        ctx.setTransform(dpr, 0, 0, dpr, p.x - it.box.x0 * dpr, p.y - it.box.y0 * dpr);
        ctx.globalAlpha = 1;
        try {
          it.paint(ctx);
        } finally {
          ctx.restore();
        }
        this.painted++;
        // (a tela sobe virada: a linha de cima dela é o v = 1; a caixa e o pé na tela, para a pintura ficar enquanto gira)
        return { u0: p.x / W, u1: (p.x + w) / W, v0: 1 - (p.y + h) / H, v1: 1 - p.y / H, box: { ...it.box }, fs: cam.p(it.anchor) };
      });
      this.tex.needsUpdate = true;
    }
  }

  /** A malha: os cantos de cada um (a câmera pode ter girado sem repintar: o plano sai sempre de novo). */
  _mesh(items, extra, B, cam) {
    const g = this.geometry;
    const pos = g.attributes.position.array, uv = g.attributes.uv.array;
    const nor = g.attributes.aNormal.array, rig = g.attributes.aRight.array, fs = g.attributes.aFadeShadow.array;
    let k = 0;
    items.forEach((it, i) => {
      const sl = this.slots[i];
      if (!sl) {
        extra.push(it);
        return;
      }
      planeOf(it, cam, B.cosP);
      // (os quatro cantos: embaixo à esquerda, embaixo à direita, em cima à esquerda, em cima à direita)
      const fade = it.fade || 0, shade = it.shadowed === false ? 0 : 1;
      for (let j = 0; j < 4; j++) {
        const o3 = 12 * k + 3 * j, o2 = 8 * k + 2 * j;
        const ex = j & 1, ey = j >> 1;
        pos[o3] = C.x + X.x * ex + Y.x * ey;
        pos[o3 + 1] = C.y + X.y * ex + Y.y * ey;
        pos[o3 + 2] = C.z + X.z * ex + Y.z * ey;
        uv[o2] = ex ? sl.u1 : sl.u0;
        uv[o2 + 1] = ey ? sl.v1 : sl.v0;
        nor[o3] = N.x;
        nor[o3 + 1] = N.y;
        nor[o3 + 2] = N.z;
        rig[o3] = R.x;
        rig[o3 + 1] = R.y;
        rig[o3 + 2] = R.z;
        fs[o2] = fade;
        fs[o2 + 1] = shade;
      }
      k++;
    });
    for (const name of ATLAS_ATTRS) g.attributes[name].needsUpdate = true;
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
