// O teste 3D (prototipos/pindorama-3d/, da [arte]), etapa 2: a luz da Toca (luz3d.js). A queda da luz do fogo (a mesma
// conta no JavaScript e nos shaders), o tremor das chamas, a luz que soma sem estourar o branco e o escuro do 2.5D aberto
// pelo fogo: sem fogo, a conta é exatamente a do 2.5D (a camada por cima, "source-over"); com fogo, só o tom escuro abre
// (até 77%) e as cores dos brilhos (a poção verde, os cogumelos, a luz da Cuca) ficam.
//
// Os shaders não rodam em node: o teste confere que o texto deles tem a mesma conta que as cópias daqui, e as cópias
// mostram o que a conta faz.

import { describe, expect, it } from 'vitest';
import { LIGHT, LIGHT_GLSL, MAX_GROUPS, MAX_SPHERES, darkTint, fireFall, fireFlicker, waterOnScreen } from '../prototipos/pindorama-3d/js/luz3d.js';

const flat = (s: string) => s.replace(/\s+/g, ' ');
type V3 = [number, number, number];
type V4 = [number, number, number, number];

/** O `darken` do shader, igual: `srgb` = a cor do 3D; `D` = a camada do 2.5D (pré-multiplicada, como sai do canvas). */
function darken(srgb: V3, D: V4, E: number, open: number, tint: V3): V3 {
  const k = 1 - open * (1 - Math.exp(-3.2 * E));
  return srgb.map((c, i) => c * (1 - D[3] * k) + Math.max(D[i] - D[3] * tint[i] * (1 - k), 0)) as V3;
}
/** A camada por cima (pré-multiplicada), como o canvas do 2.5D faz. */
const sourceOver = (srgb: V3, D: V4): V3 => srgb.map((c, i) => c * (1 - D[3]) + D[i]) as V3;
/** O `fireAdd` do shader, igual (num canal): a luz do fogo soma e satura macio, sem passar do branco. */
const fireAdd = (lin: number, fire: number, E: number, gain: number) => 1 - (1 - lin) * Math.exp(-lin * fire * E * gain);

/** Números de mentira, sempre os mesmos (o teste não pode mudar de uma vez para a outra). */
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

describe('a luz do fogo (teste 3D)', () => {
  it('cai com a distância: tudo no pé do fogo, metade a 3,8 m e nada a partir de 14 m', () => {
    expect(fireFall(0)).toBe(1);
    expect(fireFall(LIGHT.uFireHalf.value)).toBeCloseTo(0.5, 10);
    expect(fireFall(LIGHT.uFireR.value)).toBe(0);
    expect(fireFall(LIGHT.uFireR.value * 2)).toBe(0);
    let last = Infinity;
    for (let d = 0; d <= LIGHT.uFireR.value; d += 5) {
      const f = fireFall(d);
      expect(f).toBeLessThanOrEqual(last);
      last = f;
    }
  });

  it('o JavaScript e os shaders fazem a mesma conta da queda e da soma da luz', () => {
    const glsl = flat(LIGHT_GLSL);
    expect(glsl).toContain('float q = d / uFireHalf; return (1.0 - smoothstep(0.75 * uFireR, uFireR, d)) / (1.0 + q * q);');
    expect(glsl).toContain('return 1.0 - (1.0 - lin) * exp(-lin * uFireColor * (E * uFireGain));');
  });

  it('as chamas tremem entre 87% e 113%', () => {
    let lo = Infinity, hi = -Infinity;
    for (let t = 0; t < 20; t += 0.003) {
      lo = Math.min(lo, fireFlicker(t));
      hi = Math.max(hi, fireFlicker(t));
    }
    expect(lo).toBeGreaterThanOrEqual(0.87);
    expect(hi).toBeLessThanOrEqual(1.13);
    expect(hi - lo).toBeGreaterThan(0.15);
  });

  it('a luz soma sem passar do branco, e o preto continua preto', () => {
    const gain = LIGHT.uFireGain.value;
    for (const lin of [0, 0.01, 0.1, 0.5, 0.9, 1]) {
      for (const E of [0, 0.05, 0.5, 5, 50]) {
        const c = fireAdd(lin, 1, E, gain);
        expect(c).toBeGreaterThanOrEqual(lin - 1e-12);
        expect(c).toBeLessThanOrEqual(1 + 1e-12);
      }
    }
    expect(fireAdd(0, 1, 50, gain)).toBe(0);
  });
});

