// O passo a passo da preparação do 3D antes de entrar na Toca (prototipos/pindorama-3d/js/preparo3d.js): a ordem da
// lista e o que roda em cada quadro do jogo. Com um relógio de mentira: cada passo "demora" o que diz. E as horas vagas
// dela, com a ordem dos pedaços da Cuca antes da porta (com a Cuca de verdade do 2.5D: teste3d-cuca-porta).
import { describe, expect, it } from 'vitest';
import { CUCA_ROUNDS, CucaWarmup, prepList, prepRun, type PrepJob, type PrepStep } from '../prototipos/pindorama-3d/js/preparo3d.js';

const HEAVY_MS = 20;

function setup() {
  const clock = { t: 0 };
  const ran: string[] = [];
  const q = { steps: [] as PrepStep[], heavyQ: [] as Array<() => void>, idle: [] as PrepStep[], slowKinds: new Set<string>(), fastKinds: new Set<string>(), strikes: new Map<string, number>() };
  /** Um passo que demora `ms` (com o tipo, `heavy`, `fresh` ou `wait` em `extra`). */
  const step = (name: string, ms: number, extra: Partial<Pick<PrepStep, 'heavy' | 'kind' | 'fresh' | 'wait'>> = {}): PrepStep =>
    Object.assign(() => {
      clock.t += ms;
      ran.push(name);
    }, extra);
  /** Um quadro do jogo: `heavyOk` = o herói parado ou na porta (quadro sim, quadro não); 6 ms para os leves. */
  const frame = (heavyOk: boolean) => {
    ran.length = 0;
    prepRun(q, { heavyOk, until: clock.t + 6, heavyMs: HEAVY_MS, now: () => clock.t });
    return [...ran];
  };
  return { q, step, frame, clock, ran };
}

const fine = (i: number) => ({ name: `fino${i}`, ms: 1, extra: { kind: 'chao-fino' } });

