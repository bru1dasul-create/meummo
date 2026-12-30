"""kit: o ferramental de bicho em 3D por codigo. Malha por aneis (lofts), UV em retangulos, pintura no espaco 3D,
esqueleto com ossos "sem giro" (eixos do mundo), IK de dois ossos, molas para pano/cabelo/rabo e exportacao GLB pelo Blender.
Coordenadas do kit = as do jogo: metros, Y para cima, frente +Z. (Blender: x, -z, y.)"""
import math, json, struct, io
import numpy as np
import bpy, mathutils
from mathutils.bvhtree import BVHTree
from PIL import Image

TAU = math.tau
V = lambda *a: np.array(a, float)
def smooth(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def norm(v):
    v = np.asarray(v, float); return v / max(1e-9, np.linalg.norm(v))
def lerp(a, b, t): return a + (b - a) * t
def catmull(pts, n):
    """n+1 pontos numa curva suave que passa por pts"""
    pts = np.asarray(pts, float); m = len(pts); out = []
    for i in range(n + 1):
        u = i / n * (m - 1); k = min(int(u), m - 2); f = u - k
        p0, p1, p2, p3 = pts[max(k - 1, 0)], pts[k], pts[k + 1], pts[min(k + 2, m - 1)]
        out.append(0.5 * ((2 * p1) + (-p0 + p2) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (-p0 + 3 * p1 - 3 * p2 + p3) * f ** 3))
    return np.array(out)

# ---------- pecas ----------
class Part:
    """v: pontos; uv: 0..1 no retangulo da peca; q: 2 numeros por ponto para a pintura; tris; w: lista de {osso: peso}"""
    def __init__(s, kind, v, uv, q, tris, w, dens=1.0, share=None, size=None, flat=False, merge=True, ao=True):
        s.kind, s.v, s.uv, s.q, s.tris, s.dens, s.share, s.flat, s.merge, s.ao = kind, np.asarray(v, float), np.asarray(uv, float), np.asarray(q, float), np.asarray(tris, int), dens, share, flat, merge, ao
        s.w = [w] * len(s.v) if isinstance(w, dict) else ([w(p) for p in s.v] if callable(w) else w)
        s.size = size
def grid(kind, P, w, closed=True, cap0=None, cap1=None, q=None, flip=False, **k):
    """P[anel][ponto]. closed: fecha em volta (a emenda e repetida). cap: ponto que fecha a ponta."""
    P = np.asarray(P, float); rows = [r for r in P]
    if cap0 is not None: rows.insert(0, np.repeat([cap0], P.shape[1], 0))
    if cap1 is not None: rows.append(np.repeat([cap1], P.shape[1], 0))
    P = np.array(rows)
    if closed: P = np.concatenate([P, P[:, :1]], 1)
    nr, ns = P.shape[:2]; idx = lambda r, s_: r * ns + s_
    seg = np.linalg.norm(np.diff(P, axis=0), axis=2).mean(1); L = np.concatenate([[0], np.cumsum(seg)]); L1 = max(L[-1], 1e-6)
    C = np.linalg.norm(np.diff(P, axis=1), axis=2).sum(1).max()
    uv = [(s_ / (ns - 1), L[r] / L1) for r in range(nr) for s_ in range(ns)]
    qq = [((s_ / (ns - 1)), L[r]) for r in range(nr) for s_ in range(ns)] if q is None else q(nr, ns, L)
    tris = []
    for r in range(nr - 1):
        for s_ in range(ns - 1):
            a, b, c, d = idx(r, s_), idx(r, s_ + 1), idx(r + 1, s_ + 1), idx(r + 1, s_)
            t = []
            if not (r == 0 and cap0 is not None): t.append((a, b, c))
            if not (r == nr - 2 and cap1 is not None): t.append((a, c, d))
            if r == 0 and cap0 is not None and t == [(a, c, d)]: pass
            tris += [(x, z, y) for x, y, z in t] if flip else t
    orient = k.pop('orient', True); part = Part(kind, P.reshape(-1, 3), uv, qq, tris, w, size=k.pop('size', (C, L1)), **k)
    if closed and orient:  # as faces olham para fora do eixo dos aneis
        ctr = P[:, :-1].mean(1); a, b, c = (part.v[part.tris[:, i]] for i in range(3)); n = np.cross(b - a, c - a); r = part.tris // ns
        if (n * ((a + b + c) / 3 - (ctr[r[:, 0]] + ctr[r[:, 1]] + ctr[r[:, 2]]) / 3)).sum() < 0: part.tris = part.tris[:, [0, 2, 1]]
    return part
def frames(path, up=V(0, 1, 0)):
    path = np.asarray(path, float); T = np.gradient(path, axis=0); out = []
    for t in T:
        t = norm(t); s = np.cross(up, t); s = norm(s if np.linalg.norm(s) > 1e-4 else np.cross(V(0, 0, 1), t)); out.append((s, np.cross(t, s), t))
    return out
def tube(kind, path, radii, n, w, up=V(0, 1, 0), tip=True, root=False, shape=None, a0=0.0, **k):
    """tubo ao longo de path; radii: r ou (rs, ru) por anel. tip: termina em ponta no ultimo ponto."""
    path = np.asarray(path, float); F = frames(path, up); rows = []
    m = len(path) - (1 if tip else 0)
    for i in range(m):
        r = radii[i]; rs, ru = r if np.ndim(r) else (r, r); s, u, _ = F[i]
        ring = []
        for j in range(n):
            a = a0 + j / n * TAU; c, d = math.cos(a), math.sin(a)
            if shape: c, d = shape(c, d, i)
            ring.append(path[i] + s * c * rs + u * d * ru)
        rows.append(ring)
    return grid(kind, rows, w, cap1=path[-1] if tip else None, cap0=path[0] if root else None, **k)
def ball(kind, c, r, n, m, w, rot=None, **k):
    c = np.asarray(c, float); r = np.broadcast_to(r, 3); rot = np.eye(3) if rot is None else rot
    pt = lambda th, a: c + rot @ (V(math.sin(th) * math.cos(a), math.cos(th), math.sin(th) * math.sin(a)) * r)
    rows = [[pt(math.pi * i / m, -j / n * TAU) for j in range(n)] for i in range(1, m)]
    return grid(kind, rows, w, cap0=pt(0, 0), cap1=pt(math.pi, 0), **k)
def outward(part, center=None):
    """vira os triangulos para fora do centro (peca convexa)"""
    c = part.v.mean(0) if center is None else center
    a, b, d = (part.v[part.tris[:, i]] for i in range(3)); n = np.cross(b - a, d - a)
    if ((n * ((a + b + d) / 3 - c)).sum() < 0): part.tris = part.tris[:, [0, 2, 1]]
    return part

# ---------- atlas ----------
def pack(parts, N, pad=4):
    rects = {}
    for p in parts:
        key = p.share or id(p); w, h = p.size; w, h = w * p.dens, h * p.dens
        if key not in rects or w * h > rects[key][0] * rects[key][1]: rects[key] = (w, h)
    lo, hi, best = 10, 4000, None
    def attempt(D):
        it = sorted(((max(6, w * D) + pad, max(6, h * D) + pad, k) for k, (w, h) in rects.items()), key=lambda r: -min(r[0], r[1]) if 0 else -r[1])
        # skyline: poe cada retangulo no ponto mais baixo em que cabe (deitado ou de pe)
        sky = [(0, 0, N)]; out = {}
        for w, h, k in sorted(it, key=lambda r: -max(r[0], r[1])):
            cand = None
            for turn in (0, 1):
                ww, hh = (h, w) if turn else (w, h)
                for x0, _, _ in sky:
                    if x0 + ww > N: continue
                    y = max(s[1] for s in sky if s[0] < x0 + ww and s[0] + s[2] > x0)
                    if y + hh <= N and (cand is None or y + hh < cand[0]): cand = (y + hh, x0, y, ww, hh, turn)
            if cand is None: return None
            _, x, y, ww, hh, turn = cand; out[k] = (x, y, ww - pad, hh - pad, turn); ns = []
            for s in sky:
                a, b = s[0], s[0] + s[2]
                if b <= x or a >= x + ww: ns.append(s); continue
                if a < x: ns.append((a, s[1], x - a))
                if b > x + ww: ns.append((x + ww, s[1], b - x - ww))
            ns.append((x, y + hh, ww)); sky = sorted(ns)
        return out
    for _ in range(18):
        D = (lo + hi) / 2; r = attempt(D)
        if r: best, lo = (D, r), D
        else: hi = D
    D, r = best
    for p in parts:
        x, y, w, h, turn = r[p.share or id(p)]; uv = p.uv[:, ::-1] if turn else p.uv
        p.px = np.stack([x + pad / 2 + uv[:, 0] * w, y + pad / 2 + uv[:, 1] * h], 1)
    return D
def raster(parts, N, scale=1.0):
    """para cada ponto da textura: a peca, a posicao 3D, a normal e o q"""
    pid = -np.ones((N, N), int); pos = np.zeros((N, N, 3)); nor = np.zeros((N, N, 3)); qq = np.zeros((N, N, 2))
    for i, p in enumerate(parts):
        px = p.px * scale; nv = vnormals(p)
        for t in p.tris:
            A = px[t]; x0, y0 = np.floor(A.min(0) - 1.2).astype(int); x1, y1 = np.ceil(A.max(0) + 1.2).astype(int)
            x0, y0 = max(x0, 0), max(y0, 0); X, Y = np.meshgrid(np.arange(x0, min(x1, N - 1) + 1) + .5, np.arange(y0, min(y1, N - 1) + 1) + .5)
            (ax, ay), (bx, by), (cx, cy) = A; d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
            if abs(d) < 1e-9: continue
            u = ((by - cy) * (X - cx) + (cx - bx) * (Y - cy)) / d; v = ((cy - ay) * (X - cx) + (ax - cx) * (Y - cy)) / d; w = 1 - u - v
            m = (u > -1e-3) & (v > -1e-3) & (w > -1e-3)
            if not m.any(): continue
            B = np.stack([u[m], v[m], w[m]], 1); yy, xx = (Y[m] - .5).astype(int), (X[m] - .5).astype(int)
            pid[yy, xx] = i; pos[yy, xx] = B @ p.v[t]; qq[yy, xx] = B @ p.q[t]; nor[yy, xx] = B @ nv[t]
    return pid, pos, nor, qq
def vnormals(p):
    if getattr(p, '_n', None) is not None: return p._n
    a, b, c = (p.v[p.tris[:, i]] for i in range(3)); fn = np.cross(b - a, c - a); acc = {}
    keys = [tuple(k) for k in np.round(p.v * 1e4).astype(int)]
    for t, n in zip(p.tris, fn):
        for i in t: acc[keys[i]] = acc.get(keys[i], 0) + n
    p._n = np.array([norm(acc.get(k, V(0, 1, 0))) for k in keys]); return p._n
def dilate(img, mask, n=6):
    img, mask = img.copy(), mask.copy()
    for _ in range(n):
        s = np.zeros_like(img); c = np.zeros(mask.shape)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (-1, -1), (1, -1), (-1, 1)):
            m = np.roll(mask, (dy, dx), (0, 1)); s += np.roll(img, (dy, dx), (0, 1)) * m[..., None]; c += m
        new = (~mask) & (c > 0); img[new] = s[new] / c[new][:, None]; mask |= new
    return img
