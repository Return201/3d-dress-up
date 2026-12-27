"""Fit the 02 scan to the shared 01 figure. Re-run from Knit.base.blend, never overwrite either scan."""
import bpy, bmesh, numpy as np
from pathlib import Path
root=Path(__file__).resolve().parents[1]
import sys
sys.path.insert(0,str(root/'tools'))
from tailoring import pleats,belt,cuff
from knit_seams import mend
bpy.ops.wm.open_mainfile(filepath=str(root/'work'/'Knit.base.blend'))
bpy.context.preferences.filepaths.save_version=0
scene=bpy.context.scene
scene.name='Yulan | wardrobe fittings'
scene.unit_settings.system="METRIC"
bpy.ops.object.select_all(action='DESELECT')
def put_collection(name):
    col=bpy.data.collections.new('COL_'+name)
    scene.collection.children.link(col)
    return col
groups=[put_collection(t) for t in ('02 Knit','02 Pleats','02 Loafers')]
def coords(m):
    co=np.empty((len(m.vertices),3),'f')
    m.vertices.foreach_get('co',co.ravel())
    return co[:,[0,2,1]].astype(float)*[100,100,-100]
def set_coords(m,points):
    m.vertices.foreach_set('co',(points[:,[0,2,1]]*[.01,-.01,.01]).astype('f').ravel())
    m.update()
def trim_mesh(m,level,up):
    bm=bmesh.new()
    bm.from_mesh(m)
    bmesh.ops.bisect_plane(bm,geom=bm.verts[:]+bm.edges[:]+bm.faces[:],
        plane_co=(0,0,level),plane_no=(0,0,up),clear_outer=True,dist=.000001)
    bm.to_mesh(m)
    bm.free()
    m.update()
# Use centimetres and glTF coordinates. All pleats share one continuous field.
def fit(v,code):
    x,y,z=v.T
    def curve(knots,values):return np.interp(y,knots,values)
    if code in (6,7):
        s=1 if code==7 else -1
        local=z+(7.33 if s==1 else 0)
        width=(x-(2.08 if s==1 else -5.53))*.94
        return np.column_stack((s*9.04+width+s*local*.036,(y-(1.19 if s==1 else 0))*
            curve([0,6,13,16],[1.03,1.04,1.22,1.23])+.06,local*.98-.53))
    if code in (1,4,5,20):
        yy=curve([84,90,100,109.4,116,125,136,143,144.3,145.4],[89.8,95,99.6,100.23,110.35,122.5,135.8,143,144.6,147.3])
        xx=x+.41
        zz=z+curve([104,110,122,135,142,145],[.1,.6,.1,.25,.65,.47])
        if code in (4,5):
            # The original hands stay in place. Move each new cuff onto its own wrist.
            w=curve([85,92,102,111,121],[1,1,.89,.29,0])
            xx+=w*(1.1 if code==4 else -1.37)
            zz+=w*(6.65 if code==4 else 1.79)
            blend=curve([91,93,96,99,103],[1,1,.74,.24,0])
            s=1 if code==4 else -1
            xx=(1-.51*blend)*xx+blend*.51*(s*(21.1-(y-92)*.194))
            zz=(1-.52*blend)*zz+blend*.52*((1.93 if code==4 else 3.12)-.18*(y-92))
            yy=curve([84,90,100,110,120,125,129],[89.8,95,102,108,116.7,122.5,127])
            # Gather the fabric into the cuff without a second ring of scan fragments.
            t=curve([91.1,93.5,95.6,99.2],[1,1,.78,0])
            mx=s*(22.6-(yy-88)*.217)
            mz=(3.56 if code==4 else 4.79)-(yy-88)*(.226 if code==4 else .246)
            a=np.arctan2(xx-mx,zz-mz)
            rx=curve([91.1,91.6,92.1,92.95,94.2,95.6,97.5,99.2],[2.36,2.79,3.47,3.75,3.9,3.83,4.01,4.2])
            r=rx+(.115*np.sin(a*6+yy*.85)+.11*np.cos(yy*2.8+a*2))*np.minimum(1,(y-91.1)/1.4)
            xx=(1-t)*xx+t*(mx+r*np.sin(a))
            zz=(1-t)*zz+t*(mz+(r+.61)*np.cos(a))
            yy+=t*(.19*s*np.sin(a)+.18*np.cos(a)-.52)
            # Pull the folded-inward edges of the scan out of the waist area.
            side_limit=curve([94,99,105,110,115,119,124],[14.7,15.4,15.1,13.63,11.9,10.5,9.3])
            xx=s*(np.maximum(side_limit,xx*s)+np.minimum(0,xx*s-side_limit)*.19)
        if code==1:
            w=curve([109.4,110.7,111.7,116,122],[.98,1,1,.34,0])
            xx*=1+w*.111
            zz+=w*(.106*z-.19)
            inner=curve([109.4,110.5,111.5],[1,.22,0])
            xx*=1-inner*.13
            zz-=(zz-3)*inner*.13
            t=curve([109.4,110.7,111,112.2,114],[1,1,.83,.33,0])
            a=np.arctan2(xx*.78,zz-2.91)
            radius=curve([109.4,110.25,110.65,111.18,112.3,114],[11,12.2,13.32,13.95,14.09,13.97])
            radius+=.1*np.sin(13*a+.17*y)
            xx=xx*(1-t)+t*radius*np.sin(a)
            zz=zz*(1-t)+t*(2.91+(radius-3.38)*np.cos(a))
        if code==20:
            # The clipped collar closes inside 01's neck. No second face or hair.
            t=curve([142,143.2,144.1,144.92,145.4],[0,.24,.82,1,1])
            a=np.arctan2(xx-.58,zz+.65)
            radius=curve([143,144.1,144.7,145.1,145.4],[5.6,4.57,4.29,4.27,3.92])
            xx=xx*(1-t)+t*(.57+radius*np.sin(a))
            zz=zz*(1-t)+t*(-.32+radius*1.005*np.cos(a))
        return np.column_stack((xx,yy,zz))
    yy=curve([77,89,100,106,110.5],[60.7,77.7,92.3,99.7,103.6])
    xx=(x+curve([80,91,100,106],[-.62,-.42,.1,.29]))*curve([78,87,94,102,107,110.4],[1.117,1.092,1.124,1.13,1.085,1.074])
    zz=(z-1.5)*curve([78,88,95,101,106,110.4],[1.129,1.118,1.158,1.146,1.103,1.084])+curve([78,95,102,106,110.4],[.95,1.19,1.47,1.66,1.52])
    return np.column_stack((xx,yy,zz))
