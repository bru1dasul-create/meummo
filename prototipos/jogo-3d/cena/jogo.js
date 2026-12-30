// O rascunho jogável do jogo novo em 3D: a rua da Budega, o portão do parque e a clareira da figueira, com o Birim andando,
// a Cuca no caldeirão, a câmera que gira e a medida dos quadros por segundo feita sozinha enquanto a pessoa anda.
// Sem servidor: é só para ver, sentir e medir. Fala com a página por window.aoAvisar(tipo, dados).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import * as E from '/comum/estilo.js';
import { criaHeroi } from '/heroi/heroi.js';
import { montaCidade } from '/cenario/cidade.js';
import { montaMata } from '/cenario/mata.js';

const AREA = { x0: 28, y0: 24, x1: 88, y1: 64 };
const RUN = 4.5, WALK = 2, SHOT = 14; // os números do jogo de verdade (src/shared/constants.ts), em metros por segundo
const HOME = { x: 68.6, z: 57.6, face: 200, yaw: 22 }, CUCA = { x: 37, z: 42.1 }, POT = { x: 37, z: 43.52 };
const q = new URLSearchParams(location.search), num = (k, d) => +(q.get(k) ?? d);
const $ = (id) => document.getElementById(id), clamp = (v, a, b) => Math.min(b, Math.max(a, v)), rad = THREE.MathUtils.degToRad;
const ease = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const turn = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const say = (kind, data) => window.aoAvisar?.(kind, data);
const TOUCH = matchMedia('(pointer: coarse)').matches;

// ------------------------------------------------------------ a qualidade (desce sozinha se o aparelho pedir)
const LEVELS = [
  { name: 'alta', dpr: TOUCH ? 1.5 : 2, shadow: 1024, lamps: 3 },
  { name: 'média', dpr: 1.25, shadow: 1024, lamps: 2 },
  { name: 'baixa', dpr: 1, shadow: 512, lamps: 1 },
  { name: 'mínima', dpr: 0.8, shadow: 0, lamps: 0 },
];
const G = { level: clamp(num('q', window.nivelInicial ?? 0), 0, 3), fixed: q.has('q'), hour: q.get('hora') || 'tarde', yaw: num('yaw', HOME.yaw), pitch: num('pitch', 18), dist: num('dist', 7.6), moving: false, shot: 0, cut: true, people: 0 };
window.jogo = G; G.skin = (t, f) => { birim.fill.tint.value.setRGB(...t); birim.fill.value = f; };

const canvas = $('tela');
const R = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: q.has('foto') });
R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap; R.toneMapping = THREE.NoToneMapping;
const cam = new THREE.PerspectiveCamera(46, 1, 0.15, 160);
// com a página escondida (tela apagada, outro aplicativo) perder o 3D é normal: só espera voltar. À vista, é o aparelho que não aguentou
let lost = false; const fell = () => say('caiu', { quando: Math.round(performance.now()), qualidade: LEVELS[G.level].name });
canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); stopped = lost = true; if (!document.hidden) fell(); });
canvas.addEventListener('webglcontextrestored', () => { lost = false; if (G.busy) return; stopped = false; G.cut = true; reset(); go(); say('voltou'); });
document.addEventListener('visibilitychange', () => { if (lost && !document.hidden) setTimeout(() => { if (lost && !document.hidden) fell(); }, 4000); });

const resize = () => {
  const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
  R.setPixelRatio(Math.min(devicePixelRatio || 1, LEVELS[G.level].dpr)); R.setSize(w, h, false);
  cam.aspect = w / h; cam.fov = w < h ? 60 : 46; cam.updateProjectionMatrix();
};
addEventListener('resize', resize);

// ------------------------------------------------------------ o ar: o verde-azulado da mata em todo lugar (como na arte aprovada); na rua a névoa começa mais longe
const AIR = {
  dia: { cor: 0x6fb3a0, mata: [20, 70], rua: [26, 90], alto: 0x5b9fc4 },
  tarde: { cor: 0x2f7d74, mata: [18, 64], rua: [24, 82], alto: 0x2c3a63 },
  noite: { cor: 0x12303a, mata: [14, 54], rua: [20, 70], alto: 0x0a0f2a },
};
const sky = new THREE.Mesh(new THREE.SphereGeometry(120, 20, 10), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { low: { value: new THREE.Color() }, high: { value: new THREE.Color() } },
  vertexShader: 'varying float vY; void main() { vY = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'varying float vY; uniform vec3 low, high; void main() { gl_FragColor = vec4(mix(low, high, smoothstep(0.02, 0.55, vY)), 1.0); \n #include <colorspace_fragment>\n }',
}));
sky.frustumCulled = false; sky.renderOrder = -10;
const setAir = (x) => { const a = AIR[G.hour], k = ease(46, 62, x); scene.fog.color.set(a.cor); scene.fog.near = a.mata[0] + (a.rua[0] - a.mata[0]) * k; scene.fog.far = a.mata[1] + (a.rua[1] - a.mata[1]) * k; sky.material.uniforms.low.value.set(a.cor); sky.material.uniforms.high.value.set(a.alto); };

