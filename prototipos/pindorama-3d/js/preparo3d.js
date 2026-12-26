// O passo a passo da preparação do 3D antes de entrar na Toca: a ordem da lista e o que roda em cada quadro do jogo.
// Sem three.js e sem o 2.5D, para o teste (tests/teste3d-preparo.test.ts); quem faz os passos de verdade e decide
// quando o pesado pode é o view3d.js. A Cuca antes da porta (CucaWarmup, no fim do arquivo) é a parte das horas vagas.

/**
 * A lista da preparação, na ordem (o view3d.js faz os passos; aqui, a ordem, o tipo e o pesado de cada um):
 * 1. o chão fino (tipo 'chao-fino', leve: bloco a bloco, anda com o herói andando);
 * 2. os bonecos (`figures`, tipo 'bonecos', pesado até provar que é leve: a montagem de um boneco novo cria o boneco,
 *    ~25 ms no celular lento imitado);
 * 3. o chão grosso (tipo 'chao-grosso', pesado até provar que é leve: cada bloco pinta ~21 m de mapa, de 10 a 51 ms no
 *    celular lento imitado), atrás dos bonecos;
 * 4. o resto (`tail`, na ordem dada: o escuro, o aquecimento e, na porta, o que faltar da Cuca e a tela dos objetos).
 * Cada tarefa do chão diz de qual chão é (`floor`, 'fino' ou 'grosso': floorTilesLazy, chao3d.js) e se cria a tela do
 * pedaço dela (`fresh`: o 1º bloco de cada pedaço). Quando uma tarefa devolve a textura do pedaço pronto, `onTex` recebe
 * (o view3d.js põe a subida dela, em faixas, na fila dos pesados).
 *
 * @param {{ jobs: Array<(() => unknown) & { floor?: string, fresh?: boolean }>, figures?: Function,
 *   tail?: Function[], onTex: (tex: unknown) => void }} p
 * @returns {Array<Function & { kind?: string, heavy?: boolean, fresh?: boolean }>}
 */
export function prepList({ jobs, figures, tail = [], onTex }) {
  const floorStep = (job) => {
    if (job.floor !== 'fino' && job.floor !== 'grosso') throw new Error(`teste 3D: tarefa do chão sem o chão dela (${job.floor})`);
    const paint = () => {
      const tex = job();
      if (tex) onTex(tex);
    };
    paint.kind = `chao-${job.floor}`;
    if (job.floor === 'grosso') paint.heavy = true;
    if (job.fresh) paint.fresh = true;
    return paint;
  };
  const list = jobs.filter((j) => j.floor !== 'grosso').map(floorStep);
  if (figures) {
    figures.kind = 'bonecos';
    figures.heavy = true;
    list.push(figures);
  }
  list.push(...jobs.filter((j) => j.floor === 'grosso').map(floorStep));
  list.push(...tail);
  return list;
}

