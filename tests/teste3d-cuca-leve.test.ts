// O teste 3D (prototipos/pindorama-3d/, da [arte]), etapa 3, o desempenho (26/12): a gravação do desenho da Cuca e a
// malha dela guardam os pontos em listas de números que ficam de um quadro para o outro, sem um objeto por ponto. Aqui
// ficam as regras que seguram isso: reaproveitar dá o mesmo que fazer de novo, um erro no meio não estraga o quadro
// seguinte, e o trabalho que foi tirado não volta sem ninguém ver. Nenhum destes testes olha o relógio.

import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { Bicho3D } from '../prototipos/pindorama-3d/js/bicho3d.js';
import { installYaw } from '../prototipos/pindorama-3d/js/camera3d.js';
import type { IsoCameraLike } from '../prototipos/pindorama-3d/js/camera3d.js';
import { captureCreature } from '../prototipos/pindorama-3d/js/gravacao3d.js';
import type { CaptureFrame } from '../prototipos/pindorama-3d/js/gravacao3d.js';
import { DEG, HERO_FAR, POSES, fight, hit, loadPD, mats, pullOf, sent, turnedView } from './teste3d-cuca-helpers';
import type { Cuca, Sent, Vec } from './teste3d-cuca-helpers';

/** Tudo o que o quadro gravou, num texto só (os números inteiros: dois quadros iguais dão o mesmo texto). */
function written(fr: CaptureFrame): string {
  const { miss, foot, size, view, nseq } = fr;
  const items = fr.items.map((raw) => {
    const it = raw as unknown as Record<string, unknown> & { pts: { x: number; y: number; z: number }[] };
    const own = ['kind', 'id', 'group', 'look', 'tint', 'r0', 'r1', 'blunt', 'owner', 'shaded', 'col', 'a', 'w', 'ink', 'inkCol', 'inkA', 'inkLine', 'rot', 'ratio', 'nr', 'glow', 'glowCol', 'add'].map((k) => it[k]);
    return [...own, it.pts.map((q) => [q.x, q.y, q.z]), Array.from({ length: raw.nr }, (_, k) => fr.R[raw.run + k])];
  });
  return JSON.stringify([{ miss, foot, size, view, seq: [...fr.seq.subarray(0, nseq)] }, items]);
}
/** Onde as duas malhas são diferentes (vazio: iguais, número por número). */
function unlike(a: Sent, b: Sent): string {
  for (const k of Object.keys(a) as (keyof Sent)[]) {
    if (a[k].length !== b[k].length) return `${k}: ${a[k].length} e ${b[k].length} números`;
    for (let i = 0; i < a[k].length; i++) if (a[k][i] !== b[k][i]) return `${k}[${i}]: ${a[k][i]} e ${b[k][i]}`;
  }
  return '';
}

