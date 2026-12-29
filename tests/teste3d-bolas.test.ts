// O teste 3D (prototipos/pindorama-3d/, da [arte]), etapa 2: as bolas das sombras dos bonecos pelo fogo (bolas3d.js).
// Uma APROXIMAÇÃO da sombra do 2.5D (character/renderer.js, drawShadow, que varre segmentos; creature.js, as bolas de
// cada bicho): menos bolas, um pouco maiores, nos mesmos pontos do esqueleto.

import { describe, expect, it } from 'vitest';
import { creatureBalls, groupSphere, pickShadowGroups, rigBalls } from '../prototipos/pindorama-3d/js/bolas3d.js';
import { MAX_GROUPS, MAX_SPHERES } from '../prototipos/pindorama-3d/js/luz3d.js';

const P = (x: number, y: number, z: number) => ({ x, y, z });
const UP = P(0, 0, 1);
/** Um esqueleto de mentira, com o formato do rig do 2.5D (os quadros com `o` e o `u` para cima). */
function fakeRig() {
  return {
    head: { o: P(0, 0, 160), u: UP },
    chest: { o: P(0, 0, 120), u: UP },
    pelvis: { o: P(0, 0, 90), u: UP },
    elbow: [P(-20, 0, 110), P(20, 0, 110)],
    hand: [{ o: P(-22, 5, 85) }, { o: P(22, 5, 85) }],
    hip: [P(-9, 0, 88), P(9, 0, 88)],
    knee: [P(-10, 2, 48), P(10, 2, 48)],
    ankle: [P(-10, 0, 8), P(10, 0, 8)],
  };
}

describe('as bolas das sombras dos bonecos', () => {
  it('um boneco tem 14 bolas, nos pontos e com os tamanhos aproximados da sombra do 2.5D', () => {
    const out = rigBalls(fakeRig(), 1.2, []);
    expect(out.length).toBe(14 * 4);
    const radii = out.filter((_, i) => i % 4 === 3);
    expect(radii).toEqual([15.5 * 1.2, 15, 14, 13, 6, 5, 8.5, 8, 5.5, 6, 5, 8.5, 8, 5.5]);
    // a cabeça no lugar dela; o peito 6 acima (como o 2.5D faz); a bacia 2 acima
    expect(out.slice(0, 3)).toEqual([0, 0, 160]);
    expect(out.slice(4, 7)).toEqual([0, 0, 126]);
    expect(out.slice(12, 15)).toEqual([0, 0, 92]);
  });

  it('os outros jogadores, mais leves: 10 bolas, sem cotovelos e mãos', () => {
    const full = rigBalls(fakeRig(), 1, []);
    const lite = rigBalls(fakeRig(), 1, [], true);
    expect(lite.length).toBe(10 * 4);
    // (a cabeça, o peito e a bacia iguais; os braços fora)
    expect(lite.slice(0, 12)).toEqual(full.slice(0, 12));
    const radii = lite.filter((_, i) => i % 4 === 3);
    expect(radii).not.toContain(6);
  });

  it('o que falta (ou vem quebrado) no esqueleto fica de fora', () => {
    expect(rigBalls({ head: { o: P(0, 0, 160) } }, 1, []).length).toBe(4);
    expect(rigBalls({ head: { o: P(NaN, 0, 160) } }, 1, []).length).toBe(0);
    expect(rigBalls({}, 1, []).length).toBe(0);
  });

  it('um bicho dá as 8 maiores bolas, sem as partes sem sombra, com 92% do raio', () => {
    const balls = (rs: number[]) => rs.map((r, i) => ({ c: P(i, 0, r), r }));
    const parts = {
      groups: [
        { balls: balls([3, 9, 1, 12]) },
        { noShadow: true, balls: balls([50, 40]) },
        { balls: balls([7, 2, 11, 5, 8, 0]) },
      ],
    };
    const out = creatureBalls(parts, 8, []);
    const radii = out.filter((_, i) => i % 4 === 3);
    expect(radii.map((r) => +(r / 0.92).toFixed(9))).toEqual([12, 11, 9, 8, 7, 5, 3, 2]);
    expect(creatureBalls(null, 8, []).length).toBe(0);
  });

  it('a chefe, maior (1,35), cresce em volta do pé, como o desenho', () => {
    const foot = P(300, -80, 12), parts = { groups: [{ balls: [{ c: P(310, -80, 112), r: 20 }, { c: P(300, -60, 12), r: 10 }] }] };
    const out = creatureBalls(parts, 8, [], 1.35, foot);
    const want = [300 + 13.5, -80, 12 + 135, 20 * 0.92 * 1.35, 300, -80 + 27, 12, 10 * 0.92 * 1.35];
    out.forEach((n, i) => expect(n, `número ${i}`).toBeCloseTo(want[i], 9));
    // (do tamanho de sempre, as mesmas bolas)
    expect(creatureBalls(parts, 8, [], 1, foot)).toEqual(creatureBalls(parts, 8, []));
  });

  it('quem está fora da tela (a sombra comprida ainda aparece) nunca tira a vez de quem está nela', () => {
    const g = (name: string, dist: number, q: object = {}) => ({ name, balls: new Array(8 * 4).fill(1), dist, hero: false, ...q });
    const all = [g('fora, perto', 50, { away: true }), g('longe', 900), g('fora, longe', 700, { away: true }), g('perto', 200), g('herói', 1000, { hero: true })];
    const pick = (n: number) => pickShadowGroups(all, 999, n).map((q) => q.name);
    expect(pick(5)).toEqual(['herói', 'perto', 'longe', 'fora, perto', 'fora, longe']);
    expect(pick(3)).toEqual(['herói', 'perto', 'longe']);
  });

  it('a bola de cada grupo envolve todas as bolas dele', () => {
    const out = rigBalls(fakeRig(), 1, []);
    const { cx, cy, cz, R } = groupSphere(out);
    let far = 0;
    for (let i = 0; i < out.length; i += 4) {
      const edge = Math.hypot(out[i] - cx, out[i + 1] - cy, out[i + 2] - cz) + out[i + 3];
      expect(edge).toBeLessThanOrEqual(R + 1e-9);
      far = Math.max(far, edge);
    }
    expect(far).toBeCloseTo(R, 9);
  });

  it('o herói e os dois bichos mais perto do fogo sempre cabem', () => {
    const hero = rigBalls(fakeRig(), 1, []).length / 4;
    expect(hero + 2 * 8).toBeLessThanOrEqual(MAX_SPHERES);
    expect(MAX_GROUPS).toBeGreaterThanOrEqual(3);
  });
});