// ------------------------------------------------------------ carregar e montar
const loader = new GLTFLoader();
let map = null, gCuca = null, gPot = null, eyes = null, scene = null, lights = null, city = null, woods = null, birim = null, hero = null, cuca = null, cucaMixer = null, cucaClips = {}, solids = [], blobs = null, lamps = [];
const rectsOf = (name) => map.layers.find((l) => l.name === name)?.objects ?? [];
const tick = () => new Promise((ok) => setTimeout(ok, 0));
/** Um pouco de luz própria nos bonecos: o lado da sombra não some no escuro. Devolve o botão da força (o golpe pisca por ele). */
function fill(root, amount) {
  const u = { value: amount }, tint = u.tint = { value: new THREE.Color().setRGB(...SKIN[G.hour]) };
  root.traverse((o) => { if (!o.isMesh || o.name === 'contorno' || !o.material.isMeshToonMaterial) return; o.material.onBeforeCompile = (s) => { s.uniforms.uFill = u; s.uniforms.uTom = tint; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uFill; uniform vec3 uTom;').replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= uTom;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * uFill;'); }; o.material.customProgramCacheKey = () => 'preenche'; });
  return u;
}
const FILL = { dia: 0.1, tarde: 0.22, noite: 0.16 }, SKIN = { dia: [0.97, 1, 1.03], tarde: [0.55, 0.73, 0.94], noite: [1, 1, 1] }; // SKIN: tira um pouco do laranja que o sol da tarde põe na pele

