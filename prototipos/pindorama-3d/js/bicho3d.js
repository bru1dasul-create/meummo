// A Cuca em 3D (teste 3D, etapa 3; [arte], 23 a 26/12 — o dono escolheu "Cuca em 3D"): a malha.
//
// Recebe o desenho 2.5D gravado (gravacao3d.js: as peças, com os pontos 3D delas, na ordem em que o 2.5D pintou) e monta
// uma malha só, na mesma ordem. Cada peça vira triângulos com o contorno dela antes:
//   - volume: o casco 3D da nuvem de pontos (o pequeno e redondo, um elipsoide), com os 3 tons dele (base, sombra e brilho);
//   - braço: um tubo, reto no ombro e redondo na ponta (a boca da manga, reta); risco com contorno (a colher, as
//     sobrancelhas): um tubo fino;
//   - pelo: o contorno com as mechas do 2.5D, como uma bola achatada de frente para a câmera;
//   - detalhe pintado num volume (o olho, a narina, a boca, o avental, o crochê, a costura): colado na casca dele, cada
//     ponto levado até ela pela linha de visão (o lugar na tela é o do 2.5D), com a luz dela;
//   - o resto solto (a concha, os dentes, as notas da cantiga) e os brilhos: de frente para a câmera, no ponto 3D deles.
// Quem desenha a malha na ordem certa são os materiais de pintura3d.js: dentro do bicho, quem foi pintado depois fica por
// cima, como no 2.5D; contra o resto do mundo vale a fundura de verdade. São 2 chamadas de desenho.
import * as THREE from 'three';
import { hullTris } from './casco3d.js';
import { FIG_LAYER } from './figura3d.js';
import { AFTER, parseColor, room } from './gravacao3d.js';
import { INK_MAX } from './pintura3d.js';

/** O comprimento de um vetor (o Math.hypot é umas 9 vezes mais lento e cria lixo: gravacao3d.js). */
const hyp2 = (x, y) => Math.sqrt(x * x + y * y);
const hyp3 = (x, y, z) => Math.sqrt(x * x + y * y + z * z);
const TAU = Math.PI * 2;
/** Quanto um volume pode mudar de forma (cm, além de mover e girar) antes de o casco ser refeito. */
const VOL_TOL = 1.0;
/** Quantas formas de casco cada volume guarda (o mexer do caldo se repete: a forma volta). */
const KEEP_SHAPES = 10;
/** Quantos cascos podem ser refeitos por quadro (os outros usam a forma guardada mais parecida). */
const REBUILDS_PER_FRAME = 3;
/** A grade na tela das faces de frente de cada casco (GRID × GRID): acha o furo da linha de visão sem olhar todos os planos. */
const GRID = 8;
/**
 * A boca do caldeirão: o que está atrás do quadro dele vai para uma fatia desta espessura (cm, no chão) na frente dele,
 * apertado na mesma ordem (pelo menos 15% da distância de antes).
 */
const PULL_SPREAD = 12;
const PULL_MIN_SCALE = 0.15;
/** Logo acima da borda do caldeirão, a passagem de escondido para à vista (cm); e o fundo onde a concha ainda aparece. */
const RIM_SOFT = 8, DIP = 40;

// ---------------------------------------------------------------- cores
/** `top` com a transparência `alpha` por cima de `under` (opaca), como o canvas pinta (em sRGB). */
const over = (top, under, alpha = top[3]) => [
  top[0] * alpha + under[0] * (1 - alpha),
  top[1] * alpha + under[1] * (1 - alpha),
  top[2] * alpha + under[2] * (1 - alpha),
  1,
];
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

// ---------------------------------------------------------------- as formas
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
  // (uma bola de verdade tem todos os pontos à mesma distância do meio; a saia, caindo, chega perto disso por uns quadros)
  if (!(DIST[0] > 1e-6) || DIST[1] / DIST[0] >= 0.003) return false;
  const lo = Math.min(EA[0], EA[4], EA[8]), hi = Math.max(EA[0], EA[4], EA[8]);
  return hi > 1e-9 && lo / hi > 0.45;
}

/** O número de cada lista de triângulos que se repete (Out.tris). */
let nextTris = 1;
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
    /** Os triângulos dela na malha (só os pontos usados, na ordem deles). */
    const place = new Map(Array.from(used, (u, i) => [u, i]));
    this.tris = new Tris(Uint16Array.from(tri, (i) => place.get(i)));
  }
}
/** Os triângulos `T` com as faces de `flip` viradas (só deste quadro). */
function turned(T, flip) {
  const rel = T.rel.slice();
  for (let k = 0; k < rel.length; k += 3) {
    if (!flip[k / 3]) continue;
    const b = rel[k + 1];
    rel[k + 1] = rel[k + 2];
    rel[k + 2] = b;
  }
  return new Tris(rel);
}
/** O casco 3D dos n pontos de PT (casco3d.js), ou null (nuvem achatada demais). */
function buildShape(n) {
  const hull = hullTris(PT, n);
  return hull && hull.tri.length >= 12 ? new Shape(n, hull.tri, hull.used) : null;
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

/** De 0 a 1, com a chegada e a saída macias. */
const ease = (k) => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));
/**
 * A boca do caldeirão (Bicho3D.update, `pull`): quanto cada ponto anda para a câmera, pela linha de visão, até ficar na
 * frente do quadro em pé dele (em `T`, cm). Devolve quantos andam. Quem anda:
 * - a colher inteira, com a mão e o antebraço, quando a concha está dentro da boca. O cabo só tem pontos nas pontas:
 *   puxar a de dentro e não a de fora escondia o meio dele (a revisão de 26/12, com a câmera do outro lado);
 * - o que está dentro da boca (e um pouco além da borda, diminuindo). Com o pé dela na frente do meio do caldeirão, tudo,
 *   como na ordem de pintura do 2.5D; atrás dele, só o que passa bem da borda para cima (a cabeça da Cuca caída boiava no
 *   caldo; e, com a passagem abaixo da borda, sobravam dela umas pontas de cabelo, como sujeira na panela).
 * `P` em coordenadas do three, já no tamanho dela (`s`, em volta do pé); `tool`: os trechos de `P` que são a colher.
 */
