// Carrega os scripts do protótipo 2.5D no Node (sem navegador), para medir a captura das partes do Birim.
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const ROOT = path.join(__dirname, '../../pindorama-25d/js/');
globalThis.window = globalThis;
// Path2D de mentira (conta as chamadas: custo das contas, não da pintura)
let pathCalls = 0;
class FakePath2D {
  moveTo() { pathCalls++; }
  lineTo() { pathCalls++; }
  arc() { pathCalls++; }
  ellipse() { pathCalls++; }
  rect() { pathCalls++; }
  closePath() {}
  addPath() {}
  bezierCurveTo() { pathCalls++; }
  quadraticCurveTo() { pathCalls++; }
  arcTo() { pathCalls++; }
}
globalThis.Path2D = FakePath2D;
globalThis.__pathCalls = () => pathCalls;
const files = [
  'core/math.js', 'core/iso.js', 'core/shapes.js',
  'character/body.js', 'character/rig.js', 'character/animator.js', 'character/renderer.js',
  'character/equipment.js', 'character/classes.js', 'character/birim.js', 'slingshot.js', 'guard.js',
];
for (const f of files) vm.runInThisContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), { filename: f });

/** Tela 2D de mentira (a mesma ideia do fakeCtx do view3d.js, sem Proxy: mais barata). */
function fakeCtx() {
  const noop = () => {};
  const grad = { addColorStop: noop };
  return new Proxy({ globalAlpha: 1, lineWidth: 1, canvas: { width: 1, height: 1 } }, {
    get(t, p) {
      if (p in t) return t[p];
      if (p === 'createLinearGradient' || p === 'createRadialGradient' || p === 'createConicGradient' || p === 'createPattern') return () => grad;
      if (p === 'getTransform') return () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });
      if (p === 'measureText') return () => ({ width: 0 });
      if (p === 'isPointInPath' || p === 'isPointInStroke') return () => false;
      return noop;
    },
    set(t, p, v) { t[p] = v; return true; },
  });
}
module.exports = { PD: globalThis.PD, fakeCtx };
