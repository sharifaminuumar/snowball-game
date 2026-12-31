# Builds one fighter in Blender: dresses the body, unwraps it, paints its textures and exports it.
#   blender -b --factory-startup -P blender/fighters/build.py -- <kofi|pip|nana> <work folder> [texture size]
# MH_DATA must point at MakeHuman's CC0 data folder (see README).
import os, sys, time, math, pickle
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import bpy, bmesh
import numpy as np
from mathutils import noise, Vector
import cast, outfits, paint
from human import JOINTS, PARENT

args = sys.argv[sys.argv.index('--') + 1:]
CID, WORK = args[0], args[1]
SIZE = int(args[2]) if len(args) > 2 else 2048
T0 = time.time()
def log(*a): print(f'[{CID} {time.time() - T0:5.1f}s]', *a, flush=True)

# ---------- Mesh helpers used by outfits.py ----------
class Piece:
    """A bit of the fighter: a Blender mesh with joint weights plus a paint name and texture share."""
    def __init__(self, name, P, F, W, paintname=None, share=1.0, masks=None, morphs=None):
        me = bpy.data.meshes.new(name)
        me.from_pydata([tuple(p) for p in P], [], [list(f) for f in F])
        self.o = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(self.o)
        self.name, self.paint, self.share = name, paintname or name, share
        W = np.asarray(W)
        for j, jn in enumerate(JOINTS):
            g = self.o.vertex_groups.new(name=jn)
            for v in np.nonzero(W[:, j] > 0.004)[0]:
                g.add([int(v)], float(W[v, j]), 'REPLACE')
        for k, a in (masks or {}).items():
            at = me.attributes.new('m_' + k, 'FLOAT', 'POINT')
            at.data.foreach_set('value', np.asarray(a, np.float32))
        for k, D in (morphs or {}).items():
            at = me.attributes.new('x_' + k, 'FLOAT_VECTOR', 'POINT')
            at.data.foreach_set('vector', np.asarray(D, np.float32).ravel())
    @property
    def P(self):
        a = np.empty(len(self.o.data.vertices) * 3, np.float32)
        self.o.data.vertices.foreach_get('co', a)
        return a.reshape(-1, 3).astype(float)
    @P.setter
    def P(self, v):
        self.o.data.vertices.foreach_set('co', np.asarray(v, np.float32).ravel())
        self.o.data.update()
    @property
    def N(self):
        a = np.empty(len(self.o.data.vertices) * 3, np.float32)
        self.o.data.vertices.foreach_get('normal', a)
        return a.reshape(-1, 3).astype(float)
    def mask(self, k):
        a = np.empty(len(self.o.data.vertices), np.float32)
        self.o.data.attributes['m_' + k].data.foreach_get('value', a)
        return a.astype(float)
    def mod(self, kind, **kw):
        m = self.o.modifiers.new('m', kind)
        for k, v in kw.items(): setattr(m, k, v)
        bpy.context.view_layer.objects.active = self.o
        bpy.ops.object.modifier_apply(modifier=m.name)
        return self
    def subdivide(self, n=1):
        return self.mod('SUBSURF', levels=n, render_levels=n, boundary_smooth='PRESERVE_CORNERS')
    def push(self, fn):
        """Move every point along its normal by fn(P, N) metres (or by a vector)."""
        P, N = self.P, self.N
        d = np.asarray(fn(P, N))
        self.P = P + (N * d[:, None] if d.ndim == 1 else d)
        return self
    def rim(self, t):
        """Turn the open edges inwards so cloth has a visible thickness."""
        return self.mod('SOLIDIFY', thickness=t, offset=-1, use_rim=True, use_rim_only=True)
    def smooth(self, n=5, f=0.5):
        return self.mod('SMOOTH', iterations=n, factor=f)

def fbm(P, scale, octaves=3, seed=0.0):
    """Soft 3D noise at each point, about -1..1."""
    out = np.empty(len(P))
    for i, p in enumerate(P):
        out[i] = noise.fractal(Vector((p[0] * scale + seed, p[1] * scale + seed * 1.7, p[2] * scale - seed)), 1.0, 2.0, octaves)
    return out