describe('a preparação do 3D, quadro a quadro', () => {
  it('um tipo lento não faz os de outro tipo esperarem o herói parar (cada um no seu tipo)', () => {
    const { q, step, frame } = setup();
    // (um tipo leve que se revela lento: dois blocos passam dos 20 ms)
    q.steps.push(step('grosso1', 25, { kind: 'chao-grosso' }), step('grosso2', 25, { kind: 'chao-grosso' }));
    for (let i = 0; i < 8; i++) q.steps.push(step(fine(i).name, fine(i).ms, fine(i).extra));
    q.steps.push(step('grosso3', 25, { kind: 'chao-grosso' }));
    // andando longe da porta (o pesado não pode)
    expect(frame(false)).toEqual(['grosso1']);
    expect([...q.slowKinds]).toEqual([]);
    expect(frame(false)).toEqual(['grosso2']);
    expect([...q.slowKinds]).toEqual(['chao-grosso']);
    expect(frame(false)).toEqual(['fino0', 'fino1', 'fino2', 'fino3', 'fino4', 'fino5']);
    expect(frame(false)).toEqual(['fino6', 'fino7']);
    // o grosso que sobrou ficou pesado: espera
    expect(frame(false)).toEqual([]);
    expect(frame(true)).toEqual(['grosso3']);
    expect(q.steps).toEqual([]);
  });

  it('uma vez só pode ser acaso: o 1º passo lento de um tipo não deixa o tipo lento', () => {
    const { q, step, frame } = setup();
    q.steps.push(step('fino0', 24, { kind: 'chao-fino' }));
    for (let i = 1; i < 6; i++) q.steps.push(step(`fino${i}`, 2, { kind: 'chao-fino' }));
    expect(frame(false)).toEqual(['fino0']);
    expect(q.slowKinds.has('chao-fino')).toBe(false);
    expect(frame(false)).toEqual(['fino1', 'fino2', 'fino3']);
    expect(frame(false)).toEqual(['fino4', 'fino5']);
  });

  it('cada tipo conta à parte: um passo lento de cada um não deixa nenhum lento', () => {
    const { q, step, frame } = setup();
    q.steps.push(step('fino', 25, { kind: 'chao-fino' }), step('grosso', 25, { kind: 'chao-grosso' }), step('fino2', 25, { kind: 'chao-fino' }), step('grosso2', 1, { kind: 'chao-grosso' }));
    expect(frame(false)).toEqual(['fino']);
    expect(frame(false)).toEqual(['grosso']);
    // (uma conta só para todos os tipos deixaria um deles lento aqui)
    expect(q.slowKinds.size).toBe(0);
    expect(frame(false)).toEqual(['fino2']);
    expect([...q.slowKinds]).toEqual(['chao-fino']);
    expect(frame(false)).toEqual(['grosso2']);
  });

  it('o passo que cria algo novo (`fresh`) não conta: dois pedaços grandes do chão não deixam o chão fino lento', () => {
    const { q, step, frame } = setup();
    // (o 1º bloco de cada pedaço cria a tela dele: no celular lento imitado, ~24 ms; os outros, ~2 ms)
    q.steps.push(step('p1b0', 24, { kind: 'chao-fino', fresh: true }), step('p1b1', 2, { kind: 'chao-fino' }), step('p1b2', 2, { kind: 'chao-fino' }));
    q.steps.push(step('p2b0', 22, { kind: 'chao-fino', fresh: true }), step('p2b1', 2, { kind: 'chao-fino' }));
    expect(frame(false)).toEqual(['p1b0']);
    // (o 1º bloco do 2º pedaço ainda roda com o herói andando: esse quadro passa do prazo, uma vez)
    expect(frame(false)).toEqual(['p1b1', 'p1b2', 'p2b0']);
    expect(frame(false)).toEqual(['p2b1']);
    expect(q.slowKinds.size).toBe(0);
    expect(q.strikes.size).toBe(0);
  });

  it('o `fresh` vale como fica depois do passo: os bonecos (o passo volta para a lista) não ficam lentos com o 2º jogador', () => {
    const { q, frame, clock, ran } = setup();
    // os bonecos: cada vez faz o que dá; criar um boneco custa ~25 ms (o do 1º jogador e, depois, o do 2º)
    const plan = [['cria', 25], ['casco', 4], ['casco', 4], ['cria', 25], ['casco', 4]] as const;
    let i = 0;
    const figures: PrepStep = Object.assign(
      () => {
        const [what, ms] = plan[i++];
        clock.t += ms;
        ran.push(what);
        if (i < plan.length) q.steps.unshift(figures);
        figures.fresh = what === 'cria';
      },
      { kind: 'bonecos', heavy: true },
    );
    q.steps.push(figures);
    expect(frame(false)).toEqual([]);
    // parado: cria o boneco (pesado, sozinho); não prova que é leve nem conta contra o tipo
    expect(frame(true)).toEqual(['cria']);
    expect(q.fastKinds.size + q.slowKinds.size + q.strikes.size).toBe(0);
    expect(frame(false)).toEqual([]);
    expect(frame(true)).toEqual(['casco', 'casco']);
    expect([...q.fastKinds]).toEqual(['bonecos']);
    // o 2º jogador chega com o herói andando: o boneco dele é criado (um quadro longo), e os bonecos seguem leves
    expect(frame(false)).toEqual(['cria']);
    expect(q.slowKinds.has('bonecos')).toBe(false);
    expect(frame(false)).toEqual(['casco']);
    expect(q.steps).toEqual([]);
  });

  it('o chão grosso é pesado até provar o contrário: no aparelho rápido vira leve; no lento, continua pesado', () => {
    const fast = setup();
    for (const n of ['a', 'b', 'c', 'd']) fast.q.steps.push(fast.step(n, 4, { kind: 'chao-grosso', heavy: true }));
    expect(fast.frame(false)).toEqual([]);
    // parado: o 1º roda sozinho como pesado, cabe nos 20 ms e o tipo vira leve (o 2º já entra no mesmo quadro)
    expect(fast.frame(true)).toEqual(['a', 'b']);
    expect([...fast.q.fastKinds]).toEqual(['chao-grosso']);
    expect(fast.frame(false)).toEqual(['c', 'd']);

    const slow = setup();
    for (const n of ['a', 'b', 'c']) slow.q.steps.push(slow.step(n, 30, { kind: 'chao-grosso', heavy: true }));
    expect(slow.frame(false)).toEqual([]);
    expect(slow.frame(true)).toEqual(['a']);
    // (o 1º lento não prova que é leve: continua pesado; no 2º, o tipo fica lento)
    expect(slow.q.fastKinds.has('chao-grosso')).toBe(false);
    expect(slow.frame(false)).toEqual([]);
    expect(slow.frame(true)).toEqual(['b']);
    expect([...slow.q.slowKinds]).toEqual(['chao-grosso']);
    expect(slow.frame(false)).toEqual([]);
    expect(slow.frame(true)).toEqual(['c']);
  });

  it('o tipo que provou ser leve não leva os outros junto', () => {
    const { q, step, frame } = setup();
    q.steps.push(step('boneco', 4, { kind: 'bonecos', heavy: true }), step('grosso', 4, { kind: 'chao-grosso', heavy: true }));
    expect(frame(true)).toEqual(['boneco']);
    expect([...q.fastKinds]).toEqual(['bonecos']);
    // (o grosso ainda não provou: continua pesado e espera o herói parar)
    expect(frame(false)).toEqual([]);
    expect(frame(true)).toEqual(['grosso']);
  });

  it('o tipo que virou leve volta a pesado se dois passos dele passarem do tempo', () => {
    const { q, step, frame } = setup();
    for (const [n, ms] of [['a', 4], ['b', 30], ['c', 30], ['d', 4]] as const) q.steps.push(step(n, ms, { kind: 'chao-grosso', heavy: true }));
    expect(frame(true)).toEqual(['a', 'b']);
    expect(q.fastKinds.has('chao-grosso')).toBe(true);
    expect(frame(false)).toEqual(['c']);
    expect(q.slowKinds.has('chao-grosso') && !q.fastKinds.has('chao-grosso')).toBe(true);
    expect(frame(false)).toEqual([]);
    expect(frame(true)).toEqual(['d']);
  });

  it('a fila dos pesados vai primeiro, uma tarefa por quadro e só quando o pesado pode; o pesado da lista vai sozinho', () => {
    const { q, step, frame } = setup();
    q.heavyQ.push(step('faixa1', 3), step('faixa2', 3));
    q.steps.push(step('leve', 1, { kind: 'chao-fino' }), step('pesado', 3, { heavy: true }), step('depois', 1));
    expect(frame(false)).toEqual(['leve']);
    expect(frame(true)).toEqual(['faixa1']);
    expect(frame(true)).toEqual(['faixa2']);
    // (sem faixa na fila: o pesado da lista roda sozinho, e o leve de trás ainda cabe no quadro)
    expect(frame(true)).toEqual(['pesado', 'depois']);
  });

  it('quem ainda espera segura o resto da lista, e a ordem não muda', () => {
    const { q, step, frame } = setup();
    let compiling = true;
    q.steps.push(step('aquecer', 1, { wait: () => compiling }), step('porta', 1));
    expect(frame(true)).toEqual([]);
    compiling = false;
    expect(frame(true)).toEqual(['aquecer', 'porta']);
  });

  it('os leves param no prazo do quadro (6 ms), mas o primeiro sempre roda', () => {
    const { q, step, frame } = setup();
    for (let i = 0; i < 5; i++) q.steps.push(step(`p${i}`, 2));
    expect(frame(false)).toEqual(['p0', 'p1', 'p2']);
    q.steps.unshift(step('longo', 9));
    expect(frame(false)).toEqual(['longo']);
  });
});

