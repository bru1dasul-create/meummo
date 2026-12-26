// A Cuca em 3D (teste 3D, etapa 3, a prévia; [arte], 23/12 — o dono escolheu "Cuca em 3D").
//
// O desenho 2.5D da Cuca (prototipos/pindorama-25d/js/creatures/cuca.js) já monta ela em 3D antes de achatar: cada
// volume (a saia, o vestido, o xale, a cabeça, o queixo, os calombos dos olhos, o coque...) é uma nuvem de pontos 3D (cm)
// que passa pela câmera e vira o casco na tela; os braços são tubos entre dois pontos 3D; a colher, as sobrancelhas e
// os gravetos do coque são riscos entre pontos 3D; os olhos, a boca e os outros detalhes são pintados por cima de um
// volume. Aqui o desenho do 2.5D roda inteiro com uma câmera que GRAVA (sem mexer no cuca.js): cada ponto que passa por
// ela fica guardado junto com o ponto 3D de onde veio, e o que seria pintado vira peça 3D:
//   - volume: o casco 3D da mesma nuvem (o volume pequeno e redondo, um elipsoide), com os 3 tons dele (base, a sombra e
//     o brilho por cima, como o 2.5D);
//   - braço: um tubo com as pontas redondas;
//   - risco de tinta com a cor por cima (a colher, as sobrancelhas, os gravetos): um tubo com contorno;
//   - detalhe pintado dentro de um volume (o olho, a pupila, a narina, a língua, a linha da boca, o avental): um adesivo
//     colado na superfície dele (cada ponto levado até a casca pela linha de visão: o lugar na tela é o do 2.5D);
//   - o resto solto (a concha, o colar, a boca aberta, os dentes): elipsoides, tubos finos e polígonos.
// Tudo numa malha só, com os mesmos materiais do Birim (figura3d.js, mergedMaterials): 2 chamadas de desenho e nenhum
// programa novo na placa de vídeo.
//
// A câmera que grava: a mão da colher é a que o 2.5D escolhe na câmera de sempre (girar a câmera 3D não troca a colher
// de mão; com o giro em 0 fica igual ao 2.5D), e o resto é pintado olhando de onde a câmera do jogo olha (o 2.5D só pinta
// cada detalhe do lado que a câmera vê: o olho, a linha da boca, o avental, o remendo da saia; assim a Cuca 3D mostra o
// que o 2.5D mostraria daquele ângulo, colado no lugar certo do volume). Sem a câmera do jogo, olhando a cara dela.
//
// Fica para depois (etapa 3, se o dono disser "segue"): o pelo do cabelo, o crochê e os pontos de costura (riscos
// tracejados), o clarão do golpe, o sumir aos poucos e o brilho dos olhos e da colher cheia (pintados com luz na tela).
import * as THREE from 'three';
import { ConvexHull } from 'three/addons/math/ConvexHull.js';
import { installYaw } from './camera3d.js';
import { FIG_LAYER } from './figura3d.js';

/**
 * O comprimento de um vetor. O Math.hypot não vira código em linha no V8 (umas 9 vezes mais lento, e cria lixo); aqui são
 * centímetros, sem risco de estouro, que é a proteção que ele dá.
 */
const hyp2 = (x, y) => Math.sqrt(x * x + y * y);
const hyp3 = (x, y, z) => Math.sqrt(x * x + y * y + z * z);
const TAU = Math.PI * 2;
const K = Math.SQRT1_2;
/** O comprimento da normal do que não tem contorno (a casca de tinta é empurrada por ele: assim não aparece). */
const NO_INK = 0.05;
/** Quanto um volume pode mudar de forma (cm, além de mover e girar) antes de o casco ser refeito. */
const VOL_TOL = 1.0;
/** Quantas formas de casco cada volume guarda (o mexer do caldo se repete: a forma volta). */
const KEEP_SHAPES = 10;
/** Quantos cascos podem ser refeitos por quadro (os outros usam a forma guardada mais parecida). */
const REBUILDS_PER_FRAME = 3;
/**
 * A folga (cm, pela linha de visão) da peça solta pintada por cima de outra: fica esta distância na frente dela. Maior que
 * o adesivo mais alto (0,9): o nó do xale não some atrás do remendo. Pela linha de visão, o lugar na tela não muda.
 */
const OVER_EPS = 1.0;
/** Quantos pontos de cada peça solta são conferidos contra quem está embaixo dela. */
const OVER_SAMPLES = 6;
/**
 * A folga (cm) da base da peça solta: ela vai para a frente de quem foi pintado antes dela só se esse alguém não estiver
 * na frente da base inteira (mais que isto). A garra da mão que fica atrás do braço ou da concha não pula para a frente
 * deles; o dente pula para a frente do focinho, que é a base dele.
 */
const OVER_BASE = 2.0;
/** Quão perto (cm, na tela) a base precisa estar da peça para ser a base dela: encostada também conta. */
const BASE_TOUCH = 3.0;
/** A mão: um volume até este tanto maior que o punho (o raio da ponta do braço), na ponta dele. */
const HAND_SIZE = 1.5;

/** O volume `v` é a mão na ponta do braço `limb` (pequeno, do tamanho do punho, e com o meio perto da ponta)? */
function isHandOf(v, limb) {
  if (limb.kind !== 'limb' || !v.np) return false;
  const P = v.frame.P, L = limb.frame.Q, a = v.at * 3, b = (v.at + v.np) * 3, e = (limb.at + 1) * 3;
  let cx = 0, cy = 0, cz = 0;
  for (let i = a; i < b; i += 3) {
    cx += P[i];
    cy += P[i + 1];
    cz += P[i + 2];
  }
  cx /= v.np;
  cy /= v.np;
  cz /= v.np;
  let R = 0;
  for (let i = a; i < b; i += 3) R = Math.max(R, hyp3(P[i] - cx, P[i + 1] - cy, P[i + 2] - cz));
  return R <= HAND_SIZE * limb.r1 && hyp3(cx - L[e], cy - L[e + 1], cz - L[e + 2]) <= limb.r1 + R;
}
/** A grade na tela das faces de frente de cada casco (GRID × GRID): acha o furo da linha de visão sem olhar todos os planos. */
const GRID = 8;
/**
 * A boca do caldeirão: o que está atrás do quadro dele vai para uma fatia desta espessura (cm, no chão) na frente dele,
 * apertado na mesma ordem (pelo menos 15% da distância de antes: o adesivo continua na frente do volume dele).
 */
const PULL_SPREAD = 12;
const PULL_MIN_SCALE = 0.15;
/** Quantas vezes um trecho de fita pode ser cortado ao meio (até 16 pedaços) para não atravessar o volume. */
const SPLIT_DEPTH = 4;
/** O máximo de pedaços por lado de um triângulo de polígono colado (o avental grande na saia redonda). */
const POLY_K_MAX = 16;

