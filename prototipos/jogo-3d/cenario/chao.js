// O chão da cidade: o MESMO desenho do 2.5D (tmj.js, ground.js, street.js, chao.js), pintado visto de cima e deitado no 3D.
// A rua fica 15 cm abaixo do resto (o meio-fio é volume de verdade); por cima da tinta vão a sombra de contato das casas e
// rachaduras a mais.
import * as THREE from 'three';
import * as E from '../comum/estilo.js';
import { sorteio } from './traco.js';

export const RUA = -0.15;
const LISTA = ['core/math', 'core/iso', 'core/shapes', 'world/tmj', 'world/ground', 'world/street', 'world/chao'];
let carregado = null;
function carregaPD(base) {
  return (carregado ||= (async () => { for (const f of LISTA) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = `${base}/prototipos/pindorama-25d/js/${f}.js`; s.async = false; s.onload = ok; s.onerror = no; document.head.append(s); }); const { paintFloorTopDown } = await import(`${base}/prototipos/pindorama-3d/js/chao3d.js`); return { PD: window.PD, paintFloorTopDown }; })());
}
/** A imagem já pintada (a página leva assim, para o celular não ter de pintar). Sem ela, devolve null. */
const prontas = new Map(), texturas = new Map(); // (as do chão ficam na placa: trocar a hora não manda de novo)
export const imagemPronta = async (nome) => { if (!window.CHAO_PRONTO) return null; if (!prontas.has(nome)) { const i = new Image(); i.src = new URL(`${window.CHAO_PRONTO}/${nome}.webp`, document.baseURI).href; prontas.set(nome, i.decode().then(() => i, () => null)); } return prontas.get(nome); };
const galho = (x, r, a, b, ang, l, n) => { x.moveTo(a, b); for (let i = 0; i < n; i++) { ang += (r() - 0.5) * 1.1; a += Math.cos(ang) * l; b += Math.sin(ang) * l; x.lineTo(a, b); if (r() < 0.3 && n > 3) { galho(x, r, a, b, ang + (r() < 0.5 ? 1 : -1) * (0.7 + r() * 0.6), l * 0.7, Math.floor(n * 0.5)); x.moveTo(a, b); } } };

/** A poça: beira torta com nanquim, água cinza-azulada e dois riscos do céu (como na arte aprovada). */
function poca(x, r, cx, cy, rx, ry) {
  const gota = (a, b, u, v, brilho) => {
    const n = 11, P = Array.from({ length: n }, (_, k) => { const g = (k / n) * Math.PI * 2, e = k % 2 ? 0.62 + r() * 0.2 : 0.92 + r() * 0.3; return [a + Math.cos(g) * u * e, b + Math.sin(g) * v * e]; }), meio = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    x.beginPath(); x.moveTo(...meio(P[n - 1], P[0])); P.forEach((p, k) => x.quadraticCurveTo(...p, ...meio(p, P[(k + 1) % n]))); x.closePath(); x.fillStyle = '#2c4555'; x.fill(); x.strokeStyle = '#120f1a'; x.lineWidth = 0.05; x.stroke(); if (!brilho) return;
    x.save(); x.clip(); x.lineCap = 'round'; for (const [p, q, l, w, c] of [[-0.3, -0.42, 0.42, 0.035, '#8fb4c4'], [0.05, -0.18, 0.3, 0.028, '#7196a8'], [0.2, 0.38, 0.5, 0.05, '#1d3140']]) { x.strokeStyle = c; x.lineWidth = w; x.beginPath(); x.moveTo(a + u * (p - l / 2), b + v * q); x.lineTo(a + u * (p + l / 2), b + v * q); x.stroke(); } x.restore();
  };
  gota(cx, cy, rx, ry, true); gota(cx + rx * 1.15, cy + ry * 0.75, rx * 0.24, ry * 0.34, false);
}

