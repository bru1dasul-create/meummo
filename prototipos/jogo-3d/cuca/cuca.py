import sys, os, time; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
AQUI = os.path.dirname(os.path.abspath(__file__)); N = 1024; T0 = time.time()
rng = np.random.default_rng(11)

# ================= ESQUELETO (39 ossos) =================
R = Rig(); A = R.add
H0 = V(0, 1.51, .32); HS = 1.12                       # dobradica do pescoco e tamanho da cabeca
hd = lambda x, y, z: H0 + V(x, y, z) * HS
A('raiz', None, (0, 0, 0)); A('quadril', 'raiz', (0, .92, -.02)); A('coluna', 'quadril', (0, 1.08, -.04)); A('peito', 'coluna', (0, 1.30, -.04))
A('pescoco', 'peito', (0, 1.48, .08)); A('cabeca', 'pescoco', H0); A('mandibula', 'cabeca', hd(0, -.045, -.06)); A('palpebras', 'cabeca', hd(0, .165, .085)); A('sobrancelhas', 'cabeca', hd(0, .2, .12))
A('coque', 'cabeca', hd(0, .19, -.12)); A('cabelo_t', 'cabeca', hd(0, .06, -.20)); A('cabelo_e', 'cabeca', hd(.17, .07, -.06)); A('cabelo_d', 'cabeca', hd(-.17, .07, -.06))
SH, EL, WR = V(.25, 1.40, .06), V(.50, 1.12, .04), V(.60, .93, .32); MX = V(-1, 1, 1)
for s_, m in (('e', V(1, 1, 1)), ('d', MX)):
    A('braco_' + s_, 'peito', SH * m); A('antebraco_' + s_, 'braco_' + s_, EL * m); A('mao_' + s_, 'antebraco_' + s_, WR * m); A('manga_' + s_, 'antebraco_' + s_, lerp(EL, WR, .45) * m)
FD = norm(WR - EL); GRIP = WR + FD * .105              # o meio da palma
A('dedos_e', 'mao_e', WR + FD * .13); A('colher', 'mao_d', GRIP * MX)
SAIA = ['saia_f', 'saia_fe', 'saia_te', 'saia_t', 'saia_td', 'saia_fd']
for i, n in enumerate(SAIA): a = i * TAU / 6; A(n, 'quadril', (math.sin(a) * .26, .84, math.cos(a) * .24 - .03))
XALE = ['xale_f', 'xale_e', 'xale_t', 'xale_d']
for i, n in enumerate(XALE): a = i * TAU / 4; A(n, 'peito', (math.sin(a) * .34, 1.42 + (.1 if i == 2 else -.02), math.cos(a) * .30 - .06))
RABO = [V(0, .40, -.30), V(.0, .22, -.62), V(.05, .10, -.92), V(.20, .07, -1.18), V(.42, .13, -1.33), V(.55, .30, -1.33)]
for i in range(4): A(f'rabo_{i + 1}', 'quadril' if i == 0 else f'rabo_{i}', RABO[i])
for s_, m in (('e', 1), ('d', -1)): A('pe_' + s_, 'raiz', (.19 * m, .10, .38))
assert len(R.names) <= 40, len(R.names)

parts = []; add = lambda *p: parts.extend(p)
def blend(a, b, t): return {k: a.get(k, 0) * (1 - t) + b.get(k, 0) * t for k in set(a) | set(b)}
def ringw(names, a, amt, base):
    n = len(names); u = (a % TAU) / TAU * n; i = int(u) % n; f = float(smooth(0, 1, u - int(u))); w = {names[i]: amt * (1 - f), names[(i + 1) % n]: amt * f}
    for k, x in base.items(): w[k] = w.get(k, 0) + x * (1 - amt)
    return w
def spine(y): 
    ks = [(.92, {'quadril': 1}), (1.08, {'quadril': .5, 'coluna': .5}), (1.25, {'coluna': .6, 'peito': .4}), (1.38, {'peito': 1})]
    if y <= ks[0][0]: return ks[0][1]
    for (y0, a), (y1, b) in zip(ks, ks[1:]):
        if y < y1: return blend(a, b, (y - y0) / (y1 - y0))
    return ks[-1][1]

