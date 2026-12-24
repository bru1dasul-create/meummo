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
import { FIG_LAYER, rigidFit } from './figura3d.js';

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
  if (!limb || limb.kind !== 'limb' || !v.pts || !v.pts.length) return false;
  const n = v.pts.length;
  let cx = 0, cy = 0, cz = 0;
  for (const p of v.pts) {
    cx += p.x;
    cy += p.y;
    cz += p.z;
  }
  cx /= n;
  cy /= n;
  cz /= n;
  let R = 0;
  for (const p of v.pts) R = Math.max(R, Math.hypot(p.x - cx, p.y - cy, p.z - cz));
  return R <= HAND_SIZE * limb.r1 && Math.hypot(cx - limb.b.x, cy - limb.b.y, cz - limb.b.z) <= limb.r1 + R;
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
const freeTones = (c) => tones(c, over(FREE_SHADE, c), over(FREE_LIGHT, c));
const flatTones = (c) => tones(c, c, c);

// ---------------------------------------------------------------- a gravação
const CAP = {
  on: false,
  cam: null,
  /** Os pontos que passaram pela câmera: { p (o ponto 3D, cm), x, y (na tela), g (a parte que pintava) }. */
  rec: [],
  /** x da tela → o ponto gravado ali (ou a lista, se mais de um tem o mesmo x): achar pelo x e conferir o y. */
  map: new Map(),
  out: null,
  /** O volume ou o braço que a próxima pintura (paintLit) pinta: a nuvem do casco ou o tubo. */
  pending: null,
  /** O volume dono dos detalhes que estão sendo pintados agora (dentro dele: `inside`, por cima: `after`). */
  owner: null,
  /** Quantas vezes algo não bateu (o desenho mudou de um jeito que a gravação não entende): para os testes. */
  miss: 0,
  /**
   * A parte do bicho que está pintando agora (o índice dela em `parts().groups`; -1 fora delas). O 2.5D pinta as partes na
   * ordem da câmera de sempre; dentro de uma parte, o desenho segue a câmera que grava.
   */
  group: -1,
  /** Onde começa, em `rec`, a nuvem do último volume pedido (o risco sem ponto gravado logo depois dele é dele). */
  volFrom: 0,
  /** Os eixos da tela no mundo (cm por px no zoom 1) e o "para a câmera". */
  R: null,
  D: null,
  V: null,
};

