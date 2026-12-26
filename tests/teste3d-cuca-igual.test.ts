// O teste 3D (prototipos/pindorama-3d/, da [arte]), etapa 3, o visual (26/12): a malha da Cuca mostra o que o desenho 2.5D
// dela pinta. Os dois são pintados numa tela de pontos (um a cada 0,9 cm) — o 2.5D pelo canvas, a malha pelos triângulos,
// na ordem deles e com a conta do contorno que a placa de vídeo faz — e comparados ponto a ponto: a cor de cada um tem de
// aparecer no outro a menos de 1,8 cm dali. Se a forma, a ordem, o contorno ou o lugar de alguma peça sair do desenho,
// aparece aqui.

import { describe, expect, it } from 'vitest';
import { Bicho3D } from '../prototipos/pindorama-3d/js/bicho3d.js';
import { captureCreature } from '../prototipos/pindorama-3d/js/gravacao3d.js';
import type { CaptureFrame } from '../prototipos/pindorama-3d/js/gravacao3d.js';
import { DEG, DotPath, MORE, POSES, dotsAround, fight, hit, loadPD, mats, otherHand, paint25, sent, turnedCuca, turnedView, unlikeDots } from './teste3d-cuca-helpers';
import type { Cuca, Dots, World } from './teste3d-cuca-helpers';

const ALL = { ...POSES, ...MORE, golpe: hit };
/** A malha do quadro `fr`, pintada na tela em volta do pé de quem a câmera de sempre veria. */
function paint3D(W: World, fr: CaptureFrame, deg = 0): Dots {
  const b = new Bicho3D(mats()), cam = new W.Camera();
  b.update(fr);
  const dots = dotsAround(cam, fr.foot);
  dots.mesh(sent(b), cam, fr, deg);
  b.dispose();
  return dots;
}
/** A parte (%) dos pontos com uma cor que não aparece perto dali no outro, de um lado e do outro. */
function differ(a: Dots, b: Dots): number {
  const x = unlikeDots(a, b, 2), y = unlikeDots(b, a, 2);
  // (a Cuca está lá. Medido: de 7 mil pontos, caída, a 10,7 mil)
  expect(Math.min(x.n, y.n)).toBeGreaterThan(6000);
  return Math.max((100 * x.bad.length) / x.n, (100 * y.bad.length) / y.n);
}

describe('a Cuca 3D é o desenho 2.5D dela, ponto a ponto', () => {
  it('em todas as poses, apanhando e no tamanho de chefe, de todos os lados', () => {
    const W = loadPD(DotPath);
    for (const [name, set] of Object.entries(ALL)) {
      for (let yaw = 0; yaw < 360; yaw += 45) {
        const c = W.create(yaw * DEG);
        set(c);
        const d = differ(paint25(c, new W.Camera()), paint3D(W, captureCreature(W.PD, c, turnedView(W, 0))));
        // (medido: até 0,17%. Antes desta comparação, 1 a 2%: o avental fora da beirada da saia, a ponta redonda do braço
        // erguido por cima do xale, a tampa do braço que esfrega o olho e a barra da saia caída sem contorno)
        expect(d, `${name} ${yaw}°`).toBeLessThan(0.4);
      }
    }
  }, 30000);

  it('com a câmera girada, é o que o 2.5D pintaria dali', () => {
    const W = loadPD(DotPath);
    let compared = 0;
    for (const [name, set] of Object.entries(ALL)) {
      // (as faíscas saem para lados fixos do mundo, não dela: girar a Cuca não é girar a câmera)
      if (name === 'sumindo') continue;
      for (const deg of [45, 90, 180, 270]) {
        const view = turnedView(W, deg);
        for (const yaw of [20, 110, 200, 290]) {
          const c = W.create(yaw * DEG);
          set(c);
          // (a colher na mão do outro lado o 2.5D nunca desenha: não tem com quem comparar)
          if (otherHand(W, c, view)) continue;
          const d = differ(paint25(turnedCuca(W, set, yaw, deg), new W.Camera()), paint3D(W, captureCreature(W.PD, c, view), deg));
          // (medido: até 0,11%)
          expect(d, `${name} ${yaw}°, câmera ${deg}°`).toBeLessThan(0.4);
          compared++;
        }
      }
    }
    expect(compared).toBeGreaterThan(40);
  }, 30000);

  it('na luta toda, quadro a quadro: andando, jogando o caldo, cantando, caindo e levantando', () => {
    const W = loadPD(DotPath);
    let most = 0;
    fight(W, 90, (c: Cuca, i) => {
      const d = differ(paint25(c, new W.Camera()), paint3D(W, captureCreature(W.PD, c, turnedView(W, 0))));
      most = Math.max(most, d);
      // (medido: até 0,16%)
      expect(d, `quadro ${i}`).toBeLessThan(0.4);
    });
    expect(most).toBeGreaterThan(0);
  }, 30000);

  it('a comparação vê o defeito: uma parte fora da ordem, uma peça a menos, o contorno sumido', () => {
    const W = loadPD(DotPath);
    const c = W.create(30 * DEG);
    POSES.parada(c);
    const ref = paint25(c, new W.Camera()), cap = () => captureCreature(W.PD, c, turnedView(W, 0));
    const ok = differ(ref, paint3D(W, cap()));
    const wrong = (change: (fr: CaptureFrame) => void) => {
      const fr = cap();
      change(fr);
      return differ(ref, paint3D(W, fr));
    };
    expect(ok).toBeLessThan(0.4);
    // o xale antes de tudo; sem a mão da colher; sem contorno nenhum
    const shawl = (fr: CaptureFrame) => fr.items.find((it) => it.kind === 'vol' && it.look!.base === '#b8892f')!.id;
    expect(wrong((fr) => {
      const k = shawl(fr), i = fr.seq.indexOf(k);
      fr.seq.copyWithin(1, 0, i);
      fr.seq[0] = k;
    })).toBeGreaterThan(3);
    expect(wrong((fr) => {
      const hand = fr.items.findIndex((it) => it.kind === 'vol' && it.group === 3);
      fr.seq.copyWithin(fr.seq.indexOf(hand), fr.seq.indexOf(hand) + 1);
      fr.nseq--;
    })).toBeGreaterThan(ok + 0.3);
    expect(wrong((fr) => {
      for (const it of fr.items) it.ink = 0;
    })).toBeGreaterThan(3);
  });
});
