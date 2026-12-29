// As fotos da página: o mesmo instante da luta em 2.5D e em 3D (o jogo inteiro congelado) e a volta da câmera.
//   1) node serve.mjs <pasta montada>      2) node fotos.cjs <pasta montada> <cena>
// Cenas: aviso, cantando, caida, mexendo (as quatro da página) e volta (as 24 fotos girando; uns 5 minutos).
// Precisa do Playwright com o Chromium (o computador do chat tem; o jogo não usa).
const { writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { chromium } = require('playwright');

const [dir, name = 'aviso'] = process.argv.slice(2);
const BASE = process.env.BASE || 'http://localhost:3150/a';
/** O tamanho da foto (px da tela), quantos pontos por pixel e o zoom da câmera do jogo. */
const SIZE = 760;
const DPR = 2;
const ZOOM = '1.25';
/** A tela do jogo é maior que a foto: o recorte fica no meio entre a Cuca, o caldeirão e o herói. */
const VIEW = { width: SIZE + 480, height: SIZE + 640 };
/** O caldeirão da Toca, em cm. */
const POT = { x: 4760, y: 1080 };
/**
 * Entra na página: o ponto do mundo no meio da foto (entre a Cuca, o caldeirão e o herói) e a quantos cm dele, para os
 * lados, a Cuca aparece na tela.
 */
const frameOf = `(c, hero, POT) => {
  const { cam } = PD.view;
  const pot = Math.hypot(c.x - POT.x, c.y - POT.y) < 520 ? POT : c;
  const mid = { x: (c.x + pot.x) / 4 + hero.x / 2, y: (c.y + pot.y) / 4 + hero.y / 2, z: 118 };
  const at = cam.p(mid);
  return { x: at.x - cam.viewX, y: at.y - cam.viewY, off: Math.abs(cam.p(c).x - at.x) / cam.zoom };
}`;

/**
 * `when`: o instante de congelar. c = a Cuca do desenho; side = a quantos cm um do outro, para os lados da tela, ela e o
 * herói estão (ele não pode tapar ela); off = a quantos cm do meio da foto ela está (tem de caber inteira); pot = a quantos
 * cm do caldeirão; talking = com balão de fala; ready = já recolheu os itens do chão. `place`: o tile onde a luta começa
 * (perto do fogo). `cuca=` = a vida dela.
 */
const nearPot = 'side > 110 && off < 170 && pot > 170 && pot < 480';
const stirring = { hash: 'dia', stand: [47.95, 13.05], when: 'c.stirW > 0.95 && c.age > 3' };
const SCENES = {
  aviso: {
    hash: 'cuca=9000',
    fight: true,
    place: [50, 10],
    when: `c.act && c.act.kind === 'windup' && c.act.t > 0.28 && c.act.t < 0.5 && ${nearPot} && !talking`,
  },
  cantando: {
    hash: 'cuca=9000',
    fight: true,
    place: [50, 10],
    // (mais perto do meio que nas outras: a fala dela, larga, também tem de caber)
    when: `c.act && c.act.kind === 'song' && c.act.t > 1 && ${nearPot} && off < 136`,
  },
  caida: {
    hash: 'cuca=60',
    fight: true,
    place: [50, 10],
    collect: true,
    when: 'c.lieT > 1.6 && c.age > 2.5 && c.appearT === null && ready',
  },
  mexendo: stirring,
  // (menores: a página guarda as 24 abertas ao mesmo tempo, e o celular tem pouca memória)
  volta: { ...stirring, turn: 24, dpr: 960 / SIZE },
};

(async () => {
  const scene = SCENES[name];
  if (!dir || !scene) throw new Error(`Uso: node fotos.cjs <pasta montada> <${Object.keys(SCENES).join('|')}>`);
  const browser = await chromium.launch({
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  const page = await (await browser.newContext({ viewport: { width: 880, height: 660 } })).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.stack || e).slice(0, 500)));
  await page.addInitScript((z) => {
    try {
      localStorage.setItem('meummo:zoom', z);
    } catch {}
  }, ZOOM);
  await page.goto(`${BASE}/jogo/index.html#3d&foto&q3d=alta&${scene.hash}`);
  await page.waitForFunction(() => window.PD?.view?.active3d, null, { timeout: 120000 });
  await page.addStyleTag({ content: 'body > :not(#game):not(script) { display: none !important; }' });

  if (scene.stand) {
    // o herói perto dela, para os dois caberem na foto de qualquer lado
    await page.waitForFunction(
      ([x, y]) => {
        const { me } = __mundoNovo;
        const hero = [...PD.view.actors.values()].find((a) => a.ch && a.id === me.id);
        const far = hero ? Math.hypot(hero.ch.pos.x / 100 - x, hero.ch.pos.y / 100 - y) : 99;
        if (far > 0.4 && !__mundoNovo.walking()) __mundoNovo.walkTo(x, y);
        return far < 0.4 && !__mundoNovo.walking();
      },
      scene.stand,
      { timeout: 60000, polling: 250 },
    );
    await page.waitForTimeout(3000);
  }

  await page.evaluate(
    ({ when, fight, place, collect, POT, frameOf }) => {
      const B = window.__bolso;
      const test = new Function('c', 'side', 'off', 'pot', 'talking', 'ready', `return !!(${when})`);
      const frame = new Function(`return ${frameOf}`)();
      if (place) B.worker.postMessage({ k: 'lugar', x: place[0], y: place[1] });
      let ready = !collect;
      const play = async () => {
        await B.sleep(900);
        await B.fight(240, () => !B.cuca()?.fainted);
        if (!collect) return;
        // depois da luta o herói recolhe o que caiu e volta para o lado dela
        await B.sleep(1500);
        for (let k = 0; k < 14 && __mundoNovo.drops().length; k++) {
          const drop = __mundoNovo.drops()[0];
          __mundoNovo.walkTo(drop.feetX, drop.feetY);
          await B.sleep(900);
        }
        const c = B.cuca();
        __mundoNovo.walkTo(c.feetX - 0.4, c.feetY + 2.7);
        await B.sleep(400);
        await B.until(() => !__mundoNovo.walking(), 8000, 'voltar para o lado dela');
        await B.sleep(1200);
        ready = true;
      };
      if (fight) {
        PD.view.setMode(false);
        play();
      }
      const look = () => {
        const view = PD.view;
        const actors = [...view.actors.values()];
        const actor = actors.find((a) => a.type === 'cuca');
        const hero = actors.find((a) => a.ch && a.id === __mundoNovo.me.id);
        const c = actor?.creature;
        if (c && hero) {
          const side = Math.abs(view.cam.p(hero.ch.pos).x - view.cam.p(c.pos).x) / view.cam.zoom;
          const { off } = frame(c.pos, hero.ch.pos, POT);
          const pot = Math.hypot(c.pos.x - POT.x, c.pos.y - POT.y);
          const talking = !!actor.speech && performance.now() < actor.speechUntil;
          if (test(c, side, off, pot, talking, ready)) {
            B.freeze(true);
            window.FROZEN = true;
            return;
          }
        }
        requestAnimationFrame(look);
      };
      look();
    },
    { ...scene, POT, frameOf },
  );
  await page.waitForFunction(() => window.FROZEN, null, { timeout: 200000 });

  // a luta roda numa tela leve e no 2.5D; só a foto sai grande e em 3D, com o jogo já parado
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    ...VIEW,
    deviceScaleFactor: scene.dpr || DPR,
    mobile: false,
  });
  await page.evaluate(() => {
    PD.view.setMode(true);
    dispatchEvent(new Event('resize'));
  });
  const frames = (n) =>
    page.evaluate(
      (k) =>
        new Promise((r) => {
          const f = () => (k-- > 0 ? requestAnimationFrame(f) : r());
          f();
        }),
      n,
    );
  /**
   * O 2.5D pinta o chão em pedaços e o 3D monta aos poucos: a foto só sai com tudo pronto. Com o relógio parado, o 2.5D
   * acharia que o zoom acabou de mudar e deixaria pedaços por fazer: a hora da última mudança vai para o passado.
   */
  const settle = async () => {
    for (let k = 0; k < 120; k++) {
      await frames(2);
      const pending = await page.evaluate(() => {
        const { view } = PD;
        if (view.active3d) return (view._heavyQ || []).length + (view._steps || []).length > 0;
        const { world } = view;
        world.ground.changedAt = -1e9;
        world._zoomAt = 0;
        const raw = (o) => o.sprite && o._ensureSprite && o.shown && !world.dimmed(o) && !o.spriteReady;
        return !!world.ground.pending || !!world.ground.old || world._propsIn(world._viewRect(0, 0)).some(raw);
      });
      if (!pending) return frames(3);
    }
    console.warn('A foto saiu sem tudo pronto.');
  };
  const shoot = async (file) => {
    await settle();
    const at = await page.evaluate(
      ({ POT, frameOf }) => {
        const actors = [...PD.view.actors.values()];
        const c = actors.find((a) => a.type === 'cuca').creature;
        const hero = actors.find((a) => a.ch && a.id === __mundoNovo.me.id).ch;
        return { ...new Function(`return ${frameOf}`)()(c.pos, hero.pos, POT), zoom: PD.view.cam.zoom };
      },
      { POT, frameOf },
    );
    const inside = (v, max) => Math.round(Math.max(0, Math.min(max - SIZE, v - SIZE / 2)));
    const clip = { x: inside(at.x, VIEW.width), y: inside(at.y, VIEW.height), width: SIZE, height: SIZE, scale: 1 };
    const shot = await cdp.send('Page.captureScreenshot', { format: 'webp', quality: 86, clip });
    writeFileSync(join(dir, 'fotos', `${file}.webp`), Buffer.from(shot.data, 'base64'));
    console.log(file, `(ela a ${Math.round(at.off)} cm do meio; a foto mostra ${Math.round(SIZE / at.zoom)} cm)`);
  };

  if (scene.turn) {
    for (let i = 0; i < scene.turn; i++) {
      await page.evaluate(
        (yaw) => {
          PD.view.yawGoal = yaw;
          PD.view._setYaw(yaw);
        },
        (i * 2 * Math.PI) / scene.turn,
      );
      await shoot(`volta-${String(i).padStart(2, '0')}`);
    }
  } else {
    await shoot(`${name}-3d`);
    await page.evaluate(() => PD.view.setMode(false));
    await shoot(`${name}-2d`);
  }
  console.log([...new Set(errors)].slice(0, 6).join('\n') || 'Sem erros.');
  await browser.close();
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
