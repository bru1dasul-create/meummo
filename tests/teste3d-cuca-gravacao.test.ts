// O teste 3D (prototipos/pindorama-3d/, da [arte]), etapa 3: a gravação do desenho da Cuca (gravacao3d.js). O desenho 2.5D
// dela (cuca.js) roda inteiro com uma câmera que grava cada ponto junto com o ponto 3D de onde veio e um canvas de
// mentira que guarda cada coisa pintada, na ordem. Sem mexer no cuca.js: fora da gravação, o 2.5D pinta igual.

import { describe, expect, it } from 'vitest';
import { AFTER, captureCreature, installCapture, parseColor, summarize, withRestSide } from '../prototipos/pindorama-3d/js/gravacao3d.js';
import type { CaptureFrame, CaptureItem } from '../prototipos/pindorama-3d/js/gravacao3d.js';
import { CLAW, DEG, EYE, MORE, POSES, fight, hit, loadPD, near, otherHand, recordingCtx, step, turnedCuca, turnedView } from './teste3d-cuca-helpers';
import type { Cam, Cuca, Rgb, Vec } from './teste3d-cuca-helpers';

/** A peça tem esta cor? (O volume, o braço e o pelo têm tons, não uma cor.) */
const has = (it: CaptureItem, c: Rgb) => !!it.col && near(it.col, c);
const rgb = (hex: string): Rgb => [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16)) as unknown as Rgb;
/** As partes do bicho na ordem em que as peças delas foram gravadas. */
const partOrder = (fr: CaptureFrame) => [...new Set(fr.items.map((it) => it.group).filter((g) => g >= 0))];
/** A ordem da pintura: os lugares das peças em `items`. */
const seqOf = (fr: CaptureFrame) => [...fr.seq.subarray(0, fr.nseq)];
const ALL = { ...POSES, ...MORE, golpe: hit };

