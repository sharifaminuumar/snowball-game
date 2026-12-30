# Builds the 3D models for Chale, It's Snowing! in Blender 5.3 (run with Blender's Python).
# Fighters are built from rounded parts hung on named joints, so the game can pose them
# directly: <id>_root, _hips, _torso, _head, _shN/_elN (near arm), _shB/_elB (back arm),
# _hipN/_knN, _hipB/_knB (legs). Everything faces +X; the camera looks from -Y.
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

def joint(name, loc, parent=None):
    e = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(e)
    e.empty_display_size = 0.08
    e.location = loc
    if parent:
        e.parent = parent
        e.matrix_parent_inverse = parent.matrix_world.inverted()
    bpy.context.view_layer.update()
    return e

def attach(o, parent):
    bpy.context.view_layer.update()
    mw = o.matrix_world.copy()
    o.parent = parent
    o.matrix_parent_inverse = parent.matrix_world.inverted()
    o.matrix_world = mw
    return o

def rig(cid, d):
    """Make the joint chain from a dict of joint positions."""
    J = {}
    J['root'] = joint(f'{cid}_root', (0, 0, 0))
    J['hips'] = joint(f'{cid}_hips', d['hips'], J['root'])
    J['torso'] = joint(f'{cid}_torso', d['torso'], J['hips'])
    J['head'] = joint(f'{cid}_head', d['head'], J['torso'])
    for s in 'NB':
        J['sh' + s] = joint(f'{cid}_sh{s}', d['sh' + s], J['torso'])
        J['el' + s] = joint(f'{cid}_el{s}', d['el' + s], J['sh' + s])
        if 'hip' + s in d:
            J['hip' + s] = joint(f'{cid}_hip{s}', d['hip' + s], J['hips'])
            J['kn' + s] = joint(f'{cid}_kn{s}', d['kn' + s], J['hip' + s])
    bpy.context.view_layer.update()
    return J

def eye(prefix, loc, r, parent, white, black, look=(1, -0.35, 0)):
    """An eye with a pupil, plus a lid the game scales for blinks."""
    e = sphere(prefix, loc, r, white, scale=(0.75, 1, 1.1), seg=16, rings=10)
    lv = Vector(look).normalized()
    p = sphere(prefix + '_pupil', Vector(loc) + lv * r * 0.62, r * 0.55, black, scale=(0.6, 1, 1.1), seg=14, rings=8)
    attach(e, parent); attach(p, parent)
    return e, p

