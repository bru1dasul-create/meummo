// O teste 3D (prototipos/pindorama-3d/, da [arte]), etapa 2: a qualidade (qualidade3d.js). `?q3d=` fixa o nível; sem
// ele, começa na alta e só desce: espera 5 s, olha a mediana do tempo entre quadros a cada 3 s e, passou de 28 ms, desce
// um nível. Nunca sobe na mesma sessão (sem gangorra).

import { describe, expect, it } from 'vitest';
import { AUTO, AutoQuality, LEVEL_DPR, LEVELS, levelFromUrl, median } from '../prototipos/pindorama-3d/js/qualidade3d.js';

/** Quadros de `ms` durante `seconds` segundos a partir de `t0`: as descidas e o tempo no fim. */
function run(q: AutoQuality, t0: number, seconds: number, ms: number) {
  const drops: string[] = [];
  let t = t0;
  while (t < t0 + seconds * 1000) {
    t += ms;
    const r = q.note(ms, t);
    if (r) drops.push(r);
  }
  return { drops, t };
}

describe('a qualidade do teste 3D', () => {
  it('o endereço fixa o nível (os nomes ou o 1, 2 e 3 de antes)', () => {
    expect(levelFromUrl('?3d&q3d=media')).toBe('media');
    expect(levelFromUrl('#3d&q3d=BAIXA')).toBe('baixa');
    expect(levelFromUrl('?fps&q3d=1')).toBe('alta');
    expect(levelFromUrl('?q3d=3')).toBe('baixa');
    expect(levelFromUrl('?q3d=4')).toBe(null);
    expect(levelFromUrl('?3d&fps')).toBe(null);
    expect(levelFromUrl('')).toBe(null);
  });

  it('a alta tem a nitidez do 2.5D (2×) e cada nível é menos denso que o anterior', () => {
    expect(LEVELS).toEqual(['alta', 'media', 'baixa']);
    expect(LEVEL_DPR.alta).toBe(2);
    expect(LEVEL_DPR.media).toBeLessThan(LEVEL_DPR.alta);
    expect(LEVEL_DPR.baixa).toBeLessThan(LEVEL_DPR.media);
    expect(LEVEL_DPR.baixa).toBeGreaterThanOrEqual(1);
  });

  it('espera 5 s antes de medir (a compilação e o chão não contam)', () => {
    const q = new AutoQuality();
    expect(run(q, 0, AUTO.waitMs / 1000 - 0.1, 50).drops).toEqual([]);
    expect(q.level).toBe('alta');
  });

  it('quadro lento (mediana acima de 28 ms) desce um nível a cada 3 s, até a baixa, e para', () => {
    const q = new AutoQuality();
    const a = run(q, 0, 8.1, 40);
    expect(a.drops).toEqual(['media']);
    const b = run(q, a.t, 3, 40);
    expect(b.drops).toEqual(['baixa']);
    expect(run(q, b.t, 12, 40).drops).toEqual([]);
    expect(q.level).toBe('baixa');
    expect(q.drops).toBe(2);
  });

  it('lento só na espera e rápido depois: não desce (a espera não conta)', () => {
    const q = new AutoQuality();
    const a = run(q, 0, AUTO.waitMs / 1000, 40);
    expect(a.drops).toEqual([]);
    // (uma janela inteira e mais um pouco a 25 ms)
    expect(run(q, a.t, AUTO.windowMs / 1000 + 0.2, 25).drops).toEqual([]);
    expect(q.level).toBe('alta');
  });

  it('60 quadros por segundo nunca desce, e 28 ms certinho também não', () => {
    const q = new AutoQuality();
    expect(run(q, 0, 30, 16.7).drops).toEqual([]);
    const r = new AutoQuality();
    expect(run(r, 0, 30, 28).drops).toEqual([]);
    expect(q.level).toBe('alta');
  });

  it('nunca sobe: depois de descer, quadro rápido não volta', () => {
    const q = new AutoQuality();
    const a = run(q, 0, 8.1, 40);
    expect(a.drops).toEqual(['media']);
    expect(run(q, a.t, 30, 10).drops).toEqual([]);
    expect(q.level).toBe('media');
  });

  it('um intervalo enorme (a aba parada) não conta', () => {
    const q = new AutoQuality();
    expect(run(q, 0, 30, 600).drops).toEqual([]);
    expect(q.level).toBe('alta');
  });

  it('parar o 3D (sair da Toca, ver o 2.5D) recomeça a espera', () => {
    const q = new AutoQuality();
    const a = run(q, 0, 4, 40);
    q.pause();
    const b = run(q, a.t + 10_000, 4.9, 40);
    expect(b.drops).toEqual([]);
    expect(run(q, b.t, 3.3, 40).drops).toEqual(['media']);
  });

  it('o nível fixado no endereço nunca muda', () => {
    const q = new AutoQuality('media', true);
    expect(run(q, 0, 30, 100).drops).toEqual([]);
    expect(q.level).toBe('media');
  });

  it('a mediana', () => {
    expect(median([])).toBe(0);
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });
});