async function build() {
  scene?.traverse((o) => { if (o === sky) return; if (o.isSkinnedMesh) o.skeleton?.dispose(); else o.geometry?.dispose?.(); for (const m of [o.material].flat()) m?.dispose?.(); }); lights?.sun.dispose(); sky.removeFromParent();
  scene = new THREE.Scene(); window.cena = scene; const night = G.hour === 'noite', L = LEVELS[G.level];
  lights = E.light(scene, { hour: G.hour, shadow: L.shadow || 512, area: 17 }); lights.sun.castShadow = L.shadow > 0; scene.background = null; scene.add(sky); setAir(HOME.x);
  const beyond = new THREE.Mesh(new THREE.PlaneGeometry(420, 420).rotateX(-Math.PI / 2), E.paint({ color: 0x1f4a3c })); beyond.position.set(58, -0.35, 44); scene.add(beyond);
  city = await montaCidade(scene, map, { ...AREA, hora: G.hour, luzesVivas: L.lamps }); await tick(); say('passo', 0.7);
  woods = await montaMata(scene, map, { ...AREA, hora: G.hour, fechaRua: true }); await tick(); say('passo', 0.9);
  lamps = []; city.grupo.traverse((o) => { if (o.isPointLight) lamps.push(o); });

  birim = await criaHeroi({ arco: true }); hero = birim.root; scene.add(hero); birim.fill = fill(hero, FILL[G.hour]);
  hero.position.set(G.at?.x ?? num('x', HOME.x), 0, G.at?.z ?? num('z', HOME.z)); hero.rotation.y = G.face ?? rad(num('face', HOME.face)); hero.position.y = city.alturaDoChao(hero.position.x, hero.position.z);
  G.at = hero.position; G.clip = null; play('parado', 0);

  cuca = new THREE.Group(); cuca.position.set(CUCA.x, 0, CUCA.z); scene.add(cuca); G.cuca = null; G.wait = 0;
  if (gCuca) {
    const m = SkeletonUtils.clone(gCuca.scene); E.dress(m, { width: 0.014 }); cuca.add(m); cuca.fill = fill(m, FILL[G.hour]);
    if (eyes && G.hour !== 'dia') m.traverse((o) => { if (o.isMesh && o.name !== 'contorno') { o.material.emissiveMap = eyes; o.material.emissive.set(0xffffff); o.material.emissiveIntensity = night ? 1.3 : 0.8; } });
    cucaMixer = new THREE.AnimationMixer(m); cucaClips = {}; for (const a of gCuca.animations) cucaClips[a.name] = cucaMixer.clipAction(a);
  }
  if (gPot) { const p = gPot.scene.clone(true); E.dress(p); p.position.set(POT.x, 0, POT.z); scene.add(p); if (G.hour !== 'dia') { const fire = new THREE.PointLight(0xff8a35, night ? 9 : 5, 8, 1.6), brew = new THREE.PointLight(0xb8ff8a, night ? 3.4 : 1.6, 6, 1.4); fire.position.set(POT.x + 0.35, 0.55, POT.z + 0.55); brew.position.set(POT.x, 1.3, POT.z + 0.1); scene.add(fire, brew); lamps.push(brew, fire); } }
  playCuca('mexer', 0);

  // a manchinha no pé de cada boneco: assenta no chão mesmo quando a sombra de verdade está desligada
  const spot = new THREE.CircleGeometry(1, 18).rotateX(-Math.PI / 2), tint = new Float32Array(spot.getAttribute('position').count * 4); for (let i = 0; i < tint.length; i += 4) tint[i + 3] = i ? 0 : 0.6; spot.setAttribute('color', new THREE.BufferAttribute(tint, 4));
  blobs = new THREE.InstancedMesh(spot, new THREE.MeshBasicMaterial({ color: 0x120c20, vertexColors: true, transparent: true, depthWrite: false }), 16); blobs.frustumCulled = false; blobs.renderOrder = 2; blobs.count = 0; scene.add(blobs);

  // o que segura quem anda: as caixas de colisão do próprio mapa (as mesmas que o servidor usa)
  solids = rectsOf('colisao').filter((o) => (o.width ?? 0) > 0).map((o) => ({ x0: o.x / 32, y0: o.y / 32, x1: (o.x + o.width) / 32, y1: (o.y + o.height) / 32 })).filter((b) => b.x1 > AREA.x0 - 2 && b.x0 < AREA.x1 + 2 && b.y1 > AREA.y0 - 2 && b.y0 < AREA.y1 + 2);
  solids.push({ x0: CUCA.x - 0.45, y0: CUCA.z - 0.4, x1: CUCA.x + 0.45, y1: CUCA.z + 0.4 }, { x0: POT.x - 0.6, y0: POT.z - 0.55, x1: POT.x + 0.6, y1: POT.z + 0.6 });
  arrows.length = 0; const n = G.people; crowd.length = 0; G.people = 0; if (n) await G.crowd(n);
}
const play = (name, fade = 0.18, times = Infinity) => { if (G.clip === name) return; G.clip = name; birim.toca(name, { mistura: fade, vezes: times }); };
const speed = (k) => { birim.mixer.timeScale = k; };
const playCuca = (name, fade = 0.25, once = false) => {
  const next = cucaClips[name]; if (!next) return 1; const old = cucaClips[G.cuca], long = next.getClip().duration; if (G.cuca === name && !once) return long;
  G.cuca = name; next.reset(); next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity); next.clampWhenFinished = once; next.play(); if (old && old !== next && fade) next.crossFadeFrom(old, fade, false); return long;
};

// ------------------------------------------------------------ gente em volta (o teste de carga: um MMO nunca tem um boneco só)
const crowd = [];
G.crowd = async (n) => {
  for (const c of crowd) c.h.root.removeFromParent(); crowd.length = 0; G.people = n;
  for (let i = 0; i < n; i++) {
    const h = await criaHeroi({ arco: false }), tone = [1, 0.74, 0.52, 1.12, 0.86][i % 5]; fill(h.root, FILL[G.hour]).tint.value.multiplyScalar(tone); h.root.scale.setScalar(0.93 + ((i * 5) % 14) / 100); let line = null; h.root.traverse((o) => { if (o.isMesh) { o.castShadow = false; if (o.isSkinnedMesh) { o.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.5); o.frustumCulled = true; } if (o.name === 'contorno') line = o; } });
    const a = (i / n) * 6.283, c = { h, line, a, r: 3.2 + (i % 3) * 1.7, way: i % 2 ? 1 : -1, run: i % 4 === 0, clip: '', x: hero.position.x + Math.cos(a) * 4, z: hero.position.z + Math.sin(a) * 4 }; h.root.position.set(c.x, 0, c.z); scene.add(h.root); crowd.push(c);
  }
};
function moveCrowd(dt) {
  for (const c of crowd) {
    const v = c.run ? RUN : WALK; c.a += (c.way * v * dt) / c.r; const tx = hero.position.x + Math.cos(c.a) * c.r, tz = hero.position.z + Math.sin(c.a) * c.r, dx = tx - c.x, dz = tz - c.z, d = Math.hypot(dx, dz), go = Math.min(d, (d > 1.5 ? RUN * 1.15 : v) * dt);
    if (d > 0.02) { c.x += (dx / d) * go; c.z += (dz / d) * go; push(c, 0.32); c.h.root.rotation.y += turn(c.h.root.rotation.y, Math.atan2(dx, dz)) * Math.min(1, dt * 10); }
    const clip = go / Math.max(dt, 1e-3) > 3 ? 'correr' : 'andar'; if (clip !== c.clip) { c.clip = clip; c.h.toca(clip); }
    c.h.root.position.set(c.x, city.alturaDoChao(c.x, c.z), c.z); if (c.line) c.line.visible = cam.position.distanceTo(c.h.root.position) < 11; c.h.mixer.update(dt);
  }
}