class Kit:
    """What outfits.py gets to work with."""
    def __init__(self, h):
        self.h, self.pieces = h, []
        self.fbm = fbm
    def take(self, group, keep=None, name=None, off=0.0, **kw):
        """Copy the faces of a body part whose centre passes keep(P, W), pushed out by off."""
        h = self.h
        fi = h.group(group)
        F = [h.F[i] for i in fi]
        if keep is not None:
            C = np.array([h.P[f].mean(0) for f in F]); CW = np.array([h.W[f].mean(0) for f in F])
            D = {j: CW[:, i] for i, j in enumerate(JOINTS)}
            D['finger'] = np.array([h.finger[f].mean() for f in F])
            ok = keep(C, D)
            F = [f for f, k in zip(F, ok) if k]
        used = np.unique(np.concatenate([np.array(f) for f in F]))
        new = np.full(len(h.P), -1); new[used] = np.arange(len(used))
        masks = {k: v[used] for k, v in kw.pop('masks', {}).items()}
        morphs = {k: v[used] for k, v in kw.pop('morphs', {}).items()}
        p = Piece(name, h.P[used], [[int(new[v]) for v in f] for f in F], h.W[used], masks=masks, morphs=morphs, **kw)
        if off: p.push(lambda P, N: np.full(len(P), off))
        self.pieces.append(p)
        return p
    def raw(self, name, P, F, W, **kw):
        p = Piece(name, P, F, W, **kw)
        self.pieces.append(p)
        return p
    def rigid(self, n, **w):
        W = np.zeros((n, len(JOINTS)))
        for j, a in w.items(): W[:, JOINTS.index(j)] = a
        return W
    def near(self, P, src='helper-tights', keep=None):
        """Joint weights copied from the closest body points."""
        h = self.h
        used = np.unique(np.concatenate([np.array(h.F[i]) for i in h.group(src)]))
        if keep is not None: used = used[keep(h.P[used])]
        Q, W = h.P[used], h.W[used]
        out = np.zeros((len(P), len(JOINTS)))
        for i, p in enumerate(P):
            d = ((Q - p) ** 2).sum(1)
            k = np.argpartition(d, 5)[:5]
            w = 1 / (d[k] + 1e-5)
            out[i] = (W[k] * w[:, None]).sum(0) / w.sum()
        return out
    def tube(self, name, pts, r, W=None, n=10, closed=False, squash=None, cap=True, up=(0, 0, 1), **kw):
        """A tube along pts; r is a radius or one per point; squash flattens it across `up`."""
        pts = np.asarray(pts, float); m = len(pts)
        r = np.broadcast_to(np.asarray(r, float), (m,))
        T = (np.roll(pts, -1, 0) - np.roll(pts, 1, 0)) if closed else np.gradient(pts, axis=0)
        T /= np.linalg.norm(T, axis=1, keepdims=True)
        A = np.cross(T, up); A /= np.maximum(np.linalg.norm(A, axis=1, keepdims=True), 1e-6)
        B = np.cross(A, T)
        a = np.arange(n) / n * 2 * math.pi
        sq = 1.0 if squash is None else squash
        V = pts[:, None] + r[:, None, None] * (np.cos(a)[None, :, None] * A[:, None] * sq + np.sin(a)[None, :, None] * B[:, None])
        V = V.reshape(-1, 3)
        F = []
        for i in range(m if closed else m - 1):
            for k in range(n):
                q = (i + 1) % m
                F.append([i * n + k, i * n + (k + 1) % n, q * n + (k + 1) % n, q * n + k])
        if cap and not closed: F += [list(range(n))[::-1], [(m - 1) * n + k for k in range(n)]]
        if W is None: W = self.near(V)
        elif isinstance(W, dict): W = self.rigid(len(V), **W)
        aux = np.repeat(np.linspace(0, 1, m), n); ang = np.tile(np.arange(n) / n, m)
        return self.raw(name, V, F, W, masks=dict(u=aux, v=ang), **kw)
    def sheet(self, name, G, W=None, **kw):
        """A cloth strip from a grid of points G[rows][cols]."""
        G = np.asarray(G, float); R, C = G.shape[:2]
        F = [[i * C + j, i * C + j + 1, (i + 1) * C + j + 1, (i + 1) * C + j] for i in range(R - 1) for j in range(C - 1)]
        V = G.reshape(-1, 3)
        if W is None: W = self.near(V)
        elif isinstance(W, dict): W = self.rigid(len(V), **W)
        uu, vv = np.meshgrid(np.linspace(0, 1, R), np.linspace(0, 1, C), indexing='ij')
        return self.raw(name, V, F, W, masks=dict(u=uu.ravel(), v=vv.ravel()), **kw)
    def ball(self, name, c, r, W, seg=20, rings=12, scale=(1, 1, 1), **kw):
        th = np.linspace(0, math.pi, rings + 1)[1:-1]; ph = np.arange(seg) / seg * 2 * math.pi
        V = [[0, 0, 1]] + [[math.sin(t) * math.cos(p), math.sin(t) * math.sin(p), math.cos(t)] for t in th for p in ph] + [[0, 0, -1]]
        V = np.array(V) * scale * r + np.asarray(c)
        F = [[0, 1 + k, 1 + (k + 1) % seg] for k in range(seg)]
        for i in range(rings - 2):
            for k in range(seg):
                a, b = 1 + i * seg, 1 + (i + 1) * seg
                F.append([a + k, b + k, b + (k + 1) % seg, a + (k + 1) % seg])
        e = len(V) - 1; a = 1 + (rings - 2) * seg
        F += [[a + (k + 1) % seg, a + k, e] for k in range(seg)]
        return self.raw(name, V, F, self.rigid(len(V), **W), **kw)

