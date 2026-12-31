# Paints each fighter's textures: colour, roughness/metal/shade and surface detail.
# Works on the baked position of every texel, so patterns run smoothly across the seams.
import math
import numpy as np

ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((np.asarray(x, np.float32) - a) / (b - a), 0, 1))
gau = lambda x, c, w: np.exp(-((x - c) / w) ** 2)
def hexc(h): return np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)], np.float32)
def mix(a, b, t): return a + (b - a) * np.asarray(t)[..., None]

_perm = np.random.RandomState(7).permutation(256).astype(np.int32); _perm = np.concatenate([_perm, _perm])
_grad = np.random.RandomState(8).normal(size=(256, 3)).astype(np.float32); _grad /= np.linalg.norm(_grad, axis=1, keepdims=True)
def noise(P, scale, seed=0.0):
    """Gradient noise, about -1..1. scale is waves per metre (or one per axis)."""
    p = (P * np.asarray(scale, np.float32) + seed * 13.7).astype(np.float32)
    i = np.floor(p).astype(np.int32); f = p - i; i &= 255
    u = f * f * f * (f * (f * 6 - 15) + 10)
    out = 0
    for dx in (0, 1):
        wx = u[:, 0] if dx else 1 - u[:, 0]
        a = _perm[i[:, 0] + dx]
        for dy in (0, 1):
            wy = u[:, 1] if dy else 1 - u[:, 1]
            b = _perm[a + ((i[:, 1] + dy) & 255)]
            for dz in (0, 1):
                wz = u[:, 2] if dz else 1 - u[:, 2]
                g = _grad[_perm[b + ((i[:, 2] + dz) & 255)]]
                out = out + wx * wy * wz * (g[:, 0] * (f[:, 0] - dx) + g[:, 1] * (f[:, 1] - dy) + g[:, 2] * (f[:, 2] - dz))
    return out * 1.7
def fbm(P, scale, n=3, seed=0.0):
    s = np.asarray(scale, np.float32); out, a = 0, 1.0
    for k in range(n):
        out = out + noise(P, s * 2 ** k, seed + k * 3.1) * a; a *= 0.5
    return out / 1.6

class C:
    """The texels of one piece: P position, N normal, m masks; joints and face landmarks from the body."""
    def __init__(s, h, P, N, m):
        s.h, s.P, s.N, s.m, s.n = h, P, N, m, len(P)
        s.x, s.y, s.z = P.T
    def flat(s, col): return np.tile(hexc(col) if isinstance(col, str) else col, (s.n, 1))

def weave(c, size=0.0011):
    """Fine cloth threads."""
    return (np.sin(c.x * 6.283 / size) + np.sin(c.y * 6.283 / size) + np.sin(c.z * 6.283 / size)) / 3

def frost(c, col, rough, amount, seed=3.0, up=0.35):
    """Snow resting on whatever faces the sky."""
    # Broad drifts where the cloth faces up, broken into grains so it reads as snow rather than paint.
    n = fbm(c.P, 20, 3, seed); g = noise(c.P, 260, seed + 1); g2 = noise(c.P, 620, seed + 2)
    up_ = np.clip(c.N[:, 2], 0, 1)
    base = ss(1.02 - amount, 1.40 - amount, up_ + 0.40 * n)
    s = ss(0.42, 0.62, base + 0.20 * g + 0.14 * g2) * ss(0.02, 0.25, base)
    sp = ss(0.52, 0.70, noise(c.P, 230, seed + 4)) * ss(0.1, 0.8, up_) * np.minimum(1, amount * 2.2)
    s = np.maximum(s, sp * 0.8)
    return mix(col, hexc('#dfe7f2') * (0.93 + 0.07 * g2)[:, None], s * 0.94), rough * (1 - s) + 0.8 * s, s

