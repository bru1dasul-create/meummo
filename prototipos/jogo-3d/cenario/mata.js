// A mata do jogo em 3D: lê os objetos do mapa (.tmj) no pedaço pedido e planta tudo com InstancedMesh, uma chamada por
// peça. Um material só para tudo: tinta em 3 tons, contorno de folha pintado na própria folha (sem malha a mais), casco
// embutido nos troncos, vento no vértice e "janela" de pontinhos que abre a copa entre a câmera e o herói.
//   const mata = await montaMata(scene, mapa, { x0: 28, y0: 24, x1: 80, y1: 64, hora: 'tarde' });
//   a cada quadro: mata.atualiza(dt, vento, camera, heroi)   // camera e heroi (Vector3 do pé) são opcionais
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { paint } from '/comum/estilo.js';

const GLB = '/pecas/mata/mata.glb', TILE = 32;
export const NEVOA = { dia: { cor: 0x6fb3a0, perto: 20, longe: 66 }, tarde: { cor: 0x2f7d74, perto: 18, longe: 62 }, noite: { cor: 0x12303a, perto: 14, longe: 50 } };
const TINTA = { dia: 0x13202a, tarde: 0x0e1822, noite: 0x070c18 };
let biblioteca = null;
/** As peças do GLB, com a geometria já em metros. Baixa uma vez só. */
export function pecasDaMata() {
  return (biblioteca ??= new GLTFLoader().loadAsync(GLB).then((g) => {
    const out = {}; g.scene.updateMatrixWorld(true);
    g.scene.traverse((o) => { if (!o.isMesh) return; const s = o.scale.x, src = o.geometry, p = src.getAttribute('position'), a = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { a[i * 3] = p.getX(i) * s; a[i * 3 + 1] = p.getY(i) * s; a[i * 3 + 2] = p.getZ(i) * s; }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(a, 3)); geo.setAttribute('normal', src.getAttribute('normal')); geo.setAttribute('color', src.getAttribute('color')); geo.setAttribute('aDados', src.getAttribute('_dados')); geo.setAttribute('aFolha', src.getAttribute('_folha')); geo.setIndex(src.index); geo.computeBoundingBox(); geo.computeBoundingSphere();
      out[o.name] = { nome: o.name, geo, ...o.userData, alt: geo.boundingBox.max.y, tris: src.index.count / 3 }; });
    return out;
  }));
}
/** O material da mata. `arvore`: tem casco de contorno e janela (usa discard); sem ele, planta pequena (mais leve). */
export function materialDaMata(u, { arvore = false, capim = false } = {}) {
  const m = paint({ vertexColors: true, side: THREE.DoubleSide });
  m.defines = { ...(m.defines || {}), ...(arvore ? { ARVORE: 1 } : {}), ...(capim ? { CAPIM: 1 } : {}) };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 aDados; attribute vec2 aFolha; varying vec2 vFolha; varying float vMata2; uniform float uTempo, uPx, uCapimR; uniform vec3 uVento, uHeroi, uFrente; varying vec3 vMata; varying vec3 vTela; varying float vFrente, vAberta;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      float tipo = aDados.z * 127.0 / 30.0; tipo = tipo > 1.4 && tipo < 1.6 ? 5.0 : floor(tipo + 0.5); vFolha = aFolha * 2.0; vMata2 = aDados.w; vMata = vec3(aDados.x, tipo, 0.0);
      #ifdef USE_INSTANCING
        mat4 M = instanceMatrix; vec3 raiz = M[3].xyz; vec3 e2 = vec3(dot(M[0].xyz, M[0].xyz), dot(M[1].xyz, M[1].xyz), dot(M[2].xyz, M[2].xyz));
        #ifdef CAPIM
          transformed *= 1.0 - smoothstep(uCapimR - 2.5, uCapimR, distance(raiz.xz, uHeroi.xz));
        #endif
        vFrente = smoothstep(0.2, 1.0, dot(raiz.xz - uHeroi.xz, uFrente.xz)); // esta árvore está entre a câmera e o herói?
        vAberta = vFrente * (1.0 - smoothstep(4.1, 4.4, abs(dot(raiz.xz - uHeroi.xz, vec2(-uFrente.z, uFrente.x))))); // e bem na linha: abre inteira
        vec3 pw = (M * vec4(transformed, 1.0)).xyz; vMata.z = pw.y;
        // o vento: a rajada corre pelo mundo; a árvore toda inclina e cada folha treme no seu tempo
        float raj = sin(dot(pw.xz, uVento.xy) * 0.35 - uTempo * 1.3) * 0.5 + 0.5, trem = sin(uTempo * 4.2 + aDados.w * 43.0 + pw.x * 1.7);
        float forca = aDados.y * uVento.z; vec3 w = vec3(uVento.x, 0.0, uVento.y) * forca * (0.10 + 0.22 * raj) + vec3(0.03, 0.05, -0.03) * trem * forca * (0.35 + raj);
        #ifdef ARVORE
          if (tipo > 0.5 && tipo < 1.5) { vec4 mv = modelViewMatrix * vec4(pw, 1.0); w += normalize(mat3(M) * (objectNormal / e2)) * clamp(-mv.z, 3.0, 26.0) * uPx * 1.9; }
        #endif
        transformed += (transpose(mat3(M)) * w) / e2;
      #endif`)
      .replace('#include <fog_vertex>', '#include <fog_vertex>\n vTela = vec3(gl_Position.xy, gl_Position.w);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vMata; varying vec3 vTela; varying float vFrente, vAberta; varying vec2 vFolha; varying float vMata2; uniform vec3 uTinta; uniform float uTraco, uFundo; uniform vec4 uJanela; uniform vec2 uJanela2;`)
      .replace('#include <clipping_planes_fragment>', `
      #ifdef ARVORE
        if (vMata.y > 0.5 && vMata.y < 1.5 && !gl_FrontFacing) discard;
        // a janela: pontinhos de gibi que crescem perto da linha câmera-herói (e em tudo colado na câmera)
        vec2 dj = vTela.xy / vTela.z - uJanela.xy; dj.x *= uJanela2.x;
        float abre = (1.0 - smoothstep(uJanela.w * 0.6, uJanela.w, length(dj))) * max(vFrente, smoothstep(0.6, 1.6, uJanela.z - vTela.z)) * smoothstep(0.35, 1.1, vMata.z);
        abre = max(max(abre, vAberta * smoothstep(0.34, 0.4, vMata.z)), 1.0 - smoothstep(4.1, 4.5, vTela.z)) * uJanela2.y;
        if (abre > 0.01) { vec2 g = mat2(0.7071, -0.7071, 0.7071, 0.7071) * gl_FragCoord.xy / (4.2 * uTraco); if (length(fract(g) - 0.5) < abre * 0.74) discard; }
      #endif`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal); // folha não vira do avesso: a luz é da massa da copa')
      .replace('#include <opaque_fragment>', `
        float gb = length(vec2(dFdx(vMata.x), dFdy(vMata.x))) + 1e-5, lb = min(1.35 * uTraco, 0.26 / gb);
        float tb = (1.0 - smoothstep(lb * 0.55, lb * 1.15, (1.0 - abs(vMata.x)) / gb)) * step(0.3, abs(vMata.x));
        if (vMata.y > 1.5 && vMata.y < 2.5) outgoingLight = diffuseColor.rgb * 1.25; else if (vMata.y > 4.5) outgoingLight = diffuseColor.rgb * uFundo;
        #ifndef CAPIM
          if (vMata.y > 4.5) {} else if (vMata.y > 3.5) { // casca: riscos de tinta ao longo do tronco
            float nc = floor(clamp(vMata2 * 26.0, 5.0, 30.0)); vec2 cq = vec2(vFolha.x * 0.5 * nc, vFolha.y * 7.0); cq.x += 0.3 * sin(cq.y * 1.7 + floor(cq.x) * 2.0); float cx = floor(cq.x); cq.y += fract(sin(cx * 41.3) * 91.7) * 3.0; float ch = fract(sin(cx * 12.9 + floor(cq.y) * 78.2) * 437.58); vec2 cf = fract(cq) - 0.5; float cp = length(vec2(dFdx(cq.x), dFdy(cq.x)));
            float cv2 = (1.0 - smoothstep(0.2, 0.5, cp)) * step(0.35, ch); outgoingLight *= 1.0 + (ch - 0.5) * 0.22; outgoingLight = mix(outgoingLight, uTinta, 0.75 * cv2 * (1.0 - smoothstep(0.6, 1.3, abs(cf.x) / (cp * uTraco * 1.1 * (1.0 - 1.7 * abs(cf.y)) + 1e-4))));
          } else if (vMata.y > 2.5) { // folhagem: folhinhas em escama, riscadas à tinta, só enquanto dá para ver
            float gi = (vMata2 - 0.5) * 2.2; vec2 fq = mat2(cos(gi), sin(gi), -sin(gi), cos(gi)) * vFolha / vec2(0.25, 0.23); float px = length(vec2(dFdx(fq.y), dFdy(fq.y))) + length(vec2(dFdx(fq.x), dFdy(fq.x))), ve = 1.0 - smoothstep(0.26, 0.75, px);
            fq += 0.42 * sin(fq.yx * vec2(1.9, 2.3) + vMata2 * 40.0);
            float li = floor(fq.y); fq.x += 0.5 * mod(li, 2.0) + 0.35 * sin(li * 7.3); vec2 ce = vec2(floor(fq.x), li), f = fract(fq) - 0.5; float t = f.y + 0.5 - abs(f.x) * 1.25; if (t < 0.0) { ce.y -= 1.0; ce.x = floor(fq.x + 0.5) + 7.0; }
            float hs = fract(sin(dot(ce, vec2(12.99, 78.23))) * 437.58), hr = fract(hs * 7.77);
            outgoingLight *= 1.0 + ve * ((hs - 0.5) * 0.5 + (t < 0.0 ? -0.06 : 0.08)); outgoingLight = mix(outgoingLight, uTinta, ve * 0.7 * step(0.6, hr) * (1.0 - smoothstep(px * 0.55 * uTraco, px * 1.1 * uTraco, abs(t))));
          }
        #endif
        outgoingLight = mix(outgoingLight, uTinta, tb * 0.88);
        #ifdef ARVORE
          if (vMata.y > 0.5 && vMata.y < 1.5) outgoingLight = uTinta;
        #endif
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'mata' + (arvore ? 'A' : '') + (capim ? 'C' : ''); return m;
}

const sorte = (a, b = 0) => { let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const propsDe = (o) => Object.fromEntries((o.properties || []).map((p) => [p.name, p.value]));
const camada = (mapa, n) => mapa.layers.find((l) => l.name === n)?.objects || [];

/** Que chão é este ponto? Pinta a camada `chao` numa tela pequena (2 pontos por metro) e lê de volta. */
export function chaoDoMapa(mapa, x0, y0, x1, y1, esc = 2) {
  const tipos = ['nada'], w = Math.ceil((x1 - x0) * esc), h = Math.ceil((y1 - y0) * esc), cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d', { willReadFrequently: true });
  const T = (v, o) => (v / TILE - o) * esc;
  for (const o of camada(mapa, 'chao')) {
    const p = propsDe(o); let k = tipos.indexOf(o.type); if (k < 0) k = tipos.push(o.type) - 1; const cor = `rgb(${k * 6},0,0)`; if (['raiz', 'planta', 'rachadura', 'faixa-rua', 'bueiro', 'tampa', 'entulho', 'faixa'].includes(o.type)) continue; g.fillStyle = g.strokeStyle = cor; g.beginPath();
    const l = o.polygon || o.polyline; if (l) { l.forEach((q, i) => g[i ? 'lineTo' : 'moveTo'](T(o.x + q.x, x0), T(o.y + q.y, y0))); if (o.polygon) { g.closePath(); g.fill(); } else { g.lineWidth = (p.largura || 1) * esc; g.lineCap = g.lineJoin = 'round'; g.stroke(); } }
    else if (o.ellipse) { g.ellipse(T(o.x + o.width / 2, x0), T(o.y + o.height / 2, y0), (o.width / TILE / 2) * esc, (o.height / TILE / 2) * esc, 0, 0, 7); g.fill(); } else if (o.width) g.fillRect(T(o.x, x0), T(o.y, y0), (o.width / TILE) * esc, (o.height / TILE) * esc);
  }
  for (const o of camada(mapa, 'cenario')) if (['casa', 'viaduto', 'predio', 'estacao'].includes(o.type) && o.width) { g.fillStyle = 'rgb(0,0,0)'; g.fillRect(T(o.x, x0), T(o.y, y0), (o.width / TILE) * esc, (o.height / TILE) * esc); }
  const d = g.getImageData(0, 0, w, h).data; return (x, z) => { const i = Math.floor((x - x0) * esc), j = Math.floor((z - y0) * esc); return i < 0 || j < 0 || i >= w || j >= h ? 'nada' : tipos[Math.round(d[(j * w + i) * 4] / 6)] || 'nada'; };
}

const ESPECIES = { mata: ['mataA', 'mataB', 'mataC'], embauba: ['embauba'], jeriva: ['jeriva'], bananeira: ['bananeiraA', 'bananeiraB'], seca: ['seca'], xaxim: ['xaxim'], figueira: ['figueira'], sibipiruna: ['sibipiruna'], paineira: ['paineira'] };
const PLANTAS = { samambaia: ['samambaiaA', 'samambaiaB'], capim: ['capimA', 'capimB'], taboa: ['taboa'], heliconia: ['heliconia'], cogumelo: ['cogumelo'] };
/** Objeto do mapa -> lista de { peca, x, y, z, sx, sy, sz, giro }. Devolve null se este módulo não desenha o tipo. */
export function plantar(o, pecas) {
  const p = propsDe(o), id = o.id, x = o.x / TILE, z = o.y / TILE, r1 = sorte(id, 1), r2 = sorte(id, 2), giro = r1 * 6.283, um = (nome, sx, sy, extra = {}) => [{ peca: nome, x, y: 0, z, sx, sy, sz: sx, giro, id, ...extra }], pega = (l) => l[Math.floor(r2 * l.length)];
  switch (o.type) {
    case 'arvore': { const nome = pega(ESPECIES[p.especie] || ESPECIES.mata), q = pecas[nome], out = um(nome, (p.copa || q.copa) / q.copa, (p.altura || q.altura) / q.alt, nome === 'figueira' ? { giro: 0 } : {}); if (p.especie === 'mata' && r1 < 0.16) out.push({ peca: 'bromelia', x: x + 0.75, y: 0, z: z + 0.45, sx: 0.8, sy: 0.9, sz: 0.8, giro, id: id + 7 });
      if (nome === 'figueira') { const e = (p.copa || q.copa) / q.copa; [[2.3, 'bromelia', 1.3], [2.75, 'samambaiaB', 1.5], [3.3, 'samambaiaA', 1.2], [3.9, 'heliconia', 0.9], [4.4, 'samambaiaB', 1.4], [5.2, 'samambaiaA', 1.4], [5.8, 'bromelia', 1.0], [0.25, 'samambaiaB', 1.5], [0.6, 'bromelia', 1.25], [2.5, 'heliconia', 0.85]].forEach(([a, n, t], i) => out.push({ peca: n, x: x + Math.cos(a) * (3.1 + (i % 3) * 0.35) * e, y: 0, z: z + Math.sin(a) * (2.7 + (i % 2) * 0.4) * e, sx: t, sy: t, sz: t, giro: a * 7, id: id + 100 + i })); }
      return out; }
    case 'planta': { const nome = pega(PLANTAS[p.tipo] || PLANTAS.capim), q = pecas[nome], e = (p.raio || q.raio) / q.raio; return um(nome, e, e * (0.9 + 0.3 * r1)); }
    case 'arbusto': { const e = p.raio || 1; return um(pega(['arbustoA', 'arbustoB']), e, e * (0.9 + 0.35 * r1)); }
    case 'rocha': case 'pedra': { const e = p.raio || 0.5, h = p.altura || e * 1.15; return um(pega(p.altura > 0.8 ? ['rochaA'] : ['rochaA', 'rochaB']), e, h / 1.1); }
    case 'aguape': return um('aguape', (p.raio || 0.7) / 0.62, 1);
    case 'bambu': return um('bambu', (p.raio || 1) / 1.1, (p.altura || 7) / pecas.bambu.alt);
    case 'cipo': return um('cipo', 1.3, p.comprimento || 3, { y: p.base || 4 });
    case 'tronco-caido': { const w = o.width / TILE, d = o.height / TILE, dt = w >= d; return [{ peca: 'tronco', x: x + w / 2, y: 0, z: z + d / 2, sx: Math.max(w, d), sy: p.altura || 0.6, sz: Math.min(w, d) * 1.1, giro: dt ? 0 : Math.PI / 2, id }]; }
    case 'raiz': { if (p.dentro) return []; // (a de dentro da casa não aparece)
      const l = (o.polyline || []).map((q) => [x + q.x / TILE, z + q.y / TILE]), out = []; for (let i = 0; i < l.length - 1; i++) { const dx = l[i + 1][0] - l[i][0], dz = l[i + 1][1] - l[i][1], e = (p.largura || 0.3) * (1 - (0.35 * i) / l.length); out.push({ peca: i === l.length - 2 ? 'raizPonta' : 'raiz', x: l[i][0], y: -0.03, z: l[i][1], sx: e, sy: e, sz: Math.hypot(dx, dz), giro: Math.atan2(dx, dz), id }); } return out; }
    default: return null;
  }
}
export const TIPOS = ['arvore', 'planta', 'arbusto', 'rocha', 'pedra', 'aguape', 'bambu', 'cipo', 'tronco-caido', 'raiz'];

export async function montaMata(scene, mapa, { x0 = 0, y0 = 0, x1 = 48, y1 = 60, hora = 'tarde', parede = true, capim = true, janela = true, nevoa = false, fechaRua = false } = {}) {
  const pecas = await pecasDaMata(), grupo = new THREE.Group(); grupo.name = 'mata'; scene.add(grupo);
  if (nevoa) { const n = NEVOA[hora]; scene.fog = new THREE.Fog(n.cor, n.perto, n.longe); scene.background = new THREE.Color(n.cor); }
  const u = { uTempo: { value: 0 }, uVento: { value: new THREE.Vector3(0.8, 0.6, 1) }, uHeroi: { value: new THREE.Vector3() }, uCapimR: { value: 9 }, uPx: { value: 0.00115 }, uTraco: { value: 1 }, uFundo: { value: { dia: 1.7, tarde: 1.2, noite: 0.3 }[hora] }, uTinta: { value: new THREE.Color(TINTA[hora]) }, uFrente: { value: new THREE.Vector3(0, 0, 1) }, uJanela: { value: new THREE.Vector4(0, 0, 0, 0.6) }, uJanela2: { value: new THREE.Vector2(1.77, 0) } };
  const mats = { arvore: materialDaMata(u, { arvore: true }), planta: materialDaMata(u), capim: materialDaMata(u, { capim: true }) };
  // 1) os objetos do mapa
  const itens = {}, cobertos = {}, faltam = {}, sombras = [], manchas = [], M = new THREE.Matrix4(), Qn = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3(), S = new THREE.Vector3(), cor = new THREE.Color();
  const planta = (it) => {
    const q = pecas[it.peca], m = new THREE.Matrix4().compose(P.set(it.x, it.y || 0, it.z), Qn.setFromAxisAngle(Y, it.giro), S.set(it.sx, it.sy, it.sz)), bs = q.geo.boundingSphere, c = bs.center.clone().applyMatrix4(m), v = sorte(it.id, 9);
    cor.setRGB(0.88 + 0.2 * v, 0.93 + 0.13 * sorte(it.id, 5), 0.88 + 0.2 * (1 - v)); if (it.peca === 'figueira') cor.set(0xffffff);
    (itens[it.peca] ||= []).push({ m, c, r: bs.radius * Math.max(it.sx, it.sy, it.sz), cor: cor.toArray(), frente: it.frente });
    if (it.peca.startsWith('parede') || it.y) return;
    if (q.arvore || it.peca.startsWith('arbusto')) { const R = q.arvore ? q.copa * it.sx : 0.8 * it.sx, H = q.arvore ? q.alt * it.sy : 0.8 * it.sy; sombras.push({ m: new THREE.Matrix4().compose(P.set(it.x, 0, it.z), Qn.setFromAxisAngle(Y, it.giro), S.set(R * (it.peca === 'seca' ? 0.45 : 1), H, R * (it.peca === 'seca' ? 0.45 : 1))), c: new THREE.Vector3(it.x, H * 0.5, it.z) }); }
    if (!it.peca.startsWith('raiz') && it.peca !== 'aguape') { const R = it.peca === 'figueira' ? 3.4 * it.sx : q.arvore ? 0.95 * it.sx : (it.peca === 'tronco' ? 0.62 : 1.15 * (q.raio || 0.5)) * it.sx, rz = it.peca === 'tronco' ? it.sz * 0.9 : R; manchas.push({ m: new THREE.Matrix4().compose(P.set(it.x, 0.025, it.z), Qn.setFromAxisAngle(Y, it.giro), S.set(R, 1, rz)), c: new THREE.Vector3(it.x, 0, it.z), r: R }); }
  };
  for (const nome of ['cenario', 'chao']) for (const o of camada(mapa, nome)) {
    const pts = o.polyline || o.polygon, cx = (pts ? o.x + pts[0].x : o.x + (o.width || 0) / 2) / TILE, cz = (pts ? o.y + pts[0].y : o.y + (o.height || 0) / 2) / TILE; if (cx < x0 || cx > x1 || cz < y0 || cz > y1) continue;
    const l = plantar(o, pecas); if (l) { cobertos[o.type] = (cobertos[o.type] || 0) + 1; l.forEach(planta); } else if (nome === 'cenario') faltam[o.type] = (faltam[o.type] || 0) + 1;
  }
  // 2) a parede de mata em volta (não fecha rua nem casa)
  const chao = chaoDoMapa(mapa, x0 - 12, y0 - 12, x1 + 12, y1 + 12), rua = fechaRua ? /piso/ : /asfalto|calcada|praca|campinho|piso|nada|meio-fio/; // `fechaRua`: a rua acaba na mata (para um pedaço recortado do mapa)
  if (parede) { let n = 0; const por = (x, z, g) => { n++; const fx = Math.sin(g), fz = Math.cos(g), fora = x < 0 || z < 0 || x > mapa.width || z > mapa.height; for (const d of [-3, 0, 3]) if (!fora && rua.test(chao(x + fz * d, z - fx * d))) return; const e = 0.92 + 0.25 * sorte(n, 3); planta({ peca: sorte(n, 8) < 0.5 ? 'paredeA' : 'paredeB', x: x - fx * 1.4 * sorte(n, 4), z: z - fz * 1.4 * sorte(n, 4), sx: (n % 4 < 2 ? 1 : -1) < 0 ? 1.06 : 1, sy: e, sz: 1, giro: g, id: n * 31, frente: [fx, fz] }); }, passo = 6.3;
    for (let x = x0 + 1; x <= x1 + 2; x += passo) { por(x, y0 - 2.2, 0); por(x, y1 + 2.2, Math.PI); } for (let z = y0 + 2; z <= y1; z += passo) { por(x0 - 2.2, z, Math.PI / 2); por(x1 + 2.2, z, -Math.PI / 2); } }
  // 3) uma InstancedMesh por peça; a lista do que está à vista é refeita quando a câmera anda
  const grupos = Object.entries(itens).map(([nome, l]) => {
    const q = pecas[nome], me = new THREE.InstancedMesh(q.geo, q.tinta ? mats.arvore : mats.planta, l.length); me.name = nome; me.frustumCulled = false; me.receiveShadow = true; me.castShadow = false; me.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(l.length * 3), 3); me.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const longe = /^mata[ABC]$/.test(nome) ? 'mataLonge' : /^parede[AB]$/.test(nome) ? 'paredeLonge' : null; const alcance = q.arvore ? 60 : q.raio && q.raio < 0.4 ? 24 : 34; l.forEach((it, i) => { me.setMatrixAt(i, it.m); me.instanceColor.array.set(it.cor, i * 3); }); grupo.add(me); return { me, l, alcance, nome, longe };
  });
  // de longe, árvore e parede trocam por uma versão de 1/4 dos triângulos (já dentro da névoa, não se nota)
  const lod = {}; for (const nome of ['mataLonge', 'paredeLonge']) { const n = grupos.reduce((a, g) => a + (g.longe === nome ? g.l.length : 0), 0); if (!n) continue; const me = new THREE.InstancedMesh(pecas[nome].geo, mats.planta, n); me.name = nome; me.frustumCulled = false; me.receiveShadow = false; me.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3); grupo.add(me); lod[nome] = { me, n: 0 }; }
  // 4) sombra barata: um disco recortado e um tronco por árvore, só no mapa de sombra (não aparece na tela)
  const gs = new THREE.BufferGeometry(); { const p = [], ix = [], disco = (y, r, n, a0, cx = 0, cz = 0) => { const o = p.length / 3; p.push(cx, y, cz); for (let k = 0; k < n * 2; k++) { const a = a0 + (k / n) * Math.PI, q = r * ((k % 2 ? 0.84 : 1.06) + 0.07 * Math.sin(k * 2.7)); p.push(cx + Math.cos(a) * q, y, cz + Math.sin(a) * q); } for (let k = 0; k < n * 2; k++) ix.push(o, o + 1 + k, o + 1 + ((k + 1) % (n * 2))); }; disco(0.66, 1, 14, 0); disco(0.86, 0.62, 8, 0.4); const o = p.length / 3; for (const y of [0, 0.7]) for (let k = 0; k < 3; k++) p.push(Math.cos(k * 2.09) * 0.13, y, Math.sin(k * 2.09) * 0.13); for (let k = 0; k < 3; k++) { const a = o + k, b = o + ((k + 1) % 3); ix.push(a, b, b + 3, a, b + 3, a + 3); } gs.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); gs.setIndex(ix); }
  const ms = new THREE.InstancedMesh(gs, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, shadowSide: THREE.DoubleSide }), Math.max(1, sombras.length)); ms.name = 'sombra'; ms.castShadow = true; ms.frustumCulled = false; ms.count = 0; let nSombra = 0; ms.onBeforeShadow = () => { ms.count = nSombra; }; ms.onAfterShadow = () => { ms.count = 0; }; grupo.add(ms);
  // 5) mancha escura no pé (assenta a planta no chão)
  const gm = new THREE.CircleGeometry(1, 9).rotateX(-Math.PI / 2), ca = new Float32Array(gm.getAttribute('position').count * 4); for (let i = 0; i < ca.length; i += 4) ca[i + 3] = i ? 0 : 0.62; gm.setAttribute('color', new THREE.BufferAttribute(ca, 4));
  const mm = new THREE.InstancedMesh(gm, new THREE.MeshBasicMaterial({ color: 0x0b1a22, vertexColors: true, transparent: true, depthWrite: false }), Math.max(1, manchas.length)); mm.material.color.set(0xffffff); mm.name = 'mancha'; mm.frustumCulled = false; mm.renderOrder = 1; grupo.add(mm); for (let i = 0; i < ca.length; i += 4) { ca[i] = 0.004; ca[i + 1] = 0.012; ca[i + 2] = 0.02; }
  // 6) folhagem miúda em volta do herói: grade fixa no mundo, sorteada por lugar (anda com ele sem "pular")
  const NC = 420, mc = ['capimA', 'capimB', 'samambaiaA'].map((n, i) => { const me = new THREE.InstancedMesh(pecas[n].geo, mats.capim, i === 2 ? 60 : NC); me.name = 'miudo-' + n; me.frustumCulled = false; me.receiveShadow = true; me.count = 0; me.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(me.instanceMatrix.count * 3).fill(1), 3); if (capim) grupo.add(me); return me; });
  const verde = { mata: 0.62, 'mata-profunda': 0.7, grama: 0.8, terra: 0.1, trilha: 0.05, lama: 0.12 }, frustum = new THREE.Frustum(), esf = new THREE.Sphere(), PV = new THREE.Matrix4(), ult = { p: new THREE.Vector3(1e9, 0, 0), q: new THREE.Quaternion() }, v3 = new THREE.Vector3();
  let camVista = null, folga = 1.6; grupos.concat([{ me: mm }]).forEach((g) => { g.me.onBeforeRender = (r, sc, cam) => { camVista = cam; const c = r.getDrawingBufferSize(v2); u.uTraco.value = Math.max(0.75, (c.y / 720) * (c.y < 500 ? 1.25 : 1)); u.uPx.value = Math.tan((cam.fov * Math.PI) / 360) * 2 / 720 * (c.y < 500 ? 1.4 : 1); u.uJanela2.value.x = cam.aspect; }; }); const v2 = new THREE.Vector2();
  const h0 = new THREE.Vector3(), mira = new THREE.Vector3();
  function escolhe(cam, heroi) {
    PV.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); frustum.setFromProjectionMatrix(PV); const cp = cam.position; for (const k in lod) lod[k].n = 0;
    for (const g of grupos) { let n = 0; for (const it of g.l) { const d = it.c.distanceTo(cp); if (d - it.r > g.alcance) continue; if (it.frente && (cp.x - it.m.elements[12]) * it.frente[0] + (cp.z - it.m.elements[14]) * it.frente[1] < 2) continue; esf.center.copy(it.c); esf.radius = it.r + folga; if (!frustum.intersectsSphere(esf)) continue; if (g.longe && d > 30) { const f = lod[g.longe]; it.m.toArray(f.me.instanceMatrix.array, f.n * 16); f.me.instanceColor.array.set(it.cor, f.n * 3); f.n++; continue; } it.m.toArray(g.me.instanceMatrix.array, n * 16); g.me.instanceColor.array.set(it.cor, n * 3); n++; } g.me.count = n; g.me.visible = n > 0; g.me.instanceMatrix.needsUpdate = g.me.instanceColor.needsUpdate = true; }
    for (const k in lod) { const f = lod[k]; f.me.count = f.n; f.me.visible = f.n > 0; f.me.instanceMatrix.needsUpdate = f.me.instanceColor.needsUpdate = true; }
    nSombra = 0; for (const it of sombras) if (Math.hypot(it.c.x - heroi.x, it.c.z - heroi.z) < 30) it.m.toArray(ms.instanceMatrix.array, nSombra++ * 16); ms.instanceMatrix.needsUpdate = true;
    let k = 0; for (const it of manchas) { esf.center.copy(it.c); esf.radius = it.r + folga; if (it.c.distanceTo(cp) < 34 && frustum.intersectsSphere(esf)) it.m.toArray(mm.instanceMatrix.array, k++ * 16); } mm.count = k; mm.visible = k > 0; mm.instanceMatrix.needsUpdate = true;
    if (capim) { const R = u.uCapimR.value, c = 0.62, n = [0, 0, 0]; for (let i = Math.floor((heroi.x - R) / c); i <= (heroi.x + R) / c; i++) for (let j = Math.floor((heroi.z - R) / c); j <= (heroi.z + R) / c; j++) {
      const x = (i + sorte(i, j)) * c, z = (j + sorte(j, i + 99)) * c; if ((x - heroi.x) ** 2 + (z - heroi.z) ** 2 > R * R || x < x0 - 3 || x > x1 + 3 || z < y0 - 3 || z > y1 + 3) continue; const mancha = 0.55 + 0.9 * Math.sin(x * 0.55 + 1.3 * Math.sin(z * 0.4)) * Math.sin(z * 0.5 + 2); if (sorte(i + 7, j) > (verde[chao(x, z)] || 0) * mancha) continue; esf.center.set(x, 0.2, z); esf.radius = 0.6 + folga * 0.6; if (!frustum.intersectsSphere(esf)) continue;
      const s = sorte(i, j + 31), t = s < 0.05 ? 2 : s < 0.65 ? 0 : 1, me = mc[t]; if (n[t] >= me.instanceMatrix.count) continue; const e = (t === 2 ? 0.55 : 0.85) + 0.5 * sorte(i + 3, j); M.compose(P.set(x, 0, z), Qn.setFromAxisAngle(Y, s * 40), S.set(e, e, e)).toArray(me.instanceMatrix.array, n[t] * 16); n[t]++; } mc.forEach((me, t) => { me.count = n[t]; me.visible = n[t] > 0; me.instanceMatrix.needsUpdate = true; }); }
  }
  function atualiza(dt, vento = 1, camera = camVista, heroi = null) {
    u.uTempo.value += dt; u.uVento.value.z = vento; if (!camera) return; camera.updateMatrixWorld();
    if (!heroi) { camera.getWorldDirection(mira); const k = mira.y < -0.05 ? (camera.position.y - 1.1) / -mira.y : 9; heroi = h0.copy(camera.position).addScaledVector(mira, Math.min(k, 30)); heroi.y = 0; }
    u.uHeroi.value.copy(heroi); u.uFrente.value.set(camera.position.x - heroi.x, 0, camera.position.z - heroi.z).normalize(); v3.copy(heroi); v3.y += 1.0; const dep = -v3.clone().applyMatrix4(camera.matrixWorldInverse).z; v3.project(camera); u.uJanela.value.set(v3.x, v3.y, dep, (2.5 / dep) / Math.tan((camera.fov * Math.PI) / 360)); u.uJanela2.value.set(camera.aspect, janela ? 1 : 0);
    if (ult.p.distanceTo(camera.position) > 0.5 || ult.q.angleTo(camera.quaternion) > 0.03) { ult.p.copy(camera.position); ult.q.copy(camera.quaternion); escolhe(camera, heroi); }
  }
  const total = grupos.map((g) => ({ peca: g.nome, plantadas: g.l.length, triangulos: pecas[g.nome].tris })).sort((a, b) => b.plantadas * b.triangulos - a.plantadas * a.triangulos);
  return { grupo, atualiza, cobertos: Object.keys(cobertos), faltam: Object.keys(faltam), contagem: { cobertos, faltam }, total, uniforms: u, chao, nevoa: NEVOA[hora], solta() { scene.remove(grupo); grupos.forEach((g) => g.me.dispose()); Object.values(mats).forEach((m) => m.dispose()); } };
}