// ---------------------------------------------------------------- cores
const COLORS = new Map();
/** Cor do canvas ('#rgb', '#rrggbb', 'rgb()', 'rgba()') → [r, g, b, a] (0-255; a de 0 a 1), ou null (gradiente...). */
export function parseColor(s) {
  if (typeof s !== 'string') return null;
  if (COLORS.has(s)) return COLORS.get(s);
  let c = null;
  const t = s.trim().toLowerCase();
  if (t[0] === '#') {
    const h = t.slice(1);
    const v = (i, n) => parseInt(n === 1 ? h[i] + h[i] : h.slice(i, i + 2), 16);
    if (h.length === 3 || h.length === 4) c = [v(0, 1), v(1, 1), v(2, 1), h.length === 4 ? v(3, 1) / 255 : 1];
    else if (h.length === 6 || h.length === 8) c = [v(0, 2), v(2, 2), v(4, 2), h.length === 8 ? v(6, 2) / 255 : 1];
  } else {
    const m = /^rgba?\(([^)]*)\)$/.exec(t);
    if (m) {
      const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
      if (p.length >= 3) c = [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
    }
  }
  if (c && c.some((x) => !Number.isFinite(x))) c = null;
  if (COLORS.size > 4000) COLORS.clear();
  COLORS.set(s, c);
  return c;
}
/** `top` com a transparência `alpha` por cima de `under` (opaca), como o canvas pinta (em sRGB). */
const over = (top, under, alpha = top[3]) => [
  top[0] * alpha + under[0] * (1 - alpha),
  top[1] * alpha + under[1] * (1 - alpha),
  top[2] * alpha + under[2] * (1 - alpha),
  1,
];
const lum = (c) => (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255;
const TONES = new Map();
let tonesN = 0;
const byte = (v) => Math.max(0, Math.min(255, Math.round(v)));
const rgb24 = (c) => (byte(c[0]) << 16) | (byte(c[1]) << 8) | byte(c[2]);
/**
 * Os 3 tons (base, sombra, luz) em sRGB 0-255 num Uint8Array de 9 (o formato da malha do Birim), guardados. A chave é
 * de números (a base, e a sombra e a luz juntas em 48 bits): a de texto, com os números quebrados, era a conta mais cara
 * do arquivo (revisão de 23/12).
 */
function tones(base, shade, lit) {
  const b = rgb24(base), k = rgb24(shade) * 16777216 + rgb24(lit);
  let inner = TONES.get(b);
  let t = inner && inner.get(k);
  if (!t) {
    if (tonesN > 3000) {
      TONES.clear();
      tonesN = 0;
      inner = null;
    }
    if (!inner) TONES.set(b, (inner = new Map()));
    t = new Uint8Array(9);
    [base, shade, lit].forEach((c, i) => {
      for (let j = 0; j < 3; j++) t[i * 3 + j] = byte(c[j]);
    });
    inner.set(k, t);
    tonesN++;
  }
  return t;
}
const LOOKS = new WeakMap();
/** Os tons de um volume do 2.5D ({ base, shade, light }: a sombra e o brilho transparentes por cima da base). */
function lookTones(look) {
  if (look && typeof look === 'object' && LOOKS.has(look)) return LOOKS.get(look);
  const base = parseColor(look && look.base) || [128, 128, 128, 1];
  const sh = parseColor(look && look.shade), li = parseColor(look && look.light);
  const r = { base: [base[0], base[1], base[2], 1], shade: sh, light: li, t: tones(base, sh ? over(sh, base) : base, li ? over(li, base) : base) };
  if (look && typeof look === 'object') LOOKS.set(look, r);
  return r;
}
// (o que é solto, sem volume embaixo: uma sombra e um brilho gerais, como os do vestido)
const FREE_SHADE = [20, 10, 30, 0.35];
const FREE_LIGHT = [255, 248, 235, 0.22];
const FREE = new WeakMap();
/** Os tons de uma peça solta da cor `col` (guardados: a lista de cada cor é sempre a mesma, `parseColor`). */
function freeTones(col) {
  let t = FREE.get(col);
  if (!t) {
    const c = opaque(col);
    FREE.set(col, (t = tones(c, over(FREE_SHADE, c), over(FREE_LIGHT, c))));
  }
  return t;
}
const flatTones = (c) => tones(c, c, c);
/** A cor sem a transparência. */
const opaque = (c) => (c[3] === 1 ? c : [c[0], c[1], c[2], 1]);

// ---------------------------------------------------------------- a gravação
/**
 * A fita: os pontos que passaram pela câmera neste quadro, na ordem em que passaram, em listas de números (um objeto por
 * ponto, ~900 por quadro, era um terço do lixo de memória da Cuca: 26/12). Do ponto i: o lugar na tela (X, Y) e a parte
 * que pintava (G); o ponto 3D (cm) vai para a lista do quadro (`frame.P`, de 3 em 3). Para achar um ponto pelo lugar na
 * tela: HEAD tem o último gravado de cada casa (o x embaralhado, `houseOf`) e NEXT o anterior da mesma casa.
 */
const TAPE = { n: 0, X: null, Y: null, G: null, NEXT: null, HEAD: new Int32Array(4096) };
function growTape(cap) {
  for (const [k, List] of [['X', Float64Array], ['Y', Float64Array], ['G', Int32Array], ['NEXT', Int32Array]]) {
    const old = TAPE[k];
    TAPE[k] = new List(cap);
    if (old) TAPE[k].set(old);
  }
}
growTape(2048);
/** A lista com lugar para `need` números (a mesma, ou uma maior com o que já tinha). */
function room(list, need) {
  if (need <= list.length) return list;
  const big = new list.constructor(Math.max(need, list.length * 2));
  big.set(list);
  return big;
}
const BITS_F = new Float64Array(1), BITS_I = new Int32Array(BITS_F.buffer);
/** A casa (0 a 4095) do x da tela, pelos bits do número (o + 0 junta o 0 e o −0, que são o mesmo lugar). */
function houseOf(x) {
  BITS_F[0] = x + 0;
  return Math.imul(BITS_I[0] ^ BITS_I[1], 0x9e3779b1) >>> 20;
}

const CAP = {
  on: false,
  cam: null,
  /** O quadro que está sendo gravado (as peças e os pontos 3D). */
  frame: null,
  /**
   * O volume ou o braço que a próxima pintura (paintLit) pinta: 0 nenhum; 1 a nuvem do casco (`pn` pontos da fita, do
   * `pa`); 2 o tubo entre os pontos `pa` e `pb` da fita, com os raios `r0` e `r1` (cm).
   */
  pending: 0,
  pa: 0,
  pb: 0,
  pn: 0,
  r0: 0,
  r1: 0,
  /**
   * O volume dono dos detalhes que estão sendo pintados agora (o lugar dele na lista de peças; −1: nenhum), se são de
   * dentro dele (`inside`, com a sombra dele) ou por cima (`after`), e onde a fita estava quando começaram.
   */
  owner: -1,
  shaded: false,
  start: 0,
  /** Quantas vezes algo não bateu (o desenho mudou de um jeito que a gravação não entende): para os testes. */
  miss: 0,
  /**
   * A parte do bicho que está pintando agora (o índice dela em `parts().groups`; -1 fora delas). O 2.5D pinta as partes na
   * ordem da câmera de sempre; dentro de uma parte, o desenho segue a câmera que grava.
   */
  group: -1,
  /** Onde começa, na fita, a nuvem do último volume pedido (o risco sem ponto gravado logo depois dele é dele). */
  volFrom: 0,
  /** O giro da câmera que grava (cosseno e seno) e o "para a câmera" dela. */
  c: 1,
  s: 0,
  V: null,
};
/** Os eixos da tela da câmera que grava, no mundo (cm por px no zoom 1): R (para a direita) e D (para baixo). */
const AXES = new Float64Array(6);

/** Uma peça gravada: os pontos ficam nas listas do quadro (o volume é um trecho da fita, `P`; o resto fica em `Q`). */
class Item {
  constructor(frame) {
    this.frame = frame;
    /** 'vol' (volume), 'limb' (braço), 'poly', 'line', 'tube' (risco com contorno), 'ell' (elipse) ou 'ring' (anel). */
    this.kind = '';
    /** O lugar dela na lista do quadro e a parte do bicho (-1: fora delas). */
    this.id = 0;
    this.group = -1;
    /** O 1º ponto dela na lista e quantos são (a elipse e o anel: o meio e os dois eixos). */
    this.at = 0;
    this.np = 0;
    /** Do volume e do braço: os tons; do braço, os raios das pontas (cm). */
    this.look = null;
    this.r0 = 0;
    this.r1 = 0;
    /** Do resto: o volume onde foi pintada (-1: solta), se por dentro dele, a cor, a transparência e o caminho dela. */
    this.owner = -1;
    this.shaded = false;
    this.col = null;
    this.a = 1;
    this.path = 0;
    /** A largura do risco e a do contorno (cm), e se o risco é de tinta. */
    this.w = 0;
    this.ink = 0;
    this.inkLine = false;
    /** Da elipse e do anel: o giro na tela e o achatado. */
    this.rot = 0;
    this.ratio = 1;
  }
  /** Os pontos dela em objetos (para os testes: a malha lê direto das listas). */
  get pts() {
    const L = this.kind === 'vol' ? this.frame.P : this.frame.Q;
    const out = [];
    for (let i = this.at * 3; i < (this.at + this.np) * 3; i += 3) out.push({ x: L[i], y: L[i + 1], z: L[i + 2] });
    return out;
  }
  /** O meio e os dois eixos da elipse ou do anel (para os testes). */
  get c() {
    return this.pts[0];
  }
  get u() {
    return this.pts[1];
  }
  get v() {
    return this.pts[2];
  }
}

/** Um quadro gravado: as peças e os pontos delas. Quem não precisa mais dele devolve (captureCreature, `old`). */
class Frame {
  constructor() {
    this.items = [];
    /** As peças já criadas (a lista `items` usa as primeiras). */
    this.pool = [];
    /** Os pontos da fita e os das peças que não são volume (cm, do jogo, de 3 em 3), e quantos há em `Q`. */
    this.P = new Float64Array(3 * 1024);
    this.Q = new Float64Array(3 * 1024);
    this.nq = 0;
    this.miss = 0;
    this.foot = { x: 0, y: 0, z: 0 };
    this.size = 1;
    this.view = null;
    this.restOrder = false;
    this.nearPart = -1;
  }
  /** Mais uma peça, no fim da lista (com os campos de uma nova). */
  add(kind, at, np) {
    const id = this.items.length;
    const it = this.pool[id] || (this.pool[id] = new Item(this));
    it.kind = kind;
    it.id = id;
    it.group = CAP.group;
    it.at = at;
    it.np = np;
    it.look = null;
    it.r0 = it.r1 = 0;
    it.owner = CAP.owner;
    it.shaded = CAP.owner >= 0 && CAP.shaded;
    it.col = null;
    it.a = 1;
    it.path = 0;
    it.w = it.ink = 0;
    it.inkLine = false;
    it.rot = 0;
    it.ratio = 1;
    this.items.push(it);
    return it;
  }
  /** Mais um ponto em `Q`: devolve o lugar dele. */
  put(x, y, z) {
    const o = this.nq * 3;
    if (o + 3 > this.Q.length) this.Q = room(this.Q, o + 3);
    const Q = this.Q;
    Q[o] = x;
    Q[o + 1] = y;
    Q[o + 2] = z;
    return this.nq++;
  }
  /** O ponto `i` da fita, copiado para `Q`. */
  putRec(i) {
    const P = this.P;
    return this.put(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
  }
  /** O ponto da tela (x, y) na fundura do ponto `i` da fita: o 3D dele mais o deslocamento no plano da tela. */
  putAt(i, x, y) {
    const P = this.P, z = CAP.cam.zoom;
    const dx = (x - TAPE.X[i]) / z, dy = (y - TAPE.Y[i]) / z;
    return this.put(
      P[i * 3] + dx * AXES[0] + dy * AXES[3],
      P[i * 3 + 1] + dx * AXES[1] + dy * AXES[4],
      P[i * 3 + 2] + dx * AXES[2] + dy * AXES[5],
    );
  }
}

/** Anota na fita o ponto 3D (x, y, z) que caiu em (sx, sy) da tela. */
function record(x, y, z, sx, sy) {
  const i = TAPE.n, f = CAP.frame;
  if (i >= TAPE.X.length) growTape(TAPE.X.length * 2);
  if (i * 3 + 3 > f.P.length) f.P = room(f.P, i * 3 + 3);
  const P = f.P;
  P[i * 3] = x;
  P[i * 3 + 1] = y;
  P[i * 3 + 2] = z;
  TAPE.X[i] = sx;
  TAPE.Y[i] = sy;
  TAPE.G[i] = CAP.group;
  const h = houseOf(sx);
  TAPE.NEXT[i] = TAPE.HEAD[h];
  TAPE.HEAD[h] = i;
  TAPE.n = i + 1;
}
/** O ponto gravado exatamente em (x, y) da tela (o último, se mais de um): o lugar dele na fita, ou -1. */
function recAt(x, y) {
  const { X, Y, NEXT } = TAPE;
  for (let i = TAPE.HEAD[houseOf(x)]; i >= 0; i = NEXT[i]) if (X[i] === x && Y[i] === y) return i;
  return -1;
}

const CAMS = new WeakMap();
/**
 * A câmera que grava (uma por PD): a mesma conta do 2.5D (ortográfica, zoom 1: 1 px = 1 cm no plano da tela), apontada
 * a cada quadro para a cara do bicho. Durante a pose (`_rig`), o "para a câmera" é o da câmera de sempre: é por ele que
 * a Cuca escolhe a mão da colher.
 */
function captureCam(PD) {
  let cam = CAMS.get(PD);
  if (cam) return cam;
  cam = new PD.IsoCamera();
  cam.zoom = 1;
  cam.dpr = 1;
  const rest = { ...new PD.IsoCamera().toCamera };
  let paint = rest;
  let rig = false;
  Object.defineProperty(cam, 'toCamera', {
    get: () => (rig ? rest : paint),
    set: (v) => {
      paint = v;
    },
    configurable: true,
  });
  installYaw(cam);
  // (a conta do `p` da câmera do 2.5D com o giro do installYaw, numa função só e sem criar um ponto no meio: são ~900 por
  // quadro. O teste compara as duas)
  cam.p = function (pt) {
    const x = pt.x, y = pt.y, z = pt.z, k = this.zoom;
    const rx = x * CAP.c - y * CAP.s, ry = x * CAP.s + y * CAP.c;
    const sx = (rx - ry) * K * k, sy = ((rx + ry) * K * this.sinP - z * this.cosP) * k;
    if (CAP.on) record(x, y, z, sx, sy);
    return { x: sx, y: sy };
  };
  cam.__rig = (on) => {
    rig = on;
  };
  cam.__rest = rest;
  CAMS.set(PD, cam);
  return cam;
}

/**
 * Roda `fn` com o `_rig` do bicho escolhendo o lado (a mão da colher da Cuca) pela câmera de sempre, como na gravação;
 * o resto do desenho segue a câmera que pediu. O view3d usa no desenho 2.5D que vai junto com a malha (o contorno dos
 * Olhos de Gavião, as sombras no chão e no fogo): a colher fica na mesma mão da Cuca 3D com a câmera girada.
 */
export function withRestSide(PD, c, fn) {
  const own = c && c._rig;
  if (typeof own !== 'function') return fn();
  const rest = captureCam(PD).__rest;
  const had = Object.prototype.hasOwnProperty.call(c, '_rig');
  c._rig = function (cam) {
    return own.call(this, cam ? Object.create(cam, { toCamera: { value: rest } }) : cam);
  };
  try {
    return fn();
  } finally {
    if (had) c._rig = own;
    else delete c._rig;
  }
}

/** Aponta a câmera que grava: `d` = de onde ela olha (unitário, apontando PARA a câmera). */
function aim(cam, d) {
  const h = hyp2(d.x, d.y);
  const pitch = Math.max(-1.05, Math.min(1.3, Math.atan2(d.z, h)));
  const th = h > 1e-4 ? Math.atan2(d.y, d.x) : Math.PI / 4;
  cam.setPitch((pitch * 180) / Math.PI);
  cam.setYaw(Math.PI / 4 - th);
  const c = Math.cos(cam.yaw), s = Math.sin(cam.yaw);
  CAP.c = c;
  CAP.s = s;
  const unrot = (x, y, z) => ({ x: x * c + y * s, y: -x * s + y * c, z });
  const R = unrot(K, -K, 0), D = unrot(K * cam.sinP, K * cam.sinP, -cam.cosP);
  AXES[0] = R.x;
  AXES[1] = R.y;
  AXES[2] = R.z;
  AXES[3] = D.x;
  AXES[4] = D.y;
  AXES[5] = D.z;
  CAP.V = unrot(K * cam.cosP, K * cam.cosP, cam.sinP);
}

/** Para onde a cara olha (a frente da cabeça do 2.5D: `hf`); sem ela, a frente do corpo, um pouco de cima. */
function faceDir(R, c) {
  const f = R && R.hf;
  if (f && Number.isFinite(f.x) && Number.isFinite(f.y) && Number.isFinite(f.z)) {
    const l = hyp3(f.x, f.y, f.z);
    if (l > 0.5) return { x: f.x / l, y: f.y / l, z: f.z / l };
  }
  const y = c.yaw || 0;
  return { x: Math.cos(y) * 0.9, y: Math.sin(y) * 0.9, z: 0.42 };
}

/**
 * A ordem das partes pela câmera que grava: a conta do `byDepth` do creature.js ((x + y)·K + z·0,15 + bias, a fundura do
 * ponto de cada parte vista da câmera de sempre), com o (x + y) trocado pela mesma direção vista desta câmera. Na câmera
 * de sempre dá o mesmo; girada, dá a ordem que o 2.5D usaria se desenhasse daqui (a de ver o bicho girado na câmera de
 * sempre). null se a câmera não serve (aí fica a do 2.5D).
 */
function orderFrom(PD, cam, groups, V) {
  const K = PD.ISO_K * cam.cosP;
  const h = V ? hyp3(V.x, V.y, 0) : 0;
  if (!Number.isFinite(K) || !(h > 1e-6) || !Array.isArray(groups)) return null;
  const ux = (V.x / h) * Math.SQRT2, uy = (V.y / h) * Math.SQRT2;
  const depth = (p) => (p.x * ux + p.y * uy) * K + p.z * 0.15;
  const sorted = groups.filter((g) => g.balls.length || g.paint).map((g) => ({ g, d: depth(g.ref || g.balls[0].c) + (g.bias || 0) }));
  sorted.sort((a, b) => a.d - b.d);
  return sorted.map((e) => e.g);
}

/** A direção da câmera do jogo (unitária), ou null se não veio uma que sirva. */
function viewDir(v) {
  if (!v || !Number.isFinite(v.x) || !Number.isFinite(v.y) || !Number.isFinite(v.z)) return null;
  const l = hyp3(v.x, v.y, v.z);
  return l > 0.5 ? { x: v.x / l, y: v.y / l, z: v.z / l } : null;
}

/** A nuvem do casco que acabou de ser pedido: os últimos pontos da fita, na ordem (conferidos com a tela). */
function cloudOf(flat) {
  const n = flat.length >> 1, at = TAPE.n - n;
  CAP.pending = 0;
  if (n < 1 || at < 0) {
    CAP.miss++;
    return;
  }
  const { X, Y } = TAPE;
  for (let i = 0; i < n; i++) {
    if (X[at + i] !== flat[2 * i] || Y[at + i] !== flat[2 * i + 1]) {
      CAP.miss++;
      return;
    }
  }
  // (onde começa a nuvem do último volume: o risco sem ponto gravado logo depois dele é dele, como as garras da mão)
  CAP.volFrom = at;
  CAP.pending = 1;
  CAP.pa = at;
  CAP.pn = n;
}

/** O tubo de um braço: as duas pontas (gravadas) e os raios (px no zoom 1 = cm). */
function limbOf(pts, rads) {
  const a = pts && pts[0] ? recAt(pts[0].x, pts[0].y) : -1;
  const b = pts && pts[1] ? recAt(pts[1].x, pts[1].y) : -1;
  CAP.pending = 0;
  if (a < 0 || b < 0 || !rads) {
    CAP.miss++;
    return;
  }
  const z = CAP.cam.zoom;
  CAP.pending = 2;
  CAP.pa = a;
  CAP.pb = b;
  CAP.r0 = rads[0] / z;
  CAP.r1 = (rads[1] ?? rads[0]) / z;
}

/** Os detalhes que um volume pinta (`fn`), com o dono marcado (`owner`: o lugar dele na lista; -1: não deu para gravar). */
function paintDetails(fn, ctx, owner, shaded) {
  const o = CAP.owner, s = CAP.shaded, f = CAP.start;
  CAP.owner = owner;
  CAP.shaded = shaded;
  CAP.start = TAPE.n;
  try {
    fn(ctx);
  } finally {
    CAP.owner = o;
    CAP.shaded = s;
    CAP.start = f;
  }
}

/** O que o paintLit do 2.5D faria, gravado: o volume (ou braço) pendente e os detalhes dele, com o dono marcado. */
function paintCaptured(ctx, look, opts) {
  const f = CAP.frame, kind = CAP.pending;
  CAP.pending = 0;
  let id = -1;
  if (kind) {
    let it;
    if (kind === 1) it = f.add('vol', CAP.pa, CAP.pn);
    else {
      it = f.add('limb', f.putRec(CAP.pa), 2);
      f.putRec(CAP.pb);
      it.r0 = CAP.r0;
      it.r1 = CAP.r1;
    }
    it.look = look;
    // (o volume não é detalhe de ninguém, mesmo pedido de dentro de outro)
    it.owner = -1;
    it.shaded = false;
    id = it.id;
  } else CAP.miss++;
  if (opts && typeof opts.inside === 'function') paintDetails(opts.inside, ctx, id, true);
  if (opts && typeof opts.after === 'function') paintDetails(opts.after, ctx, id, false);
  return null;
}

/** O tubo na tela que ninguém olha durante a gravação (só a pintura, trocada, usaria). */
const NO_LIMB = { L: [], R: [], end: null, poly: [], pts: [], rads: [] };
/** O mesmo do contorno de pelo. */
const NO_FUR = { V: [], T: [], n: 0, len: 0, open: false };

/**
 * Põe a gravação no desenho dos bichos do 2.5D (uma vez por PD): o casco na tela (PD.shapes.convexHull), o tubo
 * (limbShape), o contorno de pelo (furOutline) e a pintura (paintLit). Fora da gravação, os quatro fazem exatamente o de
 * sempre. Gravando, o casco, o tubo e o pelo na tela nem são calculados: só a pintura olha para eles, e ela só grava (era
 * um sexto do tempo da gravação: 26/12).
 */
export function installCapture(PD) {
  if (!PD || PD.__capture3d) return;
  const SH = PD.shapes, CP = PD.creatures && PD.creatures.paint;
  if (!SH || !CP || typeof SH.convexHull !== 'function' || typeof CP.paintLit !== 'function') return;
  PD.__capture3d = true;
  const hull0 = SH.convexHull, limb0 = CP.limbShape, fur0 = CP.furOutline, lit0 = CP.paintLit;
  SH.convexHull = function (flat) {
    if (!CAP.on) return hull0.apply(this, arguments);
    cloudOf(flat);
    return flat;
  };
  if (typeof limb0 === 'function') {
    CP.limbShape = function (pts, rads) {
      if (!CAP.on) return limb0.apply(this, arguments);
      limbOf(pts, rads);
      return NO_LIMB;
    };
  }
  if (typeof fur0 === 'function') {
    CP.furOutline = function (poly) {
      if (!CAP.on) return fur0.apply(this, arguments);
      return poly.length < 6 ? null : NO_FUR;
    };
  }
  CP.paintLit = function (ctx, cam, trace, look, k, ink, flash, opts) {
    if (!CAP.on) return lit0.apply(this, arguments);
    return paintCaptured(ctx, look, opts);
  };
}

// ---- o canvas de mentira: guarda os caminhos e, no fill/stroke, vira peças com os pontos 3D
/** Um caminho do canvas: os trechos (os pontos da tela, x e y) e as elipses, em listas de números. */
class Path {
  constructor() {
    /** O número dele (0: nenhum caminho começado). */
    this.id = 0;
    /** Os pontos de todos os trechos, onde cada trecho começa (em pontos) e se fecha. */
    this.xy = new Float64Array(512);
    this.n = 0;
    this.from = new Int32Array(64);
    this.closed = new Uint8Array(64);
    this.ns = 0;
    /** As elipses: x, y, os dois raios e o giro (de 5 em 5). */
    this.ell = new Float64Array(5 * 16);
    this.ne = 0;
  }
  begin(id) {
    this.id = id;
    this.n = this.ns = this.ne = 0;
  }
  move(x, y) {
    if (this.ns + 1 >= this.from.length) {
      this.from = room(this.from, this.ns + 2);
      this.closed = room(this.closed, this.ns + 2);
    }
    this.from[this.ns] = this.n;
    this.closed[this.ns++] = 0;
    this.add(x, y);
  }
  add(x, y) {
    const o = this.n * 2;
    if (o + 2 > this.xy.length) this.xy = room(this.xy, o + 2);
    this.xy[o] = x;
    this.xy[o + 1] = y;
    this.n++;
  }
  oval(x, y, rx, ry, rot) {
    const o = this.ne * 5;
    if (o + 5 > this.ell.length) this.ell = room(this.ell, o + 5);
    const E = this.ell;
    E[o] = x;
    E[o + 1] = y;
    E[o + 2] = rx;
    E[o + 3] = ry;
    E[o + 4] = rot;
    this.ne++;
  }
  /** Onde acaba o trecho `s` (em pontos). */
  end(s) {
    return s + 1 < this.ns ? this.from[s + 1] : this.n;
  }
}

/** Os pontos gravados do caminho que está virando peça (as âncoras dele), procurados só se alguém precisar. */
const ANCH = { path: null, list: new Int32Array(256), n: 0 };
function anchorsOf(path) {
  if (ANCH.path === path) return ANCH;
  ANCH.path = path;
  ANCH.n = 0;
  ANCH.list = room(ANCH.list, path.n + path.ne);
  for (let i = 0; i < path.n; i++) {
    const e = recAt(path.xy[2 * i], path.xy[2 * i + 1]);
    if (e >= 0) ANCH.list[ANCH.n++] = e;
  }
  for (let i = 0; i < path.ne; i++) {
    const e = recAt(path.ell[5 * i], path.ell[5 * i + 1]);
    if (e >= 0) ANCH.list[ANCH.n++] = e;
  }
  return ANCH;
}
/** O ponto da fita mais perto de (x, y) na tela, do lugar `from` em diante (só os da parte `g`, se não for null), ou -1. */
function nearest(x, y, from, g = null) {
  const { X, Y, G } = TAPE;
  let best = -1, bd = Infinity;
  for (let i = from; i < TAPE.n; i++) {
    if (g !== null && G[i] !== g) continue;
    const d = (X[i] - x) * (X[i] - x) + (Y[i] - y) * (Y[i] - y);
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  return best;
}
/**
 * A âncora de um ponto da tela que não foi gravado (um deslocamento na tela, como a largura do dente ou o raio do olho):
 * o ponto gravado mais perto, do próprio caminho; senão, do que o dono desenhou até agora; senão, dos últimos. -1: nenhum.
 */
function anchorFor(x, y, path) {
  const A = anchorsOf(path), { X, Y } = TAPE;
  let e = -1, bd = Infinity;
  for (let i = 0; i < A.n; i++) {
    const r = A.list[i];
    const d = (X[r] - x) * (X[r] - x) + (Y[r] - y) * (Y[r] - y);
    if (d < bd) {
      bd = d;
      e = r;
    }
  }
  if (e < 0 && CAP.owner >= 0 && CAP.start < TAPE.n) e = nearest(x, y, CAP.start);
  if (e < 0) {
    // (entre os últimos, primeiro os da mesma parte: o brilho e os pingos da colher pegavam a fundura da folha do coque,
    // de outra parte, até 70 cm fora — a 3ª revisão)
    const from = Math.max(0, TAPE.n - 32, CAP.volFrom);
    if (CAP.group >= 0) e = nearest(x, y, from, CAP.group);
    if (e < 0) e = nearest(x, y, from);
  }
  return e;
}
/** De cada ponto do trecho: o lugar dele na fita (-1: não gravado) e o próximo gravado dali em diante. */
let subRec = new Int32Array(256), subNext = new Int32Array(256);
/**
 * Leva para `Q` os pontos do trecho `s` do caminho; devolve o lugar do primeiro (-1: sem nada para se apoiar). Os que não
 * foram gravados (o meio de uma curva) tomam a fundura dos gravados do próprio trecho, o de antes e o de depois, na
 * proporção: a âncora mais perto na tela pode ser a ponta de outra dobra da saia, em outra fundura (a revisão de 23/12
 * achou dobras em zigue-zague). Trecho sem nenhum gravado (as garras, os riscos feitos por deslocamento na tela): uma
 * âncora só para ele todo, a mais perto do meio dele, e ele fica chato na fundura dela, como no 2.5D (ponto a ponto, cada
 * um pegava uma âncora numa fundura: a 2ª revisão achou garras de 30 cm). A âncora sai dos pontos gravados depois do
 * último volume (a mão, para as garras dela): entre os 32 últimos, o mais perto na tela podia ser o cotovelo, com o braço
 * de frente para a câmera (a garra boiava 15 a 23 cm na frente da mão).
 */
function liftSub(path, s) {
  const f = CAP.frame, xy = path.xy, i0 = path.from[s], n = path.end(s) - i0;
  const at = f.nq;
  if (n > subRec.length) {
    subRec = room(subRec, n);
    subNext = room(subNext, n);
  }
  let any = 0;
  for (let i = 0; i < n; i++) if ((subRec[i] = recAt(xy[2 * (i0 + i)], xy[2 * (i0 + i) + 1])) >= 0) any++;
  if (!any) {
    let mx = 0, my = 0;
    for (let i = 0; i < n; i++) {
      mx += xy[2 * (i0 + i)];
      my += xy[2 * (i0 + i) + 1];
    }
    const e = anchorFor(mx / n, my / n, path);
    if (e < 0) return -1;
    for (let i = 0; i < n; i++) f.putAt(e, xy[2 * (i0 + i)], xy[2 * (i0 + i) + 1]);
    return at;
  }
  if (any === n) {
    for (let i = 0; i < n; i++) f.putRec(subRec[i]);
    return at;
  }
  for (let i = n - 1, nx = -1; i >= 0; i--) {
    if (subRec[i] >= 0) nx = i;
    subNext[i] = nx;
  }
  for (let i = 0, pv = -1; i < n; i++) {
    if (subRec[i] >= 0) {
      f.putRec(subRec[i]);
      pv = i;
      continue;
    }
    const x = xy[2 * (i0 + i)], y = xy[2 * (i0 + i) + 1], nx = subNext[i];
    if (pv < 0 || nx < 0) {
      f.putAt(subRec[pv < 0 ? nx : pv], x, y);
      continue;
    }
    // (os dois apoios, um em cada fundura, e o ponto entre eles, na proporção: fica no lugar do primeiro)
    const a = f.putAt(subRec[pv], x, y) * 3, b = f.putAt(subRec[nx], x, y) * 3;
    const t = (i - pv) / (nx - pv), Q = f.Q;
    for (let k = 0; k < 3; k++) Q[a + k] += (Q[b + k] - Q[a + k]) * t;
    f.nq--;
  }
  return at;
}
/** O meio e os dois eixos da elipse `i` do caminho em `Q` (o lugar do meio; -1: sem nada para se apoiar). */
function liftOval(path, i) {
  const f = CAP.frame, E = path.ell, o = i * 5;
  const x = E[o], y = E[o + 1];
  const e = recAt(x, y);
  let at;
  if (e >= 0) at = f.putRec(e);
  else {
    const near = anchorFor(x, y, path);
    if (near < 0) return -1;
    at = f.putAt(near, x, y);
  }
  putAxis(f, E[o + 4], E[o + 2]);
  putAxis(f, E[o + 4] + Math.PI / 2, E[o + 3]);
  return at;
}
/** O eixo de uma elipse da tela (ângulo `rot`, raio `r` px) no mundo (cm). */
function putAxis(f, rot, r) {
  const k = r / CAP.cam.zoom, c = Math.cos(rot) * k, s = Math.sin(rot) * k;
  f.put(c * AXES[0] + s * AXES[3], c * AXES[1] + s * AXES[4], c * AXES[2] + s * AXES[5]);
}

function emitFill(path, st) {
  if (!path.id || st.comp !== 'source-over') return;
  const col = parseColor(st.fill);
  if (!col) return;
  const a = col[3] * st.alpha;
  if (a < (CAP.owner >= 0 ? 0.03 : 0.5)) return;
  const f = CAP.frame;
  ANCH.path = null;
  for (let s = 0; s < path.ns; s++) {
    const n = path.end(s) - path.from[s];
    if (n < 3) continue;
    const at = liftSub(path, s);
    if (at < 0) continue;
    const it = f.add('poly', at, n);
    it.col = col;
    it.a = a;
    it.path = path.id;
  }
  for (let i = 0; i < path.ne; i++) emitOval(path, i, 'ell', col, a);
}
/** A elipse `i` do caminho, cheia ('ell') ou só o risco ('ring'). */
function emitOval(path, i, kind, col, a) {
  const at = liftOval(path, i);
  if (at < 0) return null;
  const it = CAP.frame.add(kind, at, 3), E = path.ell, o = i * 5;
  it.col = col;
  it.a = a;
  it.path = path.id;
  it.rot = E[o + 4];
  it.ratio = E[o + 3] / Math.max(1e-6, E[o + 2]);
  return it;
}

function emitStroke(path, st) {
  if (!path.id || st.comp !== 'source-over' || st.dash) return;
  const col = parseColor(st.stroke);
  if (!col) return;
  const a = col[3] * st.alpha;
  const w = st.width / CAP.cam.zoom;
  const f = CAP.frame, out = f.items, id = path.id;
  const last = out.length ? out[out.length - 1] : null;
  // o contorno do que acabou de ser pintado (o mesmo caminho, numa cor escura): o preenchimento ganha contorno
  if (last && last.path === id && (last.kind === 'poly' || last.kind === 'ell') && lum(col) < 0.25 && a > 0.5) {
    for (let i = out.length - 1; i >= 0 && out[i].path === id; i--) out[i].ink = w;
    return;
  }
  // a tinta e depois a cor por cima, no mesmo caminho (a colher, as sobrancelhas, os gravetos): um tubo com contorno
  if (last && last.path === id && last.kind === 'line' && last.inkLine && w < last.w && a > 0.5) {
    for (let i = out.length - 1; i >= 0 && out[i].path === id && out[i].kind === 'line'; i--) {
      const it = out[i];
      it.kind = 'tube';
      it.ink = (it.w - w) / 2;
      it.w = w;
      it.col = col;
      it.a = a;
    }
    return;
  }
  if (a < (CAP.owner >= 0 ? 0.03 : 0.5)) return;
  const inkLine = lum(col) < 0.12 && a > 0.9;
  ANCH.path = null;
  for (let s = 0; s < path.ns; s++) {
    let n = path.end(s) - path.from[s];
    if (n < 2) continue;
    const at = liftSub(path, s);
    if (at < 0) continue;
    if (path.closed[s]) {
      const Q = f.Q;
      f.put(Q[at * 3], Q[at * 3 + 1], Q[at * 3 + 2]);
      n++;
    }
    const it = f.add('line', at, n);
    it.col = col;
    it.a = a;
    it.path = id;
    it.w = w;
    it.inkLine = inkLine;
  }
  for (let i = 0; i < path.ne; i++) {
    const it = emitOval(path, i, 'ring', col, a);
    if (!it) continue;
    it.w = w;
    it.inkLine = inkLine;
  }
}

/** O estado do canvas que o desenho muda (o que o save guarda). */
class CtxState {
  constructor() {
    this.reset();
  }
  reset() {
    this.fill = '#000';
    this.stroke = '#000';
    this.width = 1;
    this.alpha = 1;
    this.dash = false;
    this.comp = 'source-over';
  }
  copy(o) {
    this.fill = o.fill;
    this.stroke = o.stroke;
    this.width = o.width;
    this.alpha = o.alpha;
    this.dash = o.dash;
    this.comp = o.comp;
  }
}

function makeCtx() {
  const st = new CtxState();
  /** Os estados guardados (reaproveitados: `depth` diz quantos valem). */
  const stack = [];
  let depth = 0;
  // (o caminho do desenho e o do fillRect e do strokeRect, que não mexem nele)
  const main = new Path(), box = new Path();
  let pathN = 0;
  const lineTo = (x, y) => {
    if (!main.ns) ctx.moveTo(x, y);
    else main.add(x, y);
  };
  const rectOn = (p, x, y, w, h) => {
    p.move(x, y);
    p.add(x + w, y);
    p.add(x + w, y + h);
    p.add(x, y + h);
    p.closed[p.ns - 1] = 1;
  };
  const ctx = {
    reset() {
      st.reset();
      depth = 0;
      main.begin(0);
      return ctx;
    },
    get fillStyle() {
      return st.fill;
    },
    set fillStyle(v) {
      st.fill = v;
    },
    get strokeStyle() {
      return st.stroke;
    },
    set strokeStyle(v) {
      st.stroke = v;
    },
    get lineWidth() {
      return st.width;
    },
    set lineWidth(v) {
      if (Number.isFinite(v) && v > 0) st.width = v;
    },
    get globalAlpha() {
      return st.alpha;
    },
    set globalAlpha(v) {
      if (Number.isFinite(v)) st.alpha = Math.max(0, Math.min(1, v));
    },
    get globalCompositeOperation() {
      return st.comp;
    },
    set globalCompositeOperation(v) {
      st.comp = v;
    },
    lineCap: 'butt',
    lineJoin: 'miter',
    miterLimit: 10,
    shadowBlur: 0,
    shadowColor: 'transparent',
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    filter: 'none',
    font: '10px sans-serif',
    textAlign: 'start',
    textBaseline: 'alphabetic',
    save() {
      const s = stack[depth] || (stack[depth] = new CtxState());
      s.copy(st);
      depth++;
    },
    restore() {
      if (depth > 0) st.copy(stack[--depth]);
    },
    setLineDash(d) {
      st.dash = !!(d && d.length);
    },
    getLineDash() {
      return st.dash ? [1, 1] : [];
    },
    beginPath() {
      main.begin(++pathN);
    },
    moveTo(x, y) {
      if (!main.id) main.begin(++pathN);
      main.move(x, y);
    },
    lineTo,
    quadraticCurveTo(cx, cy, x, y) {
      if (!main.ns) return ctx.moveTo(x, y);
      const x0 = main.xy[main.n * 2 - 2], y0 = main.xy[main.n * 2 - 1];
      for (let i = 1; i < 5; i++) {
        const t = i / 5, u = 1 - t;
        main.add(u * u * x0 + 2 * u * t * cx + t * t * x, u * u * y0 + 2 * u * t * cy + t * t * y);
      }
      main.add(x, y);
    },
    bezierCurveTo(ax, ay, bx, by, x, y) {
      if (!main.ns) return ctx.moveTo(x, y);
      const x0 = main.xy[main.n * 2 - 2], y0 = main.xy[main.n * 2 - 1];
      for (let i = 1; i < 6; i++) {
        const t = i / 6, u = 1 - t;
        main.add(u * u * u * x0 + 3 * u * u * t * ax + 3 * u * t * t * bx + t * t * t * x, u * u * u * y0 + 3 * u * u * t * ay + 3 * u * t * t * by + t * t * t * y);
      }
      main.add(x, y);
    },
    closePath() {
      if (main.ns) main.closed[main.ns - 1] = 1;
    },
    arc(x, y, r) {
      if (!main.id) main.begin(++pathN);
      main.oval(x, y, r, r, 0);
    },
    ellipse(x, y, rx, ry, rot) {
      if (!main.id) main.begin(++pathN);
      main.oval(x, y, rx, ry, rot || 0);
    },
    rect(x, y, w, h) {
      if (!main.id) main.begin(++pathN);
      rectOn(main, x, y, w, h);
    },
    fillRect(x, y, w, h) {
      box.begin(++pathN);
      rectOn(box, x, y, w, h);
      emitFill(box, st);
    },
    strokeRect(x, y, w, h) {
      box.begin(++pathN);
      rectOn(box, x, y, w, h);
      emitStroke(box, st);
    },
    clearRect() {},
    fill(p) {
      // (fill('evenodd') é a regra; fill(Path2D) é a forma do paintLit, que a gravação não usa)
      if (p === undefined || typeof p === 'string') emitFill(main, st);
    },
    stroke(p) {
      if (p === undefined) emitStroke(main, st);
    },
    clip() {},
    // (o desenho do bicho não usa transformações; se um dia usar, os pontos não batem mais: conta como falha)
    translate() {
      CAP.miss++;
    },
    scale() {
      CAP.miss++;
    },
    rotate() {
      CAP.miss++;
    },
    transform() {
      CAP.miss++;
    },
    setTransform() {},
    resetTransform() {},
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    createRadialGradient: () => ({ addColorStop() {} }),
    createLinearGradient: () => ({ addColorStop() {} }),
    createPattern: () => null,
    fillText() {},
    strokeText() {},
    measureText: () => ({ width: 0 }),
    drawImage() {},
    isPointInPath: () => false,
  };
  return ctx;
}
const CTX = makeCtx();

/**
 * Grava um quadro do desenho do bicho (o `parts(cam).paint` do 2.5D) e devolve as peças: { items, miss, foot, size }.
 * `items`: volumes ('vol'), braços ('limb'), polígonos ('poly'), elipses ('ell'), riscos ('line'), tubos com contorno
 * ('tube') e anéis ('ring'); os detalhes com `owner` = o lugar, na lista, do volume onde foram pintados.
 * `view`: de onde a câmera do jogo olha (o `toCamera` dela, unitário, para a câmera); sem ele, olhando a cara do bicho.
 * `old`: um quadro desta função que quem chama não usa mais (o de antes, do mesmo bicho): as listas dele são
 * reaproveitadas e ele passa a ser o novo. Sem ele, um quadro novo.
 * Nada do bicho muda (a pose só é lida; o `__parts` que o view3d guarda para a sombra no fogo fica o de antes).
 */
export function captureCreature(PD, c, view = null, old = null) {
  installCapture(PD);
  const cam = captureCam(PD);
  const keep = c.__parts;
  const hadRig = Object.prototype.hasOwnProperty.call(c, '_rig');
  const ownRig = c._rig;
  const frame = old instanceof Frame ? old : new Frame();
  frame.items.length = 0;
  frame.nq = 0;
  TAPE.n = 0;
  TAPE.HEAD.fill(-1);
  CAP.on = true;
  CAP.cam = cam;
  CAP.frame = frame;
  CAP.volFrom = 0;
  CAP.pending = 0;
  CAP.owner = -1;
  CAP.miss = 0;
  CAP.group = -1;
  aim(cam, cam.__rest);
  // (a mão da colher é a que a câmera de sempre escolhe; com a câmera girada para o outro lado, o 2.5D poria a colher
  // na outra mão, e o braço que ele pinta atrás do tronco — o de lá — fica do lado de cá: `backRef`, o ombro dele)
  let otherHand = false, backRef = null;
  if (typeof ownRig === 'function') {
    c._rig = function (cm) {
      if (cm !== cam) return ownRig.call(this, cm);
      cam.__rig(true);
      let R;
      try {
        R = ownRig.call(this, cm);
      } finally {
        cam.__rig(false);
      }
      aim(cam, viewDir(view) || faceDir(R, this));
      otherHand = sideFlipped(R, CAP.V);
      backRef = R && Array.isArray(R.sh) ? R.sh[1] : null;
      return R;
    };
  }
  let groups = null, paints = null, wrapped = null;
  // (a ordem das partes: o 2.5D a faz sempre da câmera de sempre; a gravação a troca, enquanto pinta, pela mesma conta
  // feita da câmera que grava. Assim, girada, quem fica na frente de quem é o do 2.5D desenhado daqui, e o empurrão das
  // peças soltas vale entre as partes também. Sem a troca, de outro bicho ou do `PD.creatures` congelado, a ordem só vale
  // perto da câmera de sempre)
  const lib = PD.creatures;
  const ownOrder = lib && typeof lib.byDepth === 'function' ? lib.byDepth : null;
  let ordered = false, swapped = false;
  try {
    const parts = c.parts(cam);
    if (parts && typeof parts.paint === 'function') {
      // (cada parte marca as peças dela: a base da peça solta é da mesma parte, e sem a ordem das partes para esta câmera
      // o empurrão só confia na ordem dentro da mesma parte. O `paint` de cada uma volta a ser o dela no fim)
      groups = Array.isArray(parts.groups) ? parts.groups : null;
      if (groups) {
        paints = groups.map((g) => (g && typeof g.paint === 'function' ? g.paint : null));
        wrapped = groups.map(() => false);
        groups.forEach((g, i) => {
          const own = paints[i];
          if (!own) return;
          const mine = function () {
            const prev = CAP.group;
            CAP.group = i;
            try {
              return own.apply(this, arguments);
            } finally {
              CAP.group = prev;
            }
          };
          // (a parte que não aceita a troca, congelada ou só de leitura, pinta como está e fica sem parte: -1)
          try {
            g.paint = mine;
          } catch (e) {
            return;
          }
          wrapped[i] = g.paint === mine;
        });
      }
      if (ownOrder) {
        const mine = function (cm, gs) {
          const o = cm === cam && CAP.on ? orderFrom(PD, cm, gs, CAP.V) : null;
          if (!o) return ownOrder.apply(this, arguments);
          ordered = true;
          return o;
        };
        try {
          lib.byDepth = mine;
        } catch (e) {
          // (congelado: fica a ordem do 2.5D)
        }
        swapped = lib.byDepth === mine;
      }
      parts.paint(CTX.reset(), 0);
    }
  } finally {
    // (primeiro a gravação desligada e o `_rig` de volta: dê o que der ao devolver as partes, o 2.5D volta a pintar)
    CAP.group = -1;
    CAP.on = false;
    if (hadRig) c._rig = ownRig;
    else delete c._rig;
    if (swapped) {
      try {
        lib.byDepth = ownOrder;
      } catch (e) {
        // (não volta: a troca só vale com a gravação ligada; desligada, chama a do 2.5D)
      }
    }
    c.__parts = keep;
    CAP.frame = null;
    CAP.pending = 0;
    CAP.owner = -1;
    if (groups) groups.forEach((g, i) => {
      if (!wrapped[i]) return;
      try {
        g.paint = paints[i];
      } catch (e) {
        // (não volta: a troca só marca a parte com a gravação ligada; desligada, pinta igual)
      }
    });
  }
  // (a parte do braço de lá, pelo ombro dele: só quando a colher ficou na mão do outro lado. Se ela não aceitou a troca
  // do desenho, as peças dela ficaram sem parte (-1) e não se sabe quais são: a ordem entre as partes deixa de valer, e
  // o braço é teto como os outros volumes — a franja atravessava o braço da frente, na verificação da revisão final)
  const nearAt = otherHand && backRef && groups ? groups.findIndex((g) => g && g.ref === backRef) : -1;
  const nearLost = nearAt >= 0 && !(wrapped && wrapped[nearAt]);
  frame.miss = CAP.miss;
  frame.foot.x = c.pos.x;
  frame.foot.y = c.pos.y;
  frame.foot.z = c.groundZ || 0;
  frame.size = Number.isFinite(c.size) && c.size > 0 ? c.size : 1;
  frame.view = CAP.V;
  // (a ordem das partes diz quem fica na frente: pela câmera que grava, com a troca; sem ela, só perto da de sempre; e
  // nunca com o braço de lá do lado de cá sem parte)
  frame.restOrder = !nearLost && (ordered || (!!CAP.V && CAP.V.x * cam.__rest.x + CAP.V.y * cam.__rest.y + CAP.V.z * cam.__rest.z > 0.9999));
  frame.nearPart = nearLost ? -1 : nearAt;
  return frame;
}

/**
 * A mão da colher ficou do outro lado? O 2.5D a põe na mão do lado da câmera (o sinal de `s`, o lado do bicho, pela
 * câmera: `side`); a gravação a deixa na que a câmera de sempre escolhe, e a câmera que grava pode estar do outro lado.
 * Sem `s` e `side` (outro bicho), nunca.
 */
function sideFlipped(R, V) {
  if (!R || !R.s || !V || (R.side !== 1 && R.side !== -1)) return false;
  const d = R.s.x * V.x + R.s.y * V.y + (R.s.z || 0) * V.z;
  return Number.isFinite(d) && (d > 0 ? 1 : -1) !== R.side;
}

/** Quantas peças de cada tipo (para os testes e o medidor). */
export function summarize(frame) {
  const n = {};
  for (const it of frame.items) {
    const k = it.owner >= 0 ? `${it.kind}@` : it.kind;
    n[k] = (n[k] || 0) + 1;
  }
  return n;
}

// ---------------------------------------------------------------- a malha
// (tudo aqui em coordenadas do three: X leste, Y cima, Z sul — o ponto do jogo (x, y, z) vira (x, z, y))
//
// As contas são em números soltos e em listas que ficam de um quadro para o outro, sem criar um objeto por ponto ou por
// vetor no meio do caminho: a montagem roda a cada quadro, e isso era 1,3 MB de lixo e metade do tempo dela (26/12).

/** Os pontos da peça que está sendo montada, de 3 em 3. */
let PT = new Float64Array(3 * 512);
/** Leva os pontos da peça `it` para PT: quantos são. */
function loadPts(it) {
  const L = it.kind === 'vol' ? it.frame.P : it.frame.Q, n = it.np * 3;
  if (n > PT.length) PT = new Float64Array(n * 2);
  const T = PT;
  for (let i = 0, a = it.at * 3; i < n; i += 3, a += 3) {
    T[i] = L[a];
    T[i + 1] = L[a + 2];
    T[i + 2] = L[a + 1];
  }
  return it.np;
}
/** O cosseno e o seno de cada um dos `n` lados de um círculo. */
const CIRCLES = new Map();
function circle(n) {
  let c = CIRCLES.get(n);
  if (!c) {
    c = { cos: new Float64Array(n), sin: new Float64Array(n) };
    for (let k = 0; k < n; k++) {
      c.cos[k] = Math.cos((k / n) * TAU);
      c.sin[k] = Math.sin((k / n) * TAU);
    }
    CIRCLES.set(n, c);
  }
  return c;
}
/** Um vetor (3 números) perpendicular ao unitário (tx, ty, tz), unitário, em `R`. */
function perp(tx, ty, tz, R) {
  if (Math.abs(ty) < 0.9) unit(-tz, 0, tx, R);
  else unit(0, tz, -ty, R);
}
/** (x, y, z) com comprimento 1, em `R`; false (e R = para cima) se não tem comprimento. */
function unit(x, y, z, R) {
  const l = hyp3(x, y, z);
  if (l > 1e-9) {
    R[0] = x / l;
    R[1] = y / l;
    R[2] = z / l;
    return true;
  }
  R[0] = 0;
  R[1] = 1;
  R[2] = 0;
  return false;
}

/** Esfera de raio 1 com índice (pontos sem repetir), para os elipsoides: nível 0 = 12 pontos, 1 = 42, 2 = 162. */
function unitSphere(detail) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const a = g.getAttribute('position');
  const ids = new Map();
  const pos = [];
  const index = [];
  for (let i = 0; i < a.count; i++) {
    const x = a.getX(i), y = a.getY(i), z = a.getZ(i);
    const k = `${x.toFixed(4)},${y.toFixed(4)},${z.toFixed(4)}`;
    let id = ids.get(k);
    if (id === undefined) {
      id = pos.length / 3;
      ids.set(k, id);
      const l = hyp3(x, y, z) || 1;
      pos.push(x / l, y / l, z / l);
    }
    index.push(id);
  }
  g.dispose();
  return { pos: Float32Array.from(pos), index: Uint16Array.from(index) };
}
const SPHERES = [unitSphere(0), unitSphere(1), unitSphere(2)];

/**
 * O meio (MID) e o espalhamento dos n pontos de PT: os autovetores da matriz 3×3 dele (Jacobi), um por coluna em EV, e os
 * autovalores na diagonal de EA (em qualquer ordem). DIST: a distância média ao meio e o desvio dela.
 */
const MID = new Float64Array(3), DIST = new Float64Array(2), EA = new Float64Array(9), EV = new Float64Array(9);
function spread(n) {
  const T = PT;
  let cx = 0, cy = 0, cz = 0;
  for (let i = 0; i < n * 3; i += 3) {
    cx += T[i];
    cy += T[i + 1];
    cz += T[i + 2];
  }
  cx /= n;
  cy /= n;
  cz /= n;
  let s = 0, s2 = 0, xx = 0, xy = 0, xz = 0, yy = 0, yz = 0, zz = 0;
  for (let i = 0; i < n * 3; i += 3) {
    const x = T[i] - cx, y = T[i + 1] - cy, z = T[i + 2] - cz;
    const d = hyp3(x, y, z);
    s += d;
    s2 += d * d;
    xx += x * x;
    xy += x * y;
    xz += x * z;
    yy += y * y;
    yz += y * z;
    zz += z * z;
  }
  MID[0] = cx;
  MID[1] = cy;
  MID[2] = cz;
  const mean = s / n;
  DIST[0] = mean;
  DIST[1] = Math.sqrt(Math.max(0, s2 / n - mean * mean));
  const A = EA;
  A[0] = xx;
  A[1] = A[3] = xy;
  A[2] = A[6] = xz;
  A[4] = yy;
  A[5] = A[7] = yz;
  A[8] = zz;
  EV.fill(0);
  EV[0] = EV[4] = EV[8] = 1;
  for (let sweep = 0; sweep < 12; sweep++) {
    if (Math.abs(A[1]) + Math.abs(A[2]) + Math.abs(A[5]) < 1e-10) break;
    jacobi(0, 1);
    jacobi(0, 2);
    jacobi(1, 2);
  }
}
/** Um giro de Jacobi: zera o elemento (p, q) de EA e anda com os vetores (EV). */
function jacobi(p, q) {
  const A = EA, E = EV, pq = A[p * 3 + q];
  if (Math.abs(pq) < 1e-12) return;
  const th = (A[q * 4] - A[p * 4]) / (2 * pq);
  const t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1));
  const c = 1 / Math.sqrt(t * t + 1), s = t * c;
  for (let k = 0; k < 9; k += 3) {
    const a = A[k + p], b = A[k + q];
    A[k + p] = c * a - s * b;
    A[k + q] = s * a + c * b;
  }
  for (let k = 0; k < 3; k++) {
    const a = A[p * 3 + k], b = A[q * 3 + k];
    A[p * 3 + k] = c * a - s * b;
    A[q * 3 + k] = s * a + c * b;
  }
  for (let k = 0; k < 9; k += 3) {
    const a = E[k + p], b = E[k + q];
    E[k + p] = c * a - s * b;
    E[k + q] = s * a + c * b;
  }
}

