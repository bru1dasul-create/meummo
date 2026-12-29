// Prova a página com um jogo de mentira (rápido): medir, as respostas possíveis, dar erro, sair no meio, o banco que não
// responde, recomeçar, voltar, celular em pé e deitado, PC.
//   1) node serve.mjs <pasta montada>      2) node prova.cjs [pasta para as fotos]
// Precisa do Playwright com o Chromium (o computador do chat tem; o jogo não usa).
const { join } = require('node:path');
const { chromium, devices } = require('playwright');

const BASE = process.env.BASE || 'http://localhost:3150/a';
const pictures = process.argv[2];

/**
 * O jogo de mentira: fala com a página como o bolso.js fala. `kind`: ok, erro ou sair (nunca termina a medida). `rates`: os
 * quadros por segundo do 2.5D e do 3D; `held`: o navegador segurando os dois em 30.
 */
const fakeGame = (kind, [fps2d, fps3d], held) => `<!doctype html><body><p id="t"></p><script>
  const o = Object.fromEntries(new URLSearchParams(location.hash.slice(1)));
  const say = (m) => parent.postMessage({ pindorama: 1, ...m }, '*');
  document.getElementById('t').textContent = innerWidth + 'x' + innerHeight;
  setTimeout(() => say({ k: 'passo', texto: 'carregando o jogo' }), 20);
  setTimeout(() => say({ k: 'baixou', mb: 3.4 }), 60);
  if ('${kind}' === 'erro') setTimeout(() => say({ k: 'erro', texto: 'Error: <b>quebrou</b> de propósito\\n    at jogo.js:1' }), 200);
  else setTimeout(() => say({ k: 'pronto', mb: 6.1 }), 200);
  const all = { quadros: 700, pior: 88, tela: '863x360 2.6x', placa: 'Mali <x>', travado: ${held} };
  if (o.medir && '${kind}' === 'ok') setTimeout(() => say({ k: 'medida', medida: '3d' in o
    ? { ...all, modo: '3D', fps: ${fps3d}, fpsLento: 24.1, abaixoDe30: 12.5, trabalho: 14.2, nivel: 'media', nitidez: 1.5, chamadas: 21 }
    : { ...all, modo: '2.5D', fps: ${fps2d}, fpsLento: 40, abaixoDe30: 1.2, trabalho: 8.1, nivel: '', nitidez: 0, chamadas: 0 } }), 500);
</script>`;

const PHONE = { ...devices['Pixel 7'], deviceScaleFactor: 1 };
const PHONE_SIDE = { ...devices['Pixel 7 landscape'], deviceScaleFactor: 1 };
const PC = { viewport: { width: 1360, height: 820 } };
let failed = 0;
const check = (what, ok, detail = '') => {
  if (!ok) failed++;
  console.log(ok ? 'ok    ' : 'FALHOU', what, ok ? '' : detail);
};

