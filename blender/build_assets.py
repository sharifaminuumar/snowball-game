# Builds the 3D models for Chale, It's Snowing! in Blender 5.3 (run with Blender's Python).
# This makes the street and the props. The fighters have their own scripts in blender/fighters/.
# Usage: python build_assets.py OUTDIR
import bpy, math, sys, os
from mathutils import Vector, Matrix

OUT = sys.argv[-1] if len(sys.argv) > 1 and not sys.argv[-1].endswith('.py') else '/tmp/sgassets'
os.makedirs(OUT, exist_ok=True)

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.unit_settings.system = 'METRIC'
    s.unit_settings.scale_length = 1.0

MATS = {}
def mat(name, color, rough=0.6, emit=None, strength=1.0, metal=0.0):
    if name in MATS:
        return MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = (*srgb(color), 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if emit:
        b.inputs['Emission Color'].default_value = (*srgb(emit), 1)
        b.inputs['Emission Strength'].default_value = strength
    MATS[name] = m
    return m

def srgb(hexs):
    h = hexs.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]

def finish(o, m, smooth=True, sub=0):
    o.data.materials.clear()
    o.data.materials.append(m)
    if sub:
        mod = o.modifiers.new('sub', 'SUBSURF')
        mod.levels = sub
        mod.render_levels = sub
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.modifier_apply(modifier='sub')
    if smooth:
        for p in o.data.polygons:
            p.use_smooth = True
    return o

def active():
    return bpy.context.view_layer.objects.active

def sphere(name, loc, r, m, scale=(1, 1, 1), seg=24, rings=14, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=rings, radius=r, location=loc, rotation=rot)
    o = active(); o.name = name; o.scale = scale
    return finish(o, m)

def cyl(name, loc, r, depth, m, rot=(0, 0, 0), scale=(1, 1, 1), verts=20, smooth=True, r2=None):
    if r2 is None:
        bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=depth, location=loc, rotation=rot)
    else:
        bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r, radius2=r2, depth=depth, location=loc, rotation=rot)
    o = active(); o.name = name; o.scale = scale
    finish(o, m, smooth)
    if smooth:
        # Keep cap faces flat so they don't shade like a ball.
        for p in o.data.polygons:
            if abs(p.normal.z) > 0.95 and abs(rot[0]) < 0.01 and abs(rot[1]) < 0.01:
                p.use_smooth = False
    return o

def cone(name, loc, r, depth, m, rot=(0, 0, 0), verts=16, r2=0.0):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r, radius2=r2, depth=depth, location=loc, rotation=rot)
    o = active(); o.name = name
    return finish(o, m, True)

def torus(name, loc, R, r, m, rot=(0, 0, 0), scale=(1, 1, 1), seg=28, minor=10):
    bpy.ops.mesh.primitive_torus_add(major_segments=seg, minor_segments=minor, major_radius=R, minor_radius=r, location=loc, rotation=rot)
    o = active(); o.name = name; o.scale = scale
    return finish(o, m)

def box(name, loc, size, m, bevel=0.0, rot=(0, 0, 0), seg=2):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = active(); o.name = name; o.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel:
        mod = o.modifiers.new('bev', 'BEVEL'); mod.width = bevel; mod.segments = seg
        bpy.ops.object.modifier_apply(modifier='bev')
    finish(o, m, smooth=bevel > 0)
    if bevel:
        o.data.shade_auto_smooth if hasattr(o.data, 'shade_auto_smooth') else None
    return o

def capsule(name, a, b, r, m, r2=None):
    """A rounded limb from point a to point b."""
    a, b = Vector(a), Vector(b)
    d = b - a
    L = d.length
    r2 = r if r2 is None else r2
    bpy.ops.mesh.primitive_cone_add(vertices=16, radius1=r, radius2=r2, depth=L, location=(a + b) / 2)
    o = active(); o.name = name
    o.rotation_mode = 'QUATERNION'
    o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d.normalized())
    finish(o, m)
    s1 = sphere(name + '_a', a, r, m, seg=16, rings=8)
    s2 = sphere(name + '_b', b, r2, m, seg=16, rings=8)
    return join([o, s1, s2], name)