describe('as horas vagas da preparação (`idle`: a Cuca antes da porta)', () => {
  it('só quando a lista parou neste quadro: esperando, num pesado que não pode agora ou no fim', () => {
    const { q, step, frame } = setup();
    let compiling = true;
    q.steps.push(step('fino0', 4, { kind: 'chao-fino' }), step('fino1', 4, { kind: 'chao-fino' }), step('fino2', 1, { kind: 'chao-fino' }));
    q.steps.push(step('grosso', 10, { heavy: true }), step('aquecer', 1, { wait: () => compiling }));
    for (let i = 0; i < 9; i++) q.idle.push(step(`cuca${i}`, 3));
    // a lista ainda anda: ela usa o quadro todo
    expect(frame(false)).toEqual(['fino0', 'fino1']);
    // parou num pesado que não pode: o resto do prazo é das horas vagas
    expect(frame(false)).toEqual(['fino2', 'cuca0', 'cuca1']);
    expect(frame(false)).toEqual(['cuca2', 'cuca3']);
    // o pesado pode: ele, sozinho
    expect(frame(true)).toEqual(['grosso']);
    // esperando (a compilação, a porta)
    expect(frame(true)).toEqual(['cuca4', 'cuca5']);
    compiling = false;
    expect(frame(false)).toEqual(['aquecer', 'cuca6', 'cuca7']);
    // a lista acabou
    expect(frame(false)).toEqual(['cuca8']);
    expect(q.idle).toEqual([]);
    expect(frame(false)).toEqual([]);
  });

  it('nunca atrasam a lista: um pesado dela que não rodou por falta de vez roda no quadro dele', () => {
    const withIdle = setup(), alone = setup();
    for (const { q, step } of [withIdle, alone]) {
      q.heavyQ.push(step('faixa1', 9), step('faixa2', 9));
      for (let i = 0; i < 4; i++) q.steps.push(step(`pesado${i}`, 12, { heavy: true }));
    }
    for (let i = 0; i < 40; i++) withIdle.q.idle.push(withIdle.step(`cuca${i}`, 5));
    // (o pesado pode quadro sim, quadro não: as horas vagas ficam com os outros)
    const listOnly = (S: ReturnType<typeof setup>) => Array.from({ length: 14 }, (_, i) => S.frame(i % 2 === 0).filter((n) => !n.startsWith('cuca')));
    expect(listOnly(withIdle)).toEqual(listOnly(alone));
    expect(withIdle.q.steps).toEqual([]);
    expect(withIdle.q.idle.length).toBeLessThan(40);
  });

  it('valem as mesmas regras: o tipo lento espera o herói parar, sem segurar a lista; e quem espera não roda', () => {
    const { q, step, frame } = setup();
    let ready = false;
    q.idle.push(step('cuca0', 25, { kind: 'cuca', fresh: true }), step('cuca1', 25, { kind: 'cuca' }), step('cuca2', 25, { kind: 'cuca' }), step('cuca3', 3, { kind: 'cuca', wait: () => !ready }));
    expect(frame(false)).toEqual(['cuca0']);
    expect(frame(false)).toEqual(['cuca1']);
    expect(q.slowKinds.size).toBe(0);
    expect(frame(false)).toEqual(['cuca2']);
    expect([...q.slowKinds]).toEqual(['cuca']);
    q.steps.push(step('leve', 1, { kind: 'chao-fino' }));
    expect(frame(false)).toEqual(['leve']);
    ready = true;
    expect(frame(false)).toEqual([]);
    expect(frame(true)).toEqual(['cuca3']);
  });

  it('sem elas (o `idle` é opcional), a lista anda igual', () => {
    const { q, step, clock } = setup();
    const { idle: _, ...bare } = q;
    q.steps.push(step('a', 1), step('b', 1));
    const run = () => prepRun(bare, { heavyOk: false, until: clock.t + 6, heavyMs: HEAVY_MS, now: () => clock.t });
    expect([run(), q.steps.length, run()]).toEqual([true, 0, false]);
  });
});

