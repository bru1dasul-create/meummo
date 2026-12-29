// O teste 3D (prototipos/pindorama-3d/, da [arte]), etapa 3: o que a comparação ponto a ponto (teste3d-cuca-igual) não vê,
// porque ela só olha as cores opacas e não tem placa de vídeo: a sombra e o brilho de cada peça, a transparência, os
// brilhos em volta, a subida das listas para a placa e a conta do contorno no material.

import { describe, expect, it } from 'vitest';
import { Bicho3D } from '../prototipos/pindorama-3d/js/bicho3d.js';
import { AFTER, captureCreature, parseColor } from '../prototipos/pindorama-3d/js/gravacao3d.js';
import type { CaptureFrame, CaptureItem } from '../prototipos/pindorama-3d/js/gravacao3d.js';
import { INK_MAX } from '../prototipos/pindorama-3d/js/pintura3d.js';
import { DEG, EYE, MORE, POSES, fight, hit, loadPD, mats, near, pullOf, sent, step, turnedView } from './teste3d-cuca-helpers';
import type { Sent } from './teste3d-cuca-helpers';

const ALL = { ...POSES, ...MORE, golpe: hit };
type Num = ArrayLike<number>;
/** O que o Bicho3D guarda por dentro: as listas, antes de subirem. */
type Inside = { out: { n: number; ni: number } & Record<'N' | 'C0' | 'C1' | 'C2' | 'I', Num> } & Record<string, (...a: unknown[]) => void>;
/** A malha do quadro `fr` e os pontos dela que cada peça fez (de `v0` a `v1`), na ordem em que são montadas. */
function built(fr: CaptureFrame): { m: Sent; list: { it: CaptureItem; v0: number; v1: number }[] } {
  const b = new Bicho3D(mats()), I = b as unknown as Inside, list: { it: CaptureItem; v0: number; v1: number }[] = [];
  for (const k of ['_volume', '_limb', '_tubeAlong', '_oval', '_poly', '_line', '_fur', '_glow']) {
    const own = I[k];
    I[k] = (...a) => {
      const v0 = I.out.n;
      own.apply(b, a);
      list.push({ it: fr.items[fr.seq[list.length]], v0, v1: I.out.n });
    };
  }
  b.update(fr);
  expect(list).toHaveLength(fr.nseq);
  return { m: sent(b), list };
}
/** `top` (rgba) por cima da cor opaca `under`, como o canvas pinta. */
const over = (top: string, under: Num) => {
  const c = parseColor(top)!;
  return [0, 1, 2].map((j) => c[j] * c[3] + under[j] * (1 - c[3]));
};
const rgb = (C: Num, v: number) => [C[v * 4], C[v * 4 + 1], C[v * 4 + 2]];
const like = (a: Num, b: Num) => [0, 1, 2].every((j) => Math.abs(a[j] - b[j]) < 1.5);
const lum = (c: Num) => 0.3 * c[0] + 0.6 * c[1] + 0.1 * c[2];