# ---------- Skin and hair ----------
def skin(c, tone, warm, dark, lip, age=0.0, stubble=0.0, hair='#17110f', style='fade', cold=0.0):
    m, P = c.m, c.P
    hx, fx, fy, fz, mz = m['hair'], m['fx'], m['fy'], m['fz'], m['mz']
    head = ss(-0.20, -0.15, fz) * ss(0.16, 0.13, np.hypot(fx + 0.06, fy))
    col = c.flat(tone)
    b = fbm(P, 9, 3, 1); b2 = fbm(P, 45, 3, 2); b3 = noise(P, 420, 3)
    col = mix(col, hexc(warm), np.clip(0.32 + 0.5 * b, 0, 1) * 0.6)
    col = mix(col, hexc(dark), np.clip(0.25 - 0.6 * b2, 0, 1) * 0.38)
    col *= (1 + 0.045 * b3)[:, None]
    fyA = np.abs(fy)
    front = head * ss(-0.05, -0.01, fx)
    # Warmer cheeks, nose and ears; darker eye sockets and jaw line
    col = mix(col, hexc(warm) * [1.12, 0.92, 0.9], front * (gau(fyA, 0.036, 0.018) * gau(fz, -0.033, 0.02) * 0.5 + gau(fyA, 0, 0.014) * gau(fz, -0.035, 0.018) * 0.4))
    col = mix(col, hexc(warm) * [1.1, 0.85, 0.82], ss(0.5, 0.9, m['ear']) * 0.30)
    col = mix(col, hexc(dark) * 0.8, front * np.clip(gau(fyA, 0.031, 0.021) * gau(fz, 0.002, 0.015), 0, 1) * 0.55)
    # Lips
    lp = ss(0.20, 0.5, m['lips'] + 0.06 * b2) * front
    col = mix(col, hexc(lip), lp * 0.8)
    line = gau(mz, 0.0, 0.0016) * (fyA < 0.026) * front
    height = 0.00016 * noise(P, 620, 4) + 0.00012 * noise(P, 1100, 5) + 0.00022 * fbm(P, 160, 2, 6)
    height = height - lp * 0.00022 * np.abs(np.sin(fy * 2600 + 2 * b2))
    rough = 0.56 + 0.07 * b2 + 0.05 * noise(P, 300, 8)
    oily = front * (gau(fyA, 0, 0.022) * (fz > -0.06)) * 0.10 + front * gau(fyA, 0.04, 0.02) * gau(fz, -0.02, 0.02) * 0.07
    rough = rough - oily - lp * 0.12
    # Upper lash line and the rim of the eyelids
    lid = ss(0.55, 0.95, m['lid']) * front
    col = mix(col, hexc('#120a08'), lid * ss(-0.004, 0.003, fz) * 0.75)
    # Eyebrows: short hairs following an arch
    t = np.clip((fyA - 0.012) / 0.040, 0, 1)
    arch = 0.0185 + 0.0065 * np.sin(np.clip(t * 1.25, 0, 1) * 2.4) - 0.004 * t
    wide = 0.0046 * (1 - 0.6 * t)
    hairs = 0.5 + 0.5 * noise(np.stack([fy * 1.0 + fz * 0.7 * np.sign(fy), fz, fx], 1), (900, 260, 260), 11)
    brow = ss(1.25, 0.55, np.abs(fz - arch) / wide) * (fyA > 0.010) * (fyA < 0.055) * front
    brow = brow * (0.35 + 0.65 * ss(0.25, 0.65, hairs))
    bc = hexc(hair) if age < 0.5 else hexc('#b9b5b1')
    col = mix(col, bc, brow * 0.92); height = height + brow * 0.0005 * hairs; rough = rough + brow * 0.15
    if age:
        # Lines in the forehead, crow's feet and folds beside the mouth
        fl = np.sin((fz - 0.004 * np.cos(fy * 45)) * 690 + 1.3 * noise(P, 30, 12))
        f = np.clip(fl, 0, 1) ** 3 * gau(fz, 0.047, 0.014) * ss(0.055, 0.03, fyA) * front
        cr = np.clip(np.sin(np.arctan2(fz - 0.0, fyA - 0.040) * 15), 0, 1) ** 2 * gau(np.hypot(fyA - 0.055, fz), 0, 0.012) * front
        nl = gau(fyA - (0.020 + 0.35 * np.clip(-0.035 - fz, 0, 0.05)), 0, 0.0022) * ss(-0.03, -0.042, fz) * ss(-0.085, -0.07, fz) * front
        g = f + cr + nl * 1.3
        height = height - age * 0.0011 * g; col = mix(col, hexc(dark) * 0.75, np.clip(g, 0, 1) * 0.55 * age)
        sp = ss(0.42, 0.6, noise(P, 95, 14)) * 0.35; col = mix(col, hexc(dark) * 0.7, sp * age)
    if age:
        lo = np.interp(fx, [-0.085, -0.062, -0.035, -0.01, 0.03], [0.068, 0.056, 0.013, 0.004, 0.0]).astype(np.float32)
        a_ = np.maximum(ss(0.012, -0.004, mz - lo) * ss(-0.09, -0.075, fx), ss(0.0, 0.004, mz) * ss(0.028, 0.018, mz) * ss(0.042, 0.032, fyA) * (fx > -0.025)) * ss(-0.075, -0.055, mz) * head * (1 - lp)
        col = mix(col, hexc('#b5b2b1'), np.clip(a_ * (0.5 + 0.6 * noise(P, 640, 15)), 0, 0.95)); height = height + a_ * 0.0004
    if stubble:
        jaw = ss(0.012, -0.008, mz - np.interp(fx, [-0.09, -0.06, -0.02, 0.03], [0.045, 0.03, 0.0, -0.004]).astype(np.float32)) * ss(-0.10, -0.075, fx) * ss(-0.075, -0.055, mz)
        mou = ss(0.004, 0.008, mz) * ss(0.019, 0.014, mz) * ss(0.040, 0.034, fx) * ss(0.036, 0.028, fyA) * (fx > -0.02)
        mou = mou * (1 - ss(0.016, 0.012, fyA) * ss(0.009, 0.012, mz))  # not on the underside of the nose
        goat = ss(0.030, 0.020, fyA) * ss(-0.012, -0.018, mz)
        area = np.clip(np.maximum(jaw * (0.62 + 0.38 * goat), mou * 0.9), 0, 1) * head * (1 - lp)
        dots = 0.55 + 0.45 * noise(P, 780, 15)
        col = mix(col, hexc(hair), np.clip(area * dots * stubble * 1.25, 0, 0.93)); height = height + area * 0.0004 * dots; rough = rough + area * 0.16
    # Hair on the scalp
    if style == 'fade':
        dens = ss(-0.002, 0.040, hx + 0.004 * noise(P, 220, 16)) * head
        curl = np.abs(noise(P, 330, 17)) + 0.6 * np.abs(noise(P, 640, 18))
        cover = np.clip(dens * 1.35 - 0.30 * curl * (1 - dens) + 0.25 * ss(0, 0.006, hx) * head, 0, 1)
        hc = mix(c.flat(hair), hexc('#2f2522'), np.clip(curl * 0.7, 0, 1))
        col = mix(col, hc, cover * 0.97); height = height + dens * 0.0021 * curl; rough = rough * (1 - cover) + 0.82 * cover
        # A shaved line at the temple
        ln = gau(fz - (0.034 + 0.10 * (fx + 0.04)), 0, 0.0016) * (fx < 0.0) * (fx > -0.075) * ss(0.0, 0.004, hx) * head
        col = mix(col, hexc(tone), ln * 0.75)
    elif style == 'rows':
        on = ss(0.000, 0.004, hx) * head
        r = np.abs(np.sin(np.pi * fy / 0.019))
        part = ss(0.42, 0.16, r)
        tw = 0.5 + 0.5 * np.sin((fx * 1.0 + np.abs(((fy / 0.019) % 1) - 0.5) * 0.02) * 1150)
        hc = mix(c.flat(hair), hexc('#3a2b26'), np.clip(tw * 0.6 + 0.3 * noise(P, 500, 19), 0, 1) * r)
        col = mix(col, mix(hc, hexc(dark), part * 0.75), on); height = height + on * (0.0012 * tw * r + 0.002 * np.sqrt(r)); rough = rough * (1 - on) + 0.6 * on
    else:
        on = ss(0.0, 0.010, hx + 0.003 * noise(P, 220, 16)) * head
        curl = np.abs(noise(P, 300, 17)) + 0.6 * np.abs(noise(P, 640, 18))
        col = mix(col, mix(c.flat('#7d7a79'), hexc('#d0cecc'), np.clip(curl, 0, 1)), on); height = height + on * 0.002 * curl; rough = rough * (1 - on) + 0.85 * on
    # Nails and knuckles read from the slightly paler palms
    if cold:
        col, rough, s = frost(c, col, rough, cold * (1 - 0.65 * front), 5.0)
        height = height + s * 0.0012
    return col, rough, 0, height