describe('os pedaços da Cuca antes da porta (CucaWarmup)', () => {
  type Fake = { name: string };
  type Frame = { serial: number; of: Fake; part: number | null };
  type Body = { name: string; alive: boolean; dispose(): void };

  /** Uma preparação com bichos de mentira, que anota cada pedaço. `actors`: as Cucas do jogo (id → bicho). */
  function setupWarmup(o?: ConstructorParameters<typeof CucaWarmup>[1]) {
    const log: string[] = [];
    const bodies: Body[] = [];
    const actors = new Map<number, Fake>();
    const mine = new Map<unknown, Body>();
    let serial = 0;
    const body = (name: string): Body => {
      const b: Body = { name, alive: true, dispose: () => (b.alive = false) };
      bodies.push(b);
      return b;
    };
    const w = new CucaWarmup<Fake, Frame, Body>(
      {
        fake: (pose) => ({ name: pose }),
        real: (done) => {
          for (const [id, c] of actors) if (!done.has(id)) return { id, c };
          return null;
        },
        bicho: (id) => {
          if (id === undefined) return body(`novo${bodies.length}`);
          if (!mine.has(id)) mine.set(id, body(`dela${String(id)}`));
          return mine.get(id) as Body;
        },
        capture: (c, part, turn) => {
          log.push(`grava ${c.name} ${part ?? 'inteira'}${turn ? ` girada ${turn}` : ''}`);
          return { serial: ++serial, of: c, part };
        },
        update: (b, frame, c) => {
          // (o quadro gravado só vale até a próxima gravação, e só para o bicho dele)
          expect(frame.serial).toBe(serial);
          expect(frame.of).toBe(c);
          expect(b.alive).toBe(true);
          log.push(`monta ${b.name} ${frame.part ?? 'inteira'}`);
        },
      },
      o,
    );
    /** Roda `n` pedaços e devolve o que cada um fez. */
    const steps = (n: number, real = false) => {
      log.length = 0;
      for (let i = 0; i < n; i++) if (!w.step(real)) log.push('nada');
      return [...log];
    };
    return { w, steps, actors, bodies };
  }

  it('um pedaço por vez: grava uma parte, monta essa parte; o corpo inteiro só no fim da volta que pede', () => {
    const { w, steps } = setupWarmup({ rounds: [{ pose: 'mexendo' }, { pose: 'aviso', turn: 180, whole: true }], parts: [1, 0], realAfter: 9 });
    expect(w.pending && w.cold).toBe(true);
    expect(steps(1)).toEqual(['grava mexendo 1']);
    expect(steps(3)).toEqual(['monta novo0 1', 'grava mexendo 0', 'monta novo0 0']);
    expect([w.round, w.cold, w.pending]).toEqual([1, false, true]);
    expect(steps(6)).toEqual(['grava aviso 1 girada 180', 'monta novo1 1', 'grava aviso 0 girada 180', 'monta novo1 0', 'grava aviso inteira girada 180', 'monta novo1 inteira']);
    expect(w.pending).toBe(false);
    expect(steps(1)).toEqual(['nada']);
  });

  it('cada volta usa um bicho 3D novo e solta o de antes (com um só, o navegador compilava só para ele)', () => {
    const { steps, bodies } = setupWarmup({ rounds: [{ pose: 'a' }, { pose: 'b' }, { pose: 'c' }], parts: [0] });
    steps(3);
    expect(bodies.map((b) => b.alive)).toEqual([false]);
    steps(3);
    expect(bodies.map((b) => b.alive)).toEqual([false, false, false]);
    expect(new Set(bodies).size).toBe(3);
  });

  it('a de verdade passa na frente quando o código já rodou as primeiras voltas; depois, o resto das voltas', () => {
    const { w, steps, actors } = setupWarmup({ rounds: [{ pose: 'a' }, { pose: 'b' }], parts: [0], real: [2, null], realAfter: 1 });
    actors.set(7, { name: 'bruxa' });
    expect(steps(2)).toEqual(['grava a 0', 'monta novo0 0']);
    expect(steps(4)).toEqual(['grava bruxa 2', 'monta dela7 2', 'grava bruxa inteira', 'monta dela7 inteira']);
    expect([...w.built]).toEqual([7]);
    expect(steps(3)).toEqual(['grava b 0', 'monta novo2 0', 'nada']);
    // a chefe chega depois (de noite): ainda dá para montar
    expect(w.pending).toBe(false);
    actors.set(9, { name: 'chefe' });
    expect(w.pending).toBe(true);
    expect(steps(5)).toEqual(['grava chefe 2', 'monta dela9 2', 'grava chefe inteira', 'monta dela9 inteira', 'nada']);
  });

  it('já na porta (`realOnly`): só a de verdade, e gravar e montar no mesmo pedaço, do ponto em que ela estava', () => {
    const { w, steps, actors, bodies } = setupWarmup({ rounds: [{ pose: 'a' }], parts: [0], real: [0, 2, null], realAfter: 1 });
    expect(steps(1, true)).toEqual(['nada']);
    actors.set(7, { name: 'bruxa' });
    // (a de mentira no meio de uma parte: fica para depois, e o quadro gravado dela não é usado)
    expect(steps(1)).toEqual(['grava a 0']);
    expect(steps(1, true)).toEqual(['grava bruxa 0', 'monta dela7 0']);
    expect(steps(2)).toEqual(['grava a 0', 'monta novo1 0']);
    expect(steps(1)).toEqual(['grava bruxa 2']);
    // (gravada nas horas vagas, falta montar)
    expect(steps(1, true)).toEqual(['monta dela7 2']);
    expect(steps(2, true)).toEqual(['grava bruxa inteira', 'monta dela7 inteira', 'nada']);
    expect(w.pending).toBe(false);
    expect(bodies.map((b) => [b.name, b.alive])).toEqual([['dela7', true], ['novo1', false]]);
  });

  it('a de verdade que sai ou vira outra no meio começa de novo, sem usar o quadro gravado da outra', () => {
    const { w, steps, actors } = setupWarmup({ rounds: [], real: [0, null] });
    actors.set(7, { name: 'bruxa' });
    expect(steps(1)).toEqual(['grava bruxa 0']);
    actors.set(7, { name: 'outra' });
    expect(steps(3)).toEqual(['grava outra 0', 'monta dela7 0', 'grava outra inteira']);
    actors.clear();
    expect(w.pending).toBe(false);
    expect(steps(1)).toEqual(['nada']);
    actors.set(8, { name: 'chefe' });
    expect(steps(2)).toEqual(['grava chefe 0', 'monta dela8 0']);
  });

  it('`fresh` só na 1ª vez de cada coisa em cada parte: compilar não deixa o tipo lento, o resto conta', () => {
    const { w } = setupWarmup({ rounds: [{ pose: 'a' }, { pose: 'b', whole: true }], parts: [1, 0] });
    const fresh = Array.from({ length: 10 }, () => w.step() && w.fresh);
    expect(fresh).toEqual([true, true, true, true, false, false, false, false, true, true]);
    expect([w.step(), w.fresh]).toEqual([false, false]);
  });

  it('solta no meio (o 3D saiu, ou a lista acabou): a de mentira vai embora, a de verdade fica, e não há mais nada a fazer', () => {
    const { w, steps, actors, bodies } = setupWarmup({ rounds: [{ pose: 'a' }, { pose: 'b' }], parts: [0, 1], real: [0, null], realAfter: 1 });
    steps(4);
    actors.set(7, { name: 'bruxa' });
    steps(4);
    steps(2);
    expect(bodies.map((b) => [b.name, b.alive])).toEqual([['novo0', false], ['dela7', true], ['novo2', true]]);
    w.dispose();
    expect(bodies.map((b) => [b.name, b.alive])).toEqual([['novo0', false], ['dela7', true], ['novo2', false]]);
    expect(w.pending).toBe(false);
    expect(w.step()).toBe(false);
    w.dispose();
  });

  it('as voltas de hoje: as duas primeiras sem o corpo inteiro (o código frio não cabe num quadro) e, depois, as poses da luta inteiras e uma com a câmera girada', () => {
    expect(CUCA_ROUNDS.slice(0, 2).some((r) => r.whole)).toBe(false);
    const whole = CUCA_ROUNDS.filter((r) => r.whole);
    // (o 1º aviso da chefe é a hora de desviar: sem o corpo inteiro nessa pose, ele engasgava)
    for (const pose of ['mexendo', 'aviso', 'cantando']) expect(whole.map((r) => r.pose), pose).toContain(pose);
    expect(whole.some((r) => r.turn)).toBe(true);
  });
});

