# Turns MakeHuman's public-domain (CC0) body data into a posed, weighted human for the game.
# Everything here is plain numpy; build.py turns the result into Blender meshes.
# Axes match the game: the fighter faces +X, +Z is up, +Y is the fighter's left.
import gzip, json, math, os
import numpy as np

DATA = os.environ.get('MH_DATA', '')
RACE = 'african'

# Which of the game's joints each MakeHuman bone moves with.
def bone_joint(b):
    side = 'N' if b.endswith('.R') else 'B'  # N is the arm nearest the camera (the right one)
    s = b.split('.')[0]
    if s in ('root', 'spine05', 'pelvis'): return 'hips'
    if s in ('spine04', 'spine03'): return 'torso'
    if s in ('spine02', 'spine01', 'breast'): return 'chest'
    if s in ('clavicle', 'shoulder01'): return 'cl' + side
    if s.startswith('upperarm'): return 'sh' + side
    if s.startswith('lowerarm'): return 'el' + side
    if s == 'wrist' or s.startswith(('finger', 'metacarpal')): return 'ha' + side
    if s.startswith('upperleg'): return 'hip' + side
    if s.startswith('lowerleg'): return 'kn' + side
    if s == 'foot' or s.startswith('toe'): return 'ft' + side
    if s.startswith('neck'): return 'neck'
    return 'head'

JOINTS = ['hips', 'torso', 'chest', 'neck', 'head', 'clN', 'shN', 'elN', 'haN', 'clB', 'shB', 'elB', 'haB',
          'hipN', 'knN', 'ftN', 'hipB', 'knB', 'ftB']
PARENT = dict(hips=None, torso='hips', chest='torso', neck='chest', head='neck',
              clN='chest', shN='clN', elN='shN', haN='elN', clB='chest', shB='clB', elB='shB', haB='elB',
              hipN='hips', knN='hipN', ftN='knN', hipB='hips', knB='hipB', ftB='knB')
JOINT_AT = dict(hips='joint-pelvis', torso='joint-spine-4', chest='joint-spine-2', neck='joint-neck', head='joint-head',
                clN='joint-r-clavicle', shN='joint-r-shoulder', elN='joint-r-elbow', haN='joint-r-hand',
                clB='joint-l-clavicle', shB='joint-l-shoulder', elB='joint-l-elbow', haB='joint-l-hand',
                hipN='joint-r-upper-leg', knN='joint-r-knee', ftN='joint-r-ankle',
                hipB='joint-l-upper-leg', knB='joint-l-knee', ftB='joint-l-ankle')

_base = None
def base():
    global _base
    if _base:
        return _base
    V, T, F, FT, G = [], [], [], [], []
    g = None
    for l in open(os.path.join(DATA, '3dobjs', 'base.obj')):
        p = l.split()
        if not p: continue
        if p[0] == 'v': V.append([float(x) for x in p[1:4]])
        elif p[0] == 'vt': T.append([float(x) for x in p[1:3]])
        elif p[0] == 'g': g = p[1]
        elif p[0] == 'f':
            F.append([int(t.split('/')[0]) - 1 for t in p[1:]])
            FT.append([int(t.split('/')[1]) - 1 if '/' in t else 0 for t in p[1:]])
            G.append(g)
    W = json.load(open(os.path.join(DATA, 'rigs', 'standard', 'weights.default.json')))['weights']
    _base = dict(V=np.array(V), T=np.array(T), F=F, FT=FT, G=np.array(G), W=W)
    return _base

_tc = {}
def target(path):
    """A MakeHuman shape target: vertex numbers and offsets."""
    if path not in _tc:
        i, d = [], []
        with gzip.open(os.path.join(DATA, 'targets', path + '.target.gz'), 'rt') as f:
            for l in f:
                if l[0] == '#' or not l.strip(): continue
                p = l.split()
                i.append(int(p[0])); d.append([float(x) for x in p[1:4]])
        _tc[path] = (np.array(i, int), np.array(d).reshape(-1, 3))
    return _tc[path]

def add(V, path, w):
    if abs(w) < 1e-4: return
    i, d = target(path)
    V[i] += d * w

def tri(v):
    """0..1 slider to weights for min / average / max."""
    return {'min': max(0, 1 - 2 * v), 'average': 1 - abs(2 * v - 1), 'max': max(0, 2 * v - 1)}

def to_game(P):
    P = np.asarray(P)
    return np.stack([P[..., 2], P[..., 0], P[..., 1]], -1) / 10.0

def rot(axis, a):
    x, y, z = np.asarray(axis, float) / np.linalg.norm(axis)
    c, s = np.cos(a), np.sin(a)
    C = 1 - c
    return np.array([[c + x*x*C, x*y*C - z*s, x*z*C + y*s], [y*x*C + z*s, c + y*y*C, y*z*C - x*s], [z*x*C - y*s, z*y*C + x*s, c + z*z*C]])

