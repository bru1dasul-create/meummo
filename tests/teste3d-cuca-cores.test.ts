// O teste 3D (prototipos/pindorama-3d/, da [arte]), etapa 3: cada cor da Cuca, uma por uma. A conta do
// teste3d-cuca-igual.test.ts é de todos os pontos juntos (até 0,4% de uns 9 mil): um olho tem 7 pontos, todos os dentes 11
// e as garras 12, e podiam sumir sem ela ver. Aqui cada cor do desenho 2.5D tem de estar na malha, no lugar e do tamanho dela.

import { describe, expect, it } from 'vitest';
import { Bicho3D } from '../prototipos/pindorama-3d/js/bicho3d.js';
import { captureCreature } from '../prototipos/pindorama-3d/js/gravacao3d.js';
import { DEG, DotPath, Dots, EYE, MORE, POSES, dotsAround, hit, loadPD, mats, paint25, sent, turnedView } from './teste3d-cuca-helpers';

const ALL = { ...POSES, ...MORE, golpe: hit };
const near = (p: number, q: number) => p >= 0 && q >= 0 && [16, 8, 0].every((s) => Math.abs(((p >> s) & 255) - ((q >> s) & 255)) <= 6);

describe('as cores da Cuca 3D', () => {
  it('nenhuma peça pequena some, muda de lugar ou de tamanho: os olhos, os dentes, as garras, a colher, os colares', () => {
    const W = loadPD(DotPath), cam = new W.Camera();
    let compared = 0;
    for (const [name, set] of Object.entries(ALL)) {
      // de cada cor, somando os 8 lados: os pontos no 2.5D, os que não têm a mesma cor na malha a 2 pontos dali, e os da malha
      const sum = new Map<number, { is25: number; lost: number; is3D: number }>();
      for (let yaw = 0; yaw < 360; yaw += 45) {
        const c = W.create(yaw * DEG);
        set(c);
        const b = new Bicho3D(mats()), fr = captureCreature(W.PD, c, turnedView(W, 0));
        b.update(fr);
        const A = paint25(c, cam).color, dots = dotsAround(cam, fr.foot), B = dots.color, nx = dots.nx;
        dots.mesh(sent(b), cam, fr);
        b.dispose();
        A.forEach((rgb, k) => {
          if (rgb < 0) return;
          const s = sum.get(rgb) ?? { is25: 0, lost: 0, is3D: 0 };
          sum.set(rgb, s);
          s.is25++;
          let ok = false;
          for (let y = -2; y <= 2 && !ok; y++) for (let x = -2; x <= 2 && !ok; x++) ok = near(rgb, B[k + y * nx + x] ?? -1);
          if (!ok) s.lost++;
        });
        for (const rgb of B) {
          const s = rgb < 0 ? null : sum.get(rgb) ?? [...sum].find(([q]) => near(q, rgb))?.[1];
          if (s) s.is3D++;
        }
      }
      for (const [rgb, s] of sum) {
        // (menos de 30 pontos nos 8 lados é um risquinho: a conta não diz nada)
        if (s.is25 < 30) continue;
        const at = `${name}, #${rgb.toString(16).padStart(6, '0')}: ${s.is25} pontos no 2.5D, ${s.is3D} na malha, ${s.lost} sem par`;
        expect(s.lost / s.is25, at).toBeLessThan(0.25);
        expect(s.is3D / s.is25, at).toBeGreaterThan(0.7);
        expect(s.is3D / s.is25, at).toBeLessThan(1.8);
        compared++;
      }
    }
    expect(compared).toBeGreaterThan(150);
  }, 30000);

  it('em qualquer zoom do jogo (o celular em pé, 0,32 a 0,43; o PC de tela baixa, 0,58), as sobrancelhas não tapam os olhos', () => {
    const W = loadPD(DotPath), near1 = new W.Camera(), far = new W.Camera(), yellow = (EYE[0] << 16) | (EYE[1] << 8) | EYE[2];
    const count = (dots: Dots) => dots.color.reduce((n, rgb) => n + (rgb === yellow ? 1 : 0), 0);
    for (const zoom of [0.365, 0.58, 1]) {
      far.zoom = zoom;
      let is25 = 0, is3D = 0;
      for (const set of Object.values(ALL)) {
        for (let yaw = 0; yaw < 360; yaw += 90) {
          const c = W.create((yaw + 20) * DEG);
          set(c);
          // o 2.5D pintado naquele zoom, e a malha gravada nele, na mesma tela de pontos (um a cada 0,9 cm)
          const foot = far.p({ ...c.pos, z: c.groundZ }), a = new Dots(foot.x - 130 * zoom, foot.y - 230 * zoom, 300, 340, 0.9 * zoom);
          c.parts(far).paint!(a.ctx(), c.flash());
          const b = new Bicho3D(mats()), fr = captureCreature(W.PD, c, turnedView(W, 0), null, zoom), d = dotsAround(near1, fr.foot);
          b.update(fr);
          d.mesh(sent(b), near1, fr);
          b.dispose();
          is25 += count(a);
          is3D += count(d);
        }
      }
      expect(is25).toBeGreaterThan(200);
      expect(is3D / is25, `zoom ${zoom}: ${is25} pontos do amarelo dos olhos no 2.5D, ${is3D} na malha`).toBeGreaterThan(0.8);
      expect(is3D / is25).toBeLessThan(1.25);
    }
  }, 30000);
});