# ================= VESTIDO =================
NF = 9
def fold(a): return np.cos(NF * a + .9 * np.sin(2 * a + .6) + .5 * np.sin(3 * a))
_h = np.array([1.04, .86, .66, .44, .22, .07, 0]); _rx = np.array([.215, .275, .335, .40, .475, .545, .60]); _rz = np.array([.20, .265, .325, .395, .48, .56, .62])
def skirt(a, y, off=0.0, folds=1.0):
    rx_, rz_ = np.interp(y, _h[::-1], _rx[::-1]) + off, np.interp(y, _h[::-1], _rz[::-1]) + off; low = smooth(.95, .05, y)
    k = 1 + folds * (.02 + .075 * low) * np.sign(fold(a)) * np.abs(fold(a)) ** .8 * smooth(1.0, .7, y); back = max(0, -math.cos(a)) ** 2 * .17 * low ** 2
    return V(math.sin(a) * rx_ * k, y, math.cos(a) * rz_ * k - .02 - back)
def skirt_w(p): 
    a = math.atan2(p[0], p[2] + .03); h = float(smooth(.90, .42, p[1])); return ringw(SAIA, a, .92 * h, spine(max(p[1], .5)))
NS = 40; ang = [j / NS * TAU for j in range(NS)]
rag = lambda a, j: .012 + .05 * ((j * 7) % 5 in (0, 3)) * (1 if math.cos(a) > -.3 else .3)
rows = [[skirt(a, y) for a in ang] for y in (1.04, .92, .78, .60, .40, .20)] + [[skirt(a, .015) * V(1, 0, 1) + V(0, rag(a, j), 0) for j, a in enumerate(ang)]]
rows += [[p * V(.86, 1, .86) + V(0, .07, 0) for p in rows[-1]]]
add(grid('vestido', rows, skirt_w, dens=.76))
tr = [[V(math.sin(a) * w, y - math.cos(a) * tl, math.cos(a) * d + z) for a in [j / 14 * TAU for j in range(14)]] for y, w, d, z, tl in ((1.03, .22, .205, -.02, 0), (1.18, .25, .235, -.03, .02), (1.32, .27, .24, -.02, .05), (1.46, .20, .19, .06, .06))]
add(grid('corpete', tr, lambda p: spine(p[1]), dens=.35))
# avental: segue a saia, um dedo para fora
W = 10; rows = []
for i, y in enumerate((1.05, .95, .80, .62, .44, .28, .17)):
    half = [.50, .50, .52, .54, .55, .53, .40][i]; r = []
    for j in range(W + 1):
        u = j / W * 2 - 1; a = -u * half; yy = y + (.05 * abs(u) ** 3 if i == 6 else 0) - (.02 * math.sin(j * 2.1) if i == 6 else 0); r.append(skirt(a, yy, .026, .55))
    rows.append(r)
add(outward(grid('avental', rows, skirt_w, closed=False, dens=1.15, q=lambda nr, ns, L: [(s / (ns - 1), L[r]) for r in range(nr) for s in range(ns)]), V(0, .6, -.3)))
# cordao da cintura
add(grid('cordao', [[skirt(a, 1.0, .012 + .024 * math.sin(k * math.pi / 3), 0) + V(0, .028 - k * .019, 0) for a in [j / 18 * TAU for j in range(18)]] for k in range(4)], lambda p: spine(p[1]), dens=.6, ao=False))

# ================= XALE =================
def shawl(a, t):
    """a: volta (0 = frente), t: 0 no pescoco .. 1 na barra"""
    s, c = math.sin(a), math.cos(a); b = max(0, -c); f = max(0, c)
    P = [V(s * .13, 1.50 - .06 * f + .27 * b, .10 + .14 * f - .10 * b), V(s * .31, 1.60 - .17 * f + .22 * b, -.05 + (.28 * f - .25 * b)), V(s * .455, 1.37 - .03 * f + .14 * b, -.05 + (.36 * f - .42 * b)), V(s * .50, 1.17 + .05 * f + .02 * b, -.05 + (.38 * f - .45 * b)), V(s * .53, 1.06 + .10 * f - .20 * b ** 5, -.05 + (.40 * f - .50 * b))]
    p = catmull(P, 40)[int(round(t * 40))]; k = 1 + .06 * t * t * math.cos(11 * a + 1.2 * math.sin(2 * a)); return V(p[0] * k, p[1], (p[2] + .05) * k - .05)
def shawl_w(a, t):
    s = math.sin(a); e = float(smooth(.12, .95, t)); w = ringw(XALE, a, .62 * e, {'peito': 1}); k = .40 * max(0, abs(s) - .25) * float(smooth(.15, .7, t)) * (1 if math.cos(a) > -.5 else .5)
    w = {n: x * (1 - k) for n, x in w.items()}; w['braco_e' if s > 0 else 'braco_d'] = k; return w
