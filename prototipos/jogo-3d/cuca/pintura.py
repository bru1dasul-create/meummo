from kit import *
TINTA = '#24132c'
def paint(parts, N, g):
    pid, pos, nor, q = raster(parts, N); ao = bake_ao(parts, N); mask = pid >= 0
    kinds = np.array([p.kind for p in parts] + ['']); K = kinds[pid]; out = np.zeros((N, N, 3)) + .2
    has_ao = np.array([p.ao for p in parts] + [False])[pid]
    n1, n2 = noise(pos, 6), noise(pos, 22); hp = (pos - g['H0']) / g['HS']   # posicao na cabeca
    def do(names, fn):
        m = np.isin(K, names if isinstance(names, (list, tuple)) else [names])
        if m.any(): out[m] = np.clip(fn(pos[m], q[m], nor[m], n1[m], n2[m], hp[m], pid[m]), 0, 1)
    base = lambda P, h: np.broadcast_to(hexc(h), P.shape).copy()
    def dress(P, q_, n, a, b, h, i):
        ang = np.arctan2(P[:, 0], P[:, 2] + .02 + .1 * smooth(.6, 0, P[:, 1]) * smooth(.15, -.35, P[:, 2])); f = g['fold'](ang); y = P[:, 1]
        c = base(P, '#6d3f86'); c = mix(c, '#92599f', smooth(.1, 1, f) * .75); c = mix(c, '#47285f', smooth(-.1, -.9, f) * .85)
        c = mix(c, '#3c2152', smooth(.62, .05, y) * .55); w = .10 + .09 * smooth(.9, .2, y); c = mix(c, TINTA, smooth(-1 + w * 1.4, -1 + w * .5, f) * smooth(1.0, .75, y + a * .15) * .95)
        # listra da barra: ziguezague dourado, e o barro que ela arrasta
        zz = np.abs(((ang * 22 / TAU) % 1) - .5) * 2; yb = .245 + .05 * zz; c = mix(c, '#c9982f', line(y - yb, .016, .006)); c = mix(c, '#2f1c48', line(y - .185, .010, .005)); c = mix(c, '#2f1c48', line(y - .325, .010, .005))
        mud = smooth(.02, -.03, y - .05 - .13 * a * b * 2); c = mix(c, '#6b4f36', mud * .85)
        for a0, y0, w_, col in ((2.35, .52, .13, '#a3324c'), (-1.75, .34, .11, '#3f7f6d'), (1.25, .30, .10, '#c97a2c')):   # remendos costurados
            dx = (np.angle(np.exp(1j * (ang - a0)))) * .46; dy = y - y0; r = np.maximum(np.abs(dx + dy * .15), np.abs(dy - dx * .1)); c = mix(c, col, smooth(w_ + .003, w_ - .003, r)); c = mix(c, TINTA, line(r - w_, .007, .004))
            st = (np.where(np.abs(dx) > np.abs(dy), dy, dx) / .045) % 1; c = mix(c, '#f3dca0', line(r - w_ * .80, .007, .003) * (st < .55))
        return c
    do(['vestido', 'corpete'], dress)
    def apron(P, q_, n, a, b, h, i):
        ang = np.arctan2(P[:, 0], P[:, 2] + .02); y = P[:, 1]; u = q_[:, 0] * 2 - 1; c = base(P, '#f0dfae'); c = mix(c, '#d9bf86', smooth(.45, .95, a) * .55); c = mix(c, '#fff3cf', smooth(.4, 1, g['fold'](ang)) * .5)
        c = mix(c, '#a5845a', smooth(-.45, -1, g['fold'](ang)) * .6); xw = ang * (.27 + .33 * (1 - y))
        r = np.full(len(P), 9.); s = .135; row = np.round(y / (s * .5))   # bolinhas roxas
        for d in (-1, 0, 1):
            rr = row + d; cx = np.round(xw / s - .5 * (rr % 2)) * s + .5 * (rr % 2) * s; r = np.minimum(r, np.hypot(xw - cx, y - rr * s * .5))
        c = mix(c, '#8b3f79', smooth(.034, .029, r)); 
        for x0, y0, r0 in ((.10, .66, .085), (-.13, .40, .11), (.16, .34, .05), (-.05, .85, .05)):   # caldo respingado
            d = np.hypot(xw - x0, (y - y0) * .85) + (b - .5) * .05; c = mix(c, '#6fae35', smooth(r0, r0 - .012, d) * .85); c = mix(c, '#3e6b1f', line(d - r0, .006, .004) * .8)
        drip = np.minimum(np.abs(xw + .13) + (y > .40) * 1 + (y < .24), np.abs(xw - .10) + (y > .66) + (y < .53)); c = mix(c, '#6fae35', smooth(.016, .011, drip) * .85)
        e = np.minimum(1 - np.abs(u), 9) ; L = q_[:, 1].max(); c = mix(c, '#b99a5e', smooth(.13, .10, e) * .5); c = mix(c, '#8a6a3a', line(e - .13, .018, .012) * ((y / .035) % 1 < .6)); c = mix(c, '#8a6a3a', line(L - q_[:, 1] - .045, .006, .003) * ((xw / .035) % 1 < .6))
        c = mix(c, '#7b6844', smooth(.12, .0, L - q_[:, 1]) * .5); return mix(c, TINTA, smooth(.035, .015, e) * .9)
    do('avental', apron)
    do('cordao', lambda P, q_, n, a, b, h, i: mix(mix(base(P, '#c8923a'), '#8a5a1e', smooth(.3, -.3, np.sin(q_[:, 0] * TAU * 26 + q_[:, 1] * 60))), TINTA, smooth(-.75, -.95, np.sin(q_[:, 0] * TAU * 26 + q_[:, 1] * 60)) * .8))
    def shawl(P, q_, n, a, b, h, i):
        t = q_[:, 1] / g['XL']; u = q_[:, 0]; inner = q_[:, 1] > 1.6 * g['XL'] ; inn = smooth(1.02, 1.15, t)
        # croche em ziguezague: listras grossas, uma fileira de furinhos na emenda e o ponto miudo dentro
        zz = np.abs(((u * 18) % 1) - .5) * 2; row = t * 8.6 + .55 * zz * smooth(.02, .2, t) + .2; ri = np.floor(row); rf = row - ri
        cols = np.array([hexc(x) for x in ('#f0ae28', '#d07f20', '#fff0c8', '#8e3b7c')]); c = cols[np.array([0, 1, 0, 0, 2, 3, 2, 0, 1, 0, 0, 0])[np.clip(ri, 0, 11).astype(int)]]
        st = np.sin(u * TAU * 144 + np.where(rf > .5, 1, -1) * 1.2); c = mix(c, c * .84, (st > .2) * .8 * smooth(.08, .16, rf) * smooth(.92, .84, rf)); c = mix(c, np.minimum(c * 1.12, 1), smooth(.28, .5, rf) * smooth(.72, .5, rf) * .8)
        hole = np.hypot(((u * 90) % 1 - .5) * .9, (np.minimum(rf, 1 - rf)) * 2.2); c = mix(c, c * np.array([.62, .45, .45]), smooth(.16, .06, np.minimum(rf, 1 - rf)) * .8); c = mix(c, '#4a2316', smooth(.34, .20, hole))
        ang = u * TAU; f = np.cos(11 * ang + 1.2 * np.sin(2 * ang)); c = mix(c, c * np.array([.62, .50, .62]), smooth(-.45, -1, f) * smooth(.45, .9, t) * .7)
        ax = np.angle(np.exp(1j * (np.arctan2(P[:, 0], P[:, 2] + .05) - 2.55))) * .42; dy = P[:, 1] - 1.42; r = np.maximum(np.abs(ax + .2 * dy), np.abs(dy - .2 * ax) * .8)   # remendo roxo
        pt = mix(base(P, '#7a3f9d'), '#a566c4', ((ax / .035) % 1 < .3) * .5); c = c + (pt - c) * smooth(.098, .093, r)[:, None]; c = mix(c, TINTA, line(r - .096, .007, .004)); st = (np.where(np.abs(ax) > np.abs(dy) * .8, dy, ax) / .04) % 1; c = mix(c, '#ffe9b0', line(r - .076, .006, .003) * (st < .55))
        return mix(c, '#5b3413', inn * .85)
    do('xale', shawl)
    do(['franja', 'no'], lambda P, q_, n, a, b, h, i: mix(mix(base(P, '#e09a20'), '#8a4a12', smooth(.3, -.6, np.sin(q_[:, 0] * TAU * 3 + q_[:, 1] * 12)) * .75), '#fbd263', smooth(.7, 1, np.sin(q_[:, 0] * TAU * 3 + q_[:, 1] * 12)) * .6))
    # pele de jacare
    def scales(c, u, v, su, sv, k=.55, dark='#2c4d22'):
        r = np.floor(v / sv); x = (u / su + .5 * (r % 2)) % 1 - .5; y = (v / sv) % 1; d = np.hypot(x, (y - .1) * .8); return mix(c, dark, line(d - .52, .07, .05) * (y > .05) * k)
    def head(P, q_, n, a, b, h, i):
        x, y, z = h.T; ax = np.abs(x); mo = g['mouth'](z); up = y - mo; pal = (q_[:, 0] > .80); 
        c = base(P, '#5f9c3b'); c = mix(c, '#7cbb49', smooth(.3, 1, n[:, 1]) * .6); c = mix(c, '#3f7432', smooth(.45, .9, a) * .5); c = mix(c, '#b9c95c', smooth(.055, .005, up) * .9)
        sc = scales(c, x, z, .062, .058, .6) ; c = np.where((n[:, 1] > .45)[:, None], sc, scales(c, y, z, .05, .058, .45))
        c = mix(c, '#30562a', smooth(.030, .010, np.abs(ax - .058 - .02 * smooth(.3, .1, z))) * (z > .16) * (z < .56) * (n[:, 1] > .5) * .55)  # as duas quilhas do focinho
        for z0 in (.20, .27, .345, .42, .50): c = mix(c, TINTA, line(z - z0 - .02 * np.cos(x * 30), .0055, .004) * smooth(.105, .06, ax) * (n[:, 1] > .45) * .7)     # rugas do nariz
        nd = np.hypot((ax - .056) * 1.0, (z - .690) * 1.25); c = mix(c, '#8fcb57', smooth(.062, .04, nd) * .6); c = mix(c, '#170b18', smooth(.027, .023, nd) * (n[:, 1] > -.2))
        ey = np.hypot(ax - .10, z - .085); c = mix(c, '#2f5230', smooth(.165, .10, ey) * .8)                                                            # olheiras
        for r0 in (.135, .165): c = mix(c, TINTA, line(ey - r0, .005, .004) * (z > .09) * (ax > .04) * (y < .15) * .8)
        c = mix(c, TINTA, smooth(.016, .007, up) * .95); c = mix(c, TINTA, line(y - mo - .035 - (z - .0) * .3, .006, .004) * (z < .02) * (z > -.12) * .8)
        return np.where(pal[:, None], hexc('#7a2436') * (.8 + .3 * a[:, None]), c)
    do(['cabeca'], head)
    def jaw(P, q_, n, a, b, h, i):
        x, y, z = h.T; top = q_[:, 0] > .70; c = base(P, '#e3cf6b'); c = mix(c, '#c2ab4a', smooth(.4, .9, a) * .5); mo = np.interp(z, [-.14, -.06, .03, .10, .18, .27, .36, .46, .55, .63, .69], [-.10, -.10, -.082, -.060, -.048, -.050, -.064, -.058, -.042, -.042, -.050]); d = mo - y
        c = mix(c, '#8aab48', smooth(.045, .015, d) * .9); c = scales(c, x, z, .07, .05, .35, '#8a6a22'); 
        for z0 in (-.10, -.03, .04, .11): c = mix(c, '#6d4a1c', line(z - z0 - .02 * np.cos(x * 14), .006, .004) * (d > .05) * .8)
        c = mix(c, TINTA, smooth(.013, .005, d) * .95); return np.where(top[:, None], hexc('#6b1c30') * (.8 + .3 * a[:, None]), c)
    do('queixo', jaw)
    do('lingua', lambda P, q_, n, a, b, h, i: mix(base(P, '#e0687a'), '#a03a55', line(P[:, 0], .010, .006)))
    do('pescoco', lambda P, q_, n, a, b, h, i: mix(mix(mix(base(P, '#5b9439'), '#d8c463', smooth(.1, -.45, n[:, 1])), '#3c6a30', line((q_[:, 1] / .055) % 1 - .5, .10, .08) * .7), '#2c1c3c', smooth(.12, .0, q_[:, 1]) * .6))
    def lid(P, q_, n, a, b, h, i):
        t = q_[:, 1] / max(q_[:, 1].max(), 1e-6); c = mix(base(P, '#4f8a35'), '#7a5a94', smooth(.45, .85, t) * .75); c = mix(c, TINTA, line((t * 5.0) % 1 - .5, .07, .06) * (t > .25) * (t < .7) * .8); return mix(c, TINTA, smooth(.80, .86, t))
    do('palpebra', lid)
    do('verruga', lambda P, q_, n, a, b, h, i: mix(base(P, '#c0b04e'), '#7d6a2c', smooth(.3, -.4, n[:, 1])))
    do(['calombo'], lambda P, q_, n, a, b, h, i: scales(mix(base(P, '#578f38'), '#2a4a2c', smooth(.35, -.5, n[:, 1]) * .5), q_[:, 0] * .5, q_[:, 1], .062, .05, .55))
    def eye(P, q_, n, a, b, h, i):
        x, y = q_.T; r = np.hypot(x, y); c = base(P, '#ffd23f'); c = mix(c, '#ff8a1c', smooth(.85, .45, r)); c = mix(c, '#e2470f', smooth(.5, .1, r) * .5); c = mix(c, '#8a2a10', line(r - .80, .03, .03)); c = mix(c, '#3a1518', smooth(.82, .90, r))
        for k in range(12): an = k * TAU / 12 + .3; c = mix(c, '#c2450f', line(x * math.sin(an) - y * math.cos(an), .012, .02) * (x * math.cos(an) + y * math.sin(an) > .3) * (r < .7) * .7)
        c = mix(c, '#150810', smooth(1.0, .90, (np.abs(x) / .17) ** 1.5 + (np.abs(y) / .66) ** 1.7)); return mix(c, '#fffdf0', smooth(.17, .14, np.hypot(x + .27, y - .24)))
    do('olho', eye)
    do('dente', lambda P, q_, n, a, b, h, i: mix(base(P, '#ffffff'), '#e8cf94', smooth(.45, 0, q_[:, 1] / q_[:, 1].max()) * .7))
    # cabelo: mecha com risco de tinta
    def hair(P, q_, n, a, b, h, i):
        t = q_[:, 1] / max(q_[:, 1].max(), 1e-6); u = q_[:, 0] * TAU; w = np.sin(u * 6 + 1.6 * np.sin(t * 5)) * (.75 + .25 * np.sin(u * 2 + 1)); c = base(P, '#fff8e8'); c = mix(c, '#d3c6c4', smooth(.1, -.8, w) * .8); c = mix(c, '#5f4c62', smooth(-.88, -.98, w) * smooth(1.0, .7, t) * .85); c = mix(c, '#a899a4', smooth(.25, 0, t) * .7); return c
    do(['mecha', 'sobrancelha'], hair)
    def scalp(P, q_, n, a, b, h, i):
        w = np.sin(q_[:, 0] * TAU * 13 + 2 * np.sin(q_[:, 1] * 9)); c = mix(base(P, '#ddd2cc'), '#a3949e', smooth(.2, -.8, w) * .8); return mix(c, '#5f4c62', smooth(-.85, -.97, w) * .9)
    do('cabelo', scalp)
    def bun(P, q_, n, a, b, h, i):
        w = np.sin(q_[:, 0] * TAU * 2 + q_[:, 1] * 34); c = mix(base(P, '#fff8e8'), '#cbbcbc', smooth(.25, -.7, w) * .85); return mix(c, '#5f4c62', smooth(-.80, -.95, w) * .9)
    do('coque', bun)
    do('graveto', lambda P, q_, n, a, b, h, i: mix(base(P, '#9a6232'), '#4d2c1a', smooth(.1, -.6, np.sin(q_[:, 0] * TAU * 2 + q_[:, 1] * 30)) * .8))
    do('folha', lambda P, q_, n, a, b, h, i: mix(mix(base(P, '#6fc23a'), '#3d8a2c', smooth(.4, .6, q_[:, 0])), '#2c5a22', smooth(.02, 0, np.abs(q_[:, 0] - .5))))
    # manga: roxa com punho dourado e avesso escuro
    def sleeve(P, q_, n, a, b, h, i):
        L = q_[:, 1]; u = q_[:, 0] * TAU; f = np.cos(5 * u + 1.5 * np.sin(L * 9)); c = mix(mix(base(P, '#744690'), '#9a63ad', smooth(.1, 1, f) * .7), '#47285f', smooth(0, -1, f) * .8); c = mix(c, TINTA, smooth(-.90, -.98, f) * smooth(.30, .5, L) * .9); E = .775
        d = E - L; c = mix(c, '#d9a02c', smooth(.085, .080, d) * smooth(.018, .022, d)); c = mix(c, TINTA, line(d - .085, .006, .004)); c = mix(c, '#8e3b7c', line(d - .052, .011, .006) * ((u * 3) % 1 < .6))
        c = mix(c, TINTA, line((L - .36) / .02 - np.sin(u * 2), .30, .2) * .55); return mix(c, mix(base(P, '#6e2550'), '#1d0d26', smooth(0, -.16, d)), smooth(.012, -.004, d)) if 0 else np.where((d < .004)[:, None], mix(base(P, '#7a2a57'), '#1d0d26', smooth(-.01, -.15, d)), c)
    do('manga', sleeve)
    def skin(P, q_, n, a, b, h, i):
        c = mix(base(P, '#69a83f'), '#3f7432', smooth(.45, .9, b) * .4); c = scales(c, q_[:, 0] * .30, q_[:, 1], .042, .036, .6); return mix(c, '#2e5528', smooth(.35, 0, np.abs(q_[:, 0] - .75) * 0 + 1) * 0)
    do('pele', skin)
    do('dedo', lambda P, q_, n, a, b, h, i: mix(mix(base(P, '#76b545'), '#c5d46a', 0 * a), '#2f5a28', line((q_[:, 1] / .045) % 1 - .5, .12, .08) * .75))
    do('garra', lambda P, q_, n, a, b, h, i: mix(base(P, '#fff0c4'), '#8a5a2c', smooth(.45, 0, q_[:, 1] / q_[:, 1].max()) * .9))
    do('cabo', lambda P, q_, n, a, b, h, i: mix(mix(base(P, '#b87434'), '#dc9a4e', smooth(.2, .9, np.sin(q_[:, 0] * TAU * 2 + 3 * np.sin(q_[:, 1] * 5))) * .7), '#5e3218', smooth(-.75, -.95, np.sin(q_[:, 0] * TAU * 2 + 3 * np.sin(q_[:, 1] * 5))) * .8))
    def ladle(P, q_, n, a, b, h, i):
        d = P - g['BC']; r = np.hypot(d[:, 0], d[:, 1] / 1.18); inside = (d[:, 2] > -.045) & (r < g['br'] * .86); c = mix(base(P, '#b06c30'), '#7a431d', line((r / .035 + a * 1.5) % 1 - .5, .12, .1) * .6); c = mix(c, '#d99a50', smooth(-.02, .02, d[:, 2]) * .7); 
        gr = mix(base(P, '#9be83a'), '#d9ff7a', smooth(.075, .05, np.hypot(d[:, 0] + .03, d[:, 1] - .04))); gr = mix(gr, '#4f9a1e', line(r - g['br'] * .70, .012, .006)); return np.where(inside[:, None], gr, c)
    do('concha', ladle)
    def tail(P, q_, n, a, b, h, i):
        c = mix(base(P, '#5a963a'), '#ddc968', smooth(-.15, -.6, n[:, 1])); c = np.where((n[:, 1] > -.3)[:, None], scales(c, q_[:, 0] * .8, q_[:, 1], .09, .075, .7), mix(c, '#8a6a22', line((q_[:, 1] / .075) % 1 - .5, .08, .06) * .8)); return mix(c, '#37662c', line((q_[:, 1] / .30) % 1 - .5, .16, .04) * (n[:, 1] > -.1) * .55)
    do('rabo', tail)
    do('crista', lambda P, q_, n, a, b, h, i: mix(base(P, '#2f6a34'), '#a7cf55', smooth(.3, 1, q_[:, 1] / q_[:, 1].max()) * .8))
    # sombra de contato fria + clareada de cima
    k = np.where(has_ao, np.clip(ao * 1.25 - .05, 0, 1), 1.0); sh = smooth(.25, .95, k)[..., None]; cold = out * np.array([.42, .36, .56]); out[:] = cold + (out - cold) * sh
    return np.clip(dilate(out, mask, 6), 0, 1)