scan=put_collection('02 Pleats - reference only')
for obj in list(scene.objects):
    if obj.type!='MESH':continue
    code=int(obj.name.split('_')[-1])
    if code in (17,21,25,27):
        bpy.data.objects.remove(obj,do_unlink=True)
        continue
    if code==20:trim_mesh(obj.data,1.454,1)
    if code in (4,5):trim_mesh(obj.data,.911,-1)
    slot=0 if code in (1,4,5,20) else 2 if code in (6,7) else 1
    obj.name='SM_'+['Sweater','Pleat','Loafer'][slot]+'_%02d'%code
    for c in list(obj.users_collection):c.objects.unlink(obj)
    groups[slot].objects.link(obj)
    v=fit(coords(obj.data),code)
    assert np.isfinite(v).all()
    set_coords(obj.data,v)
    mend(obj.data,code)
    if slot==1:
        groups[1].objects.unlink(obj)
        scan.objects.link(obj)
    else:obj.select_set(True)
    print(obj.name,len(obj.data.polygons),np.round(v.min(0),1),np.round(v.max(0),1))
scan.hide_render=True
scan.hide_viewport=True
assert len(scan.objects)==14
pleats(groups[1])
belt(groups[1],True)
cuff(groups[0],1)
cuff(groups[0],-1)
from knitted_edges import refine_knit
with bpy.data.libraries.load(str(root/'outputs'/'Weave.blend'),link=False) as (src,dst):
    dst.objects=['SM_Face','SM_Stocking_0','SM_Stocking_1']
refine_knit(groups[0].objects,dst.objects[0])
from shoe_edges import shoe
for i in (0,1):shoe(groups[2].objects['SM_Loafer_0'+str(i+6)],dst.objects[i+1],i,True)
for template in dst.objects:bpy.data.objects.remove(template,do_unlink=True)
bpy.context.view_layer.update()
bpy.ops.export_scene.gltf(filepath=str(root/'assets'/'knit.glb'),export_format='GLB',use_selection=True,
    export_animations=False,export_vertex_color='ACTIVE',export_yup=True,export_materials='EXPORT',export_image_format='AUTO')
# Save an optional modelling file for further garment edits with 01 as the fit reference.
ref=put_collection('01 Shared figure')
old=put_collection('01 Original garments')
with bpy.data.libraries.load(str(root/'outputs'/'Weave.blend'),link=False) as (src,dst):
    dst.objects=[n for n in src.objects if n.startswith('SM_')]
for ob in dst.objects:
    if ob.name.startswith(('SM_Leg_','SM_Hand_')):
        # Non-destructive mask for the upper ends of the scan, hidden under both skirts.
        height=.775 if 'Leg' in ob.name else .945
        group=ob.vertex_groups.new(name='Covered')
        group.add([v.index for v in ob.data.vertices if v.co.z>height],1.0,'REPLACE')
        modifier=ob.modifiers.new('Hide buried faces','MASK')
        modifier.vertex_group=group.name
        modifier.invert_vertex_group=True
    (ref if ob.name.startswith(('SM_Leg_','SM_Stocking_','SM_Hand_','SM_Hair','SM_Face','SM_Detail_17')) else old).objects.link(ob)
sash=groups[1].objects['SM_Sash']
groups[1].objects.unlink(sash)
mix=put_collection('01 Sash - sweater with gold trim skirt only')
mix.objects.link(sash)
mix.hide_render=True
mix.hide_viewport=True
old.hide_render=True
old.hide_viewport=True
bpy.ops.object.select_all(action='DESELECT')
bpy.ops.outliner.orphans_purge(do_recursive=True)
# Set a comfortable initial view over the full figure.
from mathutils import Euler
for area in bpy.context.screen.areas:
    if area.type=='VIEW_3D':
        space=area.spaces.active
        space.region_3d.view_rotation=Euler((1.535,0,.12)).to_quaternion()
        space.region_3d.view_location=(0,0,.85)
        space.region_3d.view_distance=2.26
        space.region_3d.view_perspective='ORTHO'
        space.shading.color_type='TEXTURE'
        space.overlay.show_overlays=False
bpy.ops.wm.save_as_mainfile(filepath=str(root/'outputs'/'Wardrobe.blend'),compress=True)