describe('a gravação do desenho da Cuca', () => {
  it('entende o desenho inteiro, em todas as poses e de todos os lados (nada fica sem par)', () => {
    const W = loadPD();
    for (const [name, set] of Object.entries(ALL)) {
      for (const yaw of [0, 135, 250]) {
        const c = W.create(yaw * DEG);
        set(c);
        const fr = captureCreature(W.PD, c);
        const n = summarize(fr);
        expect(fr.miss, `${name} ${yaw}°`).toBe(0);
        // os volumes (a saia, o vestido, o xale, a cabeça, o queixo, os olhos, os pés, as mãos...), os 4 tubos dos braços,
        // o cabelo com as mechas e a colher, um tubo com contorno
        expect(n.vol, `${name} ${yaw}°`).toBeGreaterThanOrEqual(12);
        expect(n.limb, `${name} ${yaw}°`).toBe(4);
        expect(n.fur, `${name} ${yaw}°`).toBeGreaterThanOrEqual(1);
        expect(n.tube, `${name} ${yaw}°`).toBeGreaterThanOrEqual(1);
        // e os detalhes pintados dentro dos volumes (o avental, a boca, as escamas, os olhos)
        expect((n['ell@'] || 0) + (n['poly@'] || 0) + (n['line@'] || 0), `${name} ${yaw}°`).toBeGreaterThan(10);
      }
    }
  });

  it('na luta inteira também (com a câmera girando): nenhum quadro tem algo que ela não entenda', () => {
    const W = loadPD();
    let old: CaptureFrame | null = null, frames = 0;
    fight(W, 240, (c, i) => {
      old = captureCreature(W.PD, c, turnedView(W, i * 3), old);
      expect(old.miss, `quadro ${i}`).toBe(0);
      frames++;
    });
    expect(frames).toBe(240);
  });

  it('uma pintura que ela não sabe guardar conta como falha (e a Cuca volta para o quadro, em vez de perder o pedaço)', () => {
    const W = loadPD();
    type Ctx = CanvasRenderingContext2D;
    type At = (y: number, z: number) => { x: number; y: number };
    /** Um triângulo no peito dela; os dois círculos do anel; a cor de um degradê. */
    const tri = (c: Ctx, p: At) => {
      const [a, b, d] = [p(-10, 5), p(10, 5), p(0, 30)];
      c.beginPath();
      c.moveTo(a.x, a.y);
      c.lineTo(b.x, b.y);
      c.lineTo(d.x, d.y);
      c.closePath();
    };
    const disc = (c: Ctx, p: At, r = 9) => {
      const a = p(0, 15);
      c.beginPath();
      c.ellipse(a.x, a.y, r, r, 0, 0, Math.PI * 2);
    };
    const stops = (g: CanvasGradient, ...cols: string[]) => {
      cols.forEach((col, i) => g.addColorStop(i / (cols.length - 1), col));
      return g;
    };
    const KNOWN: Record<string, (c: Ctx, p: At) => void> = {
      'cor #rrggbb': (c, p) => (tri(c, p), (c.fillStyle = '#ff0000'), c.fill()),
      'cor rgba()': (c, p) => (tri(c, p), (c.fillStyle = 'rgba(255, 0, 0, 0.5)'), c.fill()),
      'círculo que soma luz': (c, p) => (disc(c, p), (c.globalCompositeOperation = 'lighter'), (c.fillStyle = '#ff0000'), c.fill()),
      'degradê redondo de duas cores num círculo': (c, p) => (disc(c, p), (c.fillStyle = stops(c.createRadialGradient(0, 0, 0, 0, 0, 9), '#ff0000', '#00ff00')), c.fill()),
      'risco tracejado': (c, p) => (tri(c, p), (c.strokeStyle = '#ff0000'), c.setLineDash([3, 2]), c.stroke()),
      'círculo riscado': (c, p) => (disc(c, p), (c.strokeStyle = '#ff0000'), c.stroke()),
      'retângulo': (c, p) => ((c.fillStyle = '#ff0000'), c.fillRect(p(0, 15).x, p(0, 15).y, 8, 8)),
    };
    const UNKNOWN: Record<string, (c: Ctx, p: At) => void> = {
      "cor com nome ('gold')": (c, p) => (tri(c, p), (c.fillStyle = 'gold'), c.fill()),
      'cor hsl()': (c, p) => (tri(c, p), (c.fillStyle = 'hsl(40, 90%, 50%)'), c.fill()),
      'risco de cor com nome': (c, p) => (tri(c, p), (c.strokeStyle = 'gold'), c.stroke()),
      'degradê reto': (c, p) => (tri(c, p), (c.fillStyle = stops(c.createLinearGradient(0, 0, 9, 9), '#ff0000', '#00ff00')), c.fill()),
      'degradê redondo fora de um círculo': (c, p) => (tri(c, p), (c.fillStyle = stops(c.createRadialGradient(0, 0, 0, 0, 0, 9), '#ff0000', '#00ff00')), c.fill()),
      'degradê redondo de três cores': (c, p) => (disc(c, p), (c.fillStyle = stops(c.createRadialGradient(0, 0, 0, 0, 0, 9), '#ff0000', '#0000ff', '#00ff00')), c.fill()),
      'outra mistura (multiply)': (c, p) => (tri(c, p), (c.globalCompositeOperation = 'multiply'), (c.fillStyle = '#ff0000'), c.fill()),
      'risco que soma luz': (c, p) => (tri(c, p), (c.globalCompositeOperation = 'lighter'), (c.strokeStyle = '#ff0000'), c.stroke()),
      'elipse tracejada': (c, p) => (disc(c, p), (c.strokeStyle = '#ff0000'), c.setLineDash([3, 2]), c.stroke()),
      'tracejado de quatro números': (c, p) => (tri(c, p), (c.strokeStyle = '#ff0000'), c.setLineDash([3, 2, 1, 2]), c.stroke()),
      'anel furado (evenodd)': (c, p) => {
        const a = p(0, 15);
        disc(c, p);
        c.ellipse(a.x, a.y, 5, 5, 0, 0, Math.PI * 2);
        c.fillStyle = '#ff0000';
        c.fill('evenodd');
      },
      'a forma num Path2D': (c) => ((c.fillStyle = '#ff0000'), c.fill({} as Path2D)),
      'o risco num Path2D': (c) => ((c.strokeStyle = '#ff0000'), c.stroke({} as Path2D)),
      'recorte': (c, p) => (tri(c, p), c.clip()),
      'transformação': (c) => c.translate(5, 5),
      'transformação inteira': (c) => c.setTransform(1, 0, 0, 1, 5, 5),
      'texto': (c, p) => c.fillText('Zzz', p(0, 15).x, p(0, 15).y),
      'imagem': (c, p) => c.drawImage({} as CanvasImageSource, p(0, 15).x, p(0, 15).y),
      'borrão': (c) => (c.filter = 'blur(4px)'),
      'sombra deslocada': (c) => (c.shadowOffsetY = 3),
    };
    const c = W.create(0.9);
    POSES.parada(c);
    type Parts = { groups: { paint: (ctx: unknown, flash: number) => void }[] };
    /** Ela com um enfeite novo pintado por último na cabeça. */
    const dressed = (op: (ctx: Ctx, p: At) => void) => {
      const own = c.parts, d = Object.create(c) as Cuca;
      d.parts = function (cam: unknown) {
        const r = own.call(this, cam), g = (r as unknown as Parts).groups[4], was = g.paint;
        g.paint = (ctx, flash) => {
          was.call(g, ctx, flash);
          (ctx as Ctx).save();
          op(ctx as Ctx, (y, z) => (cam as Cam).p({ x: c.pos.x, y: c.pos.y + y, z: 130 + z }));
          (ctx as Ctx).restore();
        };
        return r;
      };
      return captureCreature(W.PD, d, turnedView(W, 0));
    };
    const plain = dressed(() => undefined);
    expect(plain.miss).toBe(0);
    for (const [name, op] of Object.entries(KNOWN)) {
      const fr = dressed(op);
      expect(fr.miss, name).toBe(0);
      expect(fr.items.length, name).toBe(plain.items.length + 1);
    }
    for (const [name, op] of Object.entries(UNKNOWN)) expect(dressed(op).miss, name).toBeGreaterThan(0);
    // (e o que nem o canvas de mentira tem é erro na hora)
    expect(() => dressed((ctx) => ctx.roundRect(0, 0, 9, 9, 3))).toThrow();
  });

  it('o que um detalhe muda no canvas acaba com ele, como no 2.5D: não vaza para o resto dela', () => {
    const W = loadPD();
    const c = W.create(0.9);
    POSES.parada(c);
    const plain = captureCreature(W.PD, c, turnedView(W, 0));
    const lib = W.paint as { paintLit: (...args: unknown[]) => unknown };
    const own = lib.paintLit;
    let messy = 0;
    // (cada volume com um detalhe a mais, que mexe na transparência e no tracejado e não desfaz)
    lib.paintLit = function (this: unknown, ...args: unknown[]) {
      const opts = (args[7] || {}) as { inside?: (ctx: CanvasRenderingContext2D) => void };
      const inside = (ctx: CanvasRenderingContext2D) => {
        opts.inside?.(ctx);
        ctx.globalAlpha = 0.3;
        ctx.setLineDash([3, 2]);
        messy++;
      };
      return own.apply(this, [...args.slice(0, 7), { ...opts, inside }]);
    };
    try {
      // (o `after` de cada volume ainda pega o que o `inside` mudou, como no canvas; o resto, não)
      const fr = captureCreature(W.PD, c, turnedView(W, 0));
      expect(messy).toBeGreaterThan(12);
      const free = (f: CaptureFrame) => f.items.filter((it) => it.owner < 0).map((it) => [it.kind, it.a, it.nr]);
      expect(free(fr)).toEqual(free(plain));
    } finally {
      lib.paintLit = own;
    }
  });

  it('os dois olhos ficam no rosto, de qualquer lado: a câmera que grava olha a cara dela', () => {
    const W = loadPD();
    for (const yaw of [0, 90, 180, 270]) {
      const c = W.create(yaw * DEG);
      POSES.parada(c);
      const fr = captureCreature(W.PD, c);
      const eyes = fr.items.filter((it) => it.kind === 'ell' && it.owner >= 0 && has(it, EYE));
      expect(eyes.length, `${yaw}°`).toBe(2);
      // cada olho no seu calombo (dois volumes diferentes), e longe um do outro
      expect(new Set(eyes.map((e) => e.owner)).size).toBe(2);
      const [a, b] = eyes.map((e) => e.c);
      expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)).toBeGreaterThan(5);
      // a linha da boca (tinta escura) pintada no volume da cabeça
      const dark = fr.items.filter((it) => it.kind === 'line' && it.owner >= 0 && (it.col![0] + it.col![1] + it.col![2]) / 3 < 50);
      expect(dark.length).toBeGreaterThan(0);
    }
  });

  it('com a câmera do jogo, grava o que o 2.5D mostraria daquele ângulo (de costas: sem o avental, com o remendo)', () => {
    const W = loadPD();
    const view = new W.Camera().toCamera; // a câmera de sempre: olha do sudeste
    const PATCH = '#7a2e3a', APRON = '#cdbd8c', EYE_HEX = '#f3c83a';
    const captured = (fr: CaptureFrame, hex: string) => fr.items.filter((it) => has(it, rgb(hex))).length;
    // o que o 2.5D pinta com a mesma câmera: quantas vezes preenche com a cor
    const painted = (c: Cuca, hex: string) => {
      const { ctx, log } = recordingCtx();
      c.parts(new W.Camera()).paint!(ctx, 0);
      let fill = '', n = 0;
      for (const l of log) {
        if (l.startsWith('fillStyle=')) fill = l.slice(10);
        else if ((l.startsWith('fill(') || l.startsWith('fillRect(')) && fill === hex) n++;
      }
      return n;
    };
    // de costas para a câmera (olhando o noroeste, e o herói longe lá no noroeste: ela vira a cabeça para ele)
    const back = W.create(225 * DEG);
    step(back, 0.7, { hero: { x: -5000, y: -5000 } });
    const fb = captureCreature(W.PD, back, view);
    expect(fb.miss).toBe(0);
    expect(captured(fb, APRON)).toBe(0);
    expect(captured(fb, PATCH)).toBeGreaterThan(0);
    // (os olhos ficam em cima da cabeça, como os de um jacaré: de cima, aparecem até de costas, como no 2.5D)
    expect(captured(fb, EYE_HEX)).toBe(painted(back, EYE_HEX));
    // de frente: os dois olhos e o avental
    const front = W.create(45 * DEG);
    POSES.parada(front);
    const ff = captureCreature(W.PD, front, view);
    expect(ff.miss).toBe(0);
    expect(captured(ff, EYE_HEX)).toBe(2);
    expect(captured(ff, APRON)).toBeGreaterThan(0);
    expect(painted(front, APRON)).toBeGreaterThan(0);
    // (a câmera que gravou olhava de onde a do jogo olha)
    expect(ff.view!.x).toBeCloseTo(view.x, 6);
    expect(ff.view!.z).toBeCloseTo(view.z, 6);
  });

  it('a mão da colher é a que o 2.5D escolhe na câmera de sempre (girar a câmera 3D não troca a colher de mão)', () => {
    const W = loadPD();
    const rest = new W.Camera().toCamera;
    const sides = new Set<number>();
    for (const yaw of [0, 60, 120, 180, 240, 300]) {
      const c = W.create(yaw * DEG);
      POSES.mexendo(c);
      const own = c._rig;
      const seen: { to: Vec; side: number }[] = [];
      c._rig = function (this: Cuca, cm?: unknown) {
        const R = own.call(this, cm);
        seen.push({ to: { ...(cm as Cam).toCamera }, side: R.side });
        return R;
      };
      captureCreature(W.PD, c, turnedView(W, 160));
      const ref = own.call(c, new W.Camera());
      expect(seen.length).toBeGreaterThan(0);
      for (const s of seen) {
        expect(s.to.x).toBeCloseTo(rest.x, 9);
        expect(s.to.y).toBeCloseTo(rest.y, 9);
        expect(s.to.z).toBeCloseTo(rest.z, 9);
        expect(s.side).toBe(ref.side);
      }
      sides.add(ref.side);
    }
    // (de algum lado ela segura com a direita, de outro com a esquerda: o teste não passa à toa)
    expect(sides.size).toBe(2);
  });

  it('o desenho 2.5D que vai junto com a malha (contorno, sombras) põe a colher na mesma mão, com a câmera girada', () => {
    const W = loadPD();
    const rest = new W.Camera().toCamera;
    let flipped = 0;
    for (const yaw of [0, 60, 120, 180, 240, 300]) {
      const c = W.create(yaw * DEG);
      POSES.mexendo(c);
      // a câmera girada 180°: olha do outro lado
      const turned = new W.Camera();
      turned.toCamera = { x: -rest.x, y: -rest.y, z: rest.z };
      const ref = c._rig(new W.Camera()).side;
      if (c._rig(turned).side !== ref) flipped++;
      const seen: Vec[] = [];
      const R = withRestSide(W.PD, c, () => {
        // (o resto do desenho segue a câmera girada: só o _rig vê a de sempre)
        c.parts(turned);
        return c._rig(turned);
      });
      expect(R.side, `${yaw}°`).toBe(ref);
      const own = c._rig;
      c._rig = function (this: Cuca, cm?: unknown) {
        seen.push({ ...(cm as Cam).toCamera });
        return own.call(this, cm);
      };
      const spy = c._rig;
      withRestSide(W.PD, c, () => c.parts(turned));
      expect(seen.length).toBeGreaterThan(0);
      for (const v of seen) expect([v.x, v.y, v.z].map((n) => +n.toFixed(9))).toEqual([rest.x, rest.y, rest.z].map((n) => +n.toFixed(9)));
      // devolve o _rig de antes (o próprio, se tinha; nenhum, se não tinha)
      expect(c._rig).toBe(spy);
      delete (c as Partial<Cuca>)._rig;
      withRestSide(W.PD, c, () => c.parts(turned));
      expect(Object.prototype.hasOwnProperty.call(c, '_rig')).toBe(false);
      expect(turned.toCamera.x).toBeCloseTo(-rest.x, 9);
    }
    // (sem o embrulho, girar troca a colher de mão em algum lado: o teste não passa à toa)
    expect(flipped).toBeGreaterThan(0);
  });

  it('não muda nada da Cuca (a pose só é lida; o que o view3d guarda para a sombra no fogo fica o de antes)', () => {
    const W = loadPD();
    const c = W.create(30 * DEG);
    POSES.mexendo(c);
    // (como o keepParts do view3d.js: cada desenho guarda as partes que devolveu, e o da gravação não pode ficar no lugar)
    const own = c.parts;
    c.parts = function (this: Cuca, cam) {
      const p = own.call(this, cam);
      this.__parts = p;
      return p;
    };
    const marker = c.parts(new W.Camera());
    const snap = () => JSON.stringify({ pos: c.pos, yaw: c.yaw, time: c.time, size: c.size, groundZ: c.groundZ });
    const before = snap();
    captureCreature(W.PD, c);
    expect(c.__parts).toBe(marker);
    expect(Object.prototype.hasOwnProperty.call(c, '_rig')).toBe(false);
    expect(snap()).toBe(before);
  });

  it('fora da gravação, o 2.5D pinta igualzinho (com a gravação instalada e depois de gravar)', () => {
    const W = loadPD();
    const paintOnce = (c: Cuca) => {
      const cam = new W.Camera();
      cam.zoom = 1.3;
      const { ctx, log } = recordingCtx();
      c.parts(cam).paint!(ctx, 0);
      return log;
    };
    const a = W.create(40 * DEG);
    POSES.mexendo(a);
    const before = paintOnce(a);
    installCapture(W.PD);
    captureCreature(W.PD, a);
    const after = paintOnce(a);
    expect(after.length).toBeGreaterThan(200);
    expect(after).toEqual(before);
  });

  it('um erro no meio da gravação não deixa a gravação ligada (o 2.5D volta a pintar)', () => {
    const W = loadPD();
    const c = W.create(0);
    POSES.parada(c);
    const broken = Object.create(c) as Cuca;
    broken.parts = () => {
      throw new Error('desenho quebrado');
    };
    expect(() => captureCreature(W.PD, broken)).toThrow('desenho quebrado');
    const { ctx, log } = recordingCtx();
    c.parts(new W.Camera()).paint!(ctx, 0);
    expect(log.filter((l) => l.startsWith('fill(')).length).toBeGreaterThan(20);
  });

  it('um erro antes de começar a gravar (um bicho que não aceita a troca) também não deixa a gravação ligada', () => {
    const W = loadPD();
    const other = W.create(2), sealed = W.create(0);
    const fills = () => {
      const { ctx, log } = recordingCtx();
      other.parts(new W.Camera()).paint!(ctx, 0);
      return log.length;
    };
    captureCreature(W.PD, sealed);
    const before = fills();
    Object.preventExtensions(sealed);
    expect(() => captureCreature(W.PD, sealed)).toThrow();
    expect(fills()).toBe(before);
  });
  it('se uma parte não aceita a troca do desenho, ou o desenho dela dá erro, a gravação desliga e o 2.5D pinta igual', () => {
    const W = loadPD();
    type Parts = { paint?: (ctx: unknown, flash: number) => void; groups?: { paint: unknown }[] };
    const fills = (c: Cuca) => {
      const { ctx, log } = recordingCtx();
      c.parts(new W.Camera()).paint!(ctx, 0);
      return log.filter((l) => l.startsWith('fill(')).length;
    };
    const c = W.create(30 * DEG);
    POSES.parada(c);
    const before = fills(c);
    expect(before).toBeGreaterThan(20);
    const freeze = (own: Cuca) => {
      const frozen = Object.create(own) as Cuca;
      frozen.parts = function (cam: unknown) {
        const p = own.parts.call(this, cam) as Parts;
        Object.freeze(p.groups![1]);
        return p;
      };
      return frozen;
    };
    // a parte congelada: grava assim mesmo (as peças dela ficam sem parte, -1) e devolve o `_rig`
    const frozen = freeze(c);
    const fr = captureCreature(W.PD, frozen, new W.Camera().toCamera);
    expect(fr.items.length).toBeGreaterThan(20);
    expect(fr.items.some((it) => it.group === 1)).toBe(false);
    expect(fr.items.some((it) => it.group === -1)).toBe(true);
    expect(Object.prototype.hasOwnProperty.call(frozen, '_rig')).toBe(false);
    expect(fills(c)).toBe(before);
    // com a câmera do outro lado da colher, a parte congelada é o braço que fica do lado de cá: a ordem é a mesma
    const c0 = W.create(0), back = turnedView(W, 180);
    POSES.parada(c0);
    expect(otherHand(W, c0, back)).toBe(true);
    expect(seqOf(captureCreature(W.PD, freeze(c0), back))).toEqual(seqOf(captureCreature(W.PD, c0, back)));
    // o desenho de uma parte dá erro: o erro sai e cada parte volta com o desenho que tinha
    const seen: { p: Parts | null } = { p: null };
    const boom = () => {
      throw new Error('parte quebrada');
    };
    const broken = Object.create(c) as Cuca;
    broken.parts = function (cam: unknown) {
      const p = c.parts.call(this, cam) as Parts;
      p.groups![2].paint = boom;
      seen.p = p;
      return p;
    };
    expect(() => captureCreature(W.PD, broken, new W.Camera().toCamera)).toThrow('parte quebrada');
    expect(seen.p!.groups![2].paint).toBe(boom);
    expect(Object.prototype.hasOwnProperty.call(broken, '_rig')).toBe(false);
    expect(fills(c)).toBe(before);
  });
});