function record(pt, q) {
  const e = { p: { x: pt.x, y: pt.y, z: pt.z }, x: q.x, y: q.y, g: CAP.group };
  CAP.rec.push(e);
  const cur = CAP.map.get(e.x);
  if (cur === undefined) CAP.map.set(e.x, e);
  else if (Array.isArray(cur)) cur.push(e);
  else CAP.map.set(e.x, [cur, e]);
}
/** O ponto gravado exatamente em (x, y) da tela (o último, se mais de um), ou null. */
function recAt(x, y) {
  const cur = CAP.map.get(x);
  if (cur === undefined) return null;
  if (!Array.isArray(cur)) return cur.y === y ? cur : null;
  for (let i = cur.length - 1; i >= 0; i--) if (cur[i].y === y) return cur[i];
  return null;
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
  const proj = cam.p;
  cam.p = function (pt) {
    const q = proj.call(this, pt);
    if (CAP.on) record(pt, q);
    return q;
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
  const unrot = (x, y, z) => ({ x: x * c + y * s, y: -x * s + y * c, z });
  CAP.R = unrot(K, -K, 0);
  CAP.D = unrot(K * cam.sinP, K * cam.sinP, -cam.cosP);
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

/** A nuvem do casco que acabou de ser pedido: os últimos pontos gravados, na ordem (conferidos com a tela). */
function cloudOf(flat) {
  const n = flat.length >> 1;
  const r = CAP.rec;
  if (n < 1 || r.length < n) {
    CAP.miss++;
    return null;
  }
  const pts = new Array(n);
  for (let i = 0; i < n; i++) {
    const e = r[r.length - n + i];
    if (e.x !== flat[2 * i] || e.y !== flat[2 * i + 1]) {
      CAP.miss++;
      return null;
    }
    pts[i] = e.p;
  }
  // (onde começa a nuvem do último volume: o risco sem ponto gravado logo depois dele é dele, como as garras da mão)
  CAP.volFrom = r.length - n;
  return { kind: 'vol', pts };
}

/** O tubo de um braço: as duas pontas (gravadas) e os raios (px no zoom 1 = cm). */
function limbOf(pts, rads) {
  const a = pts && pts[0] && recAt(pts[0].x, pts[0].y);
  const b = pts && pts[1] && recAt(pts[1].x, pts[1].y);
  if (!a || !b || !rads) {
    CAP.miss++;
    return null;
  }
  const z = CAP.cam.zoom;
  return { kind: 'limb', a: a.p, b: b.p, r0: rads[0] / z, r1: (rads[1] ?? rads[0]) / z };
}

/** O que o paintLit do 2.5D faria, gravado: o volume (ou braço) pendente e os detalhes dele, com o dono marcado. */
function paintCaptured(ctx, look, opts) {
  const item = CAP.pending;
  CAP.pending = null;
  if (item) {
    item.id = CAP.out.length;
    item.look = look;
    item.group = CAP.group;
    CAP.out.push(item);
  } else CAP.miss++;
  const run = (fn, shaded) => {
    const prev = CAP.owner;
    CAP.owner = item ? { item, shaded, start: CAP.rec.length } : null;
    try {
      fn(ctx);
    } finally {
      CAP.owner = prev;
    }
  };
  if (opts && typeof opts.inside === 'function') run(opts.inside, true);
  if (opts && typeof opts.after === 'function') run(opts.after, false);
  return null;
}

/**
 * Põe a gravação no desenho dos bichos do 2.5D (uma vez por PD): o casco na tela (PD.shapes.convexHull), o tubo
 * (limbShape) e a pintura (paintLit). Fora da gravação, os três fazem exatamente o de sempre.
 */
export function installCapture(PD) {
  if (!PD || PD.__capture3d) return;
  const SH = PD.shapes, CP = PD.creatures && PD.creatures.paint;
  if (!SH || !CP || typeof SH.convexHull !== 'function' || typeof CP.paintLit !== 'function') return;
  PD.__capture3d = true;
  const hull0 = SH.convexHull, limb0 = CP.limbShape, lit0 = CP.paintLit;
  SH.convexHull = function (flat) {
    const h = hull0.apply(this, arguments);
    if (CAP.on) CAP.pending = cloudOf(flat);
    return h;
  };
  if (typeof limb0 === 'function') {
    CP.limbShape = function (pts, rads) {
      const s = limb0.apply(this, arguments);
      if (CAP.on) CAP.pending = limbOf(pts, rads);
      return s;
    };
  }
  CP.paintLit = function (ctx, cam, trace, look, k, ink, flash, opts) {
    if (!CAP.on) return lit0.apply(this, arguments);
    return paintCaptured(ctx, look, opts);
  };
}

// ---- o canvas de mentira: guarda os caminhos e, no fill/stroke, vira peças com os pontos 3D
function nearest(x, y, list, i0 = 0, g = null) {
  let best = null, bd = Infinity;
  for (let i = i0; i < list.length; i++) {
    const e = list[i];
    if (g !== null && e.g !== g) continue;
    const d = (e.x - x) * (e.x - x) + (e.y - y) * (e.y - y);
    if (d < bd) {
      bd = d;
      best = e;
    }
  }
  return best;
}
/**
 * Um ponto da tela que não foi gravado (um deslocamento na tela, como a largura do dente ou o raio do olho): o ponto 3D
 * gravado mais perto (do próprio caminho; senão, do que o dono desenhou até agora; senão, dos últimos) mais o
 * deslocamento no plano da tela.
 */
function liftFrom(x, y, anchors) {
  const e = anchorFor(x, y, anchors);
  return e ? offsetFrom(e, x, y) : null;
}
/** A âncora de um ponto da tela não gravado (a ordem do `liftFrom`), ou null. */
function anchorFor(x, y, anchors) {
  let e = anchors.length ? nearest(x, y, anchors) : null;
  if (!e && CAP.owner && CAP.owner.start < CAP.rec.length) e = nearest(x, y, CAP.rec, CAP.owner.start);
  if (!e) {
    // (entre os últimos, primeiro os da mesma parte: o brilho e os pingos da colher pegavam a fundura da folha do coque,
    // de outra parte, até 70 cm fora — a 3ª revisão)
    const from = Math.max(0, CAP.rec.length - 32, CAP.volFrom);
    if (CAP.group >= 0) e = nearest(x, y, CAP.rec, from, CAP.group);
    if (!e) e = nearest(x, y, CAP.rec, from);
  }
  return e;
}
/** O ponto da tela (x, y) na fundura do ponto gravado `e`: o 3D dele mais o deslocamento no plano da tela. */
function offsetFrom(e, x, y) {
  const z = CAP.cam.zoom;
  const dx = (x - e.x) / z, dy = (y - e.y) / z;
  const R = CAP.R, D = CAP.D;
  return { x: e.p.x + dx * R.x + dy * D.x, y: e.p.y + dx * R.y + dy * D.y, z: e.p.z + dx * R.z + dy * D.z };
}
/** Os pontos gravados de um caminho (as âncoras dele). */
function anchorsOf(path) {
  const out = [];
  for (const sub of path.subs) {
    for (let i = 0; i < sub.pts.length; i += 2) {
      const e = recAt(sub.pts[i], sub.pts[i + 1]);
      if (e) out.push(e);
    }
  }
  for (const el of path.ells) {
    const e = recAt(el.x, el.y);
    if (e) out.push(e);
  }
  return out;
}
/**
 * Os pontos de um trecho (um sub-caminho). Os que não foram gravados (o meio de uma curva) tomam a fundura dos gravados
 * do próprio trecho, o de antes e o de depois, na proporção: a âncora mais perto na tela pode ser a ponta de outra dobra
 * da saia, em outra fundura (a revisão de 23/12 achou dobras em zigue-zague). Trecho sem nenhum gravado (as garras, os
 * riscos feitos por deslocamento na tela): uma âncora só para ele todo, a mais perto do meio dele, e ele fica chato na
 * fundura dela, como no 2.5D (ponto a ponto, cada um pegava uma âncora numa fundura: a 2ª revisão achou garras de 30 cm).
 * A âncora sai dos pontos gravados depois do último volume (a mão, para as garras dela): entre os 32 últimos, o mais
 * perto na tela podia ser o cotovelo, com o braço de frente para a câmera (a garra boiava 15 a 23 cm na frente da mão).
 */
function liftAll(flat, anchors) {
  const n = flat.length >> 1;
  const res = new Array(n);
  const rec = new Array(n);
  let any = false;
  for (let i = 0; i < n; i++) if ((rec[i] = recAt(flat[2 * i], flat[2 * i + 1]))) any = true;
  if (!any) {
    let mx = 0, my = 0;
    for (let i = 0; i < n; i++) {
      mx += flat[2 * i];
      my += flat[2 * i + 1];
    }
    const e = anchorFor(mx / n, my / n, anchors);
    if (!e) return null;
    for (let i = 0; i < n; i++) res[i] = offsetFrom(e, flat[2 * i], flat[2 * i + 1]);
    return res;
  }
  const next = new Int32Array(n);
  for (let i = n - 1, nx = -1; i >= 0; i--) {
    if (rec[i]) nx = i;
    next[i] = nx;
  }
  for (let i = 0, pv = -1; i < n; i++) {
    if (rec[i]) {
      res[i] = rec[i].p;
      pv = i;
      continue;
    }
    const x = flat[2 * i], y = flat[2 * i + 1], nx = next[i];
    const a = pv >= 0 ? offsetFrom(rec[pv], x, y) : null;
    const b = nx >= 0 ? offsetFrom(rec[nx], x, y) : null;
    if (a && b) {
      const t = (i - pv) / (nx - pv);
      res[i] = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
    } else res[i] = a || b;
  }
  return res;
}
function liftOne(x, y, anchors) {
  const e = recAt(x, y);
  return e ? e.p : liftFrom(x, y, anchors);
}
/** O eixo de uma elipse da tela (ângulo `rot`, raio `r` px) no mundo (cm). */
function axis(rot, r) {
  const k = r / CAP.cam.zoom, c = Math.cos(rot) * k, s = Math.sin(rot) * k, R = CAP.R, D = CAP.D;
  return { x: c * R.x + s * D.x, y: c * R.y + s * D.y, z: c * R.z + s * D.z };
}
function ownerInfo() {
  const o = CAP.owner;
  return { owner: o ? o.item.id : -1, shaded: o ? o.shaded : false, group: CAP.group };
}

function emitFill(path, st) {
  if (!path || st.comp !== 'source-over') return;
  const col = parseColor(st.fill);
  if (!col) return;
  const a = col[3] * st.alpha;
  if (a < (CAP.owner ? 0.03 : 0.5)) return;
  const anchors = anchorsOf(path);
  const base = { ...ownerInfo(), col, a, path: path.id };
  for (const sub of path.subs) {
    if (sub.pts.length < 6) continue;
    const pts = liftAll(sub.pts, anchors);
    if (pts) CAP.out.push({ kind: 'poly', pts, ...base });
  }
  for (const e of path.ells) {
    const c = liftOne(e.x, e.y, anchors);
    if (c) CAP.out.push({ kind: 'ell', c, u: axis(e.rot, e.rx), v: axis(e.rot + Math.PI / 2, e.ry), rot: e.rot, ratio: e.ry / Math.max(1e-6, e.rx), n: { ...CAP.V }, ...base });
  }
}

function emitStroke(path, st) {
  if (!path || st.comp !== 'source-over' || st.dash) return;
  const col = parseColor(st.stroke);
  if (!col) return;
  const a = col[3] * st.alpha;
  const w = st.width / CAP.cam.zoom;
  const out = CAP.out;
  const last = out[out.length - 1];
  // o contorno do que acabou de ser pintado (o mesmo caminho, numa cor escura): o preenchimento ganha contorno
  if (last && last.path === path.id && (last.kind === 'poly' || last.kind === 'ell') && lum(col) < 0.25 && a > 0.5) {
    for (let i = out.length - 1; i >= 0 && out[i].path === path.id; i--) out[i].ink = w;
    return;
  }
  // a tinta e depois a cor por cima, no mesmo caminho (a colher, as sobrancelhas, os gravetos): um tubo com contorno
  if (last && last.path === path.id && last.kind === 'line' && last.inkLine && w < last.w && a > 0.5) {
    for (let i = out.length - 1; i >= 0 && out[i].path === path.id && out[i].kind === 'line'; i--) {
      const it = out[i];
      it.kind = 'tube';
      it.ink = (it.w - w) / 2;
      it.w = w;
      it.col = col;
      it.a = a;
    }
    return;
  }
  if (a < (CAP.owner ? 0.03 : 0.5)) return;
  const anchors = anchorsOf(path);
  const base = { ...ownerInfo(), col, a, path: path.id, w, inkLine: lum(col) < 0.12 && a > 0.9 };
  for (const sub of path.subs) {
    if (sub.pts.length < 4) continue;
    const pts = liftAll(sub.pts, anchors);
    if (!pts) continue;
    if (sub.closed) pts.push(pts[0]);
    out.push({ kind: 'line', pts, ...base });
  }
  for (const e of path.ells) {
    const c = liftOne(e.x, e.y, anchors);
    if (c) out.push({ kind: 'ring', c, u: axis(e.rot, e.rx), v: axis(e.rot + Math.PI / 2, e.ry), rot: e.rot, ratio: e.ry / Math.max(1e-6, e.rx), n: { ...CAP.V }, ...base });
  }
}

function makeCtx() {
  const DEF = { fill: '#000', stroke: '#000', width: 1, alpha: 1, dash: false, comp: 'source-over' };
  const st = { ...DEF };
  const stack = [];
  let path = null, pathN = 0;
  const newPath = () => (path = { id: ++pathN, subs: [], ells: [], cur: null });
  const last = () => {
    const p = path.cur.pts;
    return [p[p.length - 2], p[p.length - 1]];
  };
  const ctx = {
    reset() {
      Object.assign(st, DEF);
      stack.length = 0;
      path = null;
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
      stack.push({ ...st });
    },
    restore() {
      const s = stack.pop();
      if (s) Object.assign(st, s);
    },
    setLineDash(d) {
      st.dash = !!(d && d.length);
    },
    getLineDash() {
      return st.dash ? [1, 1] : [];
    },
    beginPath() {
      newPath();
    },
    moveTo(x, y) {
      if (!path) newPath();
      path.cur = { pts: [x, y], closed: false };
      path.subs.push(path.cur);
    },
    lineTo(x, y) {
      if (!path || !path.cur) return ctx.moveTo(x, y);
      path.cur.pts.push(x, y);
    },
    quadraticCurveTo(cx, cy, x, y) {
      if (!path || !path.cur) return ctx.moveTo(x, y);
      const [x0, y0] = last();
      const p = path.cur.pts;
      for (let i = 1; i < 5; i++) {
        const t = i / 5, u = 1 - t;
        p.push(u * u * x0 + 2 * u * t * cx + t * t * x, u * u * y0 + 2 * u * t * cy + t * t * y);
      }
      p.push(x, y);
    },
    bezierCurveTo(ax, ay, bx, by, x, y) {
      if (!path || !path.cur) return ctx.moveTo(x, y);
      const [x0, y0] = last();
      const p = path.cur.pts;
      for (let i = 1; i < 6; i++) {
        const t = i / 6, u = 1 - t;
        p.push(u * u * u * x0 + 3 * u * u * t * ax + 3 * u * t * t * bx + t * t * t * x, u * u * u * y0 + 3 * u * u * t * ay + 3 * u * t * t * by + t * t * t * y);
      }
      p.push(x, y);
    },
    closePath() {
      if (path && path.cur) path.cur.closed = true;
    },
    arc(x, y, r) {
      if (!path) newPath();
      path.ells.push({ x, y, rx: r, ry: r, rot: 0 });
    },
    ellipse(x, y, rx, ry, rot) {
      if (!path) newPath();
      path.ells.push({ x, y, rx, ry, rot: rot || 0 });
    },
    rect(x, y, w, h) {
      ctx.moveTo(x, y);
      ctx.lineTo(x + w, y);
      ctx.lineTo(x + w, y + h);
      ctx.lineTo(x, y + h);
      ctx.closePath();
    },
    fillRect(x, y, w, h) {
      const keep = path;
      newPath();
      ctx.rect(x, y, w, h);
      emitFill(path, st);
      path = keep;
    },
    strokeRect(x, y, w, h) {
      const keep = path;
      newPath();
      ctx.rect(x, y, w, h);
      emitStroke(path, st);
      path = keep;
    },
    clearRect() {},
    fill(p) {
      // (fill('evenodd') é a regra; fill(Path2D) é a forma do paintLit, que a gravação não usa)
      if (p === undefined || typeof p === 'string') emitFill(path, st);
    },
    stroke(p) {
      if (p === undefined) emitStroke(path, st);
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
 * `items`: volumes ({ kind: 'vol', pts, look }), braços ('limb'), polígonos ('poly'), elipses ('ell'), riscos
 * ('line'), tubos com contorno ('tube') e anéis ('ring'); os detalhes com `owner` = o id do volume onde foram pintados.
 * `view`: de onde a câmera do jogo olha (o `toCamera` dela, unitário, para a câmera); sem ele, olhando a cara do bicho.
 * Nada do bicho muda (a pose só é lida; o `__parts` que o view3d guarda para a sombra no fogo fica o de antes).
 */
export function captureCreature(PD, c, view = null) {
  installCapture(PD);
  const cam = captureCam(PD);
  const keep = c.__parts;
  const hadRig = Object.prototype.hasOwnProperty.call(c, '_rig');
  const ownRig = c._rig;
  CAP.on = true;
  CAP.cam = cam;
  CAP.rec.length = 0;
  CAP.volFrom = 0;
  CAP.map.clear();
  CAP.out = [];
  CAP.pending = null;
  CAP.owner = null;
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
  let items = [];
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
    items = CAP.out;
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
    CAP.out = null;
    CAP.pending = null;
    CAP.owner = null;
    CAP.rec.length = 0;
    CAP.volFrom = 0;
    CAP.map.clear();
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
  const nearPart = nearLost ? -1 : nearAt;
  return {
    items,
    miss: CAP.miss,
    foot: { x: c.pos.x, y: c.pos.y, z: c.groundZ || 0 },
    size: Number.isFinite(c.size) && c.size > 0 ? c.size : 1,
    view: CAP.V ? { ...CAP.V } : null,
    // (a ordem das partes diz quem fica na frente: pela câmera que grava, com a troca; sem ela, só perto da de sempre;
    // e nunca com o braço de lá do lado de cá sem parte)
    restOrder:
      !nearLost && (ordered || (!!CAP.V && CAP.V.x * cam.__rest.x + CAP.V.y * cam.__rest.y + CAP.V.z * cam.__rest.z > 0.9999)),
    nearPart,
  };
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
const T3 = (p) => [p.x, p.z, p.y];
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len3 = (a) => hyp3(a[0], a[1], a[2]);
const norm3 = (a, fb = [0, 1, 0]) => {
  const l = len3(a);
  return l > 1e-9 ? [a[0] / l, a[1] / l, a[2] / l] : fb.slice();
};
/** Um vetor perpendicular a `t` (unitário). */
const perp3 = (t) => norm3(Math.abs(t[1]) < 0.9 ? cross3(t, [0, 1, 0]) : cross3(t, [1, 0, 0]));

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

/** Autovetores de uma matriz 3×3 simétrica (Jacobi): { vals, vecs: [[x,y,z] × 3] } (ordem qualquer). */
function eigen3(m) {
  const a = [
    [m[0], m[1], m[2]],
    [m[1], m[3], m[4]],
    [m[2], m[4], m[5]],
  ];
  const v = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  for (let sweep = 0; sweep < 12; sweep++) {
    let off = Math.abs(a[0][1]) + Math.abs(a[0][2]) + Math.abs(a[1][2]);
    if (off < 1e-10) break;
    for (const [p, q] of [
      [0, 1],
      [0, 2],
      [1, 2],
    ]) {
      if (Math.abs(a[p][q]) < 1e-12) continue;
      const th = (a[q][q] - a[p][p]) / (2 * a[p][q]);
      const t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1));
      const c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < 3; k++) {
        const akp = a[k][p], akq = a[k][q];
        a[k][p] = c * akp - s * akq;
        a[k][q] = s * akp + c * akq;
      }
      for (let k = 0; k < 3; k++) {
        const apk = a[p][k], aqk = a[q][k];
        a[p][k] = c * apk - s * aqk;
        a[q][k] = s * apk + c * aqk;
      }
      for (let k = 0; k < 3; k++) {
        const vkp = v[k][p], vkq = v[k][q];
        v[k][p] = c * vkp - s * vkq;
        v[k][q] = s * vkp + c * vkq;
      }
    }
  }
  return { vals: [a[0][0], a[1][1], a[2][2]], vecs: [0, 1, 2].map((j) => [v[0][j], v[1][j], v[2][j]]) };
}

/** O casco 3D de uma nuvem (coordenadas do three): { n, ref, tri, used } ou null (nuvem achatada demais). */
function buildShape(cur) {
  const V = cur.map((p) => new THREE.Vector3(p.x, p.y, p.z));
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
  return { n: cur.length, ref: cur.map((p) => ({ x: p.x, y: p.y, z: p.z })), tri: Uint16Array.from(tri), used: Uint16Array.from(used), q: null, t: 0 };
}

/**
 * O furo da reta que sai do meio de um elipsoide ({ c, u, v, w: eixos unitários, lu, lv, lw: raios }) na direção (dx, dy,
 * dz) unitária, e a normal ali (a conta exata: a malha de esfera fica por dentro dela, rente nos pontos).
 */
function snapEllipsoid(E, dx, dy, dz) {
  const a = (dx * E.u[0] + dy * E.u[1] + dz * E.u[2]) / E.lu;
  const b = (dx * E.v[0] + dy * E.v[1] + dz * E.v[2]) / E.lv;
  const g = (dx * E.w[0] + dy * E.w[1] + dz * E.w[2]) / E.lw;
  const q = a * a + b * b + g * g;
  if (!(q > 1e-12)) return null;
  const t = 1 / Math.sqrt(q);
  const p = [E.c[0] + dx * t, E.c[1] + dy * t, E.c[2] + dz * t];
  const na = a / E.lu, nb = b / E.lv, ng = g / E.lw;
  const n = norm3([E.u[0] * na + E.v[0] * nb + E.w[0] * ng, E.u[1] * na + E.v[1] * nb + E.w[1] * ng, E.u[2] * na + E.v[2] * nb + E.w[2] * ng]);
  return { p, fn: n, sn: n };
}

/**
 * A reta q + s·V (V unitária, para a câmera) no elipsoide: o furo da frente (o maior s), ou null (passa fora). Com
 * `full`, também o ponto e a normal ({ p, fn, sn, s }).
 */
function lineEllipsoid(E, qx, qy, qz, V, full) {
  const px = qx - E.c[0], py = qy - E.c[1], pz = qz - E.c[2];
  const pa = (px * E.u[0] + py * E.u[1] + pz * E.u[2]) / E.lu, va = (V[0] * E.u[0] + V[1] * E.u[1] + V[2] * E.u[2]) / E.lu;
  const pb = (px * E.v[0] + py * E.v[1] + pz * E.v[2]) / E.lv, vb = (V[0] * E.v[0] + V[1] * E.v[1] + V[2] * E.v[2]) / E.lv;
  const pg = (px * E.w[0] + py * E.w[1] + pz * E.w[2]) / E.lw, vg = (V[0] * E.w[0] + V[1] * E.w[1] + V[2] * E.w[2]) / E.lw;
  const A = va * va + vb * vb + vg * vg, B = 2 * (pa * va + pb * vb + pg * vg), C = pa * pa + pb * pb + pg * pg - 1;
  const disc = B * B - 4 * A * C;
  if (!(A > 1e-12) || !(disc >= 0)) return null;
  const s = (-B + Math.sqrt(disc)) / (2 * A);
  if (!full) return s;
  const na = (pa + va * s) / E.lu, nb = (pb + vb * s) / E.lv, ng = (pg + vg * s) / E.lw;
  const n = norm3([E.u[0] * na + E.v[0] * nb + E.w[0] * ng, E.u[1] * na + E.v[1] * nb + E.w[1] * ng, E.u[2] * na + E.v[2] * nb + E.w[2] * ng]);
  return { p: [qx + V[0] * s, qy + V[1] * s, qz + V[2] * s], fn: n, sn: n, s };
}

/**
 * Nuvem redonda (a bola do coque, os calombos dos olhos) ou pequena (a mão, os pés): vira elipsoide. Redonda = os pontos
 * à mesma distância do meio E espalhados por igual nas 3 direções (os dois anéis da saia também ficam à mesma distância
 * do meio, mas são um tronco de cone: a 1ª prévia, 23/12, fez dela um ovo).
 */
function ballLike(cur) {
  const n = cur.length;
  if (n <= 16) return true;
  if (n > 40) return false;
  let cx = 0, cy = 0, cz = 0;
  for (const p of cur) {
    cx += p.x;
    cy += p.y;
    cz += p.z;
  }
  cx /= n;
  cy /= n;
  cz /= n;
  let s = 0, s2 = 0;
  const m = [0, 0, 0, 0, 0, 0];
  for (const p of cur) {
    const x = p.x - cx, y = p.y - cy, z = p.z - cz;
    const d = hyp3(x, y, z);
    s += d;
    s2 += d * d;
    m[0] += x * x;
    m[1] += x * y;
    m[2] += x * z;
    m[3] += y * y;
    m[4] += y * z;
    m[5] += z * z;
  }
  const mean = s / n;
  const sd = Math.sqrt(Math.max(0, s2 / n - mean * mean));
  if (!(mean > 1e-6) || sd / mean >= 0.12) return false;
  const { vals } = eigen3(m);
  const lo = Math.min(...vals), hi = Math.max(...vals);
  return hi > 1e-9 && lo / hi > 0.45;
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
  const nx = view.x / hl, ny = view.y / hl;
  let m = 0;
  for (let i = 0; i < nv * 3; i += 3) {
    // (three: x = x do jogo, z = y do jogo)
    const a = (P[i] - foot.x) * nx + (P[i + 2] - foot.y) * ny;
    if (a > m) m = a;
  }
  return m;
}

/** O meio dos pontos usados de uma nuvem (dentro do casco dela). */
function meanOf(cur, used) {
  let sx = 0, sy = 0, sz = 0;
  for (const i of used) {
    sx += cur[i].x;
    sy += cur[i].y;
    sz += cur[i].z;
  }
  const m = used.length || 1;
  return [sx / m, sy / m, sz / m];
}

/**
 * As faces do avesso de uma triangulação reaproveitada nos pontos de agora (o meio `c0` do lado de fora do plano dela,
 * por mais de 0,5 mm; num casco certo, ele fica dentro de todas): null se nenhuma.
 */
function flippedFaces(tri, cur, c0) {
  let flip = null;
  for (let k = 0; k < tri.length; k += 3) {
    const a = cur[tri[k]], b = cur[tri[k + 1]], c = cur[tri[k + 2]];
    const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
    const acx = c.x - a.x, acy = c.y - a.y, acz = c.z - a.z;
    const fx = aby * acz - abz * acy, fy = abz * acx - abx * acz, fz = abx * acy - aby * acx;
    const fl = hyp3(fx, fy, fz);
    if (fl < 1e-9) continue;
    if ((fx * (a.x - c0[0]) + fy * (a.y - c0[1]) + fz * (a.z - c0[2])) / fl < -0.05) (flip || (flip = new Uint8Array(tri.length / 3)))[k / 3] = 1;
  }
  return flip;
}

/** Marca os `n` primeiros números do atributo para subir para a placa. */
function mark(a, n) {
  a.clearUpdateRanges();
  a.addUpdateRange(0, n);
  a.needsUpdate = true;
}

/** Copia os `n` primeiros números de `src` para o atributo e marca para subir, se mudaram desde o último envio: 1 ou 0. */
function sendIfChanged(a, src, n) {
  const dst = a.array;
  if (a.userData && a.userData.sent === n) {
    let i = 0;
    while (i < n && dst[i] === src[i]) i++;
    if (i === n) return 0;
  }
  dst.set(src.subarray(0, n));
  (a.userData || (a.userData = {})).sent = n;
  mark(a, n);
  return 1;
}

/** Os vértices e triângulos de um quadro, em listas que crescem (copiadas para a placa no fim). */
class Out {
  constructor() {
    this.n = 0;
    this.ni = 0;
    this.capV = 0;
    this.capI = 0;
    this._grow(4096, 12288);
  }
  _grow(cv, ci) {
    const P = new Float32Array(cv * 3), N = new Float32Array(cv * 3);
    const CB = new Uint8Array(cv * 3), CS = new Uint8Array(cv * 3), CL = new Uint8Array(cv * 3);
    const I = new Uint32Array(ci);
    if (this.P) {
      P.set(this.P.subarray(0, this.n * 3));
      N.set(this.N.subarray(0, this.n * 3));
      CB.set(this.CB.subarray(0, this.n * 3));
      CS.set(this.CS.subarray(0, this.n * 3));
      CL.set(this.CL.subarray(0, this.n * 3));
      I.set(this.I.subarray(0, this.ni));
    }
    Object.assign(this, { P, N, CB, CS, CL, I, capV: cv, capI: ci });
  }
  reset() {
    this.n = 0;
    this.ni = 0;
  }
  /** Um ponto (posição, normal já com o comprimento do contorno e os 3 tons): o índice dele. */
  v(x, y, z, nx, ny, nz, t) {
    if (this.n >= this.capV) this._grow(this.capV * 2, this.capI);
    const o = this.n * 3;
    this.P[o] = x;
    this.P[o + 1] = y;
    this.P[o + 2] = z;
    this.N[o] = nx;
    this.N[o + 1] = ny;
    this.N[o + 2] = nz;
    this.CB[o] = t[0];
    this.CB[o + 1] = t[1];
    this.CB[o + 2] = t[2];
    this.CS[o] = t[3];
    this.CS[o + 1] = t[4];
    this.CS[o + 2] = t[5];
    this.CL[o] = t[6];
    this.CL[o + 1] = t[7];
    this.CL[o + 2] = t[8];
    return this.n++;
  }
  tri(a, b, c) {
    if (this.ni + 3 > this.capI) this._grow(this.capV, this.capI * 2);
    this.I[this.ni++] = a;
    this.I[this.ni++] = b;
    this.I[this.ni++] = c;
  }
  /** O triângulo com a frente para o lado de `n` (troca a ordem se precisar). */
  triFacing(a, b, c, n) {
    this.triToward(a, b, c, n[0], n[1], n[2]);
  }
  /** O mesmo, com a normal em 3 números (sem criar um array por triângulo). */
  triToward(a, b, c, nx, ny, nz) {
    const P = this.P;
    const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2];
    const ux = P[b * 3] - ax, uy = P[b * 3 + 1] - ay, uz = P[b * 3 + 2] - az;
    const vx = P[c * 3] - ax, vy = P[c * 3 + 1] - ay, vz = P[c * 3 + 2] - az;
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    if (cx * nx + cy * ny + cz * nz >= 0) this.tri(a, b, c);
    else this.tri(a, c, b);
  }
}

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
    this.owners = new Map();
    /** A linha de visão de quem gravou e dois eixos da tela (em coordenadas do three), do quadro de agora. */
    this._V3 = null;
    this._E1 = [1, 0, 0];
    this._E2 = [0, 1, 0];
    this._recs = [];
    this._cands = [];
    this._caps = [];
    this._grp = [];
    this._items = null;
    this._trust = false;
    this._near = -1;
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
    this.out.reset();
    this.owners.clear();
    this._budget = REBUILDS_PER_FRAME;
    const before = this.rebuilds;
    this._inkW = inkW > 0 ? inkW : 0.88;
    const items = frame.items;
    this._setView(frame.view);
    this.overPushed = 0;
    // (a parte de cada peça e se a ordem da pintura vale entre as partes; sem ela, só dentro da mesma parte)
    this._trust = frame.restOrder === true;
    this._near = Number.isInteger(frame.nearPart) ? frame.nearPart : -1;
    const grp = this._grp;
    grp.length = items.length;
    for (let k = 0; k < items.length; k++) grp[k] = Number.isInteger(items[k].group) ? items[k].group : -1;
    this._items = items;
    this._matchSlots(items);
    // cada peça pela ordem da pintura (para a peça solta saber quem foi pintado antes, embaixo dela)
    const recs = this._recs;
    recs.length = items.length;
    recs.fill(null);
    // primeiro os volumes e os braços (os donos dos detalhes), depois o resto
    for (let k = 0; k < items.length; k++) {
      const it = items[k];
      if (it.kind === 'vol') this._volume(it);
      else if (it.kind === 'limb') this._limb(it);
      else continue;
      recs[k] = this.owners.get(it.id) || null;
    }
    // a mão pintada na ponta do braço fica na frente dele, como no 2.5D (o casco do braço a cobria)
    if (this._V3) for (let k = 0; k < items.length; k++) if (items[k].kind === 'vol' && recs[k]) this._overPaint(k, recs[k], recs, true);
    const out = this.out;
    for (let k = 0; k < items.length; k++) {
      const it = items[k];
      if (it.kind === 'vol' || it.kind === 'limb') continue;
      const o = it.owner >= 0 ? this.owners.get(it.owner) : null;
      if (o && it.kind !== 'tube') {
        this._decal(o, it);
        continue;
      }
      const vS = out.n, iS = out.ni;
      this._lastEll = null;
      if (it.kind === 'tube') this._tube(it);
      else this._free(it);
      const r = { free: true, vS, vE: out.n, iS, iE: out.ni, box: null, ell: this._lastEll, dmax: null, dmin: null, dtop: null, top: -Infinity };
      recs[k] = r;
      if (it.kind !== 'tube' && this._V3) this._overPaint(k, r, recs);
    }
    this.lastRebuilds = this.rebuilds - before;
    this._flush(frame, pull);
  }

  /** Cada volume do quadro acha o seu de antes: o mesmo tom e o mesmo número de pontos, o mais perto. */
  _matchSlots(items) {
    for (const s of this.slots) s.taken = false;
    for (const it of items) {
      if (it.kind !== 'vol') continue;
      const n = it.pts.length;
      const key = `${it.look && it.look.base}|${n}`;
      let cx = 0, cy = 0, cz = 0;
      for (const p of it.pts) {
        cx += p.x;
        cy += p.y;
        cz += p.z;
      }
      cx /= n;
      cy /= n;
      cz /= n;
      let best = null, bd = 80 * 80;
      for (const s of this.slots) {
        if (s.taken || s.key !== key) continue;
        const d = (s.c[0] - cx) ** 2 + (s.c[1] - cy) ** 2 + (s.c[2] - cz) ** 2;
        if (d < bd) {
          bd = d;
          best = s;
        }
      }
      if (!best) {
        best = { key, shapes: [], c: [cx, cy, cz], age: 0, taken: false };
        this.slots.push(best);
      }
      best.taken = true;
      best.c = [cx, cy, cz];
      best.age = 0;
      it.slot = best;
    }
    this.slots = this.slots.filter((s) => s.taken || ++s.age < 120);
  }

  _owner(it, lt) {
    const o = { id: it.id, lt, vS: this.out.n, iS: this.out.ni, vE: 0, iE: 0, c0: [0, 0, 0], layer: 0, last: null, planes: null, ell: null, hint: [], grid: null, box: null, dmax: null, dmin: null, dtop: null };
    this.owners.set(it.id, o);
    return o;
  }

  _volume(it) {
    const lt = lookTones(it.look);
    const cur = it.pts.map((p) => ({ x: p.x, y: p.z, z: p.y }));
    const o = this._owner(it, lt);
    if (cur.length < 4 || ballLike(cur) || !this._hull(it.slot, cur, lt, o)) this._ellipsoidFit(cur, lt, o);
    o.vE = this.out.n;
    o.iE = this.out.ni;
  }

  /** O casco da nuvem: a forma guardada mais parecida (movida para os pontos de agora) ou uma nova. */
  _hull(slot, cur, lt, o) {
    const n = cur.length;
    let best = null, be = Infinity;
    // (a forma do quadro anterior primeiro: quase sempre serve, e aí nem olha as outras)
    const prev = slot.last && slot.last.n === n ? slot.last : null;
    if (prev) {
      const f = rigidFit(prev.ref, cur, prev.q);
      prev.q = f.q;
      be = f.err;
      best = prev;
    }
    if (be > VOL_TOL) {
      for (const sh of slot.shapes) {
        if (sh.n !== n || sh === prev) continue;
        const f = rigidFit(sh.ref, cur, sh.q);
        sh.q = f.q;
        if (f.err < be) {
          be = f.err;
          best = sh;
        }
      }
    }
    let fresh = null;
    const rebuild = () => {
      const sh = buildShape(cur);
      if (!sh) return null;
      this._budget--;
      this.rebuilds++;
      // (a nova já com a idade de agora: a guarda tira a mais velha das outras, não ela. A revisão de 23/12 achou a lista
      // travada nas 6 primeiras formas, e as poses novas refeitas cada vez que voltavam)
      sh.t = this.frameN;
      slot.shapes.push(sh);
      if (slot.shapes.length > KEEP_SHAPES) {
        let old = 0;
        for (let i = 1; i < slot.shapes.length; i++) if (slot.shapes[i].t < slot.shapes[old].t) old = i;
        slot.shapes.splice(old, 1);
      }
      return sh;
    };
    if (!best || (be > VOL_TOL && this._budget > 0)) {
      const sh = rebuild();
      if (sh) best = fresh = sh;
    }
    if (!best) return false;
    let c0 = meanOf(cur, best.used);
    // a forma reaproveitada nos pontos de agora: uma fatia fina vira do avesso com um ponto andando menos que o erro médio
    // do encaixe (a revisão de 23/12 achou um risco escuro atravessando o vestido por uns quadros). Refaz; sem orçamento
    // no quadro, desenha a fatia virada para fora
    let flip = best === fresh ? null : flippedFaces(best.tri, cur, c0);
    if (flip && this._budget > 0) {
      const sh = rebuild();
      if (sh) {
        best = fresh = sh;
        flip = null;
        c0 = meanOf(cur, best.used);
      }
    }
    best.t = this.frameN;
    slot.last = best;
    // as normais lisas de agora: a média das faces em volta de cada ponto, pelo ângulo de cada uma (não muda com o jeito
    // de cortar a face em triângulos)
    const tri = best.tri;
    const nrm = new Float32Array(n * 3);
    const acos = (x) => Math.acos(x < -1 ? -1 : x > 1 ? 1 : x);
    for (let k = 0; k < tri.length; k += 3) {
      const ia = tri[k], ib = tri[k + 1], ic = tri[k + 2];
      const a = cur[ia], b = cur[ib], c = cur[ic];
      const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
      const acx = c.x - a.x, acy = c.y - a.y, acz = c.z - a.z;
      const bcx = c.x - b.x, bcy = c.y - b.y, bcz = c.z - b.z;
      let fx = aby * acz - abz * acy, fy = abz * acx - abx * acz, fz = abx * acy - aby * acx;
      const fl = hyp3(fx, fy, fz);
      const lab = hyp3(abx, aby, abz), lac = hyp3(acx, acy, acz), lbc = hyp3(bcx, bcy, bcz);
      if (fl < 1e-9 || lab < 1e-9 || lac < 1e-9 || lbc < 1e-9) continue;
      const sg = flip && flip[k / 3] ? -1 : 1;
      fx *= sg / fl;
      fy *= sg / fl;
      fz *= sg / fl;
      const angA = acos((abx * acx + aby * acy + abz * acz) / (lab * lac));
      const angB = acos(-(abx * bcx + aby * bcy + abz * bcz) / (lab * lbc));
      const angC = Math.max(0, Math.PI - angA - angB);
      nrm[ia * 3] += fx * angA;
      nrm[ia * 3 + 1] += fy * angA;
      nrm[ia * 3 + 2] += fz * angA;
      nrm[ib * 3] += fx * angB;
      nrm[ib * 3 + 1] += fy * angB;
      nrm[ib * 3 + 2] += fz * angB;
      nrm[ic * 3] += fx * angC;
      nrm[ic * 3 + 1] += fy * angC;
      nrm[ic * 3 + 2] += fz * angC;
    }
    const out = this.out;
    const map = new Int32Array(n).fill(-1);
    for (const i of best.used) {
      const p = cur[i];
      const nx = nrm[i * 3], ny = nrm[i * 3 + 1], nz = nrm[i * 3 + 2];
      const l = hyp3(nx, ny, nz) || 1;
      map[i] = out.v(p.x, p.y, p.z, nx / l, ny / l, nz / l, lt.t);
    }
    for (let k = 0; k < tri.length; k += 3) {
      if (flip && flip[k / 3]) out.tri(map[tri[k]], map[tri[k + 2]], map[tri[k + 1]]);
      else out.tri(map[tri[k]], map[tri[k + 1]], map[tri[k + 2]]);
    }
    o.c0 = c0;
    return true;
  }

  /** O elipsoide da nuvem: os eixos dela (PCA) e o alcance dos pontos em cada eixo. */
  _ellipsoidFit(cur, lt, o) {
    const n = cur.length;
    let cx = 0, cy = 0, cz = 0;
    for (const p of cur) {
      cx += p.x;
      cy += p.y;
      cz += p.z;
    }
    cx /= n;
    cy /= n;
    cz /= n;
    const m = [0, 0, 0, 0, 0, 0];
    for (const p of cur) {
      const x = p.x - cx, y = p.y - cy, z = p.z - cz;
      m[0] += x * x;
      m[1] += x * y;
      m[2] += x * z;
      m[3] += y * y;
      m[4] += y * z;
      m[5] += z * z;
    }
    const { vecs } = eigen3(m);
    const e1 = norm3(vecs[0], [1, 0, 0]);
    let e2 = vecs[1];
    e2 = norm3(sub3(e2, mul3(e1, dot3(e1, e2))), perp3(e1));
    const e3 = cross3(e1, e2);
    const r = [e1, e2, e3].map((e) => {
      let mx = 0;
      for (const p of cur) mx = Math.max(mx, Math.abs((p.x - cx) * e[0] + (p.y - cy) * e[1] + (p.z - cz) * e[2]));
      return mx;
    });
    const rmax = Math.max(...r, 0.6);
    for (let k = 0; k < 3; k++) r[k] = Math.max(r[k], 0.45 * rmax, 0.6);
    o.ell = this._ellipsoid([cx, cy, cz], mul3(e1, r[0]), mul3(e2, r[1]), mul3(e3, r[2]), lt.t, 1);
    o.c0 = [cx, cy, cz];
  }

  /** Um elipsoide de centro `c` e eixos `u`, `v`, `w` (perpendiculares, com o raio no tamanho); `L`: o contorno. */
  _ellipsoid(c, u, v, w, t, L) {
    const lu = len3(u), lv = len3(v), lw = len3(w);
    if (!(lu > 1e-6 && lv > 1e-6 && lw > 1e-6)) return null;
    // (eixos na mão certa: senão a esfera sai do avesso)
    if (dot3(cross3(u, v), w) < 0) w = mul3(w, -1);
    // (o tamanho decide a esfera: o caroço do colar com 12 pontos, o olho com 42, o cabelo com 162)
    const big = Math.max(lu, lv, lw);
    const S = SPHERES[big > 6 ? 2 : big > 2.2 ? 1 : 0];
    const out = this.out;
    const first = out.n;
    const P = S.pos;
    const iu = 1 / (lu * lu), iv = 1 / (lv * lv), iw = 1 / (lw * lw);
    for (let i = 0; i < P.length; i += 3) {
      const x = P[i], y = P[i + 1], z = P[i + 2];
      const px = c[0] + u[0] * x + v[0] * y + w[0] * z;
      const py = c[1] + u[1] * x + v[1] * y + w[1] * z;
      const pz = c[2] + u[2] * x + v[2] * y + w[2] * z;
      const a = x * iu, b = y * iv, d = z * iw;
      const nx = u[0] * a + v[0] * b + w[0] * d, ny = u[1] * a + v[1] * b + w[1] * d, nz = u[2] * a + v[2] * b + w[2] * d;
      const l = (hyp3(nx, ny, nz) || 1) / L;
      out.v(px, py, pz, nx / l, ny / l, nz / l, t);
    }
    const I = S.index;
    for (let i = 0; i < I.length; i += 3) out.tri(first + I[i], first + I[i + 1], first + I[i + 2]);
    return { c, u: mul3(u, 1 / lu), v: mul3(v, 1 / lv), w: mul3(w, 1 / lw), lu, lv, lw };
  }

  /** O braço: um tubo do ombro ao cotovelo (ou do cotovelo ao punho) com as pontas redondas. */
  _limb(it) {
    const lt = lookTones(it.look);
    const o = this._owner(it, lt);
    const a = T3(it.a), b = T3(it.b);
    this._capsule(a, b, Math.max(0.3, it.r0), Math.max(0.3, it.r1), lt.t, 1);
    o.c0 = mul3(add3(a, b), 0.5);
    o.vE = this.out.n;
    o.iE = this.out.ni;
  }

  _capsule(a, b, r0, r1, t, L, sides = 10, rings = 3) {
    const d = sub3(b, a);
    const len = len3(d);
    const tt = len > 1e-6 ? mul3(d, 1 / len) : [0, 1, 0];
    const u = perp3(tt), v = cross3(tt, u);
    const out = this.out;
    const ringAt = (c, r, nt) => {
      const first = out.n;
      for (let k = 0; k < sides; k++) {
        const ph = (k / sides) * TAU;
        const dr = add3(mul3(u, Math.cos(ph)), mul3(v, Math.sin(ph)));
        const nn = norm3(add3(mul3(dr, Math.sqrt(Math.max(0, 1 - nt * nt))), mul3(tt, nt)));
        out.v(c[0] + dr[0] * r, c[1] + dr[1] * r, c[2] + dr[2] * r, nn[0] * L, nn[1] * L, nn[2] * L, t);
      }
      return first;
    };
    const list = [];
    for (let j = rings; j >= 1; j--) {
      const th = (j / (rings + 1)) * (Math.PI / 2);
      list.push(ringAt(sub3(a, mul3(tt, r0 * Math.sin(th))), r0 * Math.cos(th), -Math.sin(th)));
    }
    list.push(ringAt(a, r0, 0));
    list.push(ringAt(b, r1, 0));
    for (let j = 1; j <= rings; j++) {
      const th = (j / (rings + 1)) * (Math.PI / 2);
      list.push(ringAt(add3(b, mul3(tt, r1 * Math.sin(th))), r1 * Math.cos(th), Math.sin(th)));
    }
    for (let j = 0; j < list.length - 1; j++) {
      for (let k = 0; k < sides; k++) {
        const p = list[j] + k, q = list[j] + ((k + 1) % sides), r = q + sides, s = p + sides;
        out.tri(p, q, r);
        out.tri(p, r, s);
      }
    }
    const pa = sub3(a, mul3(tt, r0)), pb = add3(b, mul3(tt, r1));
    const ia = out.v(pa[0], pa[1], pa[2], -tt[0] * L, -tt[1] * L, -tt[2] * L, t);
    const ib = out.v(pb[0], pb[1], pb[2], tt[0] * L, tt[1] * L, tt[2] * L, t);
    const f0 = list[0], f1 = list[list.length - 1];
    for (let k = 0; k < sides; k++) {
      const k1 = (k + 1) % sides;
      out.tri(ia, f0 + k1, f0 + k);
      out.tri(ib, f1 + k, f1 + k1);
    }
  }

  /** Um tubo pelos pontos (coordenadas do three), com `sides` lados; `caps`: fecha as pontas (o contorno fecha junto). */
  _tubeAlong(P, r, sides, t, L, caps) {
    const m = P.length;
    if (m < 2) return;
    const out = this.out;
    const first = out.n;
    let u = null, tPrev = null;
    const tangents = [];
    for (let i = 0; i < m; i++) {
      const a = P[Math.max(0, i - 1)], b = P[Math.min(m - 1, i + 1)];
      let tt = sub3(b, a);
      tt = len3(tt) > 1e-9 ? norm3(tt) : tPrev || [0, 1, 0];
      tPrev = tt;
      tangents.push(tt);
      if (!u) u = perp3(tt);
      else {
        u = sub3(u, mul3(tt, dot3(u, tt)));
        u = len3(u) > 1e-6 ? norm3(u) : perp3(tt);
      }
      const v = cross3(tt, u);
      for (let k = 0; k < sides; k++) {
        const ph = (k / sides) * TAU;
        const dr = add3(mul3(u, Math.cos(ph)), mul3(v, Math.sin(ph)));
        out.v(P[i][0] + dr[0] * r, P[i][1] + dr[1] * r, P[i][2] + dr[2] * r, dr[0] * L, dr[1] * L, dr[2] * L, t);
      }
    }
    for (let i = 0; i < m - 1; i++) {
      for (let k = 0; k < sides; k++) {
        const a = first + i * sides + k, b = first + i * sides + ((k + 1) % sides), c = b + sides, d = a + sides;
        out.tri(a, b, c);
        out.tri(a, c, d);
      }
    }
    if (!caps) return;
    const t0 = tangents[0], t1 = tangents[m - 1];
    const s = sub3(P[0], mul3(t0, r * 0.7)), e = add3(P[m - 1], mul3(t1, r * 0.7));
    const is = out.v(s[0], s[1], s[2], -t0[0] * L, -t0[1] * L, -t0[2] * L, t);
    const ie = out.v(e[0], e[1], e[2], t1[0] * L, t1[1] * L, t1[2] * L, t);
    const last = first + (m - 1) * sides;
    for (let k = 0; k < sides; k++) {
      const k1 = (k + 1) % sides;
      out.tri(is, first + k1, first + k);
      out.tri(ie, last + k, last + k1);
    }
  }

  /** Risco de tinta com a cor por cima (a colher, as sobrancelhas, os gravetos do coque): tubo com contorno. */
  _tube(it) {
    const P = it.pts.map(T3);
    const c = it.col;
    // o contorno do 2.5D (a tinta que sobra de cada lado) na escala do contorno do Birim
    const L = Math.max(0.3, Math.min(3, (it.ink || 0) / (this._inkW * 1.2)));
    this._tubeAlong(P, Math.max(0.3, it.w / 2), 8, freeTones(c), L, true);
  }

  /** O que é solto: elipse vira elipsoide, polígono vira placa (dos dois lados), risco vira tubo fino, anel vira aro. */
  _free(it) {
    const c = [it.col[0], it.col[1], it.col[2], 1];
    this._lastEll = null;
    if (it.kind === 'ell') {
      const u = T3(it.u), v = T3(it.v);
      const th = 0.45 * Math.min(len3(u), len3(v));
      const w = mul3(norm3(cross3(u, v)), th);
      this._lastEll = this._ellipsoid(T3(it.c), u, v, w, freeTones(c), it.ink ? 1 : NO_INK);
    } else if (it.kind === 'poly') this._plate(it.pts.map(T3), flatTones(c));
    else if (it.kind === 'line') this._tubeAlong(it.pts.map(T3), Math.max(0.3, it.w / 2), 5, freeTones(c), NO_INK, false);
    else if (it.kind === 'ring') this._tubeAlong(this._ringPts(it), Math.max(0.3, it.w / 2), 5, freeTones(c), NO_INK, false);
  }

  /**
   * Os pontos de um anel (elipse riscada). A elipse sem giro e achatada como um círculo deitado visto pela câmera do
   * 2.5D (o caldo subindo em volta do cabo) vira um círculo deitado; as outras ficam no plano da tela que gravou.
   */
  _ringPts(it) {
    const c = T3(it.c);
    let u = T3(it.u), v = T3(it.v);
    if (Math.abs(it.rot || 0) < 0.01 && it.ratio > 0.25 && it.ratio < 0.75) {
      const r = len3(u);
      const ux = norm3([u[0], 0, u[2]], [1, 0, 0]);
      u = mul3(ux, r);
      v = mul3(cross3(ux, [0, 1, 0]), r);
    }
    const pts = [];
    for (let k = 0; k <= 16; k++) {
      const ph = (k / 16) * TAU;
      pts.push(add3(c, add3(mul3(u, Math.cos(ph)), mul3(v, Math.sin(ph)))));
    }
    return pts;
  }

  /** Uma placa (polígono solto, como o vermelho da boca aberta): dos dois lados, sem contorno. */
  _plate(P, t) {
    if (P.length < 3) return;
    let n = [0, 0, 0];
    for (let i = 0; i < P.length; i++) {
      const a = P[i], b = P[(i + 1) % P.length];
      n[0] += (a[1] - b[1]) * (a[2] + b[2]);
      n[1] += (a[2] - b[2]) * (a[0] + b[0]);
      n[2] += (a[0] - b[0]) * (a[1] + b[1]);
    }
    n = norm3(n);
    const out = this.out;
    for (const side of [1, -1]) {
      const first = out.n;
      for (const p of P) out.v(p[0], p[1], p[2], n[0] * side * NO_INK, n[1] * side * NO_INK, n[2] * side * NO_INK, t);
      const nn = mul3(n, side);
      for (let i = 1; i < P.length - 1; i++) out.triFacing(first, first + i, first + i + 1, nn);
    }
  }

  // ---- os adesivos: os detalhes pintados num volume, colados na superfície dele
  /** Os planos dos triângulos do dono (a normal e a distância do meio dele), feitos uma vez por quadro. */
  _planes(o) {
    if (o.planes) return o.planes;
    const P = this.out.P, I = this.out.I;
    const nt = (o.iE - o.iS) / 3;
    const pl = new Float32Array(nt * 4);
    for (let f = 0; f < nt; f++) {
      const ia = I[o.iS + f * 3] * 3, ib = I[o.iS + f * 3 + 1] * 3, ic = I[o.iS + f * 3 + 2] * 3;
      const ab = [P[ib] - P[ia], P[ib + 1] - P[ia + 1], P[ib + 2] - P[ia + 2]];
      const ac = [P[ic] - P[ia], P[ic + 1] - P[ia + 1], P[ic + 2] - P[ia + 2]];
      const n = cross3(ab, ac);
      const l = len3(n);
      if (l < 1e-9) continue;
      pl[f * 4] = n[0] / l;
      pl[f * 4 + 1] = n[1] / l;
      pl[f * 4 + 2] = n[2] / l;
      pl[f * 4 + 3] = (n[0] * (P[ia] - o.c0[0]) + n[1] * (P[ia + 1] - o.c0[1]) + n[2] * (P[ia + 2] - o.c0[2])) / l;
    }
    o.planes = pl;
    return pl;
  }

  /**
   * Leva um ponto do adesivo até a casca do dono pela linha de visão de quem gravou: só a fundura muda, o lugar na tela é
   * o do 2.5D. A revisão de 23/12 achou, com a reta que sai do meio do dono, o remendo do xale 5 a 11 cm fora do lugar e
   * as dobras da saia em zigue-zague (a fundura levantada errada virava passo de lado). Se a linha passa fora do volume
   * (o detalhe pintado um pouco além da beirada), a reta do meio, como antes. { p, fn (normal da face), sn (normal lisa,
   * como a do volume) } ou null.
   */
  _snap(o, q) {
    const V = this._V3;
    if (V) {
      if (o.ell) {
        const h = lineEllipsoid(o.ell, q[0], q[1], q[2], V, true);
        if (h) return h;
      } else {
        const sv = this._lineGrid(o, q[0], q[1], q[2]);
        if (sv !== null) return this._hitPoint(o, o.planes, this._hf, q[0] + V[0] * sv, q[1] + V[1] * sv, q[2] + V[2] * sv, false);
      }
    }
    return this._snapRadial(o, q);
  }

  /**
   * O furo da linha de visão no casco do dono pela grade na tela das faces viradas para a câmera (`_frontGrid`): a face
   * cujo triângulo contém o ponto, na tela, é a do furo da frente (o casco é convexo). Devolve s (a face em `_hf`) ou null
   * (passa fora). Bem mais rápido que olhar todos os planos do casco.
   */
  _lineGrid(o, qx, qy, qz) {
    const g = o.grid || this._frontGrid(o);
    const E1 = this._E1, E2 = this._E2;
    const gx = Math.floor((qx * E1[0] + qy * E1[1] + qz * E1[2] - g.x0) / g.cw);
    const gy = Math.floor((qx * E2[0] + qy * E2[1] + qz * E2[2] - g.y0) / g.ch);
    if (gx < 0 || gy < 0 || gx >= GRID || gy >= GRID) return null;
    const pl = o.planes, V = this._V3, cell = gy * GRID + gx;
    const ox = qx - o.c0[0], oy = qy - o.c0[1], oz = qz - o.c0[2];
    for (let j = g.start[cell]; j < g.start[cell + 1]; j++) {
      const f = g.idx[j], k = f * 4;
      const nd = pl[k] * V[0] + pl[k + 1] * V[1] + pl[k + 2] * V[2];
      const sv = (pl[k + 3] - (pl[k] * ox + pl[k + 1] * oy + pl[k + 2] * oz)) / nd;
      if (this._inFace(o, f, qx + V[0] * sv, qy + V[1] * sv, qz + V[2] * sv)) {
        this._hf = f;
        return sv;
      }
    }
    return null;
  }

  /** As faces do casco viradas para a câmera, por quadradinho da tela (GRID × GRID na caixa dele): feita uma vez por quadro. */
  _frontGrid(o) {
    const pl = this._planes(o), V = this._V3, E1 = this._E1, E2 = this._E2, P = this.out.P, I = this.out.I;
    const box = o.box || (o.box = this._boxOf(o));
    const x0 = box[0] - 0.01, y0 = box[1] - 0.01;
    const cw = Math.max(1e-3, (box[2] - box[0] + 0.02) / GRID), ch = Math.max(1e-3, (box[3] - box[1] + 0.02) / GRID);
    const nf = (o.iE - o.iS) / 3;
    const rng = new Int16Array(nf * 4).fill(-1);
    const count = new Int32Array(GRID * GRID + 1);
    for (let f = 0; f < nf; f++) {
      const k = f * 4;
      if (pl[k] * V[0] + pl[k + 1] * V[1] + pl[k + 2] * V[2] <= 1e-9) continue;
      let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
      for (let j = 0; j < 3; j++) {
        const vi = I[o.iS + f * 3 + j] * 3;
        const a = P[vi] * E1[0] + P[vi + 1] * E1[1] + P[vi + 2] * E1[2];
        const b = P[vi] * E2[0] + P[vi + 1] * E2[1] + P[vi + 2] * E2[2];
        if (a < a0) a0 = a;
        if (a > a1) a1 = a;
        if (b < b0) b0 = b;
        if (b > b1) b1 = b;
      }
      const gx0 = Math.max(0, Math.floor((a0 - x0) / cw)), gx1 = Math.min(GRID - 1, Math.floor((a1 - x0) / cw));
      const gy0 = Math.max(0, Math.floor((b0 - y0) / ch)), gy1 = Math.min(GRID - 1, Math.floor((b1 - y0) / ch));
      rng[k] = gx0;
      rng[k + 1] = gx1;
      rng[k + 2] = gy0;
      rng[k + 3] = gy1;
      for (let gy = gy0; gy <= gy1; gy++) for (let gx = gx0; gx <= gx1; gx++) count[gy * GRID + gx + 1]++;
    }
    for (let c = 0; c < GRID * GRID; c++) count[c + 1] += count[c];
    const start = count.slice();
    const idx = new Int32Array(count[GRID * GRID]);
    for (let f = 0; f < nf; f++) {
      const k = f * 4;
      if (rng[k] < 0) continue;
      for (let gy = rng[k + 2]; gy <= rng[k + 3]; gy++) for (let gx = rng[k]; gx <= rng[k + 1]; gx++) idx[count[gy * GRID + gx]++] = f;
    }
    o.grid = { x0, y0, cw, ch, start, idx };
    return o.grid;
  }

  /** O ponto até a casca pela reta que sai do meio do dono (o volume é convexo: ela fura a casca uma vez só). */
  _snapRadial(o, q) {
    let dx = q[0] - o.c0[0], dy = q[1] - o.c0[1], dz = q[2] - o.c0[2];
    const l = hyp3(dx, dy, dz);
    if (l > 1e-6) {
      dx /= l;
      dy /= l;
      dz /= l;
    } else {
      dx = 0;
      dy = 1;
      dz = 0;
    }
    if (o.ell) return snapEllipsoid(o.ell, dx, dy, dz);
    const pl = this._planes(o);
    for (const f of o.hint) {
      const h = this._hitOn(o, pl, f, dx, dy, dz, true);
      if (h) return h;
    }
    // (uma face com t negativo está do avesso: pula, em vez de desistir do ponto)
    let best = Infinity, bf = -1;
    for (let f = 0, k = 0; k < pl.length; f++, k += 4) {
      const nd = pl[k] * dx + pl[k + 1] * dy + pl[k + 2] * dz;
      if (nd <= 1e-9) continue;
      const t = pl[k + 3] / nd;
      if (!(t >= 0)) continue;
      if (t < best) {
        best = t;
        bf = f;
      }
    }
    if (bf < 0 || !Number.isFinite(best)) return null;
    o.hint.unshift(bf);
    if (o.hint.length > 4) o.hint.length = 4;
    return this._hitOn(o, pl, bf, dx, dy, dz, false);
  }

  /** O furo da reta no triângulo `f` do dono (`strict`: só se cair dentro dele), com a normal lisa do lugar. */
  _hitOn(o, pl, f, dx, dy, dz, strict) {
    const k = f * 4;
    const nd = pl[k] * dx + pl[k + 1] * dy + pl[k + 2] * dz;
    if (nd <= 1e-9) return null;
    const t = pl[k + 3] / nd;
    if (!(t >= 0) || !Number.isFinite(t)) return null;
    return this._hitPoint(o, pl, f, o.c0[0] + dx * t, o.c0[1] + dy * t, o.c0[2] + dz * t, strict);
  }

  /** Se o ponto (no plano do triângulo `f` do dono) cai dentro dele (sem criar nada: o teste rápido da dica). */
  _inFace(o, f, px, py, pz) {
    const P = this.out.P, I = this.out.I;
    const ia = I[o.iS + f * 3] * 3, ib = I[o.iS + f * 3 + 1] * 3, ic = I[o.iS + f * 3 + 2] * 3;
    const ax = P[ia], ay = P[ia + 1], az = P[ia + 2];
    const v0x = P[ib] - ax, v0y = P[ib + 1] - ay, v0z = P[ib + 2] - az;
    const v1x = P[ic] - ax, v1y = P[ic + 1] - ay, v1z = P[ic + 2] - az;
    const v2x = px - ax, v2y = py - ay, v2z = pz - az;
    const d00 = v0x * v0x + v0y * v0y + v0z * v0z, d01 = v0x * v1x + v0y * v1y + v0z * v1z, d11 = v1x * v1x + v1y * v1y + v1z * v1z;
    const d20 = v2x * v0x + v2y * v0y + v2z * v0z, d21 = v2x * v1x + v2y * v1y + v2z * v1z;
    const den = d00 * d11 - d01 * d01;
    if (!(Math.abs(den) > 1e-12)) return false;
    const bv = (d11 * d20 - d01 * d21) / den, bw = (d00 * d21 - d01 * d20) / den;
    return bv >= -1e-4 && bw >= -1e-4 && bv + bw <= 1 + 1e-4;
  }

  /** O ponto (px, py, pz) no plano do triângulo `f` do dono (`strict`: só se cair dentro dele), com a normal lisa dali. */
  _hitPoint(o, pl, f, px, py, pz, strict) {
    const k = f * 4;
    const P = this.out.P, N = this.out.N, I = this.out.I;
    const ia = I[o.iS + f * 3], ib = I[o.iS + f * 3 + 1], ic = I[o.iS + f * 3 + 2];
    const ax = P[ia * 3], ay = P[ia * 3 + 1], az = P[ia * 3 + 2];
    const v0x = P[ib * 3] - ax, v0y = P[ib * 3 + 1] - ay, v0z = P[ib * 3 + 2] - az;
    const v1x = P[ic * 3] - ax, v1y = P[ic * 3 + 1] - ay, v1z = P[ic * 3 + 2] - az;
    const v2x = px - ax, v2y = py - ay, v2z = pz - az;
    const d00 = v0x * v0x + v0y * v0y + v0z * v0z, d01 = v0x * v1x + v0y * v1y + v0z * v1z, d11 = v1x * v1x + v1y * v1y + v1z * v1z;
    const d20 = v2x * v0x + v2y * v0y + v2z * v0z, d21 = v2x * v1x + v2y * v1y + v2z * v1z;
    const den = d00 * d11 - d01 * d01;
    let bv = 0, bw = 0;
    if (Math.abs(den) > 1e-12) {
      bv = (d11 * d20 - d01 * d21) / den;
      bw = (d00 * d21 - d01 * d20) / den;
    }
    if (strict && (bv < -1e-4 || bw < -1e-4 || bv + bw > 1 + 1e-4)) return null;
    bv = Math.max(0, Math.min(1, bv));
    bw = Math.max(0, Math.min(1 - bv, bw));
    const bu = 1 - bv - bw;
    const fn = [pl[k], pl[k + 1], pl[k + 2]];
    const sn = norm3(
      [
        N[ia * 3] * bu + N[ib * 3] * bv + N[ic * 3] * bw,
        N[ia * 3 + 1] * bu + N[ib * 3 + 1] * bv + N[ic * 3 + 1] * bw,
        N[ia * 3 + 2] * bu + N[ib * 3 + 2] * bv + N[ic * 3 + 2] * bw,
      ],
      fn,
    );
    return { p: [px, py, pz], fn, sn };
  }

  /** Os tons de um detalhe: a cor dele por cima do que está embaixo; pintado dentro do volume, ganha a sombra dele. */
  _decalTones(o, it) {
    const under = o.last || o.lt.base;
    const a = it.a;
    const c = a >= 0.97 ? [it.col[0], it.col[1], it.col[2], 1] : over(it.col, under, a);
    if ((it.kind === 'poly' || it.kind === 'ell') && a >= 0.97) o.last = c;
    if (!it.shaded) return flatTones(c);
    const lt = o.lt;
    return tones(c, lt.shade ? over(lt.shade, c) : c, lt.light ? over(lt.light, c) : c);
  }

  _decal(o, it) {
    const t = this._decalTones(o, it);
    // (cada detalhe um pouco acima do anterior no mesmo volume: o de cima não briga com o de baixo)
    const eps = Math.min(0.9, 0.12 + 0.07 * o.layer++);
    if (it.kind === 'ell') this._decalEll(o, it, t, eps);
    else if (it.kind === 'poly') this._decalPoly(o, it.pts.map(T3), t, eps);
    else if (it.kind === 'line') this._ribbon(o, it.pts.map(T3), it.w / 2, t, eps);
    else if (it.kind === 'ring') this._ribbon(o, this._ringPts(it), it.w / 2, t, eps);
  }

  /** Um ponto do adesivo: na casca, um pouco para fora; a normal lisa (o adesivo acende e escurece com o volume). */
  _decalV(o, q, t, eps) {
    const h = this._snap(o, q);
    if (!h) return -1;
    return this.out.v(h.p[0] + h.fn[0] * eps, h.p[1] + h.fn[1] * eps, h.p[2] + h.fn[2] * eps, h.sn[0] * NO_INK, h.sn[1] * NO_INK, h.sn[2] * NO_INK, t);
  }
  _facing(o, a, b, c) {
    if (a < 0 || b < 0 || c < 0) return;
    const N = this.out.N;
    // (a frente do triângulo para fora do volume: a normal lisa do 1º ponto)
    this.out.triToward(a, b, c, N[a * 3], N[a * 3 + 1], N[a * 3 + 2]);
  }

  _decalEll(o, it, t, eps) {
    const c = T3(it.c), u = T3(it.u), v = T3(it.v);
    const big = Math.max(len3(u), len3(v));
    const M = big > 3 ? 12 : 8;
    const rings = big > 4.5 ? 2 : 1;
    const center = this._decalV(o, c, t, eps);
    let prev = null;
    for (let j = 1; j <= rings; j++) {
      const f = j / rings;
      const ring = [];
      for (let k = 0; k < M; k++) {
        const ph = (k / M) * TAU;
        ring.push(this._decalV(o, add3(c, add3(mul3(u, Math.cos(ph) * f), mul3(v, Math.sin(ph) * f))), t, eps));
      }
      for (let k = 0; k < M; k++) {
        const k1 = (k + 1) % M;
        if (!prev) this._facing(o, center, ring[k], ring[k1]);
        else {
          this._facing(o, prev[k], ring[k], ring[k1]);
          this._facing(o, prev[k], ring[k1], prev[k1]);
        }
      }
      prev = ring;
    }
  }

  /** Polígono pintado no volume (o avental, o remendo, um dente): em triângulos pequenos, cada ponto na casca. */
  _decalPoly(o, P, t, eps) {
    const tol = Math.max(0.05, eps * 0.5);
    for (let i = 1; i < P.length - 1; i++) {
      const A = P[0], B = P[i], C = P[i + 1];
      const big = Math.max(len3(sub3(B, A)), len3(sub3(C, A)), len3(sub3(C, B)));
      let k = Math.max(1, Math.min(6, Math.ceil(big / 3.5)));
      // o quanto o meio do triângulo inteiro afunda na casca curva: cai com o quadrado do pedaço, então k cresce com a raiz
      // (a revisão de 23/12 achou o remendo do xale 27% dentro do volume)
      const ha = this._snap(o, A), hb = this._snap(o, B), hc = this._snap(o, C);
      const hg = ha && hb && hc ? this._snap(o, [(A[0] + B[0] + C[0]) / 3, (A[1] + B[1] + C[1]) / 3, (A[2] + B[2] + C[2]) / 3]) : null;
      if (hg) {
        const gap =
          (hg.p[0] - (ha.p[0] + hb.p[0] + hc.p[0]) / 3) * hg.fn[0] +
          (hg.p[1] - (ha.p[1] + hb.p[1] + hc.p[1]) / 3) * hg.fn[1] +
          (hg.p[2] - (ha.p[2] + hb.p[2] + hc.p[2]) / 3) * hg.fn[2];
        if (gap > tol) k = Math.max(k, Math.min(POLY_K_MAX, Math.ceil(Math.sqrt(gap / tol))));
      }
      const id = [];
      for (let a = 0; a <= k; a++) {
        id.push([]);
        for (let b = 0; b <= k - a; b++) {
          const q = add3(A, add3(mul3(sub3(B, A), a / k), mul3(sub3(C, A), b / k)));
          id[a].push(this._decalV(o, q, t, eps));
        }
      }
      for (let a = 0; a < k; a++) {
        for (let b = 0; b < k - a; b++) {
          this._facing(o, id[a][b], id[a + 1][b], id[a][b + 1]);
          if (b < k - a - 1) this._facing(o, id[a + 1][b], id[a + 1][b + 1], id[a][b + 1]);
        }
      }
    }
  }

  /** Risco pintado no volume (a linha da boca, as escamas, a barra da saia): uma fita colada na casca. */
  _ribbon(o, P, r, t, eps) {
    // os pontos na casca; onde a corda entre dois deles passa por dentro do volume (mais que metade do eps), pontos no
    // meio (a revisão de 23/12 achou o punho da manga 71% enterrado: só as pontas iam para a casca)
    const tol = Math.max(0.05, eps * 0.5);
    const hits = [];
    let pq = null, ph = null;
    for (const q of P) {
      const h = this._snap(o, q);
      if (h && ph) this._split(o, pq, q, ph, h, tol, SPLIT_DEPTH, hits);
      hits.push(h);
      pq = q;
      ph = h;
    }
    const out = this.out;
    let prevL = -1, prevR = -1;
    for (let i = 0; i < hits.length; i++) {
      const h = hits[i];
      if (!h) {
        prevL = prevR = -1;
        continue;
      }
      const a = hits[Math.max(0, i - 1)] || h, b = hits[Math.min(hits.length - 1, i + 1)] || h;
      const tt = norm3(sub3(b.p, a.p), perp3(h.fn));
      const side = norm3(cross3(h.fn, tt), perp3(h.fn));
      const w = Math.max(0.25, r);
      const c = add3(h.p, mul3(h.fn, eps));
      const L = out.v(c[0] + side[0] * w, c[1] + side[1] * w, c[2] + side[2] * w, h.sn[0] * NO_INK, h.sn[1] * NO_INK, h.sn[2] * NO_INK, t);
      const R = out.v(c[0] - side[0] * w, c[1] - side[1] * w, c[2] - side[2] * w, h.sn[0] * NO_INK, h.sn[1] * NO_INK, h.sn[2] * NO_INK, t);
      if (prevL >= 0) {
        this._facing(o, prevL, prevR, R);
        this._facing(o, prevL, R, L);
      }
      prevL = L;
      prevR = R;
    }
  }

  /** Corta o trecho a–b ao meio enquanto o meio da corda ficar dentro do volume (mais que `tol`), guardando os pontos. */
  _split(o, qa, qb, ha, hb, tol, depth, hits) {
    if (depth <= 0) return;
    const qm = [(qa[0] + qb[0]) / 2, (qa[1] + qb[1]) / 2, (qa[2] + qb[2]) / 2];
    const hm = this._snap(o, qm);
    if (!hm) return;
    const gap =
      (hm.p[0] - (ha.p[0] + hb.p[0]) / 2) * hm.fn[0] + (hm.p[1] - (ha.p[1] + hb.p[1]) / 2) * hm.fn[1] + (hm.p[2] - (ha.p[2] + hb.p[2]) / 2) * hm.fn[2];
    if (!(gap > tol)) return;
    this._split(o, qa, qm, ha, hm, tol, depth - 1, hits);
    hits.push(hm);
    this._split(o, qm, qb, hm, hb, tol, depth - 1, hits);
  }

  /** A linha de visão de quem gravou (V, para a câmera) e dois eixos da tela, em coordenadas do three. */
  _setView(view) {
    const l = view ? hyp3(view.x, view.y, view.z) : 0;
    if (!(l > 1e-9)) {
      this._V3 = null;
      return;
    }
    const V = [view.x / l, view.z / l, view.y / l];
    this._V3 = V;
    // (V × para cima: um eixo deitado da tela; o outro, os dois juntos. Só para as caixas na tela)
    this._E1 = norm3([-V[2], 0, V[0]], [1, 0, 0]);
    this._E2 = cross3(this._E1, V);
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
  _overPaint(k, r, recs, hand = false) {
    if (r.vE <= r.vS) return;
    const grp = this._grp, gk = grp[k], trust = this._trust, near = this._near;
    if (!trust && gk < 0) return;
    const box = (r.box = this._boxOf(r));
    // (a base: até onde a frente de quem empurra pode estar. O volume só anda se for a mão na ponta do braço)
    const bj = this._baseOf(k, recs, box), bo = bj >= 0 ? recs[bj] : null;
    if (hand && !(bo && isHandOf(this._items[k], this._items[bj]))) return;
    const cands = this._cands, caps = this._caps;
    cands.length = 0;
    caps.length = 0;
    for (let j = 0; j < recs.length; j++) {
      const c = recs[j];
      if (j === k || !c || c.vE <= c.vS) continue;
      if (j > k && c.free) continue;
      const b = c.box || (c.box = this._boxOf(c));
      if (b[0] > box[2] || b[2] < box[0] || b[1] > box[3] || b[3] < box[1]) continue;
      // (sem a ordem das partes para esta câmera, só a mesma parte empurra; quem é de outra parte só é teto, se está na
      // frente da peça. O braço de lá do lado de cá — a colher na mão do outro lado — também só é teto para as outras
      // partes: a ordem dele vem de atrás do tronco, e os fiapos da franja passavam por cima dele, na revisão final)
      if (j < k && (trust || grp[j] === gk) && !(near >= 0 && grp[j] === near && gk !== near)) {
        // (o ponto dele mais para a câmera: o furo pela linha de visão fica num triângulo feito com os pontos dele, então
        // nunca passa disso, mais a folga do teste do triângulo. O elipsoide é pela conta e pode passar dos pontos)
        if (c.dmax === null) c.dmax = c.ell ? Infinity : this._depthOf(c, 1) + 0.05;
        cands.push(c);
      } else {
        // (só volume ou braço é teto: a peça solta de outra parte podia estar escondida atrás da base da peça e a segurava
        // dentro dela — os dentes da Cuca caída, na 3ª revisão)
        if (c.free) continue;
        // (e o mais para trás: o furo da frente nunca fica atrás dele; e o mais para a câmera, como acima)
        if (c.dmin === null) c.dmin = c.ell ? -Infinity : -this._depthOf(c, -1) - 0.05;
        if (c.dmax === null) c.dmax = c.ell ? Infinity : this._depthOf(c, 1) + 0.05;
        caps.push(c);
      }
    }
    if (!cands.length) return;
    const P = this.out.P, V = this._V3, E1 = this._E1, E2 = this._E2;
    // (até onde a frente de quem empurra pode estar: a frente da base, mais a folga)
    let top = Infinity;
    if (bo && bo.vE > bo.vS) {
      if (bo.dtop === null) bo.dtop = this._depthOf(bo, 1);
      top = bo.dtop + OVER_BASE;
      // (a base que é uma peça solta empurrada — a folha de antes, a semente de antes — passa adiante o limite que ela
      // tinha: a folha de cima do coque andava 0,5 cm em vez de 3,1 e ficava meio enterrada, na 3ª revisão)
      if (bo.free && bo.top > top) top = bo.top;
    }
    r.top = top;
    let shift = 0;
    const N = this.out.N;
    const stride = hand ? 1 : Math.max(1, Math.ceil((r.vE - r.vS) / OVER_SAMPLES));
    for (let i = r.vS; i < r.vE; i += stride) {
      // (da mão, só a casca virada para a câmera: a de trás fica atrás dela mesma)
      if (hand && N[i * 3] * V[0] + N[i * 3 + 1] * V[1] + N[i * 3 + 2] * V[2] <= 0) continue;
      const qx = P[i * 3], qy = P[i * 3 + 1], qz = P[i * 3 + 2];
      const sa = qx * E1[0] + qy * E1[1] + qz * E1[2], sb = qx * E2[0] + qy * E2[1] + qz * E2[2];
      const qd = qx * V[0] + qy * V[1] + qz * V[2];
      for (const c of cands) {
        // (quem fica inteiro atrás do ponto, mais que o empurrão que já tem, não muda nada: 80% das contas, na revisão)
        if (c.dmax - qd + OVER_EPS <= shift) continue;
        const b = c.box;
        if (sa < b[0] || sa > b[2] || sb < b[1] || sb > b[3]) continue;
        const sv = this._frontAlong(c, qx, qy, qz);
        if (sv !== null && sv + OVER_EPS > shift && qd + sv <= top) shift = sv + OVER_EPS;
      }
    }
    if (!(shift > 0)) return;
    // o teto: em cada ponto da peça (todos: passar na frente de quem a cobre aparece), a frente de quem foi pintado depois
    // e está na frente dela ali. O risco (o fiapo da franja, a garra) anda ponto a ponto (a câmera é ortográfica: andar
    // pela linha de visão só muda a fundura; cortar o risco inteiro por um ponto escondia fiapos da franja de frente e os
    // fazia piscar andando, na 3ª revisão). A peça com área — a placa, a elipse — e a mão, um casco, andam inteiras (o
    // menor de todos): ponto a ponto, o triângulo entre um ponto cortado e um solto atravessava o teto, e o fundo da boca
    // virava uma placa escura por cima do focinho, cantando, na revisão final
    let lo = shift;
    if (caps.length && !hand && this._items[k].kind === 'line') {
      let moved = false;
      for (let i = r.vS; i < r.vE; i++) {
        const qx = P[i * 3], qy = P[i * 3 + 1], qz = P[i * 3 + 2];
        const sa = qx * E1[0] + qy * E1[1] + qz * E1[2], sb = qx * E2[0] + qy * E2[1] + qz * E2[2];
        const qd = qx * V[0] + qy * V[1] + qz * V[2];
        let s = shift;
        for (const c of caps) {
          // (inteiro na frente além do empurrão, ou inteiro atrás do ponto: não corta nada)
          if (c.dmin - qd - OVER_EPS >= s || c.dmax <= qd) continue;
          const b = c.box;
          if (sa < b[0] || sa > b[2] || sb < b[1] || sb > b[3]) continue;
          const sv = this._capFront(c, qx, qy, qz);
          if (sv !== null && sv > 0 && sv - OVER_EPS < s) s = sv - OVER_EPS;
        }
        if (!(s > 0)) s = 0;
        else {
          moved = true;
          P[i * 3] += V[0] * s;
          P[i * 3 + 1] += V[1] * s;
          P[i * 3 + 2] += V[2] * s;
        }
        if (s < lo) lo = s;
      }
      if (!moved) return;
    } else {
      if (caps.length) {
        for (let i = r.vS; i < r.vE; i++) {
          const qx = P[i * 3], qy = P[i * 3 + 1], qz = P[i * 3 + 2];
          const sa = qx * E1[0] + qy * E1[1] + qz * E1[2], sb = qx * E2[0] + qy * E2[1] + qz * E2[2];
          const qd = qx * V[0] + qy * V[1] + qz * V[2];
          for (const c of caps) {
            if (c.dmin - qd - OVER_EPS >= shift || c.dmax <= qd) continue;
            const b = c.box;
            if (sa < b[0] || sa > b[2] || sb < b[1] || sb > b[3]) continue;
            const sv = this._capFront(c, qx, qy, qz);
            if (sv !== null && sv > 0 && sv - OVER_EPS < shift) shift = sv - OVER_EPS;
          }
          if (!(shift > 0)) return;
        }
      }
      for (let i = r.vS * 3; i < r.vE * 3; i += 3) {
        P[i] += V[0] * shift;
        P[i + 1] += V[1] * shift;
        P[i + 2] += V[2] * shift;
      }
      lo = shift;
    }
    // (o elipsoide da peça anda junto: a peça pintada depois dela, o caldo na concha, mede contra o lugar novo. A elipse
    // anda inteira; se uma peça com elipsoide andasse só em parte, ela passaria a medir pelos triângulos de verdade — o
    // elipsoide no lugar do ponto que menos andou escondia o crochê do nó do xale, na verificação da 3ª revisão)
    if (r.ell) r.ell = lo >= shift - 1e-9 ? { ...r.ell, c: [r.ell.c[0] + V[0] * lo, r.ell.c[1] + V[1] * lo, r.ell.c[2] + V[2] * lo] } : null;
    // (o casco anda com o meio dele: os planos e a grade na tela continuam valendo; as funduras guardadas, não)
    if (r.c0) r.c0 = [r.c0[0] + V[0] * lo, r.c0[1] + V[1] * lo, r.c0[2] + V[2] * lo];
    r.dmax = r.dmin = r.dtop = null;
    this.overPushed++;
  }

  /**
   * A base da peça solta k: a última peça "de corpo" (volume, braço ou elipse; o tubo, fino, não) da mesma parte,
   * pintada antes dela e embaixo dela ou encostada nela na tela (a caixa) — onde o 2.5D a pintou: a concha do caldo, a
   * mão das garras, o focinho dos dentes, o xale da franja, o coque das folhas (não o graveto). Devolve o índice dela
   * (sem uma, -1).
   */
  _baseOf(k, recs, box) {
    const items = this._items, grp = this._grp, gk = grp[k];
    for (let j = k - 1; j >= 0; j--) {
      if (grp[j] !== gk) continue;
      const c = recs[j];
      if (!c || c.vE <= c.vS) continue;
      const kind = items[j].kind;
      if (kind !== 'vol' && kind !== 'limb' && kind !== 'ell') continue;
      // (encostada também conta: a garra sai da beirada da mão)
      const b = c.box || (c.box = this._boxOf(c));
      const m = BASE_TOUCH;
      if (b[0] - m > box[2] || b[2] + m < box[0] || b[1] - m > box[3] || b[3] + m < box[1]) continue;
      return j;
    }
    return -1;
  }

  /** O ponto da peça mais para a câmera, pela linha de visão (`sign` 1: o maior P·V), ou o mais para trás (-1: -menor). */
  _depthOf(r, sign) {
    const P = this.out.P, V = this._V3;
    let d = -Infinity;
    for (let i = r.vS * 3; i < r.vE * 3; i += 3) {
      const t = sign * (P[i] * V[0] + P[i + 1] * V[1] + P[i + 2] * V[2]);
      if (t > d) d = t;
    }
    return d;
  }

  /** A caixa de uma peça na tela (nos eixos `_E1`, `_E2`): [x0, y0, x1, y1]. */
  _boxOf(r) {
    const P = this.out.P, E1 = this._E1, E2 = this._E2;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = r.vS * 3; i < r.vE * 3; i += 3) {
      const a = P[i] * E1[0] + P[i + 1] * E1[1] + P[i + 2] * E1[2];
      const b = P[i] * E2[0] + P[i + 1] * E2[1] + P[i + 2] * E2[2];
      if (a < x0) x0 = a;
      if (a > x1) x1 = a;
      if (b < y0) y0 = b;
      if (b > y1) y1 = b;
    }
    return [x0, y0, x1, y1];
  }

  /** Quanto falta, pela linha de visão, do ponto q até a frente da peça `c` (o furo de maior s), ou null (passa fora). */
  /**
   * A frente de quem é teto: a do volume-elipsoide é a desenhada (pela grade da tela, como a dos outros volumes), e não a
   * da conta — na beirada, a conta fica até 1,2 cm na frente dos triângulos e comia a folga do empurrão (o teste dele
   * passava por 0,0025 cm, na revisão final). O resto, como `_frontAlong`.
   */
  _capFront(c, qx, qy, qz) {
    return c.ell ? this._lineGrid(c, qx, qy, qz) : this._frontAlong(c, qx, qy, qz);
  }

  _frontAlong(c, qx, qy, qz) {
    const V = this._V3;
    if (c.ell) return lineEllipsoid(c.ell, qx, qy, qz, V, false);
    if (!c.free) return this._lineGrid(c, qx, qy, qz);
    // (a peça solta ou o tubo: triângulo a triângulo, o furo mais para a câmera)
    const P = this.out.P, I = this.out.I;
    let best = null;
    for (let f = c.iS; f < c.iE; f += 3) {
      const a = I[f] * 3, b = I[f + 1] * 3, d = I[f + 2] * 3;
      const e1x = P[b] - P[a], e1y = P[b + 1] - P[a + 1], e1z = P[b + 2] - P[a + 2];
      const e2x = P[d] - P[a], e2y = P[d + 1] - P[a + 1], e2z = P[d + 2] - P[a + 2];
      const px = V[1] * e2z - V[2] * e2y, py = V[2] * e2x - V[0] * e2z, pz = V[0] * e2y - V[1] * e2x;
      const det = e1x * px + e1y * py + e1z * pz;
      if (Math.abs(det) < 1e-12) continue;
      const inv = 1 / det;
      const sx = qx - P[a], sy = qy - P[a + 1], sz = qz - P[a + 2];
      const u = (sx * px + sy * py + sz * pz) * inv;
      if (u < 0 || u > 1) continue;
      const wx = sy * e1z - sz * e1y, wy = sz * e1x - sx * e1z, wz = sx * e1y - sy * e1x;
      const v = (V[0] * wx + V[1] * wy + V[2] * wz) * inv;
      if (v < 0 || u + v > 1) continue;
      const t = (e2x * wx + e2y * wy + e2z * wz) * inv;
      if (best === null || t > best) best = t;
    }
    return best;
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
      const f = T3(frame.foot);
      for (let i = 0; i < nv * 3; i += 3) {
        P[i] = f[0] + (out.P[i] - f[0]) * s;
        P[i + 1] = f[1] + (out.P[i + 1] - f[1]) * s;
        P[i + 2] = f[2] + (out.P[i + 2] - f[2]) * s;
      }
    }
    this.pulled = pull && frame.view ? pullInside(P, nv, pull, frame.view) : 0;
    // (a frente depois do puxão: o quadro das notas vai na frente do que foi puxado também — o rosto em cima do caldeirão,
    // com a câmera do outro lado)
    this.front = frame.view ? frontOf(P, nv, frame.foot, frame.view) : 0;
    geo.attributes.normal.array.set(out.N.subarray(0, nv * 3));
    for (const k of ['position', 'normal']) mark(geo.attributes[k], nv * 3);
    // (as cores e o índice repetem o quadro anterior na maior parte do tempo, parada ou mexendo: aí não sobem de novo —
    // metade dos bytes de cada quadro, segundo a revisão de 23/12)
    this.uploads = 2;
    this.uploads += sendIfChanged(geo.attributes.cBase, out.CB, nv * 3);
    this.uploads += sendIfChanged(geo.attributes.cShade, out.CS, nv * 3);
    this.uploads += sendIfChanged(geo.attributes.cLit, out.CL, nv * 3);
    this.uploads += sendIfChanged(geo.index, out.I, ni);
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
    old.dispose();
    this.capV = capV;
    this.capI = capI;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.slots.length = 0;
    this.owners.clear();
  }
}
