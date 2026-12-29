// O teste 3D ([arte], 17/12: prototipos/pindorama-3d/js/view3d.js, figura3d.js e camera3d.js; a Toca da etapa 2, 23/12:
// toca3d.js, chao3d.js, quadro3d.js e bolas3d.js) herda a view do 2.5D e usa peças de dentro dela, do pintor dos
// personagens, do modelo do Birim, da câmera, do chão, dos objetos da Toca, dos efeitos e dos bichos; e o motor
// (engine.ts) liga o #3d.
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
  // a view: o 3D troca o `_draw` (e o boneco de cada jogador no `_actorDrawable`) e chama as camadas por cima; usa a
  // camada do escuro (`_atmLayer`, feita pelo `_drawAtmosphere` com os brilhos da vez em `_glows`), a fumaça e os
  // efeitos dos bichos (`_smokes`, `_smokeDrawables`, `_withFx`) e o tempo do quadro que o mundo lê (`world._dt`)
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
    '    _drawHawk(ctx)',
    '    _onScreen(',
    '    _withFx(',
    '    _smokeDrawables(',
    'this._glows ||',
    'this._atmLayer',
    'const atm = this.atm',
    'this.world._dt = dt',
    'this._smokes',
    '    toWorld(sx, sy)',
    '    groundDirOfScreen(',
    '    frame(now)',
    '    destroy()',
    'renderer: new PD.CharacterRenderer(this.cam)',
    'PD.View = View',
    // (a tela de cima: o destroy do 2.5D só tira a tela que ele mesmo criou)
    'this._ownCanvas',
    // (o contorno dos Olhos de Gavião guardado por bicho: o 3D limpa quando a câmera gira)
    'this._hawkCache || (this._hawkCache = new Map())',
    // (os efeitos em volta do boneco 3D: a mesma chamada do _withFx, em dois quadros)
    'const who = (fx) => ({ rig: a.rig, ch, fx });',
    'lib.draw(c, cam, foot, (this.last - fx.at) / 1000, fx.look, name, who(fx))',
    // (o tom do escuro: luz3d.js, darkTint, faz a mesma conta)
    'Math.min(0.7, atm.dark * 1.15)',
    'rgba(4, 14, 18, ${a})',
    'Math.min(0.78, atm.night * 0.78)',
    'rgba(6, 12, 34, ${a})',
  ],
  // os efeitos (subir de nível e beber), pintados nos quadros em volta do boneco 3D
  'prototipos/pindorama-25d/js/levelup.js': ['PD.levelUpFx = { draw'],
  'prototipos/pindorama-25d/js/consume.js': ['PD.consumeFx = { draw'],
  // a aparência do jogador (o tamanho da cabeça na sombra pelo fogo)
  'prototipos/pindorama-25d/js/character/classes.js': ['  function appearanceOf(character) {', '  function playerAppearance(character) {'],
  // o pintor: o `prepare` dá as peças do quadro; o `circle` (com o raio em cm, `rc`) e o `hull` são trocados no 3D; o
  // `bounds` diz se o boneco está na tela (o mesmo corte do 2.5D); as bolas da sombra dele (`drawShadow`) viram as bolas
  // da sombra pelo fogo (bolas3d.js: cabeça, peito, bacia, cotovelos, mãos, joelhos e tornozelos)
  'prototipos/pindorama-25d/js/character/renderer.js': [
    '    prepare(ctx, rig, look, equipped, appearance)',
    '    circle(',
    '    hull(',
    '    bounds(rig',
    'rc:',
    'this._last',
    '    drawShadow(ctx, rig, groundZ = 0)',
    'add2(rig.head.o, 15.5 * hsS)',
    'seg(at(rig.chest, 0, 0, 6), at(rig.pelvis, 0, 0, 2), 15, 13, 3)',
    'seg(rig.hip[i], rig.knee[i], 9, 6, 3)',
    'seg(rig.knee[i], rig.ankle[i], 5.8, 4, 3)',
  ],
  // o Birim: a copa do boné (CAP), os olhos, a cabeça menor e mais alta, as cores das lentes e da bermuda
  'prototipos/pindorama-25d/js/character/birim.js': ['const CAP = {', 'CAP.n =', 'CAP.d =', 'PD.models.birim = {', 'eye: {', 'headScale', 'headDrop', 'lens:', 'denim:'],
  // a câmera: o 3D gira a câmera trocando estas contas (camera3d.js); o chão do 3D desfaz a groundMatrix (chao3d.js,
  // floorMatrix: a conta vale para esta linha, tal e qual)
  'prototipos/pindorama-25d/js/core/iso.js': [
    '    p(', '    sx(', '    sy(', '    pDir(', '    depth(', '    groundAt(', '    groundDir(', '    groundMatrix(', '    wallMatrix(', '    screenToGround(', 'toCamera', 'lightScreen', '    follow(',
    '  const K = Math.SQRT1_2;',
    'return [K * z, K * this.sinP * z, -K * z, K * this.sinP * z, ox * s, oy * s];',
    'PD.IsoCamera = IsoCamera;',
  ],
  // a lista dos objetos do mundo (toca3d.js: as sombras do sol no chão do 3D saem dela) e a poeira do pé (view3d.js)
  'prototipos/pindorama-25d/js/world/world.js': ['this.props = ', 'this.particles = []', "kind: 'poeira'", '    _drawParticle(ctx, p) {'],
  // o chão (chao3d.js): o pintor do 2.5D pinta visto de cima, e as sombras do sol saem na cor dele numa máscara à parte
  'prototipos/pindorama-25d/js/world/ground.js': [
    'Ground.prototype._paintShapes = function (ctx, view)',
    "if (this.map.kind === 'tmj') return this._paintShapes(ctx, view);",
    'p.shadow(shade);',
    "const SHADE_RGB = 'rgb(150, 162, 188)';",
    'PD.Ground = Ground',
  ],
  // os objetos (props.js): a sombra de cada um no chão, a caixa e o contorno (a estante e o caixote girados, view3d.js)
  'prototipos/pindorama-25d/js/world/props.js': ['    shadow(path) {', '  function box(ctx, cam, x0, x1, y0, y1, z0, z1, colors, ink)', '  function onWall(ctx, cam, o, dir, fn)', 'help: { INK,', ' box,', ' onWall,', 'PD.props = {', 'bbox, poly,'],
  // os brilhos (flora.js): o do fogo sai (a luz do fogo é do 3D); os dos cogumelos e da poção ficam no escuro
  'prototipos/pindorama-25d/js/world/flora.js': ["color: '#ff9a3c', k: 0.55", 'PD.flora = { tree, small, glows }', "  small['planta-cogumelo'] = {"],
  // os objetos da Toca e de perto dela (sul.js, refugio.js, budega.js): pintados em quadros em pé
  'prototipos/pindorama-25d/js/world/sul.js': ['  small.caldeirao = {', 'const zr = z0 + 92;', '    overlay(ctx, cam, d, z0, time) {', "  small['estante-potes'] = {", 'H.box(ctx, cam, ', '  small.menir = {', '  small.oferenda = {'],
  'prototipos/pindorama-25d/js/world/refugio.js': ['  small.barril = {'],
  'prototipos/pindorama-25d/js/world/budega.js': ['  small.caixote = {'],
  // os bichos (creature.js): o quadro de cada um e as bolas do corpo (a sombra dele pelo fogo, sem as partes sem sombra)
  'prototipos/pindorama-25d/js/creatures/creature.js': ['    drawable(cam, primary) {', 'this.parts(cam)', 'if (g.noShadow) continue;', 'for (const b of g.balls) {'],
  // a ligação do #3d no motor (da [arte] desde 17/12, escolha do dono): sem ela o #3d abre o 2.5D de sempre, calado
  'src/client/novo/engine.ts': ["from './teste3d'", 'msg.map === TEST_3D_MAP && wants3d() ? load3d()', 'createView(this.container, json, use3d)', 'new pd.View3D(container, map)'],
};

const missing = Object.entries(NEEDS).flatMap(([file, names]) => {
  const source = read(file);
  return names.filter((name) => !source.includes(name)).map((name) => `${file}: ${name.trim()}`);
});
if (missing.length) console.warn(`Teste 3D: sumiu do 2.5D (ou do motor) o que o #3d usa (PEDIDO PARA [arte]):\n  ${missing.join('\n  ')}`);

describe('teste 3D: o que ele usa do 2.5D', () => {
  it.skipIf(missing.length > 0)('a view, o pintor, o Birim, a câmera, o chão, os objetos e os bichos do 2.5D e a ligação no motor ainda têm tudo', () => {
    expect(missing).toEqual([]);
  });
});