/**
 * Nuvem redonda (a bola do coque, os calombos dos olhos) ou pequena (a mão, os pés): vira elipsoide. Redonda = os pontos
 * à mesma distância do meio E espalhados por igual nas 3 direções (os dois anéis da saia também ficam à mesma distância
 * do meio, mas são um tronco de cone: a 1ª prévia, 23/12, fez dela um ovo). (Se sim, o `spread` dela já está feito.)
 */
function ballLike(n) {
  if (n > 40) return false;
  spread(n);
  if (n <= 16) return true;
  if (!(DIST[0] > 1e-6) || DIST[1] / DIST[0] >= 0.12) return false;
  const lo = Math.min(EA[0], EA[4], EA[8]), hi = Math.max(EA[0], EA[4], EA[8]);
  return hi > 1e-9 && lo / hi > 0.45;
}

/** Os números de quem repete triângulos (Out.kept): as 3 esferas, os tubos (uns milhares) e, daí em diante, os cascos. */
const TUBE_TRIS = 10;
let nextTris = 1 << 20;
/** Uma forma de casco guardada: a nuvem de quando foi feita, os triângulos (os pontos dela) e os pontos que eles usam. */
class Shape {
  constructor(n, tri, used) {
    this.n = n;
    this.ref = PT.slice(0, n * 3);
    this.tri = tri;
    this.used = used;
    /** O giro do último encaixe dela ([w, x, y, z]), se já teve um, e o quadro em que foi usada por último. */
    this.q = new Float64Array([1, 0, 0, 0]);
    this.fitted = false;
    this.t = 0;
    /** O número dos triângulos dela (Out.kept). */
    this.uid = nextTris++;
  }
}
/** O casco 3D dos n pontos de PT, ou null (nuvem achatada demais). */
function buildShape(n) {
  const V = [];
  for (let i = 0; i < n; i++) V.push(new THREE.Vector3(PT[i * 3], PT[i * 3 + 1], PT[i * 3 + 2]));
  let hull;
  try {
    hull = new ConvexHull().setFromPoints(V);
  } catch (e) {
    return null;
  }
  const idx = new Map(V.map((v, i) => [v, i]));
  const tri = [];
  for (const f of hull.faces) {
    let e = f.edge;
    const ring = [];
    do {
      ring.push(idx.get(e.head().point));
      e = e.next;
    } while (e !== f.edge);
    for (let i = 1; i < ring.length - 1; i++) tri.push(ring[0], ring[i], ring[i + 1]);
  }
  if (tri.length < 12 || tri.some((i) => i === undefined)) return null;
  const used = [...new Set(tri)].sort((a, b) => a - b);
  return new Shape(n, Uint16Array.from(tri), Uint16Array.from(used));
}
/**
 * Encaixa a forma `sh` nos pontos de PT (mover e girar): a conta do `rigidFit` do Birim (figura3d.js: a matriz de Horn, a
 * partir do giro do encaixe de antes), direto nas listas. Devolve o maior erro (cm).
 */
