"""Fit 03 to the existing head/legs, keeping the reusable garment separate from the arm insert."""
from pathlib import Path
import sys, bpy, numpy as np
from math import sin, cos, tau
from mathutils import Euler, Vector
root=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root/'tools'))
from tailoring import shell
from dress_seams import repair_upper

bpy.ops.wm.open_mainfile(filepath=str(root/'work'/'Dress.base.blend'))
bpy.context.preferences.filepaths.save_version=0
bpy.context.preferences.filepaths.file_preview_type='NONE'
scene=bpy.context.scene
scene.name='Yulan | 03 dress'
scene.unit_settings.system='METRIC'
def collection(name):
    col=bpy.data.collections.new('COL_'+name)
    scene.collection.children.link(col)
    return col
garments=collection('03 Dress')
insert=collection('03 Shoulders and arms')
hems=[collection('03 Short lining'),collection('03 Long lining')]

# One continuous coordinate field across the original shared material seams.
# Work in glTF coordinates (centimetres) and convert to Blender metres at I/O.
def fit(m):
    co=np.empty((len(m.vertices),3),'f')
    m.vertices.foreach_get('co',co.ravel())
    x,y,z=(co[:,[0,2,1]].astype(float)*[100,100,-100]).T
    yy=np.interp(y,[62,70,75,79,86,94,105,119,130,140,142.5,145.5],
                   [55,64,69.6,73,80.8,89.2,101.5,116.5,128.9,140,143,147.65])
    yy+=2.45*np.clip((np.abs(x)-17)/4,0,1)*np.interp(y,[68,74,89,112],[0,1,1,0])
    shift=np.interp(y,[75,94,118,137,142,145.5],[.55,.72,1.12,2.26,2.59,2.65])
    xx=x*np.interp(y,[70,91,106,132,145],[1.04,1.025,1.02,1,1])+.37
    zz=z+shift
    # Taper the insert just inside the neck of the shared character.
    t=np.interp(y,[142.2,143.2,144.5,145.5],[0,.18,.91,1])
    a=np.arctan2(xx-.57,zz+.32)
    r=np.interp(y,[142,143.5,144.6,145.5],[5.85,4.61,4.31,3.84])
    xx=xx*(1-t)+t*(.57+r*np.sin(a))
    zz=zz*(1-t)+t*(-.32+1.005*r*np.cos(a))
    values=np.column_stack([xx,-zz,yy])*.01
    assert np.isfinite(values).all()
    m.vertices.foreach_set('co',values.astype('f').ravel())
    m.update()

for ob in list(scene.objects):
    code=int(ob.name[-2:])
    for col in list(ob.users_collection):col.objects.unlink(ob)
    (insert if code in (13,8,11) else garments).objects.link(ob)
    fit(ob.data)
assert len(garments.objects)==11 and len(insert.objects)==3
repair_upper(garments)

def lining(index):
    # Continuous opaque satin return below the irregular scan edge. The
    # long option flares farther out below the lace and has a double welt.
    length=[17.1,32.8][index]
    rings=[]
    lip=[(-.28,-.6,.5),(-.29,-.13,.7),(-.12,.03,.88),(0,.05,.98),
         (.16,.06,1.06),(.29,0,.97),(.88,0,.89),(1,.045,1.03),(1.19,0,.98)]
    if index:lip+=[(1.65,0,.94),(1.78,.07,1.11),(1.92,0,.94)]
    for up,d,gain in lip+[(u,0,1) for u in np.linspace(2.2,length,28)]:
        t=1-up/length
        y=85-length*t
        rx=np.interp(y,[51,61,68,73,79,85],[22.5,20.4,18.72,17.55,15.88,14.55])
        rz=np.interp(y,[51,61,68,73,79,85],[16.2,14.1,12.72,12.03,11.15,10.4])
        row=[]
        for i in range(192):
            a=tau*i/192
            phase=15*a+.52*sin(3*a)+.3*t
            f=sin(phase)+.25*sin(phase*2+.3)+.34*cos(8*a-t)
            delta=(.21+.45*t)*f+d
            h=y+.27*t*sin(4*a)+.31*t*sin(7*a+1.8)+.14*t*sin(phase)
            row.append((.37+(rx+delta)*sin(a),h,.77+(rz+delta)*cos(a),
                        gain*(.85+.14*f)*np.interp(y,[50,65,71,77,85],[.98,1,.9,.43,.36])))
        rings.append(row)
    ob=shell('Dress_Hem_'+str(index),hems[index],rings,[(.215,.119,.246),(.046,.116,.206)][index])
    ob.data.materials[0].use_backface_culling=False
    shader=next(n for n in ob.data.materials[0].node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    shader.inputs['Roughness'].default_value=.48
    return ob
for idx in range(2):lining(idx)
bpy.context.view_layer.update()
def export(path,groups):
    bpy.ops.object.select_all(action='DESELECT')
    for col in groups:
        for ob in col.objects:ob.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(path),export_format='GLB',use_selection=True,
        export_animations=False,export_vertex_color='ACTIVE',export_yup=True,
        export_materials='EXPORT',export_image_format='AUTO')
