import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
AQUI = os.path.dirname(os.path.abspath(__file__)); N = 512; rng = np.random.default_rng(5); W0 = {}
fe, br = [], []
def ring(r, y, n, k=0): return [V(math.sin(a) * r, y, math.cos(a) * r) for a in [j / n * TAU for j in range(n)]]
prof = [(.24, .24), (.50, .36), (.61, .57), (.565, .75), (.535, .79), (.62, .84), (.59, .90), (.52, .87), (.50, .80)]
fe.append(grid('ferro', [ring(r, y, 16) for r, y in prof], W0, cap0=V(0, .22, 0), dens=1.0))
for i in range(3): a = i * TAU / 3 + .5; d = V(math.sin(a), 0, math.cos(a)); fe.append(tube('ferro', [d * .40 + V(0, .36, 0), d * .50 + V(0, .18, 0), d * .56 + V(0, .0, 0)], [.075, .055, .065], 6, W0, tip=False, share='perna', dens=.6))
for sg in (1, -1):   # alcas: argolas penduradas
    c = V(sg * .612, .66, 0); M_ = [[c + V(sg * .02 + sg * math.sin(b) * .018, math.cos(a) * (.10 + math.cos(b) * .02), math.sin(a) * (.10 + math.cos(b) * .02)) for b in [k / 3 * TAU for k in range(3)]] for a in [j / 7 * TAU for j in range(8)]]
    fe.append(grid('ferro', M_, W0, share='alca', dens=.6))
# pedras em volta do fogo (aberto do lado de quem mexe: -Z)
for i in range(9):
    a = math.radians(-128 + i * 32); s = .135 + .035 * ((i * 7) % 4) / 3; p = ball('pedra', V(math.sin(a) * .70, s * .55, math.cos(a) * .70), (s, s * .80, s * .9), 6, 4, W0, rot=ry(i * 1.7) @ rz(.2 * (i % 3 - 1)), share='pedra%d' % (i % 2), dens=1.0)
    k = 1 + .16 * (noise(p.v, 7) - .5) * 2; c = p.v.mean(0); p.v = c + (p.v - c) * k[:, None]; fe.append(p)
for i, (a, l) in enumerate(((.5, .62), (1.9, .56), (3.5, .50), (4.9, .62))):
    d = V(math.sin(a), 0, math.cos(a)); p = tube('lenha', [d * -.10 + V(0, .16, 0), d * l * .6 + V(0, .10, 0), d * l + V(0, .075, 0)], [.05, .055, .058], 6, W0, tip=False, share='lenha', dens=.8); q = V(*(d * (l + .002) + V(0, .075, 0))); p2 = grid('tora', [[x for x in p.v[-7:-1]]], W0, cap1=q, share='tora', dens=1, orient=False)
    t = p2.tris; n = np.cross(p2.v[t[0][1]] - p2.v[t[0][0]], p2.v[t[0][2]] - p2.v[t[0][0]]); 
    if np.dot(n, d) < 0: p2.tris = t[:, [0, 2, 1]]
    fe += [p, p2]
# o que brilha: caldo, bolhas, escorridos e fogo
Y = .835
br.append(grid('caldo', [[V(math.sin(a) * r, Y + .018 * math.cos(r * 9) + .008 * math.sin(3 * a + r * 9), math.cos(a) * r) for a in [j / 18 * TAU for j in range(16)]] for r in (.515, .30)], W0, cap1=V(0, Y + .03, 0), orient=False, dens=1.3, size=(1.2, 1.2)))
c = br[-1]; c.uv = np.stack([.5 + c.v[:, 0] / 1.06, .5 + c.v[:, 2] / 1.06], 1); t = c.tris[-1]; n = np.cross(c.v[t[1]] - c.v[t[0]], c.v[t[2]] - c.v[t[0]]); c.tris = c.tris if n[1] > 0 else c.tris[:, [0, 2, 1]]
for x, z, r in ((.22, .20, .085), (-.27, .10, .065), (-.05, -.28, .075), (.30, -.12, .055), (-.16, .33, .055), (-.34, -.20, .045)): br.append(ball('bolha', V(x, Y + .015 + r * .2, z), (r, r * .9, r), 6, 3, W0, share='bolha', dens=1))
for a, l in ((.3, .26), (.66, .15), (2.3, .22), (4.2, .30)):
    d = V(math.sin(a), 0, math.cos(a)); s = V(d[2], 0, -d[0]); P = [d * .56 + V(0, .905, 0), d * .635 + V(0, .875, 0), d * .640 + V(0, .80 - l * .3, 0), d * .640 + V(0, .80 - l, 0), d * .635 + V(0, .76 - l, 0)]
    br.append(tube('pingo', P, [(.045, .012), (.045, .018), (.028, .022), (.036, .030), 0], 4, W0, up=d, share='pingo', dens=.8))
for i in range(12):
    a = i / 12 * TAU + .1; rr = .44 + .08 * (i % 2); h = .36 + .20 * ((i * 5) % 4) / 3; d = V(math.sin(a), 0, math.cos(a)); s = V(d[2], 0, -d[0]) * (.06 if i % 3 else -.06)
    br.append(tube('fogo', [d * rr + V(0, .05, 0), d * (rr + .05) + V(0, h * .35, 0) + s * .4, d * (rr + .08) + V(0, h * .68, 0) - s * .5, d * (rr + .15) + V(0, h, 0) + s], [(.085, .05), (.10, .06), (.05, .03), 0], 4, W0, up=d, share='fogo', dens=1))
