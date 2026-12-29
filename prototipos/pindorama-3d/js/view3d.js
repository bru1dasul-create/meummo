// O desenho 3D do teste ([arte], 17/12; o dono: "pode seguir, a arte faz tudo" e "Incluir câmera girando").
//
// A PD.View3D HERDA a PD.View do 2.5D (prototipos/pindorama-25d/js/view.js) e troca só a pintura: andar, esqueleto,
// animações, a Cuca virando, o caldeirão, nomes, balões, o escuro... tudo continua o mesmo código. Fora da Toca, o jogo é
// o 2.5D de sempre. Na Toca, em qualquer giro da câmera, tudo é desenhado em 3D (Three.js) numa tela WebGL embaixo da de
// sempre:
//   - o chão, as pedras e a luz do fogo (toca3d.js, chao3d.js, luz3d.js: a etapa 2);
//   - o Birim (e cada jogador), montado na pose do quadro (figura3d.js: a etapa 1);
//   - a Cuca, com o desenho do 2.5D gravado e montado em 3D (gravacao3d.js, bicho3d.js, pintura3d.js: a etapa 3);
//   - os objetos, os efeitos e os outros bichos, pintados pelo 2.5D em quadros de pé (quadro3d.js).
// Por cima, na tela de sempre, o que o 2.5D pinta depois do escuro: a chuva, os nomes e os balões.
// A câmera é a mesma do 2.5D (camera3d.js), e dá para girar em volta do herói (os botões do selo "Teste 3D" ou as
// teclas [ e ]). Botão "2.5D" mostra o desenho de sempre no mesmo lugar, para comparar. Se o 3D não abrir, der erro, não
// compilar no aparelho ou perder a tela (celular trocando de app), volta sozinho para o 2.5D.
import * as THREE from 'three';
import { FIG_LAYER, Figure3D, HeadExtras3D, lightOf, mergedMaterials, toThree } from './figura3d.js';
import { installYaw, nearestAngle, syncCamera } from './camera3d.js';
import { LIGHT, MAX_GROUPS, MAX_SPHERES, darkTint, fireFall, fireFlicker, waterOnScreen } from './luz3d.js';
import { AutoQuality, LEVEL_DPR, levelFromUrl } from './qualidade3d.js';
import { creatureBalls, groupSphere, pickShadowGroups, rigBalls } from './bolas3d.js';
import { BOARD_PUSH, CAULDRON_RIM, DECAL, MAX_WINDOWS, NEAR, ORDER, WINDOW, bakeFireShadow, boardProps, buildToca, grow, pickWindows, rockThin } from './toca3d.js';
import { Boards, StaticBoards, atlasPick, fxParts, paintBounds } from './quadro3d.js';
import { floorUploadSteps } from './chao3d.js';
import { CucaWarmup, cucaPose, paintOnly, prepList, prepRun } from './preparo3d.js';
import { Bicho3D } from './bicho3d.js';
import { captureCreature, withRestSide } from './gravacao3d.js';
import { paintMaterials } from './pintura3d.js';

const PD = window.PD;
const M = PD.math;

// ---------------------------------------------------------------- as partes do desenho 2.5D
// O renderer do personagem monta cada parte como bolas em 3D (centro em cm e raio) e só depois achata para a tela. O
// `prepare` dele (renderer.js) devolve a lista inteira de peças do quadro (o corpo, o equipamento, a arma e a roupa do
// modelo) sem pintar nada; aqui cada bola guarda também o centro em 3D (só nos pintores do teste 3D: `__capturing`).
const RP = PD.CharacterRenderer.prototype;
if (!RP.__capture3d) {
  const circle = RP.circle;
  RP.circle = function (pt, r) {
    const c = circle.call(this, pt, r);
    if (this.__capturing) c.pt = { x: pt.x, y: pt.y, z: pt.z };
    return c;
  };
  // o contorno de cada parte na tela (o casco de círculos em 2D) é a conta mais cara do `prepare` e o 3D não usa:
  // nos pintores do teste 3D, vira uma caixa simples (os pintores do 2.5D de verdade não mudam)
  const hull = RP.hull;
  RP.hull = function (circles) {
    if (!this.__capturing) return hull.call(this, circles);
    this._last = circles;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const c of circles) {
      if (c.x - c.r < x0) x0 = c.x - c.r;
      if (c.y - c.r < y0) y0 = c.y - c.r;
      if (c.x + c.r > x1) x1 = c.x + c.r;
      if (c.y + c.r > y1) y1 = c.y + c.r;
    }
    if (!(x1 > x0)) return [0, 0, 1, 0, 1, 1, 0, 1];
    return [x0, y0, x1, y0, x1, y1, x0, y1];
  };
  RP.__capture3d = true;
}
const BIRIM = PD.models && PD.models.birim;

/** Uma tela 2D de mentira (o `prepare` mede coisas no contexto, mas não pinta). */
function fakeCtx() {
  const state = { globalAlpha: 1, lineWidth: 1, canvas: { width: 1, height: 1 } };
  const grad = { addColorStop() {} };
  const ident = typeof DOMMatrix !== 'undefined' ? () => new DOMMatrix() : () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });
  return new Proxy(state, {
    get(t, p) {
      if (p in t) return t[p];
      if (p === 'createLinearGradient' || p === 'createRadialGradient' || p === 'createConicGradient' || p === 'createPattern') return () => grad;
      if (p === 'getTransform') return ident;
      if (p === 'measureText') return () => ({ width: 0 });
      if (p === 'isPointInPath' || p === 'isPointInStroke') return () => false;
      return () => {};
    },
    set(t, p, v) {
      t[p] = v;
      return true;
    },
  });
}

/** Os números do esqueleto (para saber se a pose mudou desde a última montagem). */
function rigNumbers(o, out = [], depth = 0) {
  if (!o || depth > 4 || out.length > 6000) return out;
  if (Array.isArray(o)) {
    for (const v of o) {
      if (typeof v === 'number') out.push(v);
      else if (v && typeof v === 'object') rigNumbers(v, out, depth + 1);
    }
    return out;
  }
  for (const k in o) {
    if (k === 'ik') continue;
    const v = o[k];
    if (typeof v === 'number') out.push(v);
    else if (v && typeof v === 'object') rigNumbers(v, out, depth + 1);
  }
  return out;
}
const near = (a, b, tol) => {
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > tol) return false;
  return true;
};
/**
 * O que o boneco veste: o que muda o desenho dele sem mexer no esqueleto (como no `drawState` do 2.5D, renderer.js). Sem
 * isto, quem equipava o arco parado ficava sem ele nas costas por até 0,8 s, até a respiração passar de ¼ de pixel.
 */
function wearing(ch, app) {
  const out = app ? [app.paleta, app.modelo, app.classe] : [];
  for (const k in ch.equipped) out.push(k, ch.equipped[k]);
  return out;
}
const same = (a, b) => !!a && a.length === b.length && a.every((v, i) => v === b[i]);

/**
 * As partes do quadro para o Figure3D: { key, balls: [{c, r}], mat }. `box` recebe a caixa delas na tela (as mesmas
 * contas de tela do 2.5D: é por ela que o boneco 3D é copiado por cima da Toca pintada).
 */
function partsOf(all, box) {
  const dressed = all.some((it) => it.name && it.name.startsWith('bermuda'));
  const denim = BIRIM && BIRIM.PALETTE.denim ? BIRIM.PALETTE.denim.base : null;
  const out = [];
  box.x0 = box.y0 = Infinity;
  box.x1 = box.y1 = -Infinity;
  for (const it of all) {
    // de bermuda, a pelve de pele fica toda por dentro do pano (no 3D ela furava a parte de trás do cós)
    if (dressed && it.name === 'pelve') continue;
    const segs = it.segs || [];
    for (let k = 0; k < segs.length; k++) {
      const sg = segs[k];
      if (!sg.circles || !sg.circles.length || !sg.circles[0].pt || !sg.mat) continue;
      // (o pano da bermuda um pouco mais cheio: no 2.5D a ordem de desenho esconde o tronco que continua por dentro)
      const grow = denim && sg.mat.base === denim ? 0.9 : 0;
      out.push({ key: `${it.name}|${it.group || ''}|${k}`, balls: sg.circles.map((c) => ({ c: toThree(c.pt), r: c.rc + grow })), mat: sg.mat });
      for (const c of sg.circles) {
        if (c.x - c.r < box.x0) box.x0 = c.x - c.r;
        if (c.y - c.r < box.y0) box.y0 = c.y - c.r;
        if (c.x + c.r > box.x1) box.x1 = c.x + c.r;
        if (c.y + c.r > box.y1) box.y1 = c.y + c.r;
      }
    }
  }
  return out;
}

/** A base da cabeça como o renderer usa (o modelo pode ter a cabeça de outro tamanho e mais alta no pescoço). */
function headBase(rig, MOD) {
  const hs = MOD.headScale || PD.BODY.headScale;
  const fr = rig.head;
  const o = M.add(fr.o, M.scale(fr.u, -(MOD.headDrop || 0)));
  return { r: fr.r, f: fr.f, u: fr.u, hs, at: (x, y, z) => M.add(o, M.add(M.scale(fr.r, x * hs), M.add(M.scale(fr.f, y * hs), M.scale(fr.u, z * hs)))) };
}

const STEP = Math.PI / 4; // cada toque nos botões gira 45°
/** A folga (cm) para entrar e sair da Toca: parado na porta, o desenho não fica trocando. */
const HYST = 100;
/** O tom do escuro (luz3d.js, darkTint): um só, reaproveitado a cada quadro. */
const TINT = [0, 0, 0];
/** O fogo: as chamas embaixo da panela (o fundo dela fica em 34 cm; sul.js). */
const FIRE_Z = 34;
/** Até onde o corpo de alguém chega do pé dele (cm, com folga: a chefe caída, a colher): quem está fora da luz nem conta. */
const FIRE_NEAR = 300;
/**
 * Os efeitos em volta do boneco 3D (subir de nível, beber): o raio e a altura onde eles chegam (cm; o anel mais largo passa
 * a 56 cm do meio do corpo). Quanto cada parte vai para trás ou para a frente: quadro3d.js, fxParts.
 */
const FX_R = 95;
const FX_TOP = 330;
/** A fumaça de virar: quanto cada metade fica do meio dela, pela câmera (cm, no chão): a de trás para lá, a da frente para cá. */
const SMOKE_BACK = 64;
const SMOKE_FRONT = 120;
/** Até onde o caldeirão conta para a chefe (cm, entre os pés): a mesma folga que o 2.5D dá à bruxa (view.js). */
const CAULDRON_NEAR = 260;
/** A que distância da Toca (cm) o 3D começa a se preparar (pintar o chão, montar o herói): antes de ele chegar. */
const PREP_NEAR = 1500;
/** Quanto a preparação usa de cada quadro (ms). Um passo pesado (subir uma textura, um desenho do aquecimento) vai sozinho. */
const PREP_MS = 6;
/**
 * A que distância da Toca (cm) o passo pesado da preparação anda também com o herói andando (mais longe, só parado), e
 * a tela dos objetos parados é pintada (a da porta). Dois passos de um tipo que passaram de HEAVY_MS (ms; um aparelho
 * lento) fazem os do mesmo tipo contarem como pesados dali em diante; o bloco do chão grosso e a montagem do boneco são
 * pesados até um deles caber em HEAVY_MS (preparo3d.js).
 */
const DOOR_NEAR = 300;
const HEAVY_MS = 20;
/** O giro para quando falta menos que isto (rad: ~0,2°): antes, os últimos quadros mexiam quase nada e repintavam tudo. */
const YAW_SNAP = 0.004;
/**
 * Girando ou no zoom, a pintura dos objetos parados fica (presa no pé de cada um) enquanto a câmera mexe menos que isto
 * desde a última repintura (rad: 2°; zoom: 2%): de ~35 repinturas por giro para ~15, sem diferença que se veja.
 */
const HOLD_YAW = 0.035;
const HOLD_ZOOM = 0.02;
/**
 * Girando, a tela dos objetos parados é repintada a cada passo: quem está a mais de ATLAS_SKIP telas fora da tela guarda o
 * lugar dele sem ser pintado (entre duas repinturas, o giro anda uns 3% de tela; se mesmo assim alguém chegar a menos de
 * ATLAS_DUE, repinta). Medido no 26/12, girando perto do caldeirão: 40% da pintura era de quem ninguém via (os menires).
 */