describe('a gravação da Cuca reaproveita as listas', () => {
  it('a conta da câmera que grava é a da câmera do 2.5D girada, número por número', () => {
    const W = loadPD();
    const c = W.create(0.8);
    POSES.parada(c);
    type Cam3 = IsoCameraLike & { yaw: number };
    let cam: Cam3 | null = null;
    const own = c.parts;
    c.parts = function (this: Cuca, cm: unknown) {
      cam = cm as Cam3;
      return own.call(this, cm);
    };
    let turned = 0;
    for (const deg of [0, 37, 90, 151, 222, 300]) {
      captureCreature(W.PD, c, turnedView(W, deg));
      const mine = cam as Cam3 | null;
      if (!mine) throw new Error('a gravação não pediu as partes');
      const ref = installYaw(new W.Camera() as unknown as IsoCameraLike);
      ref.zoom = mine.zoom;
      ref.sinP = mine.sinP;
      ref.cosP = mine.cosP;
      ref.setYaw(mine.yaw);
      if (Math.abs(mine.yaw) > 0.1) turned++;
      for (let i = 0; i < 40; i++) {
        const pt = { x: Math.sin(i * 1.7) * 90 + 3141.5, y: Math.cos(i * 2.3) * 90 - 271.8, z: Math.sin(i * 0.9) * 80 + 60 };
        const a = mine.p(pt), b = ref.p(pt);
        if (a.x !== b.x || a.y !== b.y) throw new Error(`${deg}°, ponto ${i}: (${a.x}, ${a.y}) e (${b.x}, ${b.y})`);
      }
    }
    expect(turned).toBeGreaterThan(3);
  });

  it('gravar por cima do quadro de antes dá as mesmas peças que um quadro novo, e é mesmo o de antes', () => {
    const W = loadPD();
    let old: CaptureFrame | null = null;
    const pieces = new Set<unknown>();
    let most = 0;
    // (as poses têm números diferentes de peças e de pontos: o que sobra da pose de antes não pode aparecer)
    for (const [name, set] of Object.entries({ ...POSES, golpe: hit })) {
      const c = W.create(1.1);
      set(c);
      for (let i = 0; i < 6; i++) {
        c.update(1 / 60, HERO_FAR);
        const view = i === 5 ? null : turnedView(W, i * 61);
        const fresh = captureCreature(W.PD, c, view);
        const again: CaptureFrame = captureCreature(W.PD, c, view, old);
        if (old) expect(again).toBe(old);
        expect(written(again) === written(fresh), `${name}, quadro ${i}`).toBe(true);
        old = again;
        most = Math.max(most, again.items.length);
        for (const it of again.items) pieces.add(it);
      }
    }
    // (as peças também são as mesmas: nenhuma nova por quadro)
    expect(pieces.size).toBe(most);
  }, 30000);

  it('dois quadros guardados não se misturam (só o que foi devolvido é gravado por cima)', () => {
    const W = loadPD();
    const a = W.create(0.4), b = W.create(2.9);
    POSES.mexendo(a);
    POSES.cantando(b);
    const fa = captureCreature(W.PD, a, turnedView(W, 30));
    const was = written(fa);
    const fb = captureCreature(W.PD, b, turnedView(W, 200));
    const wasB = written(fb);
    expect(written(fa) === was).toBe(true);
    const back = captureCreature(W.PD, a, turnedView(W, 30), fb);
    expect(back).toBe(fb);
    expect(written(fa) === was).toBe(true);
    expect(written(back) === was).toBe(true);
    expect(was === wasB).toBe(false);
  });

  it('um erro no meio da gravação não estraga o quadro reaproveitado: o seguinte sai certo', () => {
    const W = loadPD();
    const c = W.create(1.9);
    POSES.mexendo(c);
    const view = turnedView(W, 75);
    const good = written(captureCreature(W.PD, c, view));
    const old = captureCreature(W.PD, c, view);
    type Parts = { groups?: { paint?: (...a: unknown[]) => void }[] };
    for (let part = 0; part < 5; part++) {
      const broken = Object.create(c) as Cuca;
      broken.parts = function (cam: unknown) {
        const p = c.parts.call(this, cam) as Parts;
        const g = p.groups![part], own = g.paint!;
        // (pinta a parte e só então quebra: as listas já têm coisa deste quadro)
        g.paint = function (this: unknown, ...args: unknown[]) {
          own.apply(this, args);
          throw new Error('quebrou no meio');
        };
        return p as ReturnType<Cuca['parts']>;
      };
      expect(() => captureCreature(W.PD, broken, view, old)).toThrow('quebrou no meio');
      expect(written(captureCreature(W.PD, c, view, old)) === good, `depois da parte ${part}`).toBe(true);
    }
  });

  it('gravando, o 2.5D não calcula o contorno na tela que ninguém vai pintar (o casco e o tubo)', () => {
    const W = loadPD();
    const PD = W.PD as { shapes: Record<string, (...a: unknown[]) => unknown> };
    const calls: Record<string, number> = {};
    const spy = (o: Record<string, unknown>, k: string) => {
      const own = o[k] as (...a: unknown[]) => unknown;
      calls[k] = 0;
      o[k] = function (this: unknown, ...a: unknown[]) {
        calls[k]++;
        return own.apply(this, a);
      };
    };
    // (antes da 1ª gravação, que troca os três: assim o espião fica no lugar do 2.5D)
    spy(PD.shapes, 'convexHull');
    spy(W.paint, 'limbShape');
    spy(W.paint, 'furOutline');
    const c = W.create(0.6);
    POSES.mexendo(c);
    const fr = captureCreature(W.PD, c, turnedView(W, 0)), furs = fr.items.filter((it) => it.kind === 'fur').length;
    // (o do pelo, sim: as mechas são ele, e ele é feito em cima de um casco na tela. Uma vez por pelo)
    expect(furs).toBeGreaterThan(0);
    expect(calls).toEqual({ convexHull: furs, limbShape: 0, furOutline: furs });
    // e fora da gravação o 2.5D os usa como sempre
    const p = c.parts(new W.Camera());
    p.paint!(new Proxy({}, { get: () => () => ({ addColorStop: () => undefined }), set: () => true }), 0);
    expect(calls.convexHull).toBeGreaterThan(furs + 5);
    expect(calls.limbShape).toBeGreaterThan(3);
    expect(calls.furOutline).toBeGreaterThan(furs);
  });
});