describe('a luz da Cuca 3D é a do desenho 2.5D', () => {
  it('cada peça tem a cor, a transparência, a sombra e o brilho que o 2.5D pinta', () => {
    const W = loadPD();
    const seen = { volume: 0, dentro: 0, porCima: 0, solta: 0, transparente: 0 };
    let flat = 0, smooth = 0;
    for (const [name, set] of Object.entries(ALL)) {
      const c = W.create(30 * DEG);
      set(c);
      const fr = captureCreature(W.PD, c, turnedView(W, 0)), { m, list } = built(fr);
      for (const { it, v0, v1 } of list) {
        // (o clarão, no teste de baixo; o risco todo do lado de lá do volume não vira malha)
        if (it.kind === 'glow' || v0 === v1) continue;
        // (o volume da peça: ela mesma, ou o dono do detalhe)
        const own = it.look ? it : it.owner >= 0 ? fr.items[it.owner] : null, look = own && (own.tint ?? own.look)!;
        const col = it.look ? parseColor(look!.base)! : it.col!, at = `${name}, peça ${it.id} (${it.kind})`;
        // (um ponto do preenchimento: sem ser do contorno nem do brilho em volta)
        const alpha = it.look ? 255 : it.a * 255;
        let v = v0;
        while (v < v1 && !(like(rgb(m.C0, v), col) && !m.C1[v * 4 + 3] && Math.abs(m.C0[v * 4 + 3] - alpha) < 1.5)) v++;
        expect(v, `${at}: sem a cor e a transparência dela na malha`).toBeLessThan(v1);
        if (!it.look && it.a < 0.9) seen.transparente++;
        // (o olho é pintado depois da sombra do rosto: nunca escurece com ele)
        if (own && it.col && near(it.col, EYE)) expect(it.shaded, `${at}: o olho`).toBe(false);
        const dark = rgb(m.C1, v), light = rgb(m.C2, v);
        if (it.look || it.shaded) {
          // o volume e o que é pintado dentro dele: a meia-lua de sombra e a faixa de brilho dele por cima
          expect(like(dark, over(look!.shade!, col)), `${at}: a sombra`).toBe(true);
          expect(like(light, over(look!.light!, col)), `${at}: o brilho`).toBe(true);
          seen[it.look ? 'volume' : 'dentro']++;
          // (a luz lisa do volume, e não a da face chata do casco: a beirada da sombra em cima do detalhe sairia em degraus.
          // De lado: de cima para baixo, a da saia é mesmo a mesma)
          if (it.kind === 'ell' || it.kind === 'poly') {
            for (let i = v0 + 1; i < v1; i++) {
              const [dx, dy, dz] = [0, 1, 2].map((j) => Math.abs(m.P[i * 3 + j] - m.P[i * 3 - 3 + j]));
              if (dy > Math.hypot(dx, dz) || dx + dy + dz < 0.2) continue;
              if ([0, 1, 2].every((j) => Math.abs(m.N[i * 3 + j] - m.N[i * 3 - 3 + j]) < 0.01)) flat++;
              else smooth++;
            }
          }
        } else if (own || it.group === AFTER || it.kind === 'line' || it.kind === 'ring') {
          // o que é pintado depois da sombra (os olhos, as garras), no ar ou em risco: a cor lisa
          expect([like(dark, col), like(light, col)], at).toEqual([true, true]);
          seen.porCima++;
        } else if (it.ink > 0 && it.a > 0.9 && Math.hypot(it.pts[1].x - it.pts[0].x, it.pts[1].y - it.pts[0].y, it.pts[1].z - it.pts[0].z) > 3) {
          // (a concha: sem volume no 2.5D, um tom de cada lado)
          expect([lum(dark) < lum(col), lum(light) > lum(col)], at).toEqual([true, true]);
          seen.solta++;
        }
      }
    }
    for (const [k, n] of Object.entries(seen)) expect(n, k).toBeGreaterThan(5);
    expect(smooth).toBeGreaterThan(500);
    expect(flat / smooth, 'os detalhes com a luz da face chata').toBeLessThan(0.3);
  });

  it('o brilho em volta (os olhos, as notas) apaga da beirada para fora, e o clarão soma luz', () => {
    const W = loadPD();
    let halos = 0, glows = 0;
    for (const set of [POSES.parada, POSES.cantando, POSES.aviso, MORE.sumindo]) {
      const c = W.create(30 * DEG);
      set(c);
      const { m, list } = built(captureCreature(W.PD, c, turnedView(W, 0)));
      for (const { it, v0, v1 } of list) {
        const alphas = Array.from({ length: v1 - v0 }, (_, i) => m.C0[(v0 + i) * 4 + 3]);
        if (it.kind === 'glow') {
          expect([alphas[0], alphas[alphas.length - 1]].map((a) => Math.round(a / 2.55) / 100)).toEqual([it.col![3], it.glowCol![3]].map((a) => Math.round(a * it.a * 100) / 100));
          for (let v = v0; v < v1; v++) expect(m.C2[v * 4 + 3] > 0).toBe(it.add);
          glows++;
        } else if (it.glow > 0) {
          // (os primeiros pontos dela são os do brilho: a cor dele, com a força no meio e nada na ponta)
          const own = alphas.filter((_, i) => i < 12);
          expect(like(rgb(m.C0, v0), it.glowCol!)).toBe(true);
          expect(alphas.some((a) => a === 0)).toBe(true);
          expect(Math.max(...own)).toBeGreaterThan(5);
          expect(Math.max(...own)).toBeLessThan(200);
          halos++;
        }
      }
    }
    expect(halos).toBeGreaterThan(8);
    expect(glows).toBeGreaterThan(1);
  });
});