def eye(c, iris='#3a2010'):
    h = c.h; col = np.empty((c.n, 3), np.float32); rough = np.full(c.n, 0.10, np.float32)
    ce = [h.joint('joint-r-eye'), h.joint('joint-l-eye')]
    cen = np.where(c.y[:, None] < 0, ce[0], ce[1])
    d = c.P - cen; r = np.linalg.norm(d, axis=1); d = d / r[:, None]
    side = np.sign(c.y)
    look = np.stack([np.full(c.n, 0.998), -side * 0.03, np.full(c.n, -0.02)], 1)
    a = np.arccos(np.clip((d * look).sum(1), -1, 1)); th = np.arctan2(d[:, 2], d[:, 1])
    white = mix(c.flat('#d9d0c6'), hexc('#a8685a'), ss(0.55, 1.25, a) * 0.55)
    vein = ss(0.05, 0.0, np.abs(noise(np.stack([th * 0.02, a * 0.01, r * 0], 1), 420, 2))) * ss(0.6, 1.1, a)
    white = mix(white, hexc('#9c3b30'), vein * 0.35)
    fib = noise(np.stack([np.cos(th) * 0.03, np.sin(th) * 0.03, a * 0.004], 1), 500, 4)
    ir = mix(c.flat(iris), hexc(iris) * 2.1 + 0.03, np.clip(0.3 + 0.5 * fib, 0, 1) * ss(0.16, 0.36, a))
    ir = mix(ir, hexc('#0a0605'), ss(0.40, 0.49, a) * 0.8)
    col = mix(white, ir, ss(0.515, 0.475, a)); col = mix(col, hexc('#030303'), ss(0.20, 0.175, a))
    # The upper lid shades the top of the eye.
    col = col * (1 - 0.45 * ss(0.15, 0.55, d[:, 2]))[:, None]
    return col, rough, 0, 0

def beard(c):
    P = c.P
    s = noise(P, (190, 190, 26), 1); s2 = noise(P, (520, 520, 60), 2); s3 = noise(P, (60, 60, 14), 3)
    col = mix(c.flat('#8f8d8f'), hexc('#dedee0'), np.clip(0.55 + 0.6 * s + 0.35 * s2, 0, 1))
    col = mix(col, hexc('#5a585b'), np.clip(-0.2 - s3 - 0.4 * s, 0, 1) * 0.6)
    ice = ss(0.35, 0.6, noise(P, (120, 120, 40), 6)) * 0.5
    col = mix(col, hexc('#d9e6f2'), ice)
    return col, 0.72 - ice * 0.3, 0, 0.0030 * s + 0.0013 * s2 + 0.003 * s3