def bake_ao(parts, N, n_small=256, rays=28, dist=0.45):
    """sombra de contato (quanto cada ponto enxerga em volta), na textura pequena e depois ampliada"""
    vs, ts, off = [], [], 0
    for p in parts: vs += [tuple(v) for v in p.v]; ts += [tuple(int(i) + off for i in t) for t in p.tris]; off += len(p.v)
    bvh = BVHTree.FromPolygons(vs, ts); pid, pos, nor, _ = raster(parts, n_small, n_small / N); out = np.ones((n_small, n_small)); mask = pid >= 0
    rng = np.random.default_rng(3); dirs = rng.normal(size=(rays, 3)); dirs /= np.linalg.norm(dirs, axis=1)[:, None]
    for y, x in zip(*np.nonzero(mask)):
        if not parts[pid[y, x]].ao: continue
        n = norm(nor[y, x]); o = pos[y, x] + n * .012; hit = 0.0
        for d in dirs:
            d2 = norm(d + n * 1.02); h = bvh.ray_cast(o, d2, dist)
            if h[0] is not None: hit += 1 - h[3] / dist
        out[y, x] = 1 - hit / rays
    out = dilate(out[..., None], mask, 4)[..., 0]
    im = Image.fromarray((np.clip(out, 0, 1) * 255).astype('uint8')).resize((N, N), Image.BICUBIC)
    return np.asarray(im, float) / 255
