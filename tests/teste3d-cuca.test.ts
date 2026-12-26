// O teste 3D (prototipos/pindorama-3d/, da [arte]), etapa 3: a malha da Cuca (bicho3d.js e pintura3d.js). O desenho
// gravado vira uma malha só, na ordem em que o 2.5D pinta: cada peça com o contorno dela antes. Se ela mostra o mesmo que
// o 2.5D, quem confere é o teste3d-cuca-igual.test.ts, ponto a ponto; aqui ficam as regras da malha: os números, o
// orçamento do celular, a frente dos triângulos, a fundura (o caldeirão, o chão), a transparência e o tamanho de chefe.

import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Bicho3D } from '../prototipos/pindorama-3d/js/bicho3d.js';
import { AFTER, captureCreature } from '../prototipos/pindorama-3d/js/gravacao3d.js';
import type { CaptureFrame, CaptureItem } from '../prototipos/pindorama-3d/js/gravacao3d.js';
import { INK_MAX, paintMaterials } from '../prototipos/pindorama-3d/js/pintura3d.js';
import { DEG, EYE, HERO_FAR, MORE, POSES, fight, hit, loadPD, mats, near, pullOf, sent, step, turnedView, viewAxes } from './teste3d-cuca-helpers';
import type { Cuca, Sent, Vec } from './teste3d-cuca-helpers';

type Creature = InstanceType<typeof Bicho3D>;
type Owner = { vS: number; vE: number; iS: number; iE: number; ell: unknown; c0: ArrayLike<number>; planes: Float32Array };
/** O que o Bicho3D guarda por dentro (os testes olham a malha antes de subir). */
type Inside = {
  out: { P: Float32Array; I: Uint32Array; n: number; ni: number };
  owners: (Owner | null)[];
  slots: { last: unknown; shapes: unknown[] }[];
  _planes: (o: Owner) => void;
} & Record<string, unknown>;
const inside = (b: Creature) => b as unknown as Inside;
/** A malha do quadro `fr`. */
function meshOf(fr: CaptureFrame, pull: ReturnType<typeof pullOf> = null): Creature {
  const b = new Bicho3D(mats());
  b.update(fr, pull);
  return b;
}
type Span = { it: CaptureItem; v0: number; v1: number; i0: number; i1: number };
/** O pedaço da malha (pontos e triângulos) que cada peça fez, na ordem em que foram montadas. */
function spans(b: Creature): Span[] {
  const I = inside(b), out: Span[] = [];
  const kinds: Record<string, number> = { _volume: 0, _limb: 0, _oval: 0, _poly: 0, _line: 0, _fur: 0, _glow: 0 };
  for (const k of Object.keys(kinds)) {
    const own = (I[k] as (...a: unknown[]) => void).bind(b);
    I[k] = (...args: unknown[]) => {
      const s: Span = { it: args[0] as CaptureItem, v0: I.out.n, v1: 0, i0: I.out.ni, i1: 0 };
      own(...args);
      s.v1 = I.out.n;
      s.i1 = I.out.ni;
      out.push(s);
    };
  }
  return out;
}
const isInk = (m: Sent, v: number) => m.C1[v * 4 + 3] > 0;
const point = (m: Sent, v: number) => new THREE.Vector3(m.P[v * 3], m.P[v * 3 + 1], m.P[v * 3 + 2]);
const normal = (m: Sent, v: number) => new THREE.Vector3(m.N[v * 3], m.N[v * 3 + 1], m.N[v * 3 + 2]);
const ALL = { ...POSES, ...MORE, golpe: hit };

/** Quantos triângulos dos cascos do quadro `fr` estão do avesso (a frente virada para o meio do volume). */
function invertedFaces(b: Creature, fr: CaptureFrame): number {
  const { out, owners } = inside(b), P = out.P, I = out.I;
  let inv = 0;
  for (const it of fr.items) {
    const o = owners[it.id];
    if (it.kind !== 'vol' || !o || o.ell) continue;
    const m = [0, 0, 0], k = o.vE - o.vS;
    for (let v = o.vS; v < o.vE; v++) for (let j = 0; j < 3; j++) m[j] += P[v * 3 + j] / k;
    for (let f = o.iS; f < o.iE; f += 3) {
      const [a, bb, d] = [I[f] * 3, I[f + 1] * 3, I[f + 2] * 3];
      const e1 = [0, 1, 2].map((j) => P[bb + j] - P[a + j]), e2 = [0, 1, 2].map((j) => P[d + j] - P[a + j]);
      const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      const l = Math.hypot(n[0], n[1], n[2]);
      if (l < 1e-9) continue;
      const out3 = [0, 1, 2].reduce((s, j) => s + n[j] * ((P[a + j] + P[bb + j] + P[d + j]) / 3 - m[j]), 0);
      if (out3 / l < -0.05) inv++;
    }
  }
  return inv;
}

