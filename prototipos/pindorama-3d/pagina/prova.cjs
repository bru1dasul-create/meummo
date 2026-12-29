// Prova a página com um jogo de mentira (rápido): medir, não passar, dar erro, sair no meio, celular em pé e deitado, PC.
//   1) node serve.mjs <pasta montada>      2) node prova.cjs [pasta para as fotos]
// Precisa do Playwright com o Chromium (o computador do chat tem; o jogo não usa).
const { join } = require('node:path');
const { chromium, devices } = require('playwright');

const BASE = process.env.BASE || 'http://localhost:3150/a';
const pictures = process.argv[2];

/** O jogo de mentira: fala com a página como o bolso.js fala. `kind`: ok, erro ou sair (nunca termina a medida). */
const fakeGame = (kind, fps3d) => `<!doctype html><body><p id="t"></p><script>
  const o = Object.fromEntries(new URLSearchParams(location.hash.slice(1)));
  const say = (m) => parent.postMessage({ pindorama: 1, ...m }, '*');
  document.getElementById('t').textContent = innerWidth + 'x' + innerHeight;
  setTimeout(() => say({ k: 'passo', texto: 'carregando o jogo' }), 20);
  setTimeout(() => say({ k: 'baixou', mb: 3.4 }), 60);
  if ('${kind}' === 'erro') setTimeout(() => say({ k: 'erro', texto: 'Error: <b>quebrou</b> de propósito' }), 200);
  else setTimeout(() => say({ k: 'pronto', mb: 6.1 }), 200);
  const all = { quadros: 700, pior: 88, tela: '863x360 2.6x', placa: 'Mali <x>' };
  if (o.medir && '${kind}' === 'ok') setTimeout(() => say({ k: 'medida', medida: '3d' in o
    ? { ...all, modo: '3D', fps: ${fps3d}, fpsLento: 24.1, abaixoDe30: 12.5, trabalho: 14.2, nivel: 'media', nitidez: 1.5, chamadas: 21 }
    : { ...all, modo: '2.5D', fps: 57.4, fpsLento: 40, abaixoDe30: 1.2, trabalho: 8.1, nivel: '', nitidez: 0, chamadas: 0 } }), 500);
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
  const open = async (options, kind, fps3d = 41.3) => {
    const page = await (await browser.newContext(options)).newPage();
    page.failures = [];
    page.on('pageerror', (e) => page.failures.push(String(e.stack || e).slice(0, 400)));
    await page.addInitScript(() => {
      window.SAVED = [];
      if (top !== window) return;
      const collection = (name) => ({ add: async (d) => void SAVED.push([name, d]) });
      window.claude = { use: async () => ({ collection }) };
    });
    const body = fakeGame(kind, fps3d);
    await page.route('**/jogo/index.html*', (r) => r.fulfill({ contentType: 'text/html', body }));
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
      check('disse que passou, e quanto mais devagar', /28% mais devagar/.test(seen.verdict), seen.verdict);
      await page.evaluate(() => document.getElementById('measure-here').scrollIntoView());
      await page.waitForTimeout(500);
      await picture(page, 'medida');
      await page.reload();
      await page.waitForTimeout(300);
      check('a medida volta ao recarregar', await page.evaluate(() => !!document.querySelector('#result table')));
      check('sem erros na página', !page.failures.length, page.failures.join('|'));
    },
    async 'abaixo de 30'() {
      const page = await open(PHONE, 'ok', 22.6);
      await page.click('#measure');
      await page.waitForSelector('#result table', { timeout: 15000 });
      const verdict = await page.textContent('.verdict');
      check('diz que não passou', /Não passou/.test(verdict), verdict);
    },
    async 'erro no jogo'() {
      const page = await open(PHONE, 'erro');
      await page.click('#measure');
      await page.waitForSelector('#result .warning', { timeout: 15000 });
      const saved = await page.evaluate(() => SAVED.some((x) => x[0] === 'erros'));
      const markup = await page.evaluate(() => !!document.querySelector('#result b'));
      check(
        'o erro aparece como texto e fica guardado',
        saved && !markup && /quebrou/.test(await page.textContent('#result')),
      );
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