function fitShape(sh) {
  const R = sh.ref, T = PT, n = sh.n * 3, q = sh.q;
  let cax = 0, cay = 0, caz = 0, cbx = 0, cby = 0, cbz = 0;
  for (let i = 0; i < n; i += 3) {
    cax += R[i];
    cay += R[i + 1];
    caz += R[i + 2];
    cbx += T[i];
    cby += T[i + 1];
    cbz += T[i + 2];
  }
  cax /= sh.n;
  cay /= sh.n;
  caz /= sh.n;
  cbx /= sh.n;
  cby /= sh.n;
  cbz /= sh.n;
  let Sxx = 0, Sxy = 0, Sxz = 0, Syx = 0, Syy = 0, Syz = 0, Szx = 0, Szy = 0, Szz = 0;
  for (let i = 0; i < n; i += 3) {
    const ax = R[i] - cax, ay = R[i + 1] - cay, az = R[i + 2] - caz;
    const bx = T[i] - cbx, by = T[i + 1] - cby, bz = T[i + 2] - cbz;
    Sxx += ax * bx;
    Sxy += ax * by;
    Sxz += ax * bz;
    Syx += ay * bx;
    Syy += ay * by;
    Syz += ay * bz;
    Szx += az * bx;
    Szy += az * by;
    Szz += az * bz;
  }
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
  let v0 = q[0], v1 = q[1], v2 = q[2], v3 = q[3];
  for (let it = sh.fitted ? 40 : 120; it > 0; it--) {
    const w0 = n00 * v0 + n01 * v1 + n02 * v2 + n03 * v3 + shift * v0;
    const w1 = n01 * v0 + n11 * v1 + n12 * v2 + n13 * v3 + shift * v1;
    const w2 = n02 * v0 + n12 * v1 + n22 * v2 + n23 * v3 + shift * v2;
    const w3 = n03 * v0 + n13 * v1 + n23 * v2 + n33 * v3 + shift * v3;
    const l = Math.sqrt(w0 * w0 + w1 * w1 + w2 * w2 + w3 * w3) || 1;
    const d = Math.abs(w0 / l - v0) + Math.abs(w1 / l - v1) + Math.abs(w2 / l - v2) + Math.abs(w3 / l - v3);
    v0 = w0 / l;
    v1 = w1 / l;
    v2 = w2 / l;
    v3 = w3 / l;
    if (d < 1e-9) break;
  }
  const l = Math.sqrt(v0 * v0 + v1 * v1 + v2 * v2 + v3 * v3) || 1;
  const qw = v0 / l, qx = v1 / l, qy = v2 / l, qz = v3 / l;
  q[0] = qw;
  q[1] = qx;
  q[2] = qy;
  q[3] = qz;
  sh.fitted = true;
  // (o giro como matriz: é o mesmo giro para todos os pontos)
  let tx = 2 * (qy * caz - qz * cay), ty = 2 * (qz * cax - qx * caz), tz = 2 * (qx * cay - qy * cax);
  const mx = cbx - (cax + qw * tx + (qy * tz - qz * ty)), my = cby - (cay + qw * ty + (qz * tx - qx * tz)), mz = cbz - (caz + qw * tz + (qx * ty - qy * tx));
  let e2 = 0;
  for (let i = 0; i < n; i += 3) {
    const x = R[i], y = R[i + 1], z = R[i + 2];
    tx = 2 * (qy * z - qz * y);
    ty = 2 * (qz * x - qx * z);
    tz = 2 * (qx * y - qy * x);
    const ex = x + qw * tx + (qy * tz - qz * ty) + mx - T[i];
    const ey = y + qw * ty + (qz * tx - qx * tz) + my - T[i + 1];
    const ez = z + qw * tz + (qx * ty - qy * tx) + mz - T[i + 2];
    const e = ex * ex + ey * ey + ez * ez;
    if (e > e2) e2 = e;
  }
  return Math.sqrt(e2);
}

/**
 * A boca do caldeirão (Bicho3D.update, `pull`): os pontos dentro dela (e um pouco além da borda, diminuindo) que estão
 * atrás do quadro dele vão pela linha de visão (`view`: unitário, para a câmera; coordenadas do jogo) até ficar na frente.
 * `P` em coordenadas do three. Devolve quantos pontos mudaram.
 */
function pullInside(P, nv, pull, view) {
  const hl = hyp2(view.x, view.y);
  if (!(hl > 0.05) || !(pull.r > 0)) return 0;
  const nx = view.x / hl, ny = view.y / hl;
  const r0 = pull.r - 5, r1 = pull.r + 15, F = pull.front;
  // o mais fundo de dentro da boca
  let lo = Infinity;
  for (let i = 0; i < nv * 3; i += 3) {
    // (three: x = x do jogo, z = y do jogo, y = altura)
    const dx = P[i] - pull.x, dy = P[i + 2] - pull.y;
    if (dx * dx + dy * dy >= r0 * r0) continue;
    const adv = dx * nx + dy * ny;
    if (adv < lo) lo = adv;
  }
  if (!(lo < F)) return 0;
  // o que está atrás da frente F vai para uma fatia logo na frente dela, apertado e na mesma ordem (o de trás continua
  // atrás); o que já estava na frente anda a espessura da fatia. A revisão de 23/12 achou tudo achatado no mesmo plano F:
  // o focinho, o queixo, a mão e a colher brigando na profundidade, piscando enquanto ela mexe. Empurrar tudo pelo que
  // falta ao mais fundo traria as costas dela para a frente do próprio corpo
  const range = F - lo;
  const c = Math.min(1, Math.max(PULL_MIN_SCALE, PULL_SPREAD / range));
  let n = 0;
  for (let i = 0; i < nv * 3; i += 3) {
    const dx = P[i] - pull.x, dy = P[i + 2] - pull.y;
    const d = hyp2(dx, dy);
    if (d >= r1) continue;
    const adv = dx * nx + dy * ny;
    const goal = adv < F ? F + c * (adv - lo) : adv + c * range;
    const k = d <= r0 ? 1 : 1 - (d - r0) / (r1 - r0);
    const w = k * k * (3 - 2 * k);
    const t = ((goal - adv) * w) / hl;
    if (!(t > 0)) continue;
    P[i] += view.x * t;
    P[i + 1] += view.z * t;
    P[i + 2] += view.y * t;
    n++;
  }
  return n;
}

/**
 * O quanto a malha avança, no chão, para o lado da câmera a partir do pé (cm, o maior de todos os vértices). Um quadro em
 * pé empurrado `push` cm pela linha de visão fica a `push · cosP` cm na horizontal, e passa na frente de um ponto só se
 * o ponto avança menos que isso (de qualquer altura: a câmera é ortográfica). O view3d põe o quadro do que o 2.5D pinta
 * por cima do bicho (as notas da cantiga, as faíscas do desmaio) logo na frente (`_updateBoards`).
 */
function frontOf(P, nv, foot, view) {
  const hl = hyp2(view.x, view.y);
  if (!(hl > 0.05)) return 0;
  const nx = view.x / hl, ny = view.y / hl, fx = foot.x, fy = foot.y;
  let m = 0;
  for (let i = 0; i < nv * 3; i += 3) {
    // (three: x = x do jogo, z = y do jogo)
    const a = (P[i] - fx) * nx + (P[i + 2] - fy) * ny;
    if (a > m) m = a;
  }
  return m;
}

/** O meio dos pontos `used` de PT (dentro do casco deles), em `R`. */
function meanOf(used, R) {
  const T = PT, m = used.length || 1;
  let sx = 0, sy = 0, sz = 0;
  for (let i = 0; i < used.length; i++) {
    const k = used[i] * 3;
    sx += T[k];
    sy += T[k + 1];
    sz += T[k + 2];
  }
  R[0] = sx / m;
  R[1] = sy / m;
  R[2] = sz / m;
}

/**
 * As faces do avesso de uma triangulação reaproveitada nos pontos de agora (PT; o meio `c0` do lado de fora do plano
 * dela, por mais de 0,5 mm; num casco certo, ele fica dentro de todas): null se nenhuma.
 */
function flippedFaces(tri, c0) {
  const T = PT, cx = c0[0], cy = c0[1], cz = c0[2];
  let flip = null;
  for (let k = 0; k < tri.length; k += 3) {
    const a = tri[k] * 3, b = tri[k + 1] * 3, c = tri[k + 2] * 3;
    const ax = T[a], ay = T[a + 1], az = T[a + 2];
    const abx = T[b] - ax, aby = T[b + 1] - ay, abz = T[b + 2] - az;
    const acx = T[c] - ax, acy = T[c + 1] - ay, acz = T[c + 2] - az;
    const fx = aby * acz - abz * acy, fy = abz * acx - abx * acz, fz = abx * acy - aby * acx;
    const fl = hyp3(fx, fy, fz);
    if (fl < 1e-9) continue;
    if ((fx * (ax - cx) + fy * (ay - cy) + fz * (az - cz)) / fl < -0.05) (flip || (flip = new Uint8Array(tri.length / 3)))[k / 3] = 1;
  }
  return flip;
}
const arc = (x) => Math.acos(x < -1 ? -1 : x > 1 ? 1 : x);

/** Marca os `n` primeiros números do atributo para subir para a placa. */
function mark(a, n) {
  a.clearUpdateRanges();
  a.addUpdateRange(0, n);
  a.needsUpdate = true;
}

/** Copia os `n` primeiros números de `src` para o atributo e marca para subir. */
function send(a, src, n) {
  a.array.set(src.subarray(0, n));
  mark(a, n);
}

/**
 * Os vértices e triângulos de um quadro, em listas que crescem (copiadas para a placa no fim): o lugar (P), a normal, já
 * com o comprimento do contorno (N), os 3 tons (CB, CS, CL) e os triângulos (I). Dos pontos das peças que se cobrem
 * (não dos adesivos), também o lugar na tela (A, B) e a fundura pela linha de visão (D): Bicho3D._measure.
 *
 * As cores e os triângulos quase sempre repetem os do quadro de antes, que continuam nas listas: cada trecho (as peças vêm
 * em ordem, uma encostada na outra) só é escrito se mudou — de lugar, de tom, de forma (`paint`, `kept`). Se nada mudou,
 * também não sobem para a placa (`colorsOld`, `trisOld`).
 */
class Out {
  constructor() {
    this.n = 0;
    this.ni = 0;
    /** Os trechos de cor (onde começa, onde acaba, os tons) e os de triângulos (onde começa, o 1º ponto, o quê, quantos). */
    this.hue = [];
    this.hues = 0;
    this.huesWere = 0;
    this.run = new Int32Array(4 * 256);
    this.runs = 0;
    this.runsWere = 0;
    /** As listas são as que a placa já tem? */
    this.colorsOld = false;
    this.trisOld = false;
    this.done = false;
    this.capV = 0;
    this.capI = 0;
    this._grow(4096, 12288);
  }
  _grow(cv, ci) {
    const old = this.P ? { ...this } : null;
    this.P = new Float32Array(cv * 3);
    this.N = new Float32Array(cv * 3);
    this.CB = new Uint8Array(cv * 3);
    this.CS = new Uint8Array(cv * 3);
    this.CL = new Uint8Array(cv * 3);
    this.A = new Float64Array(cv);
    this.B = new Float64Array(cv);
    this.D = new Float64Array(cv);
    this.I = new Uint32Array(ci);
    if (old) for (const k of ['P', 'N', 'CB', 'CS', 'CL', 'A', 'B', 'D', 'I']) this[k].set(old[k]);
    this.capV = cv;
    this.capI = ci;
  }
  /** Começa um quadro. (Se o de antes parou no meio, com erro, os trechos dele não valem.) */
  reset() {
    this.n = 0;
    this.ni = 0;
    this.huesWere = this.done ? this.hues : 0;
    this.runsWere = this.done ? this.runs : 0;
    this.hues = this.runs = 0;
    this.done = false;
  }
  /** Garante lugar para mais `nv` pontos e `nt` triângulos (antes de escrever direto nas listas). */
  room(nv, nt) {
    const cv = this.n + nv, ci = this.ni + nt * 3;
    if (cv > this.capV || ci > this.capI) this._grow(Math.max(this.capV, cv > this.capV ? cv * 2 : 0), Math.max(this.capI, ci > this.capI ? ci * 2 : 0));
  }
  /** Os pontos de `from` em diante, com os 3 tons `t` (9 bytes: a lista de cada tom é sempre a mesma, `tones`). */
  paint(from, t) {
    const i = this.hues++, h = this.hue[i] || (this.hue[i] = { from: 0, to: 0, t: null });
    if (i < this.huesWere && h.from === from && h.to === this.n && h.t === t) return;
    h.from = from;
    h.to = this.n;
    h.t = t;
    this.colorsOld = false;
    const { CB, CS, CL } = this, end = this.n * 3;
    const b0 = t[0], b1 = t[1], b2 = t[2], s0 = t[3], s1 = t[4], s2 = t[5], l0 = t[6], l1 = t[7], l2 = t[8];
    for (let o = from * 3; o < end; o += 3) {
      CB[o] = b0;
      CB[o + 1] = b1;
      CB[o + 2] = b2;
      CS[o] = s0;
      CS[o + 1] = s1;
      CS[o + 2] = s2;
      CL[o] = l0;
      CL[o + 1] = l1;
      CL[o + 2] = l2;
    }
  }
  /**
   * Os próximos `n` índices, a partir do ponto `first`, são os mesmos do quadro de antes? (`what`: que triângulos são, um
   * número só deles; 0: nunca são.) Se sim, já ficam valendo; se não, quem chama escreve.
   */
  kept(what, first, n) {
    const k = this.runs++ * 4;
    if (k + 4 > this.run.length) this.run = room(this.run, k + 4);
    const R = this.run;
    if (what && k < this.runsWere * 4 && R[k] === this.ni && R[k + 1] === first && R[k + 2] === what && R[k + 3] === n) {
      this.ni += n;
      return true;
    }
    R[k] = this.ni;
    R[k + 1] = first;
    R[k + 2] = what;
    R[k + 3] = n;
    if (what) this.trisOld = false;
    return false;
  }
  /** Um triângulo (o lugar já garantido). */
  tri(a, b, c) {
    const I = this.I, k = this.ni;
    if (I[k] !== a || I[k + 1] !== b || I[k + 2] !== c) {
      I[k] = a;
      I[k + 1] = b;
      I[k + 2] = c;
      this.trisOld = false;
    }
    this.ni = k + 3;
  }
  /** O triângulo de um adesivo (−1: um ponto dele não achou a casca), com a frente para o lado da normal lisa do 1º ponto. */
  facing(a, b, c) {
    if (a < 0 || b < 0 || c < 0) return;
    const P = this.P, N = this.N, i = a * 3, j = b * 3, k = c * 3;
    const ax = P[i], ay = P[i + 1], az = P[i + 2];
    const ux = P[j] - ax, uy = P[j + 1] - ay, uz = P[j + 2] - az;
    const vx = P[k] - ax, vy = P[k + 1] - ay, vz = P[k + 2] - az;
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    if (cx * N[i] + cy * N[i + 1] + cz * N[i + 2] >= 0) this.tri(a, b, c);
    else this.tri(a, c, b);
  }
}

