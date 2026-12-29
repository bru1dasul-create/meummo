// Vem antes do jogo, na página que o mostra: a conexão com o servidor de bolso (servidor.js, num trabalhador do
// navegador), os caminhos relativos, a entrada automática e a medição dos quadros. O jogo não sabe de nada disto.
(() => {
  'use strict';
  const here = new URL('./', document.baseURI).href;
  const rel = (u) => (typeof u === 'string' && u[0] === '/' && u[1] !== '/' ? here + u.slice(1) : u);
  const ownFetch = window.fetch.bind(window);
  // (os mapas do Tiled vão como .tmj.json, porque o claude.ai não entrega .tmj: monta.mjs)
  window.fetch = (u, o) => ownFetch(typeof u === 'string' ? rel(u).replace(/\.tmj$/, '.tmj.json') : u, o);
  const src = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
  Object.defineProperty(HTMLImageElement.prototype, 'src', {
    ...src,
    set(v) {
      src.set.call(this, rel(v));
    },
  });
  const media = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'src');
  Object.defineProperty(HTMLMediaElement.prototype, 'src', {
    ...media,
    set(v) {
      media.set.call(this, rel(v));
    },
  });
  const OwnAudio = window.Audio;
  window.Audio = function (u) {
    return u === undefined ? new OwnAudio() : new OwnAudio(rel(u));
  };
  const say = (m) => window.parent !== window && window.parent.postMessage({ pindorama: 1, ...m }, '*');
  // (no Safari e no Firefox o stack vem sem o motivo: aí ele vai antes, senão a página só mostraria endereços)
  const why = (e) => {
    const reason = String((e && e.message) || e),
      stack = String((e && e.stack) || '');
    return stack.includes(reason) ? stack : `${reason}\n${stack}`.trim();
  };
  const oops = (e) => {
    const texto = why(e).slice(0, 1200);
    console.warn('página:', texto);
    say({ k: 'erro', texto });
  };
  addEventListener('error', (e) =>
    oops(`${e.message} (${String(e.filename).replace(/^.*\//, '')}:${e.lineno}:${e.colno})`),
  );
  addEventListener('unhandledrejection', (e) => oops(e.reason));

  const opts = Object.fromEntries(new URLSearchParams(location.hash.slice(1)));

  // (há aplicativo que não deixa a página guardar nada: o jogo usa esta gaveta, só na memória, em vez de quebrar)
  for (const k of ['localStorage', 'sessionStorage']) {
    try {
      window[k].getItem('x');
    } catch {
      const m = new Map();
      const box = {
        getItem: (i) => (m.has(String(i)) ? m.get(String(i)) : null),
        setItem: (i, v) => void m.set(String(i), String(v)),
        removeItem: (i) => void m.delete(String(i)),
        clear: () => m.clear(),
        key: (n) => [...m.keys()][n] ?? null,
        get length() {
          return m.size;
        },
      };
      try {
        Object.defineProperty(window, k, { value: box, configurable: true });
      } catch {}
    }
  }

  // ---------------------------------------------------------------- congelar (só para as fotos lado a lado: #foto)
  const ownNow = performance.now.bind(performance),
    ownDate = Date.now;
  let hold = null,
    skew = 0;
  const waiting = [];
  const now = () => hold ?? ownNow() - skew;
  if (opts.foto !== undefined) {
    const day0 = ownDate() - ownNow();
    performance.now = now;
    Date.now = () => Math.round(day0 + now());
    // (o que estava marcado para daqui a pouco também espera: o combate marca assim cada flecha da chuva)
    const ownTimeout = window.setTimeout.bind(window);
    window.setTimeout = (fn, ms, ...args) => {
      const run = () => (hold === null ? fn(...args) : waiting.push(run));
      return ownTimeout(run, ms);
    };
  }
  /** O jogo inteiro parado no mesmo instante (a tela segue sendo desenhada; o servidor de bolso para junto). */
  const freeze = (on) => {
    if (on === (hold !== null)) return;
    if (on) hold = now();
    else {
      skew = ownNow() - hold;
      hold = null;
      for (const run of waiting.splice(0)) run();
    }
    worker.postMessage({ k: 'pausa', parado: on });
  };

  // (o jogo só liga o medidor com ?fps no endereço; aqui ele vem no #, e a página não é pedida de novo)
  if (opts.fps !== undefined)
    try {
      history.replaceState(null, '', location.pathname + '?fps' + location.hash);
    } catch {}
  // o selo do 3D só com os botões: com ?fps, o texto dele (o tempo de cada parte) cobria as barras de vida no celular.
  // Só enquanto o 3D está ligado (com os botões de girar à vista): "erro", "preparando" e "vendo o 2.5D" continuam.
  const style = document.createElement('style');
  style.textContent = '.teste3d-selo:has(button:first-of-type:not([style*="display: none"])) > span { display: none }';
  document.documentElement.append(style);
  // quanto já baixou, para a página mostrar
  let got = 0,
    told = 0,
    loaded = false;
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) got += e.decodedBodySize || 0;
      if (!loaded && got - told > 60000) {
        told = got;
        say({ k: 'baixou', mb: Math.round(got / 104857.6) / 10 });
      }
    }).observe({ type: 'resource', buffered: true });
  } catch {}

  // ---------------------------------------------------------------- o servidor de bolso
  const MAPS = [
    'maps-iso/caverna',
    'maps-iso/guarapiranga',
    'maps-iso/capao',
    'maps/refugio',
    'maps/santo-amaro',
    'maps/billings',
    'maps/terminal-santo-amaro',
    'maps/shopping-largo-treze',
  ];
  const worker = new Worker(here + 'servidor.js');
  worker.onerror = (e) => oops('servidor de bolso: ' + e.message);
  const socks = new Map();
  let next = 1,
    live = 0;
  const waits = {};
  const wait = (k) =>
    new Promise((r) => {
      waits[k] = r;
    });
  const ready = wait('pronto');
  const texts = Promise.all(
    MAPS.map(async (f) => {
      const r = await fetch(`${here}assets/${f}.tmj`);
      if (!r.ok) throw new Error(`mapa ${f}: ${r.status}`);
      return [f.split('/').pop(), await r.text()];
    }),
  );
  texts.then(
    (list) =>
      worker.postMessage({
        k: 'ligar',
        mapas: Object.fromEntries(list),
        cena: {
          x: Number(opts.x || 49.4),
          y: Number(opts.y || 14.2),
          noite: opts.dia === undefined,
          vidaCuca: Number(opts.cuca || 0) || undefined,
          cura: opts.semcura === undefined,
          foto: opts.foto !== undefined,
        },
      }),
    oops,
  );
  worker.onmessage = ({ data: m }) => {
    const s = socks.get(m.id);
    if (m.k === 'msg') s && s.dispatchEvent(new MessageEvent('message', { data: m.d }));
    else if (m.k === 'aberta') {
      if (s) {
        s.readyState = 1;
        live = m.id;
        s.dispatchEvent(new Event('open'));
      }
    } else if (m.k === 'fechada') {
      if (s) {
        s.readyState = 3;
        socks.delete(m.id);
        s.dispatchEvent(new CloseEvent('close', { code: m.code, reason: m.reason }));
      }
    } else if (m.k === 'erro') oops('servidor de bolso: ' + m.texto);
    if (waits[m.k]) waits[m.k](m);
  };
  window.WebSocket = class extends EventTarget {
    static CONNECTING = 0;
    static OPEN = 1;
    static CLOSING = 2;
    static CLOSED = 3;
    CONNECTING = 0;
    OPEN = 1;
    CLOSING = 2;
    CLOSED = 3;
    constructor(url) {
      super();
      this.url = url;
      this.readyState = 0;
      this.id = next++;
      socks.set(this.id, this);
      ready.then(() => worker.postMessage({ k: 'abrir', id: this.id }));
    }
    send(d) {
      if (this.readyState === 1) worker.postMessage({ k: 'msg', id: this.id, d });
    }
    close() {
      if (this.readyState > 1) return;
      this.readyState = 3;
      socks.delete(this.id);
      worker.postMessage({ k: 'fechar', id: this.id });
      this.dispatchEvent(new CloseEvent('close', { code: 1000 }));
    }
  };

  // ---------------------------------------------------------------- entrar sozinho e ir para a luta
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (fn, ms, what) => {
    const t0 = performance.now();
    for (;;) {
      const v = fn();
      if (v) return v;
      if (performance.now() - t0 > ms) throw new Error('demorou demais: ' + what);
      await sleep(60);
    }
  };
  const game = () => window.__mundoNovo;
  const cuca = () =>
    game()
      .entities()
      .find((e) => e.type === 'cuca');
  async function enter() {
    say({ k: 'passo', texto: 'carregando o jogo' });
    const form = await until(() => document.getElementById('login-form'), 120000, 'a tela de entrada');
    await ready;
    await sleep(150);
    const toggle = document.getElementById('mode-toggle'),
      p2 = document.getElementById('password2');
    if (toggle && p2 && !p2.hidden) toggle.click();
    document.getElementById('name').value = 'Visitante';
    document.getElementById('password').value = 'senha-da-pagina';
    // (o personagem nasce na hora: o servidor de bolso cria quem não existe, mesmo em "já tenho conta")
    form.requestSubmit();
    await until(() => game() && game().me, 180000, 'entrar no jogo');
    say({ k: 'passo', texto: 'indo para a Toca' });
    await until(
      () => window.PD && PD.view && PD.view.actors && [...PD.view.actors.values()].some((a) => a.type === 'cuca'),
      90000,
      'chegar na Toca',
    );
    if (opts['3d'] !== undefined) {
      say({ k: 'passo', texto: 'preparando o 3D' });
      // (sem placa de vídeo, ou sem memória para mais uma tela, o jogo já abriu em 2.5D: não adianta esperar)
      if (!PD.View3D || !(PD.view instanceof PD.View3D)) throw new Error('este aparelho não abre o 3D');
      await until(() => PD.view.active3d || PD.view.broken, 90000, 'o 3D');
      if (PD.view.broken) throw new Error('o 3D não ligou neste aparelho');
    }
    loaded = true;
    say({ k: 'pronto', mb: Math.round(got / 104857.6) / 10 });
    if (opts.medir !== undefined)
      say({ k: 'medida', medida: await measure(Number(opts.medir) || 20, Number(opts.aquece) || 3) });
  }
  // ---------------------------------------------------------------- a luta sozinha, medindo cada quadro
  const raf = window.requestAnimationFrame.bind(window);
  const M = { on: false, last: 0, gaps: [], work: 0, tex: 0, fell: false };
  // (o tempo de subir as telas pintadas para a placa: acima de uns 2 ms por quadro, o navegador as pinta no processador)
  const GL = window.WebGL2RenderingContext && WebGL2RenderingContext.prototype;
  if (GL)
    for (const n of ['texImage2D', 'texSubImage2D']) {
      const own = GL[n];
      GL[n] = function (...a) {
        if (!M.on) return own.apply(this, a);
        const t0 = performance.now();
        try {
          return own.apply(this, a);
        } finally {
          M.tex += performance.now() - t0;
        }
      };
    }
  // (o trabalho do jogo em cada quadro: todo o JavaScript pedido por requestAnimationFrame)
  window.requestAnimationFrame = (fn) =>
    raf((own) => {
      const t = opts.foto === undefined ? own : now();
      if (!M.on) return fn(t);
      const t0 = performance.now();
      try {
        fn(t);
      } finally {
        M.work += performance.now() - t0;
      }
    });
  const key = (type) => window.dispatchEvent(new KeyboardEvent(type, { key: 'j', code: 'KeyJ', bubbles: true }));
  /**
   * A volta da luta: sempre abaixo da Cuca na tela (x + y maior), de um lado para o outro. Assim ela fica no meio da tela, e
   * não atrás dos botões do celular, que ficam embaixo.
   */
  const SIDES = [0, -0.6, 0.4, -0.25, 0.65, 0.15],
    REACH = 3.3;
  const spot = (i) => {
    const c = cuca(),
      a = Math.PI / 4 + SIDES[i % SIDES.length];
    return c ? [c.feetX + Math.cos(a) * REACH, c.feetY + Math.sin(a) * REACH] : [49.4, 14.2];
  };
  async function fight(secs, go = () => true) {
    const end = performance.now() + secs * 1000,
      on = () => performance.now() < end && go();
    let i = 0;
    const walk = (async () => {
      while (on()) {
        game().walkTo(...spot(i++));
        await sleep(2300);
      }
    })();
    while (on()) {
      key('keydown');
      await sleep(850);
      key('keyup');
      await sleep(650);
    }
    await walk;
  }
  async function measure(secs, warm = 3) {
    let hidden = document.hidden;
    const onHide = () => {
      hidden = true;
    };
    document.addEventListener('visibilitychange', onHide);
    const running = fight(secs + warm);
    await sleep(warm * 1000); // (esquenta: os primeiros quadros não contam, nem a descida automática da qualidade do 3D)
    M.gaps = [];
    M.work = 0;
    M.tex = 0;
    M.last = 0;
    M.fell = false;
    M.on = true;
    const tick = (t) => {
      if (!M.on) return;
      if (M.last) M.gaps.push(t - M.last);
      M.last = t;
      if (opts['3d'] !== undefined && !PD.view.active3d) M.fell = true;
      raf(tick);
    };
    raf(tick);
    await running;
    M.on = false;
    document.removeEventListener('visibilitychange', onHide);
    if (hidden || M.gaps.length < 20) throw new Error('a página saiu da tela no meio da medida');
    // (o 3D que quebra volta sozinho para o 2.5D: os quadros contados já não seriam dele)
    if (M.fell) throw new Error('o 3D parou no meio e o jogo voltou para o 2.5D');
    const g = M.gaps.slice().sort((a, b) => a - b),
      total = g.reduce((s, x) => s + x, 0),
      v = PD.view,
      st = v.stats3d ? v.stats3d() : null;
    const gl = (() => {
      try {
        const c = document.createElement('canvas').getContext('webgl2'),
          e = c.getExtension('WEBGL_debug_renderer_info');
        return String(e ? c.getParameter(e.UNMASKED_RENDERER_WEBGL) : c.getParameter(c.RENDERER));
      } catch {
        return '';
      }
    })();
    const n1 = (x) => Math.round(x * 10) / 10;
    return {
      modo: st && v.active3d ? '3D' : '2.5D',
      quadros: g.length,
      fps: n1((g.length * 1000) / total),
      fpsLento: n1(1000 / g[Math.floor(g.length * 0.95)]),
      pior: Math.round(g[g.length - 1]),
      abaixoDe30: n1((100 * g.filter((x) => x > 34.5).length) / g.length),
      // (quase todo quadro com 1/30 de segundo, nem mais nem menos: o ritmo de quem está preso em 30)
      travado: g.filter((x) => x > 30 && x < 37).length > 0.8 * g.length,
      trabalho: n1(M.work / g.length),
      nivel: st ? st.nivel : '',
      nitidez: st ? n1(st.dpr) : 0,
      chamadas: st ? st.calls : 0,
      tela: `${innerWidth}x${innerHeight} ${n1(devicePixelRatio)}x`,
      placa: gl.slice(0, 80),
      // (para eu saber onde o tempo vai: não aparece na página)
      subidas: n1(M.tex / g.length),
      partes: st ? Object.fromEntries(Object.entries(st.ms).map(([k, x]) => [k, n1(x)])) : null,
      msaa: !!(st && st.msaa),
      triangulos: st ? st.tris : 0,
    };
  }
  window.__bolso = { fight, measure, enter, until, sleep, say, cuca, worker, opts, freeze };
  addEventListener('DOMContentLoaded', () => {
    enter().catch(oops);
  });
})();