/**
 * Um quadro da preparação.
 *
 * 1. Se o pesado pode (`heavyOk`: o herói parado ou na porta da Toca, quadro sim, quadro não), uma tarefa da fila dos
 *    pesados (`heavyQ`: subir uma faixa de textura).
 * 2. Depois, os passos da lista (`steps`), na ordem, até o prazo do quadro (`until`). Para no primeiro que ainda espera
 *    (`wait()` verdadeiro) e no primeiro pesado quando o pesado não pode ou já rodou algo neste quadro (o pesado vai
 *    sozinho). O resto da lista espera atrás dele: a ordem dos passos não muda.
 *
 * Pesado é o passo com `heavy` ou de um tipo (`kind`) lento. Um tipo fica lento (em `slowKinds`) na 2ª vez que um passo
 * dele demora mais que `heavyMs` (`strikes` conta; uma vez só pode ser acaso, como o navegador limpando a memória no
 * meio do passo). Não conta o passo que cria algo novo (`fresh`, lido depois de o passo rodar): o 1º bloco de cada pedaço
 * do chão cria a tela do pedaço (até 16 MB: ~24 ms no celular lento imitado, contra ~2 ms dos outros blocos) e a
 * montagem de um boneco novo cria o boneco (~25 ms). Esse custo é de cada pedaço e de cada boneco, não do tipo: a 5ª
 * verificação, 23/12, viu o 2º pedaço grande do PC, ou o 2º jogador, deixar o tipo lento (o chão fino esperando o herói
 * parar de novo). Um passo com tipo e `heavy` é pesado até provar o contrário: roda como pesado e, se um deles couber em
 * `heavyMs` (um aparelho rápido), o tipo vira leve (em `fastKinds`), até ficar lento.
 *
 * 3. Nas horas vagas, os passos de `idle` (opcional: a Cuca antes da porta), com as mesmas regras: só quando a lista
 *    parou neste quadro (esperando, num pesado que não pode agora ou no fim) e ainda sobra prazo. Eles nunca passam na
 *    frente da lista, e o que sobrar deles quando ela acabar não faz falta (o view3d.js joga fora).
 *
 * @param {{ steps: Array<Function & { heavy?: boolean, kind?: string, fresh?: boolean, wait?: () => boolean }>,
 *   heavyQ: Array<() => void>, idle?: Array<Function & { heavy?: boolean, kind?: string, fresh?: boolean, wait?: () => boolean }>,
 *   slowKinds: Set<string>, fastKinds: Set<string>, strikes: Map<string, number> }} q
 * @param {{ heavyOk: boolean, until: number, heavyMs: number, now?: () => number }} o
 * @returns {boolean} se rodou alguma coisa
 */
export function prepRun(q, o) {
  const { steps, heavyQ, idle, slowKinds, fastKinds, strikes } = q;
  const now = o.now || (() => performance.now());
  const isHeavy = (s) => (s.kind && slowKinds.has(s.kind)) || (s.heavy && !(s.kind && fastKinds.has(s.kind)));
  let ran = false;
  if (o.heavyOk && heavyQ.length) {
    heavyQ.shift()();
    ran = true;
  }
  const run = (list) => {
    while (list.length) {
      const s = list[0];
      // (ainda não dá: compilando, subindo o chão ou longe da porta; o resto da lista espera)
      if (s.wait && s.wait()) return;
      if (isHeavy(s) && (ran || !o.heavyOk)) return;
      if (ran && now() >= o.until) return;
      list.shift();
      const ts = now();
      s();
      ran = true;
      if (!s.kind) continue;
      if (now() - ts > o.heavyMs) {
        if (s.fresh) continue;
        const n = (strikes.get(s.kind) || 0) + 1;
        strikes.set(s.kind, n);
        if (n >= 2) {
          slowKinds.add(s.kind);
          fastKinds.delete(s.kind);
        }
      } else if (s.heavy && !slowKinds.has(s.kind)) fastKinds.add(s.kind);
    }
  };
  run(steps);
  if (idle) run(idle);
  return ran;
}

// ---- a Cuca antes da porta (as horas vagas)
//
// A primeira vez que a Cuca 3D é gravada e montada custa ~35 ms no PC (umas 4 vezes mais no celular), e as ~30
// seguintes ainda custam o dobro ou o triplo do normal: o navegador só compila o JavaScript depois de ele rodar bastante,
// e uma Cuca nova faz os cascos todos de uma vez. Isso caía bem na chegada da chefe. Aqui, a conta é paga antes, em
// pedaços pequenos (uma parte do corpo por vez; gravar num passo, montar a malha no outro), nas horas em que a preparação
// está parada (o herói andando até a porta): primeiro uma Cuca de mentira, depois a de verdade, se já chegou do servidor.