/**
 * Os dois anéis de pontos da saia (o preenchimento dela, sem o contorno): de cada um, os pontos do lado da câmera, da
 * esquerda para a direita na tela, com o lugar (-1 a 1, de uma beirada à outra) e a luz (o quanto olha para ela).
 */
function skirtRings(fr: CaptureFrame): { at: number; lit: number; up: number }[][] {
  const { m, list } = built(fr), { it, v0 } = list.find((x) => x.it.kind === 'vol' && x.it.np === 32)!;
  const light = mats().color.uniforms.uLight.value as { x: number; y: number; z: number }, V = fr.view!, h = Math.hypot(V.x, V.y);
  const dots = Array.from({ length: it.np }, (_, i) => {
    const [x, y, z] = [0, 1, 2].map((j) => m.P[(v0 + i) * 3 + j]), [nx, ny, nz] = [0, 1, 2].map((j) => m.N[(v0 + i) * 3 + j]);
    return { side: (x * V.y - z * V.x) / h, high: y, lit: nx * light.x + ny * light.y + nz * light.z, up: ny, front: nx * V.x + nz * V.y + ny * V.z > 0 };
  });
  const mid = (Math.max(...dots.map((d) => d.high)) + Math.min(...dots.map((d) => d.high))) / 2;
  return [true, false].map((top) => {
    const ring = dots.filter((d) => d.high > mid === top), lo = Math.min(...ring.map((d) => d.side)), hi = Math.max(...ring.map((d) => d.side));
    return ring.filter((d) => d.front).map((d) => ({ at: (2 * d.side - lo - hi) / (hi - lo), lit: d.lit, up: d.up })).sort((p, q) => p.at - q.at);
  });
}