// ------------------------------------------------------------ os dedos, o mouse e o teclado
const keys = new Set(), stick = { id: null, x: 0, y: 0, ox: 0, oy: 0 }, looks = new Map(); let pinch = 0;
const typing = (e) => /^(input|textarea|select)$/i.test(e.target?.tagName ?? '');
addEventListener('keydown', (e) => { if (window.jogoParado || typing(e)) return; mine(); keys.add(e.key.toLowerCase()); if (e.key === ' ') { shoot(); e.preventDefault(); } });
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase())); addEventListener('blur', () => keys.clear());
const boxOf = () => canvas.getBoundingClientRect();
canvas.addEventListener('pointerdown', (e) => {
  mine();
  try { canvas.setPointerCapture(e.pointerId); } catch {}
  if (e.pointerType === 'touch' && e.clientX - boxOf().left < boxOf().width * 0.45 && stick.id === null) { Object.assign(stick, { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: 0, y: 0 }); knob(true); } else looks.set(e.pointerId, { x: e.clientX, y: e.clientY });
  pinch = 0;
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId === stick.id) { const dx = e.clientX - stick.ox, dy = e.clientY - stick.oy, l = Math.hypot(dx, dy), m = Math.min(1, l / 52); stick.x = l ? (dx / l) * m : 0; stick.y = l ? (dy / l) * m : 0; knob(true); return; }
  const p = looks.get(e.pointerId); if (!p) return;
  if (looks.size === 1) { G.yaw -= (e.clientX - p.x) * 0.28; G.pitch = clamp(G.pitch + (e.clientY - p.y) * 0.18, 8, 62); }
  p.x = e.clientX; p.y = e.clientY;
  if (looks.size === 2) { const [a, b] = [...looks.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch) G.dist = clamp((G.dist * pinch) / d, 3.6, 14); pinch = d; }
});
for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, (e) => { if (e.pointerId === stick.id) { Object.assign(stick, { id: null, x: 0, y: 0 }); knob(false); } looks.delete(e.pointerId); pinch = 0; });
canvas.addEventListener('wheel', (e) => { G.dist = clamp(G.dist * (1 + Math.sign(e.deltaY) * 0.08), 3.6, 14); e.preventDefault(); }, { passive: false });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
const knob = (on) => { const b = $('base'); if (!b) return; b.classList.toggle('on', on); if (on) { const r = boxOf(); b.style.left = stick.ox - r.left + 'px'; b.style.top = stick.oy - r.top + 'px'; $('bola').style.transform = `translate(${stick.x * 40}px,${stick.y * 40}px)`; } };

// ------------------------------------------------------------ o arco: mira sozinho em quem está na frente da câmera
const arrows = [], v3 = new THREE.Vector3(); let arrowMesh = null;
const DRAW = 0.5, RATE = 1.6; // a flecha sai em 0,80 s no clipe: aqui ele toca 1,6 vez mais rápido
function shoot() {
  if (!hero || G.shot > 0) return; const f = rad(G.yaw) + Math.PI, to = Math.atan2(cuca.position.x - hero.position.x, cuca.position.z - hero.position.z), d = Math.hypot(cuca.position.x - hero.position.x, cuca.position.z - hero.position.z);
  G.aim = gCuca && d < 15 && Math.abs(turn(f, to)) < 1.1 ? to : f; G.shot = 0.92; G.loosed = false; if (!G.moving) play('atirar', 0.08, 1);
}
G.shoot = () => { mine(); shoot(); };
function loose() {
  arrowMesh ??= (() => { const g = new THREE.Group(), a = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.8, 5).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x8a5f22 })), b = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.16, 5).rotateX(Math.PI / 2).translate(0, 0, 0.46), new THREE.MeshBasicMaterial({ color: 0xeef6ff })), c = new THREE.Mesh(new THREE.ConeGeometry(0.05, 1.5, 6, 1, true).rotateX(-Math.PI / 2).translate(0, 0, -0.95), new THREE.MeshBasicMaterial({ color: 0xffe2a0, transparent: true, opacity: 0.28, depthWrite: false, side: 2 })); g.add(a, b, c); return g; })();
  const m = arrowMesh.clone(), d = new THREE.Vector3(Math.sin(G.aim), 0, Math.cos(G.aim)); m.position.copy(hero.position).addScaledVector(d, 0.7); m.position.y += 1.32; m.rotation.y = G.aim; scene.add(m); arrows.push({ m, d, left: 1.1 });
}
function hitCuca() {
  G.flash = 0.16; G.hits = (G.hits ?? 0) + 1; v3.copy(cuca.position); v3.y += 2.35; v3.project(cam); say('dano', { x: (v3.x * 0.5 + 0.5) * canvas.clientWidth, y: (0.5 - v3.y * 0.5) * canvas.clientHeight, n: 11 + ((G.hits * 7) % 9) });
  if (!G.near && G.cuca !== 'golpe') G.wait = playCuca('cantar', 0.2, true);
}

