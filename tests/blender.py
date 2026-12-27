"""Run in a fresh background Blender process to validate the packed master."""
from pathlib import Path
import bpy,math
root=Path(__file__).resolve().parents[1]
bpy.ops.wm.open_mainfile(filepath=str(root/'outputs'/'Weave.blend'))
s=bpy.context.scene
obs=s.collection.children['COL_Export'].objects
assert len(obs)==27,len(obs)
textures=[i for i in bpy.data.images if i.type=='IMAGE' and i.source=='FILE']
assert len(textures)==25,len(textures)
assert all(i.packed_file for i in textures)
print('YULAN VERIFIED',len(obs),'meshes,',len(textures),'embedded texture files',flush=True)
for i in range(2):
    cloth=obs['SM_Stocking_'+str(i)]
    keys=cloth.data.shape_keys.key_blocks
    assert len(keys)==10 and keys[-1].name=='Ladder'
    print('Morph weights',[(k.name,k.value) for k in keys],flush=True)
    assert all(k.value==0 for k in list(keys)[1:])
    for key in list(keys)[1:7]:
        assert max((p.co-r.co).length for p,r in zip(key.data,keys[0].data))>.05
    for key in list(keys)[7:]:
        assert max((p.co-r.co).length for p,r in zip(key.data,keys[0].data))>.003
    assert obs['SM_Leg_'+str(i)].data.uv_layers.active
    print(cloth.name,'ok',len(cloth.data.vertices),'vertices and',len(keys)-1,'shape keys',flush=True)
print('PASS packed asset validation',flush=True)
if '--preview' in __import__('sys').argv:
    (root/'work').mkdir(exist_ok=True)
    s.render.engine='CYCLES'
    s.cycles.device='CPU'
    s.cycles.samples=8
    s.cycles.use_denoising=True
    s.render.resolution_x=536
    s.render.resolution_y=842
    s.render.filepath=str(root/'work'/'studio.png')
    bpy.ops.render.render(write_still=True)