describe('a luz da saia (um cone em pé, com uma tampa que o corpo esconde)', () => {
  const SHADE = mats().color.uniforms.uShadeAt.value as number;
  /** Onde, da esquerda para a direita, a sombra começa num anel. */
  const starts = (ring: { at: number; lit: number }[]) => {
    const i = ring.findIndex((d, k) => k > 0 && ring[k - 1].lit > SHADE && d.lit <= SHADE);
    return i < 0 ? NaN : ring[i - 1].at + ((ring[i - 1].lit - SHADE) / (ring[i - 1].lit - ring[i].lit)) * (ring[i].at - ring[i - 1].at);
  };

  it('na câmera de sempre, a sombra é uma faixa do lado direito, da mesma largura de cima a baixo', () => {
    const W = loadPD();
    for (const [name, set] of Object.entries({ parada: POSES.parada, mexendo: POSES.mexendo, aviso: POSES.aviso, chefe: POSES.chefe })) {
      const c = W.create(45 * DEG);
      set(c);
      const [top, low] = skirtRings(captureCreature(W.PD, c, turnedView(W, 0))).map(starts);
      // (sem a tampa na conta dos lados e sem a luz dela, tomava metade da saia; com ela só em cima, virava uma cúpula)
      expect(top, `${name}, em cima`).toBeGreaterThan(0.3);
      expect(top, `${name}, em cima`).toBeLessThan(0.8);
      expect(Math.abs(top - low), `${name}: em cima ${top}, embaixo ${low}`).toBeLessThan(0.12);
    }
  });

  it('o avental acompanha a curva da saia (senão a sombra dela virava uma faixa larga na beirada dele)', () => {
    const W = loadPD();
    for (const deg of [0, 45, 315]) {
      const c = W.create(45 * DEG);
      POSES.parada(c);
      const fr = captureCreature(W.PD, c, turnedView(W, deg)), { m, list } = built(fr);
      const skirt = list.find((x) => x.it.kind === 'vol' && x.it.np === 32)!.it.id;
      const size = (it: CaptureItem) => Math.hypot(it.pts[2].x - it.pts[0].x, it.pts[2].y - it.pts[0].y, it.pts[2].z - it.pts[0].z);
      const apron = list.filter((x) => x.it.kind === 'poly' && x.it.owner === skirt && x.it.np === 4).sort((p, q) => size(q.it) - size(p.it))[0];
      expect(size(apron.it), `${deg}°`).toBeGreaterThan(50);
      // (em cada triângulo dele a luz vira pouco: até 34° cortado em pedaços de 7 cm, mais de 70° com um pedaço só)
      let worst = 0;
      for (let t = 0; t < m.I.length; t += 3) {
        const v = [m.I[t], m.I[t + 1], m.I[t + 2]];
        if (v.some((k) => k < apron.v0 || k >= apron.v1)) continue;
        for (const [p, q] of [[v[0], v[1]], [v[1], v[2]], [v[2], v[0]]]) {
          const dot = [0, 1, 2].reduce((n, j) => n + m.N[p * 3 + j] * m.N[q * 3 + j], 0), len = (k: number) => Math.hypot(m.N[k * 3], m.N[k * 3 + 1], m.N[k * 3 + 2]);
          worst = Math.max(worst, Math.acos(Math.min(1, dot / (len(p) * len(q)))) / DEG);
        }
      }
      expect(worst, `${deg}°`).toBeGreaterThan(3);
      expect(worst, `${deg}°`).toBeLessThan(45);
    }
  });

  it('caindo e levantando, a luz dela anda aos poucos, sem salto', () => {
    const W = loadPD();
    let turn = 0;
    for (const act of ['die', 'wake']) {
      const c = W.create(45 * DEG);
      step(c, 1);
      if (act === 'wake') {
        c.faintNow();
        step(c, 1);
      }
      c.action(act, c.yaw);
      const at = () => skirtRings(captureCreature(W.PD, c, turnedView(W, 0))).map((ring) => ring.reduce((n, d) => n + d.up, 0) / ring.length);
      let was = at();
      const first = was;
      for (let i = 0; i < 90; i++) {
        step(c, 1 / 60);
        const now = at();
        now.forEach((up, k) => expect(Math.abs(up - was[k]), `${act}, quadro ${i}`).toBeLessThan(0.12));
        was = now;
      }
      turn = Math.max(turn, Math.abs(was[0] - first[0]));
    }
    // (no chão, a saia vira um cone baixo: a luz dela muda de verdade)
    expect(turn).toBeGreaterThan(0.2);
  });
});

describe('a Cuca 3D no chão', () => {
  it('caída, o contorno de baixo fica acima do chão (ele alarga para baixo na tela, e o chão o cortaria)', () => {
    const W = loadPD();
    let near = 0;
    for (const zoom of [0.32, 1]) {
      for (const set of [POSES.caida, POSES.parada, POSES.chefe]) {
        const c = W.create(30 * DEG);
        set(c);
        const fr = captureCreature(W.PD, c, turnedView(W, 0), null, zoom), { m } = built(fr);
        for (let v = 0; v < m.P.length / 3; v++) {
          const ink = (m.C1[v * 4 + 3] / 255) * INK_MAX * fr.size, high = m.P[v * 3 + 1] - fr.foot.z;
          if (!ink) continue;
          // (do lado da sombra ele alarga 1,5 vez; descer 1 cm na tela é descer cos 30° cm de altura)
          expect(high, `zoom ${zoom}, ${ink.toFixed(2)} cm`).toBeGreaterThan(1.5 * Math.cos(30 * DEG) * ink);
          if (high < 3 * ink) near++;
        }
      }
    }
    expect(near).toBeGreaterThan(50);
  });
});