// ------------------------------------------------------------ o passeio sozinho: se ninguém encosta, o herói anda pelo caminho (e a medida sai do mesmo jeito)
const PATH = [[66, 44.3], [57, 44.4], [49, 44], [43.4, 45.4], [40.4, 47.2], [36.6, 47.8], [40.8, 46.6], [45, 44.8], [52, 44.2], [53, 53], [54.5, 45.6], [66, 45.4], [75.5, 45.6], [76, 51.4], [73.2, 53.4], [69.4, 57.1], [66.7, 57.5], [66.6, 55.1], [66.7, 57.4], [69.4, 57.1], [73.2, 53.4], [76, 51.4], [75.5, 45.6]]; let leg = 0;
G.tour = (on = !G.touring) => { G.touring = on; if (!on) { G.auto = null; return; } let best = 1e9; PATH.forEach((p, i) => { const d = Math.hypot(p[0] - hero.position.x, p[1] - hero.position.z); if (d <= best + 0.01) { best = Math.min(best, d); leg = i; } }); };
const mine = () => { if (G.touring) { G.tour(false); say('passeio', false); } };
function guide(dt) {
  const [x, z] = PATH[leg], dx = x - hero.position.x, dz = z - hero.position.z, d = Math.hypot(dx, dz); if (G.rest > 0) { G.rest -= dt; G.auto = { x: 0, y: 0 }; if (!G.moving && G.rest > 0.9) shoot(); return; }
  if (d < 0.9) { if (leg === 4) G.rest = 2; leg = (leg + 1) % PATH.length; return; } // (na clareira ele para e dá uma flechada na Cuca)
  const a = rad(G.yaw), wx = dx / d, wz = dz / d; G.auto = { x: wx * Math.cos(a) - wz * Math.sin(a), y: wx * Math.sin(a) + wz * Math.cos(a) };
  G.yaw += THREE.MathUtils.radToDeg(turn(a, Math.atan2(wx, wz) + Math.PI)) * Math.min(1, dt * 0.9);
}