describe('as peças gravadas', () => {
  it('as garras ficam riscos curtos em 3D, na fundura da mão', () => {
    const W = loadPD();
    let n = 0;
    for (const deg of [0, 90, 180, 270]) {
      const view = turnedView(W, deg);
      for (const [pose, set] of Object.entries(POSES)) {
        for (let yaw = 0; yaw < 360; yaw += 45) {
          const c = W.create(yaw * DEG);
          set(c);
          const fr = captureCreature(W.PD, c, view);
          for (const it of fr.items) {
            if (it.kind !== 'line' || !has(it, CLAW)) continue;
            // (cada garra é um trecho do risco)
            for (let k = 0, a = 0; k < it.nr; k++) {
              const e = fr.R[it.run + k], q = it.pts.slice(a, e);
              let L = 0;
              for (let i = 1; i < q.length; i++) L += Math.hypot(q[i].x - q[i - 1].x, q[i].y - q[i - 1].y, q[i].z - q[i - 1].z);
              // (uma âncora por ponto deixava uma garra com até 30 cm de fundo: a 2ª revisão de 23/12)
              expect(L, `${pose} ${yaw}°, câmera ${deg}°`).toBeLessThan(6);
              n++;
              a = e;
            }
          }
        }
      }
    }
    expect(n).toBeGreaterThan(500);
  }, 30000);

  it('o que o 2.5D risca por cima, sem ponto gravado, fica na fundura da peça de onde sai: as garras na mão, o brilho na colher', () => {
    const W = loadPD(), SHINE: Rgb = [255, 230, 190];
    let claws = 0, shines = 0;
    for (const [name, set] of Object.entries(ALL)) {
      for (const yaw of [0, 30, 90, 200, 300]) {
        const c = W.create(yaw * DEG);
        set(c);
        for (const deg of [0, 45, 130, 220, 310]) {
          const v = turnedView(W, deg), fr = captureCreature(W.PD, c, v), deep = (p: Vec) => p.x * v.x + p.y * v.y + p.z * v.z;
          const ladle = fr.items.find((it) => it.kind === 'tube' && it.group === fr.tool.group)!;
          let hand: CaptureItem | null = null;
          for (const it of fr.items) {
            if (it.kind === 'vol') hand = it;
            if (it.kind !== 'line' || it.owner >= 0) continue;
            const claw = has(it, CLAW), from = claw ? hand : has(it, SHINE) && it.group === fr.tool.group ? ladle : null;
            if (!from) continue;
            const ds = from.pts.map(deep), lo = Math.min(...ds) - 0.1, hi = Math.max(...ds) + 0.1;
            for (const p of it.pts) {
              expect(deep(p), `${name} ${yaw}°, câmera a ${deg}°: ${claw ? 'garra' : 'brilho da colher'}`).toBeGreaterThan(lo);
              expect(deep(p), `${name} ${yaw}°, câmera a ${deg}°: ${claw ? 'garra' : 'brilho da colher'}`).toBeLessThan(hi);
            }
            if (claw) claws++;
            else shines++;
          }
        }
      }
    }
    expect(claws).toBeGreaterThan(200);
    expect(shines).toBeGreaterThan(200);
  });

  it('as dobras pintadas dentro de um volume não pulam de profundidade entre pontos vizinhos (sem zigue-zague)', () => {
    const W = loadPD();
    const view = new W.Camera().toCamera;
    // (a linha de visão e a tela, nas coordenadas do jogo)
    const l = Math.hypot(view.x, view.y, view.z);
    const V = [view.x / l, view.y / l, view.z / l];
    const e = Math.hypot(V[0], V[1]);
    const E1 = [-V[1] / e, V[0] / e, 0];
    const E2 = [V[1] * E1[2] - V[2] * E1[1], V[2] * E1[0] - V[0] * E1[2], V[0] * E1[1] - V[1] * E1[0]];
    let segs = 0, jumps = 0, worst = 0;
    for (const yaw of [0, 45, 90, 135, 180, 225, 270, 315]) {
      const c = W.create(yaw * DEG);
      POSES.parada(c);
      const fr = captureCreature(W.PD, c, view);
      for (const it of fr.items) {
        if (it.kind !== 'line' || it.owner < 0) continue;
        const pts = it.pts, ends = new Set(Array.from({ length: it.nr }, (_, k) => fr.R[it.run + k]));
        for (let i = 1; i < pts.length; i++) {
          if (ends.has(i)) continue;
          const a = pts[i - 1], b = pts[i];
          const d = [b.x - a.x, b.y - a.y, b.z - a.z];
          const ds = Math.hypot(d[0] * E1[0] + d[1] * E1[1] + d[2] * E1[2], d[0] * E2[0] + d[1] * E2[1] + d[2] * E2[2]);
          const dd = Math.abs(d[0] * V[0] + d[1] * V[1] + d[2] * V[2]);
          // (numa casca lisa, a profundidade muda no máximo uma vez e meia o passo na tela, mais 1 cm)
          const over = dd - (1.5 * ds + 1);
          segs++;
          if (over > 0) jumps++;
          worst = Math.max(worst, over);
        }
      }
    }
    expect(segs).toBeGreaterThan(300);
    // (antes da revisão de 23/12, o ponto do meio da curva pegava a fundura de outra dobra: 12% dos passos pulavam, até
    // 22 cm; hoje, 4%, até 3 cm)
    expect(worst).toBeLessThan(6);
    expect(jumps / segs).toBeLessThan(0.07);
  });

  it('o pontilhado (o crochê do xale, a costura dos remendos) vira tracinhos do tamanho certo, sem perder nenhum', () => {
    const W = loadPD();
    const c = W.create(30 * DEG);
    POSES.parada(c);
    // o que o 2.5D risca pontilhado: o tracinho e o espaço (cm)
    const { ctx, log } = recordingCtx();
    c.parts(new W.Camera()).paint!(ctx, 0);
    const wanted = log.map((l) => /^setLineDash\(([\d.]+),([\d.]+)\)$/.exec(l)).filter((m) => !!m).map((m) => ({ on: +m[1], off: +m[2] }));
    expect(wanted, 'a costura da barra, o crochê e a costura do ombro').toEqual([{ on: 2, off: 2 }, { on: 1.6, off: 2.2 }, { on: 1.8, off: 1.8 }]);
    const cam = new W.Camera(), fr = captureCreature(W.PD, c, turnedView(W, 0));
    const lines = fr.items.filter((it) => it.kind === 'line' && it.nr > 6).map((it) => {
      const q = it.pts.map((p) => cam.p(p)), len: number[] = [], gap: number[] = [];
      for (let k = 0, a = 0; k < it.nr; k++) {
        const e = fr.R[it.run + k];
        let d = 0;
        for (let i = a + 1; i < e; i++) d += Math.hypot(q[i].x - q[i - 1].x, q[i].y - q[i - 1].y);
        len.push(d);
        if (e < q.length) gap.push(Math.hypot(q[e].x - q[e - 1].x, q[e].y - q[e - 1].y));
        a = e;
      }
      return { len, gap };
    });
    for (const w of wanted) {
      // (a menos dos tracinhos cortados pelo fim do caminho, são todos do mesmo tamanho na tela)
      const its = lines.filter((l) => l.len.filter((d) => Math.abs(d - w.on) < 0.02).length > l.len.length * 0.7);
      expect(its.length, `${w.on} + ${w.off}`).toBeGreaterThan(0);
      for (const { len, gap } of its) {
        expect(Math.max(...len)).toBeLessThan(w.on + 0.02);
        // (o espaço, medido reto: nas curvas e nos cantos, um pouco menos)
        expect(gap.filter((d) => Math.abs(d - w.off) < 0.1).length).toBeGreaterThan(gap.length * 0.7);
      }
    }
  });

  it('cada elipse fica no lugar, do tamanho e com a inclinação que o 2.5D dá (a concha da colher, as folhas do coque, as notas)', () => {
    const W = loadPD();
    let tilted = 0;
    for (const pose of ['mexendo', 'aviso', 'cantando', 'caida'] as const) {
      for (const yaw of [30, 200]) {
        const c = W.create(yaw * DEG);
        POSES[pose](c);
        const { ctx, log } = recordingCtx(), cam = new W.Camera(), parts = c.parts(cam);
        parts.paint!(ctx, 0);
        parts.after?.(ctx);
        const fr = captureCreature(W.PD, c, turnedView(W, 0));
        // (na tela: o meio e a ponta do 1º eixo de cada elipse gravada)
        const got = fr.items.filter((it) => it.kind === 'ell').map((it) => {
          const [m, a, b] = it.pts, at = (d: Vec) => cam.p({ x: m.x + d.x, y: m.y + d.y, z: m.z + d.z }), q = cam.p(m);
          return { q, a: at(a), b: at(b) };
        });
        for (const l of log) {
          const e = /^ellipse\((.+)\)$/.exec(l)?.[1].split(',').map(Number);
          if (!e || Math.abs(e[2] - e[3]) < 0.3 || Math.abs(Math.sin(2 * e[4])) < 0.2) continue;
          const [x, y, rx, ry, rot] = e, u = { x: Math.cos(rot), y: Math.sin(rot) };
          // (a que não foi gravada: uma nota quase transparente, nascendo ou sumindo)
          const here = got.filter((g) => Math.hypot(g.q.x - x, g.q.y - y) < 0.01);
          if (!here.length) continue;
          const same = here.some((g) => Math.hypot(g.a.x - x - u.x * rx, g.a.y - y - u.y * rx) < 0.01 && Math.hypot(g.b.x - x + u.y * ry, g.b.y - y - u.x * ry) < 0.01);
          expect(same, `${pose} ${yaw}°: ${l}`).toBe(true);
          tilted++;
        }
      }
    }
    expect(tilted).toBeGreaterThan(20);
  });

  it('em qualquer zoom do jogo, as medidas dela em cm são as mesmas (os pontos, os braços, o cabelo, os brilhos, os tracinhos)', () => {
    const W = loadPD();
    // (o 2.5D pinta menos coisas abaixo de 0,85 — as garras, o crochê: cada lado é comparado com ele mesmo)
    const zooms = [[1, 0.86, 1.4], [0.6, 0.32, 0.84]];
    let seen = 0, glows = 0, dashes = 0;
    for (const [name, set] of Object.entries(ALL)) {
      for (const [first, ...rest] of zooms) {
        const c = W.create(200 * DEG);
        set(c);
        const view = turnedView(W, 130), a = captureCreature(W.PD, c, view, null, first);
        for (const z of rest) {
          const b = captureCreature(W.PD, c, view, null, z), at = `${name}, zoom ${z}`;
          expect(b.items.map((it) => `${it.kind} ${it.group} ${it.owner}`), at).toEqual(a.items.map((it) => `${it.kind} ${it.group} ${it.owner}`));
          a.items.forEach((it, i) => {
            const o = b.items[i], p = it.pts, q = o.pts, what = `${at}: ${it.kind} ${i}`;
            const off = (r: Vec, t: Vec) => Math.hypot(r.x - t.x, r.y - t.y, r.z - t.z);
            // (o risco pontilhado que muda de tracinho bem numa quina pode ter um ponto repetido a mais)
            if (it.nr > 6) {
              for (const [x, y] of [[p, q], [q, p]]) for (const r of x) expect(Math.min(...y.map((t) => off(r, t))), what).toBeLessThan(0.01);
              dashes++;
            } else {
              expect(o.np, what).toBe(it.np);
              p.forEach((r, k) => expect(off(r, q[k]), what).toBeLessThan(0.01));
            }
            expect(o.r0 || 0, what).toBeCloseTo(it.r0 || 0, 6);
            expect(o.r1 || 0, what).toBeCloseTo(it.r1 || 0, 6);
            expect(o.glow, what).toBeCloseTo(it.glow, 6);
            if (it.glow > 0) glows++;
            seen++;
          });
        }
      }
    }
    expect(seen).toBeGreaterThan(1000);
    expect(glows).toBeGreaterThan(20);
    expect(dashes).toBeGreaterThan(20);
  });

  it('de um quadro para o outro, a costura do remendo tem os mesmos pontos (o arredondamento não troca o tracinho do canto)', () => {
    // (9 cm de lado e tracinhos de 1,8: cada tracinho do canto acaba bem nele. Trocando, tudo o que vem depois na malha mudava
    // de lugar, e as cores e os triângulos dela subiam inteiros para a placa de vídeo em metade dos quadros)
    const W = loadPD();
    for (const zoom of [0.43, 0.6, 1]) {
      const c = W.create(35 * DEG);
      POSES.mexendo(c);
      let old: CaptureFrame | null = null, was = '', seams = 0;
      for (let i = 0; i < 90; i++) {
        c.update(1 / 60, { hero: { x: 5000, y: 5000 } });
        old = captureCreature(W.PD, c, turnedView(W, 0), old, zoom);
        const now = old.items.filter((it) => it.kind === 'line' && it.nr > 6).map((it) => `${it.np}/${it.nr}`).join(' ');
        if (i > 0) expect(now, `zoom ${zoom}, quadro ${i}`).toBe(was);
        was = now;
        seams += now ? 1 : 0;
      }
      expect(seams).toBe(90);
    }
  });

  it('o cabelo sai com as mechas do 2.5D (as bases e as pontas de cada uma, no lugar delas na tela)', () => {
    const W = loadPD();
    const PD = W.PD as { creatures: { paint: { furOutline: (...a: unknown[]) => { V: Vec[]; T: Vec[]; n: number } | null } } };
    const own = PD.creatures.paint.furOutline;
    const seen: { V: Vec[]; T: Vec[]; n: number }[] = [];
    PD.creatures.paint.furOutline = function (this: unknown, ...a: unknown[]) {
      const f = own.apply(this, a);
      if (f) seen.push(f);
      return f;
    };
    const c = W.create(200 * DEG);
    POSES.parada(c);
    const cam = new W.Camera();
    // (a gravação, na câmera de sempre com zoom 1; depois, o 2.5D de verdade)
    const furs = captureCreature(W.PD, c, turnedView(W, 0)).items.filter((it) => it.kind === 'fur');
    seen.length = 0;
    c.parts(cam).paint!(recordingCtx().ctx, 0);
    expect(furs.length).toBeGreaterThan(0);
    expect(seen.length).toBe(furs.length);
    // (a gravação roda na mesma ordem: a parte de trás do cabelo, o coque)
    furs.forEach((it, i) => {
      const at = it.pts.slice(1).map((q) => cam.p(q));
      expect(at.length).toBe(seen[i].n * 4);
      for (let k = 0; k < seen[i].n; k++) {
        const v = seen[i].V[k], t = seen[i].T[k];
        expect(Math.hypot(at[k * 4].x - v.x, at[k * 4].y - v.y)).toBeLessThan(0.01);
        expect(Math.hypot(at[k * 4 + 2].x - t.x, at[k * 4 + 2].y - t.y)).toBeLessThan(0.01);
      }
    });
  });

  it('apanhando, o clarão clareia os volumes e os detalhes como no 2.5D, e some sozinho', () => {
    const W = loadPD();
    const c = W.create(30 * DEG);
    step(c, 0.5);
    const calm = captureCreature(W.PD, c, turnedView(W, 0));
    for (const it of calm.items) if (it.look) expect(it.tint).toBe(it.look);
    c.action('hurt', c.yaw);
    step(c, 0.03);
    const k = Math.round(c.flash() * 10) / 10;
    expect(k).toBeGreaterThan(0.1);
    const fr = captureCreature(W.PD, c, turnedView(W, 0));
    let n = 0;
    for (const it of fr.items) {
      if (!it.look) continue;
      const a = parseColor(it.look.base)!, b = parseColor(it.tint!.base)!;
      for (let j = 0; j < 3; j++) expect(b[j]).toBe(Math.round(a[j] + (255 - a[j]) * k));
      // (a sombra e o brilho, não: são transparentes, por cima)
      expect(it.tint!.shade).toBe(it.look.shade);
      n++;
    }
    expect(n).toBeGreaterThan(12);
    // o avental, já clareado pelo próprio desenho
    const apron = [0xcd, 0xbd, 0x8c].map((v) => Math.round(v + (255 - v) * k)) as unknown as Rgb;
    expect(fr.items.some((it) => has(it, apron))).toBe(true);
    step(c, 0.3);
    for (const it of captureCreature(W.PD, c, turnedView(W, 0)).items) if (it.look) expect(it.tint).toBe(it.look);
  });

  it('cantando, as notas têm o brilho em volta; a colher cheia e o desmaio, o clarão', () => {
    const W = loadPD();
    const c = W.create(30 * DEG);
    POSES.cantando(c);
    const notes = captureCreature(W.PD, c, turnedView(W, 0)).items.filter((it) => it.group === AFTER);
    expect(notes.length).toBeGreaterThan(6);
    // (o shadowBlur de 6 px no zoom 1, da cor da nota)
    for (const it of notes) {
      expect(it.glow).toBe(6);
      expect(it.glowCol).toEqual(it.col);
    }
    const f = W.create(30 * DEG);
    step(f, 0.5);
    f.action('die', f.yaw);
    step(f, 0.2);
    expect(f.dying).toBeGreaterThan(0.1);
    const out = captureCreature(W.PD, f, turnedView(W, 0)).items.filter((it) => it.group === AFTER);
    const flash = out.filter((it) => it.kind === 'glow');
    expect(flash.length).toBe(1);
    // (do lilás do meio até transparente na beirada)
    expect(flash[0].col![3]).toBeGreaterThan(0.1);
    expect(flash[0].glowCol![3]).toBe(0);
    expect(out.filter((it) => it.kind === 'poly').length, 'as faíscas').toBeGreaterThan(4);
    // no aviso, a colher cheia acende o caldo somando luz
    const w = W.create(30 * DEG);
    POSES.aviso(w);
    expect(captureCreature(W.PD, w, turnedView(W, 0)).items.some((it) => it.kind === 'glow' && it.add)).toBe(true);
  });

  it('cada nota da cantiga fica inteira na fundura da cabeça dela (a haste pegava a de outra nota, até 1,2 m fora)', () => {
    const W = loadPD();
    let stems = 0;
    for (const yaw of [51.6, 142.1, 300]) {
      for (const deg of [0, 90, 200]) {
        const c = W.create(yaw * DEG);
        step(c, 0.5);
        c.action('song', c.yaw);
        step(c, 0.35);
        for (let i = 0; i < 6; i++) {
          step(c, 0.15);
          const fr = captureCreature(W.PD, c, turnedView(W, deg)), V = fr.view!;
          const deep = (p: Vec) => p.x * V.x + p.y * V.y + p.z * V.z;
          // (a nota: a bola dela e, no mesmo tom e força, a haste e a bandeirinha, ou a 2ª bola e a barra)
          let note: CaptureItem | null = null, head = 0;
          for (const it of fr.items) {
            if (it.group !== AFTER) continue;
            if (!note || it.col !== note.col || it.a !== note.a) {
              expect(it.kind).toBe('ell');
              head = deep(it.pts[0]);
            } else {
              stems++;
              for (const p of it.kind === 'ell' ? [it.pts[0]] : it.pts) expect(Math.abs(deep(p) - head), `${it.kind}, lado ${yaw}°, câmera ${deg}°`).toBeLessThan(5);
            }
            note = it;
          }
        }
      }
    }
    expect(stems).toBeGreaterThan(200);
  });

  it('nada do quadro de antes sobra: as marcas de uma pose não passam para a seguinte', () => {
    const W = loadPD();
    const c = W.create(30 * DEG);
    POSES.cantando(c);
    let old = captureCreature(W.PD, c, turnedView(W, 0));
    expect(old.items.some((it) => it.glow > 0)).toBe(true);
    const calm = W.create(30 * DEG);
    POSES.parada(calm);
    old = captureCreature(W.PD, calm, turnedView(W, 0), old);
    const lit = old.items.filter((it) => it.glow > 0);
    // (só os olhos têm brilho, parada)
    expect(lit.length).toBe(2);
    for (const it of lit) expect(has(it, EYE)).toBe(true);
    expect(old.items.some((it) => it.group === AFTER)).toBe(false);
  });
});