/** Uma lista da malha, como o three a guarda: a versão sobe a cada `needsUpdate`, e `updateRanges` é o que deve subir. */
type List = { array: Uint8Array; version: number; updateRanges: { start: number; count: number }[] };
/** A placa de vídeo, de mentira: como o three, copia inteira a lista nova e, das outras, só o que foi marcado para subir. */
function fakeCard() {
  const mem = new Map<List, { version: number; array: Uint8Array }>();
  const up = (a: List) => {
    const has = mem.get(a);
    if (!has) mem.set(a, { version: a.version, array: a.array.slice() });
    else if (has.version < a.version) {
      for (const { start, count } of a.updateRanges.length ? a.updateRanges : [{ start: 0, count: a.array.length }]) has.array.set(a.array.subarray(start, start + count), start);
      has.version = a.version;
    }
    return mem.get(a)!.array;
  };
  return (mesh: { geometry: unknown }) => {
    const g = mesh.geometry as { attributes: Record<string, List>; index: List; drawRange: { start: number; count: number } };
    const [P, N, C0, C1, C2, T] = ['position', 'normal', 'cBase', 'cShade', 'cLit', 'aPull'].map((k) => up(g.attributes[k]));
    const all = up(g.index);
    return { P, N, C0, C1, C2, T, I: all.subarray(g.drawRange.start, Math.min(all.length, g.drawRange.start + g.drawRange.count)) };
  };
}

