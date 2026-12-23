// O teste 3D (prototipos/pindorama-3d/, da [arte]): os olhos e as sobrancelhas do Birim 3D ficam por cima da pele do
// rosto, à vista. Em 18/12 a revisão antes da main achou os dois enterrados dentro da cabeça, vistos de qualquer lado:
// o raio que acha a pele não enxergava a camada dos bonecos (FIG_LAYER) e caía num valor fixo, bem para dentro. Em 23/12
// (3ª revisão da etapa 2), de novo, depois de aproximar o zoom: o casco da cabeça ganha detalhe e o rosto era o do velho.

import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { FIG_LAYER, HeadExtras3D, hullGeometry, skinY, toThree, type GamePoint } from '../prototipos/pindorama-3d/js/figura3d.js';

type Sphere = { p: number[]; r: number; apart?: boolean };
type Model = { HEAD: { spheres: Sphere[]; eye: { x: number; z: number } }; headScale: number; surfaceY?: (x: number, z: number) => number | null };

/** O 2.5D de verdade (contas, formas, corpo, esqueleto e o Birim), fora do navegador. */
function load2d(): { MODEL: Model; birim: { MODEL: Model } } {
  const sandbox: { window: { PD?: Record<string, unknown> } } = { window: {} };
  for (const file of ['core/math.js', 'core/shapes.js', 'character/body.js', 'character/rig.js', 'character/birim.js']) {
    runInNewContext(readFileSync(new URL(`../prototipos/pindorama-25d/js/${file}`, import.meta.url), 'utf8'), sandbox);
  }
  const PD = sandbox.window.PD as { MODEL: Model; models: { birim: { MODEL: Model } } };
  return { MODEL: PD.MODEL, birim: PD.models.birim };
}

const add = (a: GamePoint, b: GamePoint, k = 1): GamePoint => ({ x: a.x + b.x * k, y: a.y + b.y * k, z: a.z + b.z * k });
const unit = (a: GamePoint): GamePoint => {
  const l = Math.hypot(a.x, a.y, a.z);
  return { x: a.x / l, y: a.y / l, z: a.z / l };
};

/** Uma cabeça no mundo, como a `headBase` da view3d.js: virada para um lado qualquer e um pouco inclinada. */
function headFrame(hs: number, yaw = 0.7, tilt = 0.3) {
  const f = unit({ x: Math.cos(yaw) * Math.cos(tilt), y: Math.sin(yaw) * Math.cos(tilt), z: -Math.sin(tilt) });
  const up = { x: 0, y: 0, z: 1 };
  const dotUp = f.x * up.x + f.y * up.y + f.z * up.z;
  const u = unit(add(up, f, -dotUp));
  const r = { x: f.y * u.z - f.z * u.y, y: f.z * u.x - f.x * u.z, z: f.x * u.y - f.y * u.x };
  const o = { x: 120, y: -80, z: 150 };
  return { r, f, u, hs, at: (x: number, y: number, z: number) => add(add(add(o, r, x * hs), f, y * hs), u, z * hs) };
}

/** As bolas da cabeça como o jogo monta (as esferas do modelo, sem as à parte). */
const headBalls = (model: Model, H: ReturnType<typeof headFrame>) =>
  model.HEAD.spheres.filter((s) => !s.apart).map((s) => ({ c: toThree(H.at(s.p[0], s.p[1], s.p[2])), r: s.r * H.hs }));

/** O casco da cabeça (no detalhe `detail`, ou no de sempre), na camada dos bonecos. */
function headHull(model: Model, H: ReturnType<typeof headFrame>, detail?: number) {
  const mesh = new THREE.Mesh(hullGeometry(headBalls(model, H), detail), new THREE.MeshBasicMaterial());
  mesh.layers.set(FIG_LAYER);
  return mesh;
}

/** O que um raio vindo de longe, de frente para o rosto, acerta primeiro no ponto (x, z) da cabeça. */
function firstHit(H: ReturnType<typeof headFrame>, x: number, z: number, objects: unknown[]) {
  const ray = new THREE.Raycaster();
  ray.layers.enableAll();
  ray.set(toThree(H.at(x, 60, z)), toThree(H.f).normalize().negate());
  return ray.intersectObjects(objects, false)[0];
}