_perm = np.random.default_rng(7).random((64, 64, 64))
def noise(P, f):
    """ruido suave 3D (0..1)"""
    p = np.asarray(P) * f + 100; i = np.floor(p).astype(int); u = p - i; u = u * u * (3 - 2 * u); r = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (u[..., 0] if dx else 1 - u[..., 0]) * (u[..., 1] if dy else 1 - u[..., 1]) * (u[..., 2] if dz else 1 - u[..., 2])
                r = r + w * _perm[(i[..., 0] + dx) % 64, (i[..., 1] + dy) % 64, (i[..., 2] + dz) % 64]
    return r
def hexc(h): h = h.lstrip('#'); return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])
def mix(c, col, m): 
    col = hexc(col) if isinstance(col, str) else col; return c + (col - c) * np.clip(m, 0, 1)[..., None]
def line(d, w, soft): return 1 - smooth(w - soft, w + soft, np.abs(d))

# ---------- esqueleto e pose ----------
def rx(a): c, s = math.cos(a), math.sin(a); return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])
def ry(a): c, s = math.cos(a), math.sin(a); return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
def rz(a): c, s = math.cos(a), math.sin(a); return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])
def frame(d, side):
    d = norm(d); s = norm(np.asarray(side) - d * np.dot(side, d)); return np.stack([d, s, np.cross(d, s)], 1)
