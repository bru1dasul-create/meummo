// O passo a passo da preparação do 3D antes de entrar na Toca: a ordem da lista e o que roda em cada quadro do jogo.
// Sem three.js e sem o 2.5D, para o teste (tests/teste3d-preparo.test.ts); quem faz os passos de verdade e decide
// quando o pesado pode é o view3d.js.

/**
 * A lista da preparação, na ordem (o view3d.js faz os passos; aqui, a ordem, o tipo e o pesado de cada um):
 * 1. o chão fino (tipo 'chao-fino', leve: bloco a bloco, anda com o herói andando);
 * 2. os bonecos (`figures`, tipo 'bonecos', pesado até provar que é leve: a montagem de um boneco novo cria o boneco,
 *    ~25 ms no celular lento imitado);
 * 3. o chão grosso (tipo 'chao-grosso', pesado até provar que é leve: cada bloco pinta ~21 m de mapa, de 10 a 51 ms no
 *    celular lento imitado), atrás dos bonecos;
 * 4. o resto (`tail`, na ordem dada: o escuro, o aquecimento, a tela dos objetos na porta).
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
 * @param {{ steps: Array<Function & { heavy?: boolean, kind?: string, fresh?: boolean, wait?: () => boolean }>,
 *   heavyQ: Array<() => void>, slowKinds: Set<string>, fastKinds: Set<string>, strikes: Map<string, number> }} q
 * @param {{ heavyOk: boolean, until: number, heavyMs: number, now?: () => number }} o
 * @returns {boolean} se rodou alguma coisa
 */
export function prepRun(q, o) {
  const { steps, heavyQ, slowKinds, fastKinds, strikes } = q;
  const now = o.now || (() => performance.now());
  const isHeavy = (s) => (s.kind && slowKinds.has(s.kind)) || (s.heavy && !(s.kind && fastKinds.has(s.kind)));
  let ran = false;
  if (o.heavyOk && heavyQ.length) {
    heavyQ.shift()();
    ran = true;
  }
  while (steps.length) {
    const s = steps[0];
    // (ainda não dá: compilando, subindo o chão ou longe da porta; o resto da lista espera)
    if (s.wait && s.wait()) break;
    if (isHeavy(s) && (ran || !o.heavyOk)) break;
    if (ran && now() >= o.until) break;
    steps.shift();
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
  return ran;
}
