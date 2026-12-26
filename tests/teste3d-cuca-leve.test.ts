// O teste 3D (prototipos/pindorama-3d/, da [arte]), etapa 3, o desempenho (26/12): a gravação do desenho da Cuca e a
// malha dela guardam os pontos em listas de números que ficam de um quadro para o outro, sem um objeto por ponto. O
// desenho não mudou (na bancada, bit a bit com a versão de antes, em 31.800 quadros); aqui ficam as regras que seguram
// isso: reaproveitar dá o mesmo que fazer de novo, um erro no meio não estraga o quadro seguinte, e o trabalho que foi
// tirado não volta sem ninguém ver. Nenhum destes testes olha o relógio.

import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { Bicho3D, captureCreature } from '../prototipos/pindorama-3d/js/bicho3d.js';
import type { CaptureFrame } from '../prototipos/pindorama-3d/js/bicho3d.js';
import { installYaw } from '../prototipos/pindorama-3d/js/camera3d.js';
import type { IsoCameraLike } from '../prototipos/pindorama-3d/js/camera3d.js';
import { DEG, HERO_FAR, POSES, loadPD, mats, step, turnedView } from './teste3d-cuca-helpers';
import type { Cuca, World } from './teste3d-cuca-helpers';

/** Tudo o que o quadro gravou, num texto só (os números inteiros: dois quadros iguais dão o mesmo texto). */
function written(fr: CaptureFrame): string {
  const { miss, foot, size, view, restOrder, nearPart } = fr;
  const items = fr.items.map((raw) => {
    const it = raw as unknown as Record<string, unknown> & { pts: { x: number; y: number; z: number }[] };
    const own = ['kind', 'id', 'group', 'look', 'r0', 'r1', 'owner', 'shaded', 'col', 'a', 'w', 'ink', 'inkLine', 'rot', 'ratio'].map((k) => it[k]);
    return [...own, it.pts.map((q) => [q.x, q.y, q.z])];
  });
  return JSON.stringify([{ miss, foot, size, view, restOrder, nearPart }, items]);
}

type Attr = { array: ArrayLike<number> & { slice: (a: number, b: number) => ArrayLike<number> } };
/** A malha que foi para a placa: os lugares, as normais, os 3 tons e os triângulos do quadro. */
function sent(b: InstanceType<typeof Bicho3D>): Record<string, ArrayLike<number>> {
  const g = b.mesh.geometry as unknown as { attributes: Record<string, Attr>; index: Attr };
  const n = b.verts * 3, out: Record<string, ArrayLike<number>> = {};
  for (const k of ['position', 'normal', 'cBase', 'cShade', 'cLit']) out[k] = g.attributes[k].array.slice(0, n);
  out.index = g.index.array.slice(0, b.tris * 3);
  return out;
}
/** Onde as duas malhas são diferentes (vazio: iguais, número por número). */
function unlike(a: Record<string, ArrayLike<number>>, b: Record<string, ArrayLike<number>>): string {
  for (const k of Object.keys(a)) {
    if (a[k].length !== b[k].length) return `${k}: ${a[k].length} e ${b[k].length} números`;
    for (let i = 0; i < a[k].length; i++) if (a[k][i] !== b[k][i]) return `${k}[${i}]: ${a[k][i]} e ${b[k][i]}`;
  }
  return '';
}

