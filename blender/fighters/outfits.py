# Hair, clothes and gear for each fighter, modelled over the body.
import math
import numpy as np
from human import JOINTS, target, to_game

ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((np.asarray(x, float) - a) / (b - a), 0, 1))
bump = lambda x, c, w: np.exp(-((np.asarray(x, float) - c) / w) ** 2)
ARMS = ('shN', 'elN', 'haN', 'shB', 'elB', 'haB')
arm = lambda W: sum(W[j] for j in ARMS)

def moved_by(h, *names):
    """How strongly each body point is moved by the named shape targets, 0..1: handy masks for lips, brows and so on."""
    m = np.zeros(len(h.P))
    for n in names:
        i, d = target(n)
        m[i] = np.maximum(m[i], np.linalg.norm(d, axis=1))
    return m / max(m.max(), 1e-9)

def mouth_at(h, lips=None):
    """Where the lips meet."""
    if lips is None:
        lips = np.maximum(moved_by(h, 'mouth/mouth-upperlip-volume-incr'), moved_by(h, 'mouth/mouth-lowerlip-volume-incr'))
    q = h.P[:h.nbody][lips[:h.nbody] > 0.6]
    return q[q[:, 0] > np.percentile(q[:, 0], 40)].mean(0)

def face(h):
    """Where things are on the head, plus paint masks for it."""
    e = (h.joint('joint-r-eye') + h.joint('joint-l-eye')) / 2
    top = h.P[:h.nbody, 2].max()
    s = (top - e[2]) / 0.115
    x, y, z = (h.P - e).T
    line = np.interp(x / s, [-0.19, -0.14, -0.105, -0.085, -0.066, -0.05, -0.035, -0.015, 0.03],
                     [-0.075, -0.062, -0.035, 0.0, -0.012, 0.022, 0.042, 0.052, 0.066]) * s
    ear = moved_by(h, 'ears/l-ear-scale-incr', 'ears/r-ear-scale-incr')
    hair = (z - line) / s
    hair = np.where(ear > 0.3, np.minimum(hair, -0.004), hair)
    lips = np.maximum(moved_by(h, 'mouth/mouth-upperlip-volume-incr'), moved_by(h, 'mouth/mouth-lowerlip-volume-incr'))
    mouth = mouth_at(h, lips)
    masks = dict(hair=hair, lips=lips, ear=ear,
                 lid=moved_by(h, f'expression/units/african/eye-left-closure', f'expression/units/african/eye-right-closure'),
                 fx=x / s, fy=y / s, fz=z / s, mz=(h.P[:, 2] - mouth[2]) / s)
    return e, s, masks

def skin(k, keep, share=1.0):
    h = k.h
    e, s, m = face(h)
    morphs = {n: d for n, d in h.expr.items()}
    p = k.take('body', keep, 'skin', masks=m, morphs=morphs, share=share)
    return p, e, s

def eyes(k):
    h = k.h
    for sd, j in (('r', 'N'), ('l', 'B')):
        used = np.unique(np.concatenate([np.array(h.F[i]) for i in h.group(f'helper-{sd}-eye')]))
        c = h.P[used].mean(0); r = np.linalg.norm(h.P[used] - c, axis=1).mean()
        q = k.ball('eye' + j, c, r * 1.0, dict(head=1), seg=20, rings=14, paintname='eye', share=6.0)
        P = q.P
        # A slight bulge for the cornea.
        f = (P[:, 0] - c[0]) / r
        q.push(lambda P_, N: ss(0.86, 1.0, f) * r * 0.07)