def braid(c):
    u, v = c.m['u'], c.m['v']
    tw = np.sin(u * 95 + v * 6.283); f = noise(c.P, 650, 2)
    col = mix(c.flat('#120d0c'), hexc('#3b2b26'), np.clip(0.35 + 0.35 * tw + 0.4 * f, 0, 1))
    return col, 0.52 + 0.1 * f, 0, 0.0016 * tw + 0.0004 * f

# ---------- Cloth ----------
def kente(u, v, block=0.05):
    """Woven strip pattern: u runs along the cloth, v across it, both in metres."""
    G, R, N_, K = hexc('#d99a1e'), hexc('#a8241d'), hexc('#1c6b41'), hexc('#15120f')
    n = len(u); strip = np.floor(v / block).astype(int); a = u / block + (strip % 2) * 1.0
    cell = np.floor(a).astype(int) % 4; fu = a % 1; fv = (v / block) % 1
    col = np.where((cell % 2 == 0)[:, None], G, np.where((cell == 1)[:, None], R, N_)).astype(np.float32)
    bars = (np.floor(fu * 8).astype(int) % 2 == 0) & (cell % 2 == 1)
    col[bars] = np.where((cell[bars] == 1)[:, None], G, K)
    d = np.abs(fu - 0.5) + np.abs(np.floor(fv * 9) / 9 + 0.055 - 0.5)
    dia = (cell % 2 == 0); col[dia & (d < 0.44)] = N_; col[dia & (d < 0.30)] = K; col[dia & (d < 0.17)] = R
    edge = (fv < 0.07) | (fv > 0.93); col[edge] = K
    return col

def cloth_kente(c, u, v, block=0.05, dirt=0.35, snow=0.0):
    wob = 0.0012 * noise(c.P, 45, 1)
    col = kente(u + wob, v + wob, block)
    th = np.sin(u * 6.283 / 0.0016) * 0.5 + np.sin(v * 6.283 / 0.0022) * 0.5
    f = fbm(c.P, 30, 3, 2)
    col = col * (0.86 + 0.10 * th + 0.14 * f)[:, None]
    col = mix(col, col.mean(1, keepdims=True) * np.array([0.8, 0.72, 0.62]), np.clip(dirt * (0.4 + f), 0, 0.6))
    rough = 0.80 - 0.10 * (th > 0.3)
    h = 0.00028 * th + 0.0006 * f
    if snow: col, rough, s = frost(c, col, rough, snow, 7); h = h + 0.0015 * s
    return col, rough, 0, h

def cyl(c, r=0.15): return np.arctan2(c.y, c.x) * r

def leather(c, base, worn, rough=0.52, snow=0.0, lace=None):
    P = c.P; f = fbm(P, 24, 3, 1); g = np.abs(noise(P, 230, 2)); w = np.abs(noise(P * [1, 1, 1.8], 48, 3))
    col = mix(c.flat(base), hexc(worn), np.clip(0.25 + 0.7 * f, 0, 1) * 0.6)
    crease = ss(0.10, 0.0, w); col = mix(col, hexc(base) * 0.45, crease * 0.45)
    h = 0.0005 * g - 0.0010 * crease + 0.001 * f
    r = rough + 0.14 * f + 0.1 * crease; met = 0
    if lace:
        z0, z1, xf = lace
        J = c.h.J; cy = np.where(c.y < 0, J['ftN'][1], J['ftB'][1]); dy = c.y - cy + 0.10 * (c.x - J['ftN'][0]) * -np.sign(cy)
        on = (c.x > J['ftN'][0] + 0.015) & (c.z > z0) & (c.z < z1) & (np.abs(dy) < 0.032) & (c.N[:, 0] > 0.1)
        ph = (c.z - z0) / 0.021
        l = np.minimum(np.abs(((ph + dy * 14) % 1) - 0.5), np.abs(((ph - dy * 14) % 1) - 0.5))
        lc = ss(0.17, 0.10, l) * on
        col = mix(col, hexc('#c9b48c') * (0.85 + 0.15 * np.sin(c.z * 5000))[:, None], lc) if False else mix(col, hexc('#c4ad84'), lc)
        h = h + lc * 0.0022; r = r * (1 - lc) + 0.85 * lc
        ey = ss(0.0042, 0.0028, np.hypot(np.abs(dy) - 0.034, ((ph % 1) - 0.5) * 0.021)) * (c.x > J['ftN'][0] + 0.005) * (c.z > z0) * (c.z < z1)
        col = mix(col, hexc('#b08d52'), ey); met = ey * 0.9; r = r * (1 - ey) + 0.35 * ey
    dirt = ss(0.10, 0.0, c.z) * (0.5 + 0.5 * f); col = mix(col, hexc('#8d8a88'), dirt * 0.4)
    if snow: col, r, s = frost(c, col, r, snow, 4); h = h + 0.002 * s
    return col, r, met, h

