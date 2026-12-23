// O teste 3D (prototipos/pindorama-3d/, da [arte]), etapa 2: a Toca 3D vem do MESMO mapa do 2.5D (caverna.tmj, lido
// pelo leitor do 2.5D, sem mudar nada). Na câmera de sempre, nenhuma pedra muda; girando, as pedras altas do lado da
// câmera abaixam (até 60%), para o Birim não sumir atrás da parede.

import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { MAX_WINDOWS, TOCA_AREA, rockThin, tocaRect } from '../prototipos/pindorama-3d/js/toca3d.js';

type Rect = { x0: number; y0: number; x1: number; y1: number };
type Rock = { kind: string; x: number; y: number; h: number };
type MapData = { areas: ({ name: string } & Rect)[]; props: Rock[] };

/** O mapa da caverna como o 2.5D lê (core/math.js e world/tmj.js de verdade). */
function loadCave(): MapData {
  const sandbox = { window: { PD: {} as { tmj?: { toMap(t: unknown): MapData } } }, performance: { now: () => 0 } };
  for (const file of ['core/math.js', 'world/tmj.js']) {
    runInNewContext(readFileSync(new URL(`../prototipos/pindorama-25d/js/${file}`, import.meta.url), 'utf8'), sandbox);
  }
  const tmj = JSON.parse(readFileSync(new URL('../public/assets/maps-iso/caverna.tmj', import.meta.url), 'utf8'));
  return sandbox.window.PD.tmj!.toMap(tmj);
}

const map = loadCave();
const R = tocaRect(map)!;
const rocks = map.props.filter((p) => p.kind === 'rocha' && p.x >= R.x0 && p.x <= R.x1 && p.y >= R.y0 && p.y <= R.y1);
const S = Math.SQRT1_2;
/** Para onde a câmera olha, no chão: a de sempre olha para o noroeste (−x, −y); girada 180°, para o sudeste. */
const FWD = { 0: { x: -S, y: -S }, 180: { x: S, y: S } };
const cx = (R.x0 + R.x1) / 2, cy = (R.y0 + R.y1) / 2;
/** O quanto a pedra está do lado da câmera (positivo) ou do outro lado (negativo). */
const towardCamera = (o: Rock, f: { x: number; y: number }) => -((o.x - cx) * f.x + (o.y - cy) * f.y);

describe('a Toca 3D', () => {
  it('vem da área "Toca da Cuca" do mapa de hoje', () => {
    expect(TOCA_AREA).toBe('Toca da Cuca');
    expect(R).toEqual({ x0: 3700, y0: 200, x1: 6300, y1: 2000 });
    expect(tocaRect({ areas: [] })).toBe(null);
    expect(rocks.length).toBe(44);
  });

  it('na câmera de sempre nenhuma pedra abaixa (nem depois de dar uma volta inteira)', () => {
    for (const o of rocks) {
      for (const f of [FWD[0], FWD[180], { x: 1, y: 0 }, { x: 0, y: -1 }]) {
        expect(rockThin(o, 0, f, R)).toBe(0);
        expect(rockThin(o, 2 * Math.PI, f, R)).toBe(0);
        expect(rockThin(o, -2 * Math.PI, f, R)).toBe(0);
      }
    }
  });

  it('girada 180°, as pedras altas do lado da câmera abaixam até 60%; as baixas e as de trás, não', () => {
    let lowered = 0, full = 0;
    for (const o of rocks) {
      const t = rockThin(o, Math.PI, FWD[180], R);
      expect(t).toBeGreaterThanOrEqual(0);
      expect(t).toBeLessThanOrEqual(0.6 + 1e-12);
      if (o.h <= 150) expect(t).toBe(0);
      if (t > 0) {
        lowered++;
        expect(towardCamera(o, FWD[180])).toBeGreaterThan(0);
      }
      if (t > 0.6 - 1e-9) full++;
    }
    expect(lowered).toBeGreaterThan(0);
    expect(full).toBeGreaterThan(0);
    expect(lowered).toBeLessThan(rocks.length);
  });

  it('abaixa aos poucos (até 45° de giro) e igual para os dois lados', () => {
    const o = { x: R.x0 + 100, y: R.y0 + 100, h: 400 }; // no canto noroeste: na frente da câmera girada 180°
    const f = FWD[180];
    const t = [0, Math.PI / 16, Math.PI / 8, Math.PI / 4, Math.PI / 2, Math.PI].map((a) => rockThin(o, a, f, R));
    for (let i = 1; i < t.length; i++) expect(t[i]).toBeGreaterThanOrEqual(t[i - 1]);
    expect(t[1]).toBeGreaterThan(0);
    expect(t[3]).toBeCloseTo(0.6, 12);
    expect(t[5]).toBeCloseTo(0.6, 12);
    for (const a of [0.1, 0.5, 1, 2, 3]) expect(rockThin(o, -a, f, R)).toBe(rockThin(o, a, f, R));
    expect(rockThin(o, Math.PI, f, null)).toBe(0);
  });

  it('as janelas cabem no shader', () => {
    expect(MAX_WINDOWS).toBe(6);
  });
});
