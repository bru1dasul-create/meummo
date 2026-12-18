// A câmera do teste 3D ([arte], 17/12): a mesma do 2.5D (ortográfica, 45° no chão e 30° de inclinação; core/iso.js),
// mais o "olhar em volta" (o dono, 17/12: "Incluir câmera girando"): girar em volta do herói.
//
// Como gira sem desmontar nada: a IsoCamera é uma conta fixa (iso.js: p, sx, sy, groundAt...). Aqui o mundo gira em
// volta do eixo vertical ANTES dessa conta, na própria instância da câmera da view (`installYaw`). Quem usa a câmera —
// o combate (toScreen), os nomes e balões, o clique e o andar pelo teclado (toWorld, groundDirOfScreen), o desenho dos
// bichos e o renderer do Birim (que escolhe as partes pelo lado da câmera) — acompanha sozinho. Com o giro em 0, as
// contas são exatamente as do 2.5D.
//
// A câmera 3D (THREE.OrthographicCamera) copia a do 2.5D a cada quadro: a mesma direção ("para a câmera"), o mesmo
// zoom e o herói no mesmo pixel. Assim o 3D e o que é pintado por cima batem pixel a pixel.
import * as THREE from 'three';
import { toThree } from './figura3d.js';

/**
 * Faz a câmera do 2.5D girar: `cam.setYaw(rad)` gira o mundo em volta do eixo vertical antes da projeção. Os métodos
 * novos ficam na própria instância (quem já guardou a câmera continua usando a mesma).
 */
export function installYaw(cam) {
  if (cam.setYaw) return cam;
  const P = Object.getPrototypeOf(cam);
  const base = {
    p: P.p,
    pDir: P.pDir,
    depth: P.depth,
    groundAt: P.groundAt,
    groundDir: P.groundDir,
    groundMatrix: P.groundMatrix,
    wallMatrix: P.wallMatrix,
  };
  let c = 1, s = 0;
  /** O giro do mundo (o contrário do giro da câmera) e a volta. */
  const rot = (v) => ({ x: v.x * c - v.y * s, y: v.x * s + v.y * c, z: v.z });
  const unrot = (v) => ({ x: v.x * c + v.y * s, y: -v.x * s + v.y * c, z: v.z });
  const K = Math.SQRT1_2;
  cam.yaw = 0;
  cam.setYaw = function (rad) {
    this.yaw = rad;
    c = Math.cos(rad);
    s = Math.sin(rad);
    // "para a câmera" e a luz na tela (a luz do dia fica no mundo: girando, o lado iluminado muda, como no 3D)
    const tc = { x: K * this.cosP, y: K * this.cosP, z: this.sinP };
    this.toCamera = unrot(tc);
    const L = this.light;
    const d = base.pDir.call({ zoom: 1, sinP: this.sinP, cosP: this.cosP }, rot(L));
    const l = Math.hypot(d.x, d.y) || 1;
    this.lightScreen = { x: d.x / l, y: d.y / l };
  };
  cam.p = function (pt) {
    return base.p.call(this, rot(pt));
  };
  cam.sx = function (x, y) {
    return this.p({ x, y, z: 0 }).x;
  };
  cam.sy = function (x, y, z) {
    return this.p({ x, y, z }).y;
  };
  cam.pDir = function (d) {
    return base.pDir.call(this, rot(d));
  };
  cam.depth = function (pt) {
    return base.depth.call(this, rot(pt));
  };
  cam.groundAt = function (wx, wy) {
    return unrot(base.groundAt.call(this, wx, wy));
  };
  cam.groundDir = function (dx, dy) {
    return unrot(base.groundDir.call(this, dx, dy));
  };
  cam.groundMatrix = function (sc = 1, ox = 0, oy = 0) {
    // (o chão girado: a matriz do 2.5D vezes o giro, no plano)
    const [a, b, cc, d, e, f] = base.groundMatrix.call(this, sc, ox, oy);
    return [a * c + cc * s, b * c + d * s, -a * s + cc * c, -b * s + d * c, e, f];
  };
  cam.wallMatrix = function (o, dir, sc = 1, ox = 0, oy = 0) {
    // (o ponto `o` passa pelo `this.p`, que já gira; só a direção precisa girar aqui)
    return base.wallMatrix.call(this, o, rot(dir), sc, ox, oy);
  };
  cam.setYaw(0);
  return cam;
}

/** O ângulo (rad) mais perto de `to` dando a volta pelo lado mais curto a partir de `from`. */
export function nearestAngle(from, to) {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return from + d;
}

/**
 * Copia a câmera do 2.5D para a câmera 3D: a direção, o zoom (px por cm) e o alvo no mesmo pixel da tela. A unidade
 * do 3D é o cm (como o protótipo).
 */
export function syncCamera(three, cam, viewW, viewH) {
  const t = cam.target || { x: 0, y: 0, z: 0 };
  const ground = { x: t.x, y: t.y, z: 0 };
  // onde o alvo cai na tela (o 2.5D arredonda o canto no pixel do aparelho)
  const q = cam.p(ground);
  const px = q.x - cam.viewX, py = q.y - cam.viewY;
  const z = cam.zoom;
  three.left = -px / z;
  three.right = (viewW - px) / z;
  three.top = py / z;
  three.bottom = -(viewH - py) / z;
  const target = toThree(ground);
  const dir = toThree(cam.toCamera).normalize();
  three.position.copy(target).addScaledVector(dir, 4000);
  three.up.set(0, 1, 0);
  three.lookAt(target);
  three.near = 1;
  three.far = 9000;
  three.updateProjectionMatrix();
  three.updateMatrixWorld(true);
}

/** Para os testes: projeta um ponto do jogo (cm) com a câmera 3D, em px da tela. */
export function projectThree(three, pt, viewW, viewH) {
  const v = toThree(pt).project(three);
  return { x: (v.x + 1) / 2 * viewW, y: (1 - v.y) / 2 * viewH };
}