# ---------- Body, cached because it takes a few seconds ----------
bpy.ops.wm.read_factory_settings(use_empty=True)
cache = os.path.join(WORK, f'{CID}_body.pkl')
newest = max(os.path.getmtime(os.path.join(HERE, f)) for f in ('human.py', 'cast.py'))
if os.path.exists(cache) and os.path.getmtime(cache) > newest:
    h = pickle.load(open(cache, 'rb'))
else:
    h = cast.CAST[CID]()
    pickle.dump(h, open(cache, 'wb'))
log('body ready')
kit = Kit(h)
outfits.OUTFIT[CID](kit)
log('dressed:', ', '.join(f'{p.name} {len(p.o.data.polygons)}' for p in kit.pieces))

# ---------- Unwrap everything into one texture ----------
for i, p in enumerate(kit.pieces):
    me = p.o.data
    a = me.attributes.new('pid', 'FLOAT', 'FACE'); a.data.foreach_set('value', np.full(len(me.polygons), i, np.float32))
    a = me.attributes.new('share', 'FLOAT', 'FACE'); a.data.foreach_set('value', np.full(len(me.polygons), p.share, np.float32))
    me.shade_smooth()
paints = [p.paint for p in kit.pieces]
bpy.ops.object.select_all(action='DESELECT')
for p in kit.pieces: p.o.select_set(True)
o = kit.pieces[0].o
bpy.context.view_layer.objects.active = o
bpy.ops.object.join()
o.name = CID + '_body'
me = o.data
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=0.0, area_weight=0.6, scale_to_bounds=False)
bpy.ops.uv.average_islands_scale()
bpy.ops.object.mode_set(mode='OBJECT')
nl = len(me.loops)
uv = np.empty(nl * 2, np.float32); me.uv_layers.active.data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
sh = np.empty(len(me.polygons), np.float32); me.attributes['share'].data.foreach_get('value', sh)
lt = np.empty(len(me.polygons), int); me.polygons.foreach_get('loop_total', lt)
uv *= np.repeat(np.sqrt(sh), lt)[:, None]
me.uv_layers.active.data.foreach_set('uv', uv.ravel())
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.select_all(action='SELECT')
bpy.ops.uv.pack_islands(rotate=True, margin=0.0022, shape_method='AABB')
bpy.ops.object.mode_set(mode='OBJECT')
log('unwrapped', len(me.polygons), 'faces')

