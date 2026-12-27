"""Run against a saved Studio.blend in background Blender."""
import bpy
import math
import json

s = bpy.context.scene
assert s.render.engine == 'CYCLES' and s.camera.name == 'CAM_Portrait'
for name, lens, fstop in [('Portrait', 85, 2.4), ('FullLength', 60, 5.6),
                         ('BehindTheScenes', 43, 8)]:
    camera = s.objects['CAM_' + name].data
    assert camera.dof.use_dof and camera.dof.focus_object
    assert camera.lens == lens and abs(camera.dof.aperture_fstop - fstop) < .01
assert abs(s.camera.data.dof.focus_object.location.z - 1.566) < .005
sweep = s.objects['SM_Studio_Sweep']
assert abs(sweep.dimensions.x - 3.54) < 1e-4
assert sweep.data.uv_layers.active and sweep.data.uv_layers.active.name == 'Paper'
faces = list(sweep.data.polygons)
assert len(faces) >= 48 and all(p.use_smooth for p in faces)
assert faces[0].normal.z > .999 and faces[-1].normal.y < -.999
for a, b in zip(faces, faces[1:]):
    assert len(set(a.vertices) & set(b.vertices)) == 2
    assert a.normal.dot(b.normal) > .999
spec = json.loads(sweep['lighting'])
assert set(spec) == {'Key', 'Rim', 'Fill', 'Wash'}
for name, (pos, aim, size, rgb, radiance) in spec.items():
    ob = s.objects['LGT_' + name]
    assert ob.data.type == 'AREA' and ob.data.energy > 0
    x, y, z = ob.matrix_world.translation
    assert math.dist((x, z, -y), pos) < 1e-4
    assert (radiance > 0) == (name != 'Wash')
for name in ('Key_Softbox', 'Reflector', 'Rim_Softbox', 'PaperRoll'):
    assert not s.objects['SM_Studio_' + name].hide_render
images = [im for im in bpy.data.images if im.source == 'FILE']
assert images and all(im.packed_file for im in images)
assert 'SM_Face' in s.objects and 'SM_Hair' in s.objects
print('PASS portrait focus, cameras, continuous sweep, physical lights and', len(images), 'packed textures')