NX = 36; ax_ = [j / NX * TAU for j in range(NX)]; TT = [0, .10, .20, .325, .475, .65, .825, 1.0]
rows = [[shawl(a, t) - V(0, .02 * (j % 3 == 0) if t == 1 else 0, 0) for j, a in enumerate(ax_)] for t in TT]; ww = [shawl_w(a, t) for t in TT for a in ax_ + [TAU]]
rows += [[p * V(.84, 1, .84) + V(0, .06, 0) for p in rows[-1]]]; ww += ww[-(NX + 1):]
add(grid('xale', rows, ww, dens=1.0, q=lambda nr, ns, L: [(s / (ns - 1), (L[r] if r < len(TT) else 9)) for r in range(nr) for s in range(ns)]))
XL = parts[-1].q[len(TT) * (NX + 1) - 1][1]
for i in range(34):   # franja: borlas, finas em cima e gordas embaixo
    a = (i + .5) / 34 * TAU; p = shawl(a, .985); o = norm(V(math.sin(a), 0, math.cos(a))); s = V(o[2], 0, -o[0]); L = .125 + .02 * ((i * 5) % 3); r = .013
    tri = lambda c, r_: [c + s * r_ + o * r_ * .5, c - s * r_ + o * r_ * .5, c - o * r_]; e = p + V(0, -L, 0) + o * .012 + s * rng.normal() * .012
    add(grid('franja', [tri(p + V(0, .015, 0), r), tri(e, r * 2.5)], shawl_w(a, 1.0), cap1=e - V(0, .012, 0), share='franja', dens=1, ao=False))
# no do xale no peito
kn = V(0, 1.235, .375)
add(ball('no', kn, (.075, .06, .05), 7, 4, {'peito': .6, 'xale_f': .4}, dens=.7, ao=False))
for s in (1, -1): add(tube('franja', [kn + V(s * .02, 0, 0), kn + V(s * .06, -.09, .025), kn + V(s * .085, -.21, .03)], [.02, .045, 0], 4, {'peito': .3, 'xale_f': .7}, share='franja', ao=False))

# ================= CABECA DE JACARE =================
# z, meia largura, topo, linha da boca, calombo das narinas
HD = [(-.185, .085, .06, -.075, 0), (-.13, .155, .135, -.105, 0), (-.05, .19, .165, -.105, 0), (.03, .192, .165, -.085, 0), (.10, .178, .130, -.062, 0), (.165, .150, .092, -.050, 0), (.25, .130, .070, -.052, 0), (.35, .120, .060, -.066, 0), (.45, .114, .054, -.058, 0), (.54, .118, .055, -.040, 0), (.61, .132, .066, -.040, .045), (.675, .128, .066, -.052, .05), (.725, .092, .040, -.055, .02)]
hz = np.array([h[0] for h in HD])
def headring(z, w, top, bot, nb):
    out = []
    for j in range(13):  # do canto direito da boca, por cima, ate o esquerdo
        ph = j / 12 * math.pi; c, s = math.cos(ph), math.sin(ph); x = w * math.copysign(abs(c) ** .72, c); y = bot + (top - bot) * s ** .75
        y += nb * math.exp(-((abs(x) - .055) / .032) ** 2) * (s > .3) - .012 * math.exp(-(x / .02) ** 2) * (nb > .03); out.append(hd(x, y, z))
    return out + [hd(-.8 * w, bot + .012, z), hd(0, bot + .022, z), hd(.8 * w, bot + .012, z)]
neckw = lambda p: blend({'pescoco': 1}, {'cabeca': 1}, float(smooth(.10, .30, p[2])))
def headq(cz): return lambda nr, ns, L: [(s / (ns - 1), L[r]) for r in range(nr) for s in range(ns)]
add(grid('cabeca', [headring(*h) for h in HD], {'cabeca': 1}, cap0=hd(0, .0, -.205), cap1=hd(0, -.012, .745), dens=1.65))
JW = [(-.14, .115, -.10, -.20), (-.06, .172, -.10, -.225), (.03, .178, -.082, -.215), (.10, .166, -.060, -.185), (.18, .142, -.048, -.150), (.27, .122, -.050, -.122), (.36, .112, -.064, -.118), (.46, .106, -.058, -.112), (.55, .108, -.042, -.104), (.63, .108, -.042, -.095), (.69, .082, -.050, -.082)]
def jawring(z, w, top, bot):
    out = [hd(w * math.copysign(abs(math.cos(p)) ** .75, math.cos(p)), top - (top - bot) * math.sin(p) ** .8, z) for p in [j / 8 * math.pi for j in range(9)]]
    return out + [hd(-w * .78, top - .014, z), hd(0, top - .03, z), hd(w * .78, top - .014, z)]