describe('a malha da Cuca', () => {
  it('sai com números de verdade em todas as poses, dentro do orçamento do celular', () => {
    const W = loadPD();
    for (const [name, set] of Object.entries(ALL)) {
      for (const deg of [0, 130]) {
        const c = W.create(100 * DEG);
        set(c);
        const b = meshOf(captureCreature(W.PD, c, turnedView(W, deg)));
        const m = sent(b);
        // (medido: 4.000 a 5.400 triângulos, já com os contornos; o orçamento da Cuca é de 25 mil)
        expect(b.tris, name).toBeGreaterThan(3000);
        expect(b.tris, name).toBeLessThan(9000);
        expect(m.I.length).toBe(b.tris * 3);
        for (let i = 0; i < b.verts * 3; i++) if (!Number.isFinite(m.P[i]) || !Number.isFinite(m.N[i])) throw new Error(`${name}: ponto ${Math.floor(i / 3)}`);
        for (let k = 0; k < m.I.length; k++) if (m.I[k] >= b.verts) throw new Error(`${name}: índice ${k}`);
        // (as normais com comprimento, para a luz e o contorno)
        let flat = 0;
        for (let v = 0; v < b.verts; v++) if (normal(m, v).length() < 0.2) flat++;
        expect(flat, name).toBe(0);
      }
    }
  });

  it('são 2 desenhos do mesmo programa: a cor, que não escreve a fundura, e logo depois o fundo, que só escreve ela', () => {
    const { color, depth } = paintMaterials(new THREE.Vector3(0, 1, 0));
    expect([color.vertexShader, color.fragmentShader]).toEqual([depth.vertexShader, depth.fragmentShader]);
    expect([color.depthTest, color.depthWrite, color.colorWrite]).toEqual([true, false, true]);
    expect([depth.depthTest, depth.depthWrite, depth.colorWrite]).toEqual([true, true, false]);
    // (as cores saem multiplicadas pela transparência)
    expect([color.blending, color.blendSrc, color.blendDst]).toEqual([THREE.CustomBlending, THREE.OneFactor, THREE.OneMinusSrcAlphaFactor]);
    expect([color.uniforms.uDepthOnly.value, depth.uniforms.uDepthOnly.value]).toEqual([0, 1]);
    const W = loadPD();
    const c = W.create(0);
    POSES.parada(c);
    const b = meshOf(captureCreature(W.PD, c));
    expect(b.group.children).toEqual([b.mesh, b.depthMesh]);
    expect(b.depthMesh.geometry).toBe(b.mesh.geometry);
    b.setOrder(15.3);
    expect(b.mesh.renderOrder).toBe(15.3);
    expect(b.depthMesh.renderOrder).toBeGreaterThan(15.3);
    expect(b.depthMesh.renderOrder).toBeLessThan(15.32);
  });

  it('os triângulos saem na ordem da pintura, cada peça com o contorno dela antes do preenchimento', () => {
    const W = loadPD();
    for (const [name, set] of Object.entries(ALL)) {
      const c = W.create(30 * DEG);
      set(c);
      const fr = captureCreature(W.PD, c, turnedView(W, 0));
      const b = new Bicho3D(mats());
      const list = spans(b);
      b.update(fr);
      const m = sent(b), tubes = new Set(fr.items.filter((it) => it.kind === 'tube').map((it) => it.id));
      // (os riscos com contorno, a colher e os gravetos, saem do mesmo jeito; aqui, as outras peças)
      expect(list.map((s) => s.it.id), name).toEqual([...fr.seq.subarray(0, fr.nseq)].filter((k) => !tubes.has(k)));
      let end = 0, inked = 0;
      for (const s of list) {
        // (um pedaço depois do outro, nos pontos e nos triângulos)
        expect(s.i0).toBeGreaterThanOrEqual(end);
        end = s.i1;
        let fill = false;
        for (let k = s.i0; k < s.i1; k++) {
          const v = m.I[k];
          if (v < s.v0 || v >= s.v1) throw new Error(`${name}: a peça ${s.it.id} usa o ponto ${v} de outra`);
          if (!isInk(m, v)) fill = true;
          else if (fill) throw new Error(`${name}: o contorno da peça ${s.it.id} por cima dela`);
          else inked++;
        }
        if (s.it.ink > 0) expect(isInk(m, m.I[s.i0]), `${name}: peça ${s.it.id}`).toBe(true);
      }
      expect(inked).toBeGreaterThan(3000);
    }
  });

  it('um desenho com muito mais peças que o dela também sai inteiro (as listas crescem)', () => {
    const W = loadPD();
    const c = W.create(30 * DEG);
    POSES.cantando(c);
    const fr = captureCreature(W.PD, c, turnedView(W, 0)), one = meshOf(fr);
    const seq = [...fr.seq.subarray(0, fr.nseq)];
    const many = { ...fr, seq: Int32Array.from([...seq, ...seq, ...seq, ...seq, ...seq]), nseq: seq.length * 5 };
    const b = meshOf(many as CaptureFrame);
    expect(seq.length * 5).toBeGreaterThan(256);
    expect([b.verts, b.tris]).toEqual([one.verts * 5, one.tris * 5]);
    const a = sent(one), m = sent(b);
    for (let i = 0; i < a.C0.length; i++) if (m.C0[i + a.C0.length * 4] !== a.C0[i]) throw new Error(`cor ${i}`);
    for (let i = 0; i < a.I.length; i++) if (m.I[i + a.I.length * 4] !== a.I[i] + one.verts * 4) throw new Error(`índice ${i}`);
  });

  it('a frente dos volumes fica para fora, e o que está à vista tem a normal para o lado da câmera (a luz sai certa)', () => {
    const W = loadPD();
    const view = turnedView(W, 0), V = new THREE.Vector3(...(viewAxes(view).V as [number, number, number]));
    let solids = 0, inverted = 0, seen = 0, away = 0;
    for (const yaw of [20, 200]) {
      const c = W.create(yaw * DEG);
      POSES.mexendo(c);
      const b = new Bicho3D(mats());
      const list = spans(b);
      b.update(captureCreature(W.PD, c, view));
      const m = sent(b);
      for (const s of list) {
        const solid = s.it.kind === 'vol';
        for (let k = s.i0; k < s.i1; k += 3) {
          const v = [m.I[k], m.I[k + 1], m.I[k + 2]];
          // (o contorno usa a normal para outra coisa: para onde alargar)
          if (isInk(m, v[0])) continue;
          const [p, q, r] = v.map((i) => point(m, i));
          const face = q.sub(p).cross(r.sub(p)), l = face.length();
          if (l < 1e-6) continue;
          // (a base, virada para baixo, ninguém vê: fica com a normal do pano em volta)
          if (solid && face.y / l > -0.7) {
            solids++;
            if (face.dot(normal(m, v[0]).add(normal(m, v[1])).add(normal(m, v[2]))) <= 0) inverted++;
          }
          if (face.dot(V) / l < 0.05) continue;
          seen++;
          // (a média dos 3: na beirada, a normal lisa de um ponto só pode virar um pouco para trás)
          if (v.reduce((sum, i) => sum + normal(m, i).normalize().dot(V) / 3, 0) < -0.1) away++;
        }
      }
    }
    expect(solids).toBeGreaterThan(1500);
    expect(inverted).toBe(0);
    expect(seen).toBeGreaterThan(2000);
    expect(away / seen).toBeLessThan(0.01);
  });

  it('o contorno alarga para fora da peça na tela, e na emenda do braço com o corpo, só para os lados', () => {
    const W = loadPD();
    const view = turnedView(W, 0), { V, scr } = viewAxes(view);
    const v3 = new THREE.Vector3(...(V as [number, number, number]));
    let vols = 0, seams = 0;
    for (const [name, set] of Object.entries(ALL)) {
      for (const yaw of [30, 200]) {
        const c = W.create(yaw * DEG);
        set(c);
        const fr = captureCreature(W.PD, c, view);
        const b = new Bicho3D(mats());
        const list = spans(b);
        b.update(fr);
        const m = sent(b);
        for (const s of list) {
          const at = (v: number) => scr(m.P[v * 3], m.P[v * 3 + 1], m.P[v * 3 + 2]);
          const n = (v: number) => scr(m.N[v * 3], m.N[v * 3 + 1], m.N[v * 3 + 2]);
          if (s.it.kind === 'limb') {
            // (o começo do braço: os 10 pontos do anel, no contorno, sem nada no sentido dele)
            const [p, q] = s.it.pts, dir = new THREE.Vector3(q.x - p.x, q.z - p.z, q.y - p.y);
            const along = dir.sub(v3.clone().multiplyScalar(dir.dot(v3))).normalize();
            const body = (s.v1 - s.v0) / 2;
            for (let k = 0; k < 10; k++) {
              expect(Math.abs(normal(m, s.v0 + body + k).dot(along)), `${name} ${yaw}°`).toBeLessThan(1e-3);
              seams++;
            }
            continue;
          }
          if (s.it.kind !== 'vol') continue;
          vols++;
          // (a beirada da peça na tela: os pontos do contorno convexo dela)
          const body = (s.v1 - s.v0) / 2, P = Array.from({ length: body }, (_, k) => at(s.v0 + k));
          for (let k = 0; k < body; k++) {
            const w = n(s.v0 + body + k), l = Math.hypot(w[0], w[1]);
            if (l < 0.3) continue;
            // (é da beirada? ninguém passa dele no sentido da normal, a menos de 1 mm)
            const e = [w[0] / l, w[1] / l], h = P[k][0] * e[0] + P[k][1] * e[1];
            const top = Math.max(...P.map((r) => r[0] * e[0] + r[1] * e[1]));
            const mid = P.reduce((r, x) => r + (x[0] * e[0] + x[1] * e[1]) / body, 0);
            if (top - h < 0.1) expect(h, `${name} ${yaw}°: o contorno da peça ${s.it.id} para dentro`).toBeGreaterThan(mid);
          }
        }
      }
    }
    expect(vols).toBeGreaterThan(100);
    expect(seams).toBe(4 * 10 * 2 * Object.keys(ALL).length);
  }, 30000);

  it('a barra da saia tem contorno também caída (a direção dele conta a base, a da luz não)', () => {
    const W = loadPD();
    const view = turnedView(W, 0), { scr } = viewAxes(view);
    for (const set of [POSES.parada, POSES.caida]) {
      const c = W.create(200 * DEG);
      set(c);
      const fr = captureCreature(W.PD, c, view);
      const b = new Bicho3D(mats());
      const list = spans(b);
      b.update(fr);
      const m = sent(b), skirt = list.find((s) => s.it.kind === 'vol' && s.it.group === 0 && s.it.np > 30)!;
      const body = (skirt.v1 - skirt.v0) / 2;
      // o ponto mais baixo dela na tela: o contorno alarga para baixo; a luz continua a do lado do pano (quase deitada)
      let low = -1, y = -Infinity;
      for (let k = 0; k < body; k++) {
        const p = scr(m.P[(skirt.v0 + k) * 3], m.P[(skirt.v0 + k) * 3 + 1], m.P[(skirt.v0 + k) * 3 + 2])[1];
        if (-p > y) {
          y = -p;
          low = k;
        }
      }
      const out = normal(m, skirt.v0 + body + low), lit = normal(m, skirt.v0 + low);
      expect(out.y).toBeLessThan(lit.y - 0.2);
      expect(lit.y).toBeGreaterThan(-0.2);
    }
  });

  it('o olho fica colado na casca do calombo (nem enterrado, nem solto no ar)', () => {
    const W = loadPD();
    const c = W.create(300 * DEG);
    POSES.parada(c);
    const fr = captureCreature(W.PD, c), b = meshOf(fr);
    const eyes = fr.items.filter((it) => it.kind === 'ell' && it.owner >= 0 && !!it.col && near(it.col, EYE));
    expect(eyes.length).toBe(2);
    const [eye, other] = eyes, bump = fr.items[eye.owner].pts;
    // o meio do calombo e o raio dele (uma bola de pontos)
    const m = bump.reduce((s, p) => ({ x: s.x + p.x / bump.length, y: s.y + p.y / bump.length, z: s.z + p.z / bump.length }), { x: 0, y: 0, z: 0 });
    const r = Math.max(...bump.map((p) => Math.hypot(p.x - m.x, p.y - m.y, p.z - m.z)));
    // os pontos da malha com a cor do olho (a íris): na casca, a menos de 1,5 cm dela
    const { P, C0 } = sent(b);
    let found = 0;
    const dist = (i: number, q: Vec) => Math.hypot(P[i * 3] - q.x, P[i * 3 + 2] - q.y, P[i * 3 + 1] - q.z);
    for (let i = 0; i < b.verts; i++) {
      // (sem o brilho em volta, transparente)
      if (C0[i * 4 + 3] < 250 || !near([C0[i * 4], C0[i * 4 + 1], C0[i * 4 + 2]], EYE)) continue;
      // (só os pontos deste olho: os mais perto dele que do outro)
      if (dist(i, eye.c) > dist(i, other.c)) continue;
      found++;
      expect(Math.abs(dist(i, m) - r), `ponto ${i}`).toBeLessThan(1.5);
    }
    expect(found).toBeGreaterThan(8);
  });

  it('todo detalhe pintado num volume fica na casca dele (o avental não passa da beirada da saia)', () => {
    const W = loadPD();
    let n = 0, worst = 0;
    for (const deg of [0, 90, 220]) {
      for (const yaw of [45, 130, 250]) {
        const c = W.create(yaw * DEG);
        POSES.parada(c);
        const b = new Bicho3D(mats());
        const list = spans(b);
        const fr = captureCreature(W.PD, c, turnedView(W, deg));
        b.update(fr);
        const I = inside(b), P = I.out.P;
        for (const s of list) {
          const o = s.it.owner >= 0 ? I.owners[s.it.owner] : null;
          if (!o || o.ell || (s.it.kind !== 'poly' && s.it.kind !== 'line' && s.it.kind !== 'ell')) continue;
          I._planes(o);
          // (os pontos do risco fino ficam ao lado da casca, até meia largura dele)
          const slack = s.it.kind === 'line' && s.it.w <= 2 ? s.it.w : 0.01;
          for (let v = s.v0; v < s.v1; v++) {
            // (a distância até o plano mais de fora: 0 na casca, para fora positiva)
            let d = -Infinity;
            for (let k = 0; k < ((o.iE - o.iS) / 3) * 4; k += 4) {
              const pl = o.planes;
              if (!pl[k] && !pl[k + 1] && !pl[k + 2]) continue;
              d = Math.max(d, pl[k] * (P[v * 3] - o.c0[0]) + pl[k + 1] * (P[v * 3 + 1] - o.c0[1]) + pl[k + 2] * (P[v * 3 + 2] - o.c0[2]) - pl[k + 3]);
            }
            n++;
            worst = Math.max(worst, Math.abs(d) - slack);
          }
        }
      }
    }
    expect(n).toBeGreaterThan(3000);
    expect(worst).toBeLessThan(0.02);
  }, 30000);

  it('as notas e as faíscas são chatas, de frente para a câmera (o fogo acende a nota inteira por igual)', () => {
    const W = loadPD();
    const view = turnedView(W, 40), { V } = viewAxes(view);
    const c = W.create(30 * DEG);
    POSES.cantando(c);
    const b = new Bicho3D(mats());
    const list = spans(b);
    b.update(captureCreature(W.PD, c, view));
    const m = sent(b);
    let n = 0;
    for (const s of list) {
      if (s.it.group !== AFTER) continue;
      for (let v = s.v0; v < s.v1; v++) {
        for (let j = 0; j < 3; j++) expect(m.N[v * 3 + j]).toBeCloseTo(V[j], 5);
        n++;
      }
    }
    expect(n).toBeGreaterThan(100);
  });
});

