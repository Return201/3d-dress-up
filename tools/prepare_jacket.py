"""Prepare the stitched Tripo 01 jacket for fitting in a fresh background Blender process."""
from pathlib import Path
import sys, bpy, math, bmesh
from mathutils import Matrix

root=Path(__file__).resolve().parents[1]
source=Path(sys.argv[sys.argv.index('--')+1]).resolve() if '--' in sys.argv else root/'Tripo'/'01_yulan.glb'
cache=root/'assets'/'Jacket.base.blend'
cache.parent.mkdir(exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.import_scene.gltf(filepath=str(source),merge_vertices=True,import_pack_images=True)
bpy.context.view_layer.update()
meshes=[o for o in bpy.context.scene.objects if o.type=='MESH']
assert {o.name for o in meshes}=={'tripo_part_'+str(i) for i in range(25)},'Expected the 25 parts of 01_yulan.glb'
pose=Matrix.Translation((0,0,.8499))@Matrix.Rotation(-math.pi/2,4,'Z')@Matrix.Scale(1.70,4)
parts={4:'Jacket',5:'Sleeve_0',6:'Bodice',7:'Sleeve_1',
       **{i:'Detail_%02d'%i for i in [13,14,16,18,19,21,22,23,24]}}
bpy.ops.object.select_all(action='DESELECT')
for ob in sorted(meshes,key=lambda o:len(o.data.polygons)):
    code=int(ob.name.split('_')[-1])
    if code not in parts:
        bpy.data.objects.remove(ob,do_unlink=True)
        continue
    label=parts[code]
    ob.name='SM_'+label
    m=ob.data
    m.name='Geo_'+label
    transform=pose@ob.matrix_world
    ob.parent=None
    ob.matrix_world=Matrix.Identity(4)
    m.transform(transform)
    m.update()
    ob.select_set(True)
    bpy.context.view_layer.objects.active=ob
    if m.has_custom_normals:bpy.ops.mesh.customdata_custom_splitnormals_clear()
    mat=m.materials[0]
    mat.name='MAT_'+label
    mat.use_backface_culling=False
    shader=next(n for n in mat.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    shader.inputs['Roughness'].default_value=.63
    shader.inputs['Specular IOR Level'].default_value=.23
    tex=next(n.image for n in mat.node_tree.nodes if n.type=='TEX_IMAGE')
    tex.name='TEX_'+label
    if not tex.packed_file:tex.pack()
    print(label,len(m.polygons),*tex.size,flush=True)
for ob in list(bpy.context.scene.objects):
    if ob.type!='MESH':bpy.data.objects.remove(ob,do_unlink=True)
# The two panels, five clasps and sleeve caps share irregular boundary
# vertices. Collapse the welded surface as a unit to avoid cracks.
bpy.ops.outliner.orphans_purge(do_recursive=True)
ob=bpy.data.objects['SM_Jacket']
bpy.context.view_layer.objects.active=ob
bpy.ops.object.join()
m=ob.data
bm=bmesh.new()
bm.from_mesh(m)
bmesh.ops.remove_doubles(bm,verts=bm.verts[:],dist=.000003)
# Each part is quantized separately. Weld the matching edges within 0.1 mm.
bmesh.ops.remove_doubles(bm,verts=[v for v in bm.verts if v.is_boundary],dist=.0001)
bmesh.ops.delete(bm,geom=[v for v in bm.verts if not v.link_faces],context='VERTS')
print('Combined',len(bm.faces),'triangles,',sum(e.is_boundary for e in bm.edges),'border edges',flush=True)
bm.to_mesh(m)
bm.free()
m.update()
mod=ob.modifiers.new('Web detail budget','DECIMATE')
mod.ratio=min(1.,98400/len(m.polygons))
mod.use_collapse_triangulate=True
bpy.ops.object.modifier_apply(modifier=mod.name)
bpy.ops.object.shade_smooth()
ob.name='Jacket panels'
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.mesh.separate(type='MATERIAL')
bpy.ops.object.mode_set(mode='OBJECT')
for obj in bpy.context.scene.objects:
    label=obj.data.materials[0].name[4:]
    obj.name='SM_'+label
    obj.data.name='Geo_'+label
    print(obj.name,len(obj.data.polygons),flush=True)
assert {o.name for o in bpy.context.scene.objects}=={'SM_'+parts[i] for i in parts}
bpy.ops.outliner.orphans_purge(do_recursive=True)
for o in bpy.context.scene.objects:o.data.materials.clear()
bpy.ops.outliner.orphans_purge(do_recursive=True)
bpy.ops.wm.save_as_mainfile(filepath=str(cache),compress=True)