def turn(d0, s0, d1, s1): return frame(d1, s1) @ frame(d0, s0).T
def between(a, b):
    a, b = norm(a), norm(b); v = np.cross(a, b); c = float(np.dot(a, b))
    if c < -.9999: return rx(math.pi)
    K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]]); return np.eye(3) + K + K @ K / (1 + c)
class Rig:
    def __init__(s): s.names, s.parent, s.head = [], {}, {}
    def add(s, name, parent, head): s.names.append(name); s.parent[name] = parent; s.head[name] = np.asarray(head, float); return s
class Pose:
    """giro local de cada osso (nos eixos do mundo em repouso) e deslocamento; calcula o mundo"""
    def __init__(s, rig): s.r = rig; s.rot = {n: np.eye(3) for n in rig.names}; s.loc = {n: np.zeros(3) for n in rig.names}; s.W = {}; s.O = {}; s.solve()
    def solve(s, names=None):
        for n in names or s.r.names:
            p = s.r.parent[n]
            if p is None: s.W[n] = s.rot[n]; s.O[n] = s.r.head[n] + s.loc[n]
            else: s.W[n] = s.W[p] @ s.rot[n]; s.O[n] = s.O[p] + s.W[p] @ (s.r.head[n] - s.r.head[p] + s.loc[n])
    def world(s, n, R): p = s.r.parent[n]; s.rot[n] = s.W[p].T @ R if p else R
    def arm(s, up, lo, hand, target, pole):
        """dois ossos ate o alvo do pulso; pole = para onde o cotovelo aponta"""
        h = s.r.head; s.solve(); A = s.O[up]; l1, l2 = np.linalg.norm(h[lo] - h[up]), np.linalg.norm(h[hand] - h[lo])
        d = np.asarray(target, float) - A; L = min(np.linalg.norm(d), (l1 + l2) * .995); u = norm(d); x = (l1 * l1 - l2 * l2 + L * L) / (2 * L); y = math.sqrt(max(0, l1 * l1 - x * x))
        pn = norm(np.asarray(pole) - u * np.dot(pole, u)); E = A + u * x + pn * y; T = A + u * L
        b0 = np.cross(h[lo] - h[up], h[hand] - h[lo]); b1 = np.cross(E - A, T - E)
        s.world(up, turn(h[lo] - h[up], b0, E - A, b1)); s.solve(); s.world(lo, turn(h[hand] - h[lo], b0, T - E, b1)); s.solve(); return T
