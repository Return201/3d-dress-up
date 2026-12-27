"""Prepare the Tripo figure in a fresh Blender scene, then measure both legs.
All grid calculations use centimetres and glTF axes (+Y up, +Z forward).
"""
import bpy, numpy as np
from pathlib import Path
from math import pi,exp
from mathutils import Vector
root=Path(__file__).resolve().parents[1]
assets=root/'assets'
assets.mkdir(exist_ok=True)
(root/'outputs').mkdir(exist_ok=True)
cache=root/'assets'/'Yulan.base.blend'
if not cache.exists(): raise FileNotFoundError('Run tools/optimize.py on 01_yulan.glb first')
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.name='WEAVE | Yulan'
scene.unit_settings.system="METRIC"
bpy.context.preferences.filepaths.save_version=0
def collection(n):
    c=bpy.data.collections.new('COL_'+n)
    scene.collection.children.link(c)
    return c
models=collection('Export')
studio=collection('Studio')
with bpy.data.libraries.load(str(cache),link=False) as (src,dst):
    dst.objects=[name for name in src.objects if name.startswith('SM_')]
for ob in dst.objects: models.objects.link(ob)
assert len(models.objects)==25
print('YULAN',cache.name,len(models.objects),sum(len(ob.data.polygons) for ob in models.objects))
def world(p): return (np.asarray(p)[...,[0,2,1]]*[.01,-.01,.01]).astype('f')
def norm(q): return q/np.maximum(1.e-12,np.linalg.norm(q,axis=-1,keepdims=True))
def bell(x,m,w):return np.exp(-((x-m)/w)**2)
def silk_material():
    m=bpy.data.materials.new('MAT_Black silk')
    m.use_nodes=True
    b=next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    col=(.008,.006,.009,1.)
    b.inputs['Base Color'].default_value=col
    b.inputs['Roughness'].default_value=.36
    b.inputs['Alpha'].default_value=.84
    m.diffuse_color=(*col[:3],.84)
    m.surface_render_method='BLENDED'
    m.use_backface_culling=True
    return m
silk=silk_material()
U,H=80,144
top,bottom=75.,5.
S=top-bottom
ds=S/H
zones=np.array([10.,18.,25.,34.,45.,55.])
pullcol=U//2
def regularize(a,passes):
    # Low-pass the scanner noise while retaining the knee and ankle profile.
    for i in range(passes):
        a=.5*a+.25*(np.roll(a,1,1)+np.roll(a,-1,1))
        a[1:-1]=.5*a[1:-1]+.25*(a[:-2]+a[2:])
    return a
def limb(side):
    mesh=models.objects['SM_Leg_'+str(side)].data
    vertices=np.empty((len(mesh.vertices),3),'f')
    mesh.vertices.foreach_get('co',vertices.ravel())
    vertices=vertices[:,[0,2,1]].astype(float)*[100,100,-100]
    idx=np.empty((len(mesh.edges),2),'i')
    mesh.edges.foreach_get('vertices',idx.ravel())
    v0,v1=vertices[idx[:,0]],vertices[idx[:,1]]
    lo,hi=np.minimum(v0[:,1],v1[:,1]),np.maximum(v0[:,1],v1[:,1])
    ys=np.linspace(top,bottom,H+1)
    angles=np.arange(U)*2*pi/U-pi
    unit=np.stack([np.sin(angles),np.cos(angles)],axis=1)
    rings=[]
    for y in ys:
        if y<6.65:
            # The Tripo foot ends at the shoe opening. Continue the instep a
            # short way into the closed toe box to avoid a straight seam.
            r=rings[-1].copy()
            r[:,1]+=ds*(.94-.1*unit[:,1])
            r[:,0]+=ds*((1 if side else -1)*.09-.15*unit[:,0])
            rings.append(r)
            continue
        mask=(lo<=y)&(hi>y)
        a=v0[mask];b=v1[mask]
        v=(a+(b-a)*((y-a[:,1])/(b[:,1]-a[:,1]))[:,None])[:,[0,2]]
        assert len(v)>10,(side,y,len(v))
        center=(v.min(0)+v.max(0))*.5
        delta=v-center
        phi=np.arctan2(delta[:,0],delta[:,1])
        radii=np.interp(angles,phi,np.linalg.norm(delta,axis=1),period=2*pi)
        rings.append(center+unit*radii[:,None])
    xz=regularize(np.array(rings),3)
    skin=np.empty((H+1,U,3))
    skin[:,:,[0,2]]=xz
    skin[:,:,1]=ys[:,None]
    # Clamp only small scan bumps that protrude above the fitted fabric.
    # UV coordinates and all source triangles are preserved.
    ctr=xz.mean(axis=1)
    rows=np.clip((top-vertices[:,1])/ds,0,H-.00001)
    j=rows.astype(int)
    t=(rows-j)[:,None]
    center=ctr[j]*(1-t)+ctr[j+1]*t
    delta=vertices[:,[0,2]]-center
    col=(np.arctan2(delta[:,0],delta[:,1])+pi)*U/(2*pi)%U
    i=col.astype(int)
    a=(col-i)[:,None]
    def at(j):return xz[j,i]*(1-a)+xz[j,(i+1)%U]*a
    radius=np.linalg.norm(at(j)*(1-t)+at(j+1)*t-center,axis=1)
    excess=np.linalg.norm(delta,axis=1)-radius
    valid=(vertices[:,1]<top)&(vertices[:,1]>bottom)
    print('FIT',side,'radius errors (mm)',np.round(np.percentile(excess[valid]*10,[1,50,95,99,100]),2))
    correction=np.maximum(0,excess-.034)*valid
    vertices[:,[0,2]]-=norm(delta)*correction[:,None]
    mesh.vertices.foreach_set('co',world(vertices).ravel())
    mesh.update()
    return skin