add(grid('queixo', [jawring(*j) for j in JW], {'mandibula': 1}, cap0=hd(0, -.14, -.155), cap1=hd(0, -.062, .705), dens=1.05))
add(tube('lingua', [hd(0, -.085, .04), hd(0, -.07, .2), hd(0, -.072, .36), hd(0, -.066, .5), hd(0, -.055, .56)], [(.05, .012), (.062, .018), (.055, .018), (.035, .014), 0], 6, {'mandibula': 1}, dens=.5, ao=False))
# pescoco com papo amarelo
add(tube('pescoco', [V(0, 1.36, .02), V(0, 1.45, .14), V(0, 1.50, .25), hd(0, -.05, .0)], [(.17, .15), (.17, .16), (.155, .15), (.13, .10)], 12, neckw, tip=False, dens=.8))
def mouth(z): return np.interp(z, hz, [h[3] for h in HD])
def halfw(z): return np.interp(z, hz, [h[1] for h in HD])
def tooth(x, y, z, L, r, up, w, lean=0):
    d = 1 if up else -1; o = V(math.copysign(1, x) * .25 if abs(x) > .02 else 0, 0, lean); b = hd(x, y, z); ring = [b + V(math.cos(a) * r, -d * .008, math.sin(a) * r) for a in (0.4, 0.4 + TAU / 4, .4 + TAU / 2, .4 + TAU * .75)]
    t = grid('dente', [ring], w, cap1=b + (V(0, d, 0) + o * .5) * L, share='dente', dens=1, flat=False, ao=False, size=(.08, .05)); t.lit = norm(V(math.copysign(.25, x), 1, .45)); return t   # dente mais claro: a normal puxada para o ceu
for sg in (1, -1):
    for z, L in ((.10, .035), (.17, .05), (.25, .042), (.33, .062), (.41, .045), (.49, .05), (.57, .075), (.64, .05)): add(tooth(sg * halfw(z) * .985, mouth(z) + .004, z, L * 1.12, .0165 + L * .1, False, {'cabeca': 1}))
    for z, L in ((.21, .045), (.37, .05), (.53, .098 if sg > 0 else .06), (.62, .06)): add(tooth(sg * (halfw(z) * .93 + (.022 if L > .09 else .004)), mouth(z) - .006, z, L * 1.15, .0165 + L * .1, True, {'mandibula': 1}))
    add(tooth(sg * .045, -.052, .722, .045, .018, False, {'cabeca': 1}, .4))
# olhos: calombo, bola do olho, palpebra pesada e sobrancelha
for sg in (1, -1):
    c = hd(sg * .100, .155, .075)
    add(ball('calombo', hd(sg * .102, .118, .022), .098 * HS, 9, 6, {'cabeca': 1}, dens=1.0, ao=False))
    add(ball('olho', c, .083 * HS, 10, 7, {'cabeca': 1}, rot=ry(sg * .42) @ rx(1.18), share='olho', dens=2.0, ao=False))
    e = parts[-1]; lc = (e.v - c) @ (ry(sg * .42)) / (.083 * HS); e.q = lc[:, :2].copy(); e.uv = np.stack([.5 + lc[:, 0] / 2.02, .5 - lc[:, 1] / 2.02], 1); e.size = (.17, .17); e.uv[lc[:, 2] < -.1] = (.5, .995); e.q[lc[:, 2] < -.1] = (0, -1)
    axis = norm(V(-sg * .30, .92, -.32)); B = frame(axis, V(1, 0, 0)); cap = []
    for th in (.55, 1.0, 1.36): cap.append([c + B @ (V(math.cos(th), math.sin(th) * math.cos(a), math.sin(th) * math.sin(a)) * .095 * HS) for a in [j / 10 * TAU for j in range(10)]])
    cap.append([c + (p - c) * .84 for p in cap[-1]])
    add(grid('palpebra', cap, {'palpebras': 1}, cap0=c + axis * .096 * HS, share='palpebra', dens=1.2, ao=False))
    path = [hd(sg * .020, .190, .150), hd(sg * .070, .236, .142), hd(sg * .140, .276, .100), hd(sg * .205, .292, .04), hd(sg * .265, .335, -.01)]
    add(tube('sobrancelha', path, [(.020, .022), (.036, .038), (.036, .036), (.024, .022), 0], 6, {'sobrancelhas': 1}, root=True, share='mecha', dens=1.0, ao=False))
    add(tube('sobrancelha', [hd(sg * .13, .258, .115), hd(sg * .185, .256, .105), hd(sg * .245, .272, .065)], [.022, .024, 0], 5, {'sobrancelhas': 1}, share='mecha', ao=False))