// ------------------------------------------------------------ um passo
const push = (p, r) => { for (const b of solids) { const cx = clamp(p.x, b.x0, b.x1), cz = clamp(p.z, b.y0, b.y1), dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz; if (d2 >= r * r) continue; if (d2 > 1e-9) { const d = Math.sqrt(d2); p.x = cx + (dx / d) * r; p.z = cz + (dz / d) * r; } else { const l = p.x - b.x0, rr = b.x1 - p.x, t = p.z - b.y0, bb = b.y1 - p.z, m = Math.min(l, rr, t, bb); if (m === l) p.x = b.x0 - r; else if (m === rr) p.x = b.x1 + r; else if (m === t) p.z = b.y0 - r; else p.z = b.y1 + r; } } };
const focus = new THREE.Vector3(), dir = new THREE.Vector3(), look = new THREE.Vector3(), M4 = new THREE.Matrix4(); let vel = 0, clock = 0;
function step(dt) {
  clock += dt; if (G.touring) guide(dt); let mx = stick.x, my = stick.y;
  if (keys.has('w') || keys.has('arrowup')) my -= 1; if (keys.has('s') || keys.has('arrowdown')) my += 1; if (keys.has('a') || keys.has('arrowleft')) mx -= 1; if (keys.has('d') || keys.has('arrowright')) mx += 1;
  if (G.auto) { mx = G.auto.x; my = G.auto.y; }
  if (keys.has('q')) G.yaw += 90 * dt; if (keys.has('e')) G.yaw -= 90 * dt;
  const l = Math.hypot(mx, my), held = G.shot > 0 && G.clip === 'atirar', want = l > 0.12 && !held ? (l > 0.62 ? RUN : WALK) : 0; vel += (want - vel) * Math.min(1, dt * 12); G.moving = vel > 0.35;
  if (l > 0.12 && !held) { const a = rad(G.yaw), wx = mx * Math.cos(a) + my * Math.sin(a), wz = -mx * Math.sin(a) + my * Math.cos(a); hero.rotation.y += turn(hero.rotation.y, Math.atan2(wx, wz)) * Math.min(1, dt * 13); hero.position.x += (wx / l) * vel * dt; hero.position.z += (wz / l) * vel * dt; }
  push(hero.position, 0.32); hero.position.x = clamp(hero.position.x, AREA.x0 + 1, AREA.x1 - 1); hero.position.z = clamp(hero.position.z, AREA.y0 + 1, AREA.y1 - 1); hero.position.y += (city.alturaDoChao(hero.position.x, hero.position.z) - hero.position.y) * Math.min(1, dt * 14); G.face = hero.rotation.y;
  if (G.shot > 0) { G.shot -= dt; if (!G.moving || !G.loosed) hero.rotation.y += turn(hero.rotation.y, G.aim) * Math.min(1, dt * 16); if (!G.loosed && G.shot < 0.92 - DRAW) { G.loosed = true; loose(); } }
  if (held) speed(RATE); else if (G.moving) { const run = vel > 3; play(run ? 'correr' : 'andar'); speed(run ? vel / 4.6 : vel / 1.67); } else if (!(G.shot > 0)) { play('parado', 0.22); speed(1); }
  for (let i = arrows.length; i--; ) { const a = arrows[i]; a.left -= dt; a.m.position.addScaledVector(a.d, SHOT * dt); const hit = gCuca && Math.hypot(a.m.position.x - cuca.position.x, a.m.position.z - cuca.position.z) < 0.65; if (hit) hitCuca(); if (a.left < 0 || hit) { scene.remove(a.m); arrows.splice(i, 1); } }
  // a Cuca: mexe o caldeirão; de perto vira para o herói e bate; de longe, se leva flecha, canta
  if (gCuca) {
    const dx = hero.position.x - cuca.position.x, dz = hero.position.z - cuca.position.z; G.near = Math.hypot(dx, dz) < 4.6; G.wait -= dt; cuca.rotation.y += turn(cuca.rotation.y, G.near ? Math.atan2(dx, dz) : 0) * Math.min(1, dt * 4);
    if (G.wait <= 0) { if (!G.near) G.wait = playCuca('mexer'); else if ((G.turn = !G.turn)) { G.wait = playCuca('golpe', 0.15, true) + 0.05; G.slam = 0.82; } else G.wait = playCuca('parada') * 0.5; }
    if (G.slam > 0) { G.slam -= dt; if (G.slam <= 0) G.shake = 0.3; } G.flash = Math.max(0, (G.flash ?? 0) - dt); cuca.fill.value = FILL[G.hour] + G.flash * 7; cucaMixer.update(dt);
  }
  birim.anda(dt); moveCrowd(dt); setAir(hero.position.x);
  // a câmera: atrás e acima; as casas e as árvores que tapam o herói abrem sozinhas
  const a = rad(G.yaw), b = rad(G.pitch); look.copy(hero.position); look.y += 1.2; focus.lerp(look, G.cut ? 1 : Math.min(1, dt * 11)); G.cut = false;
  dir.set(Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)); cam.position.copy(focus).addScaledVector(dir, G.dist); if (G.shake > 0) { G.shake -= dt; cam.position.y += Math.sin(clock * 70) * G.shake * 0.16; } cam.lookAt(focus); cam.updateMatrixWorld();
  sky.position.copy(cam.position); lights.follow(hero.position); city.atualiza(dt, hero.position, cam); woods.atualiza(dt, 0.6, cam, hero.position);
  let n = 0; const spot = (p, r) => blobs.setMatrixAt(n++, M4.makeScale(r, 1, r).setPosition(p.x, p.y + 0.025, p.z)); spot(hero.position, 0.5); if (gCuca) spot(cuca.position, 0.95); for (const c of crowd) spot(c.h.root.position, 0.5); blobs.count = n; blobs.instanceMatrix.needsUpdate = true;
}