def denim(c, base, worn, seam=None, twill=0.0016, snow=0.0):
    P = c.P; f = fbm(P, 14, 3, 1); w = fbm(P * [1, 1, 2.4], 30, 3, 2); t = np.sin((c.z + np.arctan2(c.y, c.x) * 0.12) * 6.283 / twill)
    J = c.h.J; kz = J['knN'][2]
    wear = np.clip(gau(c.z, kz + 0.02, 0.07) * (c.N[:, 0] > 0.2) * 0.7 + 0.35 * np.clip(w, 0, 1), 0, 1)
    col = mix(c.flat(base), hexc(worn), wear); col = col * (0.95 + 0.05 * t + 0.14 * f)[:, None]
    h = 0.00012 * t + 0.0022 * w + 0.0016 * noise((P + P[:, 2:3] * np.array([0.4, 0.3, 0], np.float32)) * [1, 1, 1.6], 20, 7)
    side = np.where(c.y < 0, J['hipN'][1], J['hipB'][1])
    sl = gau(c.x - (J['hipN'][0] + (c.z - J['hipN'][2]) * -0.02), 0, 0.0035) * (np.abs(c.y) > np.abs(side))
    h = h - 0.0016 * sl; col = mix(col, col * 0.6, sl * 0.7)
    dirt = ss(kz - 0.05, 0.2, c.z) * np.clip(0.4 + f, 0, 1); col = mix(col, hexc('#9b978f'), dirt * 0.28)
    r = 0.86 + 0.05 * f
    if snow: col, r, s = frost(c, col, r, snow, 6); h = h + 0.0015 * s
    return col, r, 0, h

def nylon(c, base, dark, bands, z0, band):
    """Down-jacket shell: quilting seams, puckers beside them and a soft sheen."""
    P = c.P; a = ((c.z - z0) / band) % 1; d = np.minimum(a, 1 - a) * band
    seam = gau(d, 0, 0.0022); pucker = np.exp(-d / 0.012)
    pk = noise(P, (95, 95, 14), 1) * pucker; f = fbm(P, 26, 3, 2); fine = noise(P, (150, 150, 90), 3)
    col = mix(c.flat(base), hexc(dark), np.clip(seam * 0.8 + 0.30 * np.clip(-pk, 0, 1) + 0.25 * np.clip(-f, 0, 1), 0, 1))
    st = seam * (np.sin((np.arctan2(c.y, c.x) * 0.16) * 6.283 / 0.0042) > 0) * gau(d, 0, 0.0009)
    col = mix(col, hexc(base) * 1.25, st * 0.6)
    h = -0.0030 * seam + 0.0040 * pk + 0.0030 * f + 0.0009 * fine
    r = 0.54 + 0.12 * f + 0.2 * seam
    col, r, s = frost(c, col, r, 0.20, 8); h = h + 0.0015 * s
    return col, r, 0, h

def rubber(c, base='#1a1a1c'):
    a = np.arctan2(c.y, c.x); tread = ss(0.2, 0.5, np.sin(c.x * 6.283 / 0.022)) * ss(0.010, 0.004, c.z)
    col = c.flat(base) * (1 + 0.15 * fbm(c.P, 60, 2, 1))[:, None]; col = mix(col, hexc('#b9bdc6'), ss(0.0, -0.02, c.z) * np.clip(0.5 + fbm(c.P, 30, 2, 2), 0, 1) * 0.7)
    return col, 0.8, 0, 0.002 * tread
def metal(c, base='#c8952f', rough=0.28):
    f = fbm(c.P, 70, 3, 1); g = np.abs(noise(c.P, 200, 2))
    return mix(c.flat(base), hexc(base) * 0.45, np.clip(0.2 - f, 0, 1) * 0.6), rough + 0.14 * f + 0.05 * g, 1.0, 0.0006 * f + 0.0002 * g
def fur(c, a, b):
    s = noise(c.P, (300, 300, 60), 1); t = noise(c.P, (110, 110, 40), 2)
    return mix(c.flat(a), hexc(b), np.clip(0.5 + 0.5 * s + 0.4 * t, 0, 1)), 0.92, 0, 0.004 * t + 0.002 * s
def yarn(c, col, period=0.006):
    t = np.sin(c.z * 6.283 / period + np.sin(np.arctan2(c.y, c.x) * 120) * 1.2)
    f = noise(c.P, 500, 1); k = c.flat(col) * (0.86 + 0.14 * t + 0.10 * f)[:, None]
    return k, 0.92, 0, 0.0009 * t + 0.0003 * f

