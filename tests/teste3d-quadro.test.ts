// O teste 3D (prototipos/pindorama-3d/, da [arte]), etapa 2: os objetos parados da Toca (estantes, barris, caixote,
// caldeirão, cogumelos) vão todos numa tela só (quadro3d.js, StaticBoards), arrumados em prateleiras. Ninguém pode
// encostar no outro (a beirada de um vazaria no vizinho) nem sair da tela; o que não cabe fica de fora (vira um quadro
// comum).

import { describe, expect, it } from 'vitest';
import { packShelves } from '../prototipos/pindorama-3d/js/quadro3d.js';

type Size = { w: number; h: number };
const overlap = (a: { x: number; y: number } & Size, b: { x: number; y: number } & Size) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe('a tela dos objetos parados', () => {
  it('cabe todo mundo sem encostar, dentro da tela', () => {
    // os tamanhos de uma Toca de verdade (px, densidade 2): estantes, caldeirão, barris, caixote e 7 cogumelos
    const sizes: Size[] = [
      { w: 560, h: 600 }, { w: 560, h: 600 }, { w: 600, h: 520 }, { w: 180, h: 260 }, { w: 180, h: 260 }, { w: 220, h: 200 },
      ...Array.from({ length: 7 }, () => ({ w: 200, h: 160 })),
    ];
    const pad = 2;
    const { at, height } = packShelves(sizes, 2048, 4096, pad);
    expect(at.every(Boolean)).toBe(true);
    const boxes = at.map((p, i) => ({ ...p!, w: sizes[i].w + pad, h: sizes[i].h + pad }));
    for (const b of boxes) {
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.y).toBeGreaterThanOrEqual(0);
      expect(b.x + b.w).toBeLessThanOrEqual(2048);
      expect(b.y + b.h).toBeLessThanOrEqual(height);
    }
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) expect(overlap(boxes[i], boxes[j])).toBe(false);
    // (as prateleiras não desperdiçam: a altura usada é bem menos que a soma das alturas)
    expect(height).toBeLessThan(1400);
  });

  it('o que não cabe fica de fora (largo demais, ou passou da altura)', () => {
    const r = packShelves([{ w: 3000, h: 10 }, { w: 100, h: 100 }], 2048, 4096);
    expect(r.at[0]).toBe(null);
    expect(r.at[1]).not.toBe(null);
    const tall = packShelves([{ w: 2000, h: 300 }, { w: 2000, h: 300 }, { w: 2000, h: 300 }], 2048, 700);
    expect(tall.at.filter(Boolean).length).toBe(2);
    expect(tall.height).toBeLessThanOrEqual(700);
  });

  it('a mesma arrumação para os mesmos tamanhos (a tela não pisca)', () => {
    const sizes = [{ w: 300, h: 200 }, { w: 300, h: 200 }, { w: 120, h: 90 }];
    expect(packShelves(sizes, 512, 1024)).toEqual(packShelves(sizes, 512, 1024));
  });
});