def boots(k, top, name='boot', off=0.013, sole=0.024, fur=None):
    h = k.h
    p = k.take('helper-tights', lambda C, W: C[:, 2] < top, name)
    p.smooth(6, 0.5).subdivide(1)
    def shape(P, N):
        z = P[:, 2]
        n = k.fbm(P, 22, 2, 3)
        ankle = bump(z, 0.115, 0.035)
        return off + 0.004 * ss(0.12, top, z) + ankle * n * 0.006 + 0.007 * bump(z, top - 0.012, 0.012)
    p.push(shape)
    P = p.P; P[:, 2] = np.maximum(P[:, 2], 0.004); p.P = P
    p.rim(0.006)
    q = k.take('helper-tights', lambda C, W: C[:, 2] < 0.05, name + 'Sole', paintname='sole')
    q.smooth(6, 0.5)
    def flat(P, N):
        D = np.zeros_like(P)
        D[:, :2] = N[:, :2] * (off + 0.003)
        lo, hi = P[:, 2].min(), P[:, 2].max()
        D[:, 2] = (-sole + (P[:, 2] - lo) / (hi - lo) * (sole + 0.012)) - P[:, 2]
        return D
    q.push(flat)
    if fur:
        w = k.take('helper-tights', lambda C, W: (C[:, 2] > top - fur) & (C[:, 2] < top + 0.02), name + 'Fur', paintname='fur')
        w.smooth(4).subdivide(1)
        z0 = top + 0.01 - fur / 2
        w.push(lambda P, N: 0.018 + 0.018 * np.sqrt(np.clip(1 - ((P[:, 2] - z0) / (fur / 2 + 0.02)) ** 2, 0, 1)) + 0.007 * k.fbm(P, 55, 2, 5))
        w.rim(0.012)
    return p

def trousers(k, lo, hi, base=0.012, flare=0.02, wrinkle=1.0, name='trousers', sub=1, slim=False):
    h = k.h
    kz = h.J['knN'][2]; cz = h.J['hipN'][2] - 0.07
    p = k.take('helper-tights', lambda C, W: (C[:, 2] > lo) & (C[:, 2] < hi) & (arm(W) < 0.25), name)
    p.smooth(8, 0.5).subdivide(sub)
    def shape(P, N):
        z = P[:, 2]
        q = (P + P[:, 2:3] * [0.35, 0.25, 0]) * [1, 1, 1.7]
        n = k.fbm(q, 7, 3, 1); r = 1 - np.abs(k.fbm(q, 11, 2, 9)) * 2.2
        leg = ss(hi - 0.02, cz, z)
        blouse = bump(z, lo + 0.07, 0.055)
        knee = bump(z, kz, 0.09)
        stack = np.sin(z * 150 + n * 7 + np.arctan2(P[:, 1], P[:, 0]) * 1.5)
        if slim: leg = leg * ss(kz + 0.10, kz - 0.06, z)
        return (base + flare * leg * (0.45 + 0.55 * ss(kz + 0.1, kz - 0.15, z)) + blouse * flare * 0.8
                + wrinkle * (leg * n * 0.009 + (knee * 0.6 + blouse) * stack * 0.0045 + leg * r * 0.004)) * ss(hi + 0.02, hi - 0.03, z) + 0.006
    p.push(shape)
    # Tuck the bottom edge in where it meets the boots.
    P = p.P
    for s in (-1, 1):
        c = h.J['ftN' if s < 0 else 'ftB'] * 0.35 + h.J['knN' if s < 0 else 'knB'] * 0.65
        m = (P[:, 1] * s > 0)
        t = ss(lo + 0.05, lo, P[:, 2]) * 0.28
        ax = h.J['ftN' if s < 0 else 'ftB'] + (h.J['knN' if s < 0 else 'knB'] - h.J['ftN' if s < 0 else 'ftB']) * np.clip((P[:, 2:3] - h.J['ftN'][2]) / (kz - h.J['ftN'][2]), 0, 1)
        P[m, :2] += ((ax[m, :2] - P[m, :2]) * t[m, None])
    p.P = P
    return p

def belt(k, z, w, off, name='belt', **kw):
    p = k.take('helper-tights', lambda C, W: (abs(C[:, 2] - z) < w) & (arm(W) < 0.25), name, **kw)
    p.smooth(8, 0.5).subdivide(1)
    p.push(lambda P, N: np.full(len(P), off)); p.rim(0.006)
    return p

