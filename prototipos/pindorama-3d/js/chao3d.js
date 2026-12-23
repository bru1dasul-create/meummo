// O chão da Toca em 3D (teste 3D, etapa 2; [arte], 22/12): o MESMO desenho do chão do 2.5D (ground.js e chao.js, do
// [mundo]), pintado visto de cima numa textura e deitado no chão do 3D.
//
// O pintor do 2.5D (PD.Ground._paintShapes) pinta em cm do chão depois de aplicar a projeção da câmera (groundMatrix).
// Se a tela já estiver com a matriz "de cima" vezes o contrário dessa projeção (A·G⁻¹), as duas se desfazem e sobra só
// a de cima: o chão sai visto de cima, idêntico (conferido no 22/12: diferença média de 0,12 em 255 contra o 2.5D na
// mesma tela). A tinta e as marcas do chão são presas ao ponto (0, 0) do mapa, então pedaços pintados à parte emendam.
// Câmera e chão novos: a câmera da view tem o giro do 3D (o pintor sairia torto); o construtor do chão só guarda campos.
import * as THREE from 'three';

const K = Math.SQRT1_2;

/**
 * Pinta o chão do 2.5D visto de cima no retângulo `R` (cm do jogo: { x0, y0, x1, y1 }) a `s` px por cm. `props`: os
 * objetos que pintam a sombra do sol no chão (world.props) ou [] (o chão limpo); `dpr` só muda o macio dessas sombras.
 * A linha de cima da tela é o y0 (o norte).
 */
export function paintFloorTopDown(PD, map, props, R, s, dpr = 2) {
  const cam = new PD.IsoCamera(); // (sem o giro)
  cam.zoom = 1;
  cam.dpr = dpr;
  const ground = new PD.Ground(cam, map, props);
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round((R.x1 - R.x0) * s));
  c.height = Math.max(1, Math.round((R.y1 - R.y0) * s));
  const ctx = c.getContext('2d');
  const z = cam.zoom, sp = cam.sinP;
  ctx.setTransform((s * K) / z, (-s * K) / z, (s * K) / (z * sp), (s * K) / (z * sp), -s * R.x0, -s * R.y0);
  // o retângulo da tela iso que cobre R (o pintor só pula o que cai fora dele)
  const view = { x: (R.x0 - R.y1) * K * z, y: (R.x0 + R.y0) * K * sp * z };
  view.w = (R.x1 - R.y0) * K * z - view.x;
  view.h = (R.x1 + R.y1) * K * sp * z - view.y;
  ground._paintShapes(ctx, view);
  return c;
}

/**
 * O chão de R pintado aos poucos (para não travar o jogo ao entrar no mapa): os pedaços (como em `floorTiles`) com a
 * tela em branco e uma lista de tarefas, cada uma pintando um bloco de `block` px de um pedaço. A tarefa que termina um
 * pedaço marca a textura para subir e a devolve (quem chama sobe depois: renderer.initTexture). O bloco de 256 px custa
 * uns 1 a 2 ms aqui (o de 512 levava de 5 a 15 ms: medido no 23/12).
 */
export function floorTilesLazy(PD, map, props, R, s, maxPx, material, dpr = 2, block = 256) {
  const group = new THREE.Group();
  const jobs = [];
  const step = Math.floor(maxPx / s);
  for (let y0 = R.y0; y0 < R.y1; y0 += step) {
    for (let x0 = R.x0; x0 < R.x1; x0 += step) {
      const r = { x0, y0, x1: Math.min(R.x1, x0 + step), y1: Math.min(R.y1, y0 + step) };
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round((r.x1 - r.x0) * s));
      c.height = Math.max(1, Math.round((r.y1 - r.y0) * s));
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      tex.generateMipmaps = true;
      tex.needsUpdate = false;
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(r.x1 - r.x0, r.y1 - r.y0), material(tex));
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set((r.x0 + r.x1) / 2, 0, (r.y0 + r.y1) / 2);
      mesh.userData.rect = r;
      group.add(mesh);
      const paint = blockPainter(PD, map, props, r, s, dpr, c);
      const blocks = [];
      for (let by = 0; by < c.height; by += block) for (let bx = 0; bx < c.width; bx += block) blocks.push([bx, by, Math.min(block, c.width - bx), Math.min(block, c.height - by)]);
      blocks.forEach((b, i) =>
        jobs.push(() => {
          paint(b);
          if (i < blocks.length - 1) return null;
          tex.needsUpdate = true;
          return tex;
        }),
      );
    }
  }
  return { group, jobs };
}