class Springs:
    """molas: cada osso solto tem uma ponta que corre atras do lugar dela (pano, cabelo, rabo)"""
    def __init__(s, items): s.items = items; s.st = {}
    def step(s, pose, dt, drift=V(0, 0, 0)):
        for n, tip, k, c, lim, fl in s.items:
            pose.solve(); p = pose.r.parent[n]; base = pose.W[p] @ pose.rot0[n]; O = pose.O[n]; tgt = O + base @ tip
            x, v = s.st.get(n, (tgt.copy(), np.zeros(3)))
            for _ in range(4):
                v = v + (k * (tgt - x) - c * v + drift) * dt / 4; x = x + v * dt / 4
            L = np.linalg.norm(tip); d = norm(x - O); t0 = norm(tgt - O); ang = math.acos(np.clip(np.dot(d, t0), -1, 1))
            if ang > lim: d = norm(lerp(t0, d, lim / ang))
            x = O + d * L
            if fl is not None and x[1] < fl: x[1] = fl; v[1] = max(0, v[1])
            s.st[n] = (x, v); pose.rot[n] = pose.W[p].T @ between(t0, norm(x - O)) @ base
        pose.solve()

# ---------- Blender ----------
C3 = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], float)
def to_b(v): return (C3 @ np.asarray(v, float).T).T
def reset(): bpy.ops.wm.read_factory_settings(use_empty=True); bpy.context.scene.render.fps = 30
def material(name, img_path, glow_path=None):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); b.inputs['Roughness'].default_value = 1; b.inputs['Metallic'].default_value = 0
    if img_path: t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(img_path); nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
    if glow_path: t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(glow_path); nt.links.new(t.outputs['Color'], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = 1
    m.use_backface_culling = True; return m
def build_mesh(name, parts, N, mat, rig=None):
    vs, faces, uvs, ws, flat, ln = [], [], [], [], [], []
    for p in parts:
        m = {}; loc = []
        for i, v in enumerate(p.v):
            k = tuple(np.round(v * 2e4).astype(int)) if p.merge else i
            if k not in m: m[k] = len(vs); vs.append(tuple(to_b(v))); ws.append(p.w[i])
            loc.append(m[k])
        for t in p.tris:
            f = [loc[i] for i in t]
            if len(set(f)) < 3: continue
            faces.append(f); flat.append(p.flat); uvs += [(p.px[i][0] / N, 1 - p.px[i][1] / N) for i in t]
            nv = vnormals(p); ln += [tuple(to_b(norm(nv[i] + p.lit) if getattr(p, 'lit', None) is not None else nv[i])) for i in t]
    me = bpy.data.meshes.new(name); me.from_pydata(vs, [], faces); assert len(me.polygons) == len(faces)
    uvl = me.uv_layers.new(name='UVMap'); uvl.data.foreach_set('uv', np.array(uvs).ravel())
    me.polygons.foreach_set('use_smooth', [not f for f in flat]); me.materials.append(mat); me.update()
    if not any(flat): me.normals_split_custom_set(ln)
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    if rig:
        ad = bpy.data.armatures.new('esqueleto'); ao = bpy.data.objects.new('esqueleto', ad); bpy.context.scene.collection.objects.link(ao); bpy.context.view_layer.objects.active = ao; bpy.ops.object.mode_set(mode='EDIT')
        for n in rig.names:
            e = ad.edit_bones.new(n); e.head = mathutils.Vector(to_b(rig.head[n])); e.tail = e.head + mathutils.Vector((0, .1, 0)); e.roll = 0
            if rig.parent[n]: e.parent = ad.edit_bones[rig.parent[n]]
        bpy.ops.object.mode_set(mode='OBJECT'); groups = {n: ob.vertex_groups.new(name=n) for n in rig.names}
        for i, w in enumerate(ws):
            it = sorted(((n, x) for n, x in w.items() if x > .01), key=lambda a: -a[1])[:4]; s = sum(x for _, x in it)
            for n, x in it: groups[n].add([i], x / s, 'REPLACE')
        ob.parent = ao; ob.modifiers.new('esqueleto', 'ARMATURE').object = ao; ob.data.update(); return ob, ao, len(faces)
    return ob, None, len(faces)
def write_action(ao, name, poses, fps=30):
    """poses: uma Pose por quadro"""
    from bpy_extras import anim_utils
    act = bpy.data.actions.new(name); slot = act.slots.new(id_type='OBJECT', name='esqueleto'); bag = anim_utils.action_ensure_channelbag_for_slot(act, slot); n = len(poses); fr = np.arange(n) * 30.0 / fps
    for b in ao.pose.bones: b.rotation_mode = 'QUATERNION'
    for bn in poses[0].r.names:
        Q, prev = [], None
        for p in poses:
            q = mathutils.Matrix((C3 @ p.rot[bn] @ C3.T).tolist()).to_quaternion()
            if prev is not None and q.dot(prev) < 0: q.negate()
            prev = q; Q.append(tuple(q))
        Q = np.array(Q); Lc = np.array([to_b(p.loc[bn]) for p in poses]); tracks = [('rotation_quaternion', Q)]
        if np.abs(Lc).max() > 1e-5: tracks.append(('location', Lc))
        for path, arr in tracks:
            for i in range(arr.shape[1]):
                fc = bag.fcurves.new(f'pose.bones["{bn}"].{path}', index=i); fc.keyframe_points.add(n); fc.keyframe_points.foreach_set('co', np.stack([fr, arr[:, i]], 1).ravel()); fc.keyframe_points.foreach_set('interpolation', [1] * n); fc.update()
    ao.animation_data_create(); tr = ao.animation_data.nla_tracks.new(); tr.name = name; st = tr.strips.new(name, 0, act); st.action_slot = slot; st.name = name; return act
def export(path, anims=True):
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_animations=anims, export_animation_mode='NLA_TRACKS', export_force_sampling=True, export_optimize_animation_size=True, export_image_format='AUTO', export_yup=True, export_skins=True, export_all_influences=False, export_morph=False)