def scarf(k, z, R, r, drop, name='scarf', wraps=2, tail=True, sq=1.0):
    """A thick scarf wound round the neck with loose folds, and a tail down the front."""
    h = k.h
    c = h.J['neck'] * [1, 0, 0] + [0.012, 0, z]
    n = 44 * wraps
    pts, rr = [], []
    for i in range(n):
        a = i / n * wraps * 2 * math.pi + 0.4
        f = i / n
        rad = R * (1 + 0.05 * math.sin(a * 1.7 + 1) + 0.07 * f)
        fwd = math.cos(a)
        pts.append(c + [rad * 0.98 * fwd + 0.006, rad * 1.02 * math.sin(a), -0.035 * (fwd * 0.5 + 0.5) * 1.1 + (f - 0.5) * -r * 1.5 + 0.007 * math.sin(a * 2.3)])
        rr.append(r * (0.92 + 0.14 * math.sin(a * 3.1) + 0.06 * math.sin(a * 7)))
    near = lambda P: P[:, 2] > z - 0.35
    p = k.tube(name, pts, rr, n=12, W=dict(chest=0.6, neck=0.4), squash=0.78 * sq, share=1.3)
    p.push(lambda P, N: 0.0055 * k.fbm(P * [1, 1, 2.4], 26, 2, 4))
    if tail:
        G = []
        rows, cols = 22, 9
        for i in range(rows):
            t = i / (rows - 1)
            row = []
            for j in range(cols):
                v = j / (cols - 1) - 0.5
                yy = -R * 0.55 + v * (0.075 + 0.03 * t)
                x = h.J['chest'][0] + 0.0
                row.append([x, yy, z - 0.018 - t * drop])
            G.append(row)
        G = np.array(G)
        # Rest it on the chest: move each point just outside the clothes.
        from mathutils.bvhtree import BVHTree
        import bpy
        trees = []
        for q in k.pieces:
            if q.name in ('vest', 'jacket', 'robe', 'skin', 'trousers', 'sash', 'belt') or q.name == name:
                me = q.o.data
                trees.append(BVHTree.FromPolygons([v.co for v in me.vertices], [tuple(f.vertices) for f in me.polygons]))
        X = np.full((rows, cols), -9.0)
        for i in range(rows):
            for j in range(cols):
                for t in trees:
                    hit = t.ray_cast((1.5, G[i, j, 1], G[i, j, 2]), (-1, 0, 0))
                    if hit[0] is not None: X[i, j] = max(X[i, j], hit[0].x)
        for i in range(1, rows): X[i] = np.maximum(X[i], X[i - 1] - 0.012)
        for _ in range(3): X[1:-1] = (X[:-2] + X[1:-1] * 2 + X[2:]) / 4
        jj = np.arange(cols)
        tuck = np.linspace(0, 1, rows)[:, None]
        G[..., 0] = X - 0.022 * ss(0.09, 0.0, tuck) + 0.010 + 0.006 * np.sin(jj * 1.5 + 0.6)[None]
        q = k.sheet(name + 'Tail', G, W=k.near(G.reshape(-1, 3), keep=lambda P: np.abs(P[:, 1]) < 0.16), paintname=name + 'Tail', share=1.3)
        q.rim(0.008) if False else q.mod('SOLIDIFY', thickness=0.007, offset=-1, use_rim=True)
        # Fringe
        for j in range(cols):
            a = G[-1, j]
            k.tube(f'{name}Fringe{j}', [a + [0, 0, 0.004], a + [0.002, 0.001, -0.02], a + [0.0, 0.002 * (j % 3 - 1), -0.045]], [0.0035, 0.0042, 0.002], n=5,
                   W=k.near(np.array([a]), keep=lambda P: np.abs(P[:, 1]) < 0.16).repeat(15, 0), paintname='fringe')
    return p

def wraps(k, side_top=0.78, name='wrap', off=0.0035):
    """Cloth hand wraps from the knuckles to the forearm."""
    h = k.h
    for s in 'NB':
        el, ha = h.J['el' + s], h.J['ha' + s]
        ax = ha - el; L = np.linalg.norm(ax); ax = ax / L
        def keep(C, W):
            t = (C - el) @ ax / L
            return (W['ha' + s] + W['el' + s] > 0.5) & (t > 1 - side_top) & (W['finger'] < 0.5)
        p = k.take('body', keep, name + s, paintname=name, share=1.5)
        p.push(lambda P, N: off + 0.0012 * np.abs(np.sin(((P - el) @ ax) * 95)))
        p.masks_axis = (el, ax)