export async function montaChao(mapa, objs, { x0, y0, x1, y1, repo, pxPorMetro = 39, lado = 1024, desgaste, U, pinta = true }) {
  // o pintor do 2.5D só entra se a imagem pronta deste pedaço não vier junto (window.CHAO_PRONTO = pasta das imagens)
  let PD, paintFloorTopDown, map; const pintor = async () => { if (PD) return; ({ PD, paintFloorTopDown } = await carregaPD(repo)); map = PD.tmj.toMap(mapa);
    // as raízes e o pé das árvores são da mata 3D; o piso de dentro é da casa 3D
    map.trees = []; map.shapes = map.shapes.filter((s) => !['raiz', 'piso', 'degrau', 'remendo', 'poca'].includes(s.type)); };
  const grupo = new THREE.Group(), passo = Math.floor(lado / pxPorMetro), ruas = objs.filter((o) => o.tipo === 'asfalto' && !o.pts); let bytes = 0;
  const naRua = (x, z) => ruas.some((r) => x > r.x && x < r.x + r.w && z > r.y && z < r.y + r.h);
  const cortes = (a, b, vs) => [...new Set([a, b, ...vs.filter((v) => v > a && v < b)])].sort((p, q) => p - q);
  if (pinta) for (let zy = y0; zy < y1; zy += passo) for (let zx = x0; zx < x1; zx += passo) {
    const R = { x0: zx, y0: zy, x1: Math.min(x1, zx + passo), y1: Math.min(y1, zy + passo) }, s = pxPorMetro, nome = `chao-${zx}-${zy}`;
    let t = texturas.get(nome); if (!t) { let c = await imagemPronta(nome); if (!c) { await pintor();
    c = paintFloorTopDown(PD, map, [], { x0: R.x0 * 100, y0: R.y0 * 100, x1: R.x1 * 100, y1: R.y1 * 100 }, s / 100, 2); const x = c.getContext('2d');
    x.setTransform(s, 0, 0, s, -R.x0 * s, -R.y0 * s);
    // asfalto mais frio e escuro, com rachadura riscada a nanquim (a referência)
    x.save(); x.beginPath(); for (const r of ruas) x.rect(r.x, r.y, r.w, r.h); x.clip();
    x.globalCompositeOperation = 'multiply'; x.fillStyle = '#b9c6f0'; x.fillRect(R.x0, R.y0, R.x1 - R.x0, R.y1 - R.y0); x.globalCompositeOperation = 'source-over';
    x.lineJoin = x.lineCap = 'round'; ruas.forEach((r, k) => { const q = sorteio(r.x * 3 + k), n = Math.round((r.w * r.h) / 4.5); for (let i = 0; i < n; i++) { const a = r.x + q() * r.w, b = r.y + q() * r.h, g = q() * 6.3, seed = q(); x.beginPath(); galho(x, sorteio(seed), a, b, g, 0.3, 4 + Math.floor(seed * 7)); x.lineWidth = i % 3 ? 0.02 : 0.036; x.strokeStyle = '#120f1a'; x.stroke(); } });
    for (const o of objs) if (o.tipo === 'poca') poca(x, sorteio(o.x + o.y), o.x + o.w / 2, o.y + o.h / 2 - (naRua(o.x + o.w / 2, o.y + o.h / 2 + 1.2) ? 0 : 1.5), Math.max(0.8, o.w * 0.48), Math.max(0.42, o.h * 0.6)); x.restore();
    // a pedra portuguesa: mais cinza e gasta que a do 2.5D (o sol do 3D já clareia), com trincas e musgo na junta
    for (const o of objs) if (o.tipo === 'praca' && o.w) { x.save(); x.beginPath(); x.rect(o.x, o.y, o.w, o.h); x.clip(); x.globalCompositeOperation = 'multiply'; x.fillStyle = '#cdc6c4'; x.fillRect(o.x, o.y, o.w, o.h); x.globalCompositeOperation = 'source-over'; x.lineJoin = x.lineCap = 'round'; const q = sorteio(o.x + o.y); for (let i = 0; i < (o.w * o.h) / 9; i++) { x.beginPath(); galho(x, q, o.x + q() * o.w, o.y + q() * o.h, q() * 6.3, 0.26, 4 + Math.floor(q() * 6)); x.lineWidth = 0.04; x.strokeStyle = '#4a4438'; x.stroke(); } x.restore(); }
    // sombra de contato: a base das casas, muros e móveis assenta no chão
    for (const o of objs) { if (!['casa', 'muro', 'banco', 'pilar', 'balcao', 'carro'].includes(o.tipo) || !o.w) continue; if (o.x > R.x1 + 2 || o.x + o.w < R.x0 - 2 || o.y > R.y1 + 2 || o.y + o.h < R.y0 - 2) continue; const g = o.tipo === 'casa' ? 0.75 : 0.25; x.save(); x.shadowColor = 'rgba(18,10,34,0.85)'; x.shadowBlur = g * s * 1.6; x.fillStyle = 'rgba(18,10,34,1)'; x.fillRect(o.x, o.y, o.w, o.h); x.restore(); if (o.tipo === 'casa') { x.fillStyle = '#5b4148'; x.fillRect(o.x, o.y, o.w, o.h); x.strokeStyle = '#2a1c26'; x.lineWidth = 0.035; x.beginPath(); for (let b = o.y + 0.3, k = 0; b < o.y + o.h; b += 0.3, k++) { x.moveTo(o.x, b); x.lineTo(o.x + o.w, b); for (let a = o.x + (k % 2 ? 0.5 : 1.3); a < o.x + o.w; a += 1.7) { x.moveTo(a, b); x.lineTo(a, b - 0.3); } } x.stroke(); } }
    window.assar?.(nome, c); }
    t = new THREE.Texture(c); t.needsUpdate = true; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; texturas.set(nome, t); }
    bytes += t.image.width * t.image.height * 4 * 1.333;
    const P = [], UV = [], N = [], I = [], X = cortes(R.x0, R.x1, ruas.flatMap((r) => [r.x, r.x + r.w])), Z = cortes(R.y0, R.y1, ruas.flatMap((r) => [r.y, r.y + r.h]));
    for (let i = 0; i < X.length - 1; i++) for (let j = 0; j < Z.length - 1; j++) { const a = X[i], b = X[i + 1], d = Z[j], e = Z[j + 1], h = naRua((a + b) / 2, (d + e) / 2) ? RUA : 0, q = P.length / 3; P.push(a, h, e, b, h, e, b, h, d, a, h, d); for (const [u, v] of [[a, e], [b, e], [b, d], [a, d]]) { UV.push((u - R.x0) / (R.x1 - R.x0), 1 - (v - R.y0) / (R.y1 - R.y0)); N.push(0, 1, 0); } I.push(q, q + 1, q + 2, q, q + 2, q + 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setIndex(I);
    const m = E.paint({ map: t });
    m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, { uDesgaste: { value: desgaste } }); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vPe;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPe = position;'); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vPe; uniform sampler2D uDesgaste;').replace('#include <map_fragment>', '#include <map_fragment>\nvec4 dg = texture2D(uDesgaste, vPe.xz * 0.31), dm = texture2D(uDesgaste, vPe.zx * 1.1); diffuseColor.rgb *= (0.80 + 0.22 * dg.r + 0.22 * dm.g) * (0.90 + 0.20 * texture2D(uDesgaste, vPe.xz * 4.3).g);'); };
    m.customProgramCacheKey = () => 'chao'; const malha = new THREE.Mesh(g, m); malha.receiveShadow = true; malha.name = 'chao'; grupo.add(malha);
  }
  return { grupo, naRua, bytes };
}