const ATLAS_SKIP = 0.1;
const ATLAS_DUE = 0.02;
/** A qualidade do 3D (qualidade3d.js): o nível pedido no endereço, ou null (o automático, que começa na alta). */
function qualityOf() {
  return typeof location !== 'undefined' ? levelFromUrl(`${location.search}${location.hash}`) : null;
}
/** `?escuro=igual`: o escuro do 2.5D tal e qual (o brilho redondo do fogo; a luz do fogo não abre o escuro). */
function literalDark() {
  return typeof location !== 'undefined' && /[?&#]escuro=igual/.test(`${location.search}${location.hash}`);
}
/** `?cuca=cartaz`: a Cuca como antes da etapa 3 (o quadro em pé pintado pelo 2.5D), para comparar com a Cuca 3D. */
function cucaCartaz() {
  return typeof location !== 'undefined' && /[?&#]cuca=cartaz/.test(`${location.search}${location.hash}`);
}
/**
 * Os bichos que viram 3D (gravacao3d.js e bicho3d.js: o desenho do 2.5D gravado e montado a cada quadro). Por enquanto
 * só a Cuca (a etapa 3 do teste); os outros seguem em quadro.
 */
const BICHOS_3D = new Set(['cuca']);
/** A transparência do bicho no desenho do 2.5D (caindo ao ser vencido; aparecendo): creature.js e cuca.js, drawable. */
function creatureAlpha(c) {
  let k = c.dying !== null && c.dying !== undefined ? 1 - M.smoothstep(0.4, 0.7, c.dying) : 1;
  if (c.appearT !== null && c.appearT !== undefined) k *= M.smoothstep(0, 0.35, c.appearT);
  return k;
}
const DP = new THREE.Vector3();

/**
 * A caixa do 2.5D (props.js, `box`) pinta sempre as mesmas faces: a do sul, a do leste e a de cima, as que a câmera de
 * sempre vê. Com a câmera girada, a estante e o caixote sairiam com as faces erradas; esta escolhe as faces viradas para
 * a câmera (o sul e o oeste pegam a cor da frente, que o sol do oeste ilumina; o norte e o leste, a do lado). Só vale
 * enquanto o 3D pinta um objeto com a câmera girada (`withTurnedBox`); na de sempre, a caixa do 2.5D fica.
 */
function boxAnyYaw(ctx, cam, x0, x1, y0, y1, z0, z1, colors, ink) {
  const help = PD.props.help;
  const P = (x, y, z) => cam.p({ x, y, z });
  const tc = cam.toCamera;
  const faces = [
    [0, 1, colors.front, [[x0, y1], [x1, y1]]],
    [0, -1, colors.side, [[x1, y0], [x0, y0]]],
    [1, 0, colors.side, [[x1, y1], [x1, y0]]],
    [-1, 0, colors.front, [[x0, y0], [x0, y1]]],
  ];
  const corners = [];
  for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [z0, z1]) corners.push(P(x, y, z));
  // o contorno grosso: a envoltória dos 8 cantos na tela
  const hull = convexHull(corners);
  PD.props.poly(ctx, hull, null, help.INK, ink * 2.4);
  const shown = [];
  for (const [nx, ny, color, [[ax, ay], [bx, by]]] of faces) {
    if (nx * tc.x + ny * tc.y <= 0) continue;
    const q = [P(ax, ay, z0), P(bx, by, z0), P(bx, by, z1), P(ax, ay, z1)];
    PD.props.poly(ctx, q, color);
    shown.push(q);
  }
  const top = [P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)];
  PD.props.poly(ctx, top, colors.top);
  ctx.strokeStyle = help.INK;
  ctx.lineWidth = ink * 0.8;
  ctx.beginPath();
  for (const q of [...shown, top]) {
    q.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
  }
  ctx.stroke();
}
function convexHull(pts) {
  const p = [...pts].sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower = [], upper = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
    lower.push(q);
  }
  for (const q of p.reverse()) {
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
    upper.push(q);
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}
/** Quem vira boneco 3D: os jogadores (com esqueleto); os bichos vão em quadro. */
function isFigure(a) {
  return !a.creature && !!a.rig && !!a.ch;
}

/**
 * Pinta com a caixa que vale para qualquer giro (só se a câmera está girada). A parede de costas para a câmera também não
 * é pintada (o `onWall` do 2.5D: as ripas do caixote ficavam por cima da tampa).
 */
function withTurnedBox(cam, paint) {
  const help = PD.props && PD.props.help;
  if (!help || !help.box || Math.abs(Math.atan2(Math.sin(cam.yaw), Math.cos(cam.yaw))) < 1e-4) return paint();
  const own = help.box, ownWall = help.onWall;
  help.box = boxAnyYaw;
  if (ownWall) {
    help.onWall = function (ctx, c, o, dir, fn) {
      // (a parede vai ao longo de `dir`; a frente dela é (−dir.y, dir.x), como as faces da caixa)
      const tc = c.toCamera;
      if (tc && -dir.y * tc.x + dir.x * tc.y <= 0) return;
      return ownWall.call(this, ctx, c, o, dir, fn);
    };
  }
  try {
    return paint();
  } finally {
    help.box = own;
    if (ownWall) help.onWall = ownWall;
  }
}

/**
 * A caixa de uma camada: o que ela pinta (`b`, de paintBounds; undefined = não deu para saber: a caixa inteira do objeto),
 * com 2 px de folga e arredondada de 8 em 8 px (a tela das camadas não muda de tamanho a cada quadro), dentro da caixa do
 * objeto e da tela. null se não pinta nada à vista.
 */
function overlayBox(b, box, screen) {
  if (b === null) return null;
  const s = b === undefined ? box : { x0: Math.floor((b.x0 - 2) / 8) * 8, y0: Math.floor((b.y0 - 2) / 8) * 8, x1: Math.ceil((b.x1 + 2) / 8) * 8, y1: Math.ceil((b.y1 + 2) / 8) * 8 };
  const x0 = Math.max(s.x0, box.x0, screen.x0), y0 = Math.max(s.y0, box.y0, screen.y0);
  const x1 = Math.min(s.x1, box.x1, screen.x1), y1 = Math.min(s.y1, box.y1, screen.y1);
  return x1 > x0 && y1 > y0 ? { x0, y0, x1, y1 } : null;
}

/** Guarda nas partes do bicho as bolas do corpo do último desenho (a sombra dele no fogo), sem pedir de novo. */
function keepParts(c) {
  if (c.__keepParts || typeof c.parts !== 'function') return;
  const own = c.parts;
  c.parts = function (cam) {
    const r = own.call(this, cam);
    this.__parts = r;
    return r;
  };
  c.__keepParts = true;
}

/** De onde a câmera olha, girada `deg` graus (para a Cuca de mentira passar também pelo desenho girado). */
function turnedView(v, deg) {
  if (!deg) return v;
  const c = Math.cos((deg * Math.PI) / 180), s = Math.sin((deg * Math.PI) / 180);
  return { x: v.x * c - v.y * s, y: v.x * s + v.y * c, z: v.z };
}

class View3D extends PD.View {
  constructor(container, tmj, opts = {}) {
    // as duas telas: a do WebGL embaixo (opaca, sem toque) e a do 2.5D por cima (transparente na Toca, onde só leva o
    // que o 2.5D pinta depois do escuro: nomes, balões, chuva). Sem copiar a imagem de uma para a outra (na etapa 1 a
    // cópia fazia a placa de vídeo esperar a leitura a cada quadro)
    const layers = View3D._layers(container);
    super(layers.top, tmj, opts);
    this._ownCanvas = true; // (o destroy do 2.5D tira a tela de cima; a de baixo sai no _dispose3d)
    this.glCanvas = layers.gl;
    try {
      this._setup3d();
    } catch (error) {
      // não abriu (o navegador recusou a tela WebGL, por exemplo): desfaz a parte 3D e também a view do 2.5D que o
      // super() já montou (a tela dela e o ResizeObserver); o motor abre o 2.5D de sempre no lugar (createView, engine.ts)
      this._dispose3d();
      super.destroy();
      throw error;
    }
  }

  /** Cria as duas telas na caixa do jogo (antes do 2.5D: ele pede a tela 2D opaca, e a segunda vez devolve a mesma). */
  static _layers(container) {
    const css = 'position:fixed;inset:0;width:100%;height:100%;display:block;';
    const top = document.createElement('canvas');
    top.className = 'mundo-novo';
    top.style.cssText = `${css}touch-action:none;`;
    const ctx = top.getContext('2d', { alpha: true });
    if (!ctx || !ctx.getContextAttributes || ctx.getContextAttributes().alpha !== true) throw new Error('a tela 2D transparente não abriu');
    const gl = document.createElement('canvas');
    gl.className = 'mundo-novo-3d';
    gl.style.cssText = `${css}pointer-events:none;visibility:hidden;`;
    container.append(gl, top);
    return { gl, top };
  }

  /** A parte 3D da view: a câmera que gira, o WebGL, o palco, o selo e as teclas. */
  _setup3d() {
    installYaw(this.cam);
    this.yawGoal = 0;
    this.mode3d = true;
    this.inToca = false;
    this.broken = false;
    const asked = qualityOf();
    this.auto = new AutoQuality(asked || 'alta', !!asked);
    // (o suavizar das bordas só se escolhe ao abrir: ligado na alta e no automático; desligado se o endereço fixa outro)
    this.msaa = !asked || asked === 'alta';
    this._ready = false;
    this.cubes = 0;
    this.literalDark = literalDark();
    this.light = lightOf(this.cam);
    this.coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
    this.gl = new THREE.WebGLRenderer({ canvas: this.glCanvas, antialias: this.msaa, alpha: false, powerPreference: 'high-performance' });
    // (os materiais daqui convertem a cor à mão, como o canvas do 2.5D)
    this.gl.outputColorSpace = THREE.SRGBColorSpace;
    // o corte do boné do Birim (a copa acima da barra: HeadExtras3D). Sem isto o three ignora o plano do material e o
    // boné vira o ovo inteiro, cobrindo a testa e a nuca (a etapa 2 tinha perdido esta linha: revisão de 23/12)
    this.gl.localClippingEnabled = true;
    // um desenho que não compila neste aparelho (a placa de vídeo do celular): volta para o 2.5D
    this.gl.debug.onShaderError = (gl, program, vs, fs) => {
      const log = [gl.getProgramInfoLog(program), gl.getShaderInfoLog(vs), gl.getShaderInfoLog(fs)].filter(Boolean).join('\n');
      this._fail('o desenho 3D não compilou neste aparelho', log);
    };
    this.dpr3 = 1;
    // (perdeu a tela: volta para o 2.5D. O three pede a tela de volta ao navegador (preventDefault, no ouvinte dele): por
    // isso a tela solta encolhe para 1×1 no _release3d, e a que voltar não ocupa memória)
    this._onLost = () => this._fail('a tela 3D foi perdida');
    this.glCanvas.addEventListener('webglcontextlost', this._onLost);
    this.scene = new THREE.Scene();
    // o fundo de fora do chão: a rocha escura da caverna
    this.scene.background = new THREE.Color().setRGB(0x17 / 255, 0x15 / 255, 0x14 / 255, THREE.LinearSRGBColorSpace);
    this.camera3 = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 20000);
    // (os bonecos ficam numa camada à parte: a câmera vê as duas)
    this.camera3.layers.enable(FIG_LAYER);
    this.figMats = mergedMaterials(this.light);
    this.figures = new Map(); // id → { fig, head, group, R, ctx, box, sig }
    /** Os bichos em 3D (a Cuca): id → Bicho3D. Com `?cuca=cartaz`, nenhum (a Cuca fica em quadro, como antes). */
    this.bichos = new Map();
    // (algum bicho sumindo ou aparecendo neste quadro? E com uma luz atrás dele? _updateBichos)
    this._behind = { any: false, light: false };
    this.paintMats = paintMaterials(this.light);
    this.cucaCartaz = cucaCartaz();
    /** Quantos bonecos já foram criados (o preparo vê se o passo dele criou um: preparo3d.js, `fresh`). */
    this.figuresMade = 0;
    this.boards = new Boards(this.scene);
    this.staticBoards = new StaticBoards(this.scene, this.gl.capabilities.maxTextureSize);
    // as camadas que mexem por cima dos objetos (o fogo e as bolhas do caldeirão, o brilho dos cogumelos): todas numa
    // tela só, repintada todo quadro (cada uma num quadro eram 2 chamadas; medido no 23/12: 12 das 27 do celular)
    this.overlayBoards = new StaticBoards(this.scene, this.gl.capabilities.maxTextureSize, { order: [10, 32], always: true });
    /** O custo de cada parte do quadro (ms); com ?fps no endereço, aparece no selo. */
    this.timing = { bonecos: 0, quadros: 0, camadas: 0, desenho3d: 0, porCima: 0, prepare: 0, encaixe: 0, cuca: 0 };
    this.showTiming = typeof location !== 'undefined' && /[?&#]fps/.test(`${location.search}${location.hash}`);
    this._buildStage();
    this._compile();
    this._badge();
    this._onKey = (e) => {
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      // pelo que está escrito na tecla (e.key), não pela posição dela (e.code): no teclado ABNT2 o [, o ] e o \ ficam em
      // outras posições que no americano (keys.ts)
      if (e.key === '[') this.turn(-1);
      else if (e.key === ']') this.turn(1);
      else if (e.key === '\\') this.turn(0);
    };
    window.addEventListener('keydown', this._onKey);
    PD.view3d = this;
  }