/** Um pedaço da malha: um volume, um braço ou uma peça solta (reaproveitados de um quadro para o outro). */
class Piece {
  constructor() {
    /** O lugar da peça no quadro, se é solta, e os pontos e os índices dela na malha (de vS a vE, de iS a iE). */
    this.id = 0;
    this.free = false;
    this.vS = this.vE = this.iS = this.iE = 0;
    /** O elipsoide dela (`E`), se é um: o meio, os 3 eixos unitários e os 3 raios. */
    this.ell = null;
    this.E = new Float64Array(15);
    /** Os pontos dela mais para a câmera e mais para trás, pela linha de visão, e até onde a base a deixou ir. */
    this.hi = 0;
    this.lo = 0;
    this.top = -Infinity;
    // do volume e do braço (os donos dos adesivos): os tons, um ponto de dentro, quantos adesivos já tem, a cor do último
    // que cobre tudo e as últimas faces achadas pela reta que sai do meio
    this.lt = null;
    this.c0 = new Float64Array(3);
    this.layer = 0;
    this.last = null;
    this.hint = new Int32Array(4);
    this.hints = 0;
    /** Os planos dos triângulos (a normal e a distância de c0): `_planes`. */
    this.planes = new Float32Array(0);
    this.planesOn = false;
    /** A grade na tela das faces viradas para a câmera: `_frontGrid`. */
    this.gridOn = false;
    this.gx = this.gy = this.gw = this.gh = 0;
    this.head = null;
    this.links = new Int32Array(0);
    this.edges = new Float64Array(0);
  }
  /** De novo, para o quadro de agora: a peça `id`, que começa no fim da malha. */
  begin(id, free, out) {
    this.id = id;
    this.free = free;
    this.vS = this.vE = out.n;
    this.iS = this.iE = out.ni;
    this.ell = null;
    this.hi = -Infinity;
    this.lo = Infinity;
    this.top = -Infinity;
    this.lt = null;
    this.layer = 0;
    this.last = null;
    this.hints = 0;
    this.planesOn = this.gridOn = false;
    return this;
  }
  end(out) {
    this.vE = out.n;
    this.iE = out.ni;
  }
}

/** O que cada peça é, em número, para as contas de quem cobre quem: 1 volume, 2 braço, 3 elipse, 4 o resto. */
const KIND = { vol: 1, limb: 2, ell: 3, poly: 4, line: 4, tube: 4, ring: 4 };

/**
 * O ponto que está sendo levado até a casca de um volume, e o que se achou: Q = o ponto (0 a 2), o lugar dele na tela (3 e
 * 4), quanto falta pela linha de visão até a casca (5) e o lugar dentro do triângulo furado (6 e 7).
 * H = o furo: o ponto (0 a 2), a normal da face (3 a 5) e a normal lisa, como a do volume (6 a 8).
 */
const Q = new Float64Array(8), H = new Float64Array(9);
/** A câmera de quem gravou, em coordenadas do three: a linha de visão V (para a câmera, 0 a 2) e os eixos da tela (3 a 8). */
const VW = new Float64Array(9);
/** Vetores de rascunho. */
const R1 = new Float64Array(3), R2 = new Float64Array(3), R3 = new Float64Array(3);

/**
 * O furo da reta que sai do meio do elipsoide `E` (Piece.E) na direção (dx, dy, dz) unitária, e a normal ali, em H (a
 * conta exata: a malha de esfera fica por dentro dela, rente nos pontos). false: sem furo.
 */
function snapEllipsoid(E, dx, dy, dz) {
  const lu = E[12], lv = E[13], lw = E[14];
  const a = (dx * E[3] + dy * E[4] + dz * E[5]) / lu;
  const b = (dx * E[6] + dy * E[7] + dz * E[8]) / lv;
  const g = (dx * E[9] + dy * E[10] + dz * E[11]) / lw;
  const q = a * a + b * b + g * g;
  if (!(q > 1e-12)) return false;
  const t = 1 / Math.sqrt(q);
  H[0] = E[0] + dx * t;
  H[1] = E[1] + dy * t;
  H[2] = E[2] + dz * t;
  ellNormal(E, a / lu, b / lv, g / lw);
  return true;
}
/** A normal do elipsoide `E` (as somas dos eixos dele, `a`, `b` e `g`), em H: a da face e a lisa são a mesma. */
function ellNormal(E, a, b, g) {
  unit(E[3] * a + E[6] * b + E[9] * g, E[4] * a + E[7] * b + E[10] * g, E[5] * a + E[8] * b + E[11] * g, R1);
  H[3] = H[6] = R1[0];
  H[4] = H[7] = R1[1];
  H[5] = H[8] = R1[2];
}

/**
 * A linha de visão que passa pelo ponto Q no elipsoide `E`: a distância até o furo da frente em Q[5], ou false (passa
 * fora). Com `full`, também o ponto e a normal, em H.
 */
function lineEllipsoid(E, full) {
  const V0 = VW[0], V1 = VW[1], V2 = VW[2], lu = E[12], lv = E[13], lw = E[14];
  const px = Q[0] - E[0], py = Q[1] - E[1], pz = Q[2] - E[2];
  const pa = (px * E[3] + py * E[4] + pz * E[5]) / lu, va = (V0 * E[3] + V1 * E[4] + V2 * E[5]) / lu;
  const pb = (px * E[6] + py * E[7] + pz * E[8]) / lv, vb = (V0 * E[6] + V1 * E[7] + V2 * E[8]) / lv;
  const pg = (px * E[9] + py * E[10] + pz * E[11]) / lw, vg = (V0 * E[9] + V1 * E[10] + V2 * E[11]) / lw;
  const A = va * va + vb * vb + vg * vg, B = 2 * (pa * va + pb * vb + pg * vg), C = pa * pa + pb * pb + pg * pg - 1;
  const disc = B * B - 4 * A * C;
  if (!(A > 1e-12) || !(disc >= 0)) return false;
  const s = (-B + Math.sqrt(disc)) / (2 * A);
  Q[5] = s;
  if (!full) return true;
  H[0] = Q[0] + V0 * s;
  H[1] = Q[1] + V1 * s;
  H[2] = Q[2] + V2 * s;
  ellNormal(E, (pa + va * s) / lu, (pb + vb * s) / lv, (pg + vg * s) / lw);
  return true;
}

/**
 * Os pontos de uma fita na casca, enquanto ela é cortada (`_ribbon`): de cada um, o ponto antes da casca, o da casca, a
 * normal da face e a lisa (12 números); RIB: a ordem deles na fita (−1: um que não achou a casca).
 */
let NODES = new Float64Array(12 * 512), RIB = new Int32Array(1024);
let nodesN = 0, ribN = 0;
/** Guarda o ponto Q e o furo H dele: o número dele. */
function saveNode() {
  const k = nodesN * 12, D = NODES;
  D[k] = Q[0];
  D[k + 1] = Q[1];
  D[k + 2] = Q[2];
  for (let i = 0; i < 9; i++) D[k + 3 + i] = H[i];
  return nodesN++;
}
/** Os números dos pontos de um triângulo de polígono colado (POLY_K_MAX pedaços por lado) e os dos anéis de uma elipse. */
const GRID_IDS = new Int32Array(((POLY_K_MAX + 1) * (POLY_K_MAX + 2)) / 2), RING_IDS = [new Int32Array(12), new Int32Array(12)];
/** Do casco: a soma das normais em cada ponto e o lugar dele na malha. */
let SUM_N = new Float32Array(3 * 512), PLACE = new Int32Array(512);

/**
 * A Cuca (ou outro bicho pintado do 2.5D) em 3D, numa malha só: `update(frame, inkW)` recebe o quadro gravado
 * (captureCreature) e a largura do contorno do Birim (cm), e monta tudo na pose de agora. `mats` = { toon, ink }
 * (mergedMaterials, os mesmos do Birim).
 */
export class Bicho3D {
  constructor(mats) {
    this.group = new THREE.Group();
    this.mats = mats;
    this.out = new Out();
    /** Os volumes guardados entre os quadros (as formas de casco de cada um). */
    this.slots = [];
    this.frameN = 0;
    this.capV = 0;
    this.capI = 0;
    this.verts = 0;
    this.tris = 0;
    /** Quantos cascos foram refeitos (o total; para conferir: parada, quase nenhum). */
    this.rebuilds = 0;
    this.lastRebuilds = 0;
    /** Quantos pontos do último quadro foram puxados para a frente do quadro do caldeirão (`pull`). */
    this.pulled = 0;
    this.front = 0;
    /** Quantas peças soltas do último quadro foram para a frente de quem está embaixo delas (a ordem da pintura). */
    this.overPushed = 0;
    this.uploads = 0;
    /** O último quadro gravado, para quem grava reaproveitar no próximo (captureCreature, `old`; a malha não o usa mais). */
    this.frame = null;
    /** Os volumes e os braços do quadro (o lugar deles na lista de peças → o pedaço da malha). */
    this.owners = new Map();
    /** Os pedaços já criados e quantos valem neste quadro. */
    this._pool = [];
    this._pieces = 0;
    /** De cada peça do quadro, na ordem da pintura: o pedaço dela (null: um adesivo), a parte, o tipo e a caixa na tela. */
    this._recs = [];
    this._grp = new Int32Array(0);
    this._kind = new Uint8Array(0);
    this._box = new Float64Array(0);
    /** Do volume: o guardado dele de antes (`_matchSlots`). */
    this._slotOf = [];
    this._cands = [];
    this._caps = [];
    this._items = null;
    this._seen = false;
    this._trust = false;
    this._near = -1;
    this._inkW = 0.88;
    this._tol = 0;
    /** O pedaço que está sendo montado. */
    this._cur = null;
    const empty = new THREE.BufferGeometry();
    this.mesh = new THREE.Mesh(empty, mats.toon);
    this.inkMesh = new THREE.Mesh(empty, mats.ink);
    for (const m of [this.mesh, this.inkMesh]) {
      m.frustumCulled = false;
      m.matrixAutoUpdate = false;
      m.layers.set(FIG_LAYER);
      this.group.add(m);
    }
  }

  /**
   * `pull` (opcional): a boca do caldeirão { x, y, r (cm, do jogo), front (cm: até onde, a partir do meio dele para o
   * lado da câmera, vai o quadro em pé do caldeirão) }. O que do bicho fica dentro da boca e atrás do quadro (a colher no
   * caldo, a mão por cima) é puxado pela linha de visão até a frente do quadro: só a profundidade muda (a câmera é
   * ortográfica, o desenho não sai do lugar). Assim fica por cima do caldeirão, como no 2.5D.
   */
  update(frame, inkW = 0.88, pull = null) {
    this.frameN++;
    const out = this.out, items = frame.items, n = items.length;
    out.reset();
    this.owners.clear();
    this._pieces = 0;
    this._budget = REBUILDS_PER_FRAME;
    const before = this.rebuilds;
    this._inkW = inkW > 0 ? inkW : 0.88;
    this._setView(frame.view);
    this.overPushed = 0;
    // (a parte de cada peça e se a ordem da pintura vale entre as partes; sem ela, só dentro da mesma parte)
    this._trust = frame.restOrder === true;
    this._near = frame.nearPart;
    this._items = items;
    if (n > this._grp.length) {
      this._grp = new Int32Array(n * 2);
      this._kind = new Uint8Array(n * 2);
      this._box = new Float64Array(n * 8);
    }
    const recs = this._recs, box = this._box;
    while (recs.length < n) recs.push(null);
    for (let k = 0; k < n; k++) {
      recs[k] = null;
      this._grp[k] = items[k].group;
      this._kind[k] = KIND[items[k].kind];
      // (sem pedaço ainda: uma caixa vazia, que não encosta em nada)
      box[k * 4] = box[k * 4 + 1] = Infinity;
      box[k * 4 + 2] = box[k * 4 + 3] = -Infinity;
    }
    this._matchSlots(items);
    // primeiro os volumes e os braços (os donos dos detalhes), depois o resto; cada peça no lugar dela na ordem da pintura
    // (para a peça solta saber quem foi pintado antes, embaixo dela)
    for (let k = 0; k < n; k++) {
      const it = items[k], limb = it.kind === 'limb';
      if (!limb && it.kind !== 'vol') continue;
      const o = this._piece(k, false);
      this.owners.set(k, o);
      if (limb) this._limb(it, o);
      else this._volume(it, o);
      o.end(out);
      this._measure(o, true);
    }
    // a mão pintada na ponta do braço fica na frente dele, como no 2.5D (o casco do braço a cobria)
    if (this._seen) for (let k = 0; k < n; k++) if (items[k].kind === 'vol') this._overPaint(k, recs[k], true);
    for (let k = 0; k < n; k++) {
      const it = items[k];
      if (it.kind === 'vol' || it.kind === 'limb') continue;
      const o = it.owner >= 0 && it.kind !== 'tube' ? this.owners.get(it.owner) : null;
      if (o) {
        this._decal(o, it);
        continue;
      }
      const r = this._piece(k, true);
      if (it.kind === 'tube') this._tube(it);
      else this._free(it);
      r.end(out);
      this._measure(r, true);
      if (it.kind !== 'tube' && this._seen) this._overPaint(k, r, false);
    }
    this.lastRebuilds = this.rebuilds - before;
    this._items = null;
    this._flush(frame, pull);
  }

  /** Um pedaço novo para a peça `k` (os de antes, reaproveitados), que passa a ser o que está sendo montado. */
  _piece(k, free) {
    const i = this._pieces++;
    const r = this._pool[i] || (this._pool[i] = new Piece());
    this._cur = this._recs[k] = r.begin(k, free, this.out);
    return r;
  }

  /** Cada volume do quadro acha o seu de antes: o mesmo tom e o mesmo número de pontos, o mais perto. */
  _matchSlots(items) {
    const slots = this.slots, slotOf = this._slotOf;
    for (let i = 0; i < slots.length; i++) slots[i].taken = false;
    while (slotOf.length < items.length) slotOf.push(null);
    for (let k = 0; k < items.length; k++) {
      const it = items[k];
      slotOf[k] = null;
      if (it.kind !== 'vol') continue;
      const n = it.np, base = it.look ? it.look.base : undefined, P = it.frame.P;
      let cx = 0, cy = 0, cz = 0;
      for (let i = it.at * 3; i < (it.at + n) * 3; i += 3) {
        cx += P[i];
        cy += P[i + 1];
        cz += P[i + 2];
      }
      cx /= n;
      cy /= n;
      cz /= n;
      let best = null, bd = 80 * 80;
      for (let i = 0; i < slots.length; i++) {
        const s = slots[i];
        if (s.taken || s.n !== n || s.base !== base) continue;
        const dx = s.x - cx, dy = s.y - cy, dz = s.z - cz, d = dx * dx + dy * dy + dz * dz;
        if (d < bd) {
          bd = d;
          best = s;
        }
      }
      if (!best) {
        best = { base, n, shapes: [], last: null, x: cx, y: cy, z: cz, age: 0, taken: false };
        slots.push(best);
      }
      best.taken = true;
      best.x = cx;
      best.y = cy;
      best.z = cz;
      best.age = 0;
      slotOf[k] = best;
    }
    let kept = 0;
    for (let i = 0; i < slots.length; i++) if (slots[i].taken || ++slots[i].age < 120) slots[kept++] = slots[i];
    slots.length = kept;
  }

  _volume(it, o) {
    o.lt = lookTones(it.look);
    const n = loadPts(it);
    const ball = n < 4 || ballLike(n);
    if (!ball && this._hull(this._slotOf[it.id], n, o)) return;
    if (!ball || n < 4) spread(n);
    this._ellipsoidFit(n, o);
  }

  /** O casco da nuvem (os n pontos de PT): a forma guardada mais parecida (movida para os pontos de agora) ou uma nova. */
  _hull(slot, n, o) {
    let best = null, be = Infinity;
    // (a forma do quadro anterior primeiro: quase sempre serve, e aí nem olha as outras)
    const prev = slot.last && slot.last.n === n ? slot.last : null;
    if (prev) {
      be = fitShape(prev);
      best = prev;
    }
    if (be > VOL_TOL) {
      for (const sh of slot.shapes) {
        if (sh.n !== n || sh === prev) continue;
        const err = fitShape(sh);
        if (err < be) {
          be = err;
          best = sh;
        }
      }
    }
    let fresh = null;
    if (!best || (be > VOL_TOL && this._budget > 0)) {
      const sh = this._rebuild(slot, n);
      if (sh) best = fresh = sh;
    }
    if (!best) return false;
    meanOf(best.used, o.c0);
    // a forma reaproveitada nos pontos de agora: uma fatia fina vira do avesso com um ponto andando menos que o erro médio
    // do encaixe (a revisão de 23/12 achou um risco escuro atravessando o vestido por uns quadros). Refaz; sem orçamento
    // no quadro, desenha a fatia virada para fora
    let flip = best === fresh ? null : flippedFaces(best.tri, o.c0);
    if (flip && this._budget > 0) {
      const sh = this._rebuild(slot, n);
      if (sh) {
        best = fresh = sh;
        flip = null;
        meanOf(best.used, o.c0);
      }
    }
    best.t = this.frameN;
    slot.last = best;
    this._shell(best, flip, n, o.lt.t);
    return true;
  }

  /** Uma forma nova com os n pontos de PT, guardada no lugar da mais velha (null: a nuvem não dá um casco). */
  _rebuild(slot, n) {
    const sh = buildShape(n), shapes = slot.shapes;
    if (!sh) return null;
    this._budget--;
    this.rebuilds++;
    // (a nova já com a idade de agora: a guarda tira a mais velha das outras, não ela. A revisão de 23/12 achou a lista
    // travada nas 6 primeiras formas, e as poses novas refeitas cada vez que voltavam)
    sh.t = this.frameN;
    shapes.push(sh);
    if (shapes.length > KEEP_SHAPES) {
      let old = 0;
      for (let i = 1; i < shapes.length; i++) if (shapes[i].t < shapes[old].t) old = i;
      shapes.splice(old, 1);
    }
    return sh;
  }

  /**
   * A casca da forma `sh` nos n pontos de PT (`flip`: as faces viradas), com as normais lisas de agora: a média das faces
   * em volta de cada ponto, pelo ângulo de cada uma (não muda com o jeito de cortar a face em triângulos).
   */
  _shell(sh, flip, n, t) {
    const T = PT, tri = sh.tri, used = sh.used, out = this.out;
    if (n > PLACE.length) {
      PLACE = new Int32Array(n * 2);
      SUM_N = new Float32Array(n * 6);
    }
    const S = SUM_N, place = PLACE;
    S.fill(0, 0, n * 3);
    for (let k = 0; k < tri.length; k += 3) {
      const a = tri[k] * 3, b = tri[k + 1] * 3, c = tri[k + 2] * 3;
      const ax = T[a], ay = T[a + 1], az = T[a + 2], bx = T[b], by = T[b + 1], bz = T[b + 2], cx = T[c], cy = T[c + 1], cz = T[c + 2];
      const abx = bx - ax, aby = by - ay, abz = bz - az;
      const acx = cx - ax, acy = cy - ay, acz = cz - az;
      const bcx = cx - bx, bcy = cy - by, bcz = cz - bz;
      let fx = aby * acz - abz * acy, fy = abz * acx - abx * acz, fz = abx * acy - aby * acx;
      const fl = hyp3(fx, fy, fz);
      const lab = hyp3(abx, aby, abz), lac = hyp3(acx, acy, acz), lbc = hyp3(bcx, bcy, bcz);
      if (fl < 1e-9 || lab < 1e-9 || lac < 1e-9 || lbc < 1e-9) continue;
      const sg = flip !== null && flip[k / 3] ? -1 : 1;
      fx *= sg / fl;
      fy *= sg / fl;
      fz *= sg / fl;
      const angA = arc((abx * acx + aby * acy + abz * acz) / (lab * lac));
      const angB = arc(-(abx * bcx + aby * bcy + abz * bcz) / (lab * lbc));
      const angC = Math.max(0, Math.PI - angA - angB);
      S[a] += fx * angA;
      S[a + 1] += fy * angA;
      S[a + 2] += fz * angA;
      S[b] += fx * angB;
      S[b + 1] += fy * angB;
      S[b + 2] += fz * angB;
      S[c] += fx * angC;
      S[c + 1] += fy * angC;
      S[c + 2] += fz * angC;
    }
    out.room(used.length, tri.length / 3);
    const P = out.P, N = out.N, I = out.I, first = out.n;
    for (let j = 0, v = first * 3; j < used.length; j++, v += 3) {
      const i = used[j] * 3, nx = S[i], ny = S[i + 1], nz = S[i + 2];
      const l = hyp3(nx, ny, nz) || 1;
      P[v] = T[i];
      P[v + 1] = T[i + 1];
      P[v + 2] = T[i + 2];
      N[v] = nx / l;
      N[v + 1] = ny / l;
      N[v + 2] = nz / l;
      place[used[j]] = first + j;
    }
    out.n += used.length;
    out.paint(first, t);
    if (out.kept(flip ? 0 : sh.uid, first, tri.length)) return;
    if (flip) out.trisOld = false;
    const at = out.ni;
    for (let k = 0; k < tri.length; k++) I[at + k] = place[tri[k]];
    out.ni += tri.length;
    if (flip) {
      for (let k = 0; k < tri.length; k += 3) {
        if (!flip[k / 3]) continue;
        const b = I[at + k + 1];
        I[at + k + 1] = I[at + k + 2];
        I[at + k + 2] = b;
      }
    }
  }