class Human:
    """gender: 'male'/'female'. old, muscle, weight: 0..1. tweaks: {target: amount}; an 'lr:' prefix does both sides."""
    def __init__(self, gender, old, muscle, weight, height, tweaks):
        B = base()
        V = B['V'].copy()
        for age, wa in (('young', 1 - old), ('old', old)):
            add(V, f'macrodetails/{RACE}-{gender}-{age}', wa)
            for m, wm in tri(muscle).items():
                for w, ww in tri(weight).items():
                    if wa * wm * ww > 0:
                        add(V, f'macrodetails/universal-{gender}-{age}-{m}muscle-{w}weight', wa * wm * ww)
        for k, a in tweaks.items():
            if k.startswith('lr:'):
                d, n = k[3:].split('/')
                add(V, f'{d}/l-{n}', a); add(V, f'{d}/r-{n}', a)
            else:
                add(V, k, a)
        self.G, self.F, self.FT, self.T = B['G'], B['F'], B['FT'], B['T']
        self.nbody = 13380
        P = to_game(V)
        lo, hi = P[:self.nbody, 2].min(), P[:self.nbody, 2].max()
        self.scale = height / (hi - lo)
        self.P = (P - [0, 0, lo]) * self.scale
        self.expr = {}
        for n, parts in dict(blink=[('eye-left-closure', 1), ('eye-right-closure', 1)],
                             angry=[('eyebrows-left-down', 1), ('eyebrows-right-down', 1), ('nose-compression', .5), ('eye-left-slit', .35), ('eye-right-slit', .35), ('mouth-compression', .4)],
                             pain=[('mouth-open', .75), ('mouth-retraction', .7), ('eyebrows-left-down', .8), ('eyebrows-right-down', .8), ('eye-left-slit', .9), ('eye-right-slit', .9), ('nose-compression', .8)],
                             smile=[('mouth-corner-puller', .8), ('eyebrows-left-up', .3), ('eyebrows-right-up', .3)]).items():
            D = np.zeros_like(V)
            for t, a in parts:
                add(D, f'expression/units/{RACE}/{t}', a)
            self.expr[n] = to_game(D) * self.scale
        self._weights()
        self.J = {j: self.joint(JOINT_AT[j]) for j in JOINTS}

    def joint(self, g):
        fs = [f for f, n in zip(self.F, self.G) if n == g]
        return self.P[sorted({v for f in fs for v in f})].mean(0)

    def _weights(self):
        n = len(self.P)
        self.W = np.zeros((n, len(JOINTS)))
        self.fw = {}
        self.finger = np.zeros(n)
        for b, l in base()['W'].items():
            if not l: continue
            a = np.array(l)
            i = a[:, 0].astype(int)
            self.W[i, JOINTS.index(bone_joint(b))] += a[:, 1]
            if b.startswith('finger'):
                w = np.zeros(n); w[i] = a[:, 1]; self.fw[b] = w; self.finger += w
        s = self.W.sum(1, keepdims=True)
        self.W = np.where(s > 0, self.W / np.maximum(s, 1e-9), 0)

    def fists(self, curl=(1.35, 1.65, 1.0), thumb=(0.35, 0.6, 0.75)):
        """Close both hands into fists by turning each finger joint, then keep that as the rest shape."""
        for side, mh in (('R', 'r'), ('L', 'l')):
            j = lambda f, k: self.joint(f'joint-{mh}-finger-{f}-{k}')
            wrist = self.joint(f'joint-{mh}-hand')
            idx, pky = j(2, 1), j(5, 1)
            ahead = (idx + pky) / 2 - wrist
            ahead /= np.linalg.norm(ahead)
            across = pky - idx
            across -= ahead * across.dot(ahead)
            across /= np.linalg.norm(across)
            palm = np.cross(ahead, across)
            # The palm side is the one the thumb sits towards.
            if palm.dot(j(1, 3) - (idx + pky) / 2) < 0: palm = -palm
            axis = np.cross(ahead, palm)
            new = self.P.copy(); acc = np.zeros((len(self.P), 3)); tot = np.zeros(len(self.P))
            for f in range(1, 6):
                M = np.eye(4)
                pts = [j(f, k) for k in (1, 2, 3)]
                for k in range(3):
                    if f == 1:
                        d = pts[2] - pts[1]; d /= np.linalg.norm(d)
                        tgt = across * 0.75 + palm * 0.5 + ahead * 0.35
                        ax = np.cross(d, tgt); ang = thumb[k]
                    else:
                        ax, ang = axis, curl[k] * (1 + 0.04 * (f - 3))
                    R = np.eye(4); R[:3, :3] = rot(ax, ang)
                    if f > 1 and k == 0:
                        # Draw the spread fingers together before curling them.
                        d = pts[1] - pts[0]; d = d - palm * d.dot(palm); d /= np.linalg.norm(d)
                        a = math.atan2(np.cross(d, ahead).dot(palm), d.dot(ahead))
                        R[:3, :3] = R[:3, :3] @ rot(palm, a * 0.9)
                    A = np.eye(4); A[:3, 3] = pts[k]; Z = np.eye(4); Z[:3, 3] = -pts[k]
                    M = M @ A @ R @ Z
                    w = self.fw[f'finger{f}-{k + 1}.{side}']
                    acc += w[:, None] * (self.P @ M[:3, :3].T + M[:3, 3]); tot += w
            tot = np.clip(tot, 0, 1)
            m = tot > 0
            new[m] = acc[m] + self.P[m] * (1 - tot[m])[:, None]
            self.P = new

    def group(self, g):
        return [i for i, n in enumerate(self.G) if n == g]