  // ------------------------------------------------------------ o palco: a Toca lida do mapa
  _buildStage() {
    const t0 = performance.now();
    // o chão fino: a nitidez do 2.5D (no celular em pé, 0,43 de zoom × 2 de densidade = 0,87 ponto por cm)
    this.toca = buildToca(PD, this, { fine: this.coarse ? 0.92 : 1.2, coarse: 0.12 });
    this.scene.add(this.toca.group);
    // (a preparação: só com o herói chegando perto da Toca; frame → _prepSome)
    this._heavyQ = [];
    // (as horas vagas dela: a Cuca antes da porta)
    this._idle = [];
    this._warmup = null;
    this._slowKinds = new Set();
    this._fastKinds = new Set();
    this._strikes = new Map();
    this._steps = this.toca.rect ? this._prepSteps() : [];
    this._floorReady = !this._steps.length && !this._heavyQ.length;
    // os objetos em quadro (pintados pelo próprio 2.5D): os da Toca e os em volta que a câmera alcança com o herói lá
    // dentro (sem eles, o menir e os cogumelos da passagem sumiam quando o 3D ligava e o brilho deles ficava no ar)
    const T = this.toca.rect;
    const R = T;
    const find = (kind) => (PD.flora && PD.flora.small[kind]) || (PD.city && PD.city.small[kind]);
    const { list, missing } = boardProps(this.map.props, T ? grow(T, NEAR, this.map) : null, find);
    if (missing.length) console.warn(`teste 3D: sem desenho do 2.5D, fora do 3D: ${missing.join(', ')}`);
    this.props3d = list.map((p, i) => ({
      ...p,
      // a estante encosta na parede: o quadro dela fica na frente dela (no comprido), não virado para a câmera
      plane: p.d.kind === 'estante-potes' ? { x: 0, y: 1, at: { x: p.x, y: p.d.y1 } } : null,
      key: `obj${i}`,
      fade: 0,
      fades: !!p.fl.fades,
      // (dentro da Toca: entra na sombra do fogo; o caldeirão dela é o fogo)
      near: !!R && p.x >= R.x0 && p.x <= R.x1 && p.y >= R.y0 && p.y <= R.y1,
    }));
    // o fogo do caldeirão: a luz e a sombra (o cubo das coisas paradas, feito uma vez)
    const pot = this.props3d.find((p) => p.near && p.d.kind === 'caldeirao');
    this.fire = null;
    if (pot) {
      this.fire = new THREE.Vector3(pot.x, FIRE_Z, pot.y);
      LIGHT.uFirePos.value.copy(this.fire);
      // (a panela não entra: as chamas saem pelos lados dela e iluminam as paredes; com ela, só o pé das pedras acendia)
      const casters = this.toca.casters.slice();
      // as estantes, os barris e o caixote: caixas do tamanho deles
      for (const p of this.props3d) {
        const d = p.d;
        if (!p.near || d.kind === 'caldeirao' || d.kind === 'planta-cogumelo' || d.x0 === undefined) continue;
        const h = d.h || 90;
        const g = new THREE.BoxGeometry(d.x1 - d.x0, h, d.y1 - d.y0);
        g.translate((d.x0 + d.x1) / 2, h / 2, (d.y0 + d.y1) / 2);
        casters.push({ geometry: g });
      }
      // (o cubo é feito uma vez só: a cena parada não muda quando a câmera gira; 256 no celular, 512 no PC)
      this.shadowRT = bakeFireShadow(this.gl, casters, this.fire, this.coarse ? 256 : 512);
      this.cubes++;
      for (const c of casters) if (c.geometry !== this.toca.casters[0].geometry) c.geometry.dispose();
      LIGHT.uFireShadow.value = this.shadowRT.texture;
      LIGHT.uFireShadowOn.value = 1;
    }
    // as camadas do 2.5D que o 3D lê: o escuro (a de 1/4 do _drawAtmosphere) e o chão (sombras e avisos)
    this.darkTex = null;
    this.decal = document.createElement('canvas');
    this.decalCtx = this.decal.getContext('2d');
    this.decalTex = null;
    this._glowsAll = PD.flora && PD.flora.glows ? PD.flora.glows(this.map) : [];
    // sem o brilho redondo do fogo: aqui a luz do fogo de verdade abre o escuro (luz3d.js)
    this._glowsNoFire = this._glowsAll.filter((g) => g.color !== '#ff9a3c');
    this.timing.palco = performance.now() - t0;
  }