# ---------- Bake where each texel sits on the body, then paint the textures with numpy ----------
sc = bpy.context.scene
sc.render.engine = 'CYCLES'
sc.cycles.device = 'CPU'
sc.cycles.samples = 1
sc.cycles.use_denoising = False
sc.render.threads_mode = 'FIXED'; sc.render.threads = max(2, (os.cpu_count() or 4) // 3)
sc.render.bake.margin = 0
mat = bpy.data.materials.new(CID)
mat.use_nodes = True
nt = mat.node_tree
me.materials.clear(); me.materials.append(mat)
tex = nt.nodes.new('ShaderNodeTexImage'); nt.nodes.active = tex
em = nt.nodes.new('ShaderNodeEmission'); out = nt.nodes['Material Output']
at = nt.nodes.new('ShaderNodeAttribute')
comb = nt.nodes.new('ShaderNodeCombineXYZ')
def bake(kind, size=SIZE, attrs=None, **kw):
    img = bpy.data.images.new('b', size, size, alpha=True, float_buffer=True, is_data=True)
    img.generated_color = (0, 0, 0, 0)
    tex.image = img
    extra = []
    if attrs:
        for k, a in enumerate(attrs):
            n = nt.nodes.new('ShaderNodeAttribute'); n.attribute_name = a; extra.append(n)
            nt.links.new(n.outputs['Fac'], comb.inputs[k])
        nt.links.new(comb.outputs[0], em.inputs['Color'])
        nt.links.new(em.outputs[0], out.inputs['Surface'])
    bpy.ops.object.bake(type=kind, use_clear=True, **kw)
    a = np.empty(size * size * 4, np.float32); img.pixels.foreach_get(a)
    for n in extra: nt.nodes.remove(n)
    bpy.data.images.remove(img)
    return a.reshape(size, size, 4)
pos = bake('POSITION')
nor = bake('NORMAL', normal_space='OBJECT')[..., :3] * 2 - 1
cover = pos[..., 3] > 0.5
log('baked position', cover.mean())
names = sorted(a.name for a in me.attributes if a.name.startswith('m_'))
todo = ['pid'] + names
A = {}
for i in range(0, len(todo), 3):
    b = bake('EMIT', attrs=todo[i:i + 3])
    for k, n in enumerate(todo[i:i + 3]): A[n] = b[..., k]
sc.cycles.samples = 24
sc.world = bpy.data.worlds.new('w'); sc.world.light_settings.distance = 0.25
ao = bake('AO', size=SIZE // 2)[..., 0]
ao = np.repeat(np.repeat(ao, 2, 0), 2, 1)
log('baked masks and shade')
masks = {n[2:]: A[n] for n in names}
albedo, orm, normal = paint.paint(CID, h, paints, pos[..., :3].astype(float), nor.astype(float), cover, np.rint(A['pid']).astype(int), masks, ao.astype(float))
log('painted')
def image(name, a, data):
    img = bpy.data.images.new(name, SIZE, SIZE, alpha=False, is_data=data)
    b = np.ones((SIZE, SIZE, 4), np.float32); b[..., :3] = a
    img.pixels.foreach_set(b.ravel())
    img.filepath_raw = os.path.join(WORK, name + '.png'); img.file_format = 'PNG'; img.save()
    return img
I = [image(f'{CID}_color', albedo, False), image(f'{CID}_orm', orm, True), image(f'{CID}_normal', normal, True)]

# ---------- Final material, face shapes and skeleton ----------
nt.nodes.clear()
out = nt.nodes.new('ShaderNodeOutputMaterial'); bs = nt.nodes.new('ShaderNodeBsdfPrincipled')
nt.links.new(bs.outputs[0], out.inputs[0])
T = []
for im in I:
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = im; T.append(t)
nt.links.new(T[0].outputs[0], bs.inputs['Base Color'])
sep = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(T[1].outputs[0], sep.inputs[0])
nt.links.new(sep.outputs[1], bs.inputs['Roughness']); nt.links.new(sep.outputs[2], bs.inputs['Metallic'])
nm = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(T[2].outputs[0], nm.inputs['Color']); nt.links.new(nm.outputs[0], bs.inputs['Normal'])
co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co)
o.shape_key_add(name='Basis')
for a in [a.name for a in me.attributes if a.name.startswith('x_')]:
    d = np.empty(len(co), np.float32); me.attributes[a].data.foreach_get('vector', d)
    k = o.shape_key_add(name=a[2:]); k.data.foreach_set('co', co + d); k.value = 0
for n in [a.name for a in me.attributes if a.name[:2] in ('x_', 'm_') or a.name in ('pid', 'share')]:
    me.attributes.remove(me.attributes[n])
arm = bpy.data.armatures.new(CID + '_rig'); ao_ = bpy.data.objects.new(CID + '_rig', arm); sc.collection.objects.link(ao_)
bpy.context.view_layer.objects.active = ao_
bpy.ops.object.mode_set(mode='EDIT')
root = arm.edit_bones.new(CID + '_root'); root.head = (0, 0, 0); root.tail = (0, 0, 0.1)
for j in JOINTS:
    b = arm.edit_bones.new(f'{CID}_{j}'); b.head = h.J[j]; b.tail = h.J[j] + np.array([0, 0, 0.08])
    b.parent = arm.edit_bones[f'{CID}_{PARENT[j] or "root"}']
bpy.ops.object.mode_set(mode='OBJECT')
for g in o.vertex_groups: g.name = f'{CID}_{g.name}'
m = o.modifiers.new('rig', 'ARMATURE'); m.object = ao_
o.parent = ao_
bpy.context.view_layer.objects.active = o
bpy.ops.object.select_all(action='DESELECT'); o.select_set(True)
bpy.ops.object.vertex_group_limit_total(group_select_mode='ALL', limit=4)
bpy.ops.object.vertex_group_normalize_all(group_select_mode='ALL', lock_active=False)
for im in I: im.pack()
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(WORK, f'{CID}.blend'), compress=True)
log('saved')
