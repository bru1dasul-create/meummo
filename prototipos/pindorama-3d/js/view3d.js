// O desenho 3D do teste ([arte], 17/12; o dono: "pode seguir, a arte faz tudo" e "Incluir câmera girando").
//
// A PD.View3D HERDA a PD.View do 2.5D (prototipos/pindorama-25d/js/view.js) e troca só a pintura: andar, esqueleto,
// animações, a Cuca virando, o caldeirão, nomes, balões, o escuro... tudo continua o mesmo código. O Birim (e cada
// jogador) é montado em 3D (Three.js) numa tela WebGL fora da página, na pose do quadro, e entra de dois jeitos:
//   - na câmera de sempre: a Toca é a pintura do 2.5D e cada boneco 3D é copiado para a tela no lugar do desenho dele,
//     na mesma ordem (quem está atrás do caldeirão fica atrás dele). Só o boneco muda: a comparação da parada 1;
//   - girando a câmera: tudo em 3D, com a Toca ainda em blocos (a Toca de verdade em 3D é a etapa 2). Por cima, como no
//     2.5D: os bichos e os NPCs (ainda pintados pelo 2.5D), o escuro, a chuva, os nomes e os balões.
// A câmera é a mesma do 2.5D (camera3d.js), e dá para girar em volta do herói (os botões do selo "Teste 3D" ou as
// teclas [ e ]). Botão "2.5D" mostra o desenho de sempre no mesmo lugar, para comparar. Se o 3D não abrir, der erro, não
// compilar no aparelho ou perder a tela (celular trocando de app), volta sozinho para o 2.5D.
import * as THREE from 'three';
import { FIG_LAYER, Figure3D, HeadExtras3D, lightOf, toThree, toonMaterial } from './figura3d.js';
import { installYaw, nearestAngle, syncCamera } from './camera3d.js';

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
const FLOOR_TILE = 400; // a textura do chão se repete a cada 4 m
const ROCK = { base: '#6d6259', shade: '#4a413b', light: '#8a7e72' };
const BOX = { base: '#5d544c', shade: '#3f3832', light: '#7a6f64' };

/**
 * O chão da Toca na etapa 1: o mesmo tom do chão pintado do 2.5D (PAINT.caverna do chao.js: terra escura batida, manchas
 * e pedrinhas chatas), numa textura de 4 m que se repete. O chão bonito de verdade (o mesmo desenho do 2.5D) é da etapa 2.
 */
