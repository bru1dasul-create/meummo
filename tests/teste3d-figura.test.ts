// O teste 3D (prototipos/pindorama-3d/, da [arte]), etapa 2: o casco de cada pedaço do boneco 3D (figura3d.js) com o
// detalhe pelo tamanho na tela. Medido no 23/12 (revisão): 148 dos 168 pedaços do Birim tinham menos de 8 px na tela do
// celular e somavam 87% dos triângulos (78 mil por boneco). Agora a esfera de cada bola tem 12, 42 ou 92 pontos pelo
// tamanho dela na tela; um pedaço só é refeito por isso quando o zoom aumenta (diminuir não refaz nada). E a preparação
// monta o boneco aos poucos (um prazo por quadro, sem travar o 2.5D): a 2ª revisão (23/12) achou o Birim inteiro num
// quadro só, uns 36 ms aqui; a 3ª, que refazer a pose a cada vez podia nunca acabar num celular lento, andando.

import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { FIT_TOL, Figure3D, apart, detailFor, gapsOf, hullGeometry, mergedMaterials, rigidFit } from '../prototipos/pindorama-3d/js/figura3d.js';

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
  /** A mesma lista com a pose mudada (andando): tudo 7 cm para o lado e a 2ª bola de cada pedaço dobrada. */
  const walked = (k: number) =>
    parts.map((p) => ({ ...p, balls: p.balls.map((b, j) => ball(b.c.x + 7 * k, b.c.y + (j ? 4 * k : 0), b.c.z, b.r)) }));
  const make = () => {
    const mats = mergedMaterials(new THREE.Vector3(0, 1, 0));
    return { mats, fig: new Figure3D(mats) };
  };
  const drop = ({ mats, fig }: ReturnType<typeof make>) => {
    fig.dispose();
    mats.toon.dispose();
    mats.ink.dispose();
  };

  it('com o prazo já vencido e sem forçar não monta nada (e não quebra: a malha fica vazia)', () => {
    const f = make();
    expect(f.fig.buildSome(parts, 1, 0)).toBe(false);
    expect(f.fig.rebuilds).toBe(0);
    expect(f.fig.made).toBe(0);
    expect(f.fig.tris).toBe(0);
    drop(f);
  });

  it('forçando, faz ao menos um casco por vez mesmo sem prazo nenhum: sempre anda e acaba', () => {
    const f = make();
    const results: boolean[] = [];
    for (let i = 0; i < 20 && !results[results.length - 1]; i++) {
      const before = f.fig.rebuilds;
      results.push(f.fig.buildSome(parts, 1, 0, true));
      // (cada vez anda, até acabar)
      expect(f.fig.rebuilds).toBeGreaterThan(before);
    }
    expect(results[results.length - 1]).toBe(true);
    expect(results.length).toBeLessThanOrEqual(parts.length);
    drop(f);
  });

  it('com a pose mudando a cada vez (andando), o que já tem casco conta como pronto: acaba do mesmo jeito', () => {
    const f = make();
    let k = 0;
    while (!f.fig.buildSome(walked(k), 1, 0, true) && k < 50) k++;
    expect(k).toBeLessThan(parts.length);
    expect(f.fig.rebuilds).toBe(parts.length);
    drop(f);
  });

  it('um prazo por vez (o relógio andando com o trabalho) chega no mesmo boneco que montado de uma vez', () => {
    const whole = make();
    whole.fig.update(parts, 1);
    const slow = make();
    // (o relógio só passa do prazo depois de `limit` cascos: cabem 2 por vez, leia ele quantas vezes ler)
    let limit = 0;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => (slow.fig.rebuilds >= limit ? 1e9 : 0));
    const results: boolean[] = [];
    try {
      for (let i = 0; i < 10 && !results[results.length - 1]; i++) {
        limit += 2;
        results.push(slow.fig.buildSome(parts, 1, 1));
      }
    } finally {
      clock.mockRestore();
    }
    expect(results).toEqual([false, false, true]);
    // (escondido até o 1º encaixe de verdade; aí, sem refazer nada, o mesmo boneco)
    expect(slow.fig.tris).toBe(0);
    slow.fig.update(parts, 1);
    expect(slow.fig.rebuilds).toBe(whole.fig.rebuilds);
    expect(slow.fig.tris).toBe(whole.fig.tris);
    drop(whole);
    drop(slow);
  });

  it('o pedaço que mudou de raio (ou que precisa de mais detalhe) ganha casco novo também na preparação', () => {
    const f = make();
    f.fig.update(parts, 1);
    const before = f.fig.rebuilds;
    expect(f.fig.buildSome(parts, 1)).toBe(true);
    expect(f.fig.rebuilds).toBe(before);
    const fat = parts.map((p, i) => (i ? p : { ...p, balls: [ball(0, 0, 100, 9), ball(0, 0, 80, 7)] }));
    expect(f.fig.buildSome(fat, 1)).toBe(true);
    expect(f.fig.rebuilds).toBe(before + 1);
    // (mais zoom: mais detalhe em todos)
    expect(f.fig.buildSome(fat, 10)).toBe(true);
    expect(f.fig.rebuilds).toBe(before + 1 + parts.length);
    drop(f);
  });
});

