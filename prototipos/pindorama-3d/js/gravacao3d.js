// A gravação do desenho 2.5D de um bicho (teste 3D, etapa 3: a Cuca; [arte], 23 a 26/12).
//
// O desenho 2.5D da Cuca (prototipos/pindorama-25d/js/creatures/cuca.js) já monta ela em 3D antes de achatar: cada
// volume (a saia, o vestido, o xale, a cabeça, o queixo, os calombos dos olhos...) é uma nuvem de pontos 3D (cm) que passa
// pela câmera e vira o casco na tela; os braços são tubos entre dois pontos 3D; a colher, as sobrancelhas e os gravetos do
// coque são riscos entre pontos 3D; os olhos, a boca e os outros detalhes são pintados por cima de um volume. Aqui o
// desenho roda inteiro com uma câmera que GRAVA e um canvas de mentira (sem mexer no cuca.js): cada ponto que passa pela
// câmera fica guardado junto com o ponto 3D de onde veio, e cada coisa que seria pintada vira uma peça da lista:
//   - 'vol': um volume (a nuvem de pontos dele e os tons); 'limb': um braço; 'fur': um contorno de pelo (o cabelo, o coque);
//   - 'poly' e 'ell': um polígono e uma elipse cheios; 'line' e 'ring': um risco (ou os tracinhos dele) e uma elipse riscada;
//   - 'tube': um risco de tinta com a cor por cima, no mesmo caminho (a colher, as sobrancelhas, os gravetos);
//   - 'glow': um degradê redondo (o brilho da colher cheia, o clarão do desmaio).
// E `seq` tem a ordem em que tudo foi pintado, que é a ordem em que a malha (bicho3d.js) desenha.
//
// A câmera que grava: a mão da colher é a que o 2.5D escolhe na câmera de sempre (girar a câmera 3D não troca a colher
// de mão; com o giro em 0 fica igual ao 2.5D), e o resto é pintado olhando de onde a câmera do jogo olha (o 2.5D só pinta
// cada detalhe do lado que a câmera vê: o olho, a linha da boca, o avental, o remendo da saia; assim a Cuca 3D mostra o
// que o 2.5D mostraria daquele ângulo). Sem a câmera do jogo, olhando a cara dela.
import { installYaw } from './camera3d.js';

/**
 * O comprimento de um vetor. O Math.hypot não vira código em linha no V8 (umas 9 vezes mais lento, e cria lixo); aqui são
 * centímetros, sem risco de estouro, que é a proteção que ele dá.
 */
