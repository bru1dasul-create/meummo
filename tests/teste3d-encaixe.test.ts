// O teste 3D ([arte], 17/12: prototipos/pindorama-3d/js/view3d.js, figura3d.js e camera3d.js) herda a view do 2.5D e
// usa peças de dentro dela, do pintor dos personagens, do modelo do Birim e da câmera; e o motor (engine.ts) liga o #3d.
// Se uma delas mudar de nome, o #3d não quebra o jogo (com erro, ele volta sozinho para o 2.5D), mas deixa de funcionar.
// Este teste só AVISA: fica "pulado", com a lista do que sumiu, sem travar o `npm run check` das outras frentes. Achou o
// aviso? PEDIDO PARA [arte].

import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** O texto do arquivo; se ele sumiu (renomeado, dividido), vazio: tudo dele entra no aviso, sem travar o teste. */
const read = (file: string): string => {
  const url = new URL(`../${file}`, import.meta.url);
  return existsSync(url) ? readFileSync(url, 'utf8') : '';
};

/** O que o 3D usa de cada arquivo (o começo da linha de cada método, como está escrito lá). */
const NEEDS: Record<string, string[]> = {
  // a view: o 3D troca o `_draw` (e o boneco de cada jogador no `_actorDrawable`) e chama as camadas por cima
  'prototipos/pindorama-25d/js/view.js': [
    '    _draw() {',
    '    _actorDrawable(a) {',
    '    _drawWarnings(',
    '    _drawAtmosphere(ctx)',
    '    _drawRain(ctx)',
    '    _drawVeilMotes(',
    '    _drawNames(',
    '    _drawSleep(',
    '    _drawSpeech(',
    '    _onScreen(',
    '    _conversationAlpha(a)',
    '    toWorld(sx, sy)',
    '    groundDirOfScreen(',
    '    frame(now)',
    '    destroy()',
    'renderer: new PD.CharacterRenderer(this.cam)',
    'PD.View = View',
  ],
  // o pintor: o `prepare` dá as peças do quadro; o `circle` (com o raio em cm, `rc`) e o `hull` são trocados no 3D; o
  // `bounds` diz se o boneco está na tela (o mesmo corte do 2.5D)
  'prototipos/pindorama-25d/js/character/renderer.js': ['    prepare(ctx, rig, look, equipped, appearance)', '    circle(', '    hull(', '    bounds(rig', 'rc:', 'this._last'],
  // o Birim: a copa do boné (CAP), os olhos, a cabeça menor e mais alta, as cores das lentes e da bermuda
  'prototipos/pindorama-25d/js/character/birim.js': ['const CAP = {', 'CAP.n =', 'CAP.d =', 'PD.models.birim = {', 'eye: {', 'headScale', 'headDrop', 'lens:', 'denim:'],
  // a câmera: o 3D gira a câmera trocando estas contas (camera3d.js)
  'prototipos/pindorama-25d/js/core/iso.js': ['    p(', '    sx(', '    sy(', '    pDir(', '    depth(', '    groundAt(', '    groundDir(', '    groundMatrix(', '    wallMatrix(', '    screenToGround(', 'toCamera', 'lightScreen', '    follow('],
  // a ligação do #3d no motor (da [arte] desde 17/12, escolha do dono): sem ela o #3d abre o 2.5D de sempre, calado
  'src/client/novo/engine.ts': ["from './teste3d'", 'msg.map === TEST_3D_MAP && wants3d() ? load3d()', 'createView(this.container, json, use3d)', 'new pd.View3D(container, map)'],
};

const missing = Object.entries(NEEDS).flatMap(([file, names]) => {
  const source = read(file);
  return names.filter((name) => !source.includes(name)).map((name) => `${file}: ${name.trim()}`);
});
if (missing.length) console.warn(`Teste 3D: sumiu do 2.5D (ou do motor) o que o #3d usa (PEDIDO PARA [arte]):\n  ${missing.join('\n  ')}`);

describe('teste 3D: o que ele usa do 2.5D', () => {
  it.skipIf(missing.length > 0)('a view, o pintor, o Birim e a câmera do 2.5D e a ligação no motor ainda têm tudo', () => {
    expect(missing).toEqual([]);
  });
});
