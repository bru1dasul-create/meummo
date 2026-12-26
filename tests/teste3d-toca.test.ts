// O teste 3D (prototipos/pindorama-3d/, da [arte]), etapa 2: a Toca 3D vem do MESMO mapa do 2.5D (caverna.tmj, lido
// pelo leitor do 2.5D, sem mudar nada). Na câmera de sempre, nenhuma pedra muda; girando, as pedras altas do lado da
// câmera abaixam (até 60%), para o Birim não sumir atrás da parede.
//
// O mapa é do [mundo]: se ele mexer na Toca (a área, as pedras, os objetos), os números daqui só AVISAM (o teste fica
// "pulado", com o aviso), sem travar o `npm run check` dele. Achou o aviso? PEDIDO PARA [arte].

import { readFileSync, readdirSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  BOARD_PUSH,
  BOARD_PUSH_DEFAULT,
  MAX_WINDOWS,
  NEAR,
  ORDER,
  TOCA_AREA,
  boardProps,
  grow,
  openingGeometry,
  pickWindows,
  rockThin,
  tocaRect,
} from '../prototipos/pindorama-3d/js/toca3d.js';

type Rect = { x0: number; y0: number; x1: number; y1: number };
type Rock = { kind: string; x: number; y: number; h: number; x0?: number; y0?: number; x1?: number; y1?: number };
type MapData = { w: number; h: number; areas: ({ name: string } & Rect)[]; props: Rock[] };

/** O mapa da caverna como o 2.5D lê (core/math.js e world/tmj.js de verdade). */
function loadCave(): MapData {
  const sandbox = { window: { PD: {} as { tmj?: { toMap(t: unknown): MapData } } }, performance: { now: () => 0 } };
  for (const file of ['core/math.js', 'world/tmj.js']) {
    runInNewContext(readFileSync(new URL(`../prototipos/pindorama-25d/js/${file}`, import.meta.url), 'utf8'), sandbox);
  }
  const tmj = JSON.parse(readFileSync(new URL('../public/assets/maps-iso/caverna.tmj', import.meta.url), 'utf8'));
  return sandbox.window.PD.tmj!.toMap(tmj);
}

/** O mapa (se o [mundo] mudou o leitor ou o arquivo e não deu para ler, um vazio: só avisa). */
const map: MapData = (() => {
  try {
    return loadCave();
  } catch (error) {
    console.warn(`Teste 3D: não leu o mapa da caverna (PEDIDO PARA [arte]): ${(error as Error).message}`);
    return { w: 6600, h: 5400, areas: [], props: [] };
  }
})();
/** A Toca do mapa de hoje (sem ela, uma de mentira no mesmo lugar: as contas abaixo seguem valendo). */
const R = tocaRect(map) || { x0: 3700, y0: 200, x1: 6300, y1: 2000 };
const rocks = map.props.filter((p) => p.kind === 'rocha' && p.x >= R.x0 && p.x <= R.x1 && p.y >= R.y0 && p.y <= R.y1);
/** O mapa mudou do que a Toca 3D conhece (a área no lugar, 44 pedras, algumas altas): só avisa. */
const mapChanged = [
  JSON.stringify(tocaRect(map)) !== JSON.stringify({ x0: 3700, y0: 200, x1: 6300, y1: 2000 }) && 'a área "Toca da Cuca" mudou de lugar (ou sumiu)',
  rocks.length !== 44 && `a Toca tem ${rocks.length} pedras (eram 44)`,
  !rocks.some((o) => o.h > 150) && 'nenhuma pedra alta na Toca',
].filter(Boolean);
if (mapChanged.length) console.warn(`Teste 3D: a Toca mudou no mapa (PEDIDO PARA [arte]: conferir o 3D):\n  ${mapChanged.join('\n  ')}`);
/**
 * As pedras até NEAR da Toca (as do Salão e da entrada também: o PC largo vê até ~26,5 m). Hoje, 156 das 159. Mexeram
 * em volta da Toca (é do [mundo]: a 4ª revisão, 23/12, viu o teste travar o `npm run check` dele assim)? Só avisa.
 */