const hyp2 = (x, y) => Math.sqrt(x * x + y * y);
const hyp3 = (x, y, z) => Math.sqrt(x * x + y * y + z * z);
const TAU = Math.PI * 2;
const K = Math.SQRT1_2;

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
/** A claridade da cor (0 a 1). */
const lum = (c) => (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255;

// ---------------------------------------------------------------- a fita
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
export function room(list, need) {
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
  blunt: false,
  /**
   * O volume dono dos detalhes que estão sendo pintados agora (o lugar dele na lista de peças; −1: nenhum), se são de
   * dentro dele (`inside`, com a sombra dele) ou por cima (`after`), e onde a fita estava quando começaram.
   */
  owner: -1,
  shaded: false,
  start: 0,
  /**
   * Quantas coisas do desenho a gravação não entendeu (`missed`): com alguma, o view3d.js devolve o bicho ao quadro do
   * 2.5D, em vez de mostrar ele sem um pedaço.
   */
  miss: 0,
  /**
   * A parte do bicho que está pintando agora (o índice dela em `parts().groups`; -1 fora delas). O 2.5D pinta as partes na
   * ordem da câmera de sempre; dentro de uma parte, o desenho segue a câmera que grava.
   */
  group: -1,
  /** Onde começa, na fita, a nuvem do último volume pedido (o risco sem ponto gravado logo depois dele é dele). */
  volFrom: 0,
  /** O contorno de pelo pedido para a próxima pintura (os pontos na tela), ou null. */
  fur: null,
  /** O giro da câmera que grava (cosseno e seno) e o "para a câmera" dela. */
  c: 1,
  s: 0,
  V: null,
};
/** Os eixos da tela da câmera que grava, no mundo (unitários, 1 cm no plano da tela): R (para a direita) e D (para baixo). */
const AXES = new Float64Array(6);
/** O 2.5D pintou algo que a gravação não sabe guardar (uma cor com nome, um degradê reto, um texto, um recorte...). */
const missed = () => {
  CAP.miss++;
};

/** Uma peça gravada: os pontos ficam nas listas do quadro (o volume é um trecho da fita, `P`; o resto fica em `Q`). */
class Item {
  constructor(frame) {
    this.frame = frame;
    /**
     * 'vol' (volume), 'limb' (braço), 'fur' (pelo), 'poly', 'line', 'tube' (risco com contorno), 'ell' (elipse), 'ring'
     * (anel) ou 'glow' (degradê redondo).
     */
    this.kind = '';
    /** O lugar dela na lista do quadro e a parte do bicho (-1: fora delas; AFTER: por cima do bicho pronto). */
    this.id = 0;
    this.group = -1;
    /** O 1º ponto dela na lista e quantos são (a elipse, o anel e o brilho: o meio e os dois eixos; o pelo: o meio e a volta). */
    this.at = 0;
    this.np = 0;
    /** Do volume, do braço e do pelo: os tons; do braço, os raios das pontas (cm). */
    this.look = null;
    this.r0 = 0;
    this.r1 = 0;
    /** Do braço: a ponta de cá é reta (a boca da manga), sem a bola. */
    this.blunt = false;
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
    /** Os tons (`look`) clareados pelo clarão do golpe. */
    this.tint = null;
    /** A cor e a transparência do contorno (null: a tinta de sempre). */
    this.inkCol = null;
    this.inkA = 1;
    /** Do risco: onde começam e quantos são os trechos dele (o fim de cada um em `frame.R`, em pontos, a partir de `at`). */
    this.run = 0;
    this.nr = 0;
    /** O brilho em volta (o shadowBlur): o alcance (cm) e a cor com a transparência; do brilho solto, a cor e a da beirada. */
    this.glow = 0;
    this.glowCol = null;
    /** Soma luz ('lighter')? */
    this.add = false;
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
    /** O fim de cada trecho dos riscos e quantos há. */
    this.R = new Int32Array(512);
    this.nr = 0;
    /** A ordem da pintura: os lugares das peças em `items`. */
    this.seq = new Int32Array(256);
    this.nseq = 0;
    this.miss = 0;
    this.foot = { x: 0, y: 0, z: 0 };
    this.size = 1;
    this.view = null;
    /** A colher: a parte do desenho que é ela com a mão (`group`; -1: não tem) e o lugar da concha (cm, do jogo). */
    this.tool = { group: -1, x: 0, y: 0, z: 0 };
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
    it.blunt = false;
    it.owner = CAP.owner;
    it.shaded = CAP.owner >= 0 && CAP.shaded;
    it.col = null;
    it.a = 1;
    it.path = 0;
    it.w = it.ink = 0;
    it.inkLine = false;
    it.rot = 0;
    it.ratio = 1;
    it.tint = null;
    it.inkCol = null;
    it.inkA = 1;
    it.run = this.nr;
    it.nr = 0;
    it.glow = 0;
    it.glowCol = null;
    it.add = false;
    this.items.push(it);
    return it;
  }
  /** O fim de mais um trecho do risco `it` (em pontos dele). */
  cut(it, end) {
    this.R = room(this.R, this.nr + 1);
    this.R[this.nr++] = end;
    it.nr++;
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
 * A câmera que grava (uma por PD): a mesma conta do 2.5D (ortográfica, no zoom do jogo: `zoom` px = 1 cm no plano da
 * tela), apontada a cada quadro para a cara do bicho. Durante a pose (`_rig`), o "para a câmera" é o da câmera de sempre: é por ele que
 * a Cuca escolhe a mão da colher.
 */
function captureCam(PD) {
  let cam = CAMS.get(PD);
  if (cam) return cam;
  cam = new PD.IsoCamera();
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
 * A fundura de um ponto na ordem das partes, vista da câmera que grava (`V`): a conta do `byDepth` do creature.js
 * ((x + y)·K + z·0,15, a da câmera de sempre), com o (x + y) trocado pela mesma direção vista desta câmera. null se a
 * câmera não serve.
 */
function depthFrom(PD, cam, V) {
  const K = PD.ISO_K * cam.cosP;
  const h = V ? hyp3(V.x, V.y, 0) : 0;
  if (!Number.isFinite(K) || !(h > 1e-6)) return null;
  const ux = (V.x / h) * Math.SQRT2, uy = (V.y / h) * Math.SQRT2;
  return (p) => (p.x * ux + p.y * uy) * K + p.z * 0.15;
}
/** A fundura de uma parte do desenho: a do ponto dela, com a folga que o 2.5D dá (`bias`). */
const partDepth = (g, depth) => depth(g.ref || g.balls[0].c) + (g.bias || 0);
/**
 * A ordem das partes pela câmera que grava: na de sempre dá a mesma do `byDepth`; girada, a que o 2.5D usaria se
 * desenhasse daqui (a de ver o bicho girado na câmera de sempre). null se a câmera não serve (aí fica a do 2.5D).
 */
function orderFrom(PD, cam, groups, V) {
  const depth = depthFrom(PD, cam, V);
  if (!depth || !Array.isArray(groups)) return null;
  const sorted = groups.filter((g) => g.balls.length || g.paint).map((g) => ({ g, d: partDepth(g, depth) }));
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
  if (n < 1 || at < 0) return missed();
  const { X, Y } = TAPE;
  for (let i = 0; i < n; i++) {
    if (X[at + i] !== flat[2 * i] || Y[at + i] !== flat[2 * i + 1]) return missed();
  }
  // (onde começa a nuvem do último volume: o risco sem ponto gravado logo depois dele é dele, como as garras da mão)
  CAP.volFrom = at;
  CAP.pending = 1;
  CAP.pa = at;
  CAP.pn = n;
}

/** O tubo de um braço: as duas pontas (gravadas) e os raios (px da tela). */
function limbOf(pts, rads) {
  const a = pts && pts[0] ? recAt(pts[0].x, pts[0].y) : -1;
  const b = pts && pts[1] ? recAt(pts[1].x, pts[1].y) : -1;
  CAP.pending = 0;
  if (a < 0 || b < 0 || !rads) return missed();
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

/** O volume `look` clareado pelo clarão do golpe (`flash`, em passos de 0,1, como o `tint` do creature.js), guardado. */
const FLASHED = new WeakMap();
function flashed(look, flash) {
  const q = Math.round(flash * 10);
  if (!(q > 0) || !look) return look;
  let m = FLASHED.get(look);
  if (!m) FLASHED.set(look, (m = []));
  if (m[q]) return m[q];
  const b = parseColor(look.base), k = q / 10;
  const mix = (v) => Math.round(v + (255 - v) * k);
  return (m[q] = b ? { ...look, base: `rgb(${mix(b[0])}, ${mix(b[1])}, ${mix(b[2])})` } : look);
}

/** O que o paintLit do 2.5D faria, gravado: o volume (ou braço, ou pelo) pendente e os detalhes dele, com o dono marcado. */
function paintCaptured(ctx, look, ink, flash, opts) {
  const f = CAP.frame, kind = CAP.pending, fur = CAP.fur;
  CAP.pending = 0;
  CAP.fur = null;
  let id = -1;
  if (kind) {
    let it;
    if (kind === 1 && fur) it = furItem(f, fur);
    else if (kind === 1) it = f.add('vol', CAP.pa, CAP.pn);
    else {
      it = f.add('limb', f.putRec(CAP.pa), 2);
      f.putRec(CAP.pb);
      it.r0 = CAP.r0;
      it.r1 = CAP.r1;
      it.blunt = CAP.blunt;
    }
    it.look = look;
    it.tint = flashed(look, flash);
    it.ink = ink > 0 ? ink / CAP.cam.zoom : 0;
    // (o volume não é detalhe de ninguém, mesmo pedido de dentro de outro)
    it.owner = -1;
    it.shaded = false;
    id = it.id;
  } else missed();
  // (o que um detalhe muda no canvas acaba com ele, como no paintLit)
  ctx.save();
  if (opts && typeof opts.inside === 'function') paintDetails(opts.inside, ctx, id, true);
  if (opts && typeof opts.after === 'function') paintDetails(opts.after, ctx, id, false);
  ctx.restore();
  return null;
}

/**
 * O contorno de pelo (furOutline: as bases `V` e as pontas `T` das mechas, na tela) como peça: 4 pontos por mecha, os
 * mesmos do `furTrace`, no plano da tela e na fundura do meio da nuvem dele.
 */
function furItem(f, fur) {
  const { V, T, n, len } = fur, b = len * 0.18, P = f.P, a0 = CAP.pa, np = CAP.pn;
  let x = 0, y = 0, z = 0, sx = 0, sy = 0;
  for (let i = a0; i < a0 + np; i++) {
    x += P[i * 3];
    y += P[i * 3 + 1];
    z += P[i * 3 + 2];
    sx += TAPE.X[i];
    sy += TAPE.Y[i];
  }
  x /= np;
  y /= np;
  z /= np;
  sx /= np;
  sy /= np;
  const zm = CAP.cam.zoom, at = f.nq;
  const put = (px, py) => {
    const dx = (px - sx) / zm, dy = (py - sy) / zm;
    f.put(x + dx * AXES[0] + dy * AXES[3], y + dx * AXES[1] + dy * AXES[4], z + dx * AXES[2] + dy * AXES[5]);
  };
  // (o primeiro ponto é o meio)
  put(sx, sy);
  const q = (p, c, e, t) => (1 - t) * (1 - t) * p + 2 * (1 - t) * t * c + t * t * e;
  for (let k = 0; k < n; k++) {
    const a = V[k], t = T[k], c = V[(k + 1) % n];
    put(a.x, a.y);
    if (t.sharp) {
      put(q(a.x, (a.x + t.x) / 2 + t.nx * b, t.x, 0.5), q(a.y, (a.y + t.y) / 2 + t.ny * b, t.y, 0.5));
      put(t.x, t.y);
      put(q(t.x, (t.x + c.x) / 2 + t.nx * b, c.x, 0.5), q(t.y, (t.y + c.y) / 2 + t.ny * b, c.y, 0.5));
    } else {
      const cx = 2 * t.x - (a.x + c.x) / 2, cy = 2 * t.y - (a.y + c.y) / 2;
      for (const u of [0.25, 0.5, 0.75]) put(q(a.x, cx, c.x, u), q(a.y, cy, c.y, u));
    }
  }
  return f.add('fur', at, f.nq - at);
}

/** O tubo na tela que ninguém olha durante a gravação (só a pintura, trocada, usaria). */
const NO_LIMB = { L: [], R: [], end: null, poly: [], pts: [], rads: [] };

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
    CP.limbShape = function (pts, rads, cap) {
      if (!CAP.on) return limb0.apply(this, arguments);
      CAP.blunt = cap === false;
      limbOf(pts, rads);
      return NO_LIMB;
    };
  }
  if (typeof fur0 === 'function') {
    CP.furOutline = function (poly, ...rest) {
      if (!CAP.on) return fur0.apply(this, arguments);
      // (o casco na tela não foi feito, na gravação: aqui ele faz falta)
      const fur = poly.length < 6 ? null : fur0.call(this, hull0.call(SH, poly), ...rest);
      if (fur && fur.n >= 3 && !fur.open) CAP.fur = fur;
      return fur;
    };
  }
  CP.paintLit = function (ctx, cam, trace, look, k, ink, flash, opts) {
    if (!CAP.on) return lit0.apply(this, arguments);
    return paintCaptured(ctx, look, ink, flash, opts);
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
  /** Um pedaço de elipse (do ângulo a0 ao a1): os pontos dele, seguindo o trecho que já houver, como no canvas. */
  arc(x, y, rx, ry, rot, a0, a1) {
    const n = Math.max(3, Math.ceil(Math.abs(a1 - a0) / 0.35)), c = Math.cos(rot), s = Math.sin(rot);
    for (let i = 0; i <= n; i++) {
      const t = a0 + ((a1 - a0) * i) / n, u = Math.cos(t) * rx, v = Math.sin(t) * ry;
      const px = x + u * c - v * s, py = y + u * s + v * c;
      if (!i && !this.ns) this.move(px, py);
      else this.add(px, py);
    }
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
    // de outra parte, até 70 cm fora — a 3ª revisão. A haste da nota da cantiga: o último gravado, que é a cabeça dela; o
    // mais perto na tela podia ser de outra nota, até 1,2 m fora — a revisão de 26/12)
    const from = Math.max(0, TAPE.n - 32, CAP.volFrom), last = TAPE.n - 1;
    if (CAP.group === AFTER && last >= 0 && TAPE.G[last] === AFTER) e = last;
    else if (CAP.group >= 0) e = nearest(x, y, from, CAP.group);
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

/** A transparência mínima do que vale a pena desenhar. */
const LEAST_ALPHA = 0.03;
function emitFill(path, st) {
  if (!path.id) return;
  const add = st.comp === 'lighter';
  if (!add && st.comp !== 'source-over') return missed();
  const f = CAP.frame;
  ANCH.path = null;
  if (st.fill && st.fill.grad) {
    // um brilho: o degradê redondo do canvas, com a cor do meio e a da beirada
    const g = st.fill.grad, c0 = parseColor(g.c0), c1 = parseColor(g.c1);
    if (!c0 || !c1 || path.ne !== 1 || path.ns) return missed();
    if (Math.max(c0[3], c1[3]) * st.alpha < LEAST_ALPHA) return;
    const at = liftOval(path, 0);
    if (at < 0) return;
    const it = f.add('glow', at, 3);
    it.col = c0;
    it.glowCol = c1;
    it.a = st.alpha;
    it.add = add;
    it.path = path.id;
    return;
  }
  const col = parseColor(st.fill);
  if (!col) return st.fill === 'transparent' ? undefined : missed();
  const a = col[3] * st.alpha;
  if (a < LEAST_ALPHA) return;
  const halo = st.blur > 0 ? parseColor(st.halo) : null;
  const dress = (it) => {
    it.col = col;
    it.a = a;
    it.add = add;
    it.path = path.id;
    if (halo) {
      it.glow = st.blur / CAP.cam.zoom;
      it.glowCol = halo;
    }
  };
  for (let s = 0; s < path.ns; s++) {
    const n = path.end(s) - path.from[s];
    if (n < 3) continue;
    const at = liftSub(path, s);
    if (at < 0) continue;
    dress(f.add('poly', at, n));
  }
  for (let i = 0; i < path.ne; i++) {
    const it = emitOval(path, i, 'ell', col, a);
    if (it) dress(it);
  }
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
  if (!path.id) return;
  if (st.comp !== 'source-over') return missed();
  const col = parseColor(st.stroke);
  if (!col) return st.stroke === 'transparent' ? undefined : missed();
  const a = col[3] * st.alpha;
  const w = st.width / CAP.cam.zoom;
  const f = CAP.frame, out = f.items, id = path.id;
  const last = out.length ? out[out.length - 1] : null;
  if (!st.dash) {
    // o contorno do que acabou de ser pintado (o mesmo caminho): metade do risco fica para fora da beirada
    if (last && last.path === id && (last.kind === 'poly' || last.kind === 'ell') && a > 0.5) {
      for (let i = out.length - 1; i >= 0 && out[i].path === id; i--) {
        out[i].ink = w * 0.75;
        out[i].inkCol = col;
        out[i].inkA = a;
      }
      return;
    }
    // a tinta e depois a cor por cima, no mesmo caminho (a colher, as sobrancelhas, os gravetos): um tubo com contorno
    if (last && last.path === id && last.kind === 'line' && last.inkLine && w < last.w && a > 0.5) {
      last.kind = 'tube';
      last.ink = (last.w - w) / 2;
      last.w = w;
      last.col = col;
      last.a = a;
      return;
    }
  }
  if (a < LEAST_ALPHA) return;
  ANCH.path = null;
  const it = f.add('line', f.nq, 0);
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
    if (st.dash) dashes(f, it, at, n, st.on / CAP.cam.zoom, st.off / CAP.cam.zoom);
    else f.cut(it, f.nq - it.at);
  }
  if (!it.nr) out.pop();
  else {
    it.np = f.nq - it.at;
    it.col = col;
    it.a = a;
    it.path = id;
    it.w = w;
    it.inkLine = lum(col) < 0.12 && a > 0.9;
    if (st.blur > 0) {
      it.glow = st.blur / CAP.cam.zoom;
      it.glowCol = parseColor(st.halo);
    }
  }
  if (st.dash) return path.ne ? missed() : undefined;
  for (let i = 0; i < path.ne; i++) {
    const it = emitOval(path, i, 'ring', col, a);
    if (it) it.w = w;
  }
}
/** A folga (cm) para um tracinho que acaba bem no canto. */
const DASH_EPS = 1e-6;
/** Rascunho do trecho que vira tracejado. */
let DASH = new Float64Array(3 * 64);
/**
 * Troca o trecho de `n` pontos que acabou de entrar em `Q` (a partir de `at`) pelos tracinhos dele. `on` e `off` são
 * medidos na tela (cm), como no canvas: no pano que vira de lado, o tracinho não encolhe.
 */
function dashes(f, it, at, n, on, off) {
  if (!(on > 0) || !(off > 0)) return;
  DASH = room(DASH, n * 3);
  const D = DASH, V = CAP.V;
  D.set(f.Q.subarray(at * 3, (at + n) * 3));
  f.nq = at;
  const step = on + off;
  // (s: quanto já andou; cada tracinho vai de k·step a k·step + on. Com uma folga de um milésimo de milésimo de cm: a costura
  // do remendo do xale tem 9 cm de lado e tracinhos de 1,8, e o arredondamento decidia, a cada quadro, se o tracinho
  // acabava no canto ou virava a quina com um pedaço de tamanho zero; mudava o número de pontos da peça, e as cores e os
  // triângulos do bicho inteiro subiam para a placa de vídeo à toa: 29/12)
  let s = 0, open = false;
  for (let i = 0; i + 1 < n; i++) {
    const a = i * 3, b = a + 3, dx = D[b] - D[a], dy = D[b + 1] - D[a + 1], dz = D[b + 2] - D[a + 2];
    const deep = dx * V.x + dy * V.y + dz * V.z, l = hyp3(dx - V.x * deep, dy - V.y * deep, dz - V.z * deep);
    if (!(l > 1e-6)) continue;
    let t = 0;
    while (t < l) {
      const r = (s + t) % step, in0 = r > step - DASH_EPS ? 0 : Math.abs(r - on) < DASH_EPS ? on : r;
      const run = in0 < on ? on - in0 : step - in0, e = t + run > l - DASH_EPS ? l : t + run;
      if (in0 < on) {
        if (!open) f.put(D[a] + (dx * t) / l, D[a + 1] + (dy * t) / l, D[a + 2] + (dz * t) / l);
        open = true;
        // (acabou o tracinho, ou o ponto do meio dele, numa quina)
        f.put(D[a] + (dx * e) / l, D[a + 1] + (dy * e) / l, D[a + 2] + (dz * e) / l);
        if (e < l || run <= l - t + DASH_EPS) {
          f.cut(it, f.nq - it.at);
          open = false;
        }
      }
      t = e + 1e-9;
    }
    s += l;
  }
  if (open) f.cut(it, f.nq - it.at);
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
    this.on = this.off = 0;
    this.blur = 0;
    this.halo = 'transparent';
    this.comp = 'source-over';
  }
  copy(o) {
    this.fill = o.fill;
    this.stroke = o.stroke;
    this.width = o.width;
    this.alpha = o.alpha;
    this.dash = o.dash;
    this.on = o.on;
    this.off = o.off;
    this.blur = o.blur;
    this.halo = o.halo;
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
    get shadowBlur() {
      return st.blur;
    },
    set shadowBlur(v) {
      if (Number.isFinite(v) && v >= 0) st.blur = v;
    },
    get shadowColor() {
      return st.halo;
    },
    set shadowColor(v) {
      st.halo = v;
    },
    get shadowOffsetX() {
      return 0;
    },
    set shadowOffsetX(v) {
      if (v) missed();
    },
    get shadowOffsetY() {
      return 0;
    },
    set shadowOffsetY(v) {
      if (v) missed();
    },
    get filter() {
      return 'none';
    },
    set filter(v) {
      if (v && v !== 'none') missed();
    },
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
      if (d && d.length > 2) missed();
      st.dash = !!(d && d.length);
      st.on = st.dash ? d[0] : 0;
      st.off = st.dash ? d[d.length > 1 ? 1 : 0] : 0;
    },
    getLineDash() {
      return st.dash ? [st.on, st.off] : [];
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
    arc(x, y, r, a0 = 0, a1 = TAU) {
      ctx.ellipse(x, y, r, r, 0, a0, a1);
    },
    ellipse(x, y, rx, ry, rot, a0 = 0, a1 = TAU) {
      if (!main.id) main.begin(++pathN);
      if (Math.abs(a1 - a0) >= TAU - 1e-6) main.oval(x, y, rx, ry, rot || 0);
      else main.arc(x, y, rx, ry, rot || 0, a0, a1);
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
    // (fill('evenodd') fura uma forma com a outra, e fill(Path2D) é a forma do paintLit: a gravação não faz nenhum dos dois)
    fill(p) {
      if (p === undefined || p === 'nonzero' || (p === 'evenodd' && main.ns + main.ne < 2)) emitFill(main, st);
      else missed();
    },
    stroke(p) {
      if (p === undefined) emitStroke(main, st);
      else missed();
    },
    // (o desenho do bicho não usa recorte, transformação, texto nem imagem; se um dia usar, a gravação não acompanha)
    clearRect: missed,
    clip: missed,
    translate: missed,
    scale: missed,
    rotate: missed,
    transform: missed,
    setTransform: missed,
    resetTransform() {},
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    createRadialGradient: () => {
      // (o da pintura dos bichos: do meio à beirada, duas cores)
      const grad = { c0: null, c1: null };
      return {
        grad,
        addColorStop(t, c) {
          const k = t <= 0.5 ? 'c0' : 'c1';
          if (grad[k] !== null) missed();
          grad[k] = c;
        },
      };
    },
    // (o degradê reto e a estampa não têm cor que a gravação leia: quem pintar com eles conta como falha)
    createLinearGradient: () => ({ addColorStop() {} }),
    createPattern: () => null,
    fillText: missed,
    strokeText: missed,
    measureText: () => ({ width: 0 }),
    drawImage: missed,
    isPointInPath: () => false,
  };
  return ctx;
}
const CTX = makeCtx();

/** A "parte" do que o 2.5D pinta por cima do bicho pronto (`parts().after`: as notas da cantiga, as faíscas do desmaio). */
export const AFTER = -2;

/** A peça é o braço que começa no ombro `sh`? */
function limbAt(it, sh) {
  if (!sh || it.kind !== 'limb') return false;
  const Q = it.frame.Q, a = it.at * 3;
  return Q[a] === sh.x && Q[a + 1] === sh.y && Q[a + 2] === sh.z;
}
/** Quanto o 2.5D apaga as notas que passam atrás da Cuca (`_paintNotes`, cuca.js). */
const NOTE_FAR = 0.55;
/**
 * A ordem da pintura (`frame.seq`): a do 2.5D, com dois acertos.
 * As notas da cantiga, que rodam em volta dela (o que tem brilho em volta, do que ele pinta por cima do bicho pronto): as
 * que passam atrás vão antes do corpo e somem atrás dele, em qualquer câmera. No 2.5D elas passam por cima, apagadas: é a
 * única diferença de propósito na câmera de sempre. O apagado delas ele conta com essa câmera; aqui, com a que gravou.
 * A colher na mão do outro lado (`arms`, armsOf), só com a câmera girada: os dois braços trocam de lugar na ordem. O de
 * cá sai de baixo do xale, e o resto dele (o antebraço, a mão) vai para o lugar que a fundura da mão pede, como o 2.5D
 * faz com o da colher: por cima do tronco ou, com a mão nas costas de quem está de frente, atrás dele. O de lá vai para
 * trás do vestido.
 */
function paintOrder(frame, arms) {
  const items = frame.items, n = items.length;
  frame.seq = room(frame.seq, n);
  const seq = frame.seq;
  let m = 0;
  const V = CAP.V, back = [], front = [];
  // (as peças de uma nota, com a mesma cor e transparência, vão juntas)
  let col = null, a = -1, far = false, faded = false;
  for (let k = 0; k < n; k++) {
    const it = items[k];
    if (it.group !== AFTER) continue;
    if (!(it.glow > 0)) {
      front.push(k);
      continue;
    }
    if (it.col !== col || it.a !== a) {
      const dx = frame.Q[it.at * 3] - frame.foot.x, dy = frame.Q[it.at * 3 + 1] - frame.foot.y;
      far = dx * V.x + dy * V.y < 0;
      faded = dx + dy < 0;
      col = it.col;
      a = it.a;
    }
    if (far !== faded) it.a *= far ? NOTE_FAR : 1 / NOTE_FAR;
    (far ? back : front).push(k);
  }
  for (const k of back) seq[m++] = k;
  const up = arms ? items.findIndex((it) => limbAt(it, arms.near)) : -1;
  const low = arms ? items.findIndex((it) => limbAt(it, arms.far)) : -1;
  if (up < 0 || low < 0 || items[up].group === items[low].group) {
    for (let k = 0; k < n; k++) if (items[k].group !== AFTER) seq[m++] = k;
  } else {
    const gn = items[up].group, gt = items[low].group;
    let placed = false;
    const rest = () => {
      placed = true;
      for (let j = 0; j < n; j++) if (items[j].group === gn && j !== up) seq[m++] = j;
    };
    for (let k = 0, g = null; k < n; k++) {
      const was = g;
      g = items[k].group;
      if (g === gn || g === AFTER) continue;
      if (g !== was) {
        // (começou uma parte que está mais para cá do que a mão: o antebraço e ela vão antes)
        if (!placed && arms.depths[g] > arms.hand) rest();
        // (começou o tronco: o braço de lá antes do vestido; e no lugar dele, o de cá)
        if (g === gt) seq[m++] = low;
      }
      seq[m++] = k === low ? up : k;
    }
    if (!placed) rest();
  }
  for (const k of front) seq[m++] = k;
  frame.nseq = m;
}

/**
 * Grava um quadro do desenho do bicho (o `parts(cam).paint` do 2.5D, com o clarão do golpe, e o `after`) e devolve ele: as
 * peças (`items`; os detalhes com `owner` = o lugar, na lista, do volume onde foram pintados), a ordem da pintura (`seq`,
 * `nseq`), quantas coisas a gravação não entendeu (`miss`), o pé, o tamanho e a direção da câmera que gravou (`view`).
 * `view`: de onde a câmera do jogo olha (o `toCamera` dela, unitário, para a câmera); sem ele, olhando a cara do bicho.
 * `old`: um quadro desta função que quem chama não usa mais (o de antes, do mesmo bicho): as listas dele são
 * reaproveitadas e ele passa a ser o novo. Sem ele, um quadro novo.
 * `zoom`: o da câmera do jogo (px por cm). As peças saem em cm em qualquer zoom, mas o 2.5D pinta diferente em cada um: os
 * riscos têm no mínimo 1 px (no celular em pé, 1 px são uns 3 cm) e, de longe, ela vai sem as garras, as costuras do xale e
 * as escamas do focinho. Gravada sempre no zoom 1, no celular a Cuca 3D ficava com os riscos finos demais e a colher grossa.
 * Nada do bicho muda (a pose só é lida; o `__parts` que o view3d guarda para a sombra no fogo fica o de antes).
 */
export function captureCreature(PD, c, view = null, old = null, zoom = 1) {
  installCapture(PD);
  const cam = captureCam(PD);
  cam.zoom = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  const keep = c.__parts;
  const hadRig = Object.prototype.hasOwnProperty.call(c, '_rig');
  const ownRig = c._rig;
  const frame = old instanceof Frame ? old : new Frame();
  frame.items.length = 0;
  frame.nq = 0;
  frame.nr = 0;
  TAPE.n = 0;
  TAPE.HEAD.fill(-1);
  CAP.cam = cam;
  CAP.frame = frame;
  CAP.volFrom = 0;
  CAP.pending = 0;
  CAP.fur = null;
  CAP.owner = -1;
  CAP.miss = 0;
  CAP.group = -1;
  aim(cam, cam.__rest);
  // (a mão da colher é a que a câmera de sempre escolhe; com a câmera girada para o outro lado, o 2.5D poria a colher
  // na outra mão, e o braço que ele pinta atrás do tronco — o de lá — fica do lado de cá: `paintOrder`)
  let rig = null, otherHand = false;
  // (daqui até o `try` a gravação ainda está desligada: um erro na troca não pode deixar ela ligada, ou o 2.5D de todo
  // bicho perderia os volumes)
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
      rig = R;
      otherHand = sideFlipped(R, CAP.V);
      return R;
    };
  }
  let groups = null, paints = null, wrapped = null;
  // (a ordem das partes: o 2.5D a faz sempre da câmera de sempre; a gravação a troca, enquanto pinta, pela mesma conta
  // feita da câmera que grava. Assim, girada, quem fica na frente de quem é o do 2.5D desenhado daqui. Sem a troca, de
  // outro bicho ou do `PD.creatures` congelado, a ordem só vale perto da câmera de sempre)
  const lib = PD.creatures;
  const ownOrder = lib && typeof lib.byDepth === 'function' ? lib.byDepth : null;
  let swapped = false;
  try {
    CAP.on = true;
    const parts = c.parts(cam);
    if (parts && typeof parts.paint === 'function') {
      // (cada parte marca as peças dela: a âncora de uma peça solta é da mesma parte, e os braços trocam de lugar na ordem
      // por parte. O `paint` de cada uma volta a ser o dela no fim)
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
          return o;
        };
        try {
          lib.byDepth = mine;
        } catch (e) {
          // (congelado: fica a ordem do 2.5D)
        }
        swapped = lib.byDepth === mine;
      }
      parts.paint(CTX.reset(), typeof c.flash === 'function' ? c.flash() : 0);
      if (typeof parts.after === 'function') {
        CAP.group = AFTER;
        parts.after(CTX.reset());
      }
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
  frame.miss = CAP.miss;
  frame.foot.x = c.pos.x;
  frame.foot.y = c.pos.y;
  frame.foot.z = c.groundZ || 0;
  frame.size = Number.isFinite(c.size) && c.size > 0 ? c.size : 1;
  frame.view = CAP.V;
  paintOrder(frame, otherHand ? armsOf(PD, cam, groups, rig) : null);
  // (a colher: a parte que o 2.5D ordena pela mão dela, e onde está a concha. Outro bicho não tem: -1)
  const tool = frame.tool, bowl = rig && rig.bowl;
  tool.group = bowl && groups ? groups.findIndex((g) => g && g.ref === rig.handL) : -1;
  if (tool.group >= 0) {
    tool.x = bowl.x;
    tool.y = bowl.y;
    tool.z = bowl.z;
  }
  return frame;
}

/**
 * Os braços, com a colher na mão do outro lado (paintOrder): o ombro do que ficou do lado de cá (`near`) e o do braço da
 * colher (`far`), a fundura da mão de cá, com a mesma folga que o 2.5D dá à da colher (9 cm, `parts`), e a de cada parte.
 */
function armsOf(PD, cam, groups, R) {
  const depth = depthFrom(PD, cam, CAP.V);
  if (!depth || !groups || !Array.isArray(R.sh) || !R.handR) return null;
  return { near: R.sh[1], far: R.sh[0], hand: depth(R.handR) + 9, depths: groups.map((g) => partDepth(g, depth)) };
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

/** Quantas peças de cada tipo (para os testes). */
export function summarize(frame) {
  const n = {};
  for (const it of frame.items) {
    const k = it.owner >= 0 ? `${it.kind}@` : it.kind;
    n[k] = (n[k] || 0) + 1;
  }
  return n;
}