# ---------------- Kofi: street fighter in a red puffer gilet ----------------
def kofi(k):
    h = k.h
    J = h.J
    waist = J['torso'][2] - 0.005
    neck = J['neck'][2]
    sk, e, s = skin(k, lambda C, W: (C[:, 2] > neck - 0.17) & (arm(W) < 0.5) & (np.hypot(C[:, 1], C[:, 0] - 0.0) < 0.17) | (arm(W) > 0.32), share=1.5)
    # Short hair, cropped at the sides.
    m = sk.mask('hair')
    sk.push(lambda P, N: ss(0.0, 0.055, m) * 0.010 + ss(0.004, 0.02, m) * 0.0015)
    eyes(k)
    wraps(k)
    trousers(k, 0.20, waist + 0.06, base=0.011, flare=0.022)
    # Cargo pockets on the thighs
    kz = J['knN'][2]
    for sd in (-1, 1):
        q = k.take('helper-tights', lambda C, W: (C[:, 2] > kz + 0.09) & (C[:, 2] < kz + 0.27) & (C[:, 1] * sd > abs(J['hipN'][1]) + 0.035) & (arm(W) < 0.2), f'pocket{sd}', paintname='pocket')
        q.smooth(4).subdivide(1).push(lambda P, N: 0.036 + 0.004 * k.fbm(P, 18, 2, 6)); q.rim(0.022)
    boots(k, 0.27)
    # The gilet: down-filled bands, a stand-up collar and a front zip.
    v = k.take('helper-tights', lambda C, W: (C[:, 2] > waist - 0.0) & (C[:, 2] < neck + 0.075) & (arm(W) < 0.42), 'vest')
    v.smooth(10, 0.5).subdivide(1)
    band = 0.072
    def puff(P, N):
        z = P[:, 2]
        b = np.sqrt(np.abs(np.sin(np.pi * (z - waist) / band)))
        col = ss(neck - 0.015, neck + 0.02, z)
        zipd = 1 - 0.62 * np.exp(-(P[:, 1] / 0.02) ** 2) * (P[:, 0] > 0)
        n = k.fbm(P * [1, 1, 1.6], 17, 2, 2)
        hem = ss(waist + 0.0, waist + 0.03, z)
        return (0.020 + 0.020 * b * zipd * (1 - 0.55 * col) + 0.006 * n * b) * (0.62 + 0.38 * hem) + 0.006 * col
    v.push(puff)
    v.rim(0.02)
    # Zip
    from mathutils.bvhtree import BVHTree
    me = v.o.data
    t = BVHTree.FromPolygons([q.co for q in me.vertices], [tuple(f.vertices) for f in me.polygons])
    pts = []
    for z in np.linspace(waist + 0.012, neck + 0.0, 26):
        hit = t.ray_cast((1, 0, z), (-1, 0, 0))
        if hit[0] is not None: pts.append([hit[0].x + 0.001, 0, z])
    k.tube('zip', pts, 0.006, n=8, up=(0, 1, 0), squash=1.0, W=k.near(np.repeat(np.array(pts), 8, 0), keep=lambda P: np.abs(P[:, 1]) < 0.1), paintname='zip', share=2)
    # Kente sash at the waist
    b = belt(k, waist + 0.005, 0.042, 0.030, 'sash')
    b.push(lambda P, N: 0.004 * np.sin(P[:, 2] * 210 + 3 * k.fbm(P, 9, 2, 7)))
    G = np.array([[[0.0, -0.10 + j * 0.018 - i * 0.002, waist - 0.01 - i * 0.021] for j in range(6)] for i in range(13)])
    G[..., 0] = 0.165 + 0.012 * np.sin(np.arange(6) * 1.7)[None] + 0.03 * np.linspace(0, 1, 13)[:, None] ** 0.7 - 0.02 * np.linspace(0, 1, 6)[None][:, ::-1]
    W = np.zeros((78, len(JOINTS))); u = np.repeat(np.linspace(0, 1, 13), 6)
    W[:, JOINTS.index('hips')] = 1 - 0.55 * u; W[:, JOINTS.index('hipN')] = 0.55 * u
    k.sheet('sashTail', G, W=W, share=1.4).mod('SOLIDIFY', thickness=0.006, offset=0, use_rim=True)
    k.ball('knot', [0.168, -0.055, waist + 0.0], 0.034, dict(hips=0.6, torso=0.4), seg=14, rings=9, scale=(0.75, 1, 0.95), paintname='fringe').push(lambda P, N: 0.006 * k.fbm(P, 45, 2, 1))
    scarf(k, neck + 0.004, 0.098, 0.031, 0.27, wraps=2)