describe('o escuro do 2.5D no 3D', () => {
  const glsl = flat(LIGHT_GLSL);
  const tint: V3 = [4 / 255, 14 / 255, 18 / 255];
  const rnd = seeded(2112);
  const samples = Array.from({ length: 200 }, () => {
    const a = rnd();
    const srgb: V3 = [rnd(), rnd(), rnd()];
    // a camada: o tom escuro com alfa a, às vezes com um brilho colorido somado (sem passar de 1)
    const glow: V3 = rnd() < 0.5 ? [0, 0, 0] : [rnd() * 0.3, rnd() * 0.3, rnd() * 0.3];
    const D = [0, 1, 2].map((i) => Math.min(1, a * tint[i] + glow[i])) as number[];
    return { srgb, D: [D[0], D[1], D[2], a] as V4, glow };
  });

  it('o shader tem a mesma conta (a abertura pelo fogo e a camada por cima)', () => {
    expect(glsl).toContain('float k = 1.0 - uDarkOpen * (1.0 - exp(-3.2 * E));');
    expect(glsl).toContain('return srgb * (1.0 - D.a * k) + max(D.rgb - D.a * uDarkTint * (1.0 - k), 0.0);');
  });

  it('sem a luz do fogo, é exatamente a conta do 2.5D (a camada por cima)', () => {
    for (const { srgb, D } of samples) {
      const got = darken(srgb, D, 0, LIGHT.uDarkOpen.value, tint);
      const want = sourceOver(srgb, D);
      for (let i = 0; i < 3; i++) expect(got[i]).toBeCloseTo(want[i], 12);
    }
  });

  it('com ?escuro=igual (abertura 0), é a do 2.5D mesmo perto do fogo', () => {
    for (const { srgb, D } of samples) {
      const got = darken(srgb, D, 40, 0, tint);
      const want = sourceOver(srgb, D);
      for (let i = 0; i < 3; i++) expect(got[i]).toBeCloseTo(want[i], 12);
    }
  });

  it('perto do fogo, o escuro abre até 77% e a cor dos brilhos fica inteira', () => {
    expect(LIGHT.uDarkOpen.value).toBe(0.77);
    const k = 1 - LIGHT.uDarkOpen.value;
    for (const { srgb, D, glow } of samples) {
      if (D.slice(0, 3).some((v) => v >= 1)) continue; // (o brilho cortado no 1 não tem como sair inteiro)
      const got = darken(srgb, D, 1e3, LIGHT.uDarkOpen.value, tint);
      // = a camada escura com 23% da força, mais o brilho inteiro
      for (let i = 0; i < 3; i++) expect(got[i]).toBeCloseTo(srgb[i] * (1 - D[3] * k) + D[3] * k * tint[i] + glow[i], 9);
    }
  });

  it('o tom escuro começa no da caverna (o mesmo do 2.5D) e muda com a noite', () => {
    const t = LIGHT.uDarkTint.value;
    expect([t.x, t.y, t.z].map((v: number) => Math.round(v * 255))).toEqual([4, 14, 18]);
  });

  // a conta do _drawAtmosphere do 2.5D (view.js): o escuro da caverna rgba(4, 14, 18), até 0,7 (dark × 1,15), e o da
  // noite rgba(6, 12, 34), até 0,78 (night × 0,78); cada um só a partir de 0,01. O tom é a mistura pelo peso de cada um
  const tintOf = (atm: { dark?: number; night?: number } | null) => darkTint(atm).map((v: number) => Math.round(v * 255 * 100) / 100);
  it('o tom de dia, na caverna: o escuro da caverna puro', () => {
    expect(tintOf({ dark: 0.82, night: 0 })).toEqual([4, 14, 18]);
    // (a noite abaixo de 0,01 o 2.5D nem desenha)
    expect(tintOf({ dark: 0.82, night: 0.009 })).toEqual([4, 14, 18]);
  });

  // a camada do 2.5D como o canvas faz: o escuro da caverna (alfa a) e, por cima, a noite (alfa n), source-over; o tom
  // é a cor sobre o alfa (sem a parte que passa dele, que é o brilho)
  const layerTone = (dark: number, night: number) => {
    const a = dark >= 0.01 ? Math.min(0.7, dark * 1.15) : 0;
    const n = night >= 0.01 ? Math.min(0.78, night * 0.78) : 0;
    const cave = [4, 14, 18], sky = [6, 12, 34];
    const alpha = n + a * (1 - n);
    return cave.map((c, i) => (alpha > 0 ? (sky[i] * n + c * a * (1 - n)) / alpha : c));
  };
  it('o tom de noite: o da camada que o 2.5D pinta (a noite por cima do escuro da caverna)', () => {
    expect(tintOf({ dark: 0, night: 1 })).toEqual([6, 12, 34]);
    // a Toca de noite (caverna 0,7 e noite 0,78): a noite pesa 0,78 / (0,78 + 0,7 × 0,22) = 0,835
    expect(tintOf({ dark: 0.82, night: 1 })).toEqual(layerTone(0.82, 1).map((v) => Math.round(v * 100) / 100));
    expect(tintOf({ dark: 0.82, night: 1 })[2]).toBeCloseTo(18 + 16 * (0.78 / (0.78 + 0.7 * 0.22)), 1);
    // no meio (o anoitecer, um escuro fraco) também
    for (const [dark, night] of [[0.82, 0.3], [0.82, 0.6], [0.3, 0.2], [0.05, 0.9], [0.5, 0.012]]) {
      const want = layerTone(dark, night);
      tintOf({ dark, night }).forEach((v: number, i: number) => expect(v).toBeCloseTo(want[i], 1));
    }
  });

  it('sem escuro nenhum (ou sem a hora), o da caverna', () => {
    expect(tintOf({ dark: 0, night: 0 })).toEqual([4, 14, 18]);
    expect(tintOf(null)).toEqual([4, 14, 18]);
  });

  it('as bolas das sombras dos bonecos cabem nos números do shader', () => {
    expect(glsl).toContain(`uniform vec4 uSph[${MAX_SPHERES}];`);
    expect(glsl).toContain(`uniform vec4 uGrp[${MAX_GROUPS}];`);
    expect(glsl).toContain(`uniform vec2 uGrpIdx[${MAX_GROUPS}];`);
    expect(glsl).toContain(`for (int g = 0; g < ${MAX_GROUPS}; g++)`);
    expect(LIGHT.uSph.value.length).toBe(MAX_SPHERES);
    expect(LIGHT.uGrp.value.length).toBe(MAX_GROUPS);
    expect(LIGHT.uGrpIdx.value.length).toBe(MAX_GROUPS);
  });
});