describe('os cascos da Cuca', () => {
  it('mexendo o caldo, o casco de cada volume quase não é refeito (a forma guardada mais parecida volta)', () => {
    const W = loadPD();
    const c = W.create(30 * DEG);
    POSES.mexendo(c);
    const b = new Bicho3D(mats());
    let most = 0;
    b.update(captureCreature(W.PD, c));
    const first = b.rebuilds;
    for (let i = 0; i < 180; i++) {
      c.update(1 / 60, HERO_FAR);
      b.update(captureCreature(W.PD, c));
      most = Math.max(most, b.lastRebuilds);
    }
    // o 1º quadro faz todos os cascos de uma vez; depois, no máximo 3 por quadro, e poucos em 3 s
    expect(first).toBeGreaterThan(2);
    expect(most).toBeLessThanOrEqual(3);
    expect(b.rebuilds - first).toBeLessThan(40);
    // os volumes guardados não crescem sem parar
    expect(b.slots.length).toBeLessThan(30);
  }, 30000);

  it('a saia fica um tronco de cone até a barra (não um ovo: os dois anéis dela não são uma bola)', () => {
    const W = loadPD();
    const c = W.create(0);
    POSES.parada(c);
    const fr = captureCreature(W.PD, c), b = meshOf(fr), { P } = sent(b);
    // a saia: o volume que vai de perto do chão até a cintura
    const pts = fr.items.map((it) => (it.kind === 'vol' ? it.pts : [])).find((q) => q.length && Math.min(...q.map((p) => p.z)) < 12 && Math.max(...q.map((p) => p.z)) > 60)!;
    const z0 = Math.min(...pts.map((p) => p.z));
    // a largura da barra no 2.5D (os pontos dela) e a da malha 3D na mesma altura
    const span = (list: { x: number }[]) => Math.max(...list.map((p) => p.x)) - Math.min(...list.map((p) => p.x));
    const hem = pts.filter((p) => p.z < z0 + 3), mesh: { x: number }[] = [];
    for (let i = 0; i < b.verts; i++) if (P[i * 3 + 1] >= z0 - 0.5 && P[i * 3 + 1] < z0 + 3) mesh.push({ x: P[i * 3] });
    expect(span(hem)).toBeGreaterThan(40);
    expect(span(mesh)).toBeGreaterThan(0.85 * span(hem));
  });

  it('caindo e levantando, a saia nunca vira uma bola (por uns quadros, os pontos dela ficam quase à mesma distância do meio)', () => {
    const W = loadPD();
    let seen = 0, balls = 0;
    for (const yaw of [0, 100, 230]) {
      const c = W.create(yaw * DEG);
      step(c, 0.5);
      const b = new Bicho3D(mats());
      c.action('faint', c.yaw);
      for (let i = 0; i < 150; i++) {
        if (i === 90) c.action('revive', c.yaw);
        c.update(1 / 60, HERO_FAR);
        const fr = captureCreature(W.PD, c, turnedView(W, 0));
        b.update(fr);
        const skirt = fr.items.find((it) => it.kind === 'vol' && it.group === 0 && it.np > 30)!;
        seen++;
        if (inside(b).owners[skirt.id]!.ell) balls++;
      }
    }
    expect(seen).toBe(450);
    expect(balls).toBe(0);
  }, 30000);

  it('andando, golpeando e voltando a mexer, a forma nova fica guardada e nenhum triângulo de casco vira do avesso', () => {
    const W = loadPD();
    const view = turnedView(W, 0);
    const c = W.create(30 * DEG);
    const b = new Bicho3D(mats());
    let lost = 0, inverted = 0;
    const run = (frames: number) => {
      for (let f = 0; f < frames; f++) {
        c.update(1 / 60, HERO_FAR);
        const fr = captureCreature(W.PD, c, view);
        b.update(fr);
        for (const sl of inside(b).slots) if (sl.last && !sl.shapes.includes(sl.last)) lost++;
        inverted += invertedFaces(b, fr);
      }
    };
    c.moveTo(500, 0, 0, 4000);
    run(240);
    c.action('windup', c.yaw);
    run(40);
    c.action('throw', c.yaw);
    run(40);
    c.setCauldron({ x: c.pos.x + Math.cos(c.yaw) * 114, y: c.pos.y + Math.sin(c.yaw) * 114, r: 70 });
    run(240);
    const r0 = b.rebuilds;
    run(240);
    // (antes da revisão de 23/12 a forma recém-feita era a 1ª a sair da lista: 1401 vezes em 900 quadros)
    expect(lost).toBe(0);
    expect(inverted).toBe(0);
    // mexendo de novo, as formas de mexer já estão guardadas
    expect(b.rebuilds - r0).toBeLessThan(12);
  }, 30000);

  it('a forma guardada que viraria uma fatia do corpete do avesso é refeita (andando na diagonal, como achou a revisão)', () => {
    const W = loadPD();
    // (uma das sequências sorteadas da revisão de 23/12: antes, 4 triângulos do avesso a partir do 30º quadro)
    const c = W.create(235.969029 * DEG);
    const a = 4.119508, d = 443.704867;
    c.moveTo(Math.cos(a) * d, Math.sin(a) * d, a, (d / 120) * 1000);
    const b = new Bicho3D(mats());
    let inverted = 0;
    for (let f = 0; f < 73; f++) {
      c.update(1 / 60, HERO_FAR);
      const fr = captureCreature(W.PD, c, turnedView(W, 0));
      b.update(fr);
      inverted += invertedFaces(b, fr);
    }
    expect(inverted).toBe(0);
  });
});

