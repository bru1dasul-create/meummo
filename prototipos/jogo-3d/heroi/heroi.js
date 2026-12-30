// Como usar o herói: const h = await criaHeroi(); cena.add(h.root); h.toca('correr'); a cada quadro h.anda(dt)
import * as THREE from 'three'; import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'; import { clone } from 'three/addons/utils/SkeletonUtils.js'; import * as E from '/comum/estilo.js';
const ENCAIXE = { arco: { osso: 'maoE', p: [.0504, -.0919, .0169], q: [.5625, .3237, .3505, .6752] }, corda: { osso: 'maoD', p: [-.0447, -.0902, .0288] }, costas: { osso: 'peito', p: [.03, -.06, -.185], giro: -.62 } };
const PUXA = [.2, .8]; // atirar: a flecha entra na corda e sai (s)
let base = null, arcoBase = null;
export async function criaHeroi({ arco = false, contorno = .012 } = {}) {
  const L = new GLTFLoader(); base ||= await L.loadAsync('/pecas/heroi.glb'); arcoBase ||= await L.loadAsync('/pecas/arco.glb');
  const root = clone(base.scene); E.dress(root, { width: contorno }); root.traverse((o) => { if (o.isMesh && o.name !== 'contorno') o.material.shadowSide = THREE.DoubleSide; }); const mixer = new THREE.AnimationMixer(root), osso = (n) => root.getObjectByName(n); let acao = null, nome = '', corda, flecha, a;
  if (arco) {
    a = arcoBase.scene.clone(true); E.dress(a, { width: contorno }); a.position.fromArray(ENCAIXE.arco.p); a.quaternion.fromArray(ENCAIXE.arco.q); osso('maoE').add(a);
    corda = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: 0xe9dcc0, side: 2 })); corda.frustumCulled = false; root.add(corda);
    flecha = new THREE.Group(); const h = new THREE.Mesh(new THREE.CylinderGeometry(.006, .006, .74, 5).rotateX(Math.PI / 2).translate(0, 0, .37), E.paint({ color: 0x8a5f22 })), p = new THREE.Mesh(new THREE.ConeGeometry(.018, .06, 4).rotateX(Math.PI / 2).translate(0, 0, .76), E.paint({ color: 0xcfd4da })), r = new THREE.Mesh(new THREE.BoxGeometry(.05, .004, .1).translate(0, 0, .07), E.paint({ color: 0xc8281e })); flecha.add(h, p, r); root.add(flecha);
  }
  /** Na mão só para atirar; no resto do tempo ele vai deitado nas costas. */
  const leva = (naMao) => { if (!arco) return; const e = naMao ? ENCAIXE.arco : ENCAIXE.costas; osso(e.osso).add(a); a.position.fromArray(e.p); if (naMao) a.quaternion.fromArray(e.q); else a.quaternion.setFromEuler(new THREE.Euler(0, 0, e.giro)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.PI / 2)); };
  const pontas = [new THREE.Vector3(0, .637, -.1087), new THREE.Vector3(0, -.637, -.1087)], v = [0, 1, 2].map(() => new THREE.Vector3());
  function ligaCorda() {
    if (!arco) return; root.updateMatrixWorld(true); const t = acao ? acao.time : 0, puxa = nome === 'atirar' && t > PUXA[0] && t < PUXA[1];
    pontas.forEach((p, i) => root.worldToLocal(a.localToWorld(v[i].copy(p)))); if (puxa) root.worldToLocal(osso(ENCAIXE.corda.osso).localToWorld(v[2].fromArray(ENCAIXE.corda.p))); else v[2].lerpVectors(v[0], v[1], .5);
    const q = [], w = .0035; for (const [A, B] of [[v[0], v[2]], [v[2], v[1]]]) for (const d of [[w, 0, 0], [0, 0, w]]) { const f = (P, s) => [P.x + d[0] * s, P.y + d[1] * s, P.z + d[2] * s]; q.push(...f(A, 1), ...f(A, -1), ...f(B, 1), ...f(B, 1), ...f(A, -1), ...f(B, -1)); }
    corda.geometry.setAttribute('position', new THREE.Float32BufferAttribute(q, 3)); flecha.visible = puxa;
    if (puxa) { flecha.position.copy(v[2]); const alvo = root.worldToLocal(a.localToWorld(new THREE.Vector3(.018, .045, 0))); const m = new THREE.Matrix4().lookAt(alvo, v[2], new THREE.Vector3(0, 1, 0)); flecha.quaternion.setFromRotationMatrix(m); }
  }
  const toca = (n, { mistura = .15, vezes = Infinity } = {}) => { const c = THREE.AnimationClip.findByName(base.animations, n), nova = mixer.clipAction(c); if (nova === acao) return; leva(n === 'atirar'); nova.reset().setLoop(vezes === Infinity ? THREE.LoopRepeat : THREE.LoopOnce, vezes).play(); if (acao) nova.crossFadeFrom(acao, mistura); acao = nova; nome = n; };
  return { root, mixer, toca, anda(dt) { mixer.update(dt); ligaCorda(); }, noTempo(n, t) { mixer.stopAllAction(); acao = null; toca(n); mixer.setTime(t); ligaCorda(); }, animacoes: base.animations.map((x) => [x.name, x.duration]) };
}
