// Amostra as animações aprovadas do 2.5D e grava as bases (frames) de cada osso, em cm, no espaço do corpo:
// x = esquerda? NÃO: aqui sai x = -direita (=esquerda do boneco), y = cima, z = frente (o espaço do GLB: destro).
const { PD } = require('../comum/load.cjs'); const M = PD.math, fs = require('fs');
const FPS = 30, H = 1 / 240;
const mk = () => { const c = new PD.Character(0, 0, 0, {}); return c; };
// tudo relativo a uma base no chão {o, yaw}: frente→z, cima→y, direita→-x
const toG = (v, B) => [-(v.x * B.r.x + v.y * B.r.y), v.z, v.x * B.f.x + v.y * B.f.y];
function snap(ch, origin, yaw) {
  const rig = PD.rig.buildRig(ch.pose()); const B = M.frameYaw({ x: 0, y: 0, z: 0 }, yaw);
  const P = (p) => toG({ x: p.x - origin.x, y: p.y - origin.y, z: p.z - (origin.z || 0) }, B), V = (v) => toG(v, B);
  const fr = (o, a, b) => ({ o: P(o), a: V(a), b: V(b) }); // a, b = dois eixos; o terceiro sai do produto
  const F = { pelvis: fr(rig.pelvis.o, rig.pelvis.u, rig.pelvis.f), waist: P(rig.waist), chest: fr(rig.chest.o, rig.chest.u, rig.chest.f), neckBase: P(rig.neckBase), head: fr(rig.head.o, rig.head.u, rig.head.f) };
  for (let i = 0; i < 2; i++) { const s = i ? 'D' : 'E', L = (l) => fr(l.o, l.a, l.f);
    F['upperArm' + s] = L(rig.upperArm[i]); F['forearm' + s] = L(rig.forearm[i]); F['thigh' + s] = L(rig.thigh[i]); F['shin' + s] = L(rig.shin[i]);
    const h = rig.hand[i]; F['hand' + s] = fr(h.o, h.a, h.d); F['fist' + s] = h.fist;
    F['foot' + s] = fr(rig.foot[i].o, rig.foot[i].f, rig.foot[i].u); F['toe' + s] = fr(rig.toe[i].o, rig.toe[i].f, rig.toe[i].u); }
  F.blink = ch.look.blink; F.bowHead = 0; return F;
}
const step = (ch, dt, inp) => { ch.update(dt, inp, null); ch.secondary(PD.rig.buildRig(ch.pose()), dt); };
const out = {};
{ // parado: um respiro (1/0,27 s)
  const ch = mk(); for (let t = 0; t < 3; t += H) step(ch, H, {}); const T = 1 / 0.27, n = Math.round(T * FPS), fr = []; const org = { ...ch.pos };
  const extra = 15; const dt = T / n; for (let k = 0; k < n + extra; k++) { fr.push(snap(ch, org, ch.yaw)); for (let q = 0; q < 8; q++) step(ch, dt / 8, {}); }
  out.parado = { dur: T, loop: true, frames: fr.slice(0, n), extra: fr.slice(n) };
}
for (const [name, run] of [['andar', false], ['correr', true]]) {
  const ch = mk(), inp = { move: { x: 1, y: 0 }, run }; for (let t = 0; t < 5; t += H) step(ch, H, inp);
  let prev = ch.phase; const h = 1 / 960; while (!(Math.floor(ch.phase) > Math.floor(prev) || ch.phase < prev - 0.5)) { prev = ch.phase; step(ch, h, inp); }
  const recs = []; const x0 = ch.pos.x; let t = 0, ph0 = ch.phase % 1, last = ph0, acc = 0; recs.push([0, snap(ch, ch.pos, ch.yaw)]);
  while (acc < 1.0 + 1e-3) { step(ch, h, inp); t += h; let d = (ch.phase % 1) - last; if (d < -0.5) d += 1; acc += d; last = ch.phase % 1; recs.push([acc, snap(ch, ch.pos, ch.yaw), t, ch.pos.x - x0]); }
  let e = recs.findIndex((r) => r[0] >= 1); const T = recs[e][2], dist = recs[e][3], n = Math.round(T * FPS), fr = [];
  for (let k = 0; k < n; k++) { const a = k / n; let j = recs.findIndex((r) => r[0] >= a - 1e-9); fr.push(recs[j][1]); }
  out[name] = { dur: T, loop: true, dist, frames: fr, extra: [recs[e][1]] }; console.log(name, 'T', T.toFixed(3), 'quadros', n, 'passada cm', dist.toFixed(1), 'v', (dist / T).toFixed(0));
}
{ // atirar: da pose parada com o arco na mão → puxa (0,75 s) → solta → volta
  const ch = mk(); ch.equip('maoE', 'arco'); for (let t = 0; t < 3; t += H) step(ch, H, {}); const org = { ...ch.pos }, yaw0 = ch.yaw, fr = [];
  const dir = ch.yaw; const rec = () => { const s = snap(ch, org, yaw0); s.label = ch.label; s.band = ch.look.slingBand; s.stow = ch.look.bowStow; const g = PD.slingshot.bowGeometry && PD.slingshot.bowGeometry(PD.rig.buildRig(ch.pose()), ch.look); if (g) { const B = M.frameYaw({ x: 0, y: 0, z: 0 }, yaw0); for (const k of ['rest', 'nock']) if (g[k]) s[k] = toG({ x: g[k].x - org.x, y: g[k].y - org.y, z: g[k].z }, B); } fr.push(s); };
  const run = (secs, inp) => { const n = Math.round(secs * FPS); for (let k = 0; k < n; k++) { rec(); for (let q = 0; q < 8; q++) step(ch, 1 / FPS / 8, inp); } };
  // primeiro tiro só para o arco sair das costas; o clipe é o segundo, com o arco já na mão
  PD.slingshot.start(ch, dir, { attackHeld: true }); run(1.0, {}); ch.attack.releaseRequested = true; run(1.5, {}); fr.length = 0;
  PD.slingshot.start(ch, dir, { attackHeld: true }); run(0.8, {}); const rel = fr.length; ch.attack.releaseRequested = true; run(0.7, {}); rec();
  out.atirar = { dur: (fr.length - 1) / FPS, loop: false, solta: rel / FPS, frames: fr }; console.log('atirar', fr.length, fr.map((f) => f.label[0] + (f.band || 0).toFixed(2)).join(' '));
  console.log(PD.slingshot.BOW_RULES || '', Object.keys(PD.slingshot).join(' '));
}
{ // a pose de modelagem (braços a ~40° do corpo, pernas retas)
  const ch = mk(); for (let t = 0; t < 1; t += H) step(ch, H, {}); const p = JSON.parse(JSON.stringify(ch.pose())); const B = PD.BODY;
  p.pelvis = { dx: 0, dy: 0, dz: 0, yaw: 0, pitch: 0, roll: 0 }; p.spine = { pitch: 0, yaw: 0, roll: 0 }; p.head = { pitch: 0, yaw: 0, roll: 0 }; p.shrug = [0, 0]; p.shoulderFwd = [0, 0];
  const f = { x: Math.cos(p.yaw), y: Math.sin(p.yaw) }, r = M.frameYaw({ x: 0, y: 0, z: 0 }, p.yaw).r;
  p.feet = [0, 1].map((i) => { const s = i ? 1 : -1; return { pos: { x: p.root.x + r.x * s * 13, y: p.root.y + r.y * s * 13, z: B.ankleHeight }, pitch: 0, toeBend: 0, yaw: p.yaw + s * 0.10 }; });
  p.hands = [0, 1].map(() => { const L = 55.6, a = 42 * M.DEG; return { local: { x: Math.sin(a) * L, y: 2.5, z: -Math.cos(a) * L }, twist: 0, flex: 0, fist: 0, poleLocal: [-1, 0, 0] }; });
  const c2 = { pose: () => p, look: ch.look }; out.bind = snap(c2, { ...p.root, z: 0 }, p.yaw);
}
const err = (a, b) => { let m = 0; for (const k in a) if (a[k] && a[k].o) for (let i = 0; i < 3; i++) m = Math.max(m, Math.abs(a[k].o[i] - b[k].o[i])); return m; };
for (const n of ['andar', 'correr']) console.log(n, 'erro da emenda cm', err(out[n].frames[0], out[n].extra[0]).toFixed(2));
fs.writeFileSync('anim.json', JSON.stringify(out)); for (const k in out.bind) console.log(k, JSON.stringify(out.bind[k].o || out.bind[k], (a, v) => typeof v === 'number' ? +v.toFixed(1) : v));