const nearRocks = (() => {
  const G = grow(R, NEAR, map);
  return map.props.filter((p) => p.kind === 'rocha' && p.x >= G.x0 && p.x <= G.x1 && p.y >= G.y0 && p.y <= G.y1).length;
})();
const reachChanged = nearRocks < 150 ? [`até ${NEAR / 100} m da Toca, ${nearRocks} pedras (eram 156)`] : [];
if (reachChanged.length) console.warn(`Teste 3D: as pedras em volta da Toca mudaram (PEDIDO PARA [arte]: conferir o 3D):\n  ${reachChanged.join('\n  ')}`);
const S = Math.SQRT1_2;
/** Para onde a câmera olha, no chão: a de sempre olha para o noroeste (−x, −y); girada 180°, para o sudeste. */
const FWD = { 0: { x: -S, y: -S }, 180: { x: S, y: S } };
const cx = (R.x0 + R.x1) / 2, cy = (R.y0 + R.y1) / 2;
/** O quanto a pedra está do lado da câmera (positivo) ou do outro lado (negativo). */
const towardCamera = (o: Rock, f: { x: number; y: number }) => -((o.x - cx) * f.x + (o.y - cy) * f.y);
/**
 * Pedras inventadas nos cantos da Toca: as regras de abaixar valem para qualquer mapa (com elas, os testes das regras
 * nunca ficam pulados; só as contagens do mapa de hoje ficam, quando o [mundo] muda a Toca).
 */
const INVENTED = {
  tallFront: { kind: 'rocha', x: R.x0 + 100, y: R.y0 + 100, h: 400 }, // alta, no noroeste: do lado da câmera girada 180°
  lowFront: { kind: 'rocha', x: R.x0 + 120, y: R.y0 + 90, h: 120 }, // baixa, no mesmo canto
  edgeFront: { kind: 'rocha', x: R.x0 + 140, y: R.y0 + 140, h: 150 }, // 1,5 m em ponto (só abaixa a de MAIS de 1,5 m)
  tallBack: { kind: 'rocha', x: R.x1 - 100, y: R.y1 - 100, h: 400 }, // alta, no sudeste: do outro lado
} satisfies Record<string, Rock>;