describe('a Cuca 3D na placa de vídeo', () => {
  it('tudo o que muda sobe: a placa desenha sempre o quadro de agora, e só ele', () => {
    const W = loadPD(), b = new Bicho3D(mats()), draw = fakeCard(), out = (b as unknown as Inside).out;
    let old: CaptureFrame | null = null;
    const pulled = new Set<boolean>();
    const same = (a: Num, want: Num, n: number, at: string) => {
      for (let i = 0; i < n; i++) if (a[i] !== want[i]) throw new Error(`${at}, número ${i}: a placa tem ${a[i]}, o quadro ${want[i]}`);
    };
    fight(W, 120, (c, i) => {
      old = captureCreature(W.PD, c, turnedView(W, i * 2.3), old);
      b.update(old, pullOf(c));
      // (de vez em quando a placa perde um quadro: o que ele mudou também tem de subir no seguinte)
      if (i % 5 === 3) return;
      const g = draw(b.mesh), nv = out.n;
      expect(g.I.length, `quadro ${i}: os triângulos a desenhar`).toBe(out.ni);
      same(g.I, out.I, out.ni, `quadro ${i}, triângulos`);
      for (const k of ['C0', 'C1', 'C2'] as const) same(g[k], out[k], nv * 4, `quadro ${i}, ${k}`);
      same(g.N, out.N, nv * 3, `quadro ${i}, normais`);
      const now = sent(b);
      same(g.P, now.P, nv * 3, `quadro ${i}, lugares`);
      same(g.T, now.T, nv, `quadro ${i}, puxão do caldeirão`);
      pulled.add(b.pulled > 0);
    });
    // (com e sem o caldeirão: quando o puxão acaba, os zeros sobem)
    expect(pulled.size).toBe(2);
  });

  it('a memória volta: a malha trocada por uma maior, a de quem sai do mapa e os volumes de um lugar de onde ela saiu', () => {
    const W = loadPD(), b = new Bicho3D(mats()), freed: unknown[] = [], c = W.create(0);
    const slots = (b as unknown as { slots: unknown[] }).slots;
    const watch = () => {
      const g = b.mesh.geometry;
      g.addEventListener('dispose', () => freed.push(g));
      return g;
    };
    POSES.parada(c);
    const fr = captureCreature(W.PD, c, turnedView(W, 0));
    // (primeiro só umas peças: a malha inteira não cabe na lista delas)
    b.update({ ...fr, nseq: 5 } as CaptureFrame);
    const small = watch(), volumes = slots.length;
    b.update(fr);
    const whole = watch();
    expect(whole).not.toBe(small);
    expect(freed).toEqual([small]);
    // ela aparece 10 m para lá: os volumes de antes são esquecidos depois de um tempo
    c.pos.x += 1000;
    const far = captureCreature(W.PD, c, turnedView(W, 0));
    for (let i = 0; i < 130; i++) b.update(far);
    expect(volumes).toBeGreaterThan(10);
    expect(slots.length).toBe(volumes);
    b.dispose();
    expect(freed).toEqual([small, whole]);
  });

  it('a conta do contorno e da transparência no material é a que os testes fazem (mudou aqui: mude em Dots.mesh)', () => {
    // (também a que o contorno acima do chão conta com ela: bicho3d.js, FLOOR_INK)
    const { vertexShader, fragmentShader, uniforms } = mats().color;
    for (const line of [
      // a largura: de 1 byte para cm, com o tamanho dela
      `float ink = cShade.a * ${INK_MAX.toFixed(1)} * uInkScale;`,
      // para fora, na tela, e até 1,5 vez mais do lado da sombra (o contrário da luz)
      'vec2 n = (viewMatrix * vec4(normal, 0.0)).xy;',
      'vec2 s = -(viewMatrix * vec4(uLight, 0.0)).xy;',
      'p.xy += n * ink * (1.0 + 0.5 * max(0.0, dot(n, s)));',
      // o sumir aos poucos, o que soma luz e o que é tinta
      'vK = vec3(cBase.a * uFade, cLit.a, step(0.001, ink));',
      // a boca do caldeirão: só a fundura anda
      'p.z += aPull;',
      // o transparente e o brilho não escondem quem está atrás
      'if (uDepthOnly > 0.5 && (cBase.a < 0.95 || cLit.a > 0.5)) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);',
    ]) expect(vertexShader).toContain(line);
    for (const line of [
      // a sombra e o brilho, conforme a face olha para a luz
      'float d = dot(n, uLight);',
      'mix(vS, vB, smoothstep(uShadeAt - w, uShadeAt + w, d))',
      'mix(c, vL, smoothstep(uLitAt - w, uLitAt + w, d))',
      // o que soma luz, e o resto com a transparência dele
      'float a = vK.x;',
      'if (vK.y > 0.5) gl_FragColor = vec4(max(c - darken(vec3(0.0), E), 0.0) * a, 0.0);',
      'else gl_FragColor = vec4(c * a, a);',
    ]) expect(fragmentShader).toContain(line);
    // (a sombra só do lado de trás, a luz só no alto do lado de cá)
    expect(uniforms.uShadeAt.value).toBeLessThan(0);
    expect(uniforms.uLitAt.value).toBeGreaterThan(0.5);
  });

  it('sumindo, o miolo do contorno some primeiro (é uma cópia cheia embaixo da cor: o corpo ficava mais escuro que o do 2.5D)', () => {
    const src = mats().color.fragmentShader as string;
    const block = /if \(uFade < 1\.0 && vK\.z > 0\.5\) \{([\s\S]*?)\n    \}/.exec(src);
    expect(block, 'só na tinta, e só sumindo').not.toBeNull();
    // (de frente para a câmera: a 3ª linha da matriz da vista é a direção dela)
    expect(block![1]).toContain('dot(n, vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]))');
    const rule = /a \*= (.+);/.exec(block![1])![1];
    const smooth = (a: number, b: number, x: number) => {
      const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
      return t * t * (3 - 2 * t);
    };
    const keep = new Function('min', 'smoothstep', 'uFade', 'facing', `return ${rule};`) as (...a: unknown[]) => number;
    const ink = (fade: number, facing: number) => keep(Math.min, smooth, fade, facing);
    // a beirada (de lado para a câmera) fica até o fim; o miolo já sumiu com ela a 3/4
    for (const fade of [0.99, 0.75, 0.5, 0.1]) expect(ink(fade, 0), `beirada, ${fade}`).toBe(1);
    for (const fade of [0.75, 0.5, 0.1]) expect(ink(fade, 1), `miolo, ${fade}`).toBe(0);
    // sem pulo quando começa a sumir, nem de um quadro para o outro (0,3 s: uns 0,1 por quadro)
    expect(ink(0.995, 1)).toBeGreaterThan(0.97);
    for (let k = 1; k > 0.02; k -= 0.02) expect(ink(k, 1) - ink(k - 0.02, 1)).toBeLessThan(0.1);
  });
});