/** Um pouco de tudo o que ela faz na luta, em `n` quadros: mexe, anda, avisa, joga o caldo, apanha, canta, cai, levanta. */
function fight(W: World, n: number, each: (c: Cuca, i: number) => void): void {
  const c = W.create(0.8);
  const cauldron = () => c.setCauldron({ x: c.pos.x + Math.cos(c.yaw) * 114, y: c.pos.y + Math.sin(c.yaw) * 114, r: 70 });
  c.setBoss(true);
  cauldron();
  step(c, 0.5);
  for (let i = 0; i < n; i++) {
    const k = Math.round((i / n) * 100);
    const was = Math.round(((i - 1) / n) * 100);
    const at = (x: number) => was < x && k >= x;
    if (at(12)) c.setCauldron(null);
    if (at(14)) c.moveTo(c.pos.x + 160, c.pos.y + 60, c.yaw + 0.6, 1400);
    if (at(28)) c.action('windup', c.yaw);
    if (at(38)) c.action('shoot', c.yaw);
    if (at(44)) c.action('hurt', c.yaw);
    if (at(50)) c.action('song', c.yaw);
    if (at(70)) c.action('faint', c.yaw);
    if (at(88)) c.action('revive', c.yaw);
    if (at(94)) cauldron();
    // (12 segundos de luta, no passo do jogo)
    for (let s = 0; s < 12 / n; s += 1 / 60) c.update(1 / 60, HERO_FAR);
    each(c, i);
  }
}
const pullOf = (c: Cuca) => (c.cauldron ? { x: c.cauldron.x, y: c.cauldron.y, r: c.cauldron.r || 70, front: 49 } : null);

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
    for (const [name, set] of Object.entries(POSES)) {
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
  });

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

  it('gravando, o 2.5D não calcula o contorno na tela que ninguém vai pintar (o casco, o tubo e o pelo)', () => {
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
    captureCreature(W.PD, c, turnedView(W, 0));
    expect(calls).toEqual({ convexHull: 0, limbShape: 0, furOutline: 0 });
    // e fora da gravação o 2.5D os usa como sempre
    const p = c.parts(new W.Camera());
    p.paint!(new Proxy({}, { get: () => () => ({ addColorStop: () => undefined }), set: () => true }), 0);
    expect(calls.convexHull).toBeGreaterThan(5);
    expect(calls.limbShape).toBeGreaterThan(3);
    expect(calls.furOutline).toBeGreaterThan(0);
  });
});

