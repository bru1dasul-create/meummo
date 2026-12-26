// O casco 3D rápido (teste 3D, etapa 3, desempenho; [arte], 26/12): o casco convexo de uma nuvem de pontos, para os
// volumes da Cuca (bicho3d.js, buildShape). Dá os MESMOS triângulos, na mesma ordem, que o ConvexHull do three (MIT; o
// quickhull3d de Mauricio Poppe), umas 5 vezes mais rápido e sem deixar lixo: o three cria um objeto por ponto, aresta e
// face; aqui tudo mora em 3 arrays reaproveitados, e só o resultado é novo.
//
// O caminho: começa num tetraedro de 4 pontos bem afastados, e cada face guarda a lista dos pontos do lado de fora dela.
// Uma face de cada vez, o ponto mais longe dela entra no casco: as faces que ele vê somem, e cada aresta da borda do
// buraco ganha uma face nova, com a ponta nele. Acaba quando ninguém está de fora.
//
// CUIDADO ao mexer: as contas e a ordem delas são as do three, somas incluídas. Nas faces planas (as tampas da saia são
// anéis de 18 e 14 pontos) quem decide as diagonais é o arredondamento, e outra diagonal muda o desenho: o puxão do
// caldeirão (bicho3d.js, pullInside) mexe ponto a ponto, e com outras diagonais o queixo aparecia por cima do focinho.

/** Quantos pontos cabem numa nuvem (o vestido, a maior da Cuca, tem 192) e quantas faces ela pode abrir. */
export const HULL_MAX = 2048;
const CAP = HULL_MAX;
const FACES = 16384;
/** Nuvem mais fina que esta fração do comprimento dela é chata: não tem casco. */
const FLAT = 1e-6;
/** A reserva (`load`): quanto um ponto encolhe, e quanto está fora quem está fora de verdade. */
const SHRINK = 1e-9;
const FIRM = 2.5 * SHRINK;

/**
 * Os decimais: as folgas (a vaga 0), os pontos (de 1 a n; o 0 é "nenhum") a partir de 4i — x, y, z e um fator, 1 menos na
 * reserva —, a caixa da nuvem (o meio e 1 / tamanho) e o plano da face h, a partir de H + h (a normal e a altura).
 */
const BOX = CAP * 4 + 4;
const H = BOX + 4;
const F = new Float64Array(H + FACES * 4);
/** As folgas: fora de uma face; fora sem dúvida; a menor área (ao quadrado); rente a uma face. */
const OUT = 0;
const SURE = 1;
const AREA = 2;
const FLUSH = 3;
/**
 * As faces, de 4 em 4 (h = 4, 8...), na ordem em que nascem. E[h + k]: a aresta que chega no ponto k da face — de onde ela
 * sai << 16 | a gêmea dela, na face vizinha. E[h + 3]: o 1º ponto da lista dela, ou DEAD (sumiu).
 */
const E = new Int32Array(FACES * 4);
const LOW = 0xffff;
const DEAD = 1 << 16;
/** As filas, uma depois da outra: o seguinte de cada ponto na lista dele; os soltos (a face deles sumiu); em que ponto a
 * borda passou; as faces com lista, por ordem de chegada; e as arestas por conferir. */
const NEXT = 0;
const LOOSE = CAP + 1;
const RIM = LOOSE + CAP + 1;
const QUEUE = RIM + CAP + 1;
const STACK = QUEUE + FACES;
const S = new Uint16Array(STACK + CAP * 4);
let queued = 0;

/** O plano da face h (os pontos a, b, c, no sentido contrário ao do relógio para quem olha de fora). Falso: fina demais. */
function plane(h, a, b, c) {
  const pa = a << 2, pb = b << 2, pc = c << 2;
  const ax = F[pa], ay = F[pa + 1], az = F[pa + 2];
  const bx = F[pb], by = F[pb + 1], bz = F[pb + 2];
  const cx = F[pc], cy = F[pc + 1], cz = F[pc + 2];
  const ux = bx - ax, uy = by - ay, uz = bz - az;
  const vx = cx - ax, vy = cy - ay, vz = cz - az;
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const l2 = nx * nx + ny * ny + nz * nz, s = 1 / Math.sqrt(l2), t = 1 / 3;
  const x = nx * s, y = ny * s, z = nz * s;
  F[H + h] = x;
  F[H + h + 1] = y;
  F[H + h + 2] = z;
  F[H + h + 3] = x * ((cx + ax + bx) * t) + y * ((cy + ay + by) * t) + z * ((cz + az + bz) * t);
  return l2 > F[AREA];
}