# ---------------- Kofi: a kid in a puffer jacket ----------------
def build_kofi():
    cid = 'kofi'
    skin = mat('kofi_skin', '#7a4a2e', 0.55)
    jacket = mat('kofi_jacket', '#e5413b', 0.5)
    jacketD = mat('kofi_jacketDark', '#b52d31', 0.5)
    jeans = mat('kofi_jeans', '#2f4378', 0.7)
    boot = mat('kofi_boot', '#5a3426', 0.6)
    sole = mat('kofi_sole', '#f1f4fb', 0.7)
    hat = mat('kofi_hat', '#f2b632', 0.8)
    band = mat('kofi_band', '#1f8a5b', 0.8)
    mitt = mat('kofi_mitten', '#1f8a5b', 0.8)
    kRed = mat('kente_red', '#d93a2b', 0.7)
    kGold = mat('kente_gold', '#f2b632', 0.7)
    kGreen = mat('kente_green', '#1f8a5b', 0.7)
    white = mat('eye_white', '#ffffff', 0.3)
    black = mat('eye_black', '#16161f', 0.3)
    mouth = mat('mouth_dark', '#3a1d17', 0.5)
    J = rig(cid, dict(hips=(0, 0, 0.74), torso=(0, 0, 0.8), head=(0.02, 0, 1.3),
                      shN=(0.02, -0.25, 1.14), elN=(0.02, -0.27, 0.88), shB=(0.0, 0.25, 1.14), elB=(0.0, 0.27, 0.88),
                      hipN=(0.0, -0.11, 0.74), knN=(0.03, -0.11, 0.4), hipB=(0.0, 0.11, 0.74), knB=(0.03, 0.11, 0.4)))
    # Puffer jacket: a rounded body with quilted rings.
    body = sphere('kofi_jacketBody', (0, 0, 1.0), 0.3, jacket, scale=(0.95, 1.05, 1.0), seg=28, rings=18)
    attach(body, J['torso'])
    for i, z in enumerate((0.82, 0.95, 1.08)):
        t = torus(f'kofi_quilt{i}', (0, 0, z), 0.282 - abs(z - 1.0) * 0.4, 0.028, jacketD, scale=(0.95, 1.05, 1))
        attach(t, J['torso'])
    hem = torus('kofi_hem', (0, 0, 0.74), 0.24, 0.05, jacketD, scale=(0.95, 1.05, 1))
    attach(hem, J['torso'])
    zip_ = box('kofi_zip', (0.29, 0, 0.98), (0.02, 0.025, 0.42), mat('kofi_zip', '#ffd46b', 0.3), bevel=0.008)
    attach(zip_, J['torso'])
    # Kente scarf: three stripes and a tail.
    for i, (mm, z) in enumerate(((kRed, 1.22), (kGold, 1.255), (kGreen, 1.29))):
        attach(torus(f'kofi_scarf{i}', (0.01, 0, z), 0.15, 0.03, mm, scale=(1, 1.1, 1)), J['torso'])
    tail = join([box('kofi_tail_r', (0.12, -0.12, 1.08), (0.05, 0.1, 0.06), kRed, 0.015),
                 box('kofi_tail_g', (0.12, -0.12, 1.02), (0.05, 0.1, 0.06), kGold, 0.015),
                 box('kofi_tail_b', (0.12, -0.12, 0.96), (0.05, 0.1, 0.06), kGreen, 0.015)], 'kofi_scarfTail')
    tail.rotation_euler = (0, 0.25, 0)
    attach(tail, J['torso'])
    # Head
    h = sphere('kofi_headBall', (0.03, 0, 1.45), 0.2, skin, scale=(1, 0.96, 1.02), seg=28, rings=18)
    attach(h, J['head'])
    for s in (-1, 1):
        attach(sphere(f'kofi_ear{s}', (0.0, 0.195 * s, 1.43), 0.05, skin, scale=(0.6, 0.5, 1)), J['head'])
    attach(sphere('kofi_nose', (0.225, -0.01, 1.42), 0.035, skin, scale=(1, 1.2, 0.9)), J['head'])
    eye('kofi_eyeN', (0.19, -0.075, 1.49), 0.045, J['head'], white, black)
    eye('kofi_eyeB', (0.2, 0.06, 1.49), 0.04, J['head'], white, black)
    m = torus('kofi_mouth', (0.2, -0.01, 1.36), 0.045, 0.011, mouth, rot=(0, math.pi / 2, 0), scale=(1, 1.2, 0.6))
    attach(m, J['head'])
    # Beanie with band and pom-pom
    attach(sphere('kofi_beanie', (0.02, 0, 1.56), 0.205, hat, scale=(1, 1, 0.85), seg=24, rings=14), J['head'])
    attach(torus('kofi_beanieBand', (0.02, 0, 1.53), 0.2, 0.04, band, scale=(1, 1, 0.9)), J['head'])
    attach(sphere('kofi_pompom', (0.0, 0, 1.75), 0.065, mat('kofi_pom', '#ffffff', 0.9), seg=14, rings=8), J['head'])
    # Arms: puffy sleeves, mittens
    for s, sy in (('N', -1), ('B', 1)):
        up = capsule(f'kofi_upper{s}', (0.02, 0.25 * sy, 1.12), (0.02, 0.27 * sy, 0.9), 0.075, jacket if s == 'N' else jacketD, 0.065)
        attach(up, J['sh' + s])
        fo = capsule(f'kofi_fore{s}', (0.02, 0.27 * sy, 0.88), (0.02, 0.27 * sy, 0.68), 0.062, jacket if s == 'N' else jacketD, 0.055)
        attach(fo, J['el' + s])
        mt = sphere(f'kofi_mitt{s}', (0.03, 0.27 * sy, 0.63), 0.075, mitt, scale=(1.1, 0.9, 1))
        th = sphere(f'kofi_thumb{s}', (0.08, 0.24 * sy, 0.67), 0.03, mitt)
        attach(join([mt, th], f'kofi_mitten{s}'), J['el' + s])
        cuff = torus(f'kofi_cuff{s}', (0.02, 0.27 * sy, 0.69), 0.055, 0.02, mat('kofi_pom', '#ffffff', 0.9))
        attach(cuff, J['el' + s])
    # Legs and boots
    for s, sy in (('N', -1), ('B', 1)):
        th = capsule(f'kofi_thigh{s}', (0, 0.11 * sy, 0.74), (0.03, 0.11 * sy, 0.4), 0.075, jeans, 0.065)
        attach(th, J['hip' + s])
        sh = capsule(f'kofi_shin{s}', (0.03, 0.11 * sy, 0.4), (0.03, 0.11 * sy, 0.13), 0.06, jeans, 0.055)
        attach(sh, J['kn' + s])
        b = box(f'kofi_boot{s}', (0.07, 0.11 * sy, 0.075), (0.24, 0.13, 0.13), boot, bevel=0.04, seg=3)
        so = box(f'kofi_sole{s}', (0.07, 0.11 * sy, 0.012), (0.25, 0.135, 0.03), sole, bevel=0.01)
        attach(join([b, so], f'kofi_boot{s}'), J['kn' + s])
    return J['root']

