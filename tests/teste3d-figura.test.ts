// O teste 3D (prototipos/pindorama-3d/, da [arte]), etapa 2: o casco de cada pedaço do boneco 3D (figura3d.js) com o
// detalhe pelo tamanho na tela. Medido no 23/12 (revisão): 148 dos 168 pedaços do Birim tinham menos de 8 px na tela do
// celular e somavam 87% dos triângulos (78 mil por boneco). Agora a esfera de cada bola tem 12, 42 ou 162 pontos pelo
// tamanho dela na tela; um pedaço só é refeito por isso quando o zoom aumenta (diminuir não refaz nada). E a preparação
// monta o boneco aos poucos (um prazo por quadro, sem travar o 2.5D): a 2ª revisão (23/12) achou o Birim inteiro num
// quadro só, uns 36 ms aqui.

import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { Figure3D, detailFor, hullGeometry, mergedMaterials } from '../prototipos/pindorama-3d/js/figura3d.js';

const ball = (x: number, y: number, z: number, r: number) => ({ c: new THREE.Vector3(x, y, z), r });
// (o three entra sem tipos nos testes: tests/three.d.ts)
const tris = (g: { index: { count: number } | null } | null) => (g && g.index ? g.index.count / 3 : 0);

describe('o detalhe dos pedaços do boneco 3D', () => {
  it('pelo raio da maior bola na tela: menos de 4 px, o mais simples; menos de 10 px, o do meio; senão, o cheio', () => {
    const one = [ball(0, 0, 0, 10)];
    expect(detailFor(one, 0.3)).toBe(0); // 3 px
    expect(detailFor(one, 0.5)).toBe(1); // 5 px
    expect(detailFor(one, 0.99)).toBe(1); // 9,9 px
    expect(detailFor(one, 1.2)).toBe(2); // 12 px
    // (sem o tamanho da tela: o cheio, como antes)
    expect(detailFor(one)).toBe(2);
    expect(detailFor(one, 0)).toBe(2);
  });

  it('o pedaço de muitas bolas (a bermuda, o tronco) fica no máximo no do meio', () => {
    const many = Array.from({ length: 7 }, (_, i) => ball(i * 3, 0, 0, 20));
    expect(detailFor(many, 5)).toBe(1);
    expect(detailFor(many)).toBe(1);
    expect(detailFor(many, 0.1)).toBe(0);
  });

  it('o casco tem menos triângulos com menos detalhe, e o mesmo tamanho', () => {
    const piece = [ball(0, 0, 0, 10), ball(12, 0, 0, 8)];
    const t = [0, 1, 2].map((d) => tris(hullGeometry(piece, d)));
    expect(t[0]).toBeGreaterThan(0);
    expect(t[0]).toBeLessThan(t[1]);
    expect(t[1]).toBeLessThan(t[2]);
    const size = (d: number) => {
      const g = hullGeometry(piece, d)!;
      g.computeBoundingBox();
      return g.boundingBox!.max.x - g.boundingBox!.min.x;
    };
    // (de ponta a ponta: 10 + 12 + 8 = 30 cm; o mais simples encosta nos pontos da esfera, um pouco menor)
    expect(size(2)).toBeCloseTo(30, 0);
    expect(size(0)).toBeGreaterThan(30 * 0.85);
  });

  it('o zoom aumentou: refaz com mais detalhe; diminuiu: não refaz nada', () => {
    const mats = mergedMaterials(new THREE.Vector3(0, 1, 0));
    const fig = new Figure3D(mats);
    const parts = [{ key: 'braco|0', balls: [ball(0, 0, 100, 6), ball(0, 0, 80, 5)], mat: { base: '#c08060' } }];
    fig.update(parts, 0.3); // 1,8 px: o mais simples
    expect(fig.rebuilds).toBe(1);
    const low = fig.tris;
    fig.update(parts, 0.2);
    expect(fig.rebuilds).toBe(1);
    fig.update(parts, 2); // 12 px: o cheio
    expect(fig.rebuilds).toBe(2);
    expect(fig.tris).toBeGreaterThan(low);
    fig.update(parts, 0.3);
    expect(fig.rebuilds).toBe(2);
    fig.dispose();
    mats.toon.dispose();
    mats.ink.dispose();
  });
});

describe('o boneco 3D montado aos poucos (a preparação)', () => {
  const parts = Array.from({ length: 6 }, (_, i) => ({
    key: `peca|${i}`,
    balls: [ball(i * 30, 0, 100, 6), ball(i * 30, 0, 80, 5)],
    mat: { base: '#c08060' },
  }));
  const make = () => {
    const mats = mergedMaterials(new THREE.Vector3(0, 1, 0));
    return { mats, fig: new Figure3D(mats) };
  };
  const drop = ({ mats, fig }: ReturnType<typeof make>) => {
    fig.dispose();
    mats.toon.dispose();
    mats.ink.dispose();
  };

  it('com o prazo já vencido não monta nada (e não quebra: a malha fica vazia)', () => {
    const f = make();
    expect(f.fig.update(parts, 1, 0)).toBe(false);
    expect(f.fig.rebuilds).toBe(0);
    expect(f.fig.tris).toBe(0);
    drop(f);
  });

  it('aos poucos (um prazo por vez) chega no mesmo boneco que montado de uma vez', () => {
    const whole = make();
    expect(whole.fig.update(parts, 1)).toBe(true);
    const slow = make();
    // (um relógio que anda 1 ms a cada consulta: com 2 ms de prazo, cabem 2 cascos por vez)
    let t = 0;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => ++t);
    const results: boolean[] = [];
    try {
      for (let i = 0; i < 10 && !results[results.length - 1]; i++) results.push(slow.fig.update(parts, 1, t + 2));
    } finally {
      clock.mockRestore();
    }
    expect(results).toEqual([false, false, true]);
    // (o que ficou pronto antes não é refeito)
    expect(slow.fig.rebuilds).toBe(whole.fig.rebuilds);
    expect(slow.fig.tris).toBe(whole.fig.tris);
    drop(whole);
    drop(slow);
  });

  it('o pedaço que precisa de casco novo e não coube no prazo some até a próxima vez', () => {
    const f = make();
    f.fig.update(parts, 1);
    const all = f.fig.tris;
    // (a 1ª peça engordou: o casco dela tem de ser refeito)
    const fat = parts.map((p, i) => (i ? p : { ...p, balls: [ball(0, 0, 100, 9), ball(0, 0, 80, 7)] }));
    expect(f.fig.update(fat, 1, 0)).toBe(false);
    expect(f.fig.tris).toBeLessThan(all);
    expect(f.fig.update(fat, 1)).toBe(true);
    expect(f.fig.tris).toBe(all);
    drop(f);
  });
});