# ---------- Who wears what ----------
def look(cid, name, c):
    h = c.h; J = h.J; waist, neck = J['torso'][2], J['neck'][2]
    m = c.m
    if name == 'eye': return eye(c, '#2e190c' if cid != 'nana' else '#4b5a68')
    if name == 'sole': return rubber(c, '#191919' if cid != 'pip' else '#22242a')
    if name == 'fringe':
        return yarn(c, '#a8241d' if cid == 'kofi' else '#1f7a4c', 0.003)
    if cid == 'kofi':
        if name == 'skin':
            col, r, me, ht = skin(c, '#6b4029', '#7f4b30', '#472717', '#7a3f36', stubble=0.85)
            return col, r, me, ht
        if name == 'wrap':
            P = c.P; el = np.where(c.y[:, None] < 0, J['elN'], J['elB']); ha = np.where(c.y[:, None] < 0, J['haN'], J['haB'])
            ax = ha - el; ax = ax / np.linalg.norm(ax, axis=1, keepdims=True); t = ((P - el) * ax).sum(1)
            q = P - el - ax * t[:, None]; an = np.arctan2(q[:, 2], q[:, 1] * np.sign(c.y))
            s = (t + an * 0.0045 + 0.002 * noise(P, 22, 3)) / 0.026; e = s % 1
            edge = ss(0.13, 0.0, e); f = fbm(P, 28, 3, 1); w = np.sin(t * 6.283 / 0.0014) * np.sin(an * 190)
            col = mix(c.flat('#cfc6b4'), hexc('#8d7f69'), np.clip(edge * 0.75 + 0.5 * f, 0, 1) * 0.7)
            knuck = ss(0.02, 0.06, t - np.linalg.norm(ha - el, axis=1)); col = mix(col, hexc('#7a5f4b'), knuck * np.clip(0.4 + f, 0, 1) * 0.6)
            return col, 0.9, 0, 0.0016 * e - 0.0012 * edge + 0.0002 * w + 0.0006 * f
        if name == 'trousers': return denim(c, '#22262f', '#4d5564', snow=0.12)
        if name == 'pocket':
            col, r, me, ht = denim(c, '#1e222a', '#454c5a'); kz = J['knN'][2]
            fl = gau(c.z, kz + 0.215, 0.003); return mix(col, hexc('#0d0f13'), fl * 0.8), r, me, ht - 0.002 * fl
        if name == 'boot': return leather(c, '#3a2417', '#6e4a2f', 0.5, snow=0.16, lace=(0.10, 0.255, 0))
        if name == 'vest':
            col, r, me, ht = nylon(c, '#a31a1c', '#4d0a0e', 0, waist - 0.005, 0.072)
            ho = ss(neck + 0.030, neck + 0.045, c.z); return mix(col, hexc('#1a1416'), ho * 0.85), r + 0.2 * ho, me, ht
        if name == 'zip': return metal(c, '#b5a27a', 0.35)
        if name == 'sash': return cloth_kente(c, cyl(c, 0.17), c.z - waist + 0.2, 0.034)
        if name == 'sashTail': return cloth_kente(c, m['u'] * 0.26, m['v'] * 0.0999, 0.0334)
        if name == 'scarf': return cloth_kente(c, m['u'] * 1.25, m['v'] * 0.1699, 0.034, snow=0.16)
        if name == 'scarfTail': return cloth_kente(c, m['u'] * 0.29, m['v'] * 0.1019, 0.034)
    if cid == 'pip':
        if name == 'skin': return skin(c, '#7a4a30', '#8f5638', '#54301e', '#8a4540', style='rows', hair='#130d0c')
        if name == 'braid': return braid(c)
        if name == 'trousers':
            col, r, me, ht = denim(c, '#15171d', '#2a2e38', twill=0.0012); kz = J['knN'][2]
            hy = np.where(c.y < 0, J['knN'][1], J['knB'][1]); st = ss(0.017, 0.014, np.abs(c.x - J['knN'][0] + 0.012)) * (np.abs(c.y) > np.abs(hy)) * ss(kz + 0.05, kz + 0.08, c.z)
            return mix(col, hexc('#d8dbe0'), st), 0.62, me, ht * 0.35
        if name == 'pad':
            kz = J['knN'][2]; g = gau(np.abs(c.z - kz), 0.024, 0.0022); return mix(c.flat('#1b1c20'), hexc('#c65a12'), ss(0.017, 0.013, np.abs(c.z - kz))), 0.45 + 0.1 * fbm(c.P, 60, 2, 1), 0, -0.002 * g + 0.0003 * noise(c.P, 500, 2)
        if name == 'boot': return leather(c, '#1d1e23', '#3b3d45', 0.45, snow=0.18, lace=(0.09, 0.185, 0))
        if name == 'bootFur' or name == 'fur': return fur(c, '#c9c3b8', '#f4f1ea')
        if name == 'jacket':
            P = c.P; f = fbm(P * [1, 1, 1.8], 24, 3, 1); w = noise(P, 700, 2)
            t = np.clip((c.z - (waist - 0.085)) / (neck - waist + 0.085), 0, 1)
            half = np.interp(t, [0, 0.12, 0.45, 0.75, 0.92, 1.0], [0.085, 0.100, 0.098, 0.074, 0.040, 0.030]).astype(np.float32)
            d = half - np.abs(c.y); fr = (c.N[:, 0] > -0.05) & (c.x > 0)
            bib = ss(0.0, 0.0015, d) * fr; pipe = gau(d, 0, 0.0035) * fr
            arm = np.abs(c.y) > 0.17
            col = mix(c.flat('#17191f'), hexc('#2b2f3a'), np.clip(0.3 + 0.7 * f, 0, 1)); col = mix(col, hexc('#d9dbdd') * (0.95 + 0.08 * f)[:, None], bib); col = mix(col, hexc('#d0600f'), ss(0.45, 0.6, pipe))
            for s in 'NB':
                a, b = J['el' + s], J['ha' + s]; L = np.linalg.norm(b - a); ax = (b - a) / L; q = ((P - a) @ ax.astype(np.float32)) / L
                own = np.sign(c.y) == np.sign(a[1]); col = mix(col, hexc('#d0600f'), gau(q, 0.42, 0.03) * own * (np.abs(c.y) > abs(a[1]) - 0.01) > 0.4)
            hx = np.abs(noise(P, 420, 3)); ht = 0.0032 * f + 0.00010 * w - 0.0018 * gau(np.abs(d - 0.004), 0, 0.0012) * fr
            col, r, s = frost(c, col, 0.55 + 0.1 * f, 0.20, 8); return col, r, 0, ht + 0.0015 * s
        if name == 'hood':
            col, r, s = frost(c, mix(c.flat('#17191f'), hexc('#d9dbdd'), ss(0.70, 0.74, m['v'])), np.full(c.n, 0.6, np.float32), 0.22, 9); return col, r, 0, 0.003 * fbm(c.P, 24, 3, 1)
        if name == 'glove':
            col, r, me, ht = leather(c, '#b9500f', '#d97a2a', 0.5); ha = np.where(c.y[:, None] < 0, J['haN'], J['haB']); el = np.where(c.y[:, None] < 0, J['elN'], J['elB'])
            ax = ha - el; ax = ax / np.linalg.norm(ax, axis=1, keepdims=True); t = ((c.P - ha) * ax).sum(1); cf = ss(-0.012, -0.018, t); return mix(col, hexc('#17181c'), cf), r, 0, ht
        if name == 'belt': return leather(c, '#24170f', '#4a3120', 0.5)
        if name == 'metal': return metal(c, '#c9983a', 0.3)
        if name == 'zip': return metal(c, '#d0761f', 0.35)
        if name == 'strap': return mix(yarn(c, '#d0600f', 0.004)[0], hexc('#101114'), np.abs(m['v'] - 0.5) > 0.32), 0.85, 0, 0.0002 * weave(c)
        if name == 'frame': return c.flat('#1a1b1f'), 0.42 + 0.1 * noise(c.P, 200, 1), 0, 0
        if name == 'lens':
            t = np.clip(m['v'], 0, 1); col = mix(c.flat('#e07a14'), hexc('#6a1f4a'), t); return col, 0.07, 0.75, 0
        if name in ('scarf', 'scarfTail'):
            u = m['u'] * (1.05 if name == 'scarf' else 0.21); v = m['v']; k = np.sin(u * 6.283 / 0.0075 + np.abs(((v * 26) % 1) - 0.5) * 6); rib = np.abs(((v * 26) % 1) - 0.5)
            band = ((u / 0.052) % 1) < 0.24; col = c.flat('#1c7246'); col[band] = hexc('#d9a524'); f = noise(c.P, 420, 1)
            col = col * (0.72 + 0.16 * k + 0.35 * rib + 0.10 * f)[:, None]; col, r, s = frost(c, col, np.full(c.n, 0.93, np.float32), 0.14, 5); return col, r, 0, 0.0011 * k + 0.0022 * rib + 0.001 * s
    if cid == 'nana':
        if name == 'skin': return skin(c, '#573426', '#6a3e2c', '#38201a', '#6b3f3a', age=1.0, style='white', cold=0.30)
        if name == 'beard': return beard(c)
        if name == 'trousers': return denim(c, '#2c241d', '#54483b', twill=0.003, snow=0.14)
        if name == 'boot': return leather(c, '#33231a', '#5e432f', 0.55, snow=0.24)
        if name == 'fur': return fur(c, '#8b7c6c', '#e4dfd6')
        if name == 'robe':
            u = (c.z - neck) * 0.707 + (c.y - 0.15) * 0.707 + np.sign(c.x) * 0.0; v = (c.z - neck) * 0.707 - (c.y - 0.15) * 0.707
            return cloth_kente(c, u + 3, v + 3, 0.062, 0.45, snow=0.36)
        if name == 'skirt': return cloth_kente(c, c.z, cyl(c, 0.22) + 3, 0.062, 0.5, snow=0.16)
        if name == 'sash':
            col, r, me, ht = leather(c, '#4a2c1a', '#7a5233', 0.5); g = (np.abs(((cyl(c, 0.2) / 0.05) % 1) - 0.5) + np.abs((c.z - waist - 0.015) / 0.05)) ; on = ss(0.40, 0.36, g) * (g > 0.2)
            return mix(col, hexc('#c8952f'), on), r * (1 - on) + 0.3 * on, on, ht + 0.0018 * on
        if name == 'kufi':
            a = m['v'] * 20; z = m['u']; w = 0.5 + 0.5 * np.sin(c.z * 6.283 / 0.0028) * np.sin(m['v'] * 6.283 * 130)
            col = mix(c.flat('#d8cfbb'), hexc('#a99c82'), np.clip(0.3 + fbm(c.P, 40, 3, 1), 0, 1) * 0.6) * (0.92 + 0.1 * w)[:, None]
            zz = np.abs(((a % 1) - 0.5) * 2); zc = z / 0.55; band = (zc > 0.14) & (zc < 0.92)
            d = np.abs(zc - (0.25 + 0.5 * zz)); d2 = np.abs(((zc - 0.5) * 1.3)) + np.abs((((a + 0.5) % 1) - 0.5) * 2) * 0.9
            g = np.clip(ss(0.085, 0.06, d) * band + ss(0.24, 0.20, d2) * band + ss(0.03, 0.02, np.abs(zc - 0.09)) + ss(0.03, 0.02, np.abs(zc - 0.96)), 0, 1)
            col = mix(col, hexc('#b9832a') * (0.85 + 0.25 * np.sin(c.z * 6.283 / 0.0018 + a * 9))[:, None], g)
            col, r, s = frost(c, col, 0.85 - 0.25 * g, 0.42, 9); return col, r, g * 0.45 * (1 - s), 0.0009 * g + 0.0004 * w + 0.002 * s
        if name == 'metal': return metal(c, '#c4902c', 0.3)
        if name == 'stone': return mix(c.flat('#14523c'), hexc('#2c8a66'), np.clip(0.5 + fbm(c.P, 120, 3, 1), 0, 1)), 0.25, 0, 0
        if name == 'bracer':
            col, r, me, ht = leather(c, '#3f2718', '#6e4a2e', 0.55); el = np.where(c.y[:, None] < 0, J['elN'], J['elB']); ha = np.where(c.y[:, None] < 0, J['haN'], J['haB'])
            L = np.linalg.norm(ha - el, axis=1); ax = (ha - el) / L[:, None]; t = ((c.P - el) * ax).sum(1) / L
            g = np.clip(ss(0.02, 0.014, np.abs(t - 0.50)) + ss(0.02, 0.014, np.abs(t - 0.89)), 0, 1); return mix(col, hexc('#c4902c'), g), r * (1 - g) + 0.32 * g, g, ht + 0.0015 * g
    print('  no paint for', cid, name); return c.flat('#ff00ff'), 0.6, 0, 0