describe('a ordem da pintura', () => {
  it('na câmera de sempre é a do 2.5D, cada peça uma vez, como foi pintada (menos as notas de trás: elas somem atrás do corpo)', () => {
    const W = loadPD();
    for (const [name, set] of Object.entries(ALL)) {
      for (let yaw = 0; yaw < 360; yaw += 60) {
        const c = W.create(yaw * DEG);
        set(c);
        const fr = captureCreature(W.PD, c, turnedView(W, 0));
        const body = seqOf(fr).filter((k) => fr.items[k].group !== AFTER);
        expect(body, `${name} ${yaw}°`).toEqual(fr.items.filter((it) => it.group !== AFTER).map((it) => it.id));
        expect(fr.nseq).toBe(fr.items.length);
      }
    }
  });

  it('as notas rodando em volta dela: as de trás antes do corpo, as da frente por cima', () => {
    const W = loadPD();
    let behind = 0, before = 0;
    for (const deg of [0, 90, 180, 270]) {
      const view = turnedView(W, deg);
      for (const yaw of [0, 120, 240]) {
        const c = W.create(yaw * DEG);
        POSES.cantando(c);
        const fr = captureCreature(W.PD, c, view), seq = seqOf(fr);
        expect(new Set(seq).size).toBe(fr.items.length);
        const body = seq.map((k, i) => (fr.items[k].group === AFTER ? -1 : i)).filter((i) => i >= 0);
        // (a nota inteira de um lado só: as peças dela, seguidas e da mesma cor e transparência, vão com a 1ª)
        let note: CaptureItem | null = null, d = 0;
        for (const it of fr.items) {
          if (it.group !== AFTER) continue;
          const i = seq.indexOf(it.id), q = it.pts[0];
          if (!note || it.col !== note.col || it.a !== note.a) d = (q.x - c.pos.x) * view.x + (q.y - c.pos.y) * view.y;
          note = it;
          expect(i < body[0], `câmera ${deg}°, ${yaw}°`).toBe(d < 0);
          expect(i > body[body.length - 1]).toBe(d >= 0);
          if (d < 0) behind++;
          else before++;
        }
      }
    }
    expect(behind).toBeGreaterThan(20);
    expect(before).toBeGreaterThan(20);
  });

  it('as notas de trás ficam mais apagadas do lado que a câmera vê, e as faíscas do desmaio, sempre por cima dela', () => {
    const W = loadPD();
    for (const deg of [0, 90, 180]) {
      const view = turnedView(W, deg);
      const c = W.create(120 * DEG);
      POSES.cantando(c);
      // (a força de cada nota sem o apagado das de trás: a mesma de qualquer câmera)
      const alphas = (v: Vec) => {
        const f = captureCreature(W.PD, c, v), at = seqOf(f), dress = f.items.find((it) => it.group === 0)!.id;
        return f.items.filter((it) => it.group === AFTER).map((it) => {
          const far = at.indexOf(it.id) < at.indexOf(dress);
          return { far, full: it.a / (far ? 0.55 : 1) };
        });
      };
      const rest = alphas(turnedView(W, 0)), got = alphas(view);
      expect(got.length).toBe(rest.length);
      expect(got.some((n) => n.far) && got.some((n) => !n.far)).toBe(true);
      got.forEach((n, i) => expect(n.full, `câmera ${deg}°, peça ${i}`).toBeCloseTo(rest[i].full, 6));
      const s = W.create(225 * DEG);
      MORE.sumindo(s);
      const fr = captureCreature(W.PD, s, view), seq = seqOf(fr), after = seq.filter((k) => fr.items[k].group === AFTER);
      expect(after.length).toBeGreaterThan(20);
      expect(seq.slice(-after.length)).toEqual(after);
    }
  });

  it('com a colher na mão do outro lado, os braços trocam de lugar: o de cá onde a mão dele está, o de lá atrás do vestido', () => {
    const W = loadPD();
    let flippedN = 0, inFront = 0, behind = 0;
    for (const deg of [90, 180, 270]) {
      const view = turnedView(W, deg);
      for (const [name, set] of Object.entries(POSES)) {
        for (let yaw = 0; yaw < 360; yaw += 45) {
          const c = W.create(yaw * DEG);
          set(c);
          const fr = captureCreature(W.PD, c, view), seq = seqOf(fr), where = `${name} ${yaw}°, câmera ${deg}°`;
          // ninguém some nem aparece duas vezes
          expect([...seq].sort((a, b) => a - b), where).toEqual(fr.items.map((it) => it.id));
          if (!otherHand(W, c, view)) continue;
          flippedN++;
          const R = c._rig(new W.Camera());
          const arm = (sh: Vec) => fr.items.find((it) => it.kind === 'limb' && it.pts[0].x === sh.x && it.pts[0].y === sh.y && it.pts[0].z === sh.z)!;
          const mine = arm(R.sh[1]), far = arm(R.sh[0]), at = (id: number) => seq.indexOf(id);
          expect([mine.group, far.group], where).toEqual([1, 2]);
          const trunk = fr.items.filter((it) => it.group === 2);
          const dress = trunk.find((it) => it.kind === 'vol')!;
          // o braço de lá (o da colher) antes do vestido; o de cá no lugar dele, por cima do vestido
          expect(at(far.id), where).toBeLessThan(at(dress.id));
          expect(at(mine.id), where).toBeGreaterThan(at(dress.id));
          // e o resto do braço de cá (o antebraço, a mão, as garras): com a mão na frente dela, por cima do tronco inteiro;
          // com a mão nas costas e ela de frente (ou no colo e ela de costas), atrás dele. A revisão de 26/12 achou a mão
          // das costas pintada na frente do xale
          const lastTrunk = Math.max(...trunk.map((it) => at(it.id))), firstTrunk = Math.min(...trunk.map((it) => at(it.id)));
          const toward = ((R.handR.x - R.chest.x) * view.x + (R.handR.y - R.chest.y) * view.y) / Math.hypot(view.x, view.y);
          for (const it of fr.items) {
            if (it.group !== 1 || it === mine) continue;
            if (toward > 3) expect(at(it.id), where).toBeGreaterThan(lastTrunk);
            if (toward < -6) expect(at(it.id), where).toBeLessThan(firstTrunk);
          }
          if (toward > 3) inFront++;
          if (toward < -6) behind++;
        }
      }
    }
    expect(flippedN).toBeGreaterThan(30);
    expect(Math.min(inFront, behind)).toBeGreaterThan(8);
  }, 30000);

  it('diz de que parte é cada peça (a saia 0, o braço de lá 1, o tronco 2, a colher 3, a cabeça 4, a mão no olho 5)', () => {
    const W = loadPD();
    const c = W.create(30 * DEG);
    POSES.parada(c);
    const fr = captureCreature(W.PD, c, turnedView(W, 0));
    expect(partOrder(fr).sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4]);
    expect(fr.items.find((it) => it.kind === 'ell' && has(it, [0x6e, 0x44, 0x21]))?.group, 'a concha').toBe(3);
    expect(fr.items.find((it) => has(it, EYE))?.group, 'o olho').toBe(4);
    // acordando, a mão que esfrega o olho é a parte 5: o antebraço, a mão e as garras; o braço fica na parte 1
    const w = W.create(30 * DEG);
    step(w, 0.7);
    w.action('wake', w.yaw);
    step(w, 0.45);
    const fw = captureCreature(W.PD, w, new W.Camera().toCamera);
    const five = fw.items.filter((it) => it.group === 5);
    expect(five.some((it) => it.kind === 'limb'), 'o antebraço').toBe(true);
    expect(five.some((it) => it.kind === 'vol' && it.look!.base === '#74833f'), 'a mão').toBe(true);
    expect(five.some((it) => it.kind === 'line' && has(it, CLAW)), 'as garras').toBe(true);
    expect(fw.items.some((it) => it.group === 1 && it.kind === 'limb'), 'o braço').toBe(true);
  });

  it('girada, as partes vêm na ordem do 2.5D com a Cuca girada na câmera de sempre', () => {
    const W = loadPD();
    type Group = { paint?: unknown };
    const lib = (W.PD as unknown as { creatures: { byDepth: (cam: unknown, gs: Group[]) => Group[] } }).creatures;
    const own = lib.byDepth;
    const rest = new W.Camera();
    let compared = 0, flippedN = 0;
    const orders = new Set<string>();
    for (const [pose, set] of Object.entries(POSES)) {
      for (let yaw = 0; yaw < 360; yaw += 30) {
        for (const deg of [45, 90, 180, 270]) {
          const c = W.create(yaw * DEG);
          set(c);
          const view = turnedView(W, deg);
          if (otherHand(W, c, view)) flippedN++;
          const got = partOrder(captureCreature(W.PD, c, view));
          // (a troca é só durante a gravação: o 2.5D volta a ter a conta dele)
          expect(lib.byDepth).toBe(own);
          // o 2.5D de verdade: a mesma Cuca girada, na câmera de sempre, com a ordem que ele mesmo faz
          const t = turnedCuca(W, set, yaw, deg);
          let seen: number[] = [];
          lib.byDepth = function (this: unknown, cam: unknown, gs: Group[]) {
            const o = own.call(this, cam, gs);
            seen = o.map((g) => gs.indexOf(g));
            return o;
          };
          try {
            t.parts(rest).paint!(recordingCtx().ctx, 0);
          } finally {
            lib.byDepth = own;
          }
          expect(got, `${pose} ${yaw}°, câmera ${deg}°`).toEqual(seen.filter((i) => got.includes(i)));
          compared++;
          orders.add(got.join());
        }
      }
    }
    expect(compared).toBe(288);
    expect(flippedN, 'a colher na mão do outro lado').toBeGreaterThan(100);
    expect(orders.size, 'girando, a ordem muda').toBeGreaterThan(2);
  }, 30000);
});

describe('as cores do canvas', () => {
  it('lê #rgb, #rrggbb, rgb() e rgba(); o que não é cor (um degradê) volta null', () => {
    expect(parseColor('#1b100d')).toEqual([0x1b, 0x10, 0x0d, 1]);
    expect(parseColor('#fff')).toEqual([255, 255, 255, 1]);
    expect(parseColor('rgba(24,34,8,0.45)')).toEqual([24, 34, 8, 0.45]);
    expect(parseColor('rgb(10, 20, 30)')).toEqual([10, 20, 30, 1]);
    expect(parseColor({})).toBeNull();
    expect(parseColor('nada')).toBeNull();
  });
});