// O pedaço que dobra (a bermuda andando) guarda as formas de antes, e cada quadro tentava encaixar o corpo em todas: 44
// tentativas que não serviam por quadro (26/12). As distâncias entre as bolas não mudam girando nem andando: uma conta
// barata dispensa quem não encaixaria de jeito nenhum, sem mudar o que é refeito nem o desenho.
describe('as distâncias entre as bolas, antes do encaixe', () => {
  // (sempre os mesmos números: mulberry32)
  let seed = 7;
  const rnd = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const span = (k: number) => (rnd() - 0.5) * 2 * k;
  const cloud = (n: number) => Array.from({ length: n }, () => new THREE.Vector3(span(15), span(15), span(15)));
  const moved = (pts: ReturnType<typeof cloud>, bend: number) => {
    const q = new THREE.Quaternion(span(1), span(1), span(1), span(1)).normalize();
    const t = new THREE.Vector3(span(300), span(300), span(300));
    return pts.map((p) => p.clone().applyQuaternion(q).add(t).add(new THREE.Vector3(span(bend), span(bend), span(bend))));
  };

  it('girar e andar não dispensa ninguém, com qualquer número de bolas', () => {
    for (let k = 0; k < 400; k++) {
      const a = cloud(1 + Math.floor(rnd() * 40));
      expect(apart(gapsOf(a), gapsOf(moved(a, 0)), FIT_TOL)).toBe(false);
    }
  });

  it('só dispensa quem o encaixe também recusaria; e dispensa quase todos os que ele recusa por muito', () => {
    let refused = 0, caught = 0;
    for (let k = 0; k < 1500; k++) {
      const a = cloud(2 + Math.floor(rnd() * 38));
      const b = moved(a, FIT_TOL * 6 * rnd());
      const err = rigidFit(a, b).err;
      const skip = apart(gapsOf(a), gapsOf(b), FIT_TOL);
      if (skip) expect(err).toBeGreaterThan(FIT_TOL);
      if (err > FIT_TOL * 3) {
        refused++;
        if (skip) caught++;
      }
    }
    expect(refused).toBeGreaterThan(300);
    expect(caught / refused).toBeGreaterThan(0.95);
  });

  it('o pedaço que volta para uma forma de antes usa o casco guardado dela, onde quer que ele esteja', () => {
    const mats = mergedMaterials(new THREE.Vector3(0, 1, 0));
    const fig = new Figure3D(mats);
    // (um calção de mentira: dois anéis, com a barra indo para a frente e para trás)
    const shape = (bend: number) =>
      Array.from({ length: 12 }, (_, i) => new THREE.Vector3(12 * Math.cos(i) + (i % 2) * bend, 9 * Math.sin(i), 90 - 14 * (i % 2)));
    const forms = [0, 3, 6, 9].map(shape);
    for (let k = 0; k < 24; k++) {
      const pts = moved(forms[k % 4], 0);
      fig.update([{ key: 'bermuda|0', balls: pts.map((c) => ({ c, r: 5 })), mat: { base: '#304060' } }], 0.6);
      expect(fig.rebuilds).toBe(Math.min(4, k + 1));
      // (e o casco cai em cima das bolas deste quadro)
      const pc = fig.pieces.get('bermuda|0')!;
      pc.ref.forEach((c, i) => expect(c.clone().applyMatrix4(pc.m).distanceTo(pts[i])).toBeLessThan(FIT_TOL));
    }
    fig.dispose();
    mats.toon.dispose();
    mats.ink.dispose();
  });
});