/** Os `m` soltos nas listas das faces novas (de `first` a `nf`): cada um na 1ª que o vê sem dúvida, ou na mais longe. */
function share(m, first, nf) {
  const out = F[OUT], sure = F[SURE];
  for (let i = 0; i < m; i++) {
    const q = S[LOOSE + i], r = q << 2, x = F[r], y = F[r + 1], z = F[r + 2];
    let best = out, f = 0;
    for (let h = first; h < nf; h += 4) {
      const d = F[H + h] * x + F[H + h + 1] * y + F[H + h + 2] * z - F[H + h + 3];
      if (d > best) {
        best = d;
        f = h;
        if (d > sure) break;
      }
    }
    // (ninguém o vê: está dentro do casco, e sai da conta)
    if (f === 0) continue;
    const head = E[f + 3];
    if (head === 0) S[QUEUE + queued++] = f;
    S[NEXT + q] = head;
    E[f + 3] = q;
  }
}

/**
 * Copia a nuvem. Na reserva (`by` > 0), com tamanho 1 em volta do meio e um tiquinho encolhida, tanto mais quanto mais
 * longe dele: a face plana vira uma calota bem rasa, e os testes que o arredondamento decidia passam a ter resposta.
 */
function load(X, n, by) {
  const on = by > 0, s = on ? F[BOX + 3] : 1;
  const mx = on ? F[BOX] : 0, my = on ? F[BOX + 1] : 0, mz = on ? F[BOX + 2] : 0;
  for (let j = 0, r = 4; j < n * 3; j += 3, r += 4) {
    const x = (X[j] - mx) * s, y = (X[j + 1] - my) * s, z = (X[j + 2] - mz) * s;
    const l = by * (x * x + y * y + z * z), k = 1 - l;
    F[r] = x * k;
    F[r + 1] = y * k;
    F[r + 2] = z * k;
    // (no empate do mais longe ganha quem está mais longe do meio: esse é bico de verdade)
    F[r + 3] = 1 + 2 * l;
  }
}