/**
 * As voltas da Cuca de mentira: a pose (`cucaPose`), o giro da câmera (`turn`, graus) e se, depois de cada parte do corpo,
 * vem o corpo inteiro (`whole`: só da 3ª em diante, com o código já morno; antes disso passava do que cabe num quadro).
 * Cada volta usa um bicho 3D novo: com um só, o navegador compilava para aquele e jogava tudo fora quando a Cuca de
 * verdade chegava (medido em 26/12: do 2º ao 10º quadro dela, tão caros como sem esquentar). As poses são as da luta: sem
 * o aviso inteiro na lista, o 1º aviso da chefe (a hora de desviar) engasgava.
 */
export const CUCA_ROUNDS = [
  { pose: 'mexendo' },
  { pose: 'aviso' },
  { pose: 'mexendo', whole: true },
  { pose: 'aviso', whole: true },
  { pose: 'cantando', whole: true },
  { pose: 'mexendo', turn: 180, whole: true },
];

/**
 * As partes do corpo de cada volta (a ordem do 2.5D, `parts(cam).groups`): o braço de lá, a colher, a saia, o busto e a
 * cabeça — da mais simples para a mais cheia, para nenhum passo compilar código demais de uma vez.
 */
export const CUCA_PARTS = [1, 3, 0, 2, 4];

/** As da Cuca de verdade: as que têm casco (o casco fica guardado no bicho 3D dela) e, no fim, o corpo inteiro (null). */
export const CUCA_REAL = [0, 2, 4, null];

/** Longe de tudo (cm): a Cuca de mentira não olha para ninguém. */
const FAR = { hero: { x: 1e5, y: 1e5 } };

/**
 * Uma Cuca de mentira já na pose. Nunca entra na lista de atores: não aparece na tela nem mexe na de verdade. Fica perto
 * do lugar da de verdade e fora do centímetro inteiro (o navegador compila diferente para número inteiro e quebrado).
 */
export function cucaPose(PD, pose) {
  const c = PD.creatures.create('cuca', 4850.5, 1010.25, -0.4);
  if (!c) return null;
  // (sempre a mesma: o 2.5D sorteia a semente e a hora de cada bicho)
  c.seed = 0.37;
  c.time = 0.2;
  const run = (secs) => {
    for (let t = 0; t < secs; t += 0.05) c.update(0.05, FAR);
  };
  if (pose === 'mexendo') {
    // o caldeirão na frente dela: a colher no caldo
    c.setCauldron({ x: c.pos.x + Math.cos(c.yaw) * 114, y: c.pos.y + Math.sin(c.yaw) * 114, r: 70 });
    run(1);
  } else {
    // a chefe da noite, maior: a colher cheia no alto (o aviso) ou a cantiga
    c.setBoss(true);
    run(0.2);
    c.action(pose === 'aviso' ? 'windup' : 'song', c.yaw);
    run(0.5);
  }
  return c;
}

/**
 * Roda `fn` com o bicho pintando só a parte `k` do corpo: as outras, e o que o 2.5D põe por cima (as notas, as faíscas),
 * não pintam nada. Com null, o corpo inteiro.
 */
export function paintOnly(c, k, fn) {
  if (k === null) return fn();
  const had = Object.prototype.hasOwnProperty.call(c, 'parts');
  const own = c.parts;
  c.parts = function (cam) {
    const p = own.call(this, cam);
    if (!p || !Array.isArray(p.groups)) return p;
    p.groups.forEach((g, i) => {
      if (i !== k) g.paint = () => {};
    });
    if (p.after) p.after = null;
    return p;
  };
  try {
    return fn();
  } finally {
    if (had) c.parts = own;
    else delete c.parts;
  }
}

/**
 * A Cuca antes da porta, um pedaço por `step()`: gravar uma parte do corpo ou montar a malha dela. Quem faz é o view3d.js
 * (`d`): `fake(pose)` dá a Cuca de mentira; `real(done)`, uma de verdade ({ id, c: o bicho do 2.5D }) que não está em
 * `done`, ou null; `bicho(id)`, o bicho 3D da de verdade ou, sem `id`, um novo fora da cena; `capture(c, parte, giro)`
 * grava (parte null = o corpo inteiro) e `update(b, frame, c)` monta.
 */
