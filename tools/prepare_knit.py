"""Normalize and reduce the second outfit in a fresh background scene. Run with Blender."""
from pathlib import Path
import sys, bpy, math, time, bmesh
from mathutils import Matrix
root=Path(__file__).resolve().parents[1]
source=Path(sys.argv[sys.argv.index('--')+1]).resolve() if '--' in sys.argv else root/'Tripo'/'02_yulan.glb'
assert source.exists(),source
cache=root/'work'/'Knit.base.blend'
cache.parent.mkdir(exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version=0
start=time.time()
bpy.ops.import_scene.gltf(filepath=str(source),merge_vertices=True,import_pack_images=True)
bpy.context.view_layer.update()
meshes=[o for o in bpy.context.scene.objects if o.type=='MESH']
assert {o.name for o in meshes}=={'tripo_part_'+str(i) for i in range(30)},'Expected the second GLB with 30 separate meshes'
# Original is one unit tall, +X forward and +Y up in glTF. Blender uses -Y forward.
pose=Matrix.Translation((0,0,.8499))@Matrix.Rotation(-math.pi/2,4,'Z')@Matrix.Scale(1.70,4)
budget=[0,24500,0,0,12000,12000,9800,9800,5300,5200,5100,0,0,4700,4400,4200,3900,7000,3400,3200,27500,7000,3100,3900,2600,1500,2200,1500,2000,0]
bpy.ops.object.select_all(action='DESELECT')
for obj in sorted(meshes,key=lambda o:len(o.data.polygons)):
    code=int(obj.name.split('_')[-1])
    if not budget[code]:
        bpy.data.objects.remove(obj,do_unlink=True)
        continue
    label='Knit_%02d'%code
    obj.name='SM_'+label
    mesh=obj.data
    mesh.name='Geo_'+label
    matrix=pose@obj.matrix_world
    obj.parent=None
    obj.matrix_world=Matrix.Identity(4)
    mesh.transform(matrix)
    mesh.update()
    n=len(mesh.polygons)
    obj.select_set(True)
    bpy.context.view_layer.objects.active=obj
    if mesh.has_custom_normals:
        bpy.ops.mesh.customdata_custom_splitnormals_clear()
    # Tripo stores splits at normal and texture seams. Keep the original loop UVs.
    bm=bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.remove_doubles(bm,verts=bm.verts[:],dist=.000002)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    mod=obj.modifiers.new('Reduce for web','DECIMATE')
    mod.ratio=min(1.,budget[code]/len(mesh.polygons))
    mod.use_collapse_triangulate=True
    bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.ops.object.shade_smooth()
    obj.select_set(False)
    mat=obj.data.materials[0]
    mat.name='MAT_'+label
    bsdf=next(n for n in mat.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    bsdf.inputs['Roughness'].default_value=.38 if code in (6,7) else .63
    bsdf.inputs['Specular IOR Level'].default_value=.23
    tex=next(n.image for n in mat.node_tree.nodes if n.type=='TEX_IMAGE')
    tex.name='TEX_'+label
    if not tex.packed_file: tex.pack()
    print(label,n,len(mesh.polygons),*tex.size,tuple(round(x,3) for x in obj.dimensions),round(time.time()-start,1),flush=True)
for obj in list(bpy.context.scene.objects):
    if obj.type!='MESH': bpy.data.objects.remove(obj,do_unlink=True)
bpy.ops.outliner.orphans_purge(do_recursive=True)
bpy.ops.wm.save_as_mainfile(filepath=str(cache),compress=True)
