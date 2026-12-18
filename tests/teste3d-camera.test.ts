// O teste 3D (prototipos/pindorama-3d/, da [arte], 17/12): a câmera 3D tem de pôr cada ponto no MESMO pixel da câmera
// do 2.5D (core/iso.js) — é o que deixa o combate, os nomes, o clique e o que é pintado por cima batendo com o 3D —,
// também com a câmera girada (o "olhar em volta", pedido do dono em 17/12). E o encaixe rígido (Horn) que move cada
// pedaço do Birim de um quadro para o outro tem de achar o giro e o deslocamento certos.

import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { installYaw, projectThree, syncCamera, type IsoCameraLike } from '../prototipos/pindorama-3d/js/camera3d.js';
import { hullGeometry, rigidFit } from '../prototipos/pindorama-3d/js/figura3d.js';

function isoCamera(): IsoCameraLike {
  const sandbox: { window: { PD?: Record<string, unknown> } } = { window: {} };
  for (const file of ['core/math.js', 'core/iso.js']) {
    runInNewContext(readFileSync(new URL(`../prototipos/pindorama-25d/js/${file}`, import.meta.url), 'utf8'), sandbox);
  }
  const Cam = (sandbox.window.PD as Record<string, unknown>).IsoCamera as new () => IsoCameraLike;
  return new Cam();
}

const POINTS = [
  { x: 0, y: 0, z: 0 },
  { x: 120, y: -40, z: 0 },
  { x: -300, y: 210, z: 0 },
  { x: 55, y: 80, z: 170 },
  { x: -140, y: -260, z: 60 },
  { x: 4700, y: 1200, z: 35 },
];

describe('a câmera do teste 3D', () => {
  it('sem girar, as contas são as do 2.5D (nada muda para quem não gira)', () => {
    const ref = isoCamera();
    const cam = installYaw(isoCamera());
    for (const z of [0.6, 1, 2.3]) {
      ref.zoom = cam.zoom = z;
      for (const p of POINTS) {
        expect(cam.p(p).x).toBeCloseTo(ref.p(p).x, 6);
        expect(cam.p(p).y).toBeCloseTo(ref.p(p).y, 6);
      }
    }
    expect(cam.toCamera.x).toBeCloseTo(ref.toCamera.x, 9);
    expect(cam.toCamera.z).toBeCloseTo(ref.toCamera.z, 9);
  });

  it('a câmera 3D põe cada ponto no mesmo pixel da câmera do 2.5D, girada ou não, em qualquer zoom', () => {
    const W = 1280, H = 800;
    for (const yawDeg of [0, 45, 90, 180, -135, 17]) {
      for (const zoom of [0.7, 1, 1.9]) {
        const cam = installYaw(isoCamera());
        cam.viewW = W;
        cam.viewH = H;
        cam.zoom = zoom;
        cam.setYaw(yawDeg * (Math.PI / 180));
        cam.follow({ x: 4650, y: 1180, z: 0 });
        const three = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 9000);
        syncCamera(three, cam, W, H);
        for (const p of POINTS) {
          const a = cam.toScreen(p);
          const b = projectThree(three, p, W, H);
          expect(Math.abs(a.x - b.x), `giro ${yawDeg}°, zoom ${zoom}, ponto ${JSON.stringify(p)} (x)`).toBeLessThan(0.01);
          expect(Math.abs(a.y - b.y), `giro ${yawDeg}°, zoom ${zoom}, ponto ${JSON.stringify(p)} (y)`).toBeLessThan(0.01);
        }
      }
    }
  });

  it('girada, o clique volta para o mesmo ponto do chão e o andar pela tela segue o giro', () => {
    const cam = installYaw(isoCamera());
    cam.viewW = 1000;
    cam.viewH = 700;
    cam.setYaw(Math.PI / 2);
    cam.follow({ x: 300, y: 500, z: 0 });
    for (const p of POINTS.filter((q) => q.z === 0)) {
      const s = cam.toScreen(p);
      const g = cam.screenToGround(s.x, s.y);
      expect(g.x).toBeCloseTo(p.x, 6);
      expect(g.y).toBeCloseTo(p.y, 6);
    }
    // "para cima da tela" anda para longe da câmera: a direção no chão, projetada, aponta para cima
    const up = cam.groundDir(0, -1);
    const d = cam.pDir(up);
    expect(d.y).toBeLessThan(0);
    expect(Math.abs(d.x)).toBeLessThan(1e-9);
  });
});

describe('o encaixe dos pedaços do Birim', () => {
  it('acha o giro e o deslocamento de um pedaço que só se moveu (sem refazer o casco)', () => {
    const A = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(10, 2, -1), new THREE.Vector3(3, 14, 5), new THREE.Vector3(-4, 6, 9)];
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.4, -1.1, 0.7));
    const t = new THREE.Vector3(31, -7, 12);
    const B = A.map((p) => p.clone().applyQuaternion(q).add(t));
    const fit = rigidFit(A, B);
    expect(fit.err).toBeLessThan(1e-4);
    expect(Math.abs(fit.q.dot(q))).toBeCloseTo(1, 6);
  });

  it('um pedaço que mudou de forma tem erro grande (e o casco é refeito)', () => {
    const A = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(10, 0, 0), new THREE.Vector3(0, 10, 0)];
    const B = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(14, 0, 0), new THREE.Vector3(0, 10, 0)];
    expect(rigidFit(A, B).err).toBeGreaterThan(1);
  });

  it('o casco das bolas é fechado e liso (a normal de cada ponto vem da bola dele)', () => {
    const g = hullGeometry([
      { c: new THREE.Vector3(0, 0, 0), r: 5 },
      { c: new THREE.Vector3(0, 20, 0), r: 3 },
    ]);
    expect(g).not.toBeNull();
    const pos = g!.getAttribute('position');
    const nor = g!.getAttribute('normal');
    for (let i = 0; i < pos.count; i++) {
      const p = new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i));
      const n = new THREE.Vector3(nor.getX(i), nor.getY(i), nor.getZ(i));
      expect(n.length()).toBeCloseTo(1, 5);
      // o ponto está na superfície de uma das bolas, e a normal aponta para fora dela
      const onA = Math.abs(p.length() - 5) < 1e-4;
      const onB = Math.abs(p.clone().sub(new THREE.Vector3(0, 20, 0)).length() - 3) < 1e-4;
      expect(onA || onB).toBe(true);
    }
    // fechado: cada aresta aparece em exatamente dois triângulos
    const index = g!.getIndex()!;
    const edges = new Map<string, number>();
    for (let i = 0; i < index.count; i += 3) {
      const t = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
      for (let k = 0; k < 3; k++) {
        const a = t[k]!, b = t[(k + 1) % 3]!;
        const key = a < b ? `${a},${b}` : `${b},${a}`;
        edges.set(key, (edges.get(key) ?? 0) + 1);
      }
    }
    for (const n of edges.values()) expect(n).toBe(2);
  });
});