describe('o rosto do Birim 3D', () => {
  const { MODEL, birim } = load2d();
  const B = birim.MODEL;
  const E = B.HEAD.eye;
  const light = new THREE.Vector3(0.3, 1, 0.2).normalize();

  it('a pele das esferas é a mesma conta do 2.5D', () => {
    // (o herói não tem esfera à parte: a conta do corpo, `surfaceY`, tem de bater com a do teste 3D)
    for (const [x, z] of [[0, 0], [3, 2], [5.5, -1.3], [-4, 5], [6, 4.7]]) {
      const ref = MODEL.surfaceY?.(x, z);
      expect(ref).not.toBeNull();
      expect(skinY(MODEL, x, z)).toBeCloseTo(ref as number, 9);
    }
  });

  it('os olhos e as sobrancelhas aparecem por cima da pele (não enterrados na cabeça)', () => {
    const H = headFrame(B.headScale);
    const mesh = headHull(B, H);
    const head = new HeadExtras3D(light, birim);
    head.update(H, mesh, B, {});
    expect(head.faceY).not.toBeNull();
    head.group.updateMatrixWorld(true);
    mesh.updateMatrixWorld(true);
    [-1, 1].forEach((sx, i) => {
      const eye = firstHit(H, sx * E.x, E.z, [mesh, head.whites[i], head.irises[i]]);
      expect(eye, 'o olho').toBeDefined();
      expect(eye.object === head.whites[i] || eye.object === head.irises[i], 'o olho na frente da pele').toBe(true);
      const brow = firstHit(H, sx * E.x * 1.02, E.z + 3.4, [mesh, head.brows[i]]);
      expect(brow.object === head.brows[i], 'a sobrancelha na frente da pele').toBe(true);
    });
    // (e encostados: a pele achada fica perto da pele das esferas, não longe na frente do rosto)
    const faceY = head.faceY as { eye: number; brow: number };
    expect(Math.abs(faceY.eye - skinY(B, E.x, E.z))).toBeLessThan(3);
    expect(Math.abs(faceY.brow - skinY(B, E.x * 1.02, E.z + 3.4))).toBeLessThan(3);
  });

  it('o casco da cabeça mudou (o zoom subiu o detalhe): o rosto é achado de novo e os olhos seguem à vista', () => {
    // (de vários lados: o casco grosso fica um pouco para dentro do fino, mais ou menos conforme o giro)
    for (const yaw of [0, 0.5, 1.1, 1.9, 2.6, 3.3, 4.2, 5.1]) {
      for (const tilt of [-0.2, 0.1, 0.35]) {
        const H = headFrame(B.headScale, yaw, tilt);
        // o jogo troca a geometria na mesma malha (Figure3D.meshOf)
        const mesh = headHull(B, H, 0);
        const head = new HeadExtras3D(light, birim);
        head.update(H, mesh, B, {});
        const coarse = head.faceY;
        expect(coarse).not.toBeNull();
        mesh.geometry = hullGeometry(headBalls(B, H), 1);
        head.update(H, mesh, B, {});
        expect(head.faceY, 'achado de novo').not.toBe(coarse);
        head.group.updateMatrixWorld(true);
        mesh.updateMatrixWorld(true);
        [-1, 1].forEach((sx, i) => {
          const eye = firstHit(H, sx * E.x, E.z, [mesh, head.whites[i], head.irises[i]]);
          expect(eye.object === head.whites[i] || eye.object === head.irises[i], `o olho à vista (giro ${yaw}, inclinação ${tilt})`).toBe(true);
          const brow = firstHit(H, sx * E.x * 1.02, E.z + 3.4, [mesh, head.brows[i]]);
          expect(brow.object === head.brows[i], 'a sobrancelha à vista').toBe(true);
        });
      }
    }
  });

  it('sem achar o casco, não guarda nada e usa a pele das esferas até achar', () => {
    const H = headFrame(B.headScale);
    const mesh = headHull(B, H);
    // o casco longe dali (o raio não bate): nada guardado; o olho fica na pele das esferas
    const away = headHull(B, H);
    away.position.set(0, 5000, 0);
    const head = new HeadExtras3D(light, birim);
    head.update(H, away, B, {});
    expect(head.faceY).toBeNull();
    head.update(H, null, B, {});
    expect(head.faceY).toBeNull();
    const c = new THREE.Vector3().setFromMatrixPosition(head.whites[1].matrix);
    const y = c.sub(toThree(H.at(0, 0, 0))).dot(toThree(H.f).normalize()) / H.hs;
    expect(y).toBeCloseTo(skinY(B, E.x, E.z) - 0.2, 6);
    // no quadro seguinte, com o casco no lugar, acha
    head.update(H, mesh, B, {});
    expect(head.faceY).not.toBeNull();
  });
});