describe('a Toca 3D', () => {
  it('acha a área pelo nome', () => {
    expect(TOCA_AREA).toBe('Toca da Cuca');
    expect(tocaRect({ areas: [] })).toBe(null);
    expect(tocaRect({ areas: [{ name: 'Toca da Cuca', x0: 1, y0: 2, x1: 3, y1: 4 }] })).toEqual({ x0: 1, y0: 2, x1: 3, y1: 4 });
  });

  it.skipIf(mapChanged.length > 0)('vem da área "Toca da Cuca" do mapa de hoje (44 pedras)', () => {
    expect(tocaRect(map)).toEqual({ x0: 3700, y0: 200, x1: 6300, y1: 2000 });
    expect(rocks.length).toBe(44);
  });

  it('na câmera de sempre nenhuma pedra abaixa (nem depois de dar uma volta inteira)', () => {
    for (const o of [...rocks, ...Object.values(INVENTED)]) {
      for (const f of [FWD[0], FWD[180], { x: 1, y: 0 }, { x: 0, y: -1 }]) {
        expect(rockThin(o, 0, f, R)).toBe(0);
        expect(rockThin(o, 2 * Math.PI, f, R)).toBe(0);
        expect(rockThin(o, -2 * Math.PI, f, R)).toBe(0);
      }
    }
  });

  it('girada 180°, só as pedras altas do lado da câmera abaixam (até 60%); as baixas e as do outro lado, não', () => {
    const at180 = (o: Rock) => rockThin(o, Math.PI, FWD[180], R);
    expect(at180(INVENTED.tallFront)).toBeCloseTo(0.6, 12);
    expect(at180(INVENTED.lowFront)).toBe(0);
    expect(at180(INVENTED.edgeFront)).toBe(0);
    expect(at180(INVENTED.tallBack)).toBe(0);
    // (e as do mapa, quantas houver)
    for (const o of rocks) {
      const t = at180(o);
      expect(t).toBeGreaterThanOrEqual(0);
      expect(t).toBeLessThanOrEqual(0.6 + 1e-12);
      if (o.h <= 150) expect(t).toBe(0);
      if (t > 0) expect(towardCamera(o, FWD[180])).toBeGreaterThan(0);
    }
  });

  it.skipIf(mapChanged.length > 0)('girada 180°, na Toca de hoje: umas pedras abaixam (algumas os 60% inteiros), não todas', () => {
    const t = rocks.map((o) => rockThin(o, Math.PI, FWD[180], R));
    const lowered = t.filter((v) => v > 0).length;
    expect(lowered).toBeGreaterThan(0);
    expect(t.filter((v) => v > 0.6 - 1e-9).length).toBeGreaterThan(0);
    expect(lowered).toBeLessThan(rocks.length);
  });

  it('abaixa aos poucos (até 45° de giro) e igual para os dois lados', () => {
    const o = INVENTED.tallFront;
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

describe('as janelas da Toca 3D (quem fica atrás de uma pedra)', () => {
  const at = (x: number, y: number, extra: Partial<{ hero: boolean; covered: boolean }> = {}) => ({ x, y, hero: false, covered: false, ...extra });

  it('8 na tela e o 7º atrás de uma pedra: ele ganha janela (antes, só os 6 primeiros da lista)', () => {
    const list = [at(0, 0, { hero: true }), ...[1, 2, 3, 4, 5].map((i) => at(i * 100, 0)), at(900, 0, { covered: true }), at(1000, 0)];
    const wins = pickWindows(list);
    expect(wins.length).toBe(MAX_WINDOWS);
    expect(wins).toContain(list[6]);
    // (o coberto vem primeiro; o herói descoberto, logo depois)
    expect(wins[0]).toBe(list[6]);
    expect(wins[1]).toBe(list[0]);
  });

  it('o herói coberto vem antes de todos; depois os cobertos mais perto dele', () => {
    const list = [at(500, 0, { covered: true }), at(0, 0, { hero: true, covered: true }), at(100, 0, { covered: true }), at(50, 0)];
    expect(pickWindows(list)).toEqual([list[1], list[2], list[0], list[3]]);
  });

  it('no máximo 6, sem mudar a lista de quem chama', () => {
    const list = Array.from({ length: 10 }, (_, i) => at(i, 0, { covered: i % 2 === 0 }));
    const copy = list.slice();
    expect(pickWindows(list).length).toBe(6);
    expect(pickWindows(list, 2).every((w) => w.covered)).toBe(true);
    expect(list).toEqual(copy);
  });
});

describe('os objetos em quadro da Toca 3D', () => {
  const paint = { paint: () => {}, box: () => ({}) };

  it('entram os de dentro da área (pelo centro), menos as pedras; os sem desenho do 2.5D ficam na lista do aviso', () => {
    const props = [
      { kind: 'barril', x: 50, y: 50 },
      { kind: 'caixote', x0: 90, y0: 90, x1: 130, y1: 110 },
      { kind: 'rocha', x: 60, y: 60 },
      { kind: 'menir', x: 500, y: 50 },
      { kind: 'sem-desenho', x: 20, y: 20 },
    ];
    const find = (kind: string) => (kind === 'sem-desenho' ? null : paint);
    const { list, missing } = boardProps(props, { x0: 0, y0: 0, x1: 120, y1: 120 }, find);
    expect(list.map((p) => p.d.kind)).toEqual(['barril', 'caixote']);
    expect(list[1]).toMatchObject({ x: 110, y: 100, push: BOARD_PUSH.caixote });
    expect(missing).toEqual(['sem-desenho']);
    expect(boardProps(props, null, find).list).toEqual([]);
    expect(boardProps(null, { x0: 0, y0: 0, x1: 1, y1: 1 }, find).list).toEqual([]);
  });

  it('o que o 2.5D redesenha a cada quadro (o Véu) fica de fora, na lista do aviso: o quadro dele sairia vazio', () => {
    const live = { paint: () => {}, box: () => ({}), live: () => {} };
    const { list, missing } = boardProps([{ kind: 'cortina-veu', x: 5, y: 5 }, { kind: 'barril', x: 6, y: 6 }], { x0: 0, y0: 0, x1: 9, y1: 9 }, (k: string) => (k === 'cortina-veu' ? live : paint));
    expect(list.map((p) => p.d.kind)).toEqual(['barril']);
    expect(missing).toEqual(['cortina-veu (a cada quadro)']);
  });

  it('as pedras, os objetos e o chão grosso vão até onde a câmera alcança com o herói na Toca (o PC largo, de longe)', () => {
    // (no PC de 2560 × 1440, com o zoom do jogador no mais longe, 0,7, e os Olhos de Gavião no máximo, × 0,74, a câmera
    // fica em 0,73 ponto por cm: o canto da tela chega a ~26,5 m do herói; view.js, _baseZoom)
    expect(NEAR).toBeGreaterThanOrEqual(2700);
    // (uma pedra inventada a 29 m da beirada da Toca entra; a 31 m, não)
    const G = grow({ x0: 3700, y0: 200, x1: 6300, y1: 2000 }, NEAR, { w: 9000, h: 9000 });
    const at = (x: number) => x >= G.x0 && x <= G.x1;
    expect(at(3700 - 2900)).toBe(true);
    expect(at(3700 - 3100)).toBe(false);
  });

  it.skipIf(mapChanged.length > 0 || reachChanged.length > 0)('com o mapa de hoje, quase todas as pedras da caverna (156 das 159) entram', () => {
    expect(nearRocks).toBeGreaterThanOrEqual(150);
  });

  it('o quanto cada um vem para a câmera: o do tipo, ou o padrão', () => {
    const { list } = boardProps([{ kind: 'oferenda', x: 1, y: 1 }, { kind: 'caldeirao', x: 2, y: 2 }], { x0: 0, y0: 0, x1: 9, y1: 9 }, () => paint);
    expect(list.map((p) => p.push)).toEqual([BOARD_PUSH_DEFAULT, BOARD_PUSH.caldeirao]);
  });

  it('a folga em volta da Toca não sai do mapa', () => {
    expect(grow({ x0: 100, y0: 100, x1: 900, y1: 900 }, 200, { w: 1000, h: 1000 })).toEqual({ x0: 0, y0: 0, x1: 1000, y1: 1000 });
    expect(grow({ x0: 300, y0: 300, x1: 400, y1: 400 }, 100, { w: 1000, h: 1000 })).toEqual({ x0: 200, y0: 200, x1: 500, y1: 500 });
  });

  it('num mapa que não é quadrado (o da caverna, 66 × 54 m), cada lado da folga para no seu limite', () => {
    // (com a largura e a altura trocadas, o chão grosso e as pedras paravam a 54 m do oeste: o lado leste da Toca, que
    // vai até 63 m, ficava sem as pedras; a 5ª verificação, 23/12, viu os testes de mapa quadrado deixarem passar)
    const G = grow({ x0: 3700, y0: 200, x1: 6300, y1: 2000 }, NEAR, { w: 6600, h: 5400 });
    expect(G).toEqual({ x0: 3700 - NEAR, y0: 0, x1: 6600, y1: 2000 + NEAR });
    // pedras inventadas nos cantos da folga entram (as do canto leste da Toca também); um passo para fora, não
    const inG = ([x, y]: number[]) => x >= G.x0 && x <= G.x1 && y >= G.y0 && y <= G.y1;
    expect([[G.x0, 0], [6600, 0], [G.x0, G.y1], [6600, G.y1], [6250, 1900]].every(inG)).toBe(true);
    expect([[G.x0 - 50, 1000], [6000, G.y1 + 50]].some(inG)).toBe(false);
  });

  // os objetos em volta da Toca que a câmera alcança: cada tipo precisa de um desenho do 2.5D (small.<tipo> em world/)
  // que dê para virar quadro, senão some quando o 3D liga. No caderno (docs/ARTE.md) como o que falta: a Pedra Ancestral
  // (props.js, pintada pela própria peça do mundo), a uns 19 m de lado da porta da Toca, fora da tela; e o Véu (redesenhado
  // a cada quadro, `live`: o boardProps deixa de fora), a 28 m, que só um monitor ultralargo alcança
  const KNOWN_GAPS = new Set(['pedra', 'cortina-veu']);
  const worldDir = new URL('../prototipos/pindorama-25d/js/world/', import.meta.url);
  const worldSource = readdirSync(worldDir)
    .filter((f) => f.endsWith('.js'))
    .map((f) => readFileSync(new URL(f, worldDir), 'utf8'))
    .join('\n');
  /** O texto do desenho `small.<tipo> = { … }` do 2.5D, até o fecho dele (na mesma margem do começo), ou null. */
  const definition = (kind: string, source = worldSource) => {
    for (const head of [`small.${kind} = {`, `small['${kind}'] = {`]) {
      const i = source.indexOf(head);
      if (i < 0) continue;
      const indent = source.slice(source.lastIndexOf('\n', i) + 1, i);
      const j = source.indexOf(`\n${indent}};`, i);
      return source.slice(i, j < 0 ? undefined : j);
    }
    return null;
  };
  const LIVE = /\n\s*live\s*[(:]/;
  /** Tem desenho que vira quadro: o do 2.5D, sem ser o redesenhado a cada quadro (`live`; boardProps deixa de fora). */
  const painted = (kind: string, source = worldSource) => {
    const text = definition(kind, source);
    return text !== null && !LIVE.test(text);
  };
  /** Por que cada um dos que faltam fica de fora hoje (o caderno diz o mesmo): mudou no 2.5D? Só avisa. */
  const gapNow = (kind: string) => {
    const text = definition(kind);
    return text === null ? 'sem desenho' : LIVE.test(text) ? 'redesenhado a cada quadro' : 'com desenho';
  };
  const GAP_WHY: Record<string, string> = { pedra: 'sem desenho', 'cortina-veu': 'redesenhado a cada quadro' };
  const gapsChanged = Object.keys(GAP_WHY)
    .filter((k) => gapNow(k) !== GAP_WHY[k])
    .map((k) => `${k}: era "${GAP_WHY[k]}", agora "${gapNow(k)}"`);
  if (gapsChanged.length) console.warn(`Teste 3D: o que falta no 3D mudou no 2.5D (PEDIDO PARA [arte]: conferir KNOWN_GAPS e o caderno):\n  ${gapsChanged.join('\n  ')}`);
  const near = boardProps(map.props, grow(R, NEAR, map), () => paint).list;
  const unpainted = [...new Set(near.map((p) => p.d.kind))].filter((k) => !KNOWN_GAPS.has(k) && !painted(k));
  if (unpainted.length) console.warn(`Teste 3D: perto da Toca, sem desenho do 2.5D (somem no 3D; PEDIDO PARA [arte]): ${unpainted.join(', ')}`);

  it('a regra do quadro, num desenho de mentira: o redesenhado a cada quadro (`live`) não vira quadro; o pintado uma vez, sim', () => {
    const source = [
      "  small['cortina-veu'] = {",
      '    box(d) {',
      '      return d;',
      '    },',
      '    live(ctx, cam, d, t) {},',
      '  };',
      '  small.barril = {',
      '    paint(ctx) {},',
      '  };',
      '  small.menir = {',
      '    live: (ctx) => ctx,',
      '  };',
    ].join('\n');
    expect(painted('cortina-veu', source)).toBe(false);
    expect(painted('menir', source)).toBe(false);
    // (o desenho do barril para no fecho dele: o `live` do menir, logo depois, não conta)
    expect(painted('barril', source)).toBe(true);
    expect(painted('oferenda', source)).toBe(false);
  });

  it.skipIf(unpainted.length > 0 || mapChanged.length > 0)('todo tipo de objeto perto da Toca tem desenho do 2.5D para o quadro', () => {
    expect(near.length).toBeGreaterThan(0);
    expect(unpainted).toEqual([]);
  });
});

describe('a ordem de desenho da Toca 3D', () => {
  it('da frente para trás (as pedras, os bonecos, a janela, o chão fino, o grosso, o fundo) e os quadros depois do chão', () => {
    const o = ORDER;
    expect(o.rocks < o.figures && o.figures < o.rocksWindow && o.rocksWindow < o.fine && o.fine < o.coarse && o.coarse < o.back).toBe(true);
    expect(o.boards).toBeGreaterThan(o.back);
    // (os bichos 3D misturam as beiradas com o que está atrás: depois do miolo dos quadros, antes da janela nas pedras, em 20)
    expect(o.bichos).toBeGreaterThan(o.boards);
    expect(o.bichos + 2).toBeLessThan(20);
  });
});

// A janela (a pedra na frente de alguém abre): as duas passadas dela desenhavam as 156 pedras quatro vezes mais, todas
// menos a que abre jogadas fora no shader (26/12: 25 mil dos 70 mil triângulos do quadro).
describe('as passadas da janela só com as pedras que estão abrindo', () => {
  // quatro pedras de 6, 3, 9 e 6 pontos
  const sizes = [6, 3, 9, 6];
  const geo = new THREE.BufferGeometry();
  const rock = new Float32Array(sizes.flatMap((n, i) => Array(n).fill(i)));
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(rock.length * 3), 3));
  geo.setAttribute('aRock', new THREE.BufferAttribute(rock, 1));
  const drawn = (o: ReturnType<typeof openingGeometry>) => Array.from(o.geometry.index.array).slice(o.geometry.drawRange.start, o.geometry.drawRange.start + o.geometry.drawRange.count);
  const from = (i: number) => sizes.slice(0, i).reduce((s, n) => s + n, 0);
  const points = (list: number[]) => list.flatMap((i) => Array.from({ length: sizes[i] }, (_, k) => from(i) + k));

  it('os pontos de cada pedra pedida, na ordem, e nenhum outro; os mesmos dados das pedras (nada copiado)', () => {
    const o = openingGeometry(geo);
    for (const list of [[1], [0, 2], [3], [0, 1, 2, 3], [2]]) {
      o.set(list);
      expect(drawn(o)).toEqual(points(list));
    }
    expect(o.geometry.attributes.position).toBe(geo.getAttribute('position'));
    expect(o.geometry.attributes.aRock).toBe(geo.getAttribute('aRock'));
  });

  it('sem nenhuma, fica a primeira (o aquecimento do 3D precisa desenhar alguma coisa)', () => {
    const o = openingGeometry(geo);
    expect(drawn(o)).toEqual(points([0]));
    o.set([2]);
    o.set([]);
    expect(drawn(o)).toEqual(points([0]));
  });

  it('a mesma lista não sobe de novo', () => {
    const o = openingGeometry(geo);
    const index = o.geometry.index as unknown as { version: number };
    o.set([1, 2]);
    const v = index.version;
    o.set([1, 2]);
    expect(index.version).toBe(v);
    o.set([1]);
    expect(index.version).toBe(v + 1);
  });
});