describe('quem ganha sombra pelo fogo', () => {
  const group = (n: number, dist: number, hero = false) => ({ balls: new Array(n * 4).fill(0), dist, hero });

  it('herói + outro jogador + a Cuca perto do fogo: todos com sombra (antes a Cuca ficava sem)', () => {
    const hero = group(rigBalls(fakeRig(), 1, []).length / 4, 300, true);
    const other = group(rigBalls(fakeRig(), 1, [], true).length / 4, 200);
    const cuca = group(8, 100);
    const out = pickShadowGroups([cuca, other, hero], MAX_SPHERES, MAX_GROUPS);
    expect(out).toEqual([hero, cuca, other]);
  });

  it('o herói sempre primeiro, mesmo longe; depois os mais perto do fogo', () => {
    const hero = group(14, 900, true);
    const list = [group(8, 500), hero, group(8, 100), group(8, 300)];
    expect(pickShadowGroups(list, MAX_SPHERES, MAX_GROUPS).map((g) => g.dist)).toEqual([900, 100, 300, 500]);
  });

  it('passou da conta das bolas: o grande fica fora, o menor que vem depois ainda entra', () => {
    const hero = group(14, 0, true);
    const big = group(30, 100);
    const small = group(8, 200);
    expect(pickShadowGroups([small, big, hero], MAX_SPHERES, MAX_GROUPS)).toEqual([hero, small]);
  });

  it('no máximo 4 grupos, sem mudar a lista de quem chama', () => {
    const list = Array.from({ length: 7 }, (_, i) => group(2, i));
    const copy = list.slice();
    expect(pickShadowGroups(list, MAX_SPHERES, MAX_GROUPS).length).toBe(MAX_GROUPS);
    expect(list).toEqual(copy);
  });
});