/** O tetraedro do começo, e a lista de cada face dele. Falso: nuvem chata, ou com número inválido. */
function start(n, spare) {
  // os dois primeiros: as pontas do lado mais comprido
  let v0 = 0, v1 = 0, size = 0, reach = 0, sum = 0;
  for (let k = 0; k < 3; k++) {
    let lo = Infinity, hi = -Infinity, a = 1, b = 1;
    for (let i = 1, r = 4; i <= n; i++, r += 4) {
      const x = F[r + k] * F[r + 3];
      sum += x;
      if (x < lo) {
        lo = x;
        a = i;
      }
      if (x > hi) {
        hi = x;
        b = i;
      }
    }
    if (!spare) F[BOX + k] = (lo + hi) / 2;
    reach += Math.max(Math.abs(lo), Math.abs(hi));
    if (hi - lo > size) {
      size = hi - lo;
      v0 = a;
      v1 = b;
    }
  }
  // (um número inválido em qualquer ponto aparece na soma)
  if (!(size > 0) || !(Math.abs(sum) < Infinity)) return false;
  if (!spare) F[BOX + 3] = 1 / size;
  const tol = 3 * Number.EPSILON * reach;
  F[OUT] = spare ? FIRM : tol;
  F[SURE] = spare ? FIRM : 1000 * tol;
  F[AREA] = spare ? 0 : (1e-8 * size * size) ** 2;
  F[FLUSH] = spare ? 1 : -1000 * tol;
  // o 3º: o mais longe do segmento deles
  const ax = F[v0 * 4], ay = F[v0 * 4 + 1], az = F[v0 * 4 + 2];
  const bx = F[v1 * 4], by = F[v1 * 4 + 1], bz = F[v1 * 4 + 2];
  const ex = bx - ax, ey = by - ay, ez = bz - az, e2 = ex * ex + ey * ey + ez * ez;
  let v2 = 0, far = (FLAT * size) ** 2;
  for (let i = 1, r = 4; i <= n; i++, r += 4) {
    const k = F[r + 3], x = F[r] * k, y = F[r + 1] * k, z = F[r + 2] * k;
    let t = (ex * (x - ax) + ey * (y - ay) + ez * (z - az)) / e2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const dx = ex * t + ax - x, dy = ey * t + ay - y, dz = ez * t + az - z;
    const d = dx * dx + dy * dy + dz * dz;
    if (d > far) {
      far = d;
      v2 = i;
    }
  }
  if (v2 === 0) return false;
  // o 4º: o mais longe do plano dos três
  const ux = F[v2 * 4] - bx, uy = F[v2 * 4 + 1] - by, uz = F[v2 * 4 + 2] - bz;
  const wx = ax - bx, wy = ay - by, wz = az - bz;
  let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
  const l = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
  nx *= l;
  ny *= l;
  nz *= l;
  const c0 = -(ax * nx + ay * ny + az * nz);
  let d = 0, up = false;
  far = FLAT * size;
  for (let i = 1, r = 4; i <= n; i++, r += 4) {
    const g = (nx * F[r] + ny * F[r + 1] + nz * F[r + 2]) * F[r + 3] + c0;
    if (Math.abs(g) > far) {
      far = Math.abs(g);
      up = g > 0;
      d = i;
    }
  }
  if (d === 0) return false;
  // as 4 faces, na ordem do three: abc, e as três da ponta d
  const a = v0, b = up ? v2 : v1, c = up ? v1 : v2, P = up ? 16 : 8, Q = up ? 8 : 16;
  plane(4, a, b, c);
  plane(P, d, b, a);
  plane(12, d, c, b);
  plane(Q, d, a, c);
  E[4] = (c << 16) | (Q + 2);
  E[5] = (a << 16) | (P + 2);
  E[6] = (b << 16) | 14;
  E[P] = (a << 16) | (Q + 1);
  E[P + 1] = (d << 16) | 12;
  E[P + 2] = (b << 16) | 5;
  E[12] = (b << 16) | (P + 1);
  E[13] = (d << 16) | Q;
  E[14] = (c << 16) | 6;
  E[Q] = (c << 16) | 13;
  E[Q + 1] = (d << 16) | P;
  E[Q + 2] = (a << 16) | 4;
  E[7] = E[11] = E[15] = E[19] = 0;
  let m = 0;
  for (let i = 1; i <= n; i++) if (i !== a && i !== b && i !== c && i !== d) S[LOOSE + m++] = i;
  // (aqui, sempre na mais longe das 4)
  const sure = F[SURE];
  queued = 0;
  F[SURE] = Infinity;
  share(m, 4, 20);
  F[SURE] = sure;
  return true;
}

/** Põe no casco, face por face, o ponto mais longe dela. Devolve o fim das faces, ou 0: a nuvem é da reserva. */
function grow(n, spare) {
  const see = spare ? 1e-14 : F[OUT], flush = F[FLUSH];
  let nf = 20;
  for (let v = 1; v <= n; v++) S[RIM + v] = 0;
  for (let at = 0; at < queued; at++) {
    const root = S[QUEUE + at];
    let q = E[root + 3];
    if (q === DEAD) continue;
    // o mais longe (p) entra; os outros da lista ficam soltos
    const nx = F[H + root], ny = F[H + root + 1], nz = F[H + root + 2], c = F[H + root + 3];
    let p = 0, far = 0, m = 0, w = 0;
    for (; q !== 0; q = S[NEXT + q]) {
      const r = q << 2, d = (nx * F[r] + ny * F[r + 1] + nz * F[r + 2]) * F[r + 3] - c;
      if (d > far) {
        far = d;
        p = q;
        w = m;
      }
      S[LOOSE + m++] = q;
    }
    for (m--; w < m; w++) S[LOOSE + w] = S[LOOSE + w + 1];
    const px = F[p << 2], py = F[(p << 2) + 1], pz = F[(p << 2) + 2], first = nf;
    // as faces que p vê somem, de vizinha em vizinha; onde ele deixa de ver, é a borda
    E[root + 3] = DEAD;
    S[STACK] = root + 2;
    S[STACK + 1] = root + 1;
    S[STACK + 2] = root;
    let sp = 3, v0 = 0, last = 0;
    while (sp > 0) {
      const e = E[S[STACK + --sp]], t = e & LOW, g = t & 0xfffc;
      q = E[g + 3];
      if (q === DEAD) continue;
      const d = F[H + g] * px + F[H + g + 1] * py + F[H + g + 2] * pz - F[H + g + 3];
      if (d > see) {
        for (; q !== 0; q = S[NEXT + q]) S[LOOSE + m++] = q;
        E[g + 3] = DEAD;
        const k = t & 3;
        S[STACK + sp] = k === 0 ? t + 2 : t - 1;
        S[STACK + sp + 1] = k === 2 ? g : t + 1;
        sp += 2;
        continue;
      }
      // a aresta da borda, de v a u, ganha a face nova p, v, u
      const v = e >>> 16, u = E[t] >>> 16, h = nf;
      if (h === first) v0 = v;
      // (a borda é uma volta só, sem passar duas vezes num ponto; a face nova não é fina demais, nem dobrada sobre a
      // vizinha. Nas nuvens da Cuca é sempre assim; com pontos quase repetidos não, e aí o casco sairia furado)
      if ((h !== first && v !== last) || S[RIM + v] === p || h > FACES * 4 - 8 || !plane(h, p, v, u)) return 0;
      if (d > flush && !(F[H + h] * F[H + g] + F[H + h + 1] * F[H + g + 1] + F[H + h + 2] * F[H + g + 2] > 0)) return 0;
      S[RIM + v] = p;
      last = u;
      E[h] = (u << 16) | (h + 5);
      E[h + 1] = (p << 16) | (h - 4);
      E[h + 2] = (v << 16) | t;
      E[h + 3] = 0;
      E[t] = (u << 16) | (h + 2);
      nf += 4;
    }
    if (nf - first < 12 || last !== v0) return 0;
    E[first + 1] = (p << 16) | (nf - 4);
    E[nf - 4] = (v0 << 16) | (first + 1);
    share(m, first, nf);
  }
  return nf;
}