function pullInside(P, nv, T, pull, frame, s, tool) {
  const view = frame.view, foot = frame.foot, hl = hyp2(view.x, view.y);
  if (!(hl > 0.05) || !(pull.r > 0)) return 0;
  const nx = view.x / hl, ny = view.y / hl;
  const r0 = pull.r - 5, r1 = pull.r + 15, F = pull.front, rim = Number.isFinite(pull.rim) ? pull.rim : -1e9;
  const lead = ease(((foot.x - pull.x) * nx + (foot.y - pull.y) * ny + 10) / 20);
  const bowl = frame.tool, at = (v, o) => o + (v - o) * s;
  const dipped = tool.length > 0 && at(bowl.z, foot.z) > rim - DIP && hyp2(at(bowl.x, foot.x) - pull.x, at(bowl.y, foot.y) - pull.y) < r0;
  // o peso de cada um (0 a 1) e, dos que vão de vez, o mais fundo
  let lo = Infinity;
  for (let i = 0, k = 0, t = 0; i < nv; i++, k += 3) {
    while (t < tool.length && i >= tool[t + 1]) t += 2;
    // (three: x = x do jogo, z = y do jogo, y = altura)
    const dx = P[k] - pull.x, dy = P[k + 2] - pull.y;
    let w = 0;
    if (dipped && t < tool.length && i >= tool[t]) w = 1;
    else {
      const d = hyp2(dx, dy);
      if (d < r1) w = ease(1 - (d - r0) / (r1 - r0));
      if (w > 0 && lead < 1) w *= Math.max(lead, ease((P[k + 1] - rim) / RIM_SOFT));
    }
    T[i] = w;
    if (w < 0.999) continue;
    const adv = dx * nx + dy * ny;
    if (adv < lo) lo = adv;
  }
  if (!(lo < F)) return 0;
  // o que está atrás da frente F vai para uma fatia logo na frente dela, apertado e na mesma ordem (o de trás continua
  // atrás); o que já estava na frente anda a espessura da fatia. A revisão de 23/12 achou tudo achatado no mesmo plano F:
  // o focinho, o queixo, a mão e a colher brigando na profundidade, piscando enquanto ela mexe
  const range = F - lo;
  const c = Math.min(1, Math.max(PULL_MIN_SCALE, PULL_SPREAD / range));
  let n = 0;
  for (let i = 0, k = 0; i < nv; i++, k += 3) {
    if (!(T[i] > 0)) continue;
    const adv = (P[k] - pull.x) * nx + (P[k + 2] - pull.y) * ny;
    const goal = adv < F ? F + c * (adv - lo) : adv + c * range;
    const t = ((goal - adv) * T[i]) / hl;
    T[i] = t > 0 ? t : 0;
    if (t > 0) n++;
  }
  return n;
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

/** Triângulos que se repetem (`rel`: os números dos pontos, a partir do primeiro da peça), com um número só deles. */
class Tris {
  constructor(rel) {
    this.rel = rel;
    this.uid = nextTris++;
  }
}
const TRIS = new Map();
/** Os triângulos guardados com a chave `key` (feitos uma vez por `make`). */
function trisOf(key, make) {
  let t = TRIS.get(key);
  if (!t) TRIS.set(key, (t = new Tris(Uint16Array.from(make()))));
  return t;
}
/** Um leque: o ponto do meio (0) e `m` em volta. */
const fanTris = (m) => trisOf(m, () => {
  const r = [];
  for (let k = 0; k < m; k++) r.push(0, 1 + k, 1 + ((k + 1) % m));
  return r;
});
/** Anéis: `rings` voltas de `m` pontos, de dentro para fora. */
const ringTris = (m, rings) => trisOf(1e6 + m * 8 + rings, () => {
  const r = [];
  for (let j = 0; j < rings - 1; j++) {
    for (let k = 0; k < m; k++) {
      const a = j * m + k, b = j * m + ((k + 1) % m);
      r.push(a, a + m, b + m, a, b + m, b);
    }
  }
  return r;
});
/** Uma fita de `m` pontos, com `w` pontos de lado a lado em cada um. */
const bandTris = (m, w) => trisOf(2e6 + m * 8 + w, () => {
  const r = [];
  for (let i = 0; i < m - 1; i++) {
    for (let j = 0; j < w - 1; j++) {
      const a = i * w + j;
      r.push(a, a + 1, a + w + 1, a, a + w + 1, a + w);
    }
  }
  return r;
});
/** `m` tracinhos soltos de 2 pontos, com `w` pontos de lado a lado. */
const dashTris = (m, w) => trisOf(3e6 + m * 8 + w, () => {
  const r = [];
  for (let i = 0; i < m; i++) {
    for (let j = 0; j < w - 1; j++) {
      const a = i * w * 2 + j;
      r.push(a, a + 1, a + w + 1, a, a + w + 1, a + w);
    }
  }
  return r;
});
/** Uma grade de a × b quadradinhos. */
const gridTris = (a, b) => trisOf(4e6 + a * 64 + b, () => {
  const r = [];
  for (let i = 0; i < a; i++) {
    for (let j = 0; j < b; j++) {
      const p = i * (b + 1) + j, q = p + b + 1;
      r.push(p, q, q + 1, p, q + 1, p + 1);
    }
  }
  return r;
});
/** Um tubo de `rings` anéis de `sides` pontos, com as duas pontas fechadas nos dois pontos que vêm depois dos anéis. */
const tubeTris = (rings, sides) => trisOf(5e6 + rings * 64 + sides, () => {
  const r = [];
  for (let j = 0; j < rings - 1; j++) {
    for (let s = 0; s < sides; s++) {
      const a = j * sides + s, b = j * sides + ((s + 1) % sides), c = b + sides, d = a + sides;
      r.push(a, b, c, a, c, d);
    }
  }
  const last = (rings - 1) * sides, ia = last + sides, ib = ia + 1;
  for (let s = 0; s < sides; s++) {
    const n = (s + 1) % sides;
    r.push(ia, n, s, ib, last + s, last + n);
  }
  return r;
});
const SPHERE_TRIS = SPHERES.map((s) => new Tris(s.index));

/** A tinta de sempre (C.INK do creature.js). */
const INK_T = tones([27, 16, 13, 1], [27, 16, 13, 1], [27, 16, 13, 1]);

/**
 * Os vértices e triângulos de um quadro, em listas que crescem (copiadas para a placa no fim), na ordem da pintura: o lugar
 * (P), a normal (N), as 3 cores com 4 bytes cada (C0: a base e a transparência; C1: a sombra e a largura do contorno; C2:
 * a luz e se soma luz) e os triângulos (I). Dos volumes (os donos dos detalhes), também o lugar na tela (A, B).
 *
 * As cores e os triângulos quase sempre repetem os do quadro de antes, que continuam nas listas: cada trecho só é escrito
 * se mudou (`paint`, `tris`). Se nada mudou, também não sobem para a placa (`colorsOld`, `trisOld`).
 */
class Out {
  constructor() {
    this.n = 0;
    this.ni = 0;
    this.hue = [];
    this.hues = 0;
    this.huesWere = 0;
    this.run = new Int32Array(4 * 256);
    this.runs = 0;
    this.runsWere = 0;
    this.colorsOld = false;
    this.trisOld = false;
    this.done = false;
    this.capV = 0;
    this.capI = 0;
    this._grow(4096, 16384);
  }
  _grow(cv, ci) {
    const old = this.P ? { ...this } : null;
    this.P = new Float32Array(cv * 3);
    this.N = new Float32Array(cv * 3);
    this.C0 = new Uint8Array(cv * 4);
    this.C1 = new Uint8Array(cv * 4);
    this.C2 = new Uint8Array(cv * 4);
    this.A = new Float64Array(cv);
    this.B = new Float64Array(cv);
    this.I = new Uint32Array(ci);
    if (old) for (const k of ['P', 'N', 'C0', 'C1', 'C2', 'A', 'B', 'I']) this[k].set(old[k]);
    this.capV = cv;
    this.capI = ci;
  }
  reset() {
    this.n = 0;
    this.ni = 0;
    this.huesWere = this.done ? this.hues : 0;
    this.runsWere = this.done ? this.runs : 0;
    this.hues = this.runs = 0;
    this.done = false;
  }
  room(nv, ni) {
    const cv = this.n + nv, ci = this.ni + ni;
    if (cv > this.capV || ci > this.capI) this._grow(Math.max(this.capV, cv > this.capV ? cv * 2 : 0), Math.max(this.capI, ci > this.capI ? ci * 2 : 0));
  }
  /** Os pontos de `from` a `to` com os 3 tons `t`, a transparência `op`, a largura do contorno `ink` e o brilho `add` (0 a 255). */
  paint(from, to, t, op, ink, add) {
    if (!this._changed(from, to, t, (op << 16) | (ink << 8) | add)) return;
    const { C0, C1, C2 } = this;
    const b0 = t[0], b1 = t[1], b2 = t[2], s0 = t[3], s1 = t[4], s2 = t[5], l0 = t[6], l1 = t[7], l2 = t[8];
    for (let o = from * 4; o < to * 4; o += 4) {
      C0[o] = b0;
      C0[o + 1] = b1;
      C0[o + 2] = b2;
      C0[o + 3] = op;
      C1[o] = s0;
      C1[o + 1] = s1;
      C1[o + 2] = s2;
      C1[o + 3] = ink;
      C2[o] = l0;
      C2[o + 1] = l1;
      C2[o + 2] = l2;
      C2[o + 3] = add;
    }
  }
  /** O mesmo, da fita do brilho em volta de um risco (4 pontos de lado a lado): as beiradas e as pontas transparentes. */
  paintSoft(from, to, t, op) {
    // (o último bit da chave: o mesmo trecho pintado liso não é igual a este)
    if (!this._changed(from, to, t, (op << 16) | 0x1000000)) return;
    const { C0, C1, C2 } = this;
    for (let i = from; i < to; i++) {
      const o = i * 4, side = (i - from) & 3, clear = side === 0 || side === 3 || i < from + 4 || i >= to - 4;
      for (let j = 0; j < 3; j++) C0[o + j] = C1[o + j] = C2[o + j] = t[j];
      C0[o + 3] = clear ? 0 : op;
      C1[o + 3] = C2[o + 3] = 0;
    }
  }
  /** O próximo trecho de cor é outro? (o do quadro de antes, no mesmo lugar e da mesma cor, já está nas listas) */
  _changed(from, to, t, k) {
    const i = this.hues++, h = this.hue[i] || (this.hue[i] = { from: 0, to: 0, t: null, k: 0 });
    if (i < this.huesWere && h.from === from && h.to === to && h.t === t && h.k === k) return false;
    h.from = from;
    h.to = to;
    h.t = t;
    h.k = k;
    this.colorsOld = false;
    return true;
  }
  /**
   * Os triângulos `T` (Tris) dos pontos a partir de `first`; com contorno (`copy`: onde começa a cópia dela, ou -1), os do
   * contorno antes. Os mesmos do quadro de antes, no mesmo lugar, já estão na lista.
   */
  tris(T, first, copy) {
    const rel = T.rel, m = rel.length, n = copy >= 0 ? m * 2 : m, k = this.runs++ * 4;
    this.room(0, n);
    if (k + 4 > this.run.length) this.run = room(this.run, k + 4);
    const R = this.run, at = this.ni;
    this.ni = at + n;
    if (k < this.runsWere * 4 && R[k] === at && R[k + 1] === first && R[k + 2] === T.uid && R[k + 3] === copy) return;
    R[k] = at;
    R[k + 1] = first;
    R[k + 2] = T.uid;
    R[k + 3] = copy;
    this.trisOld = false;
    const I = this.I;
    let o = at;
    if (copy >= 0) for (let i = 0; i < m; i++) I[o++] = copy + rel[i];
    for (let i = 0; i < m; i++) I[o++] = first + rel[i];
  }
}

/** Um volume ou um braço do quadro: o dono dos detalhes pintados nele (reaproveitados de um quadro para o outro). */
class Piece {
  constructor() {
    /** Os pontos e os índices dele na malha (de vS a vE, de iS a iE), sem a cópia do contorno. */
    this.vS = this.vE = this.iS = this.iE = 0;
    /** O elipsoide dele (`E`), se é um: o meio, os 3 eixos unitários e os 3 raios. */
    this.ell = null;
    this.E = new Float64Array(15);
    /** Os tons e um ponto de dentro. */
    this.lt = null;
    this.c0 = new Float64Array(3);
    /** Os planos dos triângulos (a normal e a distância de c0): `_planes`. */
    this.planes = new Float32Array(0);
    this.planesOn = false;
    /** A grade na tela das faces viradas para a câmera: `_frontGrid`. */
    this.gridOn = false;
    this.gx = this.gy = this.gw = this.gh = 0;
    this.head = null;
    this.links = new Int32Array(0);
    this.edges = new Float64Array(0);
    /** A beirada dele na tela (`_rim`): os números dos pontos, em volta, e quantos são (0: ainda não foi feita). */
    this.rim = new Int32Array(96);
    this.rims = 0;
  }
  begin(out) {
    this.vS = this.vE = out.n;
    this.iS = this.iE = out.ni;
    this.ell = null;
    this.lt = null;
    this.planesOn = this.gridOn = false;
    this.rims = 0;
    return this;
  }
}

/**
 * O ponto que está sendo levado até a casca de um volume, e o que se achou: Q = o ponto (0 a 2), o lugar dele na tela (3 e
 * 4) e o lugar dentro do triângulo furado (5 e 6). H = o furo: o ponto (0 a 2) e a normal lisa dali, como a do volume (3 a 5).
 */
const Q = new Float64Array(7), H = new Float64Array(6);
/** A câmera de quem gravou, em coordenadas do three: a linha de visão V (para a câmera, 0 a 2) e os eixos da tela (3 a 8). */
const VW = new Float64Array(9);
/** Vetores de rascunho. */
const R1 = new Float64Array(3), R2 = new Float64Array(3), R3 = new Float64Array(3);

/**
 * O furo da frente da linha de visão que passa pelo ponto Q no elipsoide `E` (Piece.E), em H (o ponto e a normal); false:
 * ela passa fora, e H fica com o ponto da beirada dele mais perto.
 */
function lineEllipsoid(E) {
  const V0 = VW[0], V1 = VW[1], V2 = VW[2], lu = E[12], lv = E[13], lw = E[14];
  const px = Q[0] - E[0], py = Q[1] - E[1], pz = Q[2] - E[2];
  // (nos eixos dele, cada um dividido pelo raio, ele é uma esfera de raio 1)
  const pa = (px * E[3] + py * E[4] + pz * E[5]) / lu, va = (V0 * E[3] + V1 * E[4] + V2 * E[5]) / lu;
  const pb = (px * E[6] + py * E[7] + pz * E[8]) / lv, vb = (V0 * E[6] + V1 * E[7] + V2 * E[8]) / lv;
  const pg = (px * E[9] + py * E[10] + pz * E[11]) / lw, vg = (V0 * E[9] + V1 * E[10] + V2 * E[11]) / lw;
  const A = va * va + vb * vb + vg * vg, B = pa * va + pb * vb + pg * vg, C = pa * pa + pb * pb + pg * pg - 1;
  const disc = B * B - A * C, s = (-B + Math.sqrt(Math.max(0, disc))) / A;
  let a = pa + va * s, b = pb + vb * s, g = pg + vg * s;
  if (disc >= 0) {
    H[0] = Q[0] + V0 * s;
    H[1] = Q[1] + V1 * s;
    H[2] = Q[2] + V2 * s;
  } else {
    // (o ponto da linha mais perto do meio da esfera, trazido até ela)
    const l = hyp3(a, b, g);
    a /= l;
    b /= l;
    g /= l;
    for (let j = 0; j < 3; j++) H[j] = E[j] + E[3 + j] * a * lu + E[6 + j] * b * lv + E[9 + j] * g * lw;
  }
  unit(E[3] * (a / lu) + E[6] * (b / lv) + E[9] * (g / lw), E[4] * (a / lu) + E[7] * (b / lv) + E[10] * (g / lw), E[5] * (a / lu) + E[8] * (b / lv) + E[11] * (g / lw), R1);
  for (let j = 0; j < 3; j++) H[3 + j] = R1[j];
  return disc >= 0;
}

/** O lugar Q[5], Q[6] está dentro do triângulo (com uma folga de nada)? */
const inside = () => Q[5] >= -1e-4 && Q[6] >= -1e-4 && Q[5] + Q[6] <= 1 + 1e-4;

/** Do casco: a soma das normais em cada ponto, e a das faces da base e da tampa (só o contorno as conta). */
let SUM_N = new Float32Array(3 * 512), SUM_B = new Float32Array(3 * 512);
/**
 * A tampa de cima (a saia): a face quase deitada. A partir de `LID_FLAT` (o quanto ela olha para cima) ela sai da conta da
 * luz, e a luz dela vai por igual na altura toda: os lados viram `LID_LIGHT` para cima (escolhido nas fotos: na câmera de
 * sempre, a sombra fica numa faixa do lado direito, perto da meia-lua do 2.5D; sem isto, tomava metade do avental).
 */
const LID_UP = 0.95, LID_FLAT = 0.99, LID_LIGHT = 0.28;
/** Os n pontos de PT são altos? 0 até a altura de 0,8 da largura, 1 de 1,2 em diante (ela cai aos poucos, sem salto). */
function tallness(n) {
  const T = PT;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < n * 3; i += 3) {
    x0 = Math.min(x0, T[i]);
    x1 = Math.max(x1, T[i]);
    y0 = Math.min(y0, T[i + 1]);
    y1 = Math.max(y1, T[i + 1]);
    z0 = Math.min(z0, T[i + 2]);
    z1 = Math.max(z1, T[i + 2]);
  }
  return Math.max(0, Math.min(1, ((y1 - y0) / Math.max(x1 - x0, z1 - z0, 1e-6) - 0.8) / 0.4));
}
/** Soma a normal (x, y, z) de uma face nos três pontos dela, cada um com o ângulo da face ali. */
function addFace(S, a, b, c, x, y, z, A, B, C) {
  S[a] += x * A;
  S[a + 1] += y * A;
  S[a + 2] += z * A;
  S[b] += x * B;
  S[b + 1] += y * B;
  S[b + 2] += z * B;
  S[c] += x * C;
  S[c + 1] += y * C;
  S[c + 2] += z * C;
}
/** O contorno em 1 byte (cm, até INK_MAX) e a transparência em 1 byte. */
const inkByte = (cm) => Math.max(0, Math.min(255, Math.round((cm / INK_MAX) * 255)));
const opByte = (a) => Math.max(0, Math.min(255, Math.round(a * 255)));
/** Os anéis do brilho em volta: a distância da beirada (em desvios do borrão) e a força. */
const HALO_AT = [0, 0.8, 2], HALO_A = [1, 0.4, 0];
/** Um pouco acima do chão (cm), e o tanto a mais por cm de contorno (até 1,5 vez dele, do lado da sombra). */
const FLOOR_UP = 0.4, FLOOR_INK = 1.55;

