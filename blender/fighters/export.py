# Puts the three finished fighters into one .blend and exports the game's fighters.glb.
#   blender -b --factory-startup -P blender/fighters/export.py -- <work folder> <out.glb> <out.blend>
import bpy, os, sys
WORK, GLB, BLEND = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
for i, cid in enumerate(('kofi', 'pip', 'nana')):
    with bpy.data.libraries.load(os.path.join(WORK, cid + '.blend')) as (a, b):
        b.objects = [o for o in a.objects if o in (cid + '_rig', cid + '_body')]
    for o in b.objects: sc.collection.objects.link(o)
# Colour keeps its full size; surface detail holds up at half of it.
for im in bpy.data.images:
    if im.size[0] > 1024 and 'color' not in im.name: im.scale(1024, 1024)
bpy.ops.export_scene.gltf(filepath=GLB, export_format='GLB', export_yup=True, export_apply=False, export_animations=False,
                          export_skins=True, export_morph=True, export_morph_normal=False, export_try_sparse_sk=True,
                          export_image_format='WEBP', export_image_quality=86, export_tangents=False)
def slim(path):
    """Store normals, texture positions and joint weights in fewer bytes, so phones download less."""
    import json, struct
    import numpy as np
    raw = open(path, 'rb').read()
    n = struct.unpack_from('<I', raw, 12)[0]
    g = json.loads(raw[20:20 + n])
    data = raw[28 + n:]
    views, accs = g['bufferViews'], g['accessors']
    blob = {i: data[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']] for i, v in enumerate(views)}
    for m in g['meshes']:
        for p in m['primitives']:
            for name, width in (('NORMAL', 3), ('TEXCOORD_0', 2), ('WEIGHTS_0', 4)):
                a = accs[p['attributes'][name]]
                x = np.frombuffer(blob[a['bufferView']], '<f4').reshape(-1, width)
                if name == 'NORMAL':
                    x = np.pad(np.round(x * 127), ((0, 0), (0, 1))).astype(np.int8)
                    a['componentType'], views[a['bufferView']]['byteStride'] = 5120, 4
                elif name == 'TEXCOORD_0':
                    assert x.min() >= 0 and x.max() <= 1
                    x = np.round(x * 65535).astype('<u2')
                    a['componentType'] = 5123
                else:
                    x = np.round(x * 255).astype(int)
                    x[np.arange(len(x)), x.argmax(1)] += 255 - x.sum(1)
                    x = x.astype(np.uint8)
                    a['componentType'] = 5121
                a['normalized'] = True
                a.pop('min', None), a.pop('max', None)
                blob[a['bufferView']] = x.tobytes()
    for k in ('extensionsUsed', 'extensionsRequired'):
        g[k] = sorted(set(g.get(k, [])) | {'KHR_mesh_quantization'})
    out = b''
    for i, v in enumerate(views):
        v['byteOffset'], v['byteLength'] = len(out), len(blob[i])
        out += blob[i] + b'\0' * (-len(blob[i]) % 4)
    g['buffers'][0]['byteLength'] = len(out)
    js = json.dumps(g, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(out)) + struct.pack('<I4s', len(js), b'JSON') + js)
        f.write(struct.pack('<I4s', len(out), b'BIN\0') + out)


slim(GLB)
# Line them up side by side for anyone opening the file by hand.
for i, cid in enumerate(('kofi', 'pip', 'nana')): bpy.data.objects[cid + '_rig'].location.y = (1 - i) * 1.6
for im in bpy.data.images:
    if im.packed_file is None and im.filepath: im.pack()
bpy.ops.wm.save_as_mainfile(filepath=BLEND, compress=True)
print('exported', os.path.getsize(GLB), os.path.getsize(BLEND))