/** (na reserva) Todo ponto está dentro de toda face? Menos das lascas: o plano delas é só arredondamento. */
function holds(n, nf) {
  F[AREA] = 1e-12;
  for (let h = 4; h < nf; h += 4) {
    if (E[h + 3] === DEAD || !plane(h, E[h + 1] >>> 16, E[h + 2] >>> 16, E[h] >>> 16)) continue;
    const x = F[H + h], y = F[H + h + 1], z = F[H + h + 2], c = F[H + h + 3] + 1e-7;
    for (let i = 1, r = 4; i <= n; i++, r += 4) if (x * F[r] + y * F[r + 1] + z * F[r + 2] > c) return false;
  }
  return true;
}

/**
 * O casco dos `n` primeiros pontos de `X` (x, y, z em fila): { tri, used }, ou null se a nuvem é achatada, alinhada, tem
 * menos de 4 pontos distintos, algum número inválido ou mais de 1024 pontos. `tri`: os triângulos, virados para fora (no
 * sentido contrário ao do relógio para quem olha de fora); `used`: os pontos usados, em ordem crescente, sem repetir.
 */
export function hullTris(X, n) {
  if (!(n >= 4) || n > CAP) return null;
  // (a 1ª tentativa é a do three; as outras, a reserva, cada vez com outro encolhimento)
  let nf = 0;
  for (let k = 0; k < 5 && nf === 0; k++) {
    load(X, n, SHRINK * k);
    if (!start(n, k > 0)) return null;
    nf = grow(n, k > 0);
    if (k > 0 && nf > 0 && !holds(n, nf)) nf = 0;
  }
  if (nf === 0) return null;
  let nt = 0;
  for (let h = 4; h < nf; h += 4) if (E[h + 3] !== DEAD) nt++;
  // (num casco fechado, os pontos são a metade dos triângulos mais 2; os dois arrays dividem uma memória só)
  const out = new ArrayBuffer(nt * 7 + 4), tri = new Uint16Array(out, 0, nt * 3), used = new Uint16Array(out, nt * 6);
  for (let v = 1; v <= n; v++) S[NEXT + v] = 0;
  let i = 0;
  for (let h = 4; h < nf; h += 4) {
    if (E[h + 3] === DEAD) continue;
    for (let k = 1; k < 4; k++) {
      const v = E[h + (k % 3)] >>> 16;
      tri[i++] = v - 1;
      S[NEXT + v] = 1;
    }
  }
  i = 0;
  for (let v = 1; v <= n; v++) if (S[NEXT + v] === 1) used[i++] = v - 1;
  return { tri, used };
}