export class CucaWarmup {
  constructor(d, { rounds = CUCA_ROUNDS, parts = CUCA_PARTS, real = CUCA_REAL, realAfter = 2 } = {}) {
    this.d = d;
    this.rounds = rounds;
    this.parts = parts;
    this.realParts = real;
    /** Depois de quantas voltas a de verdade passa na frente (o código já rodou as partes nas duas poses). */
    this.realAfter = Math.min(realAfter, rounds.length);
    /** Quantas voltas da de mentira acabaram. */
    this.round = 0;
    /** As de verdade já montadas (os ids). */
    this.built = new Set();
    /** O último pedaço rodou algum código pela primeira vez (compilar é custo da 1ª vez, não do tipo: `fresh`, prepRun). */
    this.fresh = false;
    this._ran = new Set();
    this._fake = this._real = this._last = null;
  }

  /** Ainda há o que fazer agora: voltas da de mentira, ou uma de verdade por montar. */
  get pending() {
    return this.round < this.rounds.length || !!this.d.real(this.built);
  }

  /** Na 1ª volta: o código frio, e um pedaço pode passar bastante do prazo do quadro (no celular simulado, até ~28 ms). */
  get cold() {
    return this.round === 0 && this.rounds.length > 0;
  }

  /**
   * O próximo pedaço; devolve se havia algum. Gravar e montar vão em pedaços separados. Com `realOnly` (o que faltou, já
   * na porta: o 3D liga com a de verdade montada), só ela, e cada parte num pedaço só (ali é um passo pesado a cada dois
   * quadros: a metade dos passos, a metade da espera).
   */
  step(realOnly = false) {
    this.fresh = false;
    const job = (realOnly || this.round >= this.realAfter ? this._realJob() : null) || (realOnly ? null : this._fakeJob());
    if (!job) return false;
    // (o quadro gravado de uma não vale mais depois de gravar a outra)
    if (this._last !== job) job.frame = null;
    this._last = job;
    if (!job.frame) {
      this._mark('gravar', job);
      job.frame = this.d.capture(job.c, job.parts[job.k], job.turn);
      if (!realOnly) return true;
    }
    this._mark('montar', job);
    const frame = job.frame;
    job.frame = null;
    if (!job.b) job.b = this.d.bicho(job.id);
    this.d.update(job.b, frame, job.c);
    if (++job.k < job.parts.length) return true;
    if (job === this._real) this.built.add(job.id);
    else {
      this._dropFake();
      this.round++;
    }
    return true;
  }

  /** A 1ª vez de cada coisa em cada parte. */
  _mark(what, job) {
    const key = `${what} ${job.parts[job.k]}`;
    if (this._ran.has(key)) return;
    this._ran.add(key);
    this.fresh = true;
  }

  _realJob() {
    const r = this.d.real(this.built);
    // (saiu, ou entrou outra no lugar — a bruxa vira a chefe: começa de novo)
    if (!r) this._real = null;
    else if (!this._real || this._real.c !== r.c) this._real = { id: r.id, c: r.c, b: null, turn: 0, parts: this.realParts, k: 0, frame: null };
    return this._real;
  }

  _fakeJob() {
    const r = this.rounds[this.round];
    if (r && !this._fake) {
      const parts = r.whole ? [...this.parts, null] : this.parts;
      this._fake = { id: undefined, c: this.d.fake(r.pose), b: null, turn: r.turn || 0, parts, k: 0, frame: null };
    }
    return this._fake;
  }

  _dropFake() {
    if (this._fake && this._fake.b) this._fake.b.dispose();
    this._fake = null;
  }

  /** Acabou (ou o 3D saiu): solta a de mentira e o bicho 3D dela. O da de verdade não é daqui (o view3d.js cuida). */
  dispose() {
    this._dropFake();
    this._real = this._last = null;
    this.round = this.rounds.length;
  }
}