(async () => {
  const browser = await chromium.launch();
  /** Abre a página. `kind` pode ser uma lista: um por carga do jogo (o último se repete). `bank`: 'mudo' nunca responde. */
  const open = async (options, kind, { rates = [57.4, 41.3], held = false, bank = 'ok' } = {}) => {
    const page = await (await browser.newContext(options)).newPage();
    page.failures = [];
    page.on('pageerror', (e) => page.failures.push(String(e.stack || e).slice(0, 400)));
    await page.addInitScript((silent) => {
      window.SAVED = [];
      if (top !== window) return;
      const add = (name) => async (d) => (silent ? new Promise(() => {}) : void SAVED.push([name, d]));
      window.claude = { use: async () => ({ collection: (name) => ({ add: add(name) }) }) };
    }, bank === 'mudo');
    const kinds = [kind].flat();
    page.loads = 0;
    await page.route('**/jogo/index.html*', (r) => {
      const now = kinds[Math.min(page.loads++, kinds.length - 1)];
      return r.fulfill({ contentType: 'text/html', body: fakeGame(now, rates, held) });
    });
    await page.goto(`${BASE}/index.html`);
    return page;
  };
  const picture = (page, name) => pictures && page.screenshot({ path: join(pictures, `${name}.png`) });
  const gameSize = async (page) => {
    const frame = page.frames().find((f) => /jogo/.test(f.url()));
    return (await frame.textContent('#t')).split('x').map(Number);
  };

  const cases = {
    async 'medir e guardar'() {
      const page = await open(PHONE, 'ok');
      await page.click('#measure');
      await page.waitForSelector('#result table', { timeout: 15000 });
      await page.waitForTimeout(300);
      const seen = await page.evaluate(() => ({
        saved: SAVED.map((x) => x[0]).join(),
        stage: document.getElementById('stage').hidden,
        width: document.documentElement.scrollWidth,
        verdict: document.querySelector('.verdict').textContent,
      }));
      check('guardou uma medida e fechou o jogo', seen.saved === 'medidas' && seen.stage, JSON.stringify(seen));
      check('a página cabe na largura do celular', seen.width <= 412, seen.width);
      check('disse que passou, e quanto a menos', /^Passou: .*41,3.*28% a menos/.test(seen.verdict), seen.verdict);
      await page.evaluate(() => document.getElementById('measure-here').scrollIntoView());
      await page.waitForTimeout(500);
      await picture(page, 'medida');
      await page.reload();
      await page.waitForTimeout(300);
      check('a medida volta ao recarregar', await page.evaluate(() => !!document.querySelector('#result table')));
      check('sem erros na página', !page.failures.length, page.failures.join('|'));
    },
    async 'as respostas'() {
      const answers = [
        [[57.4, 22.6], false, /^Não passou: o 3D faz 22,6 /],
        [[57.4, 29.9], false, /^No limite: o 3D faz 29,9 /],
        [[40, 55], false, /^Passou: o 3D faz 55,0 .*37% a mais/],
        [[50, 49], false, /^Passou: .*empatado/],
        [[30, 29.8], true, /^Ainda não dá para saber: /],
      ];
      for (const [rates, held, answer] of answers) {
        const page = await open(PHONE, 'ok', { rates, held });
        await page.click('#measure');
        await page.waitForSelector('#result table', { timeout: 15000 });
        const [verdict, bars] = [await page.textContent('.verdict'), await page.textContent('#result .bars')];
        const number = rates[1].toLocaleString('pt-BR', { minimumFractionDigits: 1 });
        check(`com ${rates.join(' e ')}, a resposta e a barra`, answer.test(verdict) && bars.includes(number), verdict);
        if (held) {
          await page.evaluate(() => document.getElementById('measure-here').scrollIntoView());
          await picture(page, 'travado');
        }
        await page.context().close();
      }
    },
    async 'o banco que não responde'() {
      const page = await open(PHONE, 'ok', { bank: 'mudo' });
      await page.click('#measure');
      await page.waitForSelector('#result table', { timeout: 15000 });
      const kept = () => !!JSON.parse(localStorage.getItem('pindorama:medida') || 'null');
      check('a medida já fica no aparelho', await page.evaluate(kept));
      await page.waitForFunction(() => !document.getElementById('measure').disabled, null, { timeout: 25000 });
      const text = await page.textContent('#result');
      check('o banco mudo não prende o botão, e a página avisa', /Não consegui guardar/.test(text), text);
    },
    async 'erro no jogo'() {
      const page = await open(PHONE, 'erro');
      await page.click('#measure');
      await page.waitForSelector('#result .warning', { timeout: 15000 });
      const saved = await page.evaluate(() => SAVED.some((x) => x[0] === 'erros'));
      const markup = await page.evaluate(() => !!document.querySelector('#result b'));
      check(
        'o erro aparece como texto e fica guardado',
        saved && !markup && /: <b>quebrou<\/b> de propósito\./.test(await page.textContent('#result')),
      );
    },
    async 'erro ao recomeçar'() {
      const page = await open(PHONE, ['ok', 'erro']);
      await page.click('#play3d');
      await page.waitForFunction(() => document.getElementById('loading').hidden);
      await page.click('#again');
      const told = () => /não abriu/.test(document.getElementById('step').textContent);
      const seen = await page.waitForFunction(told, null, { timeout: 5000 }).then(Boolean, () => false);
      const why = await page.textContent('#downloaded');
      check('a segunda vez que não abre também avisa', seen && why === '<b>quebrou</b> de propósito', why);
    },
    async voltar() {
      const page = await open(PHONE, 'ok');
      const before = await page.evaluate(() => history.length);
      for (const button of ['#play3d', '#again', '#leave', '#play2d', '#leave']) {
        await page.click(button);
        await page.waitForTimeout(450);
      }
      const after = await page.evaluate(() => history.length);
      check('abrir e fechar o jogo não enche o "voltar"', after === before, `${before} -> ${after}`);
      check('cada abertura carregou o jogo de novo', page.loads === 3, page.loads);
    },
    async 'sair no meio'() {
      const page = await open(PHONE, 'sair');
      await page.click('#measure');
      await page.waitForTimeout(900);
      await page.click('#leave');
      await page.waitForSelector('#result .warning');
      const text = await page.textContent('#result');
      check('explica e deixa medir de novo', /saiu antes/.test(text) && !(await page.isDisabled('#measure')), text);
    },
    async 'celular em pé'() {
      const page = await open(PHONE, 'ok');
      await page.click('#play3d');
      await page.waitForTimeout(150);
      await picture(page, 'carregando');
      await page.waitForTimeout(500);
      const [w, h] = await gameSize(page);
      check('o jogo fica deitado', w > h, `${w}x${h}`);
      await picture(page, 'em-pe');
      await page.click('#again');
      await page.waitForTimeout(500);
      const again = () => !document.getElementById('stage').hidden && document.getElementById('loading').hidden;
      check('recomeça a luta', await page.evaluate(again));
      await page.click('#leave');
      const free = () => document.getElementById('stage').hidden && !document.documentElement.style.overflow;
      check('volta para a página', await page.evaluate(free));
      check('sem erros na página', !page.failures.length, page.failures.join('|'));
    },
    async 'celular deitado'() {
      const page = await open(PHONE_SIDE, 'ok');
      await page.click('#play2d');
      await page.waitForTimeout(600);
      const [w, h] = await gameSize(page);
      check(
        'o jogo ocupa a tela, menos os 50 px dos botões',
        w === (await page.evaluate(() => innerWidth)) - 50,
        `${w}x${h}`,
      );
      await picture(page, 'deitado');
    },
    async computador() {
      const page = await open(PC, 'ok');
      await page.click('#play3d');
      await page.waitForTimeout(600);
      await picture(page, 'pc');
      check('o jogo abre', await page.evaluate(() => document.getElementById('loading').hidden));
      check('sem erros na página', !page.failures.length, page.failures.join('|'));
    },
  };
  await Promise.all(
    Object.entries(cases).map(([name, run]) => run().catch((e) => check(name, false, e.message.slice(0, 300)))),
  );
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
