"""Blender 5.x. Bake six canonical cloth pulls in one solver.
The output is a half-float, RGBA position-delta atlas, one tile per sample.
Run with blender -b --factory-startup -t 6 --python tools/bake.py.
"""
from pathlib import Path
import bpy
import numpy as np
from math import sin, cos, sqrt, pi
import json, time

root=Path(__file__).resolve().parents[1]
assets=root/'assets'
assets.mkdir(exist_ok=True)
work=root/'work'
work.mkdir(exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.gravity=(0,0,0)
scene.frame_start=1
scene.frame_end=37
scene.render.fps=30
bpy.context.preferences.filepaths.save_version=0
N=33
M=N//2
size=.176
peak=.076
# Local radii and effective longitudinal curvatures for the thigh through the ankle
radii=[.089,.073,.06,.058,.048,.037]
curve=[.003,.004,.009,.006,.002,-.001]
width=[1.06,1.0,.86,1.04,.94,.80]
p, faces, form, pins, draw,forms=[],[],[],[],[],[]
for k,r in enumerate(radii):
    base=len(p)
    a0=k*.38
    for j in range(N):
        v=(j-M)*size/(N-1)
        for i in range(N):
            u=(i-M)*size/(N-1)
            a=u/r
            x=a0+r*sin(a)
            z=r*(cos(a)-1)-curve[k]*(v/(size/2))**2
            p.append((x,v,z))
            form.append((a0+(r-.003)*sin(a),v,z-.003*cos(a)))
            d=sqrt((u/width[k])**2+(v*.94)**2)
            w=max(0.,min(1.,(.020-d)/.011))
            w=w*w*(3.-2*w)
            draw.append((x,v,z+peak*w))
            if max(abs(i-M),abs(j-M))==M or d<.010:
                pins.append(len(p)-1)
            if i and j:
                b=len(p)-N-2
                faces.append((b,b+1,b+1+N,b+N))
def obj(name,verts):
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(verts,[],faces)
    mesh.update()
    ob=bpy.data.objects.new(name,mesh)
    coll=bpy.data.collections.new("COL_"+name)
    scene.collection.children.link(coll)
    coll.objects.link(ob)
    return ob
body=obj('Collision',form)
body.modifiers.new("Surface",'COLLISION')
body.collision.thickness_outer=.001
body.collision.cloth_friction=4
body.display_type='WIRE'
cloth=obj('Six_Patches',p)
cloth.shape_key_add(name="Basis")
pull=cloth.shape_key_add(name="PinMotion")
pull.data.foreach_set('co',np.asarray(draw,dtype='f').ravel())
for f,x in ((1,0),(5,0),(21,1),(22,1),(27,0),(37,0)):
    pull.value=x
    pull.keyframe_insert(data_path='value',frame=f)
vg=cloth.vertex_groups.new(name='PIN_Cloth')
vg.add(pins,1.,'REPLACE')
solver=cloth.modifiers.new("Cloth stretch",'CLOTH')
s=solver.settings
s.quality=7
s.mass=.028
s.vertex_group_mass=vg.name
s.pin_stiffness=1
s.air_damping=3.
s.tension_stiffness=10.
s.compression_stiffness=4.
s.shear_stiffness=3.
s.bending_stiffness=.04
s.tension_damping=4.
s.compression_damping=3.
solver.collision_settings.distance_min=.001
solver.collision_settings.collision_quality=3
solver.collision_settings.use_self_collision=False
solver.point_cache.frame_start=1
solver.point_cache.frame_end=37
bpy.context.view_layer.objects.active=cloth
cloth.select_set(True)
scene.frame_set(1)
bpy.ops.wm.save_as_mainfile(filepath=str(work/'ClothLab.blend'),compress=True)
ref=np.array(p,dtype='f').reshape(6,N,N,3)
frames=[]
start=time.time()
for f in range(1,38):
    scene.frame_set(f)
    dg=bpy.context.evaluated_depsgraph_get()
    co=np.empty_like(ref)
    cloth.evaluated_get(dg).data.vertices.foreach_get('co',co.ravel())
    if f==5:
        zero=co.copy()
    if f>=5:
        delta=co-zero
        if not np.isfinite(delta).all() or abs(delta).max()>.2:
            raise ValueError('Unstable cache')
        frames.append(delta)
    if f%4==1: print('Frame',f,'Elapsed',round(time.time()-start,2),'Pull, mm',np.round(1000*co[:,M,M,2],1),flush=True)

# Retain center lift & surface draw-in. Fade peripheral solver noise, preserve folds.
data=np.array(frames).transpose(1,0,2,3,4)
yv,xv=np.mgrid[-1:1:complex(N),-1:1:complex(N)]
edge=np.clip((1.-np.maximum(abs(xv),abs(yv)))*5,0.,1.)
for k in range(6):
    theta=xv*size*.5/radii[k]
    x=data[k,:,:,:,0].copy()
    z=data[k,:,:,:,2].copy()
    data[k,:,:,:,0]=x*np.cos(theta)-z*np.sin(theta)
    data[k,:,:,:,2]=np.maximum(0.,z*np.cos(theta)+x*np.sin(theta))
data*=edge[None,None,:,:,None]
# A bounded correction avoids ringing after the last recorded frame.
data[:,-5:]*=np.linspace(1,0,5)[None,:,None,None,None]
area=np.linalg.norm(np.cross(np.gradient(data,axis=3)/(size/(N-1))+[1,0,0],
                            np.gradient(data,axis=2)/(size/(N-1))+[0,1,0]),axis=4)
atlas=np.concatenate([data,area[...,None]],axis=4).astype('<f2')
assert atlas.shape==(6,33,N,N,4)
assert np.all(atlas[:,16,M,M,2]>.06)
atlas.tofile(assets/'cloth.rgba16f')
meta=dict(tile=N,frames=33,peak=16,span=size,lift=peak,radii=radii,format='RGBA16F',fps=30)
(assets/'cloth.json').write_text(json.dumps(meta),encoding='utf-8')
print('Peak profiles, mm',np.round(1000*data[:,16,M,M:,2],1))
print('Baked',atlas.nbytes,'bytes',time.time()-start)

