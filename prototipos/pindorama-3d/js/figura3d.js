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
import { ConvexHull } from 'three/addons/math/ConvexHull.js';

export const toThree = (p) => new THREE.Vector3(p.x, p.z, p.y);
/**
 * A camada (layers do three) dos bonecos: a cena desenha o palco (camada 0) e os bonecos separados — na câmera de sempre
 * só eles, e girando o vulto de quem está atrás de uma pedra (view3d.js).
 */
export const FIG_LAYER = 1;

/** Pontos de uma esfera de raio 1 (icosfera: nível 2 = 162 pontos; nível 1 = 42), para o casco. */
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
const SPHERE_PTS = spherePoints(2);
/**
 * Peça de muitas bolas (os anéis da bermuda, o tronco): menos pontos por bola. A silhueta vem do arranjo das bolas, e a
 * perna da bermuda, que muda de forma a cada passo (o joelho dobra), é refeita quase todo quadro andando.
 */
const SPHERE_PTS_LOW = spherePoints(1);
const MANY_BALLS = 6;

/**
 * O casco liso de um grupo de bolas ({c: Vector3 (three), r: cm}): BufferGeometry com índice e a normal de cada ponto
 * vinda da bola de onde ele saiu. null se não der casco.
 */
export function hullGeometry(balls) {
  const pts = [];
  const nrm = new Map();
  const unit = balls.length > MANY_BALLS ? SPHERE_PTS_LOW : SPHERE_PTS;
  for (const b of balls) {
    const r = Math.max(0.15, b.r);
    for (const u of unit) {
      const p = u.clone().multiplyScalar(r).add(b.c);
      pts.push(p);
      nrm.set(p, u);
    }
  }
  if (pts.length < 4) return null;
  let hull;
  try {
    hull = new ConvexHull().setFromPoints(pts);
  } catch (e) {
    return null;
  }
  const pos = [];
  const nor = [];
  const index = [];
  const idOf = new Map();
  const vid = (p) => {
    let id = idOf.get(p);
    if (id === undefined) {
      id = pos.length / 3;
      idOf.set(p, id);
      pos.push(p.x, p.y, p.z);
      const n = nrm.get(p);
      nor.push(n.x, n.y, n.z);
    }
    return id;
  };
  for (const f of hull.faces) {
    let e = f.edge;
    const ring = [];
    do {
      ring.push(vid(e.head().point));
      e = e.next;
    } while (e !== f.edge);
    for (let i = 1; i < ring.length - 1; i++) index.push(ring[0], ring[i], ring[i + 1]);
  }
  if (!index.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(index);
  g.computeBoundingSphere();
  return g;
}

// ---------------------------------------------------------------- materiais: 3 tons e tinta
const TOON_V = /* glsl */ `
  varying vec3 vN;
  #include <clipping_planes_pars_vertex>
  void main() {
    vec4 local = vec4(position, 1.0);
    vec3 objectNormal = normal;
    #ifdef USE_INSTANCING
      // (as pedras: uma peça repetida, cada cópia com a sua matriz)
      local = instanceMatrix * local;
      objectNormal = transpose(inverse(mat3(instanceMatrix))) * objectNormal;
    #endif
    vN = normalize(transpose(inverse(mat3(modelMatrix))) * objectNormal);
    vec4 mvPosition = modelViewMatrix * local;
    gl_Position = projectionMatrix * mvPosition;
    #include <clipping_planes_vertex>
  }`;
const TOON_F = /* glsl */ `
  uniform vec3 uLight, uBase, uShade, uLit;
  uniform float uShadeAt, uLitAt, uAlpha;
  varying vec3 vN;
  #include <clipping_planes_pars_fragment>
  void main() {
    #include <clipping_planes_fragment>
    float d = dot(normalize(vN), uLight);
    float w = max(fwidth(d), 1e-3) * 1.2;
    vec3 c = mix(uShade, uBase, smoothstep(uShadeAt - w, uShadeAt + w, d));
    c = mix(c, uLit, smoothstep(uLitAt - w, uLitAt + w, d));
    gl_FragColor = vec4(c, uAlpha);
    #include <colorspace_fragment>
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
  #include <clipping_planes_pars_fragment>
  void main() {
    #include <clipping_planes_fragment>
    gl_FragColor = vec4(uInk, 1.0);
    #include <colorspace_fragment>
  }`;

/** A luz do dia do 2.5D (iso.js: do alto à esquerda da tela), no espaço do three. */
export function lightOf(cam) {
  return toThree(cam.light).normalize();
}

export function toonMaterial(light, mat, opts = {}) {
  const m = new THREE.ShaderMaterial({
    uniforms: {
      uLight: { value: light },
      uBase: { value: new THREE.Color(mat.base) },
      uShade: { value: new THREE.Color(mat.shade || mat.base) },
      uLit: { value: new THREE.Color(mat.light || mat.base) },
      uShadeAt: { value: -0.2 },
      uLitAt: { value: 0.7 },
      uAlpha: { value: 1 },
    },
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
    uniforms: { uW: { value: 0.5 }, uInk: { value: new THREE.Color('#1b100d') }, uShadow: { value: light.clone().negate() } },
    vertexShader: INK_V,
    fragmentShader: INK_F,
    side: THREE.BackSide,
    ...opts,
  });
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
const FIT_TOL = 0.35;

/**
 * Um personagem em 3D: um grupo com um volume (e a casca de tinta) por pedaço do desenho 2.5D. `update(parts)` recebe
 * a lista do quadro: [{ key, balls: [{c: Vector3, r}], mat: {base, shade, light}, inflate? }].
 */
export class Figure3D {
  constructor(light) {
    this.group = new THREE.Group();
    this.light = light;
    this.ink = inkMaterial(light);
    /** key → { mesh, inkMesh, ref: [Vector3] (os centros do casco), radii: [] } */
    this.pieces = new Map();
    this.rebuilds = 0;
    /** Quantas vezes cada pedaço teve o casco refeito, e por quê (para conferir: o ideal é quase sempre "moveu"). */
    this.why = new Map();
  }
  setInkWidth(cm) {
    this.ink.uniforms.uW.value = cm;
  }
  update(parts) {
    const seen = new Set();
    for (const p of parts) {
      seen.add(p.key);
      let pc = this.pieces.get(p.key);
      const centers = p.balls.map((b) => b.c);
      const radii = p.balls.map((b) => b.r);
      let fit = null;
      let why = 'novo';
      if (pc) {
        if (pc.ref.length !== centers.length) why = 'contagem';
        else if (!radii.every((r, i) => Math.abs(r - pc.radii[i]) < 0.05)) why = 'raio';
        else {
          fit = rigidFit(pc.ref, centers, pc.q);
          if (fit.err > FIT_TOL) {
            why = 'forma';
            fit = null;
          }
        }
      }
      if (!fit) {
        const tag = `${p.key} ${why}`;
        this.why.set(tag, (this.why.get(tag) || 0) + 1);
        const g = hullGeometry(p.balls);
        if (!g) continue;
        this.rebuilds++;
        if (!pc) {
          const mesh = new THREE.Mesh(g, toonMaterial(this.light, p.mat));
          const inkMesh = new THREE.Mesh(g, this.ink);
          mesh.matrixAutoUpdate = false;
          inkMesh.matrixAutoUpdate = false;
          mesh.layers.set(FIG_LAYER);
          inkMesh.layers.set(FIG_LAYER);
          this.group.add(mesh, inkMesh);
          pc = { mesh, inkMesh, ref: [], radii: [] };
          this.pieces.set(p.key, pc);
        } else {
          pc.mesh.geometry.dispose();
          pc.mesh.geometry = g;
          pc.inkMesh.geometry = g;
        }
        pc.ref = centers.map((c) => c.clone());
        pc.q = null;
        pc.radii = radii.slice();
        pc.mesh.matrix.identity();
        pc.inkMesh.matrix.identity();
      } else {
        pc.q = fit.q;
        pc.mesh.matrix.compose(fit.t, fit.q, ONE);
        pc.inkMesh.matrix.copy(pc.mesh.matrix);
      }
      setToonColors(pc.mesh.material, p.mat);
      pc.mesh.visible = pc.inkMesh.visible = true;
    }
    // o que não veio neste quadro (ex.: a franja virada para trás) some, sem apagar
    for (const [key, pc] of this.pieces) if (!seen.has(key)) pc.mesh.visible = pc.inkMesh.visible = false;
  }
  dispose() {
    for (const pc of this.pieces.values()) {
      pc.mesh.geometry.dispose();
      pc.mesh.material.dispose();
    }
    this.ink.dispose();
    this.pieces.clear();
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
    this.rims = [mk(SMALL_SPHERE, toonMaterial(light, PAL.frame || FRAME)), mk(SMALL_SPHERE, toonMaterial(light, PAL.frame || FRAME))];
    this.lenses = [mk(SMALL_SPHERE, toonMaterial(light, lens)), mk(SMALL_SPHERE, toonMaterial(light, lens))];
    this.bridge = mk(SMALL_SPHERE, toonMaterial(light, PAL.frame || FRAME));
    this.whites = [mk(SMALL_SPHERE, toonMaterial(light, { ...EYE_WHITE, base: PAL.eyeWhite || EYE_WHITE.base })), mk(SMALL_SPHERE, toonMaterial(light, { ...EYE_WHITE, base: PAL.eyeWhite || EYE_WHITE.base }))];
    this.irises = [mk(SMALL_SPHERE, toonMaterial(light, IRIS)), mk(SMALL_SPHERE, toonMaterial(light, IRIS))];
    this.brows = [mk(SMALL_SPHERE, toonMaterial(light, BROW)), mk(SMALL_SPHERE, toonMaterial(light, BROW))];
    /** Onde os olhos e as sobrancelhas encostam no rosto (unidades da cabeça), achado uma vez pelo raio. */
    this.faceY = null;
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
    // olhos e sobrancelhas: onde o raio vindo da frente bate no casco da cabeça (uma vez; depois, nos eixos dela)
    const E = MDL.HEAD.eye;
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
      if (eye !== null && brow !== null) this.faceY = { eye, brow };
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
      this.irises[i].visible = blink < 0.85;
      place(this.irises[i], P(ex + sx * 0.15 - gx, fy.eye + 0.1, E.z + gz), R, U, F, E.iris * 1.05 * hs, E.iris * hs * Math.min(1, open * 1.4), 0.3);
      place(this.brows[i], P(ex * 1.02, fy.brow, E.z + 3.4 - blink * 0.5), R, U, F, 3.3 * hs, 0.75 * hs, 0.4);
    });
  }
  dispose() {
    for (const m of this.group.children) m.material.dispose();
  }
}