# ---------------- Pip: a small, quick fighter in penguin colours ----------------
def pip(k):
    h = k.h
    J = h.J
    waist, neck = J['torso'][2], J['neck'][2]
    sk, e, s = skin(k, lambda C, W: (C[:, 2] > neck - 0.05) & (arm(W) < 0.3), share=2.2)
    m = sk.mask('hair')
    fy, fx, fz = sk.mask('fy'), sk.mask('fx'), sk.mask('fz')
    # Cornrows pulled back into a bun.
    row = np.abs(np.sin(np.pi * fy / 0.019))
    sk.push(lambda P, N: ss(0.002, 0.012, m) * (0.004 + 0.0035 * np.sqrt(row)))
    eyes(k)
    trousers(k, 0.17, waist + 0.03, base=0.004, flare=0.005, wrinkle=0.35)
    kz = J['knN'][2]
    for sd, j in ((-1, 'N'), (1, 'B')):
        c = J['kn' + j]
        q = k.take('helper-tights', lambda C, W: (abs(C[:, 2] - kz) < 0.065) & (C[:, 1] * sd > 0) & (C[:, 0] > c[0] - 0.012), 'pad' + j, paintname='pad')
        q.smooth(5).subdivide(1).push(lambda P, N: 0.011 + 0.010 * ss(0.075, 0.02, np.abs(P[:, 2] - kz)) + 0.003 * (np.abs(P[:, 2] - kz) < 0.022)); q.rim(0.012)
    boots(k, 0.235, off=0.012, fur=0.05)
    j = k.take('helper-tights', lambda C, W: (C[:, 2] > waist - 0.085) & (C[:, 2] < neck + 0.055) & (W['haN'] + W['haB'] < 0.45), 'jacket')
    j.smooth(5, 0.5).subdivide(1)
    def cloth(P, N):
        z = P[:, 2]
        q = P * [1, 1, 2.2]
        n = k.fbm(q, 9, 3, 1)
        fold = 0
        for sd in 'NB':
            fold = fold + bump(np.linalg.norm(P - J['el' + sd], axis=1), 0, 0.075) * np.sin(((P - J['el' + sd]) @ (J['ha' + sd] - J['el' + sd])) * 900 + n * 5)
        w = bump(z, waist + 0.03, 0.05)
        return 0.010 + 0.0045 * n + 0.0025 * fold + 0.003 * w * np.sin(z * 170 + n * 6) + 0.006 * ss(waist - 0.03, waist - 0.08, z) + 0.007 * ss(neck, neck + 0.05, z)
    j.push(cloth); j.rim(0.007)
    belt(k, waist + 0.0, 0.018, 0.020, 'belt')
    k.ball('buckle', [0.0, 0, 0], 0.02, dict(torso=0.5, hips=0.5), seg=12, rings=8, scale=(0.35, 1.2, 0.95), paintname='metal')
    from mathutils.bvhtree import BVHTree
    q = k.pieces[-2]; t = BVHTree.FromPolygons([v.co for v in q.o.data.vertices], [tuple(f.vertices) for f in q.o.data.polygons])
    x = t.ray_cast((1, 0, waist), (-1, 0, 0))[0].x
    k.pieces[-1].P = k.pieces[-1].P + [x, 0, waist]
    # Front zip
    me = j.o.data; t = BVHTree.FromPolygons([v.co for v in me.vertices], [tuple(f.vertices) for f in me.polygons])
    pts = [[t.ray_cast((1, 0, z), (-1, 0, 0))[0].x + 0.0005, 0, z] for z in np.linspace(waist + 0.022, neck + 0.0, 24)]
    k.tube('zip', pts, 0.0045, n=6, up=(0, 1, 0), W=k.near(np.repeat(np.array(pts), 6, 0), keep=lambda P: np.abs(P[:, 1]) < 0.1), paintname='zip', share=2)
    # Gloves
    for sd in 'NB':
        el, ha = J['el' + sd], J['ha' + sd]; ax = (ha - el) / np.linalg.norm(ha - el)
        g = k.take('body', lambda C, W: (W['ha' + sd] + W['el' + sd] > 0.5) & ((C - ha) @ ax > -0.055), 'glove' + sd, paintname='glove', share=1.5)
        g.push(lambda P, N: 0.0045 + 0.007 * ss(-0.012, -0.035, (P - ha) @ ax)); g.rim(0.004)
    # Hood lying on the shoulders
    c = np.array([J['neck'][0] - 0.055, 0, neck - 0.005])
    G = []
    for i in range(13):
        a = -2.25 + 4.5 * i / 12
        ring = []
        for q in range(11):
            b = -0.5 + q / 10 * 3.6
            rad = 0.082 + 0.036 * math.cos(b) * (0.7 + 0.3 * math.cos(a))
            zz = 0.034 * math.sin(b) - 0.030 * (math.cos(a) * 0.5 + 0.5)
            ring.append(c + [-math.cos(a) * rad * 1.15, math.sin(a) * rad * 1.1, zz])
        G.append(ring)
    hd = k.sheet('hood', G, W=dict(chest=1.0)); hd.subdivide(1).push(lambda P, N: 0.006 * k.fbm(P, 24, 2, 8)); hd.mod('SOLIDIFY', thickness=0.006, offset=0, use_rim=True)
    # Bun and braids
    top = h.P[:h.nbody, 2].max()
    bc = np.array([J['head'][0] - 0.075, 0, top - 0.004])
    for i in range(3):
        a0 = i * 2.1
        pts = [bc + [math.cos(a0 + t * 5.2) * (0.036 - 0.017 * t) , math.sin(a0 + t * 5.2) * (0.036 - 0.017 * t), 0.004 + 0.012 * i + 0.028 * t] for t in np.linspace(0, 1, 26)]
        k.tube(f'bun{i}', pts, 0.0135 + 0.002 * np.sin(np.arange(26) * 1.9), n=8, W=dict(head=1), paintname='braid', share=1.5)
    k.ball('bunCore', bc + [0, 0, 0.012], 0.036, dict(head=1), seg=14, rings=9, paintname='braid')
    for i, yy in enumerate((-0.03, -0.01, 0.012, 0.032)):
        n = 40
        T = np.linspace(0, 1, n)
        L = 0.30 + 0.03 * (i % 2)
        x = bc[0] - 0.022 - 0.045 * np.sin(np.minimum(T * 2.2, 1.57)) - 0.012 * np.sin(T * 3)
        pts = np.stack([x, yy * (1 + 0.8 * T), bc[2] + 0.01 - T * L], 1)
        W = np.zeros((n * 7, len(JOINTS))); u = np.repeat(T, 7)
        a = ss(0.35, 0.85, u); W[:, JOINTS.index('head')] = 1 - a; W[:, JOINTS.index('chest')] = a * 0.6; W[:, JOINTS.index('neck')] = a * 0.4
        k.tube(f'plait{i}', pts, 0.0085 * (1 + 0.16 * np.abs(np.sin(np.arange(n) * 1.25))) * (1 - 0.35 * T), n=7, W=W, paintname='braid', share=1.4)
        k.tube(f'bead{i}', [pts[-3], pts[-2], pts[-1] - [0, 0, 0.006]], 0.0095, n=8, W=dict(chest=0.6, neck=0.4), paintname='metal')
    # Snow goggles pushed up on the forehead
    gz = e[2] + 0.066 * s
    tr = BVHTree.FromPolygons([v.co for v in sk.o.data.vertices], [tuple(f.vertices) for f in sk.o.data.polygons])
    def on_head(a, z, off):
        d = np.array([math.cos(a), math.sin(a), 0]); o = np.array([J['head'][0] - 0.02, 0, z])
        hit = tr.ray_cast(tuple(o + d * 0.4), tuple(-d))[0]
        return np.array(hit) + d * off if hit is not None else o + d * (0.085 + off)
    strap = np.array([[on_head(a, gz + 0.008 - 0.012 * abs(math.sin(a / 2)) + v, 0.004) for v in np.linspace(-0.012, 0.012, 4)] for a in np.linspace(0.68, 2 * math.pi - 0.68, 36)])
    k.sheet('strap', strap, W=dict(head=1)).mod('SOLIDIFY', thickness=0.003, offset=0, use_rim=True)
    A = np.linspace(-0.78, 0.78, 19); V = np.linspace(-1, 1, 9)
    def lens(grow, off):
        return np.array([[on_head(a * grow, gz + 0.004 + 0.0195 * v * grow * (1 - 0.32 * math.exp(-(a / 0.16) ** 2) * (v < 0)) * (1 - 0.35 * abs(a / 0.78) ** 3), off - 0.004 * v * v) for v in V] for a in A])
    k.sheet('frame', lens(1.10, 0.010), W=dict(head=1), paintname='frame', share=1.5).mod('SOLIDIFY', thickness=0.010, offset=0, use_rim=True)
    k.sheet('lens', lens(0.88, 0.0165), W=dict(head=1), paintname='lens', share=2).mod('SOLIDIFY', thickness=0.005, offset=0, use_rim=True)
    scarf(k, neck + 0.004, 0.083, 0.021, 0.2, wraps=2)