// O reflexo das luzes da noite só existe em cima da água, mas o 2.5D monta as faixas inteiras e recorta no fim. Na Toca a
// água nunca está na tela: essa conta diz isso antes (1 a 1,7 ms por quadro no celular imitado, 26/12).
describe('tem água na tela?', () => {
  // uma água de mentira: os pontos dela em cm; a tela de 800 × 400 px, 0,5 px por cm, com o canto em `at`
  const agua = (pts: [number, number][]) => ({
    screenWater: (_: null, toScreen: (x: number, y: number) => { x: number; y: number }) => {
      for (const [x, y] of pts) toScreen(x, y);
      return pts.length ? {} : null;
    },
  });
  const pool: [number, number][] = [[0, 0], [600, 0], [600, 300], [0, 300]];
  const see = (pts: [number, number][], at: { x: number; y: number }) => waterOnScreen(agua(pts), null, (x, y) => ({ x: x * 0.5 - at.x, y: y * 0.5 - at.y }), 800, 400);

  it('sem água por perto, não', () => {
    expect(see([], { x: 0, y: 0 })).toBe(false);
  });

  it('com água na tela, encostando nela ou em volta dela toda, sim', () => {
    expect(see(pool, { x: 0, y: 0 })).toBe(true);
    expect(see(pool, { x: 290, y: 140 })).toBe(true);
    expect(see(pool, { x: -790, y: -390 })).toBe(true);
    // (o lago maior que a tela, com nenhum ponto dentro dela)
    expect(see([[-9000, -9000], [9000, -9000], [9000, 9000], [-9000, 9000]], { x: 0, y: 0 })).toBe(true);
  });

  it('com a água toda para fora de qualquer lado, não; a menos de 16 px, ainda sim', () => {
    for (const at of [{ x: 320, y: 0 }, { x: -820, y: 0 }, { x: 0, y: 170 }, { x: 0, y: -420 }]) expect(see(pool, at)).toBe(false);
    for (const at of [{ x: 310, y: 0 }, { x: -810, y: 0 }, { x: 0, y: 160 }, { x: 0, y: -410 }]) expect(see(pool, at)).toBe(true);
  });
});