# ---------- emagrecer o GLB (so recurso do formato basico + malha quantizada, que o three.js le direto) ----------
def slim(src, dst, tol=0.0012, image=None, glow=None, image_mime='image/webp'):
    b = open(src, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; J = json.loads(b[20:20 + n]); B = b[28 + n:]
    dt = {5126: 'f4', 5123: 'u2', 5121: 'u1', 5125: 'u4', 5122: 'i2', 5120: 'i1'}; nc = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
    def read(i):
        a = J['accessors'][i]; bv = J['bufferViews'][a['bufferView']]; o = bv.get('byteOffset', 0) + a.get('byteOffset', 0); c = nc[a['type']]
        return np.frombuffer(B, dt[a['componentType']], a['count'] * c, o).reshape(a['count'], c)
    acc, views, blob = [], [], bytearray()
    def view(data, target=None, stride=None):
        while len(blob) % 4: blob.append(0)
        v = {'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(data)}
        if target: v['target'] = target
        if stride: v['byteStride'] = stride
        blob.extend(data); views.append(v); return len(views) - 1
    def put(arr, ctype, typ, normalized=False, target=None, mm=False, pad=False):
        c = arr.shape[1]; a = arr.astype(dt[ctype]); size = a.itemsize * c; st = None
        if pad and size % 4: p = (4 - size % 4) // a.itemsize; a = np.concatenate([a, np.zeros((len(a), p), a.dtype)], 1); st = a.itemsize * a.shape[1]
        d = {'bufferView': view(a.tobytes(), target, st), 'componentType': ctype, 'count': len(arr), 'type': typ}
        if normalized: d['normalized'] = True
        if mm: d['min'] = [float(x) if ctype == 5126 else int(x) for x in arr.min(0)]; d['max'] = [float(x) if ctype == 5126 else int(x) for x in arr.max(0)]
        acc.append(d); return len(acc) - 1
    cache = {}
    for m in J.get('meshes', []):
        for p in m['primitives']:
            at = p['attributes']; new = {}
            for k, i in at.items():
                a = read(i)
                if k == 'POSITION': new[k] = put(a, 5126, 'VEC3', target=34962, mm=True)
                elif k == 'NORMAL': new[k] = put(np.round(a * 127), 5120, 'VEC3', True, 34962, pad=True)
                elif k.startswith('TEXCOORD'): new[k] = put(np.round(np.clip(a, 0, 1) * 65535), 5123, 'VEC2', True, 34962)
                elif k.startswith('JOINTS'): new[k] = put(a, 5121, 'VEC4', target=34962)
                elif k.startswith('WEIGHTS'):
                    q = np.round(a * 255); q[np.arange(len(q)), q.argmax(1)] += 255 - q.sum(1); new[k] = put(q, 5121, 'VEC4', True, 34962)
                else: new[k] = put(a, J['accessors'][i]['componentType'], J['accessors'][i]['type'], J['accessors'][i].get('normalized', False), 34962)
            p['attributes'] = new; p['indices'] = put(read(p['indices']), 5123, 'SCALAR', target=34963)
    for s in J.get('skins', []): s['inverseBindMatrices'] = put(read(s['inverseBindMatrices']), 5126, 'MAT4')
    for an in J.get('animations', []):
        ch, sa = [], []
        for c in an['channels']:
            s = an['samplers'][c['sampler']]; T, O = read(s['input'])[:, 0], read(s['output']).astype(float); path = c['target']['path']; nd = J['nodes'][c['target']['node']]
            rest = np.array(nd.get(path, {'rotation': [0, 0, 0, 1], 'translation': [0, 0, 0], 'scale': [1, 1, 1]}[path]), float)
            if path == 'scale' or (path == 'translation' and np.abs(O - rest).max() < 1e-4): continue
            # tira os quadros que a reta entre os vizinhos ja da
            keep = [0]; i = 0
            while i < len(T) - 1:
                j = i + 1
                while j + 1 < len(T):
                    u = (T[i:j + 2] - T[i]) / (T[j + 1] - T[i]); ap = O[i] + (O[j + 1] - O[i]) * u[:, None]
                    if np.abs(ap - O[i:j + 2]).max() > tol: break
                    j += 1
                keep.append(j); i = j
            T, O = T[keep], O[keep]
            if len(T) == 2 and np.abs(O[0] - O[1]).max() < tol / 2 and an_dur(an, read) > 0: pass
            kt = T.tobytes()
            if kt not in cache: cache[kt] = put(T[:, None], 5126, 'SCALAR', mm=True)
            out = put(np.round(O * 32767), 5122, 'VEC4', True) if path == 'rotation' else put(O, 5126, 'VEC3')
            sa.append({'input': cache[kt], 'output': out, 'interpolation': 'LINEAR'}); ch.append({'sampler': len(sa) - 1, 'target': c['target']})
        an['channels'], an['samplers'] = ch, sa
    for im in J.get('images', []):
        bv = J['bufferViews'][im['bufferView']]; data = B[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']]
        if image: data = glow if glow and 'brilho' in im.get('name', '') else image; im['mimeType'] = image_mime
        im['bufferView'] = view(data)
    ext = set(J.get('extensionsUsed', [])) | {'KHR_mesh_quantization'}
    if image and image_mime == 'image/webp':
        ext.add('EXT_texture_webp')
        for t in J.get('textures', []): i = t.pop('source', None); t['extensions'] = {'EXT_texture_webp': {'source': i}} if i is not None else t.get('extensions')
    J['extensionsUsed'] = sorted(ext); J['extensionsRequired'] = sorted(ext & {'KHR_mesh_quantization', 'EXT_texture_webp'})
    J['accessors'], J['bufferViews'] = acc, views
    while len(blob) % 4: blob.append(0)
    J['buffers'] = [{'byteLength': len(blob)}]; js = json.dumps(J, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
    open(dst, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(blob)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(blob), 0x004E4942) + bytes(blob))
def an_dur(an, read): return 1
def webp(arr, q=88):
    f = io.BytesIO(); Image.fromarray((np.clip(arr, 0, 1) * 255 + .5).astype('uint8')).save(f, 'WEBP', quality=q, method=6); return f.getvalue()