# ---------------- Pip: a penguin ----------------
def build_pip():
    cid = 'pip'
    blk = mat('pip_black', '#22273f', 0.5)
    belly = mat('pip_belly', '#f4f6fb', 0.5)
    beak = mat('pip_beak', '#f28c28', 0.45)
    hat = mat('pip_hat', '#e5413b', 0.8)
    pom = mat('pip_pom', '#ffffff', 0.9)
    scarf = mat('pip_scarf', '#2fa36b', 0.8)
    scarfS = mat('pip_scarfStripe', '#f2b632', 0.8)
    white = mat('eye_white', '#ffffff', 0.3)
    black = mat('eye_black', '#16161f', 0.3)
    J = rig(cid, dict(hips=(0, 0, 0.26), torso=(0, 0, 0.3), head=(0.02, 0, 0.95),
                      shN=(0.0, -0.3, 0.8), elN=(0.03, -0.33, 0.55), shB=(0.0, 0.3, 0.8), elB=(0.03, 0.33, 0.55),
                      hipN=(0.0, -0.12, 0.26), knN=(0.02, -0.12, 0.13), hipB=(0.0, 0.12, 0.26), knB=(0.02, 0.12, 0.13)))
    attach(sphere('pip_body', (0, 0, 0.6), 0.36, blk, scale=(1.0, 1.0, 1.15), seg=30, rings=20), J['torso'])
    attach(sphere('pip_bellyPatch', (0.1, 0, 0.56), 0.29, belly, scale=(0.95, 0.95, 1.18), seg=26, rings=18), J['torso'])
    attach(sphere('pip_headBall', (0.03, 0, 1.08), 0.25, blk, seg=28, rings=18), J['head'])
    attach(sphere('pip_face', (0.11, -0.01, 1.07), 0.19, belly, scale=(0.85, 1.05, 0.95), seg=24, rings=14), J['head'])
    b1 = cone('pip_beakTop', (0.33, -0.01, 1.05), 0.065, 0.16, beak, rot=(0, math.pi / 2, 0))
    attach(b1, J['head'])
    eye('pip_eyeN', (0.235, -0.1, 1.13), 0.05, J['head'], white, black)
    eye('pip_eyeB', (0.25, 0.07, 1.13), 0.045, J['head'], white, black)
    attach(sphere('pip_cheekN', (0.24, -0.15, 1.02), 0.03, mat('pip_cheek', '#ff9aa8', 0.8), scale=(0.5, 1, 0.7)), J['head'])
    attach(sphere('pip_beanie', (0.0, 0, 1.22), 0.235, hat, scale=(1, 1, 0.8), seg=24, rings=14), J['head'])
    attach(torus('pip_beanieBand', (0.01, 0, 1.2), 0.235, 0.04, pom, scale=(1, 1, 0.9)), J['head'])
    attach(sphere('pip_pompom', (-0.02, 0, 1.43), 0.06, pom, seg=14, rings=8), J['head'])
    attach(torus('pip_scarf', (0.02, 0, 0.88), 0.22, 0.05, scarf, scale=(1, 1.05, 0.8)), J['torso'])
    attach(torus('pip_scarfStripe', (0.02, 0, 0.88), 0.226, 0.018, scarfS, scale=(1, 1.05, 0.8)), J['torso'])
    tail = box('pip_scarfTail', (0.1, -0.2, 0.72), (0.06, 0.1, 0.22), scarf, 0.02)
    attach(tail, J['torso'])
    for s, sy in (('N', -1), ('B', 1)):
        fl = capsule(f'pip_flipperUp{s}', (0.0, 0.3 * sy, 0.8), (0.03, 0.33 * sy, 0.55), 0.06, blk, 0.05)
        fl.scale = (1, 0.45, 1)
        bpy.ops.object.select_all(action='DESELECT'); fl.select_set(True); bpy.context.view_layer.objects.active = fl
        attach(fl, J['sh' + s])
        tip = capsule(f'pip_flipperTip{s}', (0.03, 0.33 * sy, 0.55), (0.05, 0.33 * sy, 0.36), 0.05, blk, 0.03)
        tip.scale = (1, 0.45, 1)
        attach(tip, J['el' + s])
        lg = capsule(f'pip_leg{s}', (0, 0.12 * sy, 0.26), (0.02, 0.12 * sy, 0.13), 0.05, beak, 0.045)
        attach(lg, J['hip' + s])
        ft = sphere(f'pip_foot{s}', (0.09, 0.12 * sy, 0.035), 0.1, beak, scale=(1.4, 0.9, 0.35), seg=18, rings=10)
        attach(ft, J['kn' + s])
    return J['root']

