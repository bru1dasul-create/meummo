// As bolas das sombras dos bonecos pelo fogo (teste 3D, etapa 2; [arte], 23/12): contas puras (os testes rodam em
// node). O shader (luz3d.js, figureVis) testa cada bola entre o ponto e o fogo.

/**
 * As bolas de um boneco com esqueleto: uma APROXIMAÇÃO da sombra dele no 2.5D (character/renderer.js, drawShadow), que
 * passa dezenas de círculos ao longo de cada osso. Aqui são poucas bolas, um pouco maiores que os círculos do 2.5D para
 * cobrir o osso entre elas: cabeça (15,5 × o tamanho da cabeça, como no 2.5D), peito 15, barriga 14, bacia 13, cotovelos
 * 6, mãos 5, coxas 8,5, joelhos 8 e tornozelos 5,5 (14 bolas). `lite` (os outros jogadores): sem cotovelos e mãos (10
 * bolas; na luz do fogo o braço fino quase não aparece). `out` recebe x, y, z (cm do jogo) e o raio de cada uma.
 */
export function rigBalls(rig, hs, out, lite = false) {
  const o = (f) => (f && f.o) || f;
  const up = (f, z) => {
    const b = o(f);
    return b && f.u ? { x: b.x + f.u.x * z, y: b.y + f.u.y * z, z: b.z + f.u.z * z } : b;
  };
  const mid = (a, b) => (a && b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 } : null);
  const put = (p, r) => p && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z) && out.push(p.x, p.y, p.z, r);
  const chest = up(rig.chest, 6), pelvis = up(rig.pelvis, 2);
  put(o(rig.head), 15.5 * hs);
  put(chest, 15);
  put(mid(chest, pelvis), 14);
  put(pelvis, 13);
  for (let i = 0; i < 2; i++) {
    if (!lite) {
      put(rig.elbow && rig.elbow[i], 6);
      put(rig.hand && o(rig.hand[i]), 5);
    }
    put(mid(rig.hip && rig.hip[i], rig.knee && rig.knee[i]), 8.5);
    put(rig.knee && rig.knee[i], 8);
    put(rig.ankle && rig.ankle[i], 5.5);
  }
  return out;
}

/**
 * As `max` maiores bolas de um bicho (creature.js: as dos grupos sem `noShadow`, com 92% do raio, como a sombra dele).
 * `size` (a chefe é 1,35 da bruxa): o corpo cresce em volta do pé `foot`, como o desenho.
 */
export function creatureBalls(parts, max, out, size = 1, foot = null) {
  const all = [];
  for (const g of (parts && parts.groups) || []) {
    if (g.noShadow) continue;
    for (const b of g.balls || []) if (b.c && b.r > 0) all.push(b);
  }
  all.sort((p, q) => q.r - p.r);
  const k = foot ? size : 1, f = foot || { x: 0, y: 0, z: 0 };
  for (const b of all.slice(0, max)) out.push(f.x + (b.c.x - f.x) * k, f.y + (b.c.y - f.y) * k, f.z + (b.c.z - f.z) * k, b.r * 0.92 * k);
  return out;
}

/** A bola que envolve um grupo (o centro é a média; o raio alcança a beirada da bola mais longe). */
export function groupSphere(balls) {
  const n = balls.length / 4;
  let cx = 0, cy = 0, cz = 0;
  for (let i = 0; i < balls.length; i += 4) {
    cx += balls[i] / n;
    cy += balls[i + 1] / n;
    cz += balls[i + 2] / n;
  }
  let R = 0;
  for (let i = 0; i < balls.length; i += 4) R = Math.max(R, Math.hypot(balls[i] - cx, balls[i + 1] - cy, balls[i + 2] - cz) + balls[i + 3]);
  return { cx, cy, cz, R };
}

/**
 * Quem ganha sombra pelo fogo: o herói sempre; depois quem está na tela e, por último, quem está fora dela (a sombra
 * comprida ainda aparece), os mais perto do fogo primeiro, enquanto couberem `maxSpheres` bolas e `maxGroups` grupos.
 * `groups`: [{ balls (x, y, z, r em fila), dist (cm do fogo), hero, away (fora da tela) }]. Devolve os escolhidos, na
 * ordem (quem não cabe fica de fora, sem tirar a vez de um menor que ainda caiba).
 */
export function pickShadowGroups(groups, maxSpheres, maxGroups) {
  const rank = (g) => (g.hero ? 0 : g.away ? 2 : 1);
  const order = groups.slice().sort((p, q) => rank(p) - rank(q) || p.dist - q.dist);
  const out = [];
  let k = 0;
  for (const g of order) {
    const n = g.balls.length / 4;
    if (out.length >= maxGroups) break;
    if (k + n > maxSpheres) continue;
    out.push(g);
    k += n;
  }
  return out;
}