# verruga no nariz, com graca
add(ball('verruga', hd(.058, .062, .49), V(.024, .024, .024), 6, 4, {'cabeca': 1}, dens=1, ao=False))

# ================= CABELO =================
add(ball('cabelo', hd(0, .055, -.10), V(.205, .165, .155) * HS, 14, 8, {'cabeca': 1}, dens=.7))
def lock(root, pts, r, bone, k=5, flat=.55, wave=.0):
    P = np.array([hd(*root)] + [hd(*p) for p in pts]); C = catmull(P, k); L = len(C); F = frames(C, norm(C[1] - hd(0, .05, -.1)))
    for i in range(1, L): C[i] = C[i] + F[i][0] * wave * math.sin(i / (L - 1) * TAU * .9) + F[i][1] * abs(wave) * .6 * math.sin(i / (L - 1) * TAU)
    m = [.70, 1.0, 1.02, .82, .52, 0] if k == 5 else [.75, 1.0, .92, .60, 0]
    pr = tube('mecha', C, [(r * x, r * x * flat) for x in m], 6 if r > .05 else 5, {'cabeca': 1}, up=norm(C[1] - hd(0, .05, -.1)), root=False, share='mecha', dens=1.3, ao=False)
    n = len(pr.v) // L; w = []
    for i in range(L): t = float(smooth(0, .8, i / (L - 1))) * .95; w += [{'cabeca': 1 - t, bone: t} if bone != 'cabeca' else {'cabeca': 1}] * n
    pr.w = w; add(pr)
for sg, b in ((1, 'cabelo_e'), (-1, 'cabelo_d')):      # dos lados: caem sobre os ombros
    lock((sg * .15, .13, .01), [(sg * .25, .04, .05), (sg * .27, -.12, .07), (sg * .22, -.30, .11)], .070, b, wave=.030 * sg)
    lock((sg * .17, .09, -.05), [(sg * .30, -.01, -.03), (sg * .34, -.18, -.01), (sg * .40, -.34, .06)], .090, b, wave=-.035 * sg)
    lock((sg * .16, .14, -.08), [(sg * .32, .08, -.12), (sg * .42, -.07, -.12), (sg * .52, -.18, -.05)], .080, b, wave=.030)
    lock((sg * .14, .18, -.05), [(sg * .25, .20, -.07), (sg * .35, .13, -.12), (sg * .45, .16, -.16)], .058, b, wave=.025)
    lock((sg * .14, .07, -.13), [(sg * .26, -.02, -.22), (sg * .31, -.16, -.27), (sg * .25, -.33, -.31)], .092, 'cabelo_t', wave=.035 * sg)
    lock((sg * .08, .20, -.03), [(sg * .15, .25, -.01), (sg * .22, .255, -.05), (sg * .29, .31, -.10)], .046, 'cabeca', 4)
    lock((sg * .06, .11, -.19), [(sg * .13, .04, -.33), (sg * .16, -.10, -.40), (sg * .11, -.27, -.47)], .092, 'cabelo_t', wave=-.035 * sg)
lock((0, .13, -.19), [(.02, .06, -.35), (-.03, -.10, -.44), (.03, -.31, -.50)], .095, 'cabelo_t', wave=.04)
lock((.03, .19, .03), [(.05, .235, .09), (.03, .235, .15), (-.02, .20, .20)], .036, 'cabeca', 4)
lock((-.03, .19, .02), [(-.05, .245, .07), (-.06, .25, .12), (-.09, .235, .16)], .032, 'cabeca', 4)
BUN = hd(.01, .285, -.12); rb = .128
add(ball('coque', BUN, (rb * 1.06, rb * .92, rb), 11, 7, {'coque': 1}, dens=.9, ao=False))
bl = lambda v: (V(*v) * rb + BUN - H0) / HS
for d, r, L in (((.7, .5, .3), .035, 1), ((-.8, .3, .2), .034, 1), ((.1, .9, .5), .032, .9), ((-.3, .6, -.8), .036, 1.1), ((.5, .2, -.9), .036, 1.1), ((-.2, -.2, -1), .036, 1.2)):
    d = norm(d); q = V(d[2], .5, -d[0]); lock(bl(d * .8), [bl(d * 1.08 + q * .50), bl(d * 1.12 + q * .95), bl(d * 1.30 * L + q * 1.30)], r * 1.35, 'coque', 4)