parts = fe + br; print('triangulos', sum(len(p.tris) for p in parts)); D = pack(parts, N); print('px/m', round(D))
pid, pos, nor, q = raster(parts, N); ao = bake_ao(parts, N, 192, 24, .5); mask = pid >= 0; K = np.array([p.kind for p in parts] + [''])[pid]; out = np.zeros((N, N, 3)); a1, a2 = noise(pos, 8), noise(pos, 30)
def do(k, fn):
    m = K == k
    if m.any(): out[m] = np.clip(fn(pos[m], q[m], nor[m], a1[m], a2[m]), 0, 1)
base = lambda P, h: np.broadcast_to(hexc(h), P.shape).copy()
def iron(P, q_, n, a, b):
    c = mix(base(P, '#575466'), '#7d7a8c', smooth(.55, .8, a) * .6); c = mix(c, '#38323f', smooth(.45, .2, a) * .7); c = mix(c, '#a65a2c', smooth(.62, .75, b) * smooth(.5, .7, a) * .55); r = np.hypot(P[:, 0], P[:, 2])
    c = mix(c, '#8f8ca0', line(P[:, 1] - .872, .016, .008) * (r > .55)); c = mix(c, '#221a2a', line(P[:, 1] - .80, .008, .005) * (r > .5)); c = mix(c, '#e2762a', smooth(.42, .22, P[:, 1]) * smooth(.62, .3, r) * .55); an = np.arctan2(P[:, 0], P[:, 2])
    c = mix(c, '#221a2a', line(P[:, 1] - .62 - .035 * np.cos(an * 8), .009, .005) * .9); return mix(c, '#221a2a', line(P[:, 1] - .54 - .035 * np.cos(an * 8), .009, .005) * .9)
do('ferro', iron)
do('pedra', lambda P, q_, n, a, b: mix(mix(mix(base(P, '#8f8a94'), '#b7b1a8', smooth(.2, .9, n[:, 1]) * .8), '#5f7a3c', smooth(.55, .7, a) * smooth(.3, .8, n[:, 1]) * .8), '#4a4152', line(a - .42, .02, .015) * .9))
do('lenha', lambda P, q_, n, a, b: mix(mix(base(P, '#8a5530'), '#4a2a1c', smooth(0, -.8, np.sin(q_[:, 0] * TAU * 5 + a * 5))), '#1d1318', smooth(.42, .2, np.hypot(P[:, 0], P[:, 2])) * .8))
do('tora', lambda P, q_, n, a, b: mix(base(P, '#dca768'), '#8a5530', line((q_[:, 1] / .018) % 1 - .5, .15, .1)))
def brew(P, q_, n, a, b):
    r = np.hypot(P[:, 0], P[:, 2]); an = np.arctan2(P[:, 0], P[:, 2]); sw = np.sin(an * 2 + r * 17); c = mix(base(P, '#4fa31f'), '#86d62f', smooth(.0, .8, sw)); c = mix(c, '#c4f25a', smooth(.88, .97, sw) * smooth(.52, .35, r)); c = mix(c, '#2f7415', line(sw + .35, .10, .06) * .8)
    return mix(c, '#d3f77c', smooth(.485, .515, r) * .8)
do('caldo', brew); do('bolha', lambda P, q_, n, a, b: mix(mix(base(P, '#7fce2c'), '#e6ffa0', smooth(.6, .95, n[:, 1])), '#357d18', smooth(.25, -.1, n[:, 1])))
do('pingo', lambda P, q_, n, a, b: mix(base(P, '#6cbf26'), '#c4f25a', line(q_[:, 0] - .25, .05, .03)))
def fire(P, q_, n, a, b): t = q_[:, 1] / q_[:, 1].max(); c = mix(base(P, '#ffd24a'), '#ff8a1f', smooth(.20, .50, t)); return mix(c, '#d9361a', smooth(.55, .92, t))
do('fogo', fire); ha = np.isin(K, ['ferro', 'pedra', 'lenha']); k = np.where(ha, np.clip(ao * 1.25 - .05, 0, 1), 1); sh = smooth(.2, .9, k)[..., None]; cold = out * np.array([.45, .40, .58]); out = cold + (out - cold) * sh
tex = np.clip(dilate(out, mask, 5), 0, 1); Image.fromarray((tex * 255).astype('uint8')).save(AQUI + '/textura_caldeirao.png')
reset(); m1, m2 = material('ferro', AQUI + '/textura_caldeirao.png'), material('caldo-fogo-brilho', AQUI + '/textura_caldeirao.png'); build_mesh('caldeirao', fe, N, m1); build_mesh('caldo-fogo-brilho', br, N, m2)
export(AQUI + '/bruto2.glb', False); slim(AQUI + '/bruto2.glb', AQUI + '/../pecas/caldeirao.glb', image=webp(tex)); print(os.path.getsize(AQUI + '/../pecas/caldeirao.glb') // 1024, 'KB')