/**
 * A Cuca (ou outro bicho pintado do 2.5D) em 3D, numa malha só, montada na ordem da pintura: `update(frame, pull)` recebe
 * o quadro gravado (captureCreature). `mats` = { color, depth } (paintMaterials, pintura3d.js).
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
    this._budget = 0;
    /** Quantos pontos do último quadro foram puxados para a frente do quadro do caldeirão (`pull`). */
    this.pulled = 0;
    this.uploads = 0;
    /** O último quadro gravado, para quem grava reaproveitar no próximo (captureCreature, `old`). */
    this.frame = null;
    /** A transparência do bicho todo (1: opaco): `setFade`. */
    this.fade = 1;
    /** Os volumes e os braços do quadro: o lugar da peça na lista → o pedaço (null: não é um). */
    this.owners = [];
    this._pool = [];
    this._pieces = 0;
    this._slotOf = [];
    /** Os pontos da colher com a mão: [do, até, do, até...]. */
    this._tool = [];
    /** Quanto a casca que acabou de sair virou para cima (a luz da tampa: `_shell`). */
    this._lift = 0;
    /** O tamanho dela (a chefe maior, com o contorno junto, como no 2.5D). */
    this._size = 1;
    const empty = new THREE.BufferGeometry();
    this.mesh = new THREE.Mesh(empty, mats.color);
    this.depthMesh = new THREE.Mesh(empty, mats.depth);
    for (const m of [this.mesh, this.depthMesh]) {
      m.frustumCulled = false;
      m.matrixAutoUpdate = false;
      m.layers.set(FIG_LAYER);
      m.onBeforeRender = () => {
        const u = m.material.uniforms;
        u.uFade.value = this.fade;
        u.uInkScale.value = this._size;
        m.material.uniformsNeedUpdate = true;
      };
      this.group.add(m);
    }
    this.setOrder(0);
  }
  /** A ordem de desenho: a cor e, logo depois, o fundo. */
  setOrder(n) {
    this.mesh.renderOrder = n;
    this.depthMesh.renderOrder = n + 0.01;
  }
  /**
   * A transparência do bicho todo (sumindo ou aparecendo). Transparente, ele não esconde ninguém: sem a passada do fundo, a
   * luz que está atrás aparece através dele (com ela, a silhueta ficava escura na frente da luz até o fim do sumiço).
   * `late`: pintado com as camadas transparentes (o material `ghost`), para vir depois das de luz que estão atrás dele; a
   * ordem (`setOrder`) é de quem chama.
   */
  setFade(k, late = false) {
    this.fade = k;
    this.depthMesh.visible = !(k < 1);
    this.mesh.material = k < 1 && late ? this.mats.ghost : this.mats.color;
  }

  /**
   * `pull` (opcional): a boca do caldeirão { x, y, r (cm, do jogo), rim (a altura da borda), front (cm: até onde, a partir
   * do meio dele para o lado da câmera, vai o quadro em pé do caldeirão) }. O que do bicho fica na boca e atrás do quadro
   * (a colher no caldo, a cabeça por cima) é puxado pela linha de visão até a frente do quadro (pullInside): só a
   * profundidade muda (a câmera é ortográfica, o desenho não sai do lugar). Assim fica por cima do caldeirão, como no 2.5D.
   */
  update(frame, pull = null) {
    this.frameN++;
    const out = this.out, items = frame.items, n = items.length, owners = this.owners;
    out.reset();
    this._pieces = 0;
    this._budget = REBUILDS_PER_FRAME;
    const before = this.rebuilds;
    this._setView(frame.view);
    while (owners.length < n) owners.push(null);
    for (let k = 0; k < n; k++) owners[k] = null;
    this._matchSlots(items);
    const tool = this._tool, hand = pull ? frame.tool.group : -1;
    tool.length = 0;
    for (let i = 0; i < frame.nseq; i++) {
      const it = items[frame.seq[i]], v0 = out.n;
      switch (it.kind) {
        case 'vol':
          this._volume(it, this._piece(it));
          break;
        case 'limb':
          this._limb(it, this._piece(it));
          break;
        case 'tube':
          this._tubeAlong(loadPts(it), Math.max(0.3, it.w / 2), 8, freeTones(it.col), it.ink);
          break;
        case 'fur':
          this._fur(it);
          break;
        case 'glow':
          this._glow(it);
          break;
        default: {
          // (o detalhe de um volume fica na casca dele; o resto, no plano da tela, na fundura do ponto dele)
          const o = it.owner >= 0 ? owners[it.owner] : null;
          if (it.kind === 'ell') this._oval(it, o);
          else if (it.kind === 'poly') this._poly(it, o);
          else this._line(it, o);
        }
      }
      if (hand >= 0 && it.group === hand) {
        // (as peças dela vêm juntas: um trecho só)
        if (tool.length && tool[tool.length - 1] === v0) tool[tool.length - 1] = out.n;
        else tool.push(v0, out.n);
      }
    }
    this.lastRebuilds = this.rebuilds - before;
    this._flush(frame, pull);
  }

  _piece(it) {
    const i = this._pieces++;
    const r = this._pool[i] || (this._pool[i] = new Piece());
    this.owners[it.id] = r.begin(this.out);
    r.lt = lookTones(it.tint || it.look);
    return r;
  }

  /**
   * Fecha uma peça: os pontos de `first` até o fim da lista, os triângulos `T`, os tons `t`, a transparência (0 a 1) e o
   * contorno (`ink` cm, 0: sem), que é uma cópia dos pontos.
   */
  _close(first, T, t, op = 1, ink = 0, inkT = INK_T, inkOp = 1) {
    const out = this.out, end = out.n, nv = end - first;
    if (!(ink > 0)) {
      out.paint(first, end, t, opByte(op), 0, 0);
      out.tris(T, first, -1);
      return;
    }
    out.room(nv, 0);
    out.P.copyWithin(end * 3, first * 3, end * 3);
    out.N.copyWithin(end * 3, first * 3, end * 3);
    out.n += nv;
    out.paint(first, end, t, opByte(op), 0, 0);
    out.paint(end, out.n, inkT, opByte(op * inkOp), inkByte(ink), 0);
    out.tris(T, first, end);
  }
  /** O mesmo, do volume ou braço `o` (que guarda os pontos e os triângulos dele, sem os do contorno). */
  _closeBody(o, T, ink) {
    const out = this.out;
    o.vE = out.n;
    this._close(o.vS, T, o.lt.t, 1, ink);
    o.iE = out.ni;
    o.iS = out.ni - T.rel.length;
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

  /** Um volume: o casco 3D dos pontos dele, ou um elipsoide (os pequenos e redondos). */
  _volume(it, o) {
    const n = loadPts(it);
    const ball = n < 4 || ballLike(n);
    if (!ball && this._hull(this._slotOf[it.id], n, o, it.ink)) return;
    if (!ball || n < 4) spread(n);
    this._ellipsoidFit(n, o, it.ink);
  }

  /** O casco da nuvem (os n pontos de PT): a forma guardada mais parecida (movida para os pontos de agora) ou uma nova. */
  _hull(slot, n, o, ink) {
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
    const base = this._shell(best, flip, n);
    this._closeBody(o, flip ? turned(best.tris, flip) : best.tris, ink);
    if (base && ink > 0) this._rimNormals(best.used, o.vE);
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
   * em volta de cada ponto, pelo ângulo de cada uma (não muda com o jeito de cortar a face em triângulos). Devolve se ela
   * tem uma base virada para baixo.
   */
  _shell(sh, flip, n) {
    const T = PT, tri = sh.tri, used = sh.used, out = this.out;
    if (n * 3 > SUM_N.length) {
      SUM_N = new Float32Array(n * 6);
      SUM_B = new Float32Array(n * 6);
    }
    const sides = SUM_N.fill(0, 0, n * 3);
    let base = false, tall = -1, lift = 0;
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
      // (a base, virada para baixo, a câmera nunca vê: somada, ela entortava a luz da barra da saia e do xale. O contorno
      // da barra precisa dela: sem a base, o da saia caída alargava para cima, por baixo da própria saia. A tampa de cima da
      // saia em pé fica dentro do corpo, e também só vai para o contorno: ela clareava só o alto, e a sombra do desenho
      // fechava numa cúpula escura no meio do pano)
      let hide = fy < -0.7 ? 1 : 0;
      if (fy > LID_UP) {
        if (tall < 0) tall = tallness(n);
        hide = tall * Math.min(1, (fy - LID_UP) / (LID_FLAT - LID_UP));
        lift = Math.max(lift, hide * LID_LIGHT);
      }
      const angA = arc((abx * acx + aby * acy + abz * acz) / (lab * lac));
      const angB = arc(-(abx * bcx + aby * bcy + abz * bcz) / (lab * lbc));
      const angC = Math.max(0, Math.PI - angA - angB);
      if (hide < 1) addFace(sides, a, b, c, fx, fy, fz, angA * (1 - hide), angB * (1 - hide), angC * (1 - hide));
      if (hide > 0) {
        if (!base) SUM_B.fill(0, 0, n * 3);
        base = true;
        addFace(SUM_B, a, b, c, fx, fy, fz, angA * hide, angB * hide, angC * hide);
      }
    }
    out.room(used.length, 0);
    const P = out.P, N = out.N;
    for (let j = 0, v = out.n * 3; j < used.length; j++, v += 3) {
      const i = used[j] * 3, nx = sides[i], nz = sides[i + 2];
      let ny = sides[i + 1];
      if (lift > 0) ny += lift * hyp3(nx, ny, nz);
      const l = hyp3(nx, ny, nz);
      P[v] = T[i];
      P[v + 1] = T[i + 1];
      P[v + 2] = T[i + 2];
      // (um ponto só da base: para baixo)
      N[v] = l > 1e-6 ? nx / l : 0;
      N[v + 1] = l > 1e-6 ? ny / l : -1;
      N[v + 2] = l > 1e-6 ? nz / l : 0;
    }
    out.n += used.length;
    this._lift = lift;
    return base;
  }
  /**
   * O contorno da casca que acabou de sair (os pontos dele, de `first` em diante): na beirada da base e da tampa, a direção
   * com elas; e sem a luz da tampa (`_lift`), que é só da cor.
   */
  _rimNormals(used, first) {
    const N = this.out.N, S = SUM_N, B = SUM_B, lift = this._lift;
    for (let j = 0, v = first * 3; j < used.length; j++, v += 3) {
      const i = used[j] * 3;
      if (!(lift > 0) && !B[i] && !B[i + 1] && !B[i + 2]) continue;
      unit(S[i] + B[i], S[i + 1] + B[i + 1], S[i + 2] + B[i + 2], R1);
      N[v] = R1[0];
      N[v + 1] = R1[1];
      N[v + 2] = R1[2];
    }
  }
  /** O elipsoide da nuvem (os n pontos de PT, com o `spread` feito): os eixos dela e o alcance dos pontos em cada um. */
  _ellipsoidFit(n, o, ink) {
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
    this._ellipsoid(o, ink);
  }
  /**
   * O elipsoide do pedaço `r`: `r.E` com o meio e os 3 eixos (perpendiculares, com o raio no tamanho), que viram os eixos
   * unitários e os raios. `L`: o contorno.
   */
  _ellipsoid(r, ink) {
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
    const level = big > 6 ? 2 : big > 2.2 ? 1 : 0, SP = SPHERES[level].pos;
    const out = this.out, first = out.n;
    out.room(SP.length / 3, 0);
    const P = out.P, N = out.N, cx = E[0], cy = E[1], cz = E[2];
    const iu = 1 / (lu * lu), iv = 1 / (lv * lv), iw = 1 / (lw * lw);
    for (let i = 0, o = first * 3; i < SP.length; i += 3, o += 3) {
      const x = SP[i], y = SP[i + 1], z = SP[i + 2];
      P[o] = cx + ux * x + vx * y + wx * z;
      P[o + 1] = cy + uy * x + vy * y + wy * z;
      P[o + 2] = cz + uz * x + vz * y + wz * z;
      const a = x * iu, b = y * iv, d = z * iw;
      const nx = ux * a + vx * b + wx * d, ny = uy * a + vy * b + wy * d, nz = uz * a + vz * b + wz * d;
      const l = hyp3(nx, ny, nz) || 1;
      N[o] = nx / l;
      N[o + 1] = ny / l;
      N[o + 2] = nz / l;
    }
    out.n += SP.length / 3;
    this._closeBody(r, SPHERE_TRIS[level], ink);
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

  /** O braço: um tubo do ombro ao cotovelo ou do cotovelo ao punho (`_sleeve`), com o contorno do 2.5D (`_seam`). */
  _limb(it, o) {
    loadPts(it);
    const rings = this._sleeve(Math.max(0.3, it.r0), Math.max(0.3, it.r1), !it.blunt), ends = rings * 10;
    for (let j = 0; j < 3; j++) o.c0[j] = (PT[j] + PT[3 + j]) * 0.5;
    this._closeBody(o, tubeTris(rings, 10), it.ink);
    if (!(it.ink > 0)) return;
    this._seam(o.vE, o.vE + ends);
    if (it.blunt) this._seam(o.vE + 10, o.vE + ends + 1);
  }
  /**
   * O contorno da ponta reta de um braço (o anel que começa no ponto `ring` e o do meio dela, `mid`) só alarga para os
   * lados: a emenda com o corpo e a boca da manga não têm risco no 2.5D (limbStrokePath, creature.js).
   */
  _seam(ring, mid) {
    const N = this.out.N, T = PT, V0 = VW[0], V1 = VW[1], V2 = VW[2];
    const tx = T[3] - T[0], ty = T[4] - T[1], tz = T[5] - T[2];
    if (!unit(V1 * tz - V2 * ty, V2 * tx - V0 * tz, V0 * ty - V1 * tx, R3)) return;
    for (let k = ring * 3; k < (ring + 10) * 3; k += 3) {
      const s = N[k] * R3[0] + N[k + 1] * R3[1] + N[k + 2] * R3[2] < 0 ? -1 : 1;
      N[k] = R3[0] * s;
      N[k + 1] = R3[1] * s;
      N[k + 2] = R3[2] * s;
    }
    // (o do meio, de frente para a câmera: não alarga para lado nenhum)
    N[mid * 3] = V0;
    N[mid * 3 + 1] = V1;
    N[mid * 3 + 2] = V2;
  }

  /**
   * O tubo entre os 2 primeiros pontos de PT, com 10 lados: o começo reto e a ponta de cá redonda (`round`, mais 3 anéis)
   * ou reta. Os anéis e, no fim, o ponto do meio de cada ponta. Devolve quantos anéis. A ponta reta é um corte reto na
   * tela, como a do 2.5D (limbShape, creature.js): apontado para a câmera, o braço não mostra a tampa redonda.
   */
  _sleeve(r0, r1, round) {
    const T = PT, out = this.out, sides = 10, C = circle(sides);
    unit(T[3] - T[0], T[4] - T[1], T[5] - T[2], R2);
    const tx = R2[0], ty = R2[1], tz = R2[2];
    perp(tx, ty, tz, R1);
    const ux = R1[0], uy = R1[1], uz = R1[2];
    const vx = ty * uz - tz * uy, vy = tz * ux - tx * uz, vz = tx * uy - ty * ux;
    // (o sentido do braço na tela: o anel da ponta reta fica sem nada nele)
    const deep = tx * VW[0] + ty * VW[1] + tz * VW[2];
    const flatten = unit(tx - VW[0] * deep, ty - VW[1] * deep, tz - VW[2] * deep, R3);
    const all = round ? 5 : 2;
    out.room(all * sides + 2, 0);
    for (let j = 0; j < all; j++) {
      // (o anel do começo, o do fim e os da ponta redonda)
      const th = j < 2 ? 0 : ((j - 1) / 4) * (Math.PI / 2), s = Math.sin(th), flat = Math.cos(th);
      const at = j ? 3 : 0, r = j ? r1 : r0, go = r * s, rr = r * flat;
      const cx = T[at] + tx * go, cy = T[at + 1] + ty * go, cz = T[at + 2] + tz * go;
      for (let k = 0; k < sides; k++) {
        const c = C.cos[k], q = C.sin[k];
        const ex = ux * c + vx * q, ey = uy * c + vy * q, ez = uz * c + vz * q;
        const off = flatten && (!j || !round) ? (ex * R3[0] + ey * R3[1] + ez * R3[2]) * rr : 0;
        this._v(cx + ex * rr - R3[0] * off, cy + ey * rr - R3[1] * off, cz + ez * rr - R3[2] * off, ex * flat + tx * s, ey * flat + ty * s, ez * flat + tz * s);
      }
    }
    const tip = round ? r1 : 0;
    this._v(T[0], T[1], T[2], -tx, -ty, -tz);
    this._v(T[3] + tx * tip, T[4] + ty * tip, T[5] + tz * tip, tx, ty, tz);
    return all;
  }
  /** Um tubo pelos m pontos de PT, com `sides` lados e as pontas fechadas. */
  _tubeAlong(m, r, sides, t, ink) {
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
        N[o] = ex;
        N[o + 1] = ey;
        N[o + 2] = ez;
      }
    }
    const e = (m - 1) * 3, k = r * 0.7;
    P[o] = T[0] - sx * k;
    P[o + 1] = T[1] - sy * k;
    P[o + 2] = T[2] - sz * k;
    P[o + 3] = T[e] + tx * k;
    P[o + 4] = T[e + 1] + ty * k;
    P[o + 5] = T[e + 2] + tz * k;
    N[o] = -sx;
    N[o + 1] = -sy;
    N[o + 2] = -sz;
    N[o + 3] = tx;
    N[o + 4] = ty;
    N[o + 5] = tz;
    out.n += m * sides + 2;
    this._close(first, tubeTris(m, sides), t, 1, ink);
  }

  /** Mais um ponto na malha: o lugar e a normal. */
  _v(x, y, z, nx, ny, nz) {
    const out = this.out, k = out.n++ * 3, P = out.P, N = out.N;
    P[k] = x;
    P[k + 1] = y;
    P[k + 2] = z;
    N[k] = nx;
    N[k + 1] = ny;
    N[k + 2] = nz;
  }
  /**
   * O ponto (x, y, z) de um detalhe na casca do dono `o` (com a normal lisa dela: acende e escurece junto) ou, solto, no
   * plano da tela. Devolve se ele está dentro do dono, na tela (`_snap`).
   */
  _stick(o, x, y, z) {
    if (!o) {
      this._v(x, y, z, VW[0], VW[1], VW[2]);
      return true;
    }
    const ok = this._snap(o, x, y, z);
    this._v(H[0], H[1], H[2], H[3], H[4], H[5]);
    return ok;
  }

  /**
   * Uma elipse pintada: na casca do dono ou, solta, uma bolinha (a normal vai do meio para a beirada). A de um desenho no
   * ar (AFTER: a cabeça da nota, a faísca), chata: o fogo acende a nota inteira por igual, não só um lado da cabeça.
   */
  _oval(it, o) {
    loadPts(it);
    const T = PT, out = this.out;
    const cx = T[0], cy = T[1], cz = T[2], ux = T[3], uy = T[4], uz = T[5], vx = T[6], vy = T[7], vz = T[8];
    const lu = hyp3(ux, uy, uz), lv = hyp3(vx, vy, vz), big = Math.max(lu, lv);
    if (!(lu > 1e-6 && lv > 1e-6)) return;
    if (it.glow > 0 && it.glowCol) this._halo(it, big > 1 ? 14 : 8);
    const M = big > 4 ? 18 : big > 1 ? 14 : 8, C = circle(M), first = out.n;
    out.room(M + 1, 0);
    if (o) {
      this._stick(o, cx, cy, cz);
      for (let k = 0; k < M; k++) {
        const c = C.cos[k], s = -C.sin[k];
        this._stick(o, cx + ux * c + vx * s, cy + uy * c + vy * s, cz + uz * c + vz * s);
      }
      this._close(first, fanTris(M), this._tonesOn(o, it), it.a, it.ink, this._inkOf(it), it.inkA);
      return;
    }
    this._v(cx, cy, cz, VW[0], VW[1], VW[2]);
    const flat = it.group === AFTER, iu = 1 / (lu * lu), iv = 1 / (lv * lv);
    for (let k = 0; k < M; k++) {
      const c = C.cos[k], s = -C.sin[k], x = cx + ux * c + vx * s, y = cy + uy * c + vy * s, z = cz + uz * c + vz * s;
      if (flat) this._v(x, y, z, VW[0], VW[1], VW[2]);
      else {
        unit((ux * c) * iu + (vx * s) * iv, (uy * c) * iu + (vy * s) * iv, (uz * c) * iu + (vz * s) * iv, R1);
        this._v(x, y, z, R1[0] * 0.95 + VW[0] * 0.3, R1[1] * 0.95 + VW[1] * 0.3, R1[2] * 0.95 + VW[2] * 0.3);
      }
    }
    this._close(first, fanTris(M), !flat && big > 1.2 && it.a > 0.9 ? freeTones(it.col) : flatTones(it.col), it.a, it.ink, this._inkOf(it), it.inkA);
  }

  /** A cor do contorno de uma peça solta (a tinta de sempre, ou a do risco que a contornou). */
  _inkOf(it) {
    return it.inkCol ? flatTones(it.inkCol) : INK_T;
  }

  /**
   * O brilho em volta de uma elipse (o shadowBlur do canvas: a mancha dela, borrada com desvio de metade do blur): dois
   * anéis, apagando da beirada para fora. A força na beirada depende do tamanho dela diante do borrão.
   */
  _halo(it, M) {
    const T = PT, out = this.out, C = circle(M), first = out.n, g = it.glowCol, sg = it.glow / 2;
    const lu = hyp3(T[3], T[4], T[5]), lv = hyp3(T[6], T[7], T[8]);
    const a = g[3] * it.a * 0.5 * (1 - 1 / Math.sqrt(1 + (3.6 * lu * lv) / (sg * sg)));
    out.room(M * 3, 0);
    for (let j = 0; j < 3; j++) {
      const grow = HALO_AT[j] * sg, ku = (lu + grow) / lu, kv = (lv + grow) / lv;
      for (let k = 0; k < M; k++) {
        const c = C.cos[k] * ku, s = -C.sin[k] * kv;
        this._v(T[0] + T[3] * c + T[6] * s, T[1] + T[4] * c + T[7] * s, T[2] + T[5] * c + T[8] * s, VW[0], VW[1], VW[2]);
      }
    }
    const t = flatTones(g);
    for (let j = 0; j < 3; j++) out.paint(first + M * j, first + M * (j + 1), t, opByte(a * HALO_A[j]), 0, 0);
    out.tris(ringTris(M, 3), first, -1);
  }

  /** Um brilho redondo (o degradê do canvas): a cor do meio até a da beirada, somando luz se foi pintado com 'lighter'. */
  _glow(it) {
    loadPts(it);
    const T = PT, out = this.out, M = 20, C = circle(M), first = out.n, add = it.add ? 255 : 0;
    out.room(M + 1, 0);
    this._v(T[0], T[1], T[2], VW[0], VW[1], VW[2]);
    for (let k = 0; k < M; k++) {
      const c = C.cos[k], s = -C.sin[k];
      this._v(T[0] + T[3] * c + T[6] * s, T[1] + T[4] * c + T[7] * s, T[2] + T[5] * c + T[8] * s, VW[0], VW[1], VW[2]);
    }
    out.paint(first, first + 1, flatTones(it.col), opByte(it.col[3] * it.a), 0, add);
    out.paint(first + 1, out.n, flatTones(it.glowCol), opByte(it.glowCol[3] * it.a), 0, add);
    out.tris(fanTris(M), first, -1);
  }

  /** Um polígono pintado: 4 pontos, uma grade (o avental acompanha a curva da saia); os outros, um leque a partir do meio. */
  _poly(it, o) {
    const n = loadPts(it), T = PT, out = this.out;
    if (n < 3) return;
    // (de frente para a câmera: a volta dele na tela)
    let area = 0;
    for (let i = 0; i < n; i++) {
      const a = i * 3, b = ((i + 1) % n) * 3;
      const ax = T[a] * VW[3] + T[a + 1] * VW[4] + T[a + 2] * VW[5], ay = T[a] * VW[6] + T[a + 1] * VW[7] + T[a + 2] * VW[8];
      const bx = T[b] * VW[3] + T[b + 1] * VW[4] + T[b + 2] * VW[5], by = T[b] * VW[6] + T[b + 1] * VW[7] + T[b + 2] * VW[8];
      area += ax * by - bx * ay;
    }
    const first = out.n, back = area > 0;
    const t = o ? this._tonesOn(o, it) : it.ink > 0 ? freeTones(it.col) : flatTones(it.col);
    if (n === 4) {
      const e = (i, j) => hyp3(T[i * 3] - T[j * 3], T[i * 3 + 1] - T[j * 3 + 1], T[i * 3 + 2] - T[j * 3 + 2]);
      const cut = (l) => (o ? Math.max(1, Math.min(8, Math.ceil(l / 7))) : 1);
      const gu = cut(Math.max(e(0, 1), e(2, 3))), gv = cut(Math.max(e(1, 2), e(3, 0)));
      out.room((gu + 1) * (gv + 1), 0);
      for (let i = 0; i <= gu; i++) {
        // (de frente ou de costas para a câmera: a grade anda no sentido que a deixa de frente)
        const u = (back ? gu - i : i) / gu;
        for (let j = 0; j <= gv; j++) {
          const v = j / gv, a = (1 - u) * (1 - v), b = u * (1 - v), c = u * v, d = (1 - u) * v;
          this._stick(o, T[0] * a + T[3] * b + T[6] * c + T[9] * d, T[1] * a + T[4] * b + T[7] * c + T[10] * d, T[2] * a + T[5] * b + T[8] * c + T[11] * d);
        }
      }
      this._close(first, gridTris(gu, gv), t, it.a, it.ink, this._inkOf(it), it.inkA);
      return;
    }
    let cx = 0, cy = 0, cz = 0;
    for (let i = 0; i < n * 3; i += 3) {
      cx += T[i];
      cy += T[i + 1];
      cz += T[i + 2];
    }
    cx /= n;
    cy /= n;
    cz /= n;
    out.room(n + 1, 0);
    this._stick(o, cx, cy, cz);
    for (let i = 0; i < n; i++) {
      const k = (back ? n - 1 - i : i) * 3, x = T[k], y = T[k + 1], z = T[k + 2];
      if (o || !(it.ink > 0)) this._stick(o, x, y, z);
      else {
        unit(x - cx, y - cy, z - cz, R1);
        this._v(x, y, z, R1[0] * 0.95 + VW[0] * 0.3, R1[1] * 0.95 + VW[1] * 0.3, R1[2] * 0.95 + VW[2] * 0.3);
      }
    }
    this._close(first, fanTris(n), t, it.a, it.ink, this._inkOf(it), it.inkA);
  }

  /** O pelo (o cabelo, o coque): o contorno com as mechas, em volta do ponto do meio, como uma bola achatada na tela. */
  _fur(it) {
    const n = loadPts(it), T = PT, out = this.out, first = out.n, m = n - 1;
    if (m < 3) return;
    const cx = T[0], cy = T[1], cz = T[2];
    out.room(n, 0);
    this._v(cx, cy, cz, VW[0], VW[1], VW[2]);
    let area = 0;
    for (let i = 1; i <= m; i++) {
      const a = i * 3, b = (i < m ? i + 1 : 1) * 3;
      const ax = (T[a] - cx) * VW[3] + (T[a + 1] - cy) * VW[4] + (T[a + 2] - cz) * VW[5], ay = (T[a] - cx) * VW[6] + (T[a + 1] - cy) * VW[7] + (T[a + 2] - cz) * VW[8];
      const bx = (T[b] - cx) * VW[3] + (T[b + 1] - cy) * VW[4] + (T[b + 2] - cz) * VW[5], by = (T[b] - cx) * VW[6] + (T[b + 1] - cy) * VW[7] + (T[b + 2] - cz) * VW[8];
      area += ax * by - bx * ay;
    }
    for (let i = 0; i < m; i++) {
      const k = (1 + (area > 0 ? m - 1 - i : i)) * 3;
      unit(T[k] - cx, T[k + 1] - cy, T[k + 2] - cz, R1);
      this._v(T[k], T[k + 1], T[k + 2], R1[0] * 0.95 + VW[0] * 0.3, R1[1] * 0.95 + VW[1] * 0.3, R1[2] * 0.95 + VW[2] * 0.3);
    }
    this._close(first, fanTris(m), lookTones(it.tint || it.look).t, 1, it.ink);
  }

  /** Um risco (ou os tracinhos dele): uma fita da largura dele na tela, na casca do dono ou solta. */
  _line(it, o) {
    const out = this.out, r = Math.max(0.25, it.w / 2);
    let m = 0;
    const ring = it.kind === 'ring';
    if (ring) m = ringPts(it);
    else loadPts(it);
    const t = o ? this._tonesOn(o, it) : flatTones(it.col);
    const runs = ring ? 1 : it.nr, R = it.frame.R, soft = it.glow > 0 && it.glowCol;
    let two = !ring;
    for (let k = 0, a = 0; k < runs && two; k++) {
      const e = R[it.run + k];
      two = e - a === 2;
      a = e;
    }
    if (soft) {
      // (o borrão de um risco fino é fraco: a largura dele diante do desvio)
      const sg = it.glow / 2, g = flatTones(it.glowCol), op = opByte(it.glowCol[3] * it.a * Math.min(1, r / (sg * 1.25)));
      for (let k = 0, a = 0; k < runs; k++) {
        const e = ring ? m : R[it.run + k], at = out.n;
        this._softBand(a, e, r, sg * 1.9);
        out.paintSoft(at, out.n, g, op);
        out.tris(bandTris(e - a + 2, 4), at, -1);
        a = e;
      }
    }
    const body = out.n;
    let n = 0;
    for (let k = 0, a = 0; k < runs; k++) {
      const e = ring ? m : R[it.run + k], at = out.n;
      if (this._band(o, a, e, r, !ring)) {
        n++;
        if (!two) out.tris(bandTris(e - a, 2), at, -1);
      } else out.n = at;
      a = e;
    }
    if (!n) return;
    if (two) out.tris(dashTris(n, 2), body, -1);
    out.paint(body, out.n, t, opByte(it.a), 0, 0);
  }

  /** O brilho em volta dos pontos `a` a `e` de PT: uma fita com 4 pontos de lado a lado e mais uma fileira em cada ponta. */
  _softBand(a, e, r, soft) {
    const T = PT, V0 = VW[0], V1 = VW[1], V2 = VW[2];
    this.out.room((e - a + 2) * 4, 0);
    for (let j = a - 1; j <= e; j++) {
      const i = Math.max(a, Math.min(e - 1, j)), p = i * 3, q0 = Math.max(a, i - 1) * 3, q1 = Math.min(e - 1, i + 1) * 3;
      const dx = T[q1] - T[q0], dy = T[q1 + 1] - T[q0 + 1], dz = T[q1 + 2] - T[q0 + 2], l = hyp3(dx, dy, dz) || 1;
      if (!unit(dz * V1 - dy * V2, dx * V2 - dz * V0, dy * V0 - dx * V1, R3)) unit(VW[3], VW[4], VW[5], R3);
      const go = j < a ? -soft / l : j === e ? soft / l : 0;
      const x = T[p] + dx * go, y = T[p + 1] + dy * go, z = T[p + 2] + dz * go;
      for (let w = 0; w < 4; w++) {
        const k = w < 2 ? (w ? r : r + soft) : w === 2 ? -r : -r - soft;
        this._v(x + R3[0] * k, y + R3[1] * k, z + R3[2] * k, V0, V1, V2);
      }
    }
  }

  /**
   * Os pontos `a` a `e` de PT como fita: 2 pontos de lado a lado, virada para a câmera. Os dois na fundura do meio; os da
   * fita larga pintada num volume (a barra da saia), cada um na casca dele, para não passar da beirada. Devolve se algum
   * ponto está dentro do dono: o risco inteiro fora dele não aparece (o 2.5D o recorta).
   */
  _band(o, a, e, r, caps) {
    const T = PT, V0 = VW[0], V1 = VW[1], V2 = VW[2], wide = o && r > 1;
    let seen = !o;
    this.out.room((e - a) * 2, 0);
    for (let i = a; i < e; i++) {
      const p = i * 3, q0 = Math.max(a, i - 1) * 3, q1 = Math.min(e - 1, i + 1) * 3;
      const dx = T[q1] - T[q0], dy = T[q1 + 1] - T[q0 + 1], dz = T[q1 + 2] - T[q0 + 2];
      // (o lado da fita na tela: perpendicular a ela e à linha de visão)
      if (!unit(dz * V1 - dy * V2, dx * V2 - dz * V0, dy * V0 - dx * V1, R3)) unit(VW[3], VW[4], VW[5], R3);
      const sx = R3[0] * r, sy = R3[1] * r, sz = R3[2] * r;
      let x = T[p], y = T[p + 1], z = T[p + 2];
      if (caps && (i === a || i === e - 1)) {
        // (a ponta redonda do risco: um pouco além do último ponto)
        const l = hyp3(dx, dy, dz) || 1, k = ((i === a ? -1 : 1) * r * 0.8) / l;
        x += dx * k;
        y += dy * k;
        z += dz * k;
      }
      if (wide) {
        if (this._stick(o, x + sx, y + sy, z + sz)) seen = true;
        if (this._stick(o, x - sx, y - sy, z - sz)) seen = true;
        continue;
      }
      let nx = V0, ny = V1, nz = V2;
      if (o) {
        if (this._snap(o, x, y, z)) seen = true;
        x = H[0];
        y = H[1];
        z = H[2];
        nx = H[3];
        ny = H[4];
        nz = H[5];
      }
      this._v(x + sx, y + sy, z + sz, nx, ny, nz);
      this._v(x - sx, y - sy, z - sz, nx, ny, nz);
    }
    return seen;
  }

  /** Os tons de um detalhe pintado no volume `o`: por dentro dele (`inside`), ganha a sombra e o brilho dele por cima. */
  _tonesOn(o, it) {
    const c = opaque(it.col), lt = o.lt;
    if (!it.shaded) return flatTones(c);
    return tones(c, lt.shade ? over(lt.shade, c) : c, lt.light ? over(lt.light, c) : c);
  }

  /** Os planos dos triângulos do dono (a normal e a distância do meio dele), feitos uma vez por quadro. */
  _planes(o) {
    if (o.planesOn) return;
    const nf = (o.iE - o.iS) / 3;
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
  /**
   * Leva o ponto (x, y, z) de um detalhe até a casca do dono pela linha de visão, em H: só a fundura muda, o lugar na tela
   * é o do 2.5D (a revisão de 23/12 achou, com a reta que sai do meio do dono, o remendo do xale 5 a 11 cm fora do lugar).
   * false: a linha passa fora do volume, e o ponto para na beirada dele, no lugar mais perto (o 2.5D recorta ali tudo o
   * que é pintado num volume: o avental na saia, a garra no pé).
   */
  _snap(o, x, y, z) {
    Q[0] = x;
    Q[1] = y;
    Q[2] = z;
    if (o.ell) return lineEllipsoid(o.ell);
    if (this._lineGrid(o)) return true;
    this._toRim(o);
    return false;
  }
  /** O ponto da beirada do dono, na tela, mais perto de Q, em H (`_lineGrid` já pôs o lugar de Q na tela em Q[3] e Q[4]). */
  _toRim(o) {
    if (!o.rims) this._rim(o);
    const { P, N, A, B } = this.out, rim = o.rim, m = o.rims, a = Q[3], b = Q[4];
    let best = Infinity, i = 0, j = 0, u = 0;
    for (let k = 0; k < m; k++) {
      const p = rim[k], q = rim[k + 1 < m ? k + 1 : 0], dx = A[q] - A[p], dy = B[q] - B[p], l = dx * dx + dy * dy;
      const t = l > 1e-12 ? Math.max(0, Math.min(1, ((a - A[p]) * dx + (b - B[p]) * dy) / l)) : 0;
      const ex = A[p] + dx * t - a, ey = B[p] + dy * t - b, d = ex * ex + ey * ey;
      if (d >= best) continue;
      best = d;
      i = p * 3;
      j = q * 3;
      u = t;
    }
    unit(N[i] + (N[j] - N[i]) * u, N[i + 1] + (N[j + 1] - N[i + 1]) * u, N[i + 2] + (N[j + 2] - N[i + 2]) * u, R1);
    for (let k = 0; k < 3; k++) {
      H[k] = P[i + k] + (P[j + k] - P[i + k]) * u;
      H[3 + k] = R1[k];
    }
  }
  /** A beirada do dono na tela: o contorno convexo dos pontos dele (de um para o seguinte, todos do mesmo lado). */
  _rim(o) {
    const { A, B } = this.out, rim = o.rim;
    let p = o.vS;
    for (let i = o.vS + 1; i < o.vE; i++) if (A[i] < A[p] || (A[i] === A[p] && B[i] < B[p])) p = i;
    let m = 0;
    do {
      rim[m++] = p;
      let q = p, qx = 0, qy = 0;
      for (let i = o.vS; i < o.vE; i++) {
        const x = A[i] - A[p], y = B[i] - B[p], c = qx * y - x * qy;
        if (c < 0 || (c === 0 && x * x + y * y > qx * qx + qy * qy)) {
          q = i;
          qx = x;
          qy = y;
        }
      }
      p = q;
    } while (p !== rim[0] && m < rim.length);
    o.rims = m;
  }
  /**
   * O furo da linha de visão que passa por Q no casco do dono, em H, pela grade na tela das faces viradas para a câmera
   * (`_frontGrid`): a face cujo triângulo contém o ponto, na tela, é a do furo da frente (o casco é convexo). false: a
   * linha passa fora dele.
   */
  _lineGrid(o) {
    if (!o.gridOn) this._frontGrid(o);
    const x = Q[0], y = Q[1], z = Q[2];
    const a = (Q[3] = x * VW[3] + y * VW[4] + z * VW[5]), b = (Q[4] = x * VW[6] + y * VW[7] + z * VW[8]);
    const gx = Math.floor((a - o.gx) * o.gw), gy = Math.floor((b - o.gy) * o.gh);
    if (gx < 0 || gy < 0 || gx >= GRID || gy >= GRID) return false;
    const links = o.links, W = o.edges;
    for (let j = o.head[gy * GRID + gx]; j >= 0; j = links[j * 2 + 1]) {
      const f = links[j * 2], k = f * 7;
      // (fora do triângulo na tela, com folga: nem faz a conta certa. São 4 faces por ponto, e só uma serve)
      const e1 = W[k] * a + W[k + 1] * b + W[k + 2];
      if (e1 < 0) continue;
      const e2 = W[k + 3] * a + W[k + 4] * b + W[k + 5];
      if (e2 < 0 || e1 + e2 > W[k + 6]) continue;
      if (this._pierce(o, f)) return true;
    }
    return false;
  }
  /** A linha de visão que passa por Q fura o triângulo `f` do dono dentro dele? (O furo em H.) */
  _pierce(o, f) {
    const pl = o.planes, k = f * 4, x = Q[0], y = Q[1], z = Q[2], V0 = VW[0], V1 = VW[1], V2 = VW[2], c0 = o.c0;
    const nx = pl[k], ny = pl[k + 1], nz = pl[k + 2];
    const nd = nx * V0 + ny * V1 + nz * V2;
    const s = (pl[k + 3] - (nx * (x - c0[0]) + ny * (y - c0[1]) + nz * (z - c0[2]))) / nd;
    H[0] = x + V0 * s;
    H[1] = y + V1 * s;
    H[2] = z + V2 * s;
    if (!this._inFace(o, f) || !inside()) return false;
    this._hitNormal(o, f);
    return true;
  }
  /** O lugar do ponto H (no plano do triângulo `f` do dono) dentro dele: Q[5] e Q[6]; false: um triângulo sem área. */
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
      Q[5] = Q[6] = 0;
      return false;
    }
    Q[5] = (d11 * d20 - d01 * d21) / den;
    Q[6] = (d00 * d21 - d01 * d20) / den;
    return true;
  }
  /** A normal lisa do furo (no triângulo `f` do dono, no lugar Q[5], Q[6] dele), em H. */
  _hitNormal(o, f) {
    const { N, I } = this.out, i = o.iS + f * 3, pl = o.planes, k = f * 4;
    const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3;
    const v = Math.max(0, Math.min(1, Q[5])), w = Math.max(0, Math.min(1 - v, Q[6])), u = 1 - v - w;
    const ok = unit(N[a] * u + N[b] * v + N[c] * w, N[a + 1] * u + N[b + 1] * v + N[c + 1] * w, N[a + 2] * u + N[b + 2] * v + N[c + 2] * w, R1);
    for (let j = 0; j < 3; j++) H[3 + j] = ok ? R1[j] : pl[k + j];
  }
  /**
   * As faces do casco viradas para a câmera, por quadradinho da tela (GRID × GRID na caixa dele): feita uma vez por quadro.
   * Cada quadradinho é uma corrente: `head` tem o 1º elo dele, e cada elo (2 números de `links`) a face e o próximo elo
   * (−1: acabou). De cada face, os lados na tela (`edges`, 7 números): dois deles e a soma, com 0,2 mm de folga — a conta
   * certa do furo erra bem menos que isso —, para descartar logo as que não contêm o ponto.
   */
  _frontGrid(o) {
    this._planes(o);
    const { P, I, A, B } = this.out, pl = o.planes, V0 = VW[0], V1 = VW[1], V2 = VW[2];
    // (o lugar de cada ponto na tela e a caixa deles)
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = o.vS, k = i * 3; i < o.vE; i++, k += 3) {
      const x = P[k], y = P[k + 1], z = P[k + 2];
      const a = (A[i] = x * VW[3] + y * VW[4] + z * VW[5]), b = (B[i] = x * VW[6] + y * VW[7] + z * VW[8]);
      if (a < x0) x0 = a;
      if (a > x1) x1 = a;
      if (b < y0) y0 = b;
      if (b > y1) y1 = b;
    }
    const nf = (o.iE - o.iS) / 3;
    x0 -= 0.01;
    y0 -= 0.01;
    const iw = 1 / Math.max(1e-3, (x1 - x0 + 0.01) / GRID), ih = 1 / Math.max(1e-3, (y1 - y0 + 0.01) / GRID);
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
  /** A linha de visão de quem gravou (V, para a câmera) e dois eixos da tela, em coordenadas do three. */
  _setView(view) {
    const l = hyp3(view.x, view.y, view.z);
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

  /** Copia o quadro para a placa (a chefe maior: tudo em volta do pé, no tamanho dela; a boca do caldeirão: `pull`). */
  _flush(frame, pull) {
    const out = this.out;
    const nv = out.n, ni = out.ni;
    if (!this.capV || nv > this.capV || ni > this.capI) this._grow(Math.ceil(nv * 1.3) + 64, Math.ceil(ni * 1.3) + 192);
    const geo = this.mesh.geometry;
    const P = geo.attributes.position.array;
    const s = (this._size = frame.size || 1);
    if (Math.abs(s - 1) < 1e-4) P.set(out.P.subarray(0, nv * 3));
    else {
      const O = out.P, fx = frame.foot.x, fy = frame.foot.z, fz = frame.foot.y;
      for (let i = 0; i < nv * 3; i += 3) {
        P[i] = fx + (O[i] - fx) * s;
        P[i + 1] = fy + (O[i + 1] - fy) * s;
        P[i + 2] = fz + (O[i + 2] - fz) * s;
      }
    }
    // (o puxão da boca do caldeirão só sobe para a placa quando há; quando acaba, os zeros sobem uma vez, na lista toda)
    const A = geo.attributes.aPull, was = this.pulled;
    this.pulled = pull ? pullInside(P, nv, A.array, pull, frame, s, this._tool) : 0;
    this.uploads = 2;
    if (this.pulled || was) {
      if (!this.pulled) A.array.fill(0);
      mark(A, this.pulled ? nv : this.capV);
      this.uploads++;
    }
    // o que o 2.5D pinta abaixo do chão (a concha caída) sobe até ele pela linha de visão: o lugar na tela não muda. O
    // contorno sobe mais: ele alarga para baixo na tela, onde o chão está mais perto da câmera
    if (VW[1] > 0.1) {
      const y0 = frame.foot.z + FLOOR_UP, up = (INK_MAX / 255) * FLOOR_INK * s, C1 = out.C1;
      for (let i = 0; i < nv; i++) {
        const k = i * 3, y = y0 + C1[i * 4 + 3] * up;
        if (P[k + 1] >= y) continue;
        const d = (y - P[k + 1]) / VW[1];
        P[k] += VW[0] * d;
        P[k + 1] = y;
        P[k + 2] += VW[2] * d;
      }
    }
    geo.attributes.normal.array.set(out.N.subarray(0, nv * 3));
    mark(geo.attributes.position, nv * 3);
    mark(geo.attributes.normal, nv * 3);
    if (!out.colorsOld || nv !== this.verts) {
      send(geo.attributes.cBase, out.C0, nv * 4);
      send(geo.attributes.cShade, out.C1, nv * 4);
      send(geo.attributes.cLit, out.C2, nv * 4);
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
    for (const k of ['cBase', 'cShade', 'cLit']) geo.setAttribute(k, dyn(new THREE.BufferAttribute(new Uint8Array(capV * 4), 4, true)));
    geo.setAttribute('aPull', dyn(new THREE.BufferAttribute(new Float32Array(capV), 1)));
    geo.setIndex(dyn(new THREE.BufferAttribute(capV <= 65535 ? new Uint16Array(capI) : new Uint32Array(capI), 1)));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e7);
    this.mesh.geometry = geo;
    this.depthMesh.geometry = geo;
    this.out.colorsOld = this.out.trisOld = false;
    old.dispose();
    this.capV = capV;
    this.capI = capI;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.slots.length = this.owners.length = 0;
    this._pool.length = this._slotOf.length = 0;
    this.frame = null;
  }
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