  /** O elipsoide da nuvem (os n pontos de PT, com o `spread` feito): os eixos dela e o alcance dos pontos em cada um. */
  _ellipsoidFit(n, o) {
    const T = PT, E = o.E, cx = MID[0], cy = MID[1], cz = MID[2];
    // (o 1º e o 2º autovetores e o perpendicular aos dois)
    if (!unit(EV[0], EV[3], EV[6], R1)) {
      R1[0] = 1;
      R1[1] = 0;
    }
    const d = R1[0] * EV[1] + R1[1] * EV[4] + R1[2] * EV[7];
    if (!unit(EV[1] - R1[0] * d, EV[4] - R1[1] * d, EV[7] - R1[2] * d, R2)) perp(R1[0], R1[1], R1[2], R2);
    R3[0] = R1[1] * R2[2] - R1[2] * R2[1];
    R3[1] = R1[2] * R2[0] - R1[0] * R2[2];
    R3[2] = R1[0] * R2[1] - R1[1] * R2[0];
    let r1 = 0, r2 = 0, r3 = 0;
    for (let i = 0; i < n * 3; i += 3) {
      const x = T[i] - cx, y = T[i + 1] - cy, z = T[i + 2] - cz;
      r1 = Math.max(r1, Math.abs(x * R1[0] + y * R1[1] + z * R1[2]));
      r2 = Math.max(r2, Math.abs(x * R2[0] + y * R2[1] + z * R2[2]));
      r3 = Math.max(r3, Math.abs(x * R3[0] + y * R3[1] + z * R3[2]));
    }
    const least = 0.45 * Math.max(r1, r2, r3, 0.6);
    r1 = Math.max(r1, least, 0.6);
    r2 = Math.max(r2, least, 0.6);
    r3 = Math.max(r3, least, 0.6);
    E[0] = o.c0[0] = cx;
    E[1] = o.c0[1] = cy;
    E[2] = o.c0[2] = cz;
    for (let j = 0; j < 3; j++) {
      E[3 + j] = R1[j] * r1;
      E[6 + j] = R2[j] * r2;
      E[9 + j] = R3[j] * r3;
    }
    this._ellipsoid(o, o.lt.t, 1);
  }

  /**
   * O elipsoide do pedaço `r`: `r.E` com o meio e os 3 eixos (perpendiculares, com o raio no tamanho), que viram os eixos
   * unitários e os raios. `L`: o contorno.
   */
  _ellipsoid(r, t, L) {
    const E = r.E;
    const ux = E[3], uy = E[4], uz = E[5], vx = E[6], vy = E[7], vz = E[8];
    let wx = E[9], wy = E[10], wz = E[11];
    const lu = hyp3(ux, uy, uz), lv = hyp3(vx, vy, vz), lw = hyp3(wx, wy, wz);
    if (!(lu > 1e-6 && lv > 1e-6 && lw > 1e-6)) return;
    // (eixos na mão certa: senão a esfera sai do avesso)
    if ((uy * vz - uz * vy) * wx + (uz * vx - ux * vz) * wy + (ux * vy - uy * vx) * wz < 0) {
      wx = -wx;
      wy = -wy;
      wz = -wz;
    }
    // (o tamanho decide a esfera: o caroço do colar com 12 pontos, o olho com 42, o cabelo com 162)
    const big = Math.max(lu, lv, lw);
    const level = big > 6 ? 2 : big > 2.2 ? 1 : 0, S = SPHERES[level], SP = S.pos, SI = S.index;
    const out = this.out, first = out.n;
    out.room(SP.length / 3, SI.length / 3);
    const P = out.P, N = out.N, I = out.I, cx = E[0], cy = E[1], cz = E[2];
    const iu = 1 / (lu * lu), iv = 1 / (lv * lv), iw = 1 / (lw * lw);
    for (let i = 0, o = first * 3; i < SP.length; i += 3, o += 3) {
      const x = SP[i], y = SP[i + 1], z = SP[i + 2];
      P[o] = cx + ux * x + vx * y + wx * z;
      P[o + 1] = cy + uy * x + vy * y + wy * z;
      P[o + 2] = cz + uz * x + vz * y + wz * z;
      const a = x * iu, b = y * iv, d = z * iw;
      const nx = ux * a + vx * b + wx * d, ny = uy * a + vy * b + wy * d, nz = uz * a + vz * b + wz * d;
      const l = (hyp3(nx, ny, nz) || 1) / L;
      N[o] = nx / l;
      N[o + 1] = ny / l;
      N[o + 2] = nz / l;
    }
    out.n += SP.length / 3;
    out.paint(first, t);
    if (!out.kept(1 + level, first, SI.length)) {
      for (let i = 0, k = out.ni; i < SI.length; i++, k++) I[k] = first + SI[i];
      out.ni += SI.length;
    }
    const ku = 1 / lu, kv = 1 / lv, kw = 1 / lw;
    E[3] = ux * ku;
    E[4] = uy * ku;
    E[5] = uz * ku;
    E[6] = vx * kv;
    E[7] = vy * kv;
    E[8] = vz * kv;
    E[9] = wx * kw;
    E[10] = wy * kw;
    E[11] = wz * kw;
    E[12] = lu;
    E[13] = lv;
    E[14] = lw;
    r.ell = E;
  }

  /** O braço: um tubo do ombro ao cotovelo (ou do cotovelo ao punho) com as pontas redondas. */
  _limb(it, o) {
    o.lt = lookTones(it.look);
    loadPts(it);
    this._capsule(Math.max(0.3, it.r0), Math.max(0.3, it.r1), o.lt.t);
    for (let j = 0; j < 3; j++) o.c0[j] = (PT[j] + PT[3 + j]) * 0.5;
  }

  /** O tubo entre os 2 primeiros pontos de PT, com as pontas redondas: 10 lados e 3 anéis em cada ponta. */
  _capsule(r0, r1, t) {
    const T = PT, out = this.out, sides = 10, rings = 3, C = circle(sides);
    const dx = T[3] - T[0], dy = T[4] - T[1], dz = T[5] - T[2];
    const len = hyp3(dx, dy, dz);
    let tx = 0, ty = 1, tz = 0;
    if (len > 1e-6) {
      const k = 1 / len;
      tx = dx * k;
      ty = dy * k;
      tz = dz * k;
    }
    perp(tx, ty, tz, R1);
    const ux = R1[0], uy = R1[1], uz = R1[2];
    const vx = ty * uz - tz * uy, vy = tz * ux - tx * uz, vz = tx * uy - ty * ux;
    const all = 2 * rings + 2, first = out.n;
    out.room(all * sides + 2, (all - 1) * sides * 2 + sides * 2);
    const P = out.P, N = out.N;
    let o = first * 3;
    for (let j = 0; j < all; j++) {
      // os anéis, de uma ponta à outra: os 3 da ponta de lá, o do ombro, o do cotovelo e os 3 da ponta de cá
      const near = j <= rings, e = near ? rings - j : j - rings - 1, th = (e / (rings + 1)) * (Math.PI / 2);
      const s = Math.sin(th), r = near ? r0 : r1, at = near ? 0 : 3, nt = near ? -s : s;
      const go = r * s, rr = e ? r * Math.cos(th) : r;
      const cx = near ? T[at] - tx * go : T[at] + tx * go, cy = near ? T[at + 1] - ty * go : T[at + 1] + ty * go, cz = near ? T[at + 2] - tz * go : T[at + 2] + tz * go;
      const flat = Math.sqrt(Math.max(0, 1 - nt * nt));
      for (let k = 0; k < sides; k++, o += 3) {
        const c = C.cos[k], q = C.sin[k];
        const ex = ux * c + vx * q, ey = uy * c + vy * q, ez = uz * c + vz * q;
        P[o] = cx + ex * rr;
        P[o + 1] = cy + ey * rr;
        P[o + 2] = cz + ez * rr;
        const nx = ex * flat + tx * nt, ny = ey * flat + ty * nt, nz = ez * flat + tz * nt;
        const l = hyp3(nx, ny, nz);
        N[o] = nx / l;
        N[o + 1] = ny / l;
        N[o + 2] = nz / l;
      }
    }
    P[o] = T[0] - tx * r0;
    P[o + 1] = T[1] - ty * r0;
    P[o + 2] = T[2] - tz * r0;
    P[o + 3] = T[3] + tx * r1;
    P[o + 4] = T[4] + ty * r1;
    P[o + 5] = T[5] + tz * r1;
    N[o] = -tx;
    N[o + 1] = -ty;
    N[o + 2] = -tz;
    N[o + 3] = tx;
    N[o + 4] = ty;
    N[o + 5] = tz;
    out.n = first + all * sides + 2;
    out.paint(first, t);
    this._sideTris(first, all, sides, true);
  }

  /**
   * Os triângulos de um tubo de `rings` anéis de `sides` pontos, a partir do ponto `first`; `caps`: as duas pontas, nos
   * dois pontos que vêm depois dos anéis.
   */
  _sideTris(first, rings, sides, caps) {
    const out = this.out, nt = (rings - 1) * sides * 2 + (caps ? sides * 2 : 0);
    out.room(0, nt);
    if (out.kept(TUBE_TRIS + rings * 32 + sides * 2 + (caps ? 1 : 0), first, nt * 3)) return;
    const I = out.I;
    let k = out.ni;
    for (let j = 0, a0 = first; j < rings - 1; j++, a0 += sides) {
      for (let s = 0; s < sides; s++, k += 6) {
        const a = a0 + s, b = s + 1 < sides ? a + 1 : a0, c = b + sides, d = a + sides;
        I[k] = a;
        I[k + 1] = b;
        I[k + 2] = c;
        I[k + 3] = a;
        I[k + 4] = c;
        I[k + 5] = d;
      }
    }
    if (caps) {
      const last = first + (rings - 1) * sides, ia = last + sides, ib = ia + 1;
      for (let s = 0; s < sides; s++, k += 6) {
        const n = s + 1 < sides ? s + 1 : 0;
        I[k] = ia;
        I[k + 1] = first + n;
        I[k + 2] = first + s;
        I[k + 3] = ib;
        I[k + 4] = last + s;
        I[k + 5] = last + n;
      }
    }
    out.ni = k;
  }

  /** Um tubo pelos m pontos de PT, com `sides` lados; `caps`: fecha as pontas (o contorno fecha junto). */
  _tubeAlong(m, r, sides, t, L, caps) {
    if (m < 2) return;
    const T = PT, out = this.out, C = circle(sides), first = out.n;
    out.room(m * sides + 2, 0);
    const P = out.P, N = out.N;
    let tx = 0, ty = 1, tz = 0, sx = 0, sy = 0, sz = 0;
    let o = first * 3;
    for (let i = 0; i < m; i++) {
      const a = Math.max(0, i - 1) * 3, b = Math.min(m - 1, i + 1) * 3, p = i * 3;
      if (unit(T[b] - T[a], T[b + 1] - T[a + 1], T[b + 2] - T[a + 2], R2)) {
        tx = R2[0];
        ty = R2[1];
        tz = R2[2];
      }
      if (!i) {
        sx = tx;
        sy = ty;
        sz = tz;
        perp(tx, ty, tz, R1);
      } else {
        const d = R1[0] * tx + R1[1] * ty + R1[2] * tz;
        const ux = R1[0] - tx * d, uy = R1[1] - ty * d, uz = R1[2] - tz * d;
        if (hyp3(ux, uy, uz) > 1e-6) unit(ux, uy, uz, R1);
        else perp(tx, ty, tz, R1);
      }
      const ux = R1[0], uy = R1[1], uz = R1[2];
      const vx = ty * uz - tz * uy, vy = tz * ux - tx * uz, vz = tx * uy - ty * ux;
      for (let k = 0; k < sides; k++, o += 3) {
        const c = C.cos[k], s = C.sin[k];
        const ex = ux * c + vx * s, ey = uy * c + vy * s, ez = uz * c + vz * s;
        P[o] = T[p] + ex * r;
        P[o + 1] = T[p + 1] + ey * r;
        P[o + 2] = T[p + 2] + ez * r;
        N[o] = ex * L;
        N[o + 1] = ey * L;
        N[o + 2] = ez * L;
      }
    }
    out.n += m * sides;
    if (caps) {
      const e = (m - 1) * 3, k = r * 0.7;
      P[o] = T[0] - sx * k;
      P[o + 1] = T[1] - sy * k;
      P[o + 2] = T[2] - sz * k;
      P[o + 3] = T[e] + tx * k;
      P[o + 4] = T[e + 1] + ty * k;
      P[o + 5] = T[e + 2] + tz * k;
      N[o] = -sx * L;
      N[o + 1] = -sy * L;
      N[o + 2] = -sz * L;
      N[o + 3] = tx * L;
      N[o + 4] = ty * L;
      N[o + 5] = tz * L;
      out.n += 2;
    }
    out.paint(first, t);
    this._sideTris(first, m, sides, caps);
  }

  /** Risco de tinta com a cor por cima (a colher, as sobrancelhas, os gravetos do coque): tubo com contorno. */
  _tube(it) {
    // o contorno do 2.5D (a tinta que sobra de cada lado) na escala do contorno do Birim
    const L = Math.max(0.3, Math.min(3, it.ink / (this._inkW * 1.2)));
    this._tubeAlong(loadPts(it), Math.max(0.3, it.w / 2), 8, freeTones(it.col), L, true);
  }

  /** O que é solto: elipse vira elipsoide, polígono vira placa (dos dois lados), risco vira tubo fino, anel vira aro. */
  _free(it) {
    const kind = it.kind, n = loadPts(it), T = PT;
    if (kind === 'ell') {
      const r = this._cur, E = r.E;
      const th = 0.45 * Math.min(hyp3(T[3], T[4], T[5]), hyp3(T[6], T[7], T[8]));
      unit(T[4] * T[8] - T[5] * T[7], T[5] * T[6] - T[3] * T[8], T[3] * T[7] - T[4] * T[6], R1);
      for (let j = 0; j < 9; j++) E[j] = T[j];
      for (let j = 0; j < 3; j++) E[9 + j] = R1[j] * th;
      this._ellipsoid(r, freeTones(it.col), it.ink ? 1 : NO_INK);
    } else if (kind === 'poly') this._plate(n, flatTones(it.col));
    else if (kind === 'line') this._tubeAlong(n, Math.max(0.3, it.w / 2), 5, freeTones(it.col), NO_INK, false);
    else if (kind === 'ring') this._tubeAlong(ringPts(it), Math.max(0.3, it.w / 2), 5, freeTones(it.col), NO_INK, false);
  }

  /** Uma placa (o polígono solto dos n pontos de PT, como o vermelho da boca aberta): dos dois lados, sem contorno. */
  _plate(n, t) {
    if (n < 3) return;
    const T = PT, out = this.out, first = out.n;
    let nx = 0, ny = 0, nz = 0;
    for (let i = 0; i < n; i++) {
      const a = i * 3, b = ((i + 1) % n) * 3;
      nx += (T[a + 1] - T[b + 1]) * (T[a + 2] + T[b + 2]);
      ny += (T[a + 2] - T[b + 2]) * (T[a] + T[b]);
      nz += (T[a] - T[b]) * (T[a + 1] + T[b + 1]);
    }
    unit(nx, ny, nz, R1);
    out.room(n * 2, (n - 2) * 2);
    const P = out.P, N = out.N;
    for (let side = 1; side >= -1; side -= 2) {
      const at = out.n;
      for (let i = 0, o = at * 3; i < n * 3; i += 3, o += 3) {
        for (let j = 0; j < 3; j++) {
          P[o + j] = T[i + j];
          N[o + j] = R1[j] * side * NO_INK;
        }
      }
      out.n += n;
      for (let i = 1; i < n - 1; i++) out.facing(at, at + i, at + i + 1);
    }
    out.paint(first, t);
  }

  // ---- os adesivos: os detalhes pintados num volume, colados na superfície dele
  /** Os planos dos triângulos do dono (a normal e a distância do meio dele), feitos uma vez por quadro. */
  _planes(o) {
    const nf = (o.iE - o.iS) / 3;
    if (!o.planesOn) {
      if (nf * 4 > o.planes.length) o.planes = new Float32Array(nf * 6);
      const { P, I } = this.out, pl = o.planes, cx = o.c0[0], cy = o.c0[1], cz = o.c0[2];
      for (let i = o.iS, k = 0; i < o.iE; i += 3, k += 4) {
        const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3;
        const ax = P[a], ay = P[a + 1], az = P[a + 2];
        const ux = P[b] - ax, uy = P[b + 1] - ay, uz = P[b + 2] - az;
        const vx = P[c] - ax, vy = P[c + 1] - ay, vz = P[c + 2] - az;
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const l = hyp3(nx, ny, nz);
        if (l < 1e-9) {
          pl[k] = pl[k + 1] = pl[k + 2] = pl[k + 3] = 0;
          continue;
        }
        pl[k] = nx / l;
        pl[k + 1] = ny / l;
        pl[k + 2] = nz / l;
        pl[k + 3] = (nx * (ax - cx) + ny * (ay - cy) + nz * (az - cz)) / l;
      }
      o.planesOn = true;
    }
    return o.planes.subarray(0, nf * 4);
  }

  /**
   * Leva o ponto Q do adesivo até a casca do dono pela linha de visão de quem gravou: só a fundura muda, o lugar na tela é
   * o do 2.5D. A revisão de 23/12 achou, com a reta que sai do meio do dono, o remendo do xale 5 a 11 cm fora do lugar e
   * as dobras da saia em zigue-zague (a fundura levantada errada virava passo de lado). Se a linha passa fora do volume
   * (o detalhe pintado um pouco além da beirada), a reta do meio, como antes. O furo fica em H; false: não achou.
   */
  _snap(o) {
    if (this._seen) {
      if (o.ell) {
        if (lineEllipsoid(o.ell, true)) return true;
      } else {
        const x = Q[0], y = Q[1], z = Q[2];
        Q[3] = x * VW[3] + y * VW[4] + z * VW[5];
        Q[4] = x * VW[6] + y * VW[7] + z * VW[8];
        const f = this._lineGrid(o);
        if (f >= 0) {
          const s = Q[5];
          H[0] = x + VW[0] * s;
          H[1] = y + VW[1] * s;
          H[2] = z + VW[2] * s;
          this._hitNormals(o, f);
          return true;
        }
      }
    }
    return this._snapRadial(o);
  }

  /**
   * O furo da linha de visão que passa por Q (com o lugar dele na tela) no casco do dono, pela grade na tela das faces
   * viradas para a câmera (`_frontGrid`): a face cujo triângulo contém o ponto, na tela, é a do furo da frente (o casco é
   * convexo). Devolve a face (a distância em Q[5] e o lugar dentro dela em Q[6] e Q[7]) ou −1 (passa fora).
   */
  _lineGrid(o) {
    if (!o.gridOn) this._frontGrid(o);
    const a = Q[3], b = Q[4];
    const gx = Math.floor((a - o.gx) * o.gw), gy = Math.floor((b - o.gy) * o.gh);
    if (gx < 0 || gy < 0 || gx >= GRID || gy >= GRID) return -1;
    const links = o.links, W = o.edges;
    for (let j = o.head[gy * GRID + gx]; j >= 0; j = links[j * 2 + 1]) {
      const f = links[j * 2], k = f * 7;
      // (fora do triângulo na tela, com folga: nem faz a conta certa. São 4 faces por ponto, e só uma serve)
      const e1 = W[k] * a + W[k + 1] * b + W[k + 2];
      if (e1 < 0) continue;
      const e2 = W[k + 3] * a + W[k + 4] * b + W[k + 5];
      if (e2 < 0 || e1 + e2 > W[k + 6]) continue;
      if (this._pierce(o, f)) return f;
    }
    return -1;
  }

