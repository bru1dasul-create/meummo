"""As cinco animacoes da Cuca, por codigo: pose a pose, com IK nos bracos e molas no pano, no cabelo e no rabo."""
from kit import *
S = math.sin; CO = math.cos
def ease(t): t = min(1, max(0, t)); return t * t * (3 - 2 * t)
def keys(t, ks):
    """valor em t a partir de [(tempo, valor, 'entra'|'sai'|'')], com passagem suave"""
    if t <= ks[0][0]: return np.asarray(ks[0][1], float)
    for (t0, a, *_), (t1, b, *m) in zip(ks, ks[1:]):
        if t <= t1:
            u = (t - t0) / (t1 - t0); k = m[0] if m else ''
            u = u ** 2.2 if k == 'acelera' else 1 - (1 - u) ** 2.4 if k == 'freia' else ease(u)
            return np.asarray(a, float) + (np.asarray(b, float) - np.asarray(a, float)) * u
    return np.asarray(ks[-1][1], float)
def clips(R, g):
    MX, WR, FD = g['MX'], g['WR'], g['FD']; FDd = FD * MX; up0 = V(0, 1, 0)
    PALM = .105
    def base(): return Pose(R)
    def body(p, hip=(0, 0, 0), hrot=(0, 0, 0), spine=(0, 0, 0), chest=(0, 0, 0), neck=(0, 0, 0), head=(0, 0, 0), jaw=0, lid=0, brow=0):
        E = lambda e: ry(e[1]) @ rx(e[0]) @ rz(e[2])
        p.loc['quadril'] = V(*hip); p.rot['quadril'] = E(hrot); p.rot['coluna'] = E(spine); p.rot['peito'] = E(chest); p.rot['pescoco'] = E(neck); p.rot['cabeca'] = E(head) @ rx(-jaw * .28); p.rot['mandibula'] = rx(.05 + jaw * .72); p.rot['palpebras'] = rx(lid); p.rot['sobrancelhas'] = rx(-brow * .25); p.loc['sobrancelhas'] = V(0, brow * .03, 0); p.solve()
    def hand_d(p, grip, axis, pole=(-.8, -.45, -.5), face=None, slide=0):
        """mao direita segurando a colher: grip = lugar do punho no cabo; axis = para onde vai a concha"""
        axis = norm(axis); A_ = p.O['braco_d']; f = norm(np.asarray(grip) - A_); f = norm(f - axis * np.dot(f, axis))
        T = p.arm('braco_d', 'antebraco_d', 'mao_d', np.asarray(grip) - f * PALM, pole); u0 = norm(up0 - FDd * FDd[1]); W = turn(FDd, u0, f, axis); p.world('mao_d', W); p.solve()
        r0 = V(0, 0, 1) if face is None else V(*face); fw = r0 - axis * np.dot(r0, axis); p.world('colher', turn(up0, V(0, 0, 1), axis, fw if np.linalg.norm(fw) > .05 else V(0, 1, 0))); p.loc['colher'] = up0 * slide if 0 else p.W['mao_d'].T @ (axis * slide); p.solve()
    def hand_e(p, wrist, fdir, udir=(0, 1, 0), pole=(.8, -.45, -.5), curl=0):
        p.arm('braco_e', 'antebraco_e', 'mao_e', wrist, pole); p.world('mao_e', turn(FD, norm(up0 - FD * FD[1]), norm(fdir), V(*udir))); p.rot['dedos_e'] = between(FD, norm(FD * CO(curl) - up0 * S(curl))); p.solve()
    def grab_e(p, dist, pole=(.8, -.45, -.5)):
        """a mao esquerda tambem segura o cabo, a `dist` m do punho direito (para o lado da ponta)"""
        ax = p.W['colher'] @ up0; pt = p.O['colher'] - ax * dist; A_ = p.O['braco_e']; f = norm(pt - A_); f = norm(f - ax * np.dot(f, ax) * .8)
        side = norm(np.cross(ax, f)); hand_e(p, pt - f * .115 + side * 0.0, f, ax if 0 else np.cross(f, ax), pole, 1.25)
    def feet(p, a, b, la=0, lb=0): p.loc['pe_e'] = V(0, la, a); p.loc['pe_d'] = V(0, lb, b); p.rot['pe_e'] = rx(-la * 3); p.rot['pe_d'] = rx(-lb * 3)
    # molas: osso, ponta, dureza, amortecimento, giro maximo, chao
    def springs():
        L = [('coque', V(0, .3, -.03), 260, 14, .35, None), ('cabelo_t', V(0, -.32, -.22), 110, 9, .7, None), ('cabelo_e', V(.16, -.32, .02), 110, 9, .7, None), ('cabelo_d', V(-.16, -.32, .02), 110, 9, .7, None)]
        L += [('xale_f', V(0, -.26, .10), 160, 11, .4, None), ('xale_e', V(.18, -.30, 0), 150, 10, .4, None), ('xale_t', V(0, -.42, -.12), 130, 9, .45, None), ('xale_d', V(-.18, -.30, 0), 150, 10, .4, None), ('manga_e', V(.03, -.22, .10), 120, 8, .7, None), ('manga_d', V(-.03, -.22, .10), 120, 8, .7, None)]
        for i, n in enumerate(['saia_f', 'saia_fe', 'saia_te', 'saia_t', 'saia_td', 'saia_fd']): a = i * TAU / 6; L.append((n, V(S(a) * .33, -.80, CO(a) * .36), 95, 9, .42, None))
        for i, (tx, ty, tz) in enumerate([(0, -.18, -.32), (.05, -.12, -.30), (.15, -.03, -.26), (.30, .15, -.17)]): L.append((f'rabo_{i + 1}', V(tx, ty, tz), 120, 10, .6, [.16, .11, .08, .05][i]))
        return Springs(L)
    def bake(T, fn, loop=True, drift=None):
        fps = 30; n = int(round(T * fps)); sp = springs(); out = []
        for lap in range(4 if loop else 2):
            out = []
            for k in range(n + 1 if loop else n + 1):
                t = k / n * T if (loop or lap == 1) else 0.0; p = base(); p.solve(); fn(p, t, t / T); p.rot0 = {m: p.rot[m].copy() for m in p.rot}
                if not (loop and k == n): sp.step(p, 1 / fps, V(0, 0, 0) if drift is None else drift(t))
                out.append(p)
            if loop: out[-1] = out[0]
        # emenda perfeita: o fim encosta no comeco
        return out
    STAFF = V(-.70, 0, .52)                       # onde a colher fica fincada
    def tailw(p, t, w, k=.16):
        for i in range(4): p.rot[f'rabo_{i + 1}'] = ry(k * (1 + .5 * i) * S(t * w - i * .8)) @ rx(-.05 * i * S(t * w * 1 - i) if i > 1 else 0)
    def parada(p, t, u):
        w = TAU / 3.0; br = S(2 * w * t); sw = S(w * t); lid = 1.15 * max(ease(1 - abs(t - .9) / .10), ease(1 - abs(t - 1.15) / .10)); mut = max(0, S(6 * w * t)) * ease((S(w * t - .6) - .1) * 2) * .30
        body(p, (sw * .022, -.012 + .012 * br, 0), (0, .05 * sw, .015 * sw), (.03 * br + .02, .03 * sw, .02 * sw), (.035 * br, .04 * sw, .02 * S(w * t - .5)), (.04 * S(2 * w * t - .7), .10 * S(w * t - .5), 0), (.10 + .05 * S(2 * w * t - 1.1), .16 * S(w * t - .8), .10 * S(w * t - .3)), .05 + mut, lid, .3 * S(w * t - .8))
        tailw(p, t, w, .2); hand_d(p, STAFF + V(0, .97 + .006 * br, 0), (.02 * sw, 1, .02 * S(w * t + 1)))
        hand_e(p, V(.56 + .03 * sw, 1.10 + .025 * br, .42 + .02 * S(w * t + 1)), (-.25, .25 + .1 * S(2 * w * t), 1), (-.25, 1, -.2), curl=.45 + .30 * S(4 * w * t - .5)); feet(p, 0, 0)
    def andar(p, t, u):
        w = TAU / 1.6; s1, c1 = S(w * t), CO(w * t); drop = abs(S(w * t + .4)); jaw = .10 + .08 * S(2 * w * t)
        body(p, (.055 * s1, -.045 + .055 * drop, .02 * S(2 * w * t)), (.06, .14 * c1, -.055 * s1), (.12 + .05 * S(2 * w * t), -.05 * c1, .06 * s1), (.10 + .05 * S(2 * w * t - .5), -.12 * c1, .09 * s1), (-.10, .06 * c1, -.02 * s1), (-.10 + .09 * S(2 * w * t - 1.0), .05 * c1, -.09 * s1), jaw, 0, .1)
        # a passada: o pe apoiado escorrega para tras, o outro levanta e vai para a frente
        def foot(ph):
            q = (ph / TAU) % 1; return (lerp(.17, -.13, q / .6), 0) if q < .6 else (lerp(-.13, .17, ease((q - .6) / .4)), .07 * S((q - .6) / .4 * math.pi))
        a, la = foot(w * t); b, lb = foot(w * t + math.pi); feet(p, a, b, la, lb); p.rot['saia_fe'] = rx(-.9 * max(0, a + .02)); p.rot['saia_fd'] = rx(-.9 * max(0, b + .02)); p.rot['saia_f'] = rx(-.35 * (abs(a) + abs(b)))
        q = ((t / 1.6) + .55) % 1; z, y = (lerp(.30, -.16, q / .62), 0) if q < .62 else (lerp(-.16, .30, ease((q - .62) / .38)), .16 * S((q - .62) / .38 * math.pi)); tailw(p, t, w, .28)
        hand_d(p, STAFF + V(.02, .99 + y * .9, z * .55 + .02), (-.02, 1, -.32 * z + .10)); hand_e(p, V(.55, 1.12 + .04 * c1, .40 - .13 * s1 * 1), (-.1, .15 + .2 * c1, 1), (-.35, 1, -.1), curl=.55 + .2 * s1)
    CAL = V(0, .78, 1.42)                          # o caldo do caldeirao, a frente dela
    def mexer(p, t, u):
        w = TAU / 2.4; a = w * t; sx, cz = S(a), CO(a); laugh = ease((S(a - 2.2) - .30) * 2.2)
        body(p, (.05 * sx, -.02, .05 * cz), (.03 + .05 * cz, .12 * sx, -.05 * sx), (.05 + .06 * cz, .10 * sx, -.06 * sx), (.04 + .06 * cz, .10 * sx, -.07 * sx), (.02 - .10 * laugh, .06 * sx, 0), (.10 - .13 * cz - .24 * laugh + .03 * laugh * S(a * 9), .16 + .10 * sx, .14 * S(a - .8)), .06 + laugh * (.42 + .16 * S(a * 9)), 0, .6 * laugh)
        bowl = CAL + V(.30 * sx, -.12, .26 * cz); gr = V(-.60 + .12 * sx, 1.28 + .04 * cz, .60 + .12 * cz); ax = norm(bowl - gr); hand_d(p, gr, ax, (-1, -.25, -.5), (0, 1, .3), slide=np.linalg.norm(bowl - gr) - .80)
        hand_e(p, V(.52 + .05 * S(a + 1), 1.24 + .05 * S(2 * a), .58 + .05 * CO(a)), (-.35, .15 + .15 * S(2 * a), 1), (-.35, 1, .1), (1, -.25, -.5), .35 + .35 * S(4 * a)); tailw(p, t, w, .3); feet(p, 0, 0)
    def golpe(p, t, u):
        # 0-0,7 aviso (levanta e segura tremendo) | 0,7-0,83 pancada | 0,83-1,05 segura o peso | ate 1,6 volta
        tr = .012 * S(t * 75) * ease((t - .35) / .1) * (1 - ease((t - .68) / .04)); hit = 0 if t < .83 else math.exp(-(t - .83) * 9) * S((t - .83) * 42) * .05
        hip = keys(t, [(0, (0, 0, 0)), (.16, (0, -.09, .02), 'freia'), (.45, (0, .04, -.13)), (.70, (0, .055, -.15)), (.82, (0, -.16, .20), 'acelera'), (1.06, (0, -.13, .18)), (1.6, (0, 0, 0))])
        ln = float(keys(t, [(0, 0), (.16, .16, 'freia'), (.45, -.17), (.70, -.21), (.82, .34, 'acelera'), (1.06, .30), (1.6, 0)])); yw = float(keys(t, [(0, 0), (.45, -.18), (.70, -.22), (.82, .10, 'acelera'), (1.06, .08), (1.6, 0)]))
        jaw = float(keys(t, [(0, .05), (.2, .1), (.45, .65), (.70, .75), (.80, 1.0), (1.0, .55), (1.3, .15), (1.6, .05)])); hd_ = float(keys(t, [(0, .1), (.16, .2), (.45, .12), (.70, .16), (.82, -.42, 'acelera'), (1.06, -.38), (1.6, .1)]))
        body(p, hip + V(0, hit * .5, 0), (ln * .35, yw * .4, tr), (ln + hit, yw * .5, 0), (ln * 1.1, yw * .6, tr), (-ln * .25, 0, 0), (hd_, -yw * .8, tr * 2), jaw, 0, float(keys(t, [(0, 0), (.4, -.5), (.75, -.8), (.9, .8), (1.6, 0)])))
        gr = keys(t, [(0, STAFF + V(0, .97, 0)), (.16, (-.66, .92, .48), 'freia'), (.34, (-.66, 1.55, .30)), (.50, (-.50, 2.02, -.02)), (.70, (-.46, 2.07, -.10)), (.755, (-.44, 1.92, .42)), (.82, (-.40, 1.02, .86), ''), (1.06, (-.40, .98, .85)), (1.35, (-.62, 1.05, .62)), (1.6, STAFF + V(0, .97, 0))])
        ax = keys(t, [(0, (0, 1, 0)), (.16, (.05, 1, .25), 'freia'), (.34, (-.10, 1, .05)), (.50, (.10, .62, -.70)), (.70, (.14, .48, -.90)), (.755, (.10, .85, .55)), (.82, (.24, -.58, .85)), (1.06, (.24, -.58, .84)), (1.35, (0, .75, .75)), (1.6, (0, 1, 0))])
        sl = float(keys(t, [(0, 0), (.16, 0), (.48, .50), (.70, .50), (.82, .44), (1.06, .44), (1.4, 0)])); hand_d(p, gr + V(tr, 0, tr), ax, (-1, -.25, -.1) if .3 < t < .8 else (-1, -.45, -.3), (0, .5, 1) if t < .4 or t > 1.25 else (0, 1, .4), slide=sl)
        # a outra mao aponta a garra para a vitima no aviso e vai para tras na pancada
        we = keys(t, [(0, (.56, 1.10, .42)), (.16, (.50, 1.00, .40), 'freia'), (.45, (.60, 1.46, .62)), (.70, (.58, 1.50, .66)), (.82, (.78, 1.22, -.18)), (1.06, (.76, 1.18, -.16)), (1.6, (.56, 1.10, .42))]); wd = keys(t, [(0, (-.25, .3, 1)), (.45, (-.25, .45, 1)), (.70, (-.28, .5, 1)), (.82, (.8, .1, -.5)), (1.06, (.8, .1, -.5)), (1.6, (-.25, .3, 1))])
        hand_e(p, we + V(0, tr, 0), wd, (-.25, 1, -.2), (1, -.35, -.3), curl=float(keys(t, [(0, .35), (.2, .9), (.45, -.1), (.7, -.2), (.82, .5), (1.6, .35)])))
        st = float(keys(t, [(0, 0), (.45, 0), (.70, -.04), (.82, .16, 'acelera'), (1.1, .16), (1.45, 0), (1.6, 0)])); feet(p, st, 0, .05 * math.exp(-((t - .74) / .05) ** 2), 0); tailw(p, t, 0, 0); p.rot['rabo_1'] = rx(float(keys(t, [(0, 0), (.45, .03), (.70, .05), (.85, .50), (1.15, .25), (1.6, 0)]))); p.rot['saia_f'] = rx(-max(0, st) * 1.2); p.rot['saia_fe'] = rx(-max(0, st) * 1.4)
    def cantar(p, t, u):
        w = TAU / 3.2; s1 = S(w * t); vib = S(w * t * 16) * .06; op = .62 + .22 * S(2 * w * t - .6) + vib
        body(p, (.07 * s1, .02 * abs(S(w * t)), -.05), (-.05, .06 * s1, -.05 * s1), (-.15, .05 * s1, .07 * s1), (-.12, .05 * s1, .09 * s1), (-.12, .10 * s1, .05 * s1), (-.18 + .05 * S(2 * w * t), .16 * s1, .16 * S(w * t - .3)), op, .75 + .25 * S(2 * w * t), .9)
        b = .06 * S(2 * w * t - .5); hand_d(p, V(-.74 + .05 * s1, 1.72 + b - .07 * s1, .34), (-.30 + .12 * s1, 1, .12), (-.6, -.8, -.3)); hand_e(p, V(.76 + .05 * s1, 1.70 + b + .07 * s1, .30), (.42, .85, .35), (-.85, .3, -.30), (.6, -.8, -.3), curl=-.15 + .25 * S(4 * w * t)); tailw(p, t, w, .35); feet(p, 0, 0)
    drag = lambda t: V(0, 0, -4.5)
    return {'parada': bake(3.0, parada), 'andar': bake(1.6, andar, drift=drag), 'mexer': bake(2.4, mexer), 'golpe': bake(1.6, golpe, loop=False), 'cantar': bake(3.2, cantar)}