// a lista que o view3d.js monta (o que cada tarefa do chão é vem do toca3d.js: `floor`; e do chao3d.js: `fresh`)
describe('a lista da preparação (prepList)', () => {
  function jobs() {
    const calls: string[] = [];
    const job = (name: string, floor: string | undefined, extra: { fresh?: boolean; tex?: string } = {}): PrepJob =>
      Object.assign(
        () => {
          calls.push(name);
          return extra.tex ?? null;
        },
        { floor },
        extra.fresh ? { fresh: true } : {},
      );
    return { calls, job };
  }

  it('o chão fino primeiro, depois os bonecos, o chão grosso e o resto, cada um com o seu tipo e o seu pesado', () => {
    const { calls, job } = jobs();
    const figures = () => calls.push('bonecos');
    const escuro: PrepStep = Object.assign(() => calls.push('escuro'), { heavy: true });
    const porta: PrepStep = Object.assign(() => calls.push('porta'), { heavy: true, wait: () => false });
    const list = prepList({
      jobs: [job('grosso0', 'grosso', { fresh: true }), job('fino0', 'fino', { fresh: true }), job('fino1', 'fino'), job('grosso1', 'grosso')],
      figures,
      tail: [escuro, porta],
      onTex: () => {},
    });
    expect(list.map((s) => s.kind ?? '-')).toEqual(['chao-fino', 'chao-fino', 'bonecos', 'chao-grosso', 'chao-grosso', '-', '-']);
    expect(list.map((s) => !!s.heavy)).toEqual([false, false, true, true, true, true, true]);
    expect(list.map((s) => !!s.fresh)).toEqual([true, false, false, true, false, false, false]);
    expect(list[2]).toBe(figures);
    expect(list.slice(5)).toEqual([escuro, porta]);
    for (const s of list) s();
    expect(calls).toEqual(['fino0', 'fino1', 'bonecos', 'grosso0', 'grosso1', 'escuro', 'porta']);
  });

  it('a tarefa que termina um pedaço entrega a textura dele (para subir em faixas); as outras, nada', () => {
    const { job } = jobs();
    const got: unknown[] = [];
    const list = prepList({ jobs: [job('a', 'fino'), job('b', 'fino', { tex: 'pedaço 1' }), job('c', 'grosso', { tex: 'pedaço 2' })], onTex: (t) => got.push(t) });
    list[0]();
    expect(got).toEqual([]);
    list[1]();
    list[2]();
    expect(got).toEqual(['pedaço 1', 'pedaço 2']);
  });

  it('sem os bonecos e sem o resto, só o chão; tarefa sem o chão dela é erro (o chão decide se ela espera o herói parar)', () => {
    const { job } = jobs();
    expect(prepList({ jobs: [job('a', 'grosso'), job('b', 'fino')], onTex: () => {} }).map((s) => s.kind)).toEqual(['chao-fino', 'chao-grosso']);
    expect(() => prepList({ jobs: [job('x', undefined)], onTex: () => {} })).toThrow(/sem o chão/);
    expect(() => prepList({ jobs: [job('y', 'medio')], onTex: () => {} })).toThrow(/sem o chão/);
  });
});