for p0, p1 in (((-.10, .22, -.05), (.27, .52, -.20)), ((.12, .24, -.02), (-.22, .56, -.26))): add(tube('graveto', [hd(*p0), hd(*lerp(V(*p0), V(*p1), .55)) + V(.012, .01, 0), hd(*p1)], [.018, .016, .011], 5, {'coque': 1}, tip=False, share='graveto', ao=False, dens=1.0))
for p0, p1 in (((.17, .44, -.16), (.25, .42, -.08)), ((-.15, .48, -.21), (-.16, .56, -.17))): add(tube('graveto', [hd(*p0), hd(*p1)], [.010, 0], 4, {'coque': 1}, share='graveto', ao=False))
def leaf(c, d, up, L, r, bone):
    d, s = norm(d), norm(np.cross(up, d)); u = np.cross(d, s); m = c + d * L * .45
    add(grid('folha', [[m + s * r, m + u * .014, m - s * r, m - u * .012]], {bone: 1}, cap0=c, cap1=c + d * L - u * .01, share='folha', dens=1, ao=False))
leaf(hd(.24, .47, -.17), (.6, .5, .4), (0, .4, 1), .15, .042, 'coque'); leaf(hd(-.19, .51, -.23), (-.7, .4, .2), (0, .4, 1), .15, .042, 'coque'); leaf(hd(.10, .30, -.02), (.4, .25, .9), (0, 1, 0), .13, .04, 'coque'); leaf(hd(-.08, .33, -.02), (-.6, .4, .6), (0, 1, 0), .11, .036, 'coque')