/** O que a malha guarda por dentro (o suficiente para estes testes). */
type Inside = {
  out: { done: boolean } & Record<string, unknown>;
  _pool: unknown[];
  _planes: (o: Hull) => void;
  _lineGrid: (o: Hull) => boolean;
  _pierce: (o: Hull, f: number) => boolean;
} & Record<string, unknown>;
type Hull = { iS: number; iE: number; planes: Float32Array };
const inside = (b: InstanceType<typeof Bicho3D>) => b as unknown as Inside;
/** Esquece tudo o que passa de um quadro para o outro, menos as formas de casco guardadas: o próximo é feito do zero. */
function forget(b: InstanceType<typeof Bicho3D>): void {
  const I = inside(b);
  // (como se o quadro de antes não valesse: escreve as cores e os triângulos inteiros)
  I.out.done = false;
  I._pool.length = 0;
  I._slotOf = [];
}

describe('a malha da Cuca só refaz o que mudou', () => {
  it('na luta toda, girando, e depois parada, a malha é a mesma de quem faz tudo do zero a cada quadro', () => {
    const W = loadPD();
    const lazy = new Bicho3D(mats()), full = new Bicho3D(mats());
    let old: CaptureFrame | null = null;
    const ups: number[] = [];
    const both = (c: Cuca, deg: number, at: string) => {
      old = captureCreature(W.PD, c, turnedView(W, deg), old);
      const was = full.pulled;
      lazy.update(old, pullOf(c));
      forget(full);
      full.update(old, pullOf(c));
      expect(unlike(sent(lazy), sent(full)), at).toBe('');
      // (o puxão da boca do caldeirão sobe à parte: só quando há, e uma vez quando acaba)
      const pull = full.pulled || was ? 1 : 0;
      expect(full.uploads).toBe(6 + pull);
      ups.push(lazy.uploads - pull);
    };
    fight(W, 150, (c, i) => both(c, i * 2.3, `luta, quadro ${i}`));
    const fighting = ups.splice(0);
    // (mexendo o caldo, quadro a quadro, com a câmera parada: quase sempre só a posição e a normal mudam)
    const calm = W.create(0.8);
    POSES.mexendo(calm);
    for (let i = 0; i < 60; i++) {
      calm.update(1 / 60, HERO_FAR);
      both(calm, 20, `mexendo, quadro ${i}`);
    }
    // (o teste não passa à toa: na luta tudo muda, mexendo quase nada sobe)
    expect(fighting.filter((n) => n === 6).length).toBeGreaterThan(20);
    expect(ups.filter((n) => n === 2).length).toBeGreaterThan(30);
  }, 30000);

  it('um erro no meio da montagem não deixa cor nem triângulo velho no quadro seguinte', () => {
    const W = loadPD();
    const b = new Bicho3D(mats());
    const I = inside(b);
    const steps = ['_volume', '_limb', '_oval', '_poly', '_line', '_fur', '_close', '_flush'];
    let old: CaptureFrame | null = null, broke = 0, checked = 0;
    fight(W, 90, (c, i) => {
      old = captureCreature(W.PD, c, turnedView(W, i * 4), old);
      if (i % 2) {
        const k = steps[(i >> 1) % steps.length];
        let left = i % 9;
        const own = I[k] as (...a: unknown[]) => unknown;
        I[k] = function (this: unknown, ...a: unknown[]) {
          if (left-- <= 0) throw new Error('montagem quebrada');
          return own.apply(this, a);
        };
        try {
          b.update(old, pullOf(c));
        } catch (e) {
          if ((e as Error).message !== 'montagem quebrada') throw e;
          broke++;
        }
        // (a troca era só desta instância: volta o da classe)
        delete I[k];
      }
      b.update(old, pullOf(c));
      const now = sent(b);
      forget(b);
      b.update(old, pullOf(c));
      // (se a 2ª vez refez um casco, a forma é outra: aí não dá para comparar)
      if (b.lastRebuilds) return;
      checked++;
      expect(unlike(now, sent(b)), `quadro ${i}`).toBe('');
    });
    expect(broke).toBeGreaterThan(20);
    expect(checked).toBeGreaterThan(60);
  }, 30000);

  it('de um quadro para o outro, as listas e os pedaços são os mesmos (nada novo por ponto)', () => {
    const W = loadPD();
    const b = new Bicho3D(mats());
    const I = inside(b);
    let old: CaptureFrame | null = null;
    const lists = () => {
      const fr = old as unknown as Record<string, unknown>;
      return [...['P', 'N', 'C0', 'C1', 'C2', 'A', 'B', 'I', 'run'].map((k) => I.out[k]), fr.P, fr.Q, fr.R, fr.seq, fr.pool];
    };
    const frame = (c: Cuca, i: number) => {
      old = captureCreature(W.PD, c, turnedView(W, i * 2.3), old);
      b.update(old, pullOf(c));
    };
    // (uma luta para as listas chegarem no tamanho delas, e outra igual para conferir)
    fight(W, 60, frame);
    const was = lists(), pool = new Set(I._pool), geo = b.mesh.geometry;
    fight(W, 60, frame);
    lists().forEach((l, k) => expect(l).toBe(was[k]));
    expect(I._pool.length).toBe(pool.size);
    expect(I._pool.every((p) => pool.has(p))).toBe(true);
    expect(b.mesh.geometry).toBe(geo);
  }, 30000);

  it('um quadro cria menos de 800 KB de memória nova (eram 2,1 MB, e cada coleta de lixo é um engasgo)', () => {
    setFlagsFromString('--expose-gc');
    const gc = runInNewContext('gc') as () => void;
    const W = loadPD();
    const c = W.create(0.8);
    POSES.mexendo(c);
    const b = new Bicho3D(mats());
    let old: CaptureFrame | null = null;
    const frame = () => {
      c.update(1 / 60, HERO_FAR);
      old = captureCreature(W.PD, c, turnedView(W, 20), old);
      b.update(old, pullOf(c));
    };
    // (o código ainda frio, interpretado, cria um objeto por conta com vírgula: a medida é depois de esquentar)
    for (let i = 0; i < 150; i++) frame();
    const per: number[] = [];
    for (let w = 0; w < 9; w++) {
      gc();
      const before = process.memoryUsage().heapUsed;
      for (let i = 0; i < 4; i++) frame();
      per.push((process.memoryUsage().heapUsed - before) / 4 / 1024);
    }
    // (medido: 540 a 720 KB, quase tudo do próprio desenho 2.5D. Com a máquina ocupada, o código demora a esquentar e umas
    // rodadas sobem: vale a segunda menor)
    const kb = per.sort((x, y) => x - y)[1];
    expect(kb).toBeGreaterThan(20);
    expect(kb).toBeLessThan(800);
  }, 30000);

  it('a grade na tela acha a mesma face que a busca em todas, e só faz a conta certa na que serve', () => {
    const W = loadPD();
    const b = new Bicho3D(mats());
    const I = inside(b);
    let asked = 0, tested = 0, found = 0, wrong = 0, last = -1;
    const line = I._lineGrid.bind(b), pierce = I._pierce.bind(b);
    let view: Vec = { x: 0, y: 0, z: 0 };
    I._lineGrid = (o) => {
      asked++;
      // (a busca em todas as faces viradas para a câmera, na ordem: a primeira que a linha de visão fura)
      I._planes(o);
      const pl = o.planes, nf = (o.iE - o.iS) / 3;
      let all = -1;
      for (let f = 0; f < nf && all < 0; f++) {
        if (pl[f * 4] * view.x + pl[f * 4 + 1] * view.z + pl[f * 4 + 2] * view.y > 1e-9 && pierce(o, f)) all = f;
      }
      last = -1;
      const ok = line(o);
      if ((ok ? last : -1) !== all) wrong++;
      if (ok) found++;
      return ok;
    };
    I._pierce = (o, f) => {
      tested++;
      last = f;
      return pierce(o, f);
    };
    fight(W, 40, (c, i) => {
      const fr = captureCreature(W.PD, c, turnedView(W, i * 9));
      view = fr.view!;
      b.update(fr, pullOf(c));
    });
    expect(asked).toBeGreaterThan(10000);
    expect(found).toBeLessThan(asked);
    expect(wrong).toBe(0);
    // (eram 4 contas por ponto, 4 mil por quadro)
    expect(tested).toBeGreaterThanOrEqual(found);
    expect(tested / found).toBeLessThan(1.25);
  }, 30000);

  it('a beirada de um volume na tela é o contorno convexo dele: nenhum ponto fica fora dela', () => {
    const W = loadPD();
    const b = new Bicho3D(mats());
    const I = inside(b) as unknown as { _rim: (o: unknown) => void; out: { A: Float64Array; B: Float64Array } };
    type Rimmed = { vS: number; vE: number; rim: Int32Array; rims: number };
    const own = I._rim.bind(b);
    let made = 0, outside = 0, most = 0;
    I._rim = (raw) => {
      own(raw);
      const o = raw as Rimmed, { A, B } = I.out;
      made++;
      most = Math.max(most, o.rims);
      expect(o.rims).toBeGreaterThan(2);
      expect(new Set(o.rim.subarray(0, o.rims)).size).toBe(o.rims);
      for (let k = 0; k < o.rims; k++) {
        const p = o.rim[k], q = o.rim[(k + 1) % o.rims], l = Math.hypot(A[q] - A[p], B[q] - B[p]);
        for (let i = o.vS; i < o.vE; i++) if (((A[q] - A[p]) * (B[i] - B[p]) - (A[i] - A[p]) * (B[q] - B[p])) / l < -1e-6) outside++;
      }
    };
    fight(W, 60, (c, i) => b.update(captureCreature(W.PD, c, turnedView(W, i * 7)), pullOf(c)));
    expect(made).toBeGreaterThan(60);
    expect(outside).toBe(0);
    // (cabe na lista de cada volume, com folga)
    expect(most).toBeLessThan(80);
  }, 30000);
});