  /** A linha de visão que passa por Q fura o triângulo `f` do dono dentro dele? (A distância em Q[5].) */
  _pierce(o, f) {
    const pl = o.planes, k = f * 4, x = Q[0], y = Q[1], z = Q[2], V0 = VW[0], V1 = VW[1], V2 = VW[2], c0 = o.c0;
    const nx = pl[k], ny = pl[k + 1], nz = pl[k + 2];
    const nd = nx * V0 + ny * V1 + nz * V2;
    const s = (pl[k + 3] - (nx * (x - c0[0]) + ny * (y - c0[1]) + nz * (z - c0[2]))) / nd;
    Q[5] = s;
    H[0] = x + V0 * s;
    H[1] = y + V1 * s;
    H[2] = z + V2 * s;
    return this._inFace(o, f) && Q[6] >= -1e-4 && Q[7] >= -1e-4 && Q[6] + Q[7] <= 1 + 1e-4;
  }

  /** O lugar do ponto H (no plano do triângulo `f` do dono) dentro dele: Q[6] e Q[7]; false: um triângulo sem área. */
  _inFace(o, f) {
    const { P, I } = this.out, i = o.iS + f * 3;
    const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3;
    const ax = P[a], ay = P[a + 1], az = P[a + 2];
    const v0x = P[b] - ax, v0y = P[b + 1] - ay, v0z = P[b + 2] - az;
    const v1x = P[c] - ax, v1y = P[c + 1] - ay, v1z = P[c + 2] - az;
    const v2x = H[0] - ax, v2y = H[1] - ay, v2z = H[2] - az;
    const d00 = v0x * v0x + v0y * v0y + v0z * v0z, d01 = v0x * v1x + v0y * v1y + v0z * v1z, d11 = v1x * v1x + v1y * v1y + v1z * v1z;
    const d20 = v2x * v0x + v2y * v0y + v2z * v0z, d21 = v2x * v1x + v2y * v1y + v2z * v1z;
    const den = d00 * d11 - d01 * d01;
    if (!(Math.abs(den) > 1e-12)) {
      Q[6] = Q[7] = 0;
      return false;
    }
    Q[6] = (d11 * d20 - d01 * d21) / den;
    Q[7] = (d00 * d21 - d01 * d20) / den;
    return true;
  }

  /** As normais do furo (no triângulo `f` do dono, no lugar Q[6], Q[7] dele), em H: a da face e a lisa dali. */
  _hitNormals(o, f) {
    const { N, I } = this.out, i = o.iS + f * 3, pl = o.planes, k = f * 4;
    const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3;
    const v = Math.max(0, Math.min(1, Q[6])), w = Math.max(0, Math.min(1 - v, Q[7])), u = 1 - v - w;
    H[3] = pl[k];
    H[4] = pl[k + 1];
    H[5] = pl[k + 2];
    if (unit(N[a] * u + N[b] * v + N[c] * w, N[a + 1] * u + N[b + 1] * v + N[c + 1] * w, N[a + 2] * u + N[b + 2] * v + N[c + 2] * w, R1)) {
      H[6] = R1[0];
      H[7] = R1[1];
      H[8] = R1[2];
    } else {
      H[6] = H[3];
      H[7] = H[4];
      H[8] = H[5];
    }
  }

  /**
   * As faces do casco viradas para a câmera, por quadradinho da tela (GRID × GRID na caixa dele): feita uma vez por quadro.
   * Cada quadradinho é uma corrente: `head` tem o 1º elo dele, e cada elo (2 números de `links`) a face e o próximo elo
   * (−1: acabou). De cada face, os lados na tela (`edges`, 7 números): dois deles e a soma, com 0,2 mm de folga — a conta
   * certa do furo erra bem menos que isso —, para descartar logo as que não contêm o ponto.
   */
  _frontGrid(o) {
    this._planes(o);
    const { I, A, B } = this.out, pl = o.planes, V0 = VW[0], V1 = VW[1], V2 = VW[2], bx = this._box, bk = o.id * 4;
    const nf = (o.iE - o.iS) / 3;
    const x0 = bx[bk] - 0.01, y0 = bx[bk + 1] - 0.01;
    const iw = 1 / Math.max(1e-3, (bx[bk + 2] - bx[bk] + 0.02) / GRID), ih = 1 / Math.max(1e-3, (bx[bk + 3] - bx[bk + 1] + 0.02) / GRID);
    if (nf * 7 > o.edges.length) o.edges = new Float64Array(nf * 10);
    if (!o.head) o.head = new Int32Array(GRID * GRID);
    const W = o.edges, head = o.head.fill(-1);
    let links = o.links, n = 0;
    // (da última face para a primeira: a corrente de cada quadradinho fica na ordem das faces)
    for (let f = nf - 1, k = f * 4, i = o.iS + f * 3; f >= 0; f--, k -= 4, i -= 3) {
      if (pl[k] * V0 + pl[k + 1] * V1 + pl[k + 2] * V2 <= 1e-9) continue;
      const p = I[i], q = I[i + 1], r = I[i + 2];
      const pa = A[p], pb = B[p], qa = A[q], qb = B[q], ra = A[r], rb = B[r];
      let a0 = pa, a1 = pa, b0 = pb, b1 = pb;
      if (qa < a0) a0 = qa;
      else if (qa > a1) a1 = qa;
      if (ra < a0) a0 = ra;
      else if (ra > a1) a1 = ra;
      if (qb < b0) b0 = qb;
      else if (qb > b1) b1 = qb;
      if (rb < b0) b0 = rb;
      else if (rb > b1) b1 = rb;
      // (a caixa pode ser a de antes do empurrão, uns milésimos de milímetro fora: os quadradinhos ficam dentro da grade)
      const gx0 = Math.max(0, Math.floor((a0 - x0) * iw)), gx1 = Math.min(GRID - 1, Math.floor((a1 - x0) * iw));
      const gy0 = Math.max(0, Math.floor((b0 - y0) * ih)), gy1 = Math.min(GRID - 1, Math.floor((b1 - y0) * ih));
      if ((n + GRID * GRID) * 2 > links.length) {
        const more = new Int32Array(Math.max(1024, links.length * 2));
        more.set(links);
        links = o.links = more;
      }
      for (let gy = gy0; gy <= gy1; gy++) {
        for (let c = gy * GRID + gx0, e = gy * GRID + gx1; c <= e; c++) {
          links[n * 2] = f;
          links[n * 2 + 1] = head[c];
          head[c] = n++;
        }
      }
      // (de frente para a câmera, os pontos giram ao contrário na tela: os eixos dela são a direita e para baixo)
      const w = f * 7, ua = qa - pa, ub = qb - pb, va = ra - pa, vb = rb - pb, area = va * ub - ua * vb;
      if (area > 0) {
        const m1 = (Math.abs(va) + Math.abs(vb)) * 0.02, m2 = (Math.abs(ua) + Math.abs(ub)) * 0.02;
        W[w] = -vb;
        W[w + 1] = va;
        W[w + 2] = vb * pa - va * pb + m1;
        W[w + 3] = ub;
        W[w + 4] = -ua;
        W[w + 5] = ua * pb - ub * pa + m2;
        W[w + 6] = area + m1 + m2 + (Math.abs(ra - qa) + Math.abs(rb - qb)) * 0.02;
      } else {
        // (de lado para a câmera: sem triângulo na tela, sempre a conta certa)
        for (let j = 0; j < 7; j++) W[w + j] = 0;
      }
    }
    o.gx = x0;
    o.gy = y0;
    o.gw = iw;
    o.gh = ih;
    o.gridOn = true;
  }

  /** O ponto Q até a casca pela reta que sai do meio do dono (o volume é convexo: ela fura a casca uma vez só). */
  _snapRadial(o) {
    const c0 = o.c0;
    if (!unit(Q[0] - c0[0], Q[1] - c0[1], Q[2] - c0[2], R3) || !(hyp3(Q[0] - c0[0], Q[1] - c0[1], Q[2] - c0[2]) > 1e-6)) {
      R3[0] = 0;
      R3[1] = 1;
      R3[2] = 0;
    }
    const dx = R3[0], dy = R3[1], dz = R3[2];
    if (o.ell) return snapEllipsoid(o.ell, dx, dy, dz);
    if (!o.planesOn) this._planes(o);
    const pl = o.planes, hint = o.hint, nf = (o.iE - o.iS) / 3;
    for (let j = 0; j < o.hints; j++) if (this._hitOn(o, hint[j], true)) return true;
    // (uma face com t negativo está do avesso: pula, em vez de desistir do ponto)
    let best = Infinity, bf = -1;
    for (let f = 0, k = 0; f < nf; f++, k += 4) {
      const nd = pl[k] * dx + pl[k + 1] * dy + pl[k + 2] * dz;
      if (nd <= 1e-9) continue;
      const t = pl[k + 3] / nd;
      if (t >= 0 && t < best) {
        best = t;
        bf = f;
      }
    }
    if (bf < 0) return false;
    for (let j = 3; j > 0; j--) hint[j] = hint[j - 1];
    hint[0] = bf;
    if (o.hints < 4) o.hints++;
    return this._hitOn(o, bf, false);
  }

  /** O furo da reta que sai do meio do dono, na direção R3, no triângulo `f` dele, em H (`strict`: só se cair dentro dele). */
  _hitOn(o, f, strict) {
    const pl = o.planes, k = f * 4, c0 = o.c0, dx = R3[0], dy = R3[1], dz = R3[2];
    const nd = pl[k] * dx + pl[k + 1] * dy + pl[k + 2] * dz;
    if (nd <= 1e-9) return false;
    const t = pl[k + 3] / nd;
    if (!(t >= 0) || !Number.isFinite(t)) return false;
    H[0] = c0[0] + dx * t;
    H[1] = c0[1] + dy * t;
    H[2] = c0[2] + dz * t;
    this._inFace(o, f);
    if (strict && (Q[6] < -1e-4 || Q[7] < -1e-4 || Q[6] + Q[7] > 1 + 1e-4)) return false;
    this._hitNormals(o, f);
    return true;
  }

  /** Os tons de um detalhe: a cor dele por cima do que está embaixo; pintado dentro do volume, ganha a sombra dele. */
  _decalTones(o, it) {
    const lt = o.lt, a = it.a, solid = a >= 0.97;
    const c = solid ? opaque(it.col) : over(it.col, o.last || lt.base, a);
    if (solid && (it.kind === 'poly' || it.kind === 'ell')) o.last = c;
    if (!it.shaded) return flatTones(c);
    return tones(c, lt.shade ? over(lt.shade, c) : c, lt.light ? over(lt.light, c) : c);
  }

  _decal(o, it) {
    const t = this._decalTones(o, it), first = this.out.n;
    // (cada detalhe um pouco acima do anterior no mesmo volume: o de cima não briga com o de baixo)
    const eps = Math.min(0.9, 0.12 + 0.07 * o.layer++);
    this._tol = Math.max(0.05, eps * 0.5);
    if (it.kind === 'ell') {
      loadPts(it);
      this._decalEll(o, eps);
    } else if (it.kind === 'poly') this._decalPoly(o, loadPts(it), eps);
    else this._ribbon(o, it.kind === 'ring' ? ringPts(it) : loadPts(it), it.w / 2, eps);
    this.out.paint(first, t);
  }

  /** O ponto Q do adesivo: na casca, um pouco para fora; a normal lisa (o adesivo acende e escurece com o volume). */
  _decalV(o, eps) {
    if (!this._snap(o)) return -1;
    const out = this.out;
    out.room(1, 0);
    const P = out.P, N = out.N, k = out.n * 3;
    for (let j = 0; j < 3; j++) {
      P[k + j] = H[j] + H[3 + j] * eps;
      N[k + j] = H[6 + j] * NO_INK;
    }
    return out.n++;
  }

  /** Elipse pintada no volume (o meio e os dois eixos em PT): anéis de pontos, cada um na casca. */
  _decalEll(o, eps) {
    const T = PT, out = this.out;
    const cx = T[0], cy = T[1], cz = T[2], ux = T[3], uy = T[4], uz = T[5], vx = T[6], vy = T[7], vz = T[8];
    const big = Math.max(hyp3(ux, uy, uz), hyp3(vx, vy, vz));
    const M = big > 3 ? 12 : 8, C = circle(M);
    const rings = big > 4.5 ? 2 : 1;
    Q[0] = cx;
    Q[1] = cy;
    Q[2] = cz;
    const center = this._decalV(o, eps);
    out.room(0, M * (rings * 2 - 1));
    for (let j = 1; j <= rings; j++) {
      const f = j / rings, ring = RING_IDS[j - 1], prev = j > 1 ? RING_IDS[j - 2] : null;
      for (let k = 0; k < M; k++) {
        const c = C.cos[k] * f, s = C.sin[k] * f;
        Q[0] = cx + (ux * c + vx * s);
        Q[1] = cy + (uy * c + vy * s);
        Q[2] = cz + (uz * c + vz * s);
        ring[k] = this._decalV(o, eps);
      }
      for (let k = 0; k < M; k++) {
        const k1 = (k + 1) % M;
        if (!prev) out.facing(center, ring[k], ring[k1]);
        else {
          out.facing(prev[k], ring[k], ring[k1]);
          out.facing(prev[k], ring[k1], prev[k1]);
        }
      }
    }
  }

  /** Polígono pintado no volume (os n pontos de PT: o avental, o remendo, um dente): triângulos pequenos, na casca. */
  _decalPoly(o, n, eps) {
    const T = PT, out = this.out, ids = GRID_IDS, tol = this._tol;
    const ax = T[0], ay = T[1], az = T[2];
    for (let i = 1; i < n - 1; i++) {
      const b = i * 3, c = b + 3;
      const ux = T[b] - ax, uy = T[b + 1] - ay, uz = T[b + 2] - az, vx = T[c] - ax, vy = T[c + 1] - ay, vz = T[c + 2] - az;
      const big = Math.max(hyp3(ux, uy, uz), hyp3(vx, vy, vz), hyp3(T[c] - T[b], T[c + 1] - T[b + 1], T[c + 2] - T[b + 2]));
      let k = Math.max(1, Math.min(6, Math.ceil(big / 3.5)));
      // o quanto o meio do triângulo inteiro afunda na casca curva: cai com o quadrado do pedaço, então k cresce com a raiz
      // (a revisão de 23/12 achou o remendo do xale 27% dentro do volume)
      let sx = 0, sy = 0, sz = 0, found = 0;
      for (let j = 0; j < 3; j++) {
        const p = j === 0 ? 0 : j === 1 ? b : c;
        Q[0] = T[p];
        Q[1] = T[p + 1];
        Q[2] = T[p + 2];
        if (!this._snap(o)) continue;
        found++;
        sx += H[0];
        sy += H[1];
        sz += H[2];
      }
      if (found === 3) {
        Q[0] = (ax + T[b] + T[c]) / 3;
        Q[1] = (ay + T[b + 1] + T[c + 1]) / 3;
        Q[2] = (az + T[b + 2] + T[c + 2]) / 3;
        if (this._snap(o)) {
          const gap = (H[0] - sx / 3) * H[3] + (H[1] - sy / 3) * H[4] + (H[2] - sz / 3) * H[5];
          if (gap > tol) k = Math.max(k, Math.min(POLY_K_MAX, Math.ceil(Math.sqrt(gap / tol))));
        }
      }
      let m = 0;
      for (let a = 0; a <= k; a++) {
        for (let e = 0; e <= k - a; e++) {
          const fa = a / k, fb = e / k;
          Q[0] = ax + (ux * fa + vx * fb);
          Q[1] = ay + (uy * fa + vy * fb);
          Q[2] = az + (uz * fa + vz * fb);
          ids[m++] = this._decalV(o, eps);
        }
      }
      out.room(0, k * k);
      for (let a = 0, row = 0; a < k; a++) {
        // (a fileira a tem k − a + 1 pontos)
        const next = row + k - a + 1;
        for (let e = 0; e < k - a; e++) {
          out.facing(ids[row + e], ids[next + e], ids[row + e + 1]);
          if (e < k - a - 1) out.facing(ids[next + e], ids[next + e + 1], ids[row + e + 1]);
        }
        row = next;
      }
    }
  }

  /** Risco pintado no volume (os m pontos de PT: a linha da boca, as escamas, a barra da saia): uma fita colada na casca. */
  _ribbon(o, m, r, eps) {
    // os pontos na casca; onde a corda entre dois deles passa por dentro do volume (mais que metade do eps), pontos no
    // meio (a revisão de 23/12 achou o punho da manga 71% enterrado: só as pontas iam para a casca)
    const most = m << SPLIT_DEPTH;
    if (most > RIB.length) {
      RIB = new Int32Array(most * 2);
      NODES = new Float64Array(most * 24);
    }
    if (most * 12 > NODES.length) NODES = new Float64Array(most * 24);
    nodesN = ribN = 0;
    const T = PT, out = this.out;
    for (let i = 0, prev = -1; i < m; i++) {
      Q[0] = T[i * 3];
      Q[1] = T[i * 3 + 1];
      Q[2] = T[i * 3 + 2];
      const cur = this._snap(o) ? saveNode() : -1;
      if (cur >= 0 && prev >= 0) this._split(o, prev, cur, SPLIT_DEPTH);
      RIB[ribN++] = cur;
      prev = cur;
    }
    const D = NODES, n = ribN, w = Math.max(0.25, r);
    out.room(n * 2, n * 2);
    const P = out.P, N = out.N;
    let L = -1;
    for (let i = 0; i < n; i++) {
      if (RIB[i] < 0) {
        L = -1;
        continue;
      }
      const h = RIB[i] * 12, pi = RIB[Math.max(0, i - 1)], ni = RIB[Math.min(n - 1, i + 1)], a = pi < 0 ? h : pi * 12, b = ni < 0 ? h : ni * 12;
      const fx = D[h + 6], fy = D[h + 7], fz = D[h + 8];
      // (a direção da fita, e o lado dela: o perpendicular à fita e à normal)
      if (!unit(D[b + 3] - D[a + 3], D[b + 4] - D[a + 4], D[b + 5] - D[a + 5], R1)) perp(fx, fy, fz, R1);
      if (!unit(fy * R1[2] - fz * R1[1], fz * R1[0] - fx * R1[2], fx * R1[1] - fy * R1[0], R2)) perp(fx, fy, fz, R2);
      const v = out.n, k = v * 3;
      for (let j = 0; j < 3; j++) {
        const c = D[h + 3 + j] + D[h + 6 + j] * eps;
        P[k + j] = c + R2[j] * w;
        P[k + 3 + j] = c - R2[j] * w;
        N[k + j] = N[k + 3 + j] = D[h + 9 + j] * NO_INK;
      }
      out.n += 2;
      if (L >= 0) {
        out.facing(L, L + 1, v + 1);
        out.facing(L, v + 1, v);
      }
      L = v;
    }
  }

  /** Corta o trecho entre os pontos a e b da fita ao meio enquanto o meio da corda ficar dentro do volume (mais que `_tol`). */
  _split(o, a, b, depth) {
    if (depth <= 0) return;
    const i = a * 12, j = b * 12;
    Q[0] = (NODES[i] + NODES[j]) / 2;
    Q[1] = (NODES[i + 1] + NODES[j + 1]) / 2;
    Q[2] = (NODES[i + 2] + NODES[j + 2]) / 2;
    if (!this._snap(o)) return;
    const D = NODES;
    const gap = (H[0] - (D[i + 3] + D[j + 3]) / 2) * H[3] + (H[1] - (D[i + 4] + D[j + 4]) / 2) * H[4] + (H[2] - (D[i + 5] + D[j + 5]) / 2) * H[5];
    if (!(gap > this._tol)) return;
    const m = saveNode();
    this._split(o, a, m, depth - 1);
    RIB[ribN++] = m;
    this._split(o, m, b, depth - 1);
  }