function caveFloorTexture() {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const x = c.getContext('2d');
  let seed = 20251217;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  x.fillStyle = '#2c2926';
  x.fillRect(0, 0, S, S);
  // tudo que passa da borda volta do outro lado (a emenda das repetições não aparece)
  const wrap = (fn, px, py, r) => {
    for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) if (px + dx > -r && px + dx < S + r && py + dy > -r && py + dy < S + r) fn(px + dx, py + dy);
  };
  const blob = (rgb, a, n, r0, r1) => {
    for (let i = 0; i < n; i++) {
      const px = rnd() * S, py = rnd() * S, r = r0 + rnd() * (r1 - r0);
      wrap((qx, qy) => {
        const g = x.createRadialGradient(qx, qy, 0, qx, qy, r);
        g.addColorStop(0, `rgba(${rgb}, ${a})`);
        g.addColorStop(1, `rgba(${rgb}, 0)`);
        x.fillStyle = g;
        x.fillRect(qx - r, qy - r, 2 * r, 2 * r);
      }, px, py, r);
    }
  };
  blob('8, 7, 6', 0.42, 14, 40, 110); // as manchas escuras
  blob('92, 84, 74', 0.16, 12, 30, 90); // e as mais claras
  blob('22, 19, 16', 0.25, 90, 4, 14); // o grão
  // as pedrinhas chatas (de cima: redondas; a câmera achata como no 2.5D), de bordas macias
  const pebbles = ['rgba(74, 68, 61, 0.75)', 'rgba(58, 53, 48, 0.8)', 'rgba(98, 92, 84, 0.6)', 'rgba(34, 30, 27, 0.7)'];
  for (let i = 0; i < 70; i++) {
    const px = rnd() * S, py = rnd() * S, r = 2.5 + rnd() * 7, k = 0.55 + rnd() * 0.4, rot = rnd() * Math.PI;
    const color = rnd() < 0.08 ? 'rgba(150, 144, 134, 0.7)' : pebbles[Math.floor(rnd() * pebbles.length)];
    wrap((qx, qy) => {
      x.fillStyle = color;
      x.beginPath();
      x.ellipse(qx, qy, r, r * k, rot, 0, Math.PI * 2);
      x.fill();
    }, px, py, r);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

class View3D extends PD.View {
  constructor(container, tmj, opts = {}) {
    super(container, tmj, opts);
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

  /** A parte 3D da view: a câmera que gira, a tela WebGL, o palco, o selo e as teclas. */
  _setup3d() {
    installYaw(this.cam);
    this.yawGoal = 0;
    this.mode3d = true;
    this.broken = false;
    this.light = lightOf(this.cam);
    const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
    this.maxDpr3 = coarse ? 1.5 : 2;
    // a tela 3D fica fora da página: a imagem dela vai para a tela 2D da view a cada quadro
    this.glCanvas = document.createElement('canvas');
    // (com transparência: na câmera de sempre só os bonecos são desenhados nela, e cada um é copiado para a tela da view)
    this.gl = new THREE.WebGLRenderer({ canvas: this.glCanvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.gl.outputColorSpace = THREE.SRGBColorSpace;
    this.gl.localClippingEnabled = true;
    // um desenho que não compila neste aparelho (a placa de vídeo do celular): volta para o 2.5D (sem isto o boneco sumia)
    this.gl.debug.onShaderError = (gl, program, vs, fs) => {
      const log = [gl.getProgramInfoLog(program), gl.getShaderInfoLog(vs), gl.getShaderInfoLog(fs)].filter(Boolean).join('\n');
      this._fail('o desenho 3D não compilou neste aparelho', log);
    };
    this.clearColor = new THREE.Color(this.background || '#16241a');
    this.dpr3 = 1;
    this._onLost = (e) => {
      e.preventDefault();
      this._fail('a tela 3D foi perdida');
    };
    this.glCanvas.addEventListener('webglcontextlost', this._onLost);
    this.scene = new THREE.Scene();
    this.camera3 = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 9000);
    // girando, quem fica atrás de uma pedra aparece como um vulto escuro através dela (senão o herói some)
    this.ghostMat = new THREE.MeshBasicMaterial({ color: 0x2a1d17, transparent: true, opacity: 0.5, depthFunc: THREE.GreaterDepth, depthWrite: false });
    this._buildStage();
    this.figures = new Map(); // id → { fig, head, shadow, R }
    /** O custo de cada parte do quadro (ms); com ?fps no endereço, aparece no selo. */
    this.timing = { bonecos: 0, desenho3d: 0, porCima: 0, prepare: 0, encaixe: 0 };
    this.showTiming = typeof location !== 'undefined' && /[?&#]fps/.test(`${location.search}${location.hash}`);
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

  // ------------------------------------------------------------ o palco da etapa 1: chão e a Toca em blocos
  _buildStage() {
    const map = this.map;
    const stage = new THREE.Group();
    // o chão: um plano do tamanho do mapa (e um pouco além: a câmera vê a borda), com a textura da terra da Toca
    const PAD = 1200;
    const tex = caveFloorTexture();
    tex.repeat.set((map.w + 2 * PAD) / FLOOR_TILE, (map.h + 2 * PAD) / FLOOR_TILE);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(map.w + 2 * PAD, map.h + 2 * PAD), new THREE.MeshBasicMaterial({ map: tex }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(map.w / 2, 0, map.h / 2);
    stage.add(floor);
    // as pedras da parede (raio e altura do mapa): prismas de 8 lados, juntos numa peça só
    const rocks = map.props.filter((p) => p.kind === 'rocha');
    if (rocks.length) {
      const geo = new THREE.CylinderGeometry(1, 1.12, 1, 8, 1);
      const mesh = new THREE.InstancedMesh(geo, toonMaterial(this.light, ROCK), rocks.length);
      const m = new THREE.Matrix4();
      rocks.forEach((r, i) => {
        m.compose(new THREE.Vector3(r.x, r.h / 2, r.y), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (i * 0.7) % 1), new THREE.Vector3(r.r, r.h, r.r));
        mesh.setMatrixAt(i, m);
      });
      stage.add(mesh);
    }
    // as caixas de colisão que não são pedra (o caldeirão, as estantes, os barris...): caixas de 1 m
    const boxes = (map.colliders || []).filter((c) => c.type === 'box' && !rocks.some((r) => r.x > c.x0 && r.x < c.x1 && r.y > c.y0 && r.y < c.y1));
    if (boxes.length) {
      const geo = new THREE.BoxGeometry(1, 1, 1);
      const mesh = new THREE.InstancedMesh(geo, toonMaterial(this.light, BOX), boxes.length);
      const m = new THREE.Matrix4();
      boxes.forEach((b, i) => {
        const w = b.x1 - b.x0, d = b.y1 - b.y0, h = 100;
        m.compose(new THREE.Vector3((b.x0 + b.x1) / 2, h / 2, (b.y0 + b.y1) / 2), new THREE.Quaternion(), new THREE.Vector3(w, h, d));
        mesh.setMatrixAt(i, m);
      });
      stage.add(mesh);
    }
    this.scene.add(stage);
    this.stage = stage;
  }

  // ------------------------------------------------------------ o selo "Teste 3D" e o girar
  _badge() {
    const el = document.createElement('div');
    el.className = 'teste3d-selo';
    el.style.cssText =
      'position:fixed;top:calc(8px + env(safe-area-inset-top));left:50%;transform:translateX(-50%);z-index:40;display:flex;' +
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
    el.append(label, btn('↺', 'Girar a câmera (tecla [)', () => this.turn(-1)), btn('↻', 'Girar a câmera (tecla ])', () => this.turn(1)), btn('⟲', 'Câmera de sempre (tecla \\)', () => this.turn(0)), this.modeBtn);
    // o toque no selo não vira "andar até" no jogo
    for (const ev of ['pointerdown', 'pointerup', 'touchstart', 'mousedown', 'wheel']) el.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
    document.body.append(el);
    this.badge = el;
    this.badgeLabel = label;
  }

  /** Gira a câmera: -1 (anti-horário), 1 (horário), 0 (volta ao ângulo de sempre). */
  turn(dir) {
    if (!this.mode3d || this.broken) return;
    this.yawGoal = dir === 0 ? nearestAngle(this.cam.yaw, 0) : this.yawGoal + dir * STEP;
  }

  /** 3D ou o 2.5D de sempre (o 2.5D só existe na câmera de sempre: a câmera volta para ele). */
  setMode(on3d) {
    this.mode3d = on3d && !this.broken;
    if (!this.mode3d) {
      this.yawGoal = nearestAngle(this.cam.yaw, 0);
      this.cam.setYaw(0);
      this.yawGoal = 0;
      if (this.world && this.world.invalidate) this.world.invalidate();
    }
    this.modeBtn.textContent = this.mode3d ? '2.5D' : '3D';
    this.badgeLabel.textContent = this.broken ? 'Teste 3D (erro: 2.5D)' : this.mode3d ? 'Teste 3D' : 'Teste 3D: vendo o 2.5D';
    // (com erro, os botões não fazem mais nada: o selo fica só com o aviso)
    if (this.broken) for (const b of this.badge.querySelectorAll('button')) b.style.display = 'none';
  }

  _fail(why, error) {
    if (this.broken) return;
    this.broken = true;
    console.error(`teste 3D: ${why}; volta para o 2.5D`, error || '');
    this.cam.setYaw(0);
    this.yawGoal = 0;
    this.setMode(false);
  }

  // ------------------------------------------------------------ um quadro
  frame(now) {
    const t = now ?? performance.now();
    const dt = this.last ? Math.min(0.05, Math.max(0, (t - this.last) / 1000)) : 1 / 60;
    if (this.mode3d && !this.broken && Math.abs(this.cam.yaw - this.yawGoal) > 1e-4) {
      // gira com suavidade (uns 0,35 s por toque)
      const k = 1 - Math.exp(-dt * 9);
      let y = this.cam.yaw + (this.yawGoal - this.cam.yaw) * k;
      if (Math.abs(this.yawGoal - y) < 1e-3) y = this.yawGoal;
      // (deu a volta inteira: é a câmera de sempre de novo, com a Toca pintada)
      if (y === this.yawGoal && Math.abs(Math.atan2(Math.sin(y), Math.cos(y))) < 1e-6) y = this.yawGoal = 0;
      this.cam.setYaw(y);
    }
    super.frame(now);
  }

  /** A câmera de sempre, sem giro (nem girando): a Toca é a pintura do 2.5D. */
  _flat() {
    return this.cam.yaw === 0 && this.yawGoal === 0;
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
    if (!this.mode3d || this.broken) return super._draw();
    try {
      if (this._flat()) this._drawOverPainted();
      else this._draw3d();
    } catch (error) {
      this._overPainted = false;
      this._fail('erro no desenho 3D', error);
      super._draw();
    }
  }

  /** Desenha a cena 3D na tela WebGL: `full` = com o chão, a Toca em blocos e as sombras; senão só os bonecos. */
  _renderGl(full) {
    const cam = this.cam;
    const W = cam.viewW, H = cam.viewH;
    const dpr3 = Math.min(cam.dpr, this.maxDpr3);
    if (this._glSize !== `${W}x${H}x${dpr3}`) {
      this._glSize = `${W}x${H}x${dpr3}`;
      this.gl.setPixelRatio(dpr3);
      this.gl.setSize(W, H, false);
    }
    this.dpr3 = dpr3;
    const c3 = this.camera3;
    this.gl.setClearColor(this.clearColor, full ? 1 : 0);
    syncCamera(c3, cam, W, H);
    if (full) {
      // 1. o palco (o chão, os blocos e as sombras); 2. o vulto de quem está atrás de um bloco (só onde o bloco está na
      // frente: o teste de profundidade ao contrário); 3. os bonecos por cima (onde aparecem, cobrem o vulto)
      this.gl.setScissorTest(false);
      c3.layers.set(0);
      this.gl.render(this.scene, c3);
      this.gl.autoClear = false;
      c3.layers.set(FIG_LAYER);
      this.scene.overrideMaterial = this.ghostMat;
      this.gl.render(this.scene, c3);
      this.scene.overrideMaterial = null;
      this.gl.render(this.scene, c3);
      this.gl.autoClear = true;
      return;
    }
    c3.layers.set(FIG_LAYER);
    // só os bonecos: limpa e desenha só o retângulo onde eles estão (a tela WebGL inteira é cara no celular; o resto dela
    // não é copiado para a tela da view)
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const f of this.figures.values()) {
      const b = f.box;
      if (!b) continue;
      x0 = Math.min(x0, b.x0 - cam.viewX);
      y0 = Math.min(y0, b.y0 - cam.viewY);
      x1 = Math.max(x1, b.x1 - cam.viewX);
      y1 = Math.max(y1, b.y1 - cam.viewY);
    }
    x0 = Math.max(0, Math.floor(x0));
    y0 = Math.max(0, Math.floor(y0));
    x1 = Math.min(W, Math.ceil(x1));
    y1 = Math.min(H, Math.ceil(y1));
    if (!(x1 > x0 && y1 > y0)) return;
    this.gl.setScissorTest(true);
    this.gl.setScissor(x0, H - y1, x1 - x0, y1 - y0); // (no WebGL o y conta de baixo para cima)
    this.gl.render(this.scene, this.camera3);
    this.gl.setScissorTest(false);
  }

  /**
   * A câmera de sempre: o desenho do 2.5D inteiro (a Toca pintada, as sombras, os bichos, o escuro, os nomes...), com
   * cada boneco 3D copiado no lugar do desenho 2.5D dele (`_actorDrawable`), na mesma vez da ordem de pintura.
   */
  _drawOverPainted() {
    const t0 = performance.now();
    this._updateFigures();
    const t1 = performance.now();
    this._renderGl(false);
    // (o aparelho falhou no meio deste desenho — o shader não compilou: este quadro já sai do 2.5D, sem boneco vazio)
    if (this.broken) return super._draw();
    const t2 = performance.now();
    this._overPainted = true;
    try {
      super._draw();
    } finally {
      this._overPainted = false;
    }
    this._noteTiming(t0, t1, t2, performance.now());
  }

  /** No desenho do 2.5D, o boneco de cada jogador vira a cópia do boneco 3D dele (a sombra e o resto ficam do 2.5D). */
  _actorDrawable(a) {
    const d = super._actorDrawable(a);
    if (!this._overPainted || !d || a.creature) return d;
    const f = this.figures.get(a.id);
    if (!f || !f.box) return d;
    const alpha = this._conversationAlpha(a);
    d.draw = (c) => {
      if (alpha < 0.02) return;
      c.save();
      if (alpha <= 0.98) c.globalAlpha *= alpha;
      this._blit(c, f.box);
      c.restore();
    };
    return d;
  }

  /** Copia da tela WebGL o pedaço `b` (em px de tela do mundo, os do cam.p) para o mesmo lugar da tela da view. */
  _blit(c, b) {
    const cam = this.cam, k = this.dpr3;
    const cw = this.glCanvas.width, chh = this.glCanvas.height;
    const sx = (b.x0 - cam.viewX) * k, sy = (b.y0 - cam.viewY) * k;
    const x0 = Math.max(0, Math.floor(sx)), y0 = Math.max(0, Math.floor(sy));
    const x1 = Math.min(cw, Math.ceil(sx + (b.x1 - b.x0) * k)), y1 = Math.min(chh, Math.ceil(sy + (b.y1 - b.y0) * k));
    if (!(x1 > x0 && y1 > y0)) return;
    c.drawImage(this.glCanvas, x0, y0, x1 - x0, y1 - y0, cam.viewX + x0 / k, cam.viewY + y0 / k, (x1 - x0) / k, (y1 - y0) / k);
  }

  /** Girando: tudo em 3D (a Toca em blocos) e, por cima, o que o 2.5D pinta solto (bichos, escuro, nomes, balões). */
  _draw3d() {
    const cam = this.cam;
    const ctx = this.ctx;
    const dpr = cam.dpr;
    const t0 = performance.now();
    this._updateFigures();
    const t1 = performance.now();
    this._renderGl(true);
    if (this.broken) {
      // (falhou no meio do desenho: a câmera já voltou para a de sempre; refaz o enquadramento e o quadro sai do 2.5D)
      cam.follow(cam.target);
      return super._draw();
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.glCanvas, 0, 0, this.canvas.width, this.canvas.height);
    const t2 = performance.now();
    // ---- por cima, como no 2.5D (com a câmera do mundo)
    ctx.setTransform(dpr, 0, 0, dpr, -cam.viewX * dpr, -cam.viewY * dpr);
    if (this.warnings && this.warnings.length) this._drawWarnings(ctx);
    // os bichos e NPCs: ainda pintados pelo 2.5D (do mais longe para o mais perto)
    const seen = this._onScreen();
    const painted = [...this.actors.values()]
      .filter((a) => a.creature)
      .map((a) => ({ a, d: this._actorDrawable(a), depth: cam.depth({ x: a.creature.pos.x, y: a.creature.pos.y, z: 0 }) }))
      .filter((o) => o.d && (!o.d.bounds || seen(o.d.bounds)))
      .sort((p, q) => p.depth - q.depth);
    for (const o of painted) if (o.d.drawShadow) o.d.drawShadow(ctx);
    for (const o of painted) o.d.draw(ctx);
    ctx.setTransform(dpr, 0, 0, dpr, -cam.viewX * dpr, -cam.viewY * dpr);
    this._drawAtmosphere(ctx);
    this._drawRain(ctx);
    this._drawVeilMotes(ctx);
    this._drawNames(ctx);
    this._drawSleep(ctx);
    this._drawSpeech(ctx);
    this._noteTiming(t0, t1, t2, performance.now());
  }

  /** Quanto cada parte custa (ms, média suave): os bonecos (as partes e o encaixe), o 3D e o 2D (a pintura ou o por cima). */
  _noteTiming(t0, t1, t2, t3) {
    const T = this.timing;
    const k = 0.1;
    T.bonecos += (t1 - t0 - T.bonecos) * k;
    T.desenho3d += (t2 - t1 - T.desenho3d) * k;
    T.porCima += (t3 - t2 - T.porCima) * k;
    // (com erro, ou vendo o 2.5D para comparar, o selo já diz o que vale: o erro pode chegar no meio deste quadro)
    if (this.broken || !this.mode3d) return;
    const label = this._flat() ? 'Teste 3D' : 'Teste 3D · Toca em blocos';
    if (this.showTiming && (this._timingShown || 0) + 500 < t3) {
      this._timingShown = t3;
      this.badgeLabel.textContent = `${label} · bonecos ${T.bonecos.toFixed(1)} · 3D ${T.desenho3d.toFixed(1)} · 2D ${T.porCima.toFixed(1)} ms`;
    } else if (!this.showTiming && this.badgeLabel.textContent !== label) this.badgeLabel.textContent = label;
  }

  /** Cada personagem com esqueleto (o Birim de cada jogador) em 3D, na pose deste quadro. */
  _updateFigures() {
    const zoom = this.cam.zoom;
    const inkW = (Math.min(3.6, Math.max(1.6, 1.2 * zoom)) / zoom) * 0.55;
    const live = new Set();
    // quem está fora da tela não é montado (o 2.5D também não pinta quem está fora: 22/11): o boneco some e é refeito
    // quando volta. A mesma caixa e a mesma folga do corte do 2.5D, então os dois concordam
    const seen = this._onScreen();
    for (const a of this.actors.values()) {
      if (a.creature || !a.rig || !a.ch) continue;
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
      if (!f) {
        const R = new PD.CharacterRenderer(this.cam);
        R.__capturing = true;
        const fig = new Figure3D(this.light);
        const head = new HeadExtras3D(this.light, BIRIM);
        const shadow = new THREE.Mesh(new THREE.CircleGeometry(24, 32), new THREE.MeshBasicMaterial({ color: 0x1b100d, transparent: true, opacity: 0.32, depthWrite: false }));
        shadow.rotation.x = -Math.PI / 2;
        shadow.scale.set(1, 0.8, 1);
        const group = new THREE.Group();
        group.add(fig.group, head.group, shadow);
        this.scene.add(group);
        f = { R, fig, head, shadow, group, ctx: fakeCtx() };
        this.figures.set(a.id, f);
      }
      f.group.visible = true;
      const ch = a.ch;
      f.shadow.position.set(ch.pos.x, 0.4 + (ch.groundZ || 0), ch.pos.y);
      const app = a.appearance || (PD.classes.playerAppearance || PD.classes.appearanceOf)(ch);
      // parado (a pose não mudou mais que ¼ de pixel desde a última montagem, como o cache do 2.5D): nada a refazer
      const sig = rigNumbers(a.rig);
      sig.push(this.cam.yaw * 1000, zoom * 1000);
      if (!near(f.sig, sig, 0.25 / Math.max(0.05, zoom))) {
        f.sig = sig;
        const tp = performance.now();
        const items = f.R.prepare(f.ctx, a.rig, ch.look, ch.equipped, app);
        const box = f.boxRaw || (f.boxRaw = {});
        const parts = partsOf(items, box);
        // (a folga: o boné, os óculos e os olhos não são bolas; e o traço de fora)
        const m = 9 * zoom + 4;
        f.box = box.x1 > box.x0 ? { x0: box.x0 - m, y0: box.y0 - m, x1: box.x1 + m, y1: box.y1 + m } : null;
        const tf = performance.now();
        f.fig.setInkWidth(inkW);
        f.fig.update(parts);
        const te = performance.now();
        this.timing.prepare += (tf - tp - this.timing.prepare) * 0.1;
        this.timing.encaixe += (te - tf - this.timing.encaixe) * 0.1;
      }
      // a cabeça (boné, óculos, olhos): todo quadro, porque o piscar e o olhar mudam com o boneco parado
      const isBirim = !!(app && app.id === 'birim' && BIRIM);
      f.head.group.visible = isBirim;
      if (isBirim) {
        const headPiece = f.fig.pieces.get('cabeca|cabeca|0');
        f.head.setInkWidth(inkW * 0.9);
        f.head.update(headBase(a.rig, app.modelo), headPiece ? headPiece.mesh : null, app.modelo, ch.look || {});
      }
    }
    for (const [id, f] of this.figures) {
      if (live.has(id)) continue;
      this._disposeFigure(f);
      this.figures.delete(id);
    }
  }

  /** Solta um boneco: o corpo, a cabeça e a sombra. */
  _disposeFigure(f) {
    if (f.group.parent) f.group.parent.remove(f.group);
    f.fig.dispose();
    f.head.dispose();
    f.shadow.geometry.dispose();
    f.shadow.material.dispose();
  }

  /**
   * Solta a parte 3D: o selo, as teclas, os bonecos, o palco e a tela WebGL. Também serve pela metade (o construtor que
   * falhou), por isso confere o que já existe.
   */
  _dispose3d() {
    if (this._onKey) window.removeEventListener('keydown', this._onKey);
    if (this.badge) this.badge.remove();
    if (this.figures) {
      for (const f of this.figures.values()) this._disposeFigure(f);
      this.figures.clear();
    }
    if (this.scene) {
      this.scene.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material && o.material.map) o.material.map.dispose(); // (a textura do chão)
        if (o.material && o.material.dispose) o.material.dispose();
      });
    }
    if (this.ghostMat) this.ghostMat.dispose();
    if (this.glCanvas && this._onLost) this.glCanvas.removeEventListener('webglcontextlost', this._onLost);
    if (this.gl) {
      this.gl.dispose();
      this.gl.forceContextLoss();
    }
    if (PD.view3d === this) PD.view3d = null;
  }

  destroy() {
    super.destroy();
    this._dispose3d();
  }
}

PD.View3D = View3D;