def paint(cid, h, paints, P, N, cover, pid, masks, ao):
    S = P.shape[0]
    col = np.zeros((S, S, 3), np.float32); ro = np.full((S, S), 0.7, np.float32); me = np.zeros((S, S), np.float32); ht = np.zeros((S, S), np.float32)
    P = P.astype(np.float32); N = N.astype(np.float32); N /= np.maximum(np.linalg.norm(N, axis=2, keepdims=True), 1e-6)
    for name in dict.fromkeys(paints):
        ids = [i for i, n in enumerate(paints) if n == name]
        w = cover & np.isin(pid, ids)
        if not w.any(): continue
        c = C(h, P[w], N[w], {k: v[w] for k, v in masks.items()})
        a, r, mt, hh = look(cid, name, c)
        col[w] = a; ro[w] = r; me[w] = mt; ht[w] = hh
    # Surface detail: slope of the height map along the texture's two directions, in real metres.
    def slope(ax):
        f = lambda A, d: np.roll(A, d, ax)
        ok1 = f(cover, -1) & (f(pid, -1) == pid) & cover; ok0 = f(cover, 1) & (f(pid, 1) == pid) & cover
        d1 = np.linalg.norm(f(P, -1) - P, axis=2); d0 = np.linalg.norm(P - f(P, 1), axis=2)
        ok1 &= d1 < 0.02; ok0 &= d0 < 0.02
        dh = np.where(ok1, f(ht, -1) - ht, 0) + np.where(ok0, ht - f(ht, 1), 0); ds = np.where(ok1, d1, 0) + np.where(ok0, d0, 0)
        return np.where(ds > 1e-6, dh / np.maximum(ds, 1e-6), 0)
    gx, gy = np.clip(slope(1), -1.6, 1.6), np.clip(slope(0), -1.6, 1.6)
    n = np.stack([-gx, -gy, np.ones_like(gx)], 2); n /= np.linalg.norm(n, axis=2, keepdims=True)
    normal = n * 0.5 + 0.5
    # Creases of the surface detail and the body's own shade darken the colour a little.
    shade = np.clip(ao, 0, 1)
    col = np.clip(col, 0, 1) * (0.55 + 0.45 * shade)[..., None]
    orm = np.stack([np.clip(shade, 0, 1), np.clip(ro, 0.04, 1), np.clip(me, 0, 1)], 2)
    # Bleed colours past the edges so seams never show.
    ok = cover.copy()
    for _ in range(8):
        for ax, d in ((0, 1), (0, -1), (1, 1), (1, -1)):
            s = np.roll(ok, d, ax) & ~ok
            for A in (col, orm, normal): A[s] = np.roll(A, d, ax)[s]
            ok |= s
    col[~ok] = col[cover].mean(0); orm[~ok] = (1, 0.7, 0); normal[~ok] = (0.5, 0.5, 1)
    return col, orm, normal