/** Quem pinta os blocos de um pedaço `r` na tela `c` (o mesmo pintor e a mesma conta de `paintFloorTopDown`). */
function blockPainter(PD, map, props, r, s, dpr, c) {
  const cam = new PD.IsoCamera(); // (sem o giro)
  cam.zoom = 1;
  cam.dpr = dpr;
  const ground = new PD.Ground(cam, map, props);
  const ctx = c.getContext('2d');
  const z = cam.zoom, sp = cam.sinP;
  return ([bx, by, bw, bh]) => {
    // o retângulo do chão deste bloco e o pedaço da tela iso que o cobre (o pintor só pinta o que cai nele)
    const B = { x0: r.x0 + bx / s, y0: r.y0 + by / s, x1: r.x0 + (bx + bw) / s, y1: r.y0 + (by + bh) / s };
    const view = { x: (B.x0 - B.y1) * K * z, y: (B.x0 + B.y0) * K * sp * z };
    view.w = (B.x1 - B.y0) * K * z - view.x;
    view.h = (B.x1 + B.y1) * K * sp * z - view.y;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.beginPath();
    ctx.rect(bx, by, bw, bh);
    ctx.clip();
    ctx.setTransform((s * K) / z, (-s * K) / z, (s * K) / (z * sp), (s * K) / (z * sp), -s * r.x0, -s * r.y0);
    ground._paintShapes(ctx, view);
    ctx.restore();
  };
}

/**
 * A máscara das sombras do sol no retângulo `R` (cm), a `s` px por cm: branco, com a sombra de cada objeto em pé
 * (`props`, os do world, que desenham a sombra em cm do chão) na cor com que o 2.5D escurece o chão multiplicando
 * (SHADE_RGB, ground.js). O 3D aplica à parte para ela sumir perto do fogo.
 */
export const SHADE_RGB = 'rgb(150, 162, 188)';
export function paintSunMask(props, R, s) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round((R.x1 - R.x0) * s));
  c.height = Math.max(1, Math.round((R.y1 - R.y0) * s));
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, c.width, c.height);
  const shade = new Path2D();
  const reach = 1200; // (a mesma folga do 2.5D: uma sombra comprida cai longe do pé)
  let any = false;
  for (const p of props) {
    const f = p.fp;
    if (!p.shadow || !f || f.x1 < R.x0 - reach || f.x0 > R.x1 + reach || f.y1 < R.y0 - reach || f.y0 > R.y1 + reach) continue;
    p.shadow(shade);
    any = true;
  }
  if (any) {
    ctx.setTransform(s, 0, 0, s, -s * R.x0, -s * R.y0);
    ctx.fillStyle = SHADE_RGB;
    ctx.fill(shade);
  }
  return c;
}

/**
 * Os pedaços do chão de R (cada um no máximo `maxPx` px de lado, o que todo WebGL2 aceita), já em textura e deitados no
 * lugar: um THREE.Group com um plano por pedaço. `material(tex)` dá o material de cada pedaço.
 */
export function floorTiles(PD, map, props, R, s, maxPx, material, dpr = 2) {
  const group = new THREE.Group();
  const step = Math.floor(maxPx / s);
  for (let y0 = R.y0; y0 < R.y1; y0 += step) {
    for (let x0 = R.x0; x0 < R.x1; x0 += step) {
      const r = { x0, y0, x1: Math.min(R.x1, x0 + step), y1: Math.min(R.y1, y0 + step) };
      const tex = new THREE.CanvasTexture(paintFloorTopDown(PD, map, props, r, s, dpr));
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      tex.generateMipmaps = true;
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(r.x1 - r.x0, r.y1 - r.y0), material(tex));
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set((r.x0 + r.x1) / 2, 0, (r.y0 + r.y1) / 2);
      mesh.userData.rect = r;
      group.add(mesh);
    }
  }
  return group;
}