def join(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    o = active(); o.name = name
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    return o

# ---------------- The street ----------------
def build_street():
    reset()
    snowM = mat('st_snow', '#eef4ff', 0.85)
    snowB = mat('st_snowBlue', '#d5e3f6', 0.9)
    road = mat('st_road', '#9aa6c4', 0.9)
    curb = mat('st_curb', '#c9cfdc', 0.85)
    concrete = mat('st_concrete', '#b8a58c', 0.9)
    win = mat('st_window', '#ffcf7a', 0.5, emit='#ffc46b', strength=2.0)
    winOff = mat('st_windowOff', '#3a3564', 0.4)
    lampM = mat('st_lamp', '#fff1c9', 0.3, emit='#ffd38a', strength=6.0)
    pole = mat('st_pole', '#3a3f5c', 0.5, metal=0.4)
    trunk = mat('st_trunk', '#7a5236', 0.9)
    leaf = mat('st_leaf', '#2f6b4a', 0.8)
    tank = mat('st_tank', '#2b2b30', 0.6)
    taxi = mat('st_taxi', '#f2b632', 0.35)
    taxiD = mat('st_taxiDark', '#2a2a33', 0.4)
    glass = mat('st_glass', '#7fa2d8', 0.15)
    red = mat('st_red', '#ff4a4a', 0.4, emit='#ff4040', strength=5.0)
    # Ground: snowy pavement where the fight is, road behind, far snow
    box('ground_fight', (0, 0, -0.05), (40, 6, 0.1), snowM)
    box('ground_road', (0, 4.6, -0.04), (40, 3.2, 0.1), road)
    box('curb_front', (0, 2.95, 0.04), (40, 0.3, 0.12), curb, 0.03)
    box('ground_back', (0, 13, -0.05), (60, 14, 0.1), snowM)
    # Rolling snow drifts along the pavement edges
    import random
    rnd = random.Random(4)
    drifts = []
    for i in range(34):
        x = -17 + i * 1.03 + rnd.uniform(-0.3, 0.3)
        drifts.append(sphere(f'drift{i}', (x, 2.55 + rnd.uniform(-0.15, 0.15), -0.12), rnd.uniform(0.35, 0.6), snowB,
                             scale=(1.6, 0.9, 0.55), seg=14, rings=8))
    join(drifts, 'pavement_drifts')
    front = []
    for i in range(30):
        x = -16 + i * 1.1 + rnd.uniform(-0.3, 0.3)
        front.append(sphere(f'fd{i}', (x, -3.1 + rnd.uniform(-0.2, 0.2), -0.25), rnd.uniform(0.5, 0.8), snowM,
                            scale=(1.5, 0.9, 0.5), seg=14, rings=8))
    join(front, 'front_drifts')
    # Kiosks behind the street: painted containers with snow on the roof and a sign board
    colors = ['#c8363d', '#e2a93b', '#2d7a5a', '#6b4fa3', '#d8663a', '#3a6fb5']
    signs = []
    xs = [-10.5, -6.6, -2.4, 2.1, 6.4, 10.4]
    for i, x in enumerate(xs):
        c = mat(f'st_kiosk{i}', colors[i], 0.75)
        w = 3.3 if i % 2 else 3.0
        h = 2.6 + (i % 3) * 0.2
        y = 7.2
        box(f'kiosk{i}', (x, y, h / 2), (w, 2.2, h), c, 0.03)
        # corrugated stripes
        st = []
        for k in range(int(w / 0.25)):
            st.append(box(f'k{i}rib{k}', (x - w / 2 + 0.12 + k * 0.25, y - 1.105, h / 2), (0.05, 0.02, h - 0.1), mat(f'st_kioskD{i}', '#000000' if False else colors[i], 0.9)))
        join(st, f'kiosk{i}_ribs')
        box(f'kiosk{i}_roof', (x, y, h + 0.12), (w + 0.4, 2.6, 0.12), pole, 0.02)
        snowroof = sphere(f'kiosk{i}_snow', (x, y - 0.1, h + 0.2), 1, snowM, scale=(w / 2 + 0.25, 1.4, 0.22), seg=24, rings=10)
        # icicles
        ic = []
        for k in range(int(w / 0.3)):
            ic.append(cone(f'k{i}ice{k}', (x - w / 2 + 0.15 + k * 0.3, y - 1.32, h - 0.02 - (k % 3) * 0.04), 0.035, 0.18 + (k % 3) * 0.08,
                           mat('st_ice', '#cfeeff', 0.1), rot=(math.pi, 0, 0), verts=6))
        join(ic, f'kiosk{i}_icicles')
        # window hatch, lit
        box(f'kiosk{i}_hatch', (x, y - 1.11, h * 0.48), (w * 0.62, 0.04, h * 0.36), win)
        box(f'kiosk{i}_hatchFrame', (x, y - 1.13, h * 0.29), (w * 0.7, 0.12, 0.08), concrete, 0.02)
        # sign board (the game paints its name on it)
        sm = mat(f'sign_{i}', '#ffffff', 0.6)
        bpy.ops.mesh.primitive_plane_add(size=1, location=(x, y - 1.18, h - 0.42), rotation=(math.pi / 2, 0, 0))
        sg = active(); sg.name = f'sign_{i}'; sg.scale = (w * 0.86, 0.5, 1)
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        finish(sg, sm, smooth=False)
        box(f'sign_{i}_back', (x, y - 1.15, h - 0.42), (w * 0.9, 0.04, 0.56), pole)
    # Lamp posts along the curb
    for i, x in enumerate((-12.5, -4.4, 4.2, 12.4)):
        cyl(f'lamp{i}_pole', (x, 3.4, 2.1), 0.07, 4.2, pole, verts=12)
        cyl(f'lamp{i}_arm', (x + 0.45, 3.4, 4.15), 0.04, 0.9, pole, rot=(0, math.pi / 2, 0), verts=8)
        box(f'lamp{i}_head', (x + 0.85, 3.4, 4.05), (0.42, 0.22, 0.12), pole, 0.03)
        box(f'lamp_bulb{i}', (x + 0.85, 3.4, 3.97), (0.32, 0.16, 0.05), lampM)
        sphere(f'lamp{i}_snowcap', (x + 0.8, 3.4, 4.13), 0.25, snowM, scale=(1, 0.6, 0.25), seg=12, rings=6)
    # Palm trees with snow on the fronds
    for i, (x, y, hgt) in enumerate(((-8.8, 9.6, 6.5), (0.2, 10.4, 7.3), (8.6, 9.4, 6.0), (-14.5, 10.5, 7.0), (15, 10.2, 6.8))):
        segs = []
        for k in range(9):
            z = k * hgt / 9
            segs.append(cyl(f'palm{i}_t{k}', (x + math.sin(k * 0.25) * 0.25, y, z + hgt / 18), 0.2 - k * 0.012, hgt / 9 * 1.05, trunk, verts=10, r2=0.19 - k * 0.012))
        join(segs, f'palm{i}_trunk')
        tx = x + math.sin(8 * 0.25) * 0.25
        fr = []
        for k in range(8):
            a = k / 8 * math.tau
            o = sphere(f'palm{i}_f{k}', (tx + math.cos(a) * 1.0, y + math.sin(a) * 1.0, hgt - 0.25), 1, leaf, scale=(1.25, 0.28, 0.08), seg=12, rings=6)
            o.rotation_euler = (0, 0.45, a)
            fr.append(o)
            s = sphere(f'palm{i}_fs{k}', (tx + math.cos(a) * 0.9, y + math.sin(a) * 0.9, hgt - 0.17), 1, snowM, scale=(0.8, 0.2, 0.05), seg=10, rings=5)
            s.rotation_euler = (0, 0.45, a)
            fr.append(s)
        join(fr, f'palm{i}_fronds')
    # Far buildings with lit windows and water tanks
    rnd = random.Random(11)
    bcols = ['#4b4f8f', '#5a4d8c', '#3f5a8c', '#6a5a9a', '#45598a']
    x = -26
    k = 0
    while x < 26:
        w = rnd.uniform(3, 5.5)
        h = rnd.uniform(6, 14)
        y = rnd.uniform(15, 19)
        bm = mat(f'st_bld{k % 5}', bcols[k % 5], 0.9)
        box(f'bld{k}', (x + w / 2, y, h / 2), (w, 3, h), bm)
        sphere(f'bld{k}_snow', (x + w / 2, y, h + 0.05), 1, snowM, scale=(w / 2 + 0.1, 1.6, 0.14), seg=16, rings=6)
        wins = []
        for r in range(int(h / 1.4)):
            for cc in range(int(w / 1.1)):
                if rnd.random() < 0.55:
                    wins.append(box(f'b{k}w{r}_{cc}', (x + 0.6 + cc * 1.1, y - 1.51, 1.0 + r * 1.4), (0.5, 0.04, 0.7), win if rnd.random() < 0.7 else winOff))
        if wins:
            join(wins, f'bld{k}_windows')
        if rnd.random() < 0.6:
            cyl(f'bld{k}_tank', (x + w * 0.6, y, h + 0.6), 0.5, 1.0, tank, verts=14)
            sphere(f'bld{k}_tanksnow', (x + w * 0.6, y, h + 1.1), 0.5, snowM, scale=(1, 1, 0.3), seg=14, rings=6)
        x += w + rnd.uniform(0.2, 1.2)
        k += 1
    # Telecom mast with a red light
    mast = []
    for i in range(10):
        mast.append(cyl(f'mast_s{i}', (13, 22, i * 1.6 + 0.8), 0.25 - i * 0.02, 1.6, pole, verts=4))
    join(mast, 'mast')
    sphere('mast_light', (13, 22, 16.3), 0.2, red, seg=10, rings=6)
    # A yellow taxi parked on the road, snow on the roof
    ty = 4.9
    box('taxi_body', (-1.4, ty, 0.55), (3.8, 1.7, 0.7), taxi, 0.12, seg=3)
    box('taxi_cabin', (-1.6, ty, 1.15), (2.2, 1.5, 0.6), taxi, 0.15, seg=3)
    box('taxi_glass', (-1.6, ty - 0.02, 1.16), (2.0, 1.52, 0.42), glass, 0.08)
    box('taxi_stripe', (-1.4, ty - 0.86, 0.55), (3.6, 0.02, 0.12), mat('st_check', '#222222', 0.4))
    for wx in (-2.65, -0.2):
        for wy in (ty - 0.8, ty + 0.8):
            cyl(f'taxi_wheel{wx}{wy}', (wx, wy, 0.32), 0.32, 0.25, taxiD, rot=(math.pi / 2, 0, 0), verts=18)
    sphere('taxi_snow', (-1.6, ty, 1.45), 1, snowM, scale=(1.15, 0.8, 0.16), seg=18, rings=8)
    sphere('taxi_snowHood', (0.1, ty, 0.93), 1, snowM, scale=(0.6, 0.75, 0.08), seg=14, rings=6)
    box('taxi_sign', (-1.6, ty, 1.62), (0.5, 0.25, 0.16), mat('st_taxisign', '#fff3c2', 0.3, emit='#ffe9a8', strength=1.5), 0.04)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'street.blend'))

# ---------------- Props: snowdrift for the finishers ----------------
def build_props():
    reset()
    snowM = mat('pr_snow', '#f4f8ff', 0.8)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=40, ring_count=20, radius=1, location=(0, 0, 0))
    o = active(); o.name = 'prop_drift'
    import random
    rnd = random.Random(3)
    for v in o.data.vertices:
        p = v.co
        if p.z < 0:
            p.z = 0
        n = 1 + 0.08 * math.sin(p.x * 5 + 1) * math.cos(p.y * 4) + 0.05 * math.sin(p.z * 9 + p.x * 3)
        v.co = Vector((p.x * 1.45 * n, p.y * 1.0 * n, p.z * 1.15 * n))
    finish(o, snowM, sub=1)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'props.blend'))

if __name__ == '__main__':
    which = os.environ.get('SG_BUILD', 'all')
    if which in ('all', 'street'):
        build_street()
    if which in ('all', 'props'):
        build_props()
    print('built', OUT)
