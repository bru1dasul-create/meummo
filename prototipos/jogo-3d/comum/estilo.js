// O estilo do rascunho: "quadrinho em 3D". Tinta em 3 tons (MeshToonMaterial), contorno escuro por casco invertido, sol
// com sombra e ambiente azulado (a sombra fica fria, nunca preta). Serve para boneco (com esqueleto), peça parada e
// peça repetida (InstancedMesh).
import * as THREE from 'three';

let ramp = null;
/** Os tons da tinta: sombra, meio e luz, com passagem curta (sem serrilhar). */
export function tones() {
  if (ramp) return ramp;
  const n = 64, data = new Uint8Array(n * 4);
  const step = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (let i = 0; i < n; i++) {
    const x = i / (n - 1); // 0 = de costas para o sol, 0,5 = de lado, 1 = de frente
    const v = 0.0 + 0.62 * step(0.47, 0.53, x) + 0.38 * step(0.74, 0.8, x);
    data.set([v * 255, v * 255, v * 255, 255], i * 4);
  }
  ramp = new THREE.DataTexture(data, n, 1);
  ramp.minFilter = ramp.magFilter = THREE.LinearFilter; ramp.needsUpdate = true;
  return ramp;
}
/** A tinta de uma peça: `map` (textura), cores por vértice ou uma cor só. */
export function paint({ map = null, vertexColors = false, color = 0xffffff, side = THREE.FrontSide, alphaTest = 0, emissive = 0x000000, emissiveMap = null } = {}) {
  return new THREE.MeshToonMaterial({ map, vertexColors, color, side, alphaTest, emissive, emissiveMap, gradientMap: tones() });
}
/** Normal média por posição (o contorno não abre nas quinas). Vai no atributo `aSmooth`. */
export function smoothNormals(geometry) {
  if (geometry.getAttribute('aSmooth')) return geometry;
  const p = geometry.getAttribute('position'), n = geometry.getAttribute('normal') || (geometry.computeVertexNormals(), geometry.getAttribute('normal'));
  const sum = new Map(), key = (i) => `${Math.round(p.getX(i) * 5e3)},${Math.round(p.getY(i) * 5e3)},${Math.round(p.getZ(i) * 5e3)}`;
  for (let i = 0; i < p.count; i++) { const k = key(i), s = sum.get(k) || [0, 0, 0]; s[0] += n.getX(i); s[1] += n.getY(i); s[2] += n.getZ(i); sum.set(k, s); }
  const out = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const s = sum.get(key(i)), l = Math.hypot(...s) || 1; out[i * 3] = s[0] / l; out[i * 3 + 1] = s[1] / l; out[i * 3 + 2] = s[2] / l; }
  geometry.setAttribute('aSmooth', new THREE.BufferAttribute(out, 3));
  return geometry;
}
/** O contorno: a mesma malha virada do avesso, engordada `width` metros (cresce um pouco com a distância, para não sumir). */
export function ink({ width = 0.012, color = 0x1a1220 } = {}) {
  const m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide, fog: true });
  m.onBeforeCompile = (s) => {
    s.uniforms.uWidth = { value: width };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aSmooth;\nuniform float uWidth;')
      .replace('#include <project_vertex>', `
        vec3 inkN = aSmooth;
        #ifdef USE_SKINNING
          inkN = normalize((skinMatrix * vec4(aSmooth, 0.0)).xyz);
        #endif
        float inkD = -(modelViewMatrix * vec4(transformed, 1.0)).z;
        transformed += inkN * uWidth * clamp(inkD / 9.0, 0.6, 2.4);
        #include <project_vertex>`);
  };
  m.customProgramCacheKey = () => 'ink' + width;
  return m;
}
/** Põe o contorno numa malha (parada, repetida ou com esqueleto). Devolve o contorno. */
export function outline(mesh, options) {
  smoothNormals(mesh.geometry);
  let o;
  if (mesh.isSkinnedMesh) { o = new THREE.SkinnedMesh(mesh.geometry, ink(options)); o.bind(mesh.skeleton, mesh.bindMatrix); }
  else if (mesh.isInstancedMesh) { o = new THREE.InstancedMesh(mesh.geometry, ink(options), mesh.count); o.instanceMatrix = mesh.instanceMatrix; }
  else o = new THREE.Mesh(mesh.geometry, ink(options));
  o.name = 'contorno'; o.castShadow = o.receiveShadow = false; o.frustumCulled = mesh.frustumCulled;
  mesh.add(o); if (mesh.isInstancedMesh || mesh.isSkinnedMesh) o.matrixAutoUpdate = true;
  return o;
}
/** Troca os materiais de um GLB pela tinta do jogo. Material com "semcontorno" no nome fica sem contorno; "brilho" acende sozinho. */
export function dress(root, { width = 0.012 } = {}) {
  const meshes = []; root.traverse((o) => { if (o.isMesh && o.name !== 'contorno') meshes.push(o); });
  for (const m of meshes) {
    const src = Array.isArray(m.material) ? m.material[0] : m.material, name = (src.name || '') + ' ' + (m.name || '');
    if (src.map) { src.map.anisotropy = 4; src.map.colorSpace = THREE.SRGBColorSpace; }
    const glow = /brilho/i.test(name);
    m.material = paint({ map: src.map, vertexColors: !!m.geometry.getAttribute('color'), color: src.color?.getHex() ?? 0xffffff, side: src.side, alphaTest: src.alphaTest || 0, emissive: glow ? 0xffffff : 0x000000, emissiveMap: glow ? src.map : null });
    if (glow && !src.map) m.material.emissive.copy(src.color);
    m.castShadow = m.receiveShadow = true; m.frustumCulled = !m.isSkinnedMesh;
    if (!/semcontorno|brilho/i.test(name)) outline(m, { width });
  }
  return root;
}
/** A luz do dia: sol com sombra seguindo `focus`, céu em cima e chão embaixo. `hour`: 'dia', 'tarde' ou 'noite'. */
export function light(scene, { hour = 'tarde', shadow = 1024, area = 16 } = {}) {
  const L = { dia: { sun: 0xfff3d6, s: 2.7, sky: 0x9fc6ff, ground: 0x7d8a5a, a: 1.5, fog: 0xbfd9e6, dir: [-6, 11, 5] }, tarde: { sun: 0xffc98a, s: 2.9, sky: 0x8d9be0, ground: 0x6b5a55, a: 1.45, fog: 0xe0b590, dir: [-9, 8, 4] }, noite: { sun: 0x9db4ff, s: 0.9, sky: 0x3a4a8a, ground: 0x2b2440, a: 0.95, fog: 0x1c2140, dir: [6, 10, -5] } }[hour];
  const sun = new THREE.DirectionalLight(L.sun, L.s), hemi = new THREE.HemisphereLight(L.sky, L.ground, L.a), dir = new THREE.Vector3(...L.dir);
  sun.castShadow = shadow > 0; sun.shadow.mapSize.set(shadow || 1, shadow || 1);
  Object.assign(sun.shadow.camera, { left: -area, right: area, top: area, bottom: -area, near: 1, far: 70 }); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target, hemi); scene.background = new THREE.Color(L.fog); scene.fog = new THREE.Fog(L.fog, 24, 70);
  const follow = (focus) => { sun.target.position.copy(focus); sun.position.copy(focus).addScaledVector(dir, 2.6); };
  follow(new THREE.Vector3());
  return { sun, hemi, follow };
}
export function renderer(canvas, { dpr = 1 } = {}) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  r.setPixelRatio(dpr); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.NoToneMapping;
  return r;
}
/** A câmera do jogo: atrás e acima do herói, com giro (`yaw`), altura (`pitch`, graus) e distância (m). */
export function gameCamera(camera, focus, { yaw = 0, pitch = 34, distance = 9, lift = 1.1 } = {}) {
  const a = THREE.MathUtils.degToRad(yaw), b = THREE.MathUtils.degToRad(pitch);
  camera.position.set(focus.x + Math.sin(a) * Math.cos(b) * distance, focus.y + lift + Math.sin(b) * distance, focus.z + Math.cos(a) * Math.cos(b) * distance);
  camera.lookAt(focus.x, focus.y + lift, focus.z);
}