export(root/'assets'/'dress.glb',[garments,insert,*hems])
export(root/'outputs'/'Dress-03.glb',[garments,hems[0]])
# glTF uses COLOR_0 automatically. Mirror that multiplication in the
# editable scene's material preview, keeping the original images packed.
for ob in [*garments.objects,*insert.objects,*hems[0].objects]:
    attr=ob.data.color_attributes.active_color
    if not attr:continue
    graph=ob.data.materials[0].node_tree
    bsdf=next(n for n in graph.nodes if n.type=='BSDF_PRINCIPLED')
    socket=bsdf.inputs['Base Color']
    paint=graph.nodes.new('ShaderNodeVertexColor')
    paint.layer_name=attr.name
    paint.location=bsdf.location+Vector((-530.,-310.))
    mult=graph.nodes.new('ShaderNodeMixRGB')
    mult.blend_type='MULTIPLY'
    mult.inputs[0].default_value=1.
    mult.location=bsdf.location+Vector((-230.,0.))
    if socket.is_linked:
        base=socket.links[0].from_socket
        base.node.location=bsdf.location+Vector((-630.,0.))
        graph.links.new(base,mult.inputs[1])
    else:mult.inputs[1].default_value=socket.default_value
    graph.links.new(paint.outputs['Color'],mult.inputs[2])
    graph.links.new(mult.outputs['Color'],socket)
bpy.ops.object.select_all(action='DESELECT')
hems[1].hide_render=hems[1].hide_viewport=True
shared=collection('01 Shared reference')
with bpy.data.libraries.load(str(root/'outputs'/'Weave.blend'),link=False) as (src,dst):
    dst.objects=[n for n in src.objects if n.startswith(('SM_Face','SM_Hair','SM_Detail_17','SM_Leg_','SM_Stocking_','SM_Shoe_'))]
for ob in dst.objects:
    shared.objects.link(ob)
    if ob.name.startswith('SM_Leg_'):
        mask=ob.vertex_groups.new(name='Under lining')
        mask.add([v.index for v in ob.data.vertices if v.co.z>.73],1.,'REPLACE')
        mod=ob.modifiers.new('Hide covered faces','MASK')
        mod.vertex_group=mask.name
        mod.invert_vertex_group=True
bpy.ops.outliner.orphans_purge(do_recursive=True)
for area in bpy.context.screen.areas:
    if area.type=='VIEW_3D':
        view=area.spaces.active
        view.region_3d.view_rotation=Euler((1.54,0,.125)).to_quaternion()
        view.region_3d.view_location=(0,0,.85)
        view.region_3d.view_distance=2.26
        view.region_3d.view_perspective='ORTHO'
        view.shading.type='MATERIAL'
        view.overlay.show_overlays=False
bpy.ops.wm.save_as_mainfile(filepath=str(root/'outputs'/'Dress.blend'),compress=True)