# ================= BRACOS, MAOS, COLHER =================
def arm(sg, s_):
    m = V(sg, 1, 1); up, lo, ha, mg = 'braco_' + s_, 'antebraco_' + s_, 'mao_' + s_, 'manga_' + s_
    ts = [0, .16, .32, .46, .58, .72, .86, 1.0]; rs = [.085, .108, .112, .108, .114, .128, .146, .168]; path = []
    for t in ts:
        a, b = lerp(SH, EL, min(1, t / .5)), lerp(EL, WR + FD * .02, max(0, (t - .5) / .5)); path.append(a if t <= .5 else b)
    path = np.array(path); path[3] = lerp(path[3], (path[2] + path[4]) / 2, .5); path[0] = SH + V(-.05, .02, 0); F = frames(path); rows = []; W_ = []
    for i, (t, r) in enumerate(zip(ts, rs)):
        s, u, d = F[i]; ring = []
        for j in range(12):
            a = j / 12 * TAU; c, k = math.cos(a), math.sin(a); dr = float(smooth(.5, 1, t)) * max(0, -k); rr = r * (1 + .05 * math.cos(5 * a) * float(smooth(.6, 1, t)))
            p = path[i] + s * c * rr * (1 - .15 * dr) + u * k * rr + V(0, -dr * .10, 0) - d * (0 if t < 1 else .03 * k); ring.append(p * m)
        e = float(smooth(.38, .62, t)); g = float(smooth(.62, 1, t)); w = {up: 1 - e, lo: e * (1 - .5 * g), mg: e * .5 * g}
        if i == 0: w = {up: .5, 'peito': .5}
        rows.append(ring); W_ += [dict(w)] * 13
        if t > .7:
            for j in range(13):
                k = max(0, -math.sin(j / 12 * TAU)) * g; W_[-13 + j] = {lo: 1 - .85 * k - .1 * g, mg: .85 * k + .1 * g}
    ctr = (path[-1] - FD * .10) * m; rows.append([lerp(p, ctr, .22) - FD * m * .05 for p in rows[-1]]); W_ += W_[-13:]; rows.append([lerp(p, ctr, .75) - FD * m * .10 for p in rows[-1]]); W_ += [{lo: 1}] * 13
    add(grid('manga', rows, W_, share='manga', dens=.85, ao=False))
    # mao
    f = FD; u = norm(V(0, 1, 0) - f * f[1]); s = norm(np.cross(u, f)); L_ = lambda a, b, c: (WR + f * a + u * b + s * c) * m   # a: para a frente, b: para cima, c: para fora (+x no lado esquerdo)
    hw = {ha: 1}
    if s_ == 'd':   # punho fechado em volta do cabo
        add(tube('pele', [L_(-.10, 0, 0), L_(-.01, 0, 0), L_(.06, 0, .035), L_(.125, 0, .045), L_(.15, 0, .035)], [(.045, .05), (.05, .055), (.042, .078), (.038, .078), 0], 8, hw, root=False, up=u, share='mao', dens=1.4, ao=False))
        for i in range(4):
            b = .062 - i * .040; r = .024 - .002 * (i == 3); P = [L_(.105, b, .06), L_(.165, b, .045), L_(.175, b, -.005), L_(.125, b, -.035), L_(.080, b - .004, -.040)]
            add(tube('dedo', P, [r, r * 1.08, r, r * .85, 0], 5, hw, up=u * m, share='dedo', dens=1.4, ao=False)); add(tube('garra', [L_(.130, b, -.036), L_(.09, b - .002, -.058), L_(.055, b - .012, -.056)], [r * .8, r * .6, 0], 4, hw, up=u * m, share='garra', ao=False))
        add(tube('dedo', [L_(.03, .05, 0), L_(.09, .085, -.03), L_(.14, .078, -.05)], [.028, .027, .018], 5, hw, up=s * m, tip=False, share='dedo', ao=False)); add(tube('garra', [L_(.13, .080, -.045), L_(.165, .072, -.06), L_(.195, .055, -.058)], [.02, .015, 0], 4, hw, up=s * m, share='garra', ao=False))
    else:           # mao aberta, dedos de garra
        fw = {'dedos_e': 1}
        add(tube('pele', [L_(-.10, 0, 0), L_(-.01, 0, 0), L_(.06, 0, 0), L_(.125, 0, 0), L_(.15, 0, 0)], [(.045, .045), (.052, .045), (.082, .036), (.080, .032), 0], 8, hw, up=u, share='mao', dens=1.4, ao=False))
        for i in range(4):
            c = (.066 - i * .044); sp = (1.5 - i) * .045; l = [.95, 1.1, 1.08, .88][i]; r = .025
            K = [L_(.11, .0, c), L_(.11 + .075 * l, .022, c + sp * .7), L_(.11 + .135 * l, .012, c + sp * 1.15), L_(.11 + .165 * l, -.012, c + sp * 1.3)]
            add(tube('dedo', K, [r, r * 1.05, r * .95, r * .7], 5, fw, up=u * m, tip=False, share='dedo', ao=False)); add(tube('garra', [K[2] + (K[3] - K[2]) * .6, L_(.11 + .20 * l, -.035, c + sp * 1.45), L_(.11 + .225 * l, -.080, c + sp * 1.5)], [r * .85, r * .62, 0], 4, fw, up=u * m, share='garra', ao=False))
        K = [L_(.02, -.01, -.04), L_(.06, -.02, -.105), L_(.115, -.04, -.125)]; add(tube('dedo', K, [.028, .027, .02], 5, hw, up=u * m, tip=False, share='dedo', ao=False)); add(tube('garra', [K[1] + (K[2] - K[1]) * .8, L_(.15, -.06, -.125), L_(.17, -.10, -.115)], [.02, .015, 0], 4, hw, up=u * m, share='garra', ao=False))
arm(1, 'e'); arm(-1, 'd')
G = GRIP * MX; cw = {'colher': 1}
add(tube('cabo', [G + V(0, -.93, 0), G + V(.012, -.45, .008), G + V(-.006, 0, 0), G + V(.010, .35, .006), G + V(0, .66, 0)], [.032, .025, .024, .026, .040], 7, cw, up=V(0, 0, 1), tip=False, root=True, share='cabo', dens=.55, ao=False))
BC = G + V(0, .80, .0); br = .155; bowl = []
for th in (2.55, 2.05, 1.62): bowl.append([BC + V(math.sin(th) * math.cos(a) * br, math.sin(th) * math.sin(a) * br * 1.18, math.cos(th) * br * .85 + .02) for a in [j / 12 * TAU for j in range(12)]])
bowl.append([lerp(p, BC, .20) + V(0, 0, .004) for p in bowl[-1]]); bowl.append([lerp(p, BC, .30) + V(0, 0, -.05) for p in bowl[-1]])
add(grid('concha', bowl, cw, cap0=BC + V(0, 0, -br * .82), cap1=BC + V(0, 0, -.035), dens=1.0, ao=False))