# ---------------- Nana Snow: a giant elder dusted with snow ----------------
def nana(k):
    h = k.h
    J = h.J
    waist, neck, chest = J['torso'][2], J['neck'][2], J['chest'][2]
    def line(y):  # top edge of the cloth: over the left shoulder, under the right arm
        return np.interp(y, [-0.30, -0.16, 0.05, 0.13, 0.3], [neck - 0.36, neck - 0.30, neck - 0.075, neck + 0.03, neck + 0.2])
    sk, e, s = skin(k, lambda C, W: ((C[:, 2] > line(C[:, 1]) - 0.06) & (C[:, 2] > chest - 0.05)) | (arm(W) > 0.3), share=1.4)
    m = sk.mask('hair')
    sk.push(lambda P, N: ss(0.0, 0.02, m) * 0.006)
    eyes(k)
    trousers(k, 0.26, waist - 0.02, base=0.004, flare=0.03, slim=True)
    boots(k, 0.34, off=0.017, sole=0.03, fur=0.10)
    # Kente cloth wrapped round the body and over one shoulder
    r = k.take('helper-tights', lambda C, W: (C[:, 2] > waist - 0.03) & (C[:, 2] < line(C[:, 1])) & (W['shN'] + W['elN'] + W['haN'] + W['elB'] + W['haB'] < 0.3) & (W['shB'] < 0.93), 'robe')
    r.smooth(9, 0.5).subdivide(1)
    def drape(P, N):
        x, y, z = P.T
        n = k.fbm(P * [1, 1, 1.0], 6, 2, 1)
        t = (z - neck) * 0.75 - (y - 0.15) * 0.75        # folds run from the shoulder down to the hip
        f = np.sin(t * 62 + n * 3.2)
        f2 = np.sin(t * 131 + n * 5 + 1)
        edge = ss(0.05, 0.0, line(y) - z)
        return 0.024 + 0.010 * f + 0.004 * f2 + 0.012 * edge + 0.01 * n * ss(chest, waist, z)
    r.push(drape); r.rim(0.014)
    kz = J['knN'][2]
    q = k.take('helper-skirt', lambda C, W: (C[:, 2] > kz - 0.02) & (C[:, 2] < waist + 0.10), 'skirt')
    q.smooth(3).subdivide(1)
    def folds(P, N):
        a = np.arctan2(P[:, 1], P[:, 0]); d = ss(waist, kz, P[:, 2])
        n = k.fbm(P * [1, 1, 0.5], 5, 2, 3)
        return 0.030 + (0.006 + 0.018 * d) * np.sin(a * 13 + n * 3.5) + 0.006 * np.sin(a * 27 + n * 4)
    q.push(folds); q.rim(0.012)
    b = belt(k, waist + 0.015, 0.045, 0.046, 'sash')
    b.push(lambda P, N: 0.006 * np.sin(P[:, 2] * 160 + 3 * k.fbm(P, 7, 2, 7)))
    # Beard: grown out from the jaw
    fz, fx, mz = (np.asarray(face(h)[2][n]) for n in ('fz', 'fx', 'mz'))
    fi = h.group('body')
    MO = mouth_at(h)
    def jaw(C, W):
        d = C - e; x, z = d[:, 0] / s, d[:, 2] / s; mzz = (C[:, 2] - MO[2]) / s
        ay = np.abs(C[:, 1]) / s
        low = np.interp(x, [-0.085, -0.062, -0.035, -0.01, 0.03], [0.062, 0.050, 0.006, -0.004, -0.008])
        moustache = (x > -0.02) & (mzz < 0.020) & (mzz > 0.004) & (ay < 0.034)
        under = np.interp(x, [-0.085, -0.03, 0.02], [0.0, -0.050, -0.055])
        return (W['head'] + W['neck'] > 0.9) & (x > -0.080) & (((mzz < low) & (mzz > under - 0.012) & ~((ay < 0.027) & (mzz > -0.013) & (x > -0.01))) | moustache)
    d = k.take('body', jaw, 'beard', share=1.6)
    d.subdivide(1).smooth(3)
    P0 = d.P
    mz_ = (P0[:, 2] - MO[2]) / s; x_ = (P0[:, 0] - e[0]) / s; y_ = P0[:, 1] / s
    grow = ss(0.010, -0.045, mz_) * ss(-0.075, 0.0, x_)
    mous = (mz_ > 0.001) & (x_ > -0.025) & (np.abs(y_) < 0.036)
    c = k.fbm(P0 * [1, 1, 0.35], 42, 2, 3)
    D = d.N * (0.003 + 0.012 * ss(-0.075, -0.02, x_) * ss(0.06, -0.01, mz_) * (0.6 + 0.8 * c))[:, None]
    D += np.array([0.016, 0, -0.115]) * s * (grow * (1 - 0.55 * ss(0.0, 0.055, np.abs(y_))) * (0.85 + 0.35 * c))[:, None]
    D[mous] = d.N[mous] * 0.009 + np.array([0, 0, -0.004])
    d.P = P0 + D
    d.smooth(2, 0.4); d.rim(0.008)
    # Kufi cap
    top = h.P[:h.nbody, 2].max(); hc = np.array([J['head'][0] + 0.0, 0, 0])
    used = [f for i in fi for f in h.F[i]]
    Q = h.P[np.unique(used)]; Q = Q[Q[:, 2] > e[2] + 0.045 * s]
    x0, x1 = Q[:, 0].min() - 0.012, Q[:, 0].max() + 0.010; yw = np.abs(Q[:, 1]).max() + 0.011
    cx = (x0 + x1) / 2; rx = (x1 - x0) / 2; zb = e[2] + 0.058 * s; H = 0.098 * s
    G = []
    prof = [(1.0, 0), (1.012, 0.12), (1.01, 0.3), (0.995, 0.5), (0.975, 0.7), (0.955, 0.86), (0.93, 0.95), (0.87, 1.0), (0.7, 1.025), (0.45, 1.04), (0.2, 1.045), (0.01, 1.045)]
    for rr, zz in prof:
        G.append([[cx + math.cos(a) * rx * rr, math.sin(a) * yw * rr, zb + H * zz - 0.10 * (cx - (cx + math.cos(a) * rx * rr)) * 1.2] for a in np.linspace(-math.pi, math.pi, 41)])
    cap = k.sheet('kufi', G, W=dict(head=1), share=2.0)
    cap.mod('WELD', merge_threshold=0.0004)
    # Gold: necklace of heavy beads, armbands
    nb = 30
    for i in range(nb):
        a = i / nb * 2 * math.pi
        rad = 0.118
        fr = 0.5 + 0.5 * math.cos(a)
        pt = np.array([J['neck'][0] + 0.004 + rad * math.cos(a) * 1.0, rad * 1.12 * math.sin(a), neck - 0.012 - 0.085 * fr ** 1.3])
        big = 1.55 if i == 0 else 1.0
        k.ball(f'bead{i}', pt + [0.012 * fr, 0, 0], 0.0125 * big, dict(chest=0.8, neck=0.2), seg=10, rings=7, paintname='metal' if i % 3 != 1 else 'stone')
    for sd in 'NB':
        a0, b0 = J['sh' + sd], J['el' + sd]; ax = (b0 - a0); L = np.linalg.norm(ax); ax = ax / L
        g = k.take('body', lambda C, W: (np.abs((C - a0) @ ax / L - 0.66) < 0.10) & (W['sh' + sd] > 0.5), 'band' + sd, paintname='metal')
        g.smooth(4).push(lambda P, N: 0.009 + 0.003 * np.cos(((P - a0) @ ax / L - 0.66) * 60)); g.rim(0.006)
        a1, b1 = J['el' + sd], J['ha' + sd]; ax1 = b1 - a1; L1 = np.linalg.norm(ax1); ax1 = ax1 / L1
        g = k.take('body', lambda C, W: (((C - a1) @ ax1 / L1) > 0.42) & (((C - a1) @ ax1 / L1) < 0.97) & (W['el' + sd] > 0.4), 'bracer' + sd, paintname='bracer', share=1.3)
        g.smooth(3).push(lambda P, N: np.full(len(P), 0.009)); g.rim(0.006)

OUTFIT = dict(kofi=kofi, pip=pip, nana=nana)