# ---------------- Nana Snow: a snowman in a kufi cap ----------------
def build_nana():
    cid = 'nana'
    snow = mat('nana_snow', '#f4f8ff', 0.75)
    coal = mat('nana_coal', '#26262f', 0.6)
    carrot = mat('nana_carrot', '#ff8a3d', 0.5)
    stick = mat('nana_stick', '#6b4527', 0.8)
    cap = mat('nana_cap', '#fbf6e8', 0.8)
    gold = mat('nana_gold', '#d9a032', 0.45, metal=0.2)
    kGold = mat('kente_gold', '#f2b632', 0.7)
    kGreen = mat('kente_green', '#1f8a5b', 0.7)
    kRed = mat('kente_red', '#d93a2b', 0.7)
    J = rig(cid, dict(hips=(0, 0, 0.5), torso=(0, 0, 0.88), head=(0, 0, 1.38),
                      shN=(0.02, -0.28, 1.2), elN=(0.12, -0.42, 1.0), shB=(0.0, 0.28, 1.2), elB=(0.1, 0.42, 1.0),
                      hipN=(0, -0.2, 0.5), knN=(0, -0.2, 0.2), hipB=(0, 0.2, 0.5), knB=(0, 0.2, 0.2)))
    attach(sphere('nana_bottom', (0, 0, 0.5), 0.5, snow, scale=(1, 1, 0.98), seg=32, rings=20), J['hips'])
    attach(sphere('nana_middle', (0.01, 0, 1.12), 0.36, snow, seg=30, rings=18), J['torso'])
    attach(sphere('nana_headBall', (0.02, 0, 1.62), 0.27, snow, seg=28, rings=18), J['head'])
    for i, z in enumerate((0.98, 1.12, 1.26)):
        attach(sphere(f'nana_button{i}', (0.355, -0.03, z), 0.032, coal, seg=12, rings=8), J['torso'])
    for i, z in enumerate((0.42, 0.62)):
        attach(sphere(f'nana_buttonL{i}', (0.49, -0.05, z), 0.035, coal, seg=12, rings=8), J['hips'])
    for s, y in (('N', -0.09), ('B', 0.08)):
        attach(sphere(f'nana_eye{s}', (0.24, y, 1.69), 0.04 if s == 'N' else 0.036, coal, scale=(0.6, 1, 1.15), seg=12, rings=8), J['head'])
    attach(cone('nana_carrot', (0.36, -0.01, 1.6), 0.045, 0.22, carrot, rot=(0, math.pi / 2, 0)), J['head'])
    for i in range(5):
        a = -0.9 + i * 0.45
        attach(sphere(f'nana_smile{i}', (0.25 + 0.01 * math.cos(a), -0.01 + math.sin(a) * 0.1, 1.52 - math.cos(a) * 0.035), 0.018, coal, seg=10, rings=6), J['head'])
    # Kufi cap with a gold zigzag band
    attach(cyl('nana_kufi', (0.0, 0, 1.86), 0.23, 0.2, cap, r2=0.21, verts=28), J['head'])
    attach(cyl('nana_kufiTop', (0.0, 0, 1.965), 0.21, 0.015, cap, verts=28), J['head'])
    zig = []
    for i in range(18):
        a = i / 18 * math.tau
        r = 0.232
        zig.append(cone(f'nana_zig{i}', (math.cos(a) * r, math.sin(a) * r, 1.86), 0.028, 0.06, gold, verts=4,
                        rot=(0, 0, 0)))
    attach(join(zig, 'nana_zigzag'), J['head'])
    attach(torus('nana_kufiBand', (0, 0, 1.79), 0.228, 0.014, gold), J['head'])
    # Scarf
    for i, (mm, z) in enumerate(((kGreen, 1.38), (kGold, 1.415), (kRed, 1.45))):
        attach(torus(f'nana_scarf{i}', (0.01, 0, z), 0.24, 0.032, mm, scale=(1, 1.05, 1)), J['torso'])
    # Stick arms with twig fingers
    for s, sy in (('N', -1), ('B', 1)):
        up = capsule(f'nana_stickUp{s}', (0.02, 0.28 * sy, 1.2), (0.12, 0.42 * sy, 1.0), 0.028, stick, 0.024)
        attach(up, J['sh' + s])
        fo = capsule(f'nana_stickFore{s}', (0.12, 0.42 * sy, 1.0), (0.16, 0.48 * sy, 0.72), 0.024, stick, 0.018)
        f1 = capsule(f'nana_twigA{s}', (0.16, 0.48 * sy, 0.72), (0.24, 0.5 * sy, 0.64), 0.014, stick, 0.01)
        f2 = capsule(f'nana_twigB{s}', (0.16, 0.48 * sy, 0.72), (0.1, 0.52 * sy, 0.62), 0.014, stick, 0.01)
        f3 = capsule(f'nana_twigC{s}', (0.14, 0.47 * sy, 0.82), (0.24, 0.49 * sy, 0.84), 0.012, stick, 0.009)
        attach(join([fo, f1, f2, f3], f'nana_stickFore{s}'), J['el' + s])
    return J['root']

def build_fighters():
    reset()
    roots = [build_kofi(), build_pip(), build_nana()]
    for i, r in enumerate(roots):
        r.location.x = (i - 1) * 1.4
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'fighters.blend'))
    return roots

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
    if which in ('all', 'fighters'):
        build_fighters()
    if which in ('all', 'street'):
        build_street()
    if which in ('all', 'props'):
        build_props()
    print('built', OUT)