  /** A linha de visão de quem gravou (V, para a câmera) e dois eixos da tela, em coordenadas do three. */
  _setView(view) {
    const l = view ? hyp3(view.x, view.y, view.z) : 0;
    this._seen = l > 1e-9;
    if (!this._seen) return;
    const V0 = (VW[0] = view.x / l), V1 = (VW[1] = view.z / l), V2 = (VW[2] = view.y / l);
    // (V × para cima: um eixo deitado da tela; o outro, os dois juntos. Só para as caixas na tela)
    if (!unit(-V2, 0, V0, R1)) {
      R1[0] = 1;
      R1[1] = 0;
    }
    VW[3] = R1[0];
    VW[4] = R1[1];
    VW[5] = R1[2];
    VW[6] = R1[1] * V2 - R1[2] * V1;
    VW[7] = R1[2] * V0 - R1[0] * V2;
    VW[8] = R1[0] * V1 - R1[1] * V0;
  }

  /**
   * O lugar de cada ponto do pedaço na tela e a fundura dele, uma vez só (a caixa, a grade e o empurrão usam); a caixa
   * dele na tela (`first`; o empurrão pela linha de visão não a muda) e o mais para a câmera e o mais para trás.
   */
  _measure(r, first) {
    if (!this._seen) return;
    const { P, A, B, D } = this.out, V = VW;
    const v0 = V[0], v1 = V[1], v2 = V[2], a0 = V[3], a1 = V[4], a2 = V[5], b0 = V[6], b1 = V[7], b2 = V[8];
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, lo = Infinity, hi = -Infinity;
    for (let i = r.vS, k = i * 3; i < r.vE; i++, k += 3) {
      const x = P[k], y = P[k + 1], z = P[k + 2];
      const a = x * a0 + y * a1 + z * a2, b = x * b0 + y * b1 + z * b2, d = x * v0 + y * v1 + z * v2;
      A[i] = a;
      B[i] = b;
      D[i] = d;
      if (a < x0) x0 = a;
      if (a > x1) x1 = a;
      if (b < y0) y0 = b;
      if (b > y1) y1 = b;
      if (d < lo) lo = d;
      if (d > hi) hi = d;
    }
    r.lo = lo;
    r.hi = hi;
    if (!first) return;
    const box = this._box, k = r.id * 4;
    box[k] = x0;
    box[k + 1] = y0;
    box[k + 2] = x1;
    box[k + 3] = y1;
  }

  /**
   * A peça solta pintada por cima de outra fica na frente dela, como na pintura do 2.5D: a peça anda pela linha de visão
   * (o lugar na tela não muda) até ficar `OVER_EPS` na frente de tudo o que foi pintado antes dela e está embaixo dela na
   * tela, mas sem passar da frente de um volume ou braço pintado DEPOIS dela ali (no 2.5D, ele a cobre), nem da frente
   * de quem está na frente da base dela inteira (`_baseOf`: a garra da mão escondida atrás do braço ou da concha fica
   * escondida com a mão; o dente vai para a frente do focinho, que é a base dele). A ordem entre as partes do 2.5D (a
   * saia, o braço de lá, o tronco, a colher, a cabeça) vem da câmera que grava (`restOrder`, a troca do `byDepth` na
   * gravação); sem ela, girada, só conta quem é da mesma parte (o caldo na concha, os dentes no focinho). A 1ª revisão de
   * 23/12 achou o caldo dentro da concha; a 2ª, a boca da Cuca caída por cima do focinho e, girando, a concha por cima do
   * coque e as garras boiando em cima do xale; a 3ª, fiapos da franja sumindo pelo teto de um ponto só (o risco agora é
   * cortado ponto a ponto) e a mão pulando no fim do giro da câmera (a ordem pela câmera que grava); a final, com a câmera
   * do outro lado da colher, a franja por cima do braço de lá, que fica do lado de cá (`nearPart`: ele só é teto para as
   * outras partes), e o fundo da boca, cortado ponto a ponto, virando uma placa por cima do focinho (a placa e a elipse
   * andam inteiras). Com `hand`, a peça é um
   * volume e só anda se for a mão na ponta do braço (`isHandOf`): no 2.5D a mão é pintada por cima do antebraço, e o
   * casco dele a cobria (a mão da colher sumia, de costas; de frente aparecia só um terço dela). Aí só a casca da mão
   * virada para a câmera é conferida, e ela anda inteira.
   */
  _overPaint(k, r, hand) {
    if (r.vE <= r.vS) return;
    const grp = this._grp, gk = grp[k], trust = this._trust, near = this._near, recs = this._recs;
    if (!trust && gk < 0) return;
    // (a base: até onde a frente de quem empurra pode estar. O volume só anda se for a mão na ponta do braço)
    const bj = this._baseOf(k), bo = bj >= 0 ? recs[bj] : null;
    if (hand && !(bo && isHandOf(this._items[k], this._items[bj]))) return;
    const box = this._box, x0 = box[k * 4], y0 = box[k * 4 + 1], x1 = box[k * 4 + 2], y1 = box[k * 4 + 3];
    const cands = this._cands, caps = this._caps;
    let nc = 0, np = 0, under = false;
    for (let j = 0, q = 0; j < this._items.length; j++, q += 4) {
      if (box[q] > x1 || box[q + 2] < x0 || box[q + 1] > y1 || box[q + 3] < y0) continue;
      const c = recs[j];
      if (j === k || !c || (j > k && c.free)) continue;
      // (sem a ordem das partes para esta câmera, só a mesma parte empurra; quem é de outra parte só é teto, se está na
      // frente da peça. O braço de lá do lado de cá — a colher na mão do outro lado — também só é teto para as outras
      // partes: a ordem dele vem de atrás do tronco, e os fiapos da franja passavam por cima dele, na revisão final)
      if (j < k && (trust || grp[j] === gk) && !(near >= 0 && grp[j] === near && gk !== near)) {
        under = true;
        // (inteiro atrás da peça inteira: não a empurra)
        if (farOf(c) - r.lo + OVER_EPS > 0) cands[nc++] = c;
      } else if (!c.free) {
        // (só volume ou braço é teto: a peça solta de outra parte podia estar escondida atrás da base da peça e a segurava
        // dentro dela — os dentes da Cuca caída, na 3ª revisão)
        caps[np++] = c;
      }
    }
    if (!under) return;
    // (até onde a frente de quem empurra pode estar: a frente da base, mais a folga)
    let top = Infinity;
    if (bo) {
      top = bo.hi + OVER_BASE;
      // (a base que é uma peça solta empurrada — a folha de antes, a semente de antes — passa adiante o limite que ela
      // tinha: a folha de cima do coque andava 0,5 cm em vez de 3,1 e ficava meio enterrada, na 3ª revisão)
      if (bo.free && bo.top > top) top = bo.top;
    }
    r.top = top;
    if (!nc) return;
    const { P, N, A, B, D } = this.out, V0 = VW[0], V1 = VW[1], V2 = VW[2];
    let shift = 0;
    const stride = hand ? 1 : Math.max(1, Math.ceil((r.vE - r.vS) / OVER_SAMPLES));
    for (let i = r.vS; i < r.vE; i += stride) {
      // (da mão, só a casca virada para a câmera: a de trás fica atrás dela mesma)
      if (hand && N[i * 3] * V0 + N[i * 3 + 1] * V1 + N[i * 3 + 2] * V2 <= 0) continue;
      const sa = A[i], sb = B[i], qd = D[i];
      aimAt(P, i, sa, sb);
      for (let j = 0; j < nc; j++) {
        const c = cands[j], b = c.id * 4;
        // (quem fica inteiro atrás do ponto, mais que o empurrão que já tem, não muda nada: 80% das contas, na revisão)
        if (farOf(c) - qd + OVER_EPS <= shift) continue;
        if (sa < box[b] || sa > box[b + 2] || sb < box[b + 1] || sb > box[b + 3]) continue;
        if (this._frontAlong(c) && Q[5] + OVER_EPS > shift && qd + Q[5] <= top) shift = Q[5] + OVER_EPS;
      }
    }
    if (!(shift > 0)) return;
    // o teto: em cada ponto da peça (todos: passar na frente de quem a cobre aparece), a frente de quem foi pintado depois
    // e está na frente dela ali. O risco (o fiapo da franja, a garra) anda ponto a ponto (a câmera é ortográfica: andar
    // pela linha de visão só muda a fundura; cortar o risco inteiro por um ponto escondia fiapos da franja de frente e os
    // fazia piscar andando, na 3ª revisão). A peça com área — a placa, a elipse — e a mão, um casco, andam inteiras (o
    // menor de todos): ponto a ponto, o triângulo entre um ponto cortado e um solto atravessava o teto, e o fundo da boca
    // virava uma placa escura por cima do focinho, cantando, na revisão final
    const single = np > 0 && !hand && this._items[k].kind === 'line';
    let lo = shift, moved = false;
    for (let i = r.vS; np > 0 && i < r.vE; i++) {
      const sa = A[i], sb = B[i], qd = D[i];
      aimAt(P, i, sa, sb);
      let s = single ? shift : lo;
      for (let j = 0; j < np; j++) {
        const c = caps[j], b = c.id * 4;
        // (inteiro na frente além do empurrão, ou inteiro atrás do ponto: não corta nada)
        if ((c.ell ? -Infinity : c.lo - 0.05) - qd - OVER_EPS >= s || farOf(c) <= qd) continue;
        if (sa < box[b] || sa > box[b + 2] || sb < box[b + 1] || sb > box[b + 3]) continue;
        if (this._capFront(c) && Q[5] > 0 && Q[5] - OVER_EPS < s) s = Q[5] - OVER_EPS;
      }
      if (single) {
        if (!(s > 0)) s = 0;
        else {
          moved = true;
          P[i * 3] += V0 * s;
          P[i * 3 + 1] += V1 * s;
          P[i * 3 + 2] += V2 * s;
        }
      } else if (!(s > 0)) return;
      if (s < lo) lo = s;
    }
    if (single) {
      if (!moved) return;
    } else {
      shift = lo;
      for (let i = r.vS * 3; i < r.vE * 3; i += 3) {
        P[i] += V0 * shift;
        P[i + 1] += V1 * shift;
        P[i + 2] += V2 * shift;
      }
    }
    // (o elipsoide da peça anda junto: a peça pintada depois dela, o caldo na concha, mede contra o lugar novo. A elipse
    // anda inteira; se uma peça com elipsoide andasse só em parte, ela passaria a medir pelos triângulos de verdade — o
    // elipsoide no lugar do ponto que menos andou escondia o crochê do nó do xale, na verificação da 3ª revisão)
    if (r.ell) {
      if (lo >= shift - 1e-9) for (let j = 0; j < 3; j++) r.ell[j] += VW[j] * lo;
      else r.ell = null;
    }
    // (o casco anda com o meio dele: os planos e a grade na tela continuam valendo; as funduras guardadas, não)
    for (let j = 0; j < 3; j++) r.c0[j] += VW[j] * lo;
    this._measure(r, false);
    this.overPushed++;
  }

  /**
   * A base da peça solta k: a última peça "de corpo" (volume, braço ou elipse; o tubo, fino, não) da mesma parte,
   * pintada antes dela e embaixo dela ou encostada nela na tela (a caixa) — onde o 2.5D a pintou: a concha do caldo, a
   * mão das garras, o focinho dos dentes, o xale da franja, o coque das folhas (não o graveto). Devolve o índice dela
   * (sem uma, -1).
   */
  _baseOf(k) {
    const grp = this._grp, kind = this._kind, box = this._box, gk = grp[k];
    // (encostada também conta: a garra sai da beirada da mão)
    const m = BASE_TOUCH, x0 = box[k * 4], y0 = box[k * 4 + 1], x1 = box[k * 4 + 2], y1 = box[k * 4 + 3];
    for (let j = k - 1; j >= 0; j--) {
      if (grp[j] !== gk || kind[j] > 3) continue;
      const q = j * 4;
      if (box[q] - m > x1 || box[q + 2] + m < x0 || box[q + 1] - m > y1 || box[q + 3] + m < y0) continue;
      return j;
    }
    return -1;
  }

  /**
   * A frente de quem é teto: a do volume-elipsoide é a desenhada (pela grade da tela, como a dos outros volumes), e não a
   * da conta — na beirada, a conta fica até 1,2 cm na frente dos triângulos e comia a folga do empurrão (o teste dele
   * passava por 0,0025 cm, na revisão final). O resto, como `_frontAlong`.
   */
  _capFront(c) {
    return c.ell ? this._lineGrid(c) >= 0 : this._frontAlong(c);
  }

  /** Quanto falta, pela linha de visão, do ponto Q até a frente do pedaço `c` (o furo de maior s): em Q[5]. false: passa fora. */
  _frontAlong(c) {
    if (c.ell) return lineEllipsoid(c.ell, false);
    if (!c.free) return this._lineGrid(c) >= 0;
    // (a peça solta ou o tubo: triângulo a triângulo, o furo mais para a câmera)
    const { P, I, A, B } = this.out, qx = Q[0], qy = Q[1], qz = Q[2], qa = Q[3], qb = Q[4], V0 = VW[0], V1 = VW[1], V2 = VW[2];
    let best = -Infinity;
    for (let f = c.iS; f < c.iE; f += 3) {
      const i = I[f], j = I[f + 1], k = I[f + 2];
      // (fora da caixa dele na tela)
      if ((A[i] > qa && A[j] > qa && A[k] > qa) || (A[i] < qa && A[j] < qa && A[k] < qa) || (B[i] > qb && B[j] > qb && B[k] > qb) || (B[i] < qb && B[j] < qb && B[k] < qb)) continue;
      const a = i * 3, b = j * 3, d = k * 3;
      const e1x = P[b] - P[a], e1y = P[b + 1] - P[a + 1], e1z = P[b + 2] - P[a + 2];
      const e2x = P[d] - P[a], e2y = P[d + 1] - P[a + 1], e2z = P[d + 2] - P[a + 2];
      const px = V1 * e2z - V2 * e2y, py = V2 * e2x - V0 * e2z, pz = V0 * e2y - V1 * e2x;
      const det = e1x * px + e1y * py + e1z * pz;
      if (Math.abs(det) < 1e-12) continue;
      const inv = 1 / det;
      const sx = qx - P[a], sy = qy - P[a + 1], sz = qz - P[a + 2];
      const u = (sx * px + sy * py + sz * pz) * inv;
      if (u < 0 || u > 1) continue;
      const wx = sy * e1z - sz * e1y, wy = sz * e1x - sx * e1z, wz = sx * e1y - sy * e1x;
      const v = (V0 * wx + V1 * wy + V2 * wz) * inv;
      if (v < 0 || u + v > 1) continue;
      const t = (e2x * wx + e2y * wy + e2z * wz) * inv;
      if (t > best) best = t;
    }
    Q[5] = best;
    return best > -Infinity;
  }

  /** Copia o quadro para a placa (a chefe maior: tudo em volta do pé, no tamanho dela; a boca do caldeirão: `pull`). */
  _flush(frame, pull) {
    const out = this.out;
    const nv = out.n, ni = out.ni;
    if (!this.capV || nv > this.capV || ni > this.capI) this._grow(Math.ceil(nv * 1.3) + 64, Math.ceil(ni * 1.3) + 192);
    const geo = this.mesh.geometry;
    const P = geo.attributes.position.array;
    const s = frame.size || 1;
    if (Math.abs(s - 1) < 1e-4) P.set(out.P.subarray(0, nv * 3));
    else {
      const O = out.P, fx = frame.foot.x, fy = frame.foot.z, fz = frame.foot.y;
      for (let i = 0; i < nv * 3; i += 3) {
        P[i] = fx + (O[i] - fx) * s;
        P[i + 1] = fy + (O[i + 1] - fy) * s;
        P[i + 2] = fz + (O[i + 2] - fz) * s;
      }
    }
    this.pulled = pull && frame.view ? pullInside(P, nv, pull, frame.view) : 0;
    // (a frente depois do puxão: o quadro das notas vai na frente do que foi puxado também — o rosto em cima do caldeirão,
    // com a câmera do outro lado)
    this.front = frame.view ? frontOf(P, nv, frame.foot, frame.view) : 0;
    geo.attributes.normal.array.set(out.N.subarray(0, nv * 3));
    mark(geo.attributes.position, nv * 3);
    mark(geo.attributes.normal, nv * 3);
    // (as cores e o índice repetem o quadro anterior na maior parte do tempo, parada ou mexendo: aí não sobem de novo —
    // metade dos bytes de cada quadro, segundo a revisão de 23/12)
    this.uploads = 2;
    if (!out.colorsOld || nv !== this.verts) {
      send(geo.attributes.cBase, out.CB, nv * 3);
      send(geo.attributes.cShade, out.CS, nv * 3);
      send(geo.attributes.cLit, out.CL, nv * 3);
      this.uploads += 3;
    }
    if (!out.trisOld || ni !== this.tris * 3) {
      send(geo.index, out.I, ni);
      this.uploads++;
    }
    out.colorsOld = out.trisOld = out.done = true;
    geo.setDrawRange(0, ni);
    this.verts = nv;
    this.tris = ni / 3;
  }

  _grow(capV, capI) {
    const old = this.mesh.geometry;
    const geo = new THREE.BufferGeometry();
    const dyn = (a) => a.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', dyn(new THREE.BufferAttribute(new Float32Array(capV * 3), 3)));
    geo.setAttribute('normal', dyn(new THREE.BufferAttribute(new Float32Array(capV * 3), 3)));
    for (const k of ['cBase', 'cShade', 'cLit']) geo.setAttribute(k, dyn(new THREE.BufferAttribute(new Uint8Array(capV * 3), 3, true)));
    // (índice de 16 bits enquanto couber: metade dos bytes)
    geo.setIndex(dyn(new THREE.BufferAttribute(capV <= 65535 ? new Uint16Array(capI) : new Uint32Array(capI), 1)));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e7);
    this.mesh.geometry = geo;
    this.inkMesh.geometry = geo;
    this.out.colorsOld = this.out.trisOld = false;
    old.dispose();
    this.capV = capV;
    this.capI = capI;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.slots.length = 0;
    this.owners.clear();
    this._recs.length = this._pool.length = this._slotOf.length = this._cands.length = this._caps.length = 0;
    this._cur = this.frame = null;
  }
}

/**
 * O ponto do pedaço mais para a câmera, com a folga do teste do triângulo: o furo pela linha de visão fica num triângulo
 * feito com os pontos dele, então nunca passa disso. O elipsoide é pela conta e pode passar dos pontos.
 */
function farOf(c) {
  return c.ell ? Infinity : c.hi + 0.05;
}
/** O ponto `i` da malha (com o lugar dele na tela) em Q. */
function aimAt(P, i, a, b) {
  Q[0] = P[i * 3];
  Q[1] = P[i * 3 + 1];
  Q[2] = P[i * 3 + 2];
  Q[3] = a;
  Q[4] = b;
}
/**
 * Os 17 pontos de um anel (elipse riscada), em PT. A elipse sem giro e achatada como um círculo deitado visto pela câmera
 * do 2.5D (o caldo subindo em volta do cabo) vira um círculo deitado; as outras ficam no plano da tela que gravou.
 */
function ringPts(it) {
  loadPts(it);
  const T = PT, cx = T[0], cy = T[1], cz = T[2];
  let ux = T[3], uy = T[4], uz = T[5], vx = T[6], vy = T[7], vz = T[8];
  if (Math.abs(it.rot) < 0.01 && it.ratio > 0.25 && it.ratio < 0.75) {
    const r = hyp3(ux, uy, uz);
    if (!unit(ux, 0, uz, R1)) {
      R1[0] = 1;
      R1[1] = 0;
    }
    ux = R1[0] * r;
    uy = 0;
    uz = R1[2] * r;
    vx = -R1[2] * r;
    vy = 0;
    vz = R1[0] * r;
  }
  for (let k = 0; k <= 16; k++) {
    const ph = (k / 16) * TAU, c = Math.cos(ph), s = Math.sin(ph);
    T[k * 3] = cx + (ux * c + vx * s);
    T[k * 3 + 1] = cy + (uy * c + vy * s);
    T[k * 3 + 2] = cz + (uz * c + vz * s);
  }
  return 17;
}