// ------------------------------------------------------------ o laço e a medida: 12 s andando sozinho, mais 12 s com 10 pessoas em volta
const LONG = 12000, M = { phase: 0, frames: [], work: [], walked: 0, last: 0, slow: 0, since: 0, out: {}, steps: {}, long: 0, count: 0, minutes: 0, jolts: 0, stuck: 0 }; G.M = M; let prev = 0, stopped = false, running = false;
const reset = () => { prev = 0; M.frames.length = M.work.length = 0; M.walked = 0; M.since = 0; M.slow = 0; };
function frame(now) {
  if (stopped) { running = false; return; } requestAnimationFrame(frame); const gap = prev ? now - prev : 16.7; prev = now; if (window.jogoParado) return;
  const t0 = performance.now(); step(Math.min(0.05, gap / 1000)); R.render(scene, cam); const work = performance.now() - t0;
  // tranco (mais de 400 ms): não entra na média, mas é contado; cinco seguidos com a página à vista = aparelho lento demais, vai direto para a mais simples
  if (document.hidden) { M.since = M.stuck = 0; return; } if (gap > 400) { M.since = 0; M.jolts++; if (++M.stuck < 5 || G.fixed) return; M.stuck = 0; if (G.level < 3) change(3); else if (!M.dead) { M.dead = true; say('lento', { fps: +(1000 / gap).toFixed(1) }); } return; } M.stuck = 0;
  M.since += gap; if (M.since < 2000) return; // (o aquecimento não conta)
  // a qualidade desce sozinha depois de 45 quadros abaixo de 38 por segundo (dois degraus de uma vez se estiver muito longe).
  // Ritmo de 30 certinhos desde a mais alta até a mais simples = o aparelho trava em 30 (economia de bateria): volta para a média, e aí só desce se cair de 30
  M.slow = gap > (G.locked ? 37 : 26) ? M.slow + 1 : Math.max(0, M.slow - 2);
  if (!G.fixed && M.slow > 45) {
    const lot = M.frames.slice(-45), mean = lot.reduce((s, v) => s + v, 0) / Math.max(1, lot.length), flat = lot.filter((v) => v > 30 && v < 37).length > 38; M.flat ??= flat;
    if (G.level < 3) { M.steps[LEVELS[G.level].name + (M.phase ? ' com gente' : '')] = +(1000 / mean).toFixed(1); return change(Math.min(3, G.level + (mean > 50 ? 2 : 1))); }
    if (flat && M.flat && !G.locked) { G.locked = true; return change(1); }
  }
  if (now - M.last > 500) { M.last = now; const lot = M.frames.slice(-40); if (lot.length) say('agora', { fps: Math.round(1000 / (lot.reduce((s, v) => s + v, 0) / lot.length)), falta: M.phase < 2 ? Math.max(0, 1 - M.walked / LONG) : 0, fase: M.phase }); }
  M.frames.push(gap); M.work.push(work); if (M.phase > 1) { if (M.frames.length > 80) { M.frames.shift(); M.work.shift(); } M.long += gap; M.count++; if (M.long >= 60000) { say('minuto', { minuto: ++M.minutes, fps: +((M.count * 1000) / M.long).toFixed(1), qualidade: LEVELS[G.level].name, gente: G.people }); M.long = M.count = 0; } return; }
  if (G.moving || looks.size) M.walked += gap; if (M.walked > LONG) endPhase();
}
async function endPhase() {
  const f = [...M.frames].sort((a, b) => a - b), avg = f.reduce((s, v) => s + v, 0) / f.length, at = (p) => f[Math.min(f.length - 1, Math.floor(f.length * p))], c = G.stats();
  M.out[M.phase ? 'comGente' : 'sozinho'] = { fps: +(1000 / avg).toFixed(1), ruins: +(1000 / at(0.95)).toFixed(1), trabalho: +(M.work.reduce((s, v) => s + v, 0) / M.work.length).toFixed(1), qualidade: LEVELS[G.level].name, dpr: R.getPixelRatio(), chamadas: c.chamadas, triangulos: c.triangulos, quadros: f.length, trancos: M.jolts }; M.jolts = 0;
  const gl = R.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info'), first = M.phase === 0; M.phase++; reset();
  if (first) { say('metade', M.out.sozinho); await G.crowd(10); reset(); return; }
  say('medida', { ...M.out, travado: !!G.locked, degraus: { ...M.steps }, tela: `${canvas.width}x${canvas.height}`, hora: G.hour, minutos: M.minutes, placa: String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)).slice(0, 120) });
}
/** Volta a medir do começo (o botão da página). */
G.again = async () => { if (G.busy) return; await G.crowd(0); Object.assign(M, { phase: 0, out: {}, steps: {}, long: 0, count: 0, minutes: 0, jolts: 0, stuck: 0, flat: undefined, dead: false }); G.locked = false; const first = clamp(window.nivelInicial ?? 0, 0, 3); if (!q.has('q') && G.level !== first) await change(first); reset(); };
/** Troca a qualidade com a tela parada e um aviso: a placa prepara os desenhos novos antes de seguir (senão a imagem trava no meio do passo). */
async function change(level) { G.busy = stopped = true; G.level = level; say('ajustando', LEVELS[level].name); await Promise.race([new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))), new Promise((ok) => setTimeout(ok, 200))]); setQuality(); await R.compileAsync?.(scene, cam); G.busy = false; if (lost) return; stopped = false; reset(); go(); say('ajustou', LEVELS[level].name); }
function setQuality() { const L = LEVELS[G.level]; resize(); lights.sun.castShadow = L.shadow > 0; if (L.shadow) { lights.sun.shadow.mapSize.set(L.shadow, L.shadow); lights.sun.shadow.map?.dispose(); lights.sun.shadow.map = null; } lamps.forEach((l, i) => { l.visible = i < L.lamps || (i >= lamps.length - 1 && G.level < 3); }); say('qualidade', L.name); }
const go = () => { if (running || q.has('foto')) return; running = true; prev = 0; requestAnimationFrame(frame); };
G.setHour = async (h) => { if (G.busy || h === G.hour) return; G.busy = true; G.hour = h; stopped = true; say('trocando', h); await tick(); await tick(); await build(); setQuality(); G.cut = true; step(0.0001); await R.compileAsync?.(scene, cam); G.busy = false; say('hora', h); if (lost) return; stopped = false; reset(); go(); };
G.stats = () => { R.info.autoReset = false; R.info.reset(); R.render(scene, cam); const s = { chamadas: R.info.render.calls, triangulos: R.info.render.triangles, texturas: R.info.memory.textures, geometrias: R.info.memory.geometries, programas: R.info.programs.length }; R.info.autoReset = true; return s; };
/** Para as fotos: um instante parado. */
G.photo = ({ x, z, yaw, pitch, dist, face, clip, t = 0.4, cucaClip, cucaT = 0.6, cucaFace, warm = 1 } = {}) => {
  if (x !== undefined) hero.position.set(x, city.alturaDoChao(x, z), z); if (face !== undefined) hero.rotation.y = rad(face); for (const c of crowd) { c.x = hero.position.x + Math.cos(c.a) * c.r; c.z = hero.position.z + Math.sin(c.a) * c.r; } Object.assign(G, { yaw: yaw ?? G.yaw, pitch: pitch ?? G.pitch, dist: dist ?? G.dist, cut: true, shot: 0, wait: 99 }); step(0.0001); G.cut = true; step(warm); G.cut = true; step(0.0001);
  if (clip) { birim.noTempo(clip, t); G.clip = clip; } if (cucaClip) { cucaMixer.stopAllAction(); const a = cucaClips[cucaClip]; a.reset().play(); a.time = cucaT; cucaMixer.update(0); G.cuca = cucaClip; } if (cucaFace !== undefined) cuca.rotation.y = rad(cucaFace);
  city.atualiza(0.016, hero.position, cam); woods.atualiza(0.016, 0.6, cam, hero.position); return G.stats();
};