  /**
   * Compila todos os desenhos antes do primeiro quadro 3D, sem travar (até lá, o 2.5D): o palco já está na cena; os
   * bonecos e os quadros entram com um modelo de mentira só durante a compilação. O modelo de mentira tem os mesmos
   * atributos dos de verdade (a normal e o uv entram na conta do three que escolhe o programa: sem eles, o boneco, a
   * tinta e o quadro compilavam de novo no 1º quadro 3D, travando a entrada na Toca).
   */
  _compile() {
    const dummy = new THREE.BufferGeometry();
    dummy.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
    dummy.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
    dummy.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2));
    const warm = new THREE.Group();
    // (os de mentira dos quadros ficam guardados até o fim: soltos, o three jogaria fora o programa compilado)
    this._warmMats = this.boards.sampleMaterials();
    for (const m of [...this._figureMats(), ...this._warmMats]) warm.add(new THREE.Mesh(dummy, m));
    // (e os da cabeça do Birim: o boné cortado, a tinta dele e as peças pequenas, que antes compilavam no 1º quadro 3D)
    if (BIRIM) {
      this._warmHead = new HeadExtras3D(this.light, BIRIM);
      warm.add(this._warmHead.group);
    }
    warm.traverse((o) => (o.frustumCulled = false));
    // (a cena guardada: se o 3D for solto antes de a compilação acabar, this.scene já é null)
    const scene = this.scene;
    scene.add(warm);
    const done = () => {
      scene.remove(warm);
      dummy.dispose();
    };
    const t0 = performance.now();
    Promise.resolve()
      .then(() => this.gl.compileAsync(scene, this.camera3))
      .then(
        () => {
          done();
          if (this.broken || !this.gl) return;
          this.timing.compilar = performance.now() - t0;
          this._compiled = true;
          this._checkReady();
        },
        (error) => {
          done();
          if (this.gl) this._fail('o desenho 3D não compilou', error);
        },
      )
      .catch((error) => console.warn('teste 3D: compilar', error));
  }

  /** O 3D liga quando os desenhos estão compilados e a preparação acabou (até lá, o 2.5D). */
  _checkReady() {
    if (this._ready || !this._compiled || !this._floorReady || this.broken) return;
    this._ready = true;
    this.setMode(this.mode3d);
  }

  /** O herói está a menos de `margin` cm da Toca (ou dentro)? */
  _heroNear(margin) {
    const hero = this.actors.get(this.followId);
    const R = this.toca && this.toca.rect;
    if (!hero || !hero.ch || !R) return false;
    const x = hero.ch.pos.x, y = hero.ch.pos.y;
    return x > R.x0 - margin && x < R.x1 + margin && y > R.y0 - margin && y < R.y1 + margin;
  }

  /**
   * Prepara o 3D aos poucos, só com o herói chegando perto da Toca (a 15 m). Os passos leves (pintar um bloco do chão,
   * montar uns cascos do boneco) usam até PREP_MS do quadro. Os pesados (subir uma faixa de textura, um desenho do
   * aquecimento) vão um por quadro, sozinhos no começo dele, e só com o herói parado ou já a DOOR_NEAR da Toca, quadro
   * sim, quadro não (como o 2.5D adianta as imagens: world.js, _buildAhead). Andando pelo Salão, um quadro comprido
   * vira soluço no passo: a 3ª revisão (23/12) achou ~31 passos pesados, um por quadro, com o herói andando. Num
   * aparelho lento, os passos leves de um tipo que passa de HEAVY_MS também esperam (preparo3d.js). Quem entra direto
   * na Toca sem parar paga o pesado já lá dentro, com o 2.5D na tela e o selo em "preparando…" (no PC, menos de 1 s; no
   * celular, o dono mede).
   */
  _prepSome() {
    const steps = this._steps;
    const heavyQ = this._heavyQ;
    const idle = this._idle;
    if ((!steps || !steps.length) && !heavyQ.length) return;
    const t0 = performance.now();
    this._prepUntil = t0 + PREP_MS;
    const hero = this.actors.get(this.followId);
    const v = hero && hero.ch && hero.ch.vel;
    const still = !v || Math.hypot(v.x, v.y) < 20;
    this._prepTick = (this._prepTick || 0) + 1;
    const heavyOk = (still || this._heroNear(DOOR_NEAR)) && this._prepTick % 2 === 0;
    try {
      prepRun({ steps, heavyQ, idle, slowKinds: this._slowKinds, fastKinds: this._fastKinds, strikes: this._strikes }, { heavyOk, until: this._prepUntil, heavyMs: HEAVY_MS });
    } catch (error) {
      steps.length = heavyQ.length = idle.length = 0;
      this._fail('o 3D não preparou', error);
      return;
    }
    this.timing.preparar = (this.timing.preparar || 0) + performance.now() - t0;
    if (!steps.length && !heavyQ.length) {
      // (o que faltou das horas vagas não faz falta: daqui em diante quem esquenta é a Cuca de verdade)
      this._endWarmup();
      this._floorReady = true;
      this._checkReady();
    }
  }

  /**
   * A lista da preparação (a ordem, o tipo e o pesado de cada passo: prepList, preparo3d.js): o chão fino (bloco a
   * bloco, leve; cada pedaço que fica pronto sobe em faixas, na fila dos pesados), os bonecos (o casco aos poucos) e o
   * chão grosso, estes dois pesados até um passo deles caber em HEAVY_MS. Depois, o escuro e o chão das sombras e dos
   * avisos, o aquecimento (um grupo de desenhos por passo, depois de compilar e de subir o chão) e, já na porta da Toca,
   * a tela dos objetos parados. A máscara do sol entra direto na fila dos pesados. (4ª revisão, 23/12, no celular
   * simulado entrando direto: o "preparando…" ficava ~5,5 s dentro da Toca; com o chão grosso e os bonecos pesados até
   * provar o contrário, ~1,2 s. O 1º bloco de cada pedaço do chão fino ainda roda com o herói andando: no celular lento
   * imitado, ~24 ms, um soluço ao chegar perto, como antes.) Nas horas em que a lista está parada (esperando a porta, a
   * compilação ou o herói parar), a Cuca (`_idle`): CucaWarmup, preparo3d.js.
   */
  _prepSteps() {
    const T = this.toca;
    const steps = [];
    const heavyQ = this._heavyQ;
    const heavy = (fn) => ((fn.heavy = true), fn);
    if (T.sunTex) heavyQ.push(() => this._upload(T.sunTex));
    // os bonecos na tela: o casco de cada pedaço aos poucos (o passo volta para o começo da lista até acabar). Criou um
    // boneco novo? O custo é dele, não do tipo (`fresh`)
    const figures = () => {
      this.dpr3 = this._dpr3Now();
      const made = this.figuresMade;
      if (!this._updateFigures(this._prepUntil)) steps.unshift(figures);
      figures.fresh = this.figuresMade > made;
    };
    const tail = [];
    // a tela WebGL no tamanho dela; o escuro e o chão das sombras e dos avisos (as telas que o 1º quadro 3D criaria)
    tail.push(heavy(() => this._syncGl()));
    tail.push(heavy(() => {
      this._updateDark();
      if (this.darkTex) this.gl.initTexture(this.darkTex);
    }));
    tail.push(heavy(() => {
      this._updateDecal(this._drawables());
      if (this.decalTex) this.gl.initTexture(this.decalTex);
    }));
    // o aquecimento só com os desenhos compilados (antes, os de mentira da compilação ainda estavam na cena e saíam dela
    // no meio: a 3ª revisão, 23/12, viu um programa nunca usado antes do 1º quadro) e o chão inteiro na placa de vídeo
    const warm = () => steps.unshift(...this._warmSteps());
    warm.wait = () => !this._compiled || heavyQ.length > 0;
    tail.push(warm);
    // a tela dos objetos parados, pintada e subida na porta (era no 1º quadro 3D: no celular, 2,4 MB e todos os objetos
    // pintados de uma vez; 3ª revisão, 23/12). Com a folga de uma tela inteira: quem entra na tela até lá já está nela
    const atlas = heavy(() => {
      // (antes, o que faltar da Cuca de verdade, uma parte do corpo por passo, mesmo com ela fora da tela)
      if (this._warmupStep(true)) {
        steps.unshift(atlas);
        return;
      }
      this._syncGl();
      this._atlasPrep = true;
      try {
        this._updateBoards(this._drawables(), (this.last || performance.now()) / 1000);
      } finally {
        this._atlasPrep = false;
      }
      for (const t of [this.staticBoards.tex, this.overlayBoards.tex]) if (t) this.gl.initTexture(t);
    });
    atlas.wait = () => !this._heroNear(DOOR_NEAR);
    // a Cuca antes da porta, nas horas vagas da lista: esquentar o código com a de mentira e montar a de verdade
    if (!this.cucaCartaz && PD.creatures && PD.creatures.has('cuca')) {
      const warmup = (this._warmup = this._cucaWarmup());
      const idle = () => {
        if (this._warmupStep(false)) this._idle.unshift(idle);
        idle.fresh = warmup.fresh;
      };
      idle.kind = 'cuca';
      // (nada a fazer agora: espera a de verdade, que de noite só chega do servidor com o herói perto; e com o código frio,
      // quadro sim, quadro não: um quadro mais comprido nunca vem logo depois de outro)
      idle.wait = () => !warmup.pending || (warmup.cold && this._prepTick % 2 === 0);
      this._idle.push(idle);
    }
    tail.push(atlas);
    // (o 3D liga no quadro em que a lista acaba: um passo vazio, para o 1º desenho 3D não cair no mesmo quadro que a tela
    // dos objetos. Os dois juntos davam um tranco de ~250 ms no celular imitado, metade de cada; medido em 26/12)
    tail.push(heavy(() => {}));
    steps.push(...prepList({ jobs: T.jobs, figures, tail, onTex: (tex) => heavyQ.push(...floorUploadSteps(this.gl, tex)) }));
    T.jobs.length = 0;
    return steps;
  }

  /** A Cuca antes da porta (CucaWarmup, preparo3d.js): quem grava e monta de verdade, a de mentira e a do jogo. */
  _cucaWarmup() {
    // (o quadro gravado do pedaço de antes, já montado: a próxima gravação reaproveita, como no jogo)
    let old = null;
    return new CucaWarmup({
      fake: (pose) => cucaPose(PD, pose),
      real: (done) => {
        for (const a of this.actors.values()) if (!done.has(a.id) && this._isBicho3d(a)) return { id: a.id, c: a.creature };
        return null;
      },
      bicho: (id) => (id === undefined ? new Bicho3D(this.paintMats) : this.bichos.get(id) || this._addBicho(id)),
      capture: (c, part, turn) => {
        // (as partes guardadas como no quadro 3D, e antes de recortar uma: o recorte devolve o que achou)
        keepParts(c);
        return paintOnly(c, part, () => captureCreature(PD, c, turnedView(this.cam.toCamera, turn), old, this.cam.zoom));
      },
      update: (b, frame, c) => {
        b.update(frame, this._cauldronPull(c));
        old = frame;
      },
    });
  }

  /** Um pedaço dela; devolve se rodou algo. Um erro aqui não derruba o 3D: ela só chega fria. */
  _warmupStep(realOnly) {
    if (!this._warmup) return false;
    try {
      return this._warmup.step(realOnly);
    } catch (error) {
      console.warn('[teste 3D] a Cuca não esquentou antes da porta', error);
      this._endWarmup();
      return false;
    }
  }

  /** Solta a Cuca de mentira (a de verdade, em `bichos`, fica). */
  _endWarmup() {
    this._idle.length = 0;
    if (this._warmup) this._warmup.dispose();
    this._warmup = null;
  }

  /**
   * O aquecimento: cada grupo de desenhos (os de um material) desenhado num ponto só da tela WebGL ainda escondida, um
   * grupo por passo. Sobe as malhas e as texturas que faltam e faz a placa de vídeo preparar cada desenho no primeiro uso
   * (muitas só preparam de verdade aí). Medido no 23/12 (placa por software): sem isto, o quadro de entrada na Toca
   * levava ~1 s, com o JavaScript em só 130 ms; com tudo num passo só, eram 160 ms num quadro do 2.5D. Os bonecos e os
   * quadros que não estão na cena entram com o modelo de mentira (os mesmos atributos dos de verdade, como no _compile).
   */
  _warmSteps() {
    const groups = new Map();
    const add = (o) => {
      const m = o.material;
      if (!m || Array.isArray(m)) return;
      let list = groups.get(m);
      if (!list) groups.set(m, (list = []));
      list.push(o);
    };
    const shown = (o) => {
      for (let p = o.parent; p; p = p.parent) if (!p.visible) return false;
      return true;
    };
    // o palco (todas as passadas das pedras, também as da janela, que só aparecem com alguma pedra abrindo) e os bonecos
    this.scene.traverse((o) => {
      if ((o.isMesh || o.isInstancedMesh) && shown(o) && o.geometry && o.geometry.attributes.position && o.geometry.drawRange.count > 0) add(o);
    });
    // os de mentira: o boneco e a tinta, a cabeça do Birim, os quadros e as telas únicas (estes sem a normal, como os de
    // verdade: a normal muda o programa do three)
    const tmp = new THREE.Group();
    const geo = (normal) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
      if (normal) g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2));
      return g;
    };
    const gN = geo(true), g0 = geo(false);
    const dummy = (m, g) => {
      if (groups.has(m)) return;
      const o = new THREE.Mesh(g, m);
      tmp.add(o);
      add(o);
    };
    for (const m of [...this._figureMats(), ...(this._warmMats || [])]) dummy(m, gN);
    for (const m of [...this.staticBoards.mats, ...this.overlayBoards.mats]) dummy(m, g0);
    if (this._warmHead) {
      tmp.add(this._warmHead.group);
      this._warmHead.group.traverse((o) => {
        if ((o.isMesh || o.isInstancedMesh) && !groups.has(o.material)) add(o);
      });
    }
    tmp.traverse((o) => (o.frustumCulled = false));
    this.scene.add(tmp);
    this._warmTmp = { group: tmp, geos: [gN, g0] };
    // (um material por passo: um programa e um jeito de misturar de cada vez)
    const steps = [];
    for (const objs of groups.values()) {
      const step = () => this._warmDrawSome(objs);
      step.heavy = true;
      steps.push(step);
    }
    steps.push(() => this._warmDone());
    return steps;
  }

  /** Um passo do aquecimento: só `objs` (visíveis e sem o corte da câmera), num ponto da tela WebGL. */
  _warmDrawSome(objs) {
    if (!this.gl) return;
    const keep = new Set(objs);
    const hidden = [], opened = [], culled = [];
    this.scene.traverse((o) => {
      if (!(o.isMesh || o.isInstancedMesh || o.isLine || o.isPoints || o.isSprite)) return;
      if (keep.has(o)) {
        if (!o.visible) {
          o.visible = true;
          opened.push(o);
        }
        if (o.frustumCulled) {
          o.frustumCulled = false;
          culled.push(o);
        }
      } else if (o.visible) {
        o.visible = false;
        hidden.push(o);
      }
    });
    const gl = this.gl;
    this._syncGl();
    gl.setScissorTest(true);
    gl.setScissor(0, 0, 1, 1);
    try {
      gl.render(this.scene, this.camera3);
    } finally {
      gl.setScissorTest(false);
      for (const o of hidden) o.visible = true;
      for (const o of opened) o.visible = false;
      for (const o of culled) o.frustumCulled = true;
    }
  }

  /** Acabou o aquecimento: os de mentira saem da cena (os materiais ficam: soltos, o three jogaria o programa fora). */
  _warmDone() {
    const w = this._warmTmp;
    this._warmTmp = null;
    if (!w) return;
    if (w.group.parent) w.group.parent.remove(w.group);
    if (this._warmHead) w.group.remove(this._warmHead.group);
    for (const g of w.geos) g.dispose();
  }

  /**
   * Sobe uma textura pintada uma vez só (a máscara do sol; o chão sobe em faixas: chao3d.js, floorUploadSteps) e solta a
   * tela 2D dela: ninguém pinta de novo, e a tela ficava guardada à toa. O tamanho fica guardado para a conta da memória.
   */
  _upload(tex) {
    if (!this.gl) return;
    this.gl.initTexture(tex);
    const img = tex.image;
    if (img && img.width > 1 && typeof img.getContext === 'function') {
      tex.userData.size = { w: img.width, h: img.height };
      img.width = img.height = 1;
    }
  }

  /** A densidade da tela WebGL agora (a do aparelho, até a do nível de qualidade). */
  _dpr3Now() {
    return Math.min(this.cam.dpr || 1, LEVEL_DPR[this.auto.level]);
  }

  // ------------------------------------------------------------ o selo "Teste 3D" e o girar
  _badge() {
    const el = document.createElement('div');
    el.className = 'teste3d-selo';
    el.style.cssText =
      // (com ?fps, embaixo do medidor de quadros, que fica no mesmo lugar: engine.ts)
      `position:fixed;top:calc(${this.showTiming ? 36 : 8}px + env(safe-area-inset-top));left:50%;transform:translateX(-50%);z-index:40;display:flex;` +
      'gap:6px;align-items:center;padding:4px 6px 4px 10px;border-radius:999px;background:rgba(27,16,13,0.82);color:#f7ead2;' +
      'font:600 13px system-ui,sans-serif;box-shadow:0 2px 8px rgba(0,0,0,0.35);user-select:none;-webkit-user-select:none;';
    const label = document.createElement('span');
    label.textContent = 'Teste 3D';
    const btn = (text, title, fn) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = text;
      b.title = title;
      b.style.cssText =
        'min-width:40px;height:34px;border:0;border-radius:999px;background:#3a2c26;color:#f7ead2;font:700 15px system-ui,sans-serif;' +
        'cursor:pointer;touch-action:manipulation;';
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        fn();
      });
      return b;
    };
    this.modeBtn = btn('2.5D', 'Ver o desenho de sempre no mesmo lugar (para comparar)', () => this.setMode(!this.mode3d));
    this.turnBtns = [btn('↺', 'Girar a câmera (tecla [)', () => this.turn(-1)), btn('↻', 'Girar a câmera (tecla ])', () => this.turn(1)), btn('⟲', 'Câmera de sempre (tecla \\)', () => this.turn(0))];
    el.append(label, ...this.turnBtns, this.modeBtn);
    // o toque no selo não vira "andar até" no jogo
    for (const ev of ['pointerdown', 'pointerup', 'touchstart', 'mousedown', 'wheel']) el.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
    document.body.append(el);
    this.badge = el;
    this.badgeLabel = label;
    this._syncBadge();
  }

  /** O 3D vale agora? (o botão no 3D, sem erro e o herói na Toca) */
  get active3d() {
    return this.mode3d && !this.broken && this.inToca && this._ready;
  }

  _syncBadge() {
    if (!this.badge) return;
    const on = this.active3d;
    for (const b of this.turnBtns) b.style.display = on && !this.broken ? '' : 'none';
    this.modeBtn.style.display = this.broken || !this.inToca || !this._ready ? 'none' : '';
    this.modeBtn.textContent = this.mode3d ? '2.5D' : '3D';
    this.badgeLabel.textContent = this.broken
      ? 'Teste 3D (erro: 2.5D)'
      : !this.inToca
        ? 'Teste 3D: só na Toca da Cuca'
        : !this.mode3d
          ? 'Teste 3D: vendo o 2.5D'
          : !this._ready
            ? 'Teste 3D: preparando…'
            : `3D · ${this.auto.level} · ${String((this.dpr3 || Math.min(this.cam.dpr || 1, LEVEL_DPR[this.auto.level])).toFixed(1)).replace('.', ',')}×`;
  }

  /** Gira a câmera: -1 (anti-horário), 1 (horário), 0 (volta ao ângulo de sempre). */
  turn(dir) {
    if (!this.active3d) return;
    this.yawGoal = dir === 0 ? nearestAngle(this.cam.yaw, 0) : this.yawGoal + dir * STEP;
  }

  /** Volta para a câmera de sempre (o 2.5D só existe nela). */
  _resetYaw() {
    if (this.cam.yaw === 0 && this.yawGoal === 0) return;
    this._setYaw(0);
    this.yawGoal = 0;
    if (this.cam.target) this.cam.follow(this.cam.target);
    if (this.world && this.world.invalidate) this.world.invalidate();
  }

  /**
   * Gira a câmera. O contorno dos Olhos de Gavião (o 2.5D guarda a imagem de cada bicho e só refaz a cada 5 quadros, sem
   * olhar o giro) é refeito junto: senão ficava girado no ângulo velho por até 4 quadros.
   */
  _setYaw(y) {
    this.cam.setYaw(y);
    if (this._hawkCache) this._hawkCache.clear();
  }

  /** 3D ou o 2.5D de sempre, no mesmo lugar (para comparar). */
  setMode(on3d) {
    this.mode3d = on3d && !this.broken;
    if (!this.active3d) this._resetYaw();
    this._showGl(this.active3d);
    this._syncBadge();
  }

  _showGl(on) {
    if (this.glCanvas) this.glCanvas.style.visibility = on ? 'visible' : 'hidden';
  }

  _fail(why, error) {
    if (this.broken) return;
    this.broken = true;
    console.error(`teste 3D: ${why}; volta para o 2.5D`, error || '');
    this.setMode(false);
    // a parte 3D sai da memória (a tela WebGL, as texturas, os bonecos): o 2.5D segue sem ela até sair do mapa. Depois
    // deste quadro: o erro pode ter vindo de dentro do desenho do three (onShaderError, no meio do render)
    setTimeout(() => this._release3d(), 0);
  }

  // ------------------------------------------------------------ um quadro
  frame(now) {
    const t = now ?? performance.now();
    const raw = this.last ? t - this.last : 0;
    const dt = this.last ? Math.min(0.05, Math.max(0, raw / 1000)) : 1 / 60;
    // o 3D se prepara aos poucos quando o herói chega perto da Toca (sem travar; quem nunca vai lá não paga nada)
    if (!this.broken && !this._ready && this._heroNear(PREP_NEAR)) this._prepSome();
    // a descida automática da qualidade (só olha o 3D desenhando; o intervalo cru, sem o teto de 0,05 s do 2.5D)
    if (this.active3d) {
      if (this.auto.note(raw, t)) this._syncBadge();
    } else this.auto.pause();
    // o herói está na Toca? (com folga na porta)
    const hero = this.actors.get(this.followId);
    const R = this.toca && this.toca.rect;
    if (hero && hero.ch && R) {
      const m = this.inToca ? HYST : -HYST;
      const x = hero.ch.pos.x, y = hero.ch.pos.y;
      const inside = x > R.x0 - m && x < R.x1 + m && y > R.y0 - m && y < R.y1 + m;
      if (inside !== this.inToca) {
        this.inToca = inside;
        this.setMode(this.mode3d);
      }
    }
    this.turning = false;
    if (this.active3d && this.cam.yaw !== this.yawGoal) {
      // gira com suavidade (uns 0,6 s por toque)
      const k = 1 - Math.exp(-dt * 9);
      let y = this.cam.yaw + (this.yawGoal - this.cam.yaw) * k;
      if (Math.abs(this.yawGoal - y) < YAW_SNAP) y = this.yawGoal;
      // (deu a volta inteira: a câmera de sempre de novo)
      if (y === this.yawGoal && Math.abs(Math.atan2(Math.sin(y), Math.cos(y))) < 1e-6) y = this.yawGoal = 0;
      this._setYaw(y);
      this.turning = y !== this.yawGoal;
    }
    super.frame(now);
  }

  // a View do 2.5D faz estas contas com a câmera fixa: aqui elas passam pela câmera (que gira)
  toWorld(sx, sy) {
    const g = this.cam.screenToGround(sx, sy);
    return { x: g.x / 100, y: g.y / 100 };
  }
  groundDirOfScreen(dx, dy) {
    const d = this.cam.groundDir(dx, dy);
    const l = Math.hypot(d.x, d.y) || 1;
    return { x: d.x / l, y: d.y / l };
  }

  _draw() {
    if (!this.active3d) {
      // fora da Toca, vendo o 2.5D ou com erro: o 2.5D inteiro na tela de cima (o fundo dele é opaco)
      this._glows = this._glowsAll;
      return super._draw();
    }
    try {
      this._drawToca();
    } catch (error) {
      this._fail('erro no desenho 3D', error);
      this._glows = this._glowsAll;
      super._draw();
    }
  }

  /** O tamanho da tela WebGL e a câmera do three igual à do 2.5D. Devolve a densidade da tela WebGL. */
  _syncGl() {
    const cam = this.cam;
    const W = cam.viewW, H = cam.viewH;
    const dpr3 = this._dpr3Now();
    if (this._glSize !== `${W}x${H}x${dpr3}`) {
      this._glSize = `${W}x${H}x${dpr3}`;
      this.gl.setPixelRatio(dpr3);
      this.gl.setSize(W, H, false);
    }
    if (this.dpr3 !== dpr3) {
      this.dpr3 = dpr3;
      this._syncBadge();
    }
    syncCamera(this.camera3, cam, W, H);
    this.camera3.updateMatrixWorld();
    return dpr3;
  }

  /** A Toca em 3D, em qualquer giro: o palco, os bonecos e os quadros no WebGL; por cima, o que vem depois do escuro. */
  _drawToca() {
    const cam = this.cam;
    const W = cam.viewW, H = cam.viewH;
    const t0 = performance.now();
    const dpr3 = this._syncGl();
    const e = this.camera3.matrixWorld.elements;
    // a direção da câmera no chão (para o "na frente" de cada ponto) e o tamanho da tela em px
    DP.set(-e[8], 0, -e[10]).normalize();
    WINDOW.uFwd.value.set(DP.x, DP.z);
    LIGHT.uViewPx.value.set(Math.round(W * dpr3), Math.round(H * dpr3));
    this.toca.setInk(cam.zoom, dpr3);
    // o fogo treme com as chamas do 2.5D
    const time = (this.last || t0) / 1000;
    LIGHT.uFireK.value = this.fire ? fireFlicker(time) : 0;
    this._updateFigures();
    const t1 = performance.now();
    // (os bichos guardam as bolas do corpo deste quadro: a sombra deles no fogo)
    for (const a of this.actors.values()) if (a.creature) keepParts(a.creature);
    const actors = this._drawables();
    this._updateBichos(actors);
    this._updateSpheres(actors);
    this._updateBoards(actors, time);
    this._updateWindows(actors);
    const t2 = performance.now();
    this._updateDark();
    this._updateDecal(actors);
    const t3 = performance.now();
    this.gl.render(this.scene, this.camera3);
    if (this.broken) {
      // (falhou no meio do desenho: a câmera já voltou para a de sempre; refaz o enquadramento e o quadro sai do 2.5D)
      cam.follow(cam.target);
      this._glows = this._glowsAll;
      return super._draw();
    }
    const t4 = performance.now();
    // ---- a tela de cima: só o que o 2.5D pinta depois do escuro
    const ctx = this.ctx;
    const dpr = cam.dpr;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(dpr, 0, 0, dpr, -cam.viewX * dpr, -cam.viewY * dpr);
    this._drawRain(ctx);
    this._drawVeilMotes(ctx);
    this._drawHawk(ctx);
    this._drawNames(ctx);
    this._drawSleep(ctx);
    this._drawSpeech(ctx);
    this._noteTiming([t0, t1, t2, t3, t4, performance.now()]);
  }

  /**
   * Os desenháveis do 2.5D de cada um (com os efeitos e a fumaça de virar), como no _draw do 2.5D. Quem é boneco 3D não
   * tem o desenho do 2.5D (só a sombra no chão, com o anel dos efeitos: o `_withFx` do 2.5D).
   */
  _drawables() {
    const seen = this._onScreen();
    const list = [];
    for (const a of this.actors.values()) {
      const d = this._actorDrawable(a);
      if (!d) continue;
      if (isFigure(a)) d.draw = () => {};
      if (a.levelFx || a.consumeFx) this._withFx(d, a);
      d.actor = a;
      d.seen = !d.bounds || seen(d.bounds);
      list.push(d);
    }
    if (this._smokes && this._smokes.length) {
      const smokes = [];
      this._smokeDrawables(smokes, seen);
      for (let i = 0; i + 1 < smokes.length; i += 2) this._faceSmoke(smokes[i], smokes[i + 1]);
      smokes.forEach((s, i) => {
        s.seen = true;
        s.smoke = i;
        s.back = i % 2 === 0;
        list.push(s);
      });
    }
    return list;
  }

  /**
   * As duas metades da fumaça de virar (`back` e `front`), em volta do lugar dela, pela câmera de agora. O 2.5D as põe 64 cm
   * para lá e para cá pela câmera de sempre: girada, as duas iam para o mesmo lado, e a Cuca virava na frente da fumaça. A
   * da frente vai um pouco mais longe: o focinho da chefe, que aqui tem volume, furava ela.
   */
  _faceSmoke(back, front) {
    const t = this.cam.toCamera, h = Math.hypot(t.x, t.y) || 1;
    const mid = (a, b) => (back.fp[a] + back.fp[b] + front.fp[a] + front.fp[b]) / 4;
    const x = mid('x0', 'x1'), y = mid('y0', 'y1');
    for (const [s, d] of [[back, -SMOKE_BACK], [front, SMOKE_FRONT]]) {
      const cx = x + (t.x / h) * d, cy = y + (t.y / h) * d;
      s.fp = { x0: cx - 25, x1: cx + 25, y0: cy - 25, y1: cy + 25 };
    }
  }

  /**
   * As sombras dos bonecos pelo fogo: as bolas de cada um (o Birim pelo esqueleto; os bichos pelas bolas do corpo), o
   * herói e depois os mais perto do fogo, até 4 grupos e 40 bolas (luz3d.js; bolas3d.js, pickShadowGroups). Os outros
   * jogadores com menos bolas (sem os braços). Na baixa, só os jogadores.
   */
  _updateSpheres(actors) {
    const fire = this.fire;
    if (!fire) return;
    const groups = [];
    for (const d of actors) {
      const a = d.actor;
      if (!a) continue;
      // (quem está fora da tela também: o fogo é baixo, e a sombra de quem está perto dele atravessa o chão por muitos
      // metros. Cortada junto com o corpo, a faixa que ainda aparecia clareava num quadro só)
      const foot = a.creature ? a.creature.pos : a.ch && a.ch.pos;
      if (!foot || Math.hypot(foot.x - fire.x, foot.y - fire.z) > LIGHT.uFireR.value + FIRE_NEAR) continue;
      const balls = [];
      if (a.creature) {
        if (this.auto.level === 'baixa') continue;
        creatureBalls(a.creature.__parts, 8, balls, a.creature.size || 1, { x: foot.x, y: foot.y, z: a.creature.groundZ || 0 });
      } else if (a.rig) {
        // (a cabeça do tamanho da do modelo, como o desenho: a aparência do jogador é a do Birim, não a do corpo padrão)
        const app = a.appearance || (a.ch && (PD.classes.playerAppearance || PD.classes.appearanceOf)(a.ch));
        const hs = (app && app.modelo && app.modelo.headScale) || PD.BODY.headScale || 1;
        rigBalls(a.rig, hs, balls, !d.primary);
      }
      if (!balls.length) continue;
      const { cx, cy, cz, R } = groupSphere(balls);
      const dist = Math.hypot(cx - fire.x, cy - fire.z);
      if (dist - R > LIGHT.uFireR.value) continue;
      groups.push({ balls, cx, cy, cz, R, dist, hero: !!d.primary, away: !d.seen });
    }
    const S = LIGHT.uSph.value, G = LIGHT.uGrp.value, I = LIGHT.uGrpIdx.value;
    let k = 0, g = 0;
    for (const grp of pickShadowGroups(groups, MAX_SPHERES, MAX_GROUPS)) {
      const start = k;
      for (let i = 0; i < grp.balls.length; i += 4) S[k++].set(grp.balls[i], grp.balls[i + 2], grp.balls[i + 1], grp.balls[i + 3]);
      G[g].set(grp.cx, grp.cz, grp.cy, grp.R);
      I[g].set(start, k);
      g++;
    }
    LIGHT.uGrpN.value = g;
    this.timing.bolas = k;
  }

  /**
   * A caixa de cada objeto (na ordem de `props3d`), em px da tela do mundo: só muda com o giro e o zoom. (Eram refeitas
   * a cada quadro, também com a câmera parada: 30 objetos, 50 KB de lixo por quadro; 26/12.)
   */
  _propBoxes() {
    const cam = this.cam;
    const B = this._boxesAt;
    if (B && B.of === this.props3d && B.zoom === cam.zoom && B.yaw === cam.yaw) return B.list;
    const list = this.props3d.map((p) => p.fl.box(cam, p.d, 0));
    this._boxesAt = { of: this.props3d, zoom: cam.zoom, yaw: cam.yaw, list };
    return list;
  }

  /** Os bichos, a fumaça e os objetos pequenos da Toca: cada um num quadro em pé, pintado pelo 2.5D. */
  _updateBoards(actors, time) {
    const cam = this.cam;
    const B = this.boards, SB = this.staticBoards, OB = this.overlayBoards;
    B.begin(cam, this.camera3, this.dpr3);
    const camKey = `${cam.zoom.toFixed(4)}|${cam.yaw.toFixed(4)}|${this.dpr3}`;
    // girando ou no zoom: a pintura dos objetos parados fica enquanto a câmera mexe menos de 2° e 2% desde a última
    // (parou: repinta no ângulo certo)
    const prev = this._camPrev, last = this._atlasCam;
    const moving = !!prev && (prev.yaw !== cam.yaw || prev.zoom !== cam.zoom);
    // (dois quadros seguidos: um passo solto do zoom pinta todos de uma vez)
    const spinning = moving && prev.moving && !this._atlasPrep;
    this._camPrev = { yaw: cam.yaw, zoom: cam.zoom, moving };
    const hold =
      moving && !!last && last.dpr === this.dpr3 && Math.abs(Math.atan2(Math.sin(cam.yaw - last.yaw), Math.cos(cam.yaw - last.yaw))) < HOLD_YAW && Math.abs(cam.zoom / last.zoom - 1) < HOLD_ZOOM;
    if (!hold) this._atlasCam = { yaw: cam.yaw, zoom: cam.zoom, dpr: this.dpr3 };
    // (a tela, sem folga: a das camadas, que são repintadas e sobem a cada quadro)
    const screen = { x0: cam.viewX, y0: cam.viewY, x1: cam.viewX + cam.viewW, y1: cam.viewY + cam.viewH };
    // os objetos: repintados só quando a câmera muda, todos numa tela só; as camadas que mexem (o fogo, as bolhas e o
    // vapor do caldeirão, os efeitos dos bonecos) todo quadro, todas numa outra tela só
    SB.begin(B, camKey, hold);
    OB.begin(B, camKey);
    const fx = [];
    for (const d of actors) {
      if (!d.seen || !d.bounds) continue;
      const a = d.actor;
      if (a && !a.creature) {
        // o boneco 3D: só os efeitos (subir de nível, beber) vão em quadro, em dois: a parte de trás atrás do corpo e a da
        // frente na frente (como o 2.5D passa os dois em volta do desenho; o anel no chão vai com as sombras)
        if (!(a.levelFx || a.consumeFx) || !a.ch) continue;
        const anchor = { x: a.ch.pos.x, y: a.ch.pos.y, z: a.ch.groundZ || 0 };
        fx.push({ a, anchor, pass: this._fxPass(a), box: this._fxBox(a, d.bounds), depth: anchor.x * DP.x + anchor.y * DP.z });
        continue;
      }
      const foot = a && a.creature ? a.creature.pos : null;
      const anchor = foot ? { x: foot.x, y: foot.y, z: foot.z || 0 } : { x: (d.fp.x0 + d.fp.x1) / 2, y: (d.fp.y0 + d.fp.y1) / 2, z: 0 };
      // (o bicho 3D vai inteiro na malha dele, com o que o 2.5D pinta por cima: as notas da cantiga, as faíscas)
      if (a && this._isBicho3d(a)) continue;
      const push = a ? 30 : 0;
      // (a metade de trás da fumaça, com a Cuca 3D aparecendo no meio dela: antes dela, para se ver através)
      const under = !a && d.back && this._behind.any;
      B.show({ key: a ? `b${a.id}` : `smoke${d.smoke}`, anchor, box: d.bounds, paint: d.draw, stamp: null, push, order: 1, under });
    }
    // os efeitos na tela das camadas (nenhuma chamada a mais): na mesma malha a ordem é a do add, então todas as partes de
    // trás e depois todas as da frente, do mais longe para o mais perto (as beiradas se misturam na ordem certa). A de trás
    // vai em dois (a faixa de baixo deitada perto do chão, atrás do pé e sem o chão cortar a base da luz: quadro3d.js,
    // fxParts)
    fx.sort((u, v) => v.depth - u.depth);
    const parts = fx.map((e) => fxParts(e.box, cam.p(e.anchor), cam.zoom, B.cosP, this.dpr3));
    for (const pass of ['tras', 'frente']) {
      fx.forEach((e, i) => {
        for (const q of parts[i]) if (q.pass === pass) OB.add({ key: `fx${e.a.id}${q.key}`, anchor: e.anchor, box: q.box, paint: (c) => e.pass(c, pass), push: q.push, shadowed: false });
      });
    }
    // quem vai para a tela dos objetos (quadro3d.js, atlasPick): os até meia tela fora da tela (na preparação da porta,
    // uma tela inteira) e quem já estava nela, se não for a câmera nova. Assim andar um pouco para lá e para cá não troca
    // a lista (trocou, repinta e sobe a tela inteira), e a pintura da porta vale no 1º quadro 3D mesmo depois de o herói
    // andar até a entrada
    const within = (b, k) => !(b.x1 < cam.viewX - cam.viewW * k || b.x0 > cam.viewX + cam.viewW * (1 + k) || b.y1 < cam.viewY - cam.viewH * k || b.y0 > cam.viewY + cam.viewH * (1 + k));
    const newCam = !hold && camKey !== this._atlasKey;
    if (!hold) this._atlasKey = camKey;
    const boxes = this._propBoxes();
    const keys = this.props3d.map((p) => p.key);
    const now = atlasPick(keys, this._atlasIn || new Set(), (i, k) => within(boxes[i], k), this._atlasPrep ? 1 : 0.5, newCam);
    for (let i = 0; i < this.props3d.length; i++) {
      const p = this.props3d[i], box = boxes[i];
      if (!now.has(p.key)) continue;
      const anchor = { x: p.x, y: p.y, z: 0 };
      const ink = Math.max(1, 1.05 * cam.zoom);
      SB.add({ key: p.key, anchor, plane: p.plane, box, paint: (c) => withTurnedBox(cam, () => p.fl.paint(c, cam, p.d, 0, ink)), stamp: camKey, push: p.push, fade: p.fade, shadowed: p.d.kind !== 'caldeirao', ground: true, skip: spinning && !within(box, ATLAS_SKIP), due: within(box, ATLAS_DUE) });
      if (p.fl.overlay && within(box, 0)) {
        // a camada (o fogo, a gravura acesa) é repintada e sobe a cada quadro: só a caixa do que ela pinta agora, dentro da
        // do objeto e da tela (quadro3d.js, paintBounds; fora da tela, nem pergunta). A 3ª revisão (23/12) achou o menir
        // inteiro, para o brilho da gravura: 1,75 MB subindo por quadro no celular e até 26 MB no PC. Girando, a parede
        // virada para trás não pinta, como na pintura parada (withTurnedBox)
        const paint = (c) => withTurnedBox(cam, () => p.fl.overlay(c, cam, p.d, 0, time));
        const ob = overlayBox(paintBounds(paint), box, screen);
        if (ob) OB.add({ key: `${p.key}+`, anchor, box: ob, paint, push: p.push + 8, shadowed: false });
      }
    }
    this._atlasIn = now;
    // (a luz de quem está atrás de um bicho que some: antes dele, para se ver através)
    OB.setUnder(this._behind.light);
    this.timing.atlas = SB.end();
    OB.end();
    B.end();
    this.timing.pintados = B.painted + SB.painted + OB.painted;
  }

  /**
   * Uma passada dos efeitos de `a` ('tras' ou 'frente'): a mesma chamada do `_withFx` do 2.5D (view.js), sem o desenho
   * do corpo no meio.
   */
  _fxPass(a) {
    const ch = a.ch;
    const cam = this.cam;
    const foot = { x: ch.pos.x, y: ch.pos.y, z: ch.groundZ || 0 };
    const list = [];
    if (a.levelFx && PD.levelUpFx) list.push([PD.levelUpFx, a.levelFx]);
    if (a.consumeFx && PD.consumeFx) list.push([PD.consumeFx, a.consumeFx]);
    const who = (fx) => ({ rig: a.rig, ch, fx });
    return (c, name) => {
      for (const [lib, fx] of list) lib.draw(c, cam, foot, (this.last - fx.at) / 1000, fx.look, name, who(fx));
    };
  }

  /**
   * A caixa na tela dos efeitos de `a`: a do desenho dele mais um cilindro em volta do pé (o raio e a altura onde os
   * efeitos chegam: levelup.js, a estrela do nível a 2,5 m e o brilho dela; consume.js, os anéis a até ~60 cm).
   */
  _fxBox(a, bounds) {
    const cam = this.cam;
    const f = a.ch.pos, z0 = a.ch.groundZ || 0;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    if (bounds) ({ x0, y0, x1, y1 } = bounds);
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      for (const z of [0, FX_TOP]) {
        const p = cam.p({ x: f.x + Math.cos(ang) * FX_R, y: f.y + Math.sin(ang) * FX_R, z: z0 + z });
        if (p.x < x0) x0 = p.x;
        if (p.x > x1) x1 = p.x;
        if (p.y < y0) y0 = p.y;
        if (p.y > y1) y1 = p.y;
      }
    }
    return { x0, y0, x1, y1 };
  }

  /**
   * A janela (world.js): cada um que está atrás de uma coisa em pé ganha um círculo onde ela fica transparente. Aqui o
   * círculo vale para tudo que está na frente dele (ponto a ponto, no shader); o fade de cada coisa sobe e desce como no
   * 2.5D. As 6 janelas vão primeiro para quem está coberto (o herói antes, depois os mais perto dele: toca3d.js,
   * pickWindows), não para os 6 primeiros da lista.
   */
  _updateWindows(actors) {
    const cam = this.cam;
    const dt = this.world._dt || 1 / 60;
    const dpr3 = this.dpr3;
    const H = cam.viewH;
    const fwd = WINDOW.uFwd.value;
    const depthOf = (x, y) => x * fwd.x + y * fwd.y;
    const cands = [];
    for (const d of actors) {
      const bb = d.actor && d.seen && (d.body || d.bounds);
      if (!bb) continue;
      const a = d.actor;
      const pos = a.creature ? a.creature.pos : a.ch.pos;
      cands.push({ x: (bb.x0 + bb.x1) / 2, y: (bb.y0 + bb.y1) / 2, r: Math.max(bb.x1 - bb.x0, bb.y1 - bb.y0) * 0.62, bb, depth: depthOf(pos.x, pos.y), hero: !!d.primary, covered: false });
    }
    const overlap = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
    // quem a caixa (na frente, em `near`) cobre: marca nos candidatos; com `wins`, diz se cobre alguma janela
    const mark = (box, near) => {
      let any = false;
      for (const w of cands) {
        if (overlap(box, w.bb) && near < w.depth - 12) w.covered = any = true;
      }
      return any;
    };
    // as pedras: girando, as altas do lado da câmera abaixam (toca3d.js, rockThin; na câmera de sempre, nada). Isso e o
    // meio de cada uma na tela, com um raio que a cobre de qualquer lado (a diagonal da base e a altura), só mudam com o
    // giro e o zoom: ficam guardados (`spot`: x, y e raio)
    const T = this.toca;
    const data = T.fadeTex.image.data;
    let changed = false;
    const n = T.rocks.length;
    if (!this._rocksAt || this._rocksAt.of !== T) this._rocksAt = { of: T, yaw: NaN, zoom: NaN, spot: new Float64Array(n * 3), boxes: [], opening: [] };
    const { spot, boxes, opening } = this._rocksAt;
    if (this._rocksAt.yaw !== cam.yaw || this._rocksAt.zoom !== cam.zoom) {
      this._rocksAt.yaw = cam.yaw;
      this._rocksAt.zoom = cam.zoom;
      const TR = T.rect || T.floorRect;
      T.rocks.forEach((r, i) => {
        const o = r.o;
        const tv = Math.round(rockThin(o, cam.yaw, fwd, TR) * 255);
        if (data[i * 4 + 1] !== tv) {
          data[i * 4 + 1] = tv;
          changed = true;
        }
        const hNow = o.h * (1 - tv / 255);
        const c = cam.p({ x: o.x, y: o.y, z: hNow / 2 });
        spot[i * 3] = c.x;
        spot[i * 3 + 1] = c.y;
        spot[i * 3 + 2] = (Math.max(o.rx, o.ry) * 1.15 * 1.42 + hNow) * cam.zoom;
      });
    }
    // (a caixa na tela, pelos 8 cantos, só das que passam perto de alguém)
    for (let i = 0; i < n; i++) {
      boxes[i] = null;
      const cx = spot[i * 3], cy = spot[i * 3 + 1], rs = spot[i * 3 + 2];
      let near = false;
      for (const w of cands) {
        if (cx + rs > w.bb.x0 && cx - rs < w.bb.x1 && cy + rs > w.bb.y0 && cy - rs < w.bb.y1) {
          near = true;
          break;
        }
      }
      if (!near) continue;
      const o = T.rocks[i].o;
      const ext = Math.max(o.rx, o.ry) * 1.15, hNow = o.h * (1 - data[i * 4 + 1] / 255);
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const dx of [-ext, ext]) for (const dy of [-ext, ext]) for (const z of [0, hNow]) {
        const p = cam.p({ x: o.x + dx, y: o.y + dy, z });
        x0 = Math.min(x0, p.x);
        y0 = Math.min(y0, p.y);
        x1 = Math.max(x1, p.x);
        y1 = Math.max(y1, p.y);
      }
      const box = { x0, y0, x1, y1, near: depthOf(o.x, o.y) - ext };
      mark(box, box.near);
      boxes[i] = box;
    }
    // os objetos que ficam transparentes (as estantes)
    const propBox = [];
    const all = this._propBoxes();
    for (let i = 0; i < this.props3d.length; i++) {
      const p = this.props3d[i];
      if (!p.fades) continue;
      const box = all[i];
      const ext = p.d.x0 !== undefined ? Math.max(p.d.x1 - p.d.x0, p.d.y1 - p.d.y0) / 2 : p.d.r || 30;
      const near = depthOf(p.x, p.y) - ext;
      if (cands.length) mark(box, near);
      propBox.push([p, box, near]);
    }
    const wins = pickWindows(cands, MAX_WINDOWS);
    WINDOW.uWinCount.value = wins.length;
    wins.forEach((w, i) => WINDOW.uWin.value[i].set((w.x - cam.viewX) * dpr3, (H - (w.y - cam.viewY)) * dpr3, w.r * dpr3, w.depth));
    const covers = (box, near) => wins.some((w) => overlap(box, w.bb) && near < w.depth - 12);
    // as duas passadas da janela só com as pedras que estão abrindo (o shader separa em 0,02 = 6 de 255); sem nenhuma, no
    // resto do tempo, quatro chamadas a menos
    opening.length = 0;
    for (let i = 0; i < n; i++) {
      const box = boxes[i];
      // (a maior parte: ninguém atrás, e inteira)
      if (!box && T.fades[i] === 0) continue;
      const target = box && covers(box, box.near) ? 1 : 0;
      const f = M.damp(T.fades[i], target, 10, dt);
      T.fades[i] = f < 0.005 ? 0 : f;
      const v = Math.round(T.fades[i] * 255);
      if (data[i * 4] !== v) {
        data[i * 4] = v;
        changed = true;
      }
      if (v >= 6) opening.push(i);
    }
    if (changed) T.fadeTex.needsUpdate = true;
    T.setOpening(opening);
    for (const [p, box, near] of propBox) {
      const target = covers(box, near) ? 1 : 0;
      p.fade = M.damp(p.fade, target, 10, dt);
      if (p.fade < 0.005) p.fade = 0;
    }
  }

  /**
   * O reflexo das luzes da noite na água (view.js): no 3D, só com água na tela. O 2.5D monta as faixas inteiras, apaga o
   * que está na frente delas e só no fim recorta na água, e a água da Toca (o Poço da Luz) fica sempre fora da tela: saía
   * uma tela vazia, a 1 a 1,7 ms por quadro no celular imitado (26/12).
   */
  _drawLightReflections(...args) {
    if (!this.active3d || this._waterInView()) super._drawLightReflections(...args);
  }
  _waterInView() {
    const { viewX, viewY, zoom, yaw, viewW, viewH } = this.cam;
    const key = `${viewX}|${viewY}|${zoom}|${yaw}|${viewW}|${viewH}`;
    const at = this._waterAt;
    if (at && at.world === this.world && at.key === key) return at.on;
    const on = waterOnScreen(PD.agua, this.world, (x, y) => this.toScreen(x / 100, y / 100, 0), viewW, viewH);
    this._waterAt = { world: this.world, key, on };
    return on;
  }

  /** O escuro do 2.5D (o mesmo código: _drawAtmosphere), numa textura que cada material aplica no seu ponto. */
  _updateDark() {
    this._glows = this.literalDark ? this._glowsAll : this._glowsNoFire;
    // (o teto: o buraco do brilho do fogo no 2.5D tem alfa até 0,77)
    LIGHT.uDarkOpen.value = this.literalDark ? 0 : 0.77;
    // (quando não há escuro nenhum o 2.5D sai antes de limpar a camada: limpa aqui para não ficar o escuro velho)
    if (this._atmLayer) this._atmLayer.getContext('2d').clearRect(0, 0, this._atmLayer.width, this._atmLayer.height);
    const stub = this._stubCtx || (this._stubCtx = { save() {}, restore() {}, setTransform() {}, drawImage() {} });
    this._drawAtmosphere(stub);
    // o tom do escuro desta hora: o do escuro da caverna e o da noite, cada um com o seu peso (view.js; luz3d.js, darkTint)
    if (this.atm) LIGHT.uDarkTint.value.fromArray(darkTint(this.atm, TINT));
    const layer = this._atmLayer;
    if (!layer) {
      LIGHT.uDarkOn.value = 0;
      return;
    }
    if (!this.darkTex || this.darkTex.image !== layer) {
      if (this.darkTex) this.darkTex.dispose();
      this.darkTex = new THREE.CanvasTexture(layer);
      this.darkTex.colorSpace = THREE.NoColorSpace;
      this.darkTex.premultiplyAlpha = true;
      this.darkTex.generateMipmaps = false;
      this.darkTex.minFilter = THREE.LinearFilter;
      LIGHT.uDark.value = this.darkTex;
    }
    this.darkTex.needsUpdate = true;
    LIGHT.uDarkOn.value = 1;
  }

  /** O chão do 2.5D por cima do chão pintado: os avisos dos golpes, as sombras e a poeira (como o 2.5D pinta). */
  _updateDecal(actors) {
    const cam = this.cam;
    const Q = 2;
    const w = Math.ceil(cam.viewW / Q), h = Math.ceil(cam.viewH / Q);
    const c = this.decal;
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
      if (this.decalTex) this.decalTex.dispose();
      this.decalTex = new THREE.CanvasTexture(c);
      this.decalTex.colorSpace = THREE.NoColorSpace;
      this.decalTex.premultiplyAlpha = true;
      this.decalTex.generateMipmaps = false;
      this.decalTex.minFilter = THREE.LinearFilter;
      DECAL.uDecal.value = this.decalTex;
    }
    const ctx = this.decalCtx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.setTransform(1 / Q, 0, 0, 1 / Q, -cam.viewX / Q, -cam.viewY / Q);
    if (this.warnings && this.warnings.length) this._drawWarnings(ctx);
    const fire = this.fire;
    for (const d of actors) {
      if (!d.seen || !d.drawShadow) continue;
      // perto do fogo, a sombra do sol clareia (lá vale a sombra do fogo; a mesma conta da máscara do chão, toca3d.js)
      let k = 1;
      if (fire && d.fp) {
        const x = (d.fp.x0 + d.fp.x1) / 2, y = (d.fp.y0 + d.fp.y1) / 2;
        k = 1 - 0.5 * M.smoothstep(0.27, 0.82, LIGHT.uFireK.value * fireFall(Math.hypot(x - fire.x, y - fire.z)));
      }
      ctx.globalAlpha = k;
      d.drawShadow(ctx);
      ctx.globalAlpha = 1;
    }
    // a poeira de quem corre, rola e cai do pulo: junto das sombras, antes de tudo o que está em pé (world.js, draw)
    for (const p of this.world.particles) if (p.kind === 'poeira') this.world._drawParticle(ctx, p);
    this.decalTex.needsUpdate = true;
    DECAL.uDecalOn.value = 1;
  }

  /** Quanto cada parte custa (ms, média suave). */
  _noteTiming(t) {
    const T = this.timing;
    const k = 0.1;
    const names = ['bonecos', 'quadros', 'camadas', 'desenho3d', 'porCima'];
    names.forEach((n, i) => (T[n] += (t[i + 1] - t[i] - T[n]) * k));
    T.total = t[t.length - 1] - t[0];
    if (this.broken || !this.active3d) return;
    const now = t[t.length - 1];
    if (this.showTiming && (this._timingShown || 0) + 500 < now) {
      this._timingShown = now;
      const sum = names.reduce((s, n) => s + T[n], 0);
      const cuca = this.bichos && this.bichos.size ? ` · Cuca ${T.cuca.toFixed(1)}` : '';
      this.badgeLabel.textContent = `3D ${this.auto.level} dpr ${this.dpr3} · ${sum.toFixed(1)} ms (bonecos ${T.bonecos.toFixed(1)}${cuca} · 3D ${T.desenho3d.toFixed(1)})`;
    }
  }

  /**
   * Monta os bonecos 3D de quem está na tela (o Birim de cada jogador), na pose deste quadro. Com `deadline` (a
   * preparação), só os cascos, aos poucos: a pose da 1ª vez fica guardada e cada vez faz os que faltam até o prazo
   * (sempre ao menos um, no 1º boneco que precisa), sem encaixar nem juntar — o 1º quadro 3D faz isso, na pose dele.
   * Devolve se todos ficaram prontos.
   */
  _updateFigures(deadline = Infinity) {
    const prep = deadline !== Infinity;
    let complete = true;
    // (na preparação: ainda ninguém fez casco desta vez; o primeiro que precisa faz ao menos um, e a preparação sempre
    // anda — a 3ª revisão, 23/12, achou que refazer a pose a cada vez podia nunca acabar num celular lento, andando)
    let force = true;
    const zoom = this.cam.zoom;
    const inkW = (Math.min(3.6, Math.max(1.6, 1.2 * zoom)) / zoom) * 0.55;
    const live = new Set();
    // quem está fora da tela não é montado (o 2.5D também não pinta quem está fora: 22/11): o boneco some e é refeito
    // quando volta. A mesma caixa e a mesma folga do corte do 2.5D, então os dois concordam
    const seen = this._onScreen();
    for (const a of this.actors.values()) {
      if (!isFigure(a)) continue;
      live.add(a.id);
      let f = this.figures.get(a.id);
      if (a.renderer && !seen(a.renderer.bounds(a.rig))) {
        if (f) {
          f.group.visible = false;
          f.box = null;
          f.sig = null;
        }
        continue;
      }
      // (na preparação, quem já está montado espera o 1º quadro 3D)
      if (prep && f && f.built) continue;
      if (prep && !force && performance.now() > deadline) {
        complete = false;
        continue;
      }
      if (!f) {
        const R = new PD.CharacterRenderer(this.cam);
        R.__capturing = true;
        const fig = new Figure3D(this.figMats);
        const head = new HeadExtras3D(this.light, BIRIM);
        const group = new THREE.Group();
        group.add(fig.group, head.group);
        // (desenhados logo depois das pedras: o chão atrás deles não é pintado à toa; toca3d.js, ORDER)
        group.traverse((o) => {
          if (o.isMesh) o.renderOrder = ORDER.figures;
        });
        this.scene.add(group);
        f = { R, fig, head, group, ctx: fakeCtx() };
        this.figures.set(a.id, f);
        this.figuresMade++;
      }
      f.group.visible = true;
      const ch = a.ch;
      const app = a.appearance || (PD.classes.playerAppearance || PD.classes.appearanceOf)(ch);
      if (prep) {
        // (a pose da 1ª vez, guardada: o que já tem casco das mesmas bolas conta como pronto, andando ou não)
        if (!f.prepParts) f.prepParts = partsOf(f.R.prepare(f.ctx, a.rig, ch.look, ch.equipped, app), f.boxRaw || (f.boxRaw = {}));
        const done = f.fig.buildSome(f.prepParts, zoom * (this.dpr3 || 1), deadline, force);
        if (f.fig.made > 0) force = false;
        if (done) {
          f.built = true;
          f.prepParts = null;
        } else complete = false;
        continue;
      }
      // parado (a pose não mudou mais que ¼ de pixel desde a última montagem, como o cache do 2.5D): nada a refazer. (O
      // giro e o zoom contam de 0,01 em 0,01: o boneco é o mesmo de qualquer lado, só a caixa dele na tela muda)
      const sig = rigNumbers(a.rig), wear = wearing(ch, app);
      sig.push(Math.round(this.cam.yaw * 100) * 1000, Math.round(zoom * 100) * 1000);
      if (!same(f.wear, wear) || !near(f.sig, sig, 0.25 / Math.max(0.05, zoom))) {
        const tp = performance.now();
        const items = f.R.prepare(f.ctx, a.rig, ch.look, ch.equipped, app);
        const box = f.boxRaw || (f.boxRaw = {});
        const parts = partsOf(items, box);
        const m = 9 * zoom + 4;
        f.box = box.x1 > box.x0 ? { x0: box.x0 - m, y0: box.y0 - m, x1: box.x1 + m, y1: box.y1 + m } : null;
        const tf = performance.now();
        f.fig.setInkWidth(inkW);
        f.fig.update(parts, zoom * (this.dpr3 || 1));
        f.sig = sig;
        f.wear = wear;
        f.built = true;
        f.prepParts = null;
        const te = performance.now();
        this.timing.prepare += (tf - tp - this.timing.prepare) * 0.1;
        this.timing.encaixe += (te - tf - this.timing.encaixe) * 0.1;
      }
      // a cabeça (boné, óculos, olhos): todo quadro, porque o piscar e o olhar mudam com o boneco parado (o rosto é
      // achado num raio sobre o casco da cabeça, de novo quando esse casco muda)
      const isBirim = !!(app && app.id === 'birim' && BIRIM);
      f.head.group.visible = isBirim;
      if (isBirim) {
        f.head.setInkWidth(inkW * 0.9);
        f.head.update(headBase(a.rig, app.modelo), f.fig.meshOf('cabeca|cabeca|0'), app.modelo, ch.look || {});
      }
    }
    for (const [id, f] of this.figures) {
      if (live.has(id)) continue;
      this._disposeFigure(f);
      this.figures.delete(id);
    }
    return complete;
  }

  /**
   * O desenho 2.5D de cada um; o do bicho 3D com a colher na mão da câmera de sempre (a mesma da malha: gravacao3d.js,
   * withRestSide), também no que vai por cima (o contorno dos Olhos de Gavião) e nas sombras (no chão e no fogo). A
   * revisão de 23/12 achou, girando, o contorno e as sombras com a colher na outra mão.
   */
  _actorDrawable(a) {
    if (this.active3d && this._isBicho3d(a)) return withRestSide(PD, a.creature, () => super._actorDrawable(a));
    return super._actorDrawable(a);
  }

  /** O bicho vira 3D? (a Cuca, sem `?cuca=cartaz`, e só enquanto a gravação do desenho dela não deu erro) */
  _isBicho3d(a) {
    return !!this.bichos && !this.cucaCartaz && !!a && !!a.creature && BICHOS_3D.has(a.type) && !a.__bicho3dFail;
  }

  /**
   * Os bichos 3D na pose deste quadro: o desenho do 2.5D de cada um gravado (gravacao3d.js) e montado numa malha só
   * (bicho3d.js), na ordem da pintura dele (pintura3d.js). Quem está fora da tela não é montado (como o boneco: some e
   * volta). Se a gravação der erro, o bicho volta para o quadro do 2.5D (avisado uma vez no console) e o resto do 3D
   * segue.
   *
   * Quem some ou aparece (transparente) mistura com o que já está pintado e escreve a profundidade: o que está atrás dele
   * tem de vir antes. Os outros bichos vêm do mais longe para o mais perto; a fumaça de virar e as luzes de trás, em
   * ORDER.under (`_behind`, para o _updateBoards).
   */
  _updateBichos(actors) {
    const behind = (this._behind = { any: false, light: false });
    if (!this.bichos || !this.scene) return;
    const t0 = performance.now();
    const live = new Set(), shown = [], t = this.cam.toCamera;
    for (const d of actors) {
      const a = d.actor;
      if (!a || !this._isBicho3d(a)) continue;
      live.add(a.id);
      let b = this.bichos.get(a.id);
      const c = a.creature;
      const alpha = creatureAlpha(c);
      if (!d.seen || alpha < 0.02) {
        if (b) b.group.visible = false;
        continue;
      }
      if (!b) b = this._addBicho(a.id);
      try {
        b.setFade(alpha);
        // (o desenho gravado do ângulo e no zoom da câmera do jogo: os detalhes que o 2.5D mostraria daqui; o que fica dentro
        // da boca do caldeirão, por cima do quadro dele: a colher mexendo o caldo, como no 2.5D. O quadro gravado de antes é
        // reaproveitado: ninguém mais olha para ele)
        b.frame = captureCreature(PD, c, this.cam.toCamera, b.frame, this.cam.zoom);
        if (b.frame.miss) throw new Error(`a gravação não entendeu ${b.frame.miss} coisa(s) do desenho`);
        b.update(b.frame, this._cauldronPull(c));
        b.group.visible = true;
        b.toward = c.pos.x * t.x + c.pos.y * t.y;
        shown.push(b);
        if (alpha < 1) {
          behind.any = true;
          behind.light = behind.light || this._lightBehind(d, actors);
        }
      } catch (error) {
        // (o desenho do 2.5D mudou de um jeito que a gravação não entende: esse bicho volta para o quadro)
        a.__bicho3dFail = true;
        console.warn('[teste 3D] a Cuca 3D não montou; ela volta para o quadro do 2.5D', error);
        this._disposeBicho(b);
        this.bichos.delete(a.id);
      }
    }
    for (const [id, b] of this.bichos) {
      if (live.has(id)) continue;
      this._disposeBicho(b);
      this.bichos.delete(id);
    }
    // (a cor e o fundo de cada um antes do próximo: na mesma ordem, as duas pinturas se misturavam)
    shown.sort((p, q) => p.toward - q.toward).forEach((b, i) => b.setOrder(ORDER.bichos + 0.02 * i));
    if (shown.length) this.timing.cuca += (performance.now() - t0 - this.timing.cuca) * 0.1;
  }

  /** Um bicho 3D novo na cena, escondido até ser montado inteiro. */
  _addBicho(id) {
    const b = new Bicho3D(this.paintMats);
    b.group.visible = false;
    b.setOrder(ORDER.bichos);
    this.scene.add(b.group);
    this.bichos.set(id, b);
    return b;
  }

  /**
   * Uma camada de luz (os efeitos de um jogador: subir de nível, beber) atrás do bicho `d`, no mesmo lugar da tela? Vale
   * enquanto ele some ou aparece: aí as camadas vão antes dele, e elas aparecem através dele. (As que estão na frente
   * dele vão junto: numa luta de vários, por 0,3 s, a luz de um fica atrás dela.)
   */
  _lightBehind(d, actors) {
    const t = this.cam.toCamera, toward = (p) => p.x * t.x + p.y * t.y, here = toward(d.actor.creature.pos), bb = d.bounds;
    for (const o of actors) {
      const a = o.actor;
      if (!a || !a.ch || a.creature || !(a.levelFx || a.consumeFx) || !o.seen) continue;
      if (toward(a.ch.pos) >= here) continue;
      const box = bb && this._fxBox(a, o.bounds);
      if (!box || (box.x0 < bb.x1 && box.x1 > bb.x0 && box.y0 < bb.y1 && box.y1 > bb.y0)) return true;
    }
    return false;
  }

  /**
   * A boca do caldeirão perto do bicho, para a Cuca 3D ficar por cima do quadro dele onde está dentro da boca
   * (Bicho3D.update). O 2.5D só passa o caldeirão para a bruxa do dia (`cauldron`: ela mexe o caldo); a chefe, que luta em
   * volta dele, usa o mais perto (sem isto, o quadro dele cortava o focinho e a colher dela). O quadro em pé vai
   * BOARD_PUSH.caldeirao cm para a câmera pela linha de visão: na horizontal, × cos do ângulo da câmera; mais 10 cm de folga.
   */
  _cauldronPull(c) {
    const cd = c.cauldron || this._nearProp('caldeirao', c.pos, CAULDRON_NEAR);
    if (!cd || !Number.isFinite(cd.x) || !Number.isFinite(cd.y)) return null;
    return { x: cd.x, y: cd.y, r: Number.isFinite(cd.r) ? cd.r : 70, rim: CAULDRON_RIM, front: (BOARD_PUSH.caldeirao || 0) * this.cam.cosP + 10 };
  }

  /** Os materiais dos bonecos e dos bichos 3D (para compilar e aquecer antes da porta). */
  _figureMats() {
    return [this.figMats.toon, this.figMats.ink, this.paintMats.color, this.paintMats.depth];
  }

  _disposeBicho(b) {
    if (b.group.parent) b.group.parent.remove(b.group);
    b.dispose();
  }

  _bichoStats() {
    if (!this.bichos) return { n: 0, tris: 0, cascos: 0 };
    let tris = 0, cascos = 0, n = 0;
    for (const b of this.bichos.values()) {
      if (!b.group.visible) continue;
      n++;
      tris += b.tris;
      cascos += b.rebuilds;
    }
    return { n, tris, cascos, ms: this.timing.cuca };
  }

  /** Os números do 3D agora (para os testes e o medidor): ligado, nível, densidade, chamadas, triângulos, tempos. */
  stats3d() {
    const info = this.gl ? this.gl.info : null;
    return {
      ativo: this.active3d,
      pronto: !!this._ready,
      naToca: this.inToca,
      nivel: this.auto.level,
      fixo: this.auto.fixed,
      dpr: this.dpr3,
      msaa: this.msaa,
      calls: info ? info.render.calls : 0,
      tris: info ? info.render.triangles : 0,
      programs: info && info.programs ? info.programs.length : 0,
      texturas: info ? info.memory.textures : 0,
      texturasMB: this._textureMB(),
      cubos: this.cubes,
      janelas: WINDOW.uWinCount.value,
      sombras: LIGHT.uGrpN.value,
      bolas: this.timing.bolas || 0,
      bichos: this._bichoStats(),
      yaw: this.cam.yaw,
      ms: { ...this.timing },
    };
  }

  /**
   * A memória das texturas da cena (MB, conta aproximada: 4 bytes por ponto, mais um terço com os mipmaps, 6 faces no
   * cubo da sombra do fogo). O alvo no celular é até 32 MB.
   */
  _textureMB() {
    if (!this.scene) return 0;
    const seen = new Set();
    let bytes = 0;
    const add = (t) => {
      if (!t || !t.isTexture || seen.has(t)) return;
      seen.add(t);
      const img = t.image;
      // (a tela solta depois de subir guarda o tamanho: _upload)
      const sz = t.userData && t.userData.size;
      const w = (sz && sz.w) || (img && (img.width || (img[0] && img[0].width))) || 0;
      const h = (sz && sz.h) || (img && (img.height || (img[0] && img[0].height))) || 0;
      bytes += w * h * 4 * (t.isCubeTexture || (t.isRenderTargetTexture && t.image && t.image.depth === 6) ? 6 : 1) * (t.generateMipmaps ? 4 / 3 : 1);
    };
    this.scene.traverse((o) => {
      const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      for (const m of mats) for (const u of Object.values(m.uniforms || {})) add(u && u.value);
    });
    return Math.round((bytes / 1048576) * 10) / 10;
  }

  /** Solta um boneco: o corpo e a cabeça. */
  _disposeFigure(f) {
    if (f.group.parent) f.group.parent.remove(f.group);
    f.fig.dispose();
    f.head.dispose();
  }

  /**
   * Solta a parte 3D: o selo, as teclas e o resto (_release3d). Também serve pela metade (o construtor que falhou), por
   * isso confere o que já existe.
   */
  _dispose3d() {
    if (this._onKey) window.removeEventListener('keydown', this._onKey);
    this._onKey = null;
    if (this.badge) this.badge.remove();
    this.badge = null;
    this._release3d();
    if (PD.view3d === this) PD.view3d = null;
  }

  /**
   * Solta da memória o que é do WebGL: os bonecos, os quadros, o palco, as texturas e a tela. O selo e as teclas ficam (o
   * erro, depois de _fail, segue avisado no selo). Pode ser chamado mais de uma vez: cada coisa sai uma vez só.
   */
  _release3d() {
    if (this._released) return;
    this._released = true;
    if (this._steps) this._steps.length = 0;
    if (this._heavyQ) this._heavyQ.length = 0;
    if (this._idle) this._endWarmup();
    if (this.figures) {
      for (const f of this.figures.values()) this._disposeFigure(f);
      this.figures.clear();
    }
    if (this.bichos) {
      for (const b of this.bichos.values()) this._disposeBicho(b);
      this.bichos.clear();
    }
    if (this.boards) this.boards.dispose();
    if (this.staticBoards) this.staticBoards.dispose();
    if (this.overlayBoards) this.overlayBoards.dispose();
    this._warmDone();
    if (this._warmMats) for (const m of this._warmMats) m.dispose();
    if (this._warmHead) this._warmHead.dispose();
    this._warmHead = null;
    if (this.toca) this.toca.dispose();
    if (this.figMats) for (const m of this._figureMats()) m.dispose();
    if (this.shadowRT) this.shadowRT.dispose();
    if (this.darkTex) this.darkTex.dispose();
    if (this.decalTex) this.decalTex.dispose();
    LIGHT.uFireShadow.value = null;
    LIGHT.uFireShadowOn.value = 0;
    LIGHT.uGrpN.value = 0;
    LIGHT.uDark.value = null;
    LIGHT.uDarkOn.value = 0;
    LIGHT.uFireK.value = 0;
    DECAL.uDecal.value = null;
    DECAL.uDecalOn.value = 0;
    WINDOW.uFades.value = null;
    WINDOW.uWinCount.value = 0;
    if (this.glCanvas && this._onLost) this.glCanvas.removeEventListener('webglcontextlost', this._onLost);
    if (this.gl) {
      this.gl.dispose();
      // (a tela já perdida não perde de novo)
      if (!this.gl.getContext().isContextLost()) this.gl.forceContextLoss();
    }
    if (this.glCanvas) {
      // (a tela que o navegador devolver depois de perdida volta com 1×1: o three pediu a volta dela)
      this.glCanvas.width = this.glCanvas.height = 1;
      this.glCanvas.remove();
    }
    this.gl = this.glCanvas = this.scene = this.toca = this.boards = this.staticBoards = this.overlayBoards = this.figMats = this.paintMats = null;
    this.shadowRT = this.darkTex = this.decalTex = null;
    this.props3d = [];
    this._rocksAt = this._boxesAt = null;
  }

  destroy() {
    super.destroy();
    this._dispose3d();
  }
}

PD.View3D = View3D;