# ================= RABO E PES =================
P = catmull(RABO, 9); rr = [.175, .165, .15, .13, .11, .092, .072, .052, .032, 0]
def tail_w(p):
    d = [np.linalg.norm(p - q) for q in catmull(RABO, 40)]; u = int(np.argmin(d)) / 40 * 5; i = min(int(u), 3); f = u - i if u < 4 else 0
    if u < .35: return {'rabo_1': 1}
    k = float(smooth(.65, 1.0, f)); return {f'rabo_{i + 1}': 1 - k, f'rabo_{min(i + 2, 4)}': k} if i < 3 else {'rabo_4': 1}
add(tube('rabo', P, rr, 9, tail_w, dens=.72))
F = frames(P)
for i in range(1, 9):
    s, u, d = F[i]; r = rr[i]
    for q in ((-.35, .35) if i < 6 else (0,)):
        b = P[i] + (u * math.cos(q) + s * math.sin(q)) * r * .9; h = .35 * r + .035; e = norm(u * math.cos(q) + s * math.sin(q))
        add(grid('crista', [[b + d * .055, b + s * .02, b - d * .055, b - s * .02]], tail_w(P[i]), cap1=b + e * h - d * .04, share='crista', ao=False, dens=1, size=(.12, .06)))
for sg, n in ((1, 'pe_e'), (-1, 'pe_d')):
    w = {n: 1}; c = V(sg * .20, 0, 0)
    add(tube('pele', [c + V(0, .09, .36), c + V(0, .085, .50), c + V(0, .055, .62), c + V(0, .05, .66)], [(.07, .08), (.085, .075), (.095, .05), 0], 8, w, share='mao', ao=False))
    for k in (-1, 0, 1): add(tube('dedo', [c + V(k * .06, .045, .58), c + V(k * .078, .055, .68), c + V(k * .086, .035, .74)], [.034, .036, .026], 5, w, tip=False, share='dedo', ao=False)); add(tube('garra', [c + V(k * .084, .042, .725), c + V(k * .09, .035, .78), c + V(k * .092, .006, .82)], [.024, .018, 0], 4, w, share='garra', ao=False))

ntri = sum(len(p.tris) for p in parts); D = pack(parts, N); print('triangulos', ntri, 'ossos', len(R.names), 'px/m', round(D), 't', round(time.time() - T0, 1))
from collections import Counter; ct = Counter()
for p in parts: ct[p.kind] += len(p.tris)
print(dict(ct))
from pintura import paint
from animacao import clips
tex = paint(parts, N, dict(hd=hd, H0=H0, HS=HS, fold=fold, XL=XL, mouth=mouth, GRIP=G, BC=BC, br=br)); Image.fromarray((tex * 255).astype('uint8')).save(AQUI + '/textura.png'); print('pintura', round(time.time() - T0, 1))
pk = raster(parts, 256, .25)[0]; kk = np.array([p.kind for p in parts] + [''])[pk]; sm = np.asarray(Image.fromarray((tex * 255).astype('uint8')).resize((256, 256), Image.BOX), float) / 255   # o que acende de noite: os olhos e o caldo da colher
gl = np.where((kk == 'olho')[..., None], sm, 0) + np.where(((kk == 'concha') & (sm[..., 1] > sm[..., 0] * 1.25))[..., None], sm * .55, 0); gl = dilate(gl, (kk == 'olho') | (kk == 'concha'), 1) * .9; Image.fromarray((np.clip(gl, 0, 1) * 255).astype('uint8')).save(AQUI + '/brilho.png')
reset(); mat = material('cuca', AQUI + '/textura.png', AQUI + '/brilho.png'); ob, arma, nt = build_mesh('cuca', parts, N, mat, R)
if '--semanim' not in sys.argv:
    for name, poses in clips(R, dict(SH=SH, EL=EL, WR=WR, FD=FD, MX=MX, GRIP=GRIP)).items(): write_action(arma, name, poses)
print('anim', round(time.time() - T0, 1))
export(AQUI + '/bruto.glb'); slim(AQUI + '/bruto.glb', AQUI + '/../pecas/cuca.glb', image=webp(tex), glow=webp(gl, 80))
bpy.ops.wm.save_as_mainfile(filepath=AQUI + '/cuca.blend', compress=True)
print('ok', round(time.time() - T0, 1), 's', nt, 'tris', os.path.getsize(AQUI + '/../pecas/cuca.glb') // 1024, 'KB')