/** Para os testes: o passeio inteiro em passos fixos, sem desenhar; devolve onde enroscou. */
G.walkTest = (seconds = 120, keep) => { if (!G.touring) G.tour(true); const stuck = [], seen = new Set(); let old = hero.position.clone(), still = 0; for (let i = 0; i < seconds * 30; i++) { step(1 / 30); seen.add(leg); if (i % 15 === 14) { const d = hero.position.distanceTo(old); still = d < 0.5 && !(G.rest > 0) ? still + 1 : 0; if (still === 3) stuck.push({ x: +hero.position.x.toFixed(1), z: +hero.position.z.toFixed(1), indoPara: PATH[leg] }); if (still > 3) { leg = (leg + 1) % PATH.length; still = 0; } old = hero.position.clone(); } } if (!keep) G.tour(false); return { stuck, trechos: seen.size, de: PATH.length }; };

(async () => {
  try {
    say('passo', 0.05); map = await (await fetch('/dados/mapa.json')).json(); say('passo', 0.2);
    [gCuca, gPot] = await Promise.all([loader.loadAsync('/pecas/cuca.glb'), loader.loadAsync('/pecas/caldeirao.glb')]); gCuca.scene.traverse((o) => { if (o.isMesh && o.material.emissiveMap) eyes = o.material.emissiveMap; }); say('passo', 0.4);
    resize(); await build(); setQuality(); G.cut = true; step(0.0001); say('passo', 0.96); await R.compileAsync?.(scene, cam); R.render(scene, cam); say('passo', 1); say('pronto', G.stats()); window.pronto = true; go();
  } catch (e) { say('erro', `${e.message}\n${e.stack ?? ''}`); window.falhou = String(e.stack ?? e.message); }
})();