/** O que a malha guarda por dentro (o suficiente para estes testes). */
type Inside = {
  out: { done: boolean } & Record<string, unknown>;
  _pool: unknown[];
  _planes: (o: Hull) => Float32Array;
  _lineGrid: (o: Hull) => number;
  _pierce: (o: Hull, f: number) => boolean;
} & Record<string, unknown>;
type Hull = { iS: number; iE: number };
const inside = (b: InstanceType<typeof Bicho3D>) => b as unknown as Inside;
/** Esquece tudo o que passa de um quadro para o outro, menos as formas de casco guardadas: o próximo é feito do zero. */
function forget(b: InstanceType<typeof Bicho3D>): void {
  const I = inside(b);
  // (como se o quadro de antes não valesse: escreve as cores e os triângulos inteiros)
  I.out.done = false;
  I._pool.length = 0;
  I._grp = new Int32Array(0);
  I._recs = [];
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
      lazy.update(old, 0.88, pullOf(c));
      forget(full);
      full.update(old, 0.88, pullOf(c));
      expect(unlike(sent(lazy), sent(full)), at).toBe('');
      expect(full.uploads).toBe(6);
      ups.push(lazy.uploads);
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
  });

  it('um erro no meio da montagem não deixa cor nem triângulo velho no quadro seguinte', () => {
    const W = loadPD();
    const b = new Bicho3D(mats());
    const I = inside(b);
    const steps = ['_volume', '_decal', '_free', '_ribbon', '_overPaint', '_flush'];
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
          b.update(old, 0.88, pullOf(c));
        } catch (e) {
          if ((e as Error).message !== 'montagem quebrada') throw e;
          broke++;
        }
        // (a troca era só desta instância: volta o da classe)
        delete I[k];
      }
      b.update(old, 0.88, pullOf(c));
      const now = sent(b);
      forget(b);
      b.update(old, 0.88, pullOf(c));
      // (se a 2ª vez refez um casco, a forma é outra: aí não dá para comparar)
      if (b.lastRebuilds) return;
      checked++;
      expect(unlike(now, sent(b)), `quadro ${i}`).toBe('');
    });
    expect(broke).toBeGreaterThan(20);
    expect(checked).toBeGreaterThan(60);
  });

  it('de um quadro para o outro, as listas e os pedaços são os mesmos (nada novo por ponto)', () => {
    const W = loadPD();
    const b = new Bicho3D(mats());
    const I = inside(b);
    let old: CaptureFrame | null = null;
    const lists = () => {
      const fr = old as unknown as Record<string, unknown>;
      return [...['P', 'N', 'CB', 'CS', 'CL', 'A', 'B', 'D', 'I'].map((k) => I.out[k]), fr.P, fr.Q, fr.pool];
    };
    const frame = (c: Cuca, i: number) => {
      old = captureCreature(W.PD, c, turnedView(W, i * 2.3), old);
      b.update(old, 0.88, pullOf(c));
    };
    // (uma luta para as listas chegarem no tamanho delas, e outra igual para conferir)
    fight(W, 60, frame);
    const was = lists(), pool = new Set(I._pool), geo = b.mesh.geometry;
    fight(W, 60, frame);
    lists().forEach((l, k) => expect(l).toBe(was[k]));
    expect(I._pool.length).toBe(pool.size);
    expect(I._pool.every((p) => pool.has(p))).toBe(true);
    expect(b.mesh.geometry).toBe(geo);
  });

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
      b.update(old, 0.88, pullOf(c));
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
    // (medido: 440 a 560 KB, com a máquina ocupada ou não)
    const kb = per.sort((x, y) => x - y)[4];
    expect(kb).toBeGreaterThan(20);
    expect(kb).toBeLessThan(800);
  });

  it('a peça solta com alguém embaixo dela sempre guarda o limite dela, mesmo quando ninguém a empurra', () => {
    // (a peça pintada depois dela, em cima dela, herda esse limite. Ao descartar logo quem está inteiro atrás, o limite
    // ficava por marcar, e em 8 de 31.800 quadros uma peça parava até 9 cm atrás de onde devia)
    const W = loadPD();
    const b = new Bicho3D(mats());
    const I = inside(b);
    type Rec = { top: number; free: boolean } | null;
    const own = (I._overPaint as (k: number, r: Rec, hand: boolean) => void).bind(b);
    let under = 0, still = 0;
    const lost: string[] = [];
    I._overPaint = (k: number, r: Rec, hand: boolean) => {
      const pushed = b.overPushed;
      own(k, r, hand);
      if (hand) return;
      const box = I._box as Float64Array, recs = I._recs as Rec[], grp = I._grp as Int32Array, near = I._near as number;
      const at = (j: number, e: number) => box[j * 4 + e];
      let any = false;
      for (let j = 0; j < k && !any; j++) {
        if (!recs[j] || (near >= 0 && grp[j] === near && grp[k] !== near)) continue;
        any = at(j, 0) <= at(k, 2) && at(j, 2) >= at(k, 0) && at(j, 1) <= at(k, 3) && at(j, 3) >= at(k, 1);
      }
      if (!any) return;
      under++;
      if (b.overPushed === pushed) still++;
      if (!(r!.top > -Infinity)) lost.push(`peça ${k}`);
    };
    fight(W, 60, (c, i) => {
      const fr = captureCreature(W.PD, c, turnedView(W, i * 6));
      expect(fr.restOrder).toBe(true);
      b.update(fr, 0.88, pullOf(c));
    });
    expect(lost.slice(0, 5)).toEqual([]);
    expect(under).toBeGreaterThan(1000);
    expect(still).toBeGreaterThan(100);
  });

  it('a grade na tela acha a mesma face que a busca em todas, e só faz a conta certa na que serve', () => {
    const W = loadPD();
    const b = new Bicho3D(mats());
    const I = inside(b);
    let asked = 0, tested = 0, found = 0, wrong = 0;
    const line = I._lineGrid.bind(b), pierce = I._pierce.bind(b);
    let view = { x: 0, y: 0, z: 0 };
    I._lineGrid = (o) => {
      asked++;
      // (a busca em todas as faces viradas para a câmera, na ordem: a primeira que a linha de visão fura)
      const pl = I._planes(o), nf = (o.iE - o.iS) / 3;
      let all = -1;
      for (let f = 0; f < nf && all < 0; f++) {
        if (pl[f * 4] * view.x + pl[f * 4 + 1] * view.z + pl[f * 4 + 2] * view.y > 1e-9 && pierce(o, f)) all = f;
      }
      const f = line(o);
      if (f !== all) wrong++;
      if (f >= 0) found++;
      return f;
    };
    I._pierce = (o, f) => {
      tested++;
      return pierce(o, f);
    };
    fight(W, 40, (c, i) => {
      const fr = captureCreature(W.PD, c, turnedView(W, i * 9));
      view = fr.view!;
      b.update(fr, 0.88, pullOf(c));
    });
    expect(asked).toBeGreaterThan(20000);
    expect(wrong).toBe(0);
    // (eram 4 contas por ponto, 4 mil por quadro)
    expect(tested).toBeGreaterThanOrEqual(found);
    expect(tested / found).toBeLessThan(1.25);
  });
});