describe('a Cuca no mundo', () => {
  it('mexendo o caldo, a colher dentro da boca do caldeirão vai para a frente do quadro dele, sem sair do lugar na tela', () => {
    const W = loadPD();
    const view = turnedView(W, 0), { scr } = viewAxes(view), hl = Math.hypot(view.x, view.y);
    for (const yaw of [20, 110, 200, 290]) {
      const c = W.create(yaw * DEG);
      POSES.mexendo(c);
      const cd = c.cauldron!, fr = captureCreature(W.PD, c, view);
      const front = 45 * Math.cos(30 * DEG) + 10;
      const plain = meshOf(fr), pulled = meshOf(fr, { x: cd.x, y: cd.y, r: cd.r, front });
      const A = sent(plain).P, B = sent(pulled).P;
      expect(pulled.verts).toBe(plain.verts);
      let moved = 0;
      for (let i = 0; i < plain.verts; i++) {
        const a = [A[i * 3], A[i * 3 + 1], A[i * 3 + 2]], q = [B[i * 3], B[i * 3 + 1], B[i * 3 + 2]];
        if (Math.hypot(q[0] - a[0], q[1] - a[1], q[2] - a[2]) < 1e-6) continue;
        moved++;
        // o mesmo lugar na tela (só a profundidade mudou)
        const s0 = scr(a[0], a[1], a[2]), s1 = scr(q[0], q[1], q[2]);
        expect(Math.hypot(s1[0] - s0[0], s1[1] - s0[1])).toBeLessThan(1e-3);
        // o que estava dentro da boca (longe da borda) fica na frente do quadro do caldeirão
        if (Math.hypot(a[0] - cd.x, a[2] - cd.y) < cd.r - 5) expect(((q[0] - cd.x) * view.x + (q[2] - cd.y) * view.y) / hl).toBeGreaterThan(front - 1e-3);
      }
      // (a colher está lá dentro: algo sempre muda)
      expect(moved, `${yaw}°`).toBeGreaterThan(10);
      // (a conta dela, a menos de um ponto ou outro na beirada, que anda menos que um arredondamento)
      expect(Math.abs(pulled.pulled - moved)).toBeLessThan(8);
      expect(plain.pulled).toBe(0);
    }
  });

  it('dentro da boca do caldeirão, quem estava na frente continua na frente (nada achatado num plano só)', () => {
    const W = loadPD();
    // (de frente para a câmera e de costas, com a câmera do outro lado: o focinho e a mão em cima do caldeirão)
    for (const [yaw, deg] of [[20, 0], [200, 180]]) {
      const c = W.create(yaw * DEG), view = turnedView(W, deg);
      POSES.mexendo(c);
      const cd = c.cauldron!, fr = captureCreature(W.PD, c, view);
      const A = sent(meshOf(fr)).P, B = sent(meshOf(fr, { x: cd.x, y: cd.y, r: cd.r, front: 45 * Math.cos(30 * DEG) + 10 })).P;
      const hl = Math.hypot(view.x, view.y), nx = view.x / hl, ny = view.y / hl;
      const pairs: [number, number][] = [];
      for (let i = 0; i < A.length; i += 3) {
        const dx = A[i] - cd.x, dy = A[i + 2] - cd.y;
        if (Math.hypot(dx, dy) < cd.r - 5) pairs.push([dx * nx + dy * ny, (B[i] - cd.x) * nx + (B[i + 2] - cd.y) * ny]);
      }
      expect(pairs.length, `${yaw}°`).toBeGreaterThan(100);
      pairs.sort((p, q) => p[0] - q[0]);
      let swapped = 0, flattened = 0;
      for (let i = 1; i < pairs.length; i++) {
        if (pairs[i][1] < pairs[i - 1][1] - 1e-4) swapped++;
        // (antes da revisão de 23/12, 43 a 67 pares a mais de 2 mm viravam o mesmo plano e brigavam na profundidade)
        if (pairs[i][0] - pairs[i - 1][0] > 0.2 && pairs[i][1] - pairs[i - 1][1] < 0.02) flattened++;
      }
      expect(swapped, `${yaw}°`).toBe(0);
      expect(flattened, `${yaw}°`).toBe(0);
    }
  });

  it('nada dela fica embaixo do chão: a concha caída sobe até ele sem sair do lugar na tela', () => {
    const W = loadPD();
    const view = turnedView(W, 0), { scr } = viewAxes(view);
    let raised = 0;
    for (const yaw of [0, 90, 200, 300]) {
      const c = W.create(yaw * DEG);
      POSES.caida(c);
      const fr = captureCreature(W.PD, c, view), b = meshOf(fr);
      const P = sent(b).P, O = inside(b).out.P;
      for (let i = 0; i < b.verts * 3; i += 3) {
        expect(P[i + 1]).toBeGreaterThan(fr.foot.z + 0.39);
        if (O[i + 1] >= fr.foot.z + 0.4) continue;
        raised++;
        const s0 = scr(O[i], O[i + 1], O[i + 2]), s1 = scr(P[i], P[i + 1], P[i + 2]);
        expect(Math.hypot(s1[0] - s0[0], s1[1] - s0[1])).toBeLessThan(1e-3);
      }
    }
    // (a barra da saia e a concha: o teste não passa à toa)
    expect(raised).toBeGreaterThan(50);
  });

  it('cada bicho tem a transparência e o contorno dele, mesmo com os materiais em comum', () => {
    const W = loadPD();
    const both = mats();
    const make = (boss: boolean) => {
      const c = W.create(0);
      if (boss) c.setBoss(true);
      step(c, 1);
      const b = new Bicho3D(both);
      b.update(captureCreature(W.PD, c));
      return b;
    };
    const a = make(false), boss = make(true);
    a.fade = 0.4;
    boss.inkScale = 0.9;
    const before = (m: Creature['mesh']) => (m as unknown as { onBeforeRender: () => void }).onBeforeRender();
    const now = () => [both.color, both.depth].map((m) => [m.uniforms.uFade.value, +(m.uniforms.uInkScale.value as number).toFixed(4)]);
    for (const m of [a.mesh, a.depthMesh]) before(m);
    expect(now()).toEqual([[0.4, 1], [0.4, 1]]);
    expect(both.color.uniformsNeedUpdate && both.depth.uniformsNeedUpdate).toBe(true);
    // (o contorno da chefe cresce com ela)
    for (const m of [boss.mesh, boss.depthMesh]) before(m);
    expect(now()).toEqual([[1, 1.215], [1, 1.215]]);
  });

  it('a chefe é maior (1,35), em volta do pé', () => {
    const W = loadPD();
    const box = (boss: boolean) => {
      const c = W.create(0);
      if (boss) c.setBoss(true);
      step(c, 1);
      const fr = captureCreature(W.PD, c), P = sent(meshOf(fr)).P;
      let lo = Infinity, hi = -Infinity;
      for (let i = 1; i < P.length; i += 3) {
        lo = Math.min(lo, P[i]);
        hi = Math.max(hi, P[i]);
      }
      return { lo, hi, size: fr.size };
    };
    const normal = box(false), boss = box(true);
    expect(boss.size).toBeCloseTo(1.35, 2);
    expect((boss.hi - boss.lo) / (normal.hi - normal.lo)).toBeCloseTo(1.35, 1);
    // (o pé no chão nos dois)
    expect(Math.abs(boss.lo - normal.lo * 1.35)).toBeLessThan(3);
  });

  it('o contorno cabe no ponto dela (até 3 cm, em 1 byte) e é o do 2.5D: 1,1 cm no corpo', () => {
    const W = loadPD();
    const c = W.create(30 * DEG);
    POSES.parada(c);
    const fr = captureCreature(W.PD, c, turnedView(W, 0));
    const vols = fr.items.filter((it) => it.kind === 'vol' && it.ink > 0);
    expect(vols.length).toBeGreaterThan(8);
    expect(Math.max(...vols.map((it) => it.ink))).toBeCloseTo(1.1, 6);
    expect(Math.max(...fr.items.map((it) => it.ink))).toBeLessThan(INK_MAX);
    const m = sent(meshOf(fr));
    const most = Math.max(...Array.from({ length: m.C1.length / 4 }, (_, v) => m.C1[v * 4 + 3]));
    expect((most / 255) * INK_MAX).toBeGreaterThan(1.09);
  });

  it('na luta toda, nada passa de um quadro para o outro: nenhum volume sem forma e nenhum triângulo do avesso', () => {
    const W = loadPD();
    const b = new Bicho3D(mats());
    let old: CaptureFrame | null = null, inverted = 0, most = 0;
    fight(W, 120, (c: Cuca, i) => {
      old = captureCreature(W.PD, c, turnedView(W, i * 3), old);
      b.update(old, pullOf(c));
      inverted += invertedFaces(b, old);
      most = Math.max(most, b.tris);
      expect(old.miss).toBe(0);
    });
    expect(inverted).toBe(0);
    expect(most).toBeLessThan(9000);
  }, 30000);
});
