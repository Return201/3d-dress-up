"""Centimetre-space fitting tools. X right, Y up, Z towards the camera."""
import bpy, bmesh
import numpy as np
from math import tau, pi
from mathutils.bvhtree import BVHTree

def coords(o):
    a=np.empty((len(o.data.vertices),3),'f')
    o.data.vertices.foreach_get('co',a.ravel())
    return a[:,[0,2,1]].astype(float)*[100,100,-100]

def world(p):
    return (np.asarray(p)[...,[0,2,1]]*[.01,-.01,.01]).astype('f')

def set_coords(o,p):
    o.data.vertices.foreach_set('co',world(p).ravel())
    o.data.update()

def unit(d):
    return d/np.maximum(1.e-9,np.linalg.norm(d,axis=-1,keepdims=True))

def ease(a,b,x):
    t=np.clip((x-a)/(b-a),0,1)
    return t*t*(3.-2*t)

def mix(a,b,t):
    return a+(b-a)*t

def ang(n):
    return np.arange(n)*tau/n

def smooth(p,n=1,axis=0,loop=True):
    for _ in range(n):
        v=(2*p+np.roll(p,1,axis)+np.roll(p,-1,axis))*.25
        if not loop:
            for i in (0,-1):
                k=[slice(None)]*p.ndim
                k[axis]=i
                v[tuple(k)]=p[tuple(k)]
        p=v
    return p

def points(x,h,z):
    return np.stack(np.broadcast_arrays(x,h,z),axis=-1)

def radial(x,h,z,rx,rz,a):
    return points(x+rx*np.sin(a),h,z+rz*np.cos(a))

def surface(*objects):
    vs=[];fs=[]
    for o in objects:
        first=len(vs)
        fs.extend([tuple(i+first for i in f.vertices) for f in o.data.polygons])
        vs.extend(coords(o).tolist())
    return BVHTree.FromPolygons(vs,fs)

def cast(tree,p,d,length=50.):
    return np.array([tree.ray_cast(o,u,length)[0] or (np.nan,)*3 for o,u in zip(p,d)])

def boundaries(o):
    bm=bmesh.new()
    bm.from_mesh(o.data)
    edges={e for e in bm.edges if e.is_boundary}
    res=[]
    while edges:
        e=edges.pop()
        a,b=e.verts
        chain=[a.index]
        while b!=a:
            chain.append(b.index)
            e=next(e for e in b.link_edges if e in edges)
            edges.remove(e)
            b=e.other_vert(b)
        res.append(np.array(chain))
    bm.free()
    return sorted(res,key=len,reverse=True)

def vertex_material(m,c,roughness):
    mat=m.materials[0]
    # Keep the scan node and its packed atlas as an unconnected reference.
    # Export the active attribute without a second multiplication by the atlas.
    tree=mat.node_tree
    shader=next(n for n in tree.nodes if n.type=='BSDF_PRINCIPLED')
    for socket in ('Base Color','Metallic','Roughness','Normal','Alpha'):
        for link in list(shader.inputs[socket].links):tree.links.remove(link)
    shader.inputs['Metallic'].default_value=0
    shader.inputs['Roughness'].default_value=roughness
    shader.inputs['Alpha'].default_value=1
    shader.inputs['Base Color'].default_value=(1.,1.,1.,1.)
    shader.inputs['Specular IOR Level'].default_value=.27
    mat.use_backface_culling=False
    mat.diffuse_color=(*np.mean(c,axis=0),1.)
    node=tree.nodes.new('ShaderNodeVertexColor')
    node.layer_name='Color'
    node.label='Fitted edge and cloth colours'
    node.location=shader.location.x-220,shader.location.y+175
    tree.links.new(node.outputs[0],shader.inputs['Base Color'])
    attr=m.color_attributes.new(name='Color',type='FLOAT_COLOR',domain='POINT')
    attr.data.foreach_set('color',np.column_stack([c,np.ones(len(c))]).astype('f').ravel())
    m.color_attributes.active_color=attr
    m.color_attributes.render_color_index=m.color_attributes.find('Color')

class Fabric:
    def __init__(self):
        self.p=[];self.c=[];self.faces=[];self.uv=[]
    def add(self,p,c,uv=None):
        p=np.asarray(p).reshape((-1,3))
        start=len(self.p)
        self.p.extend(p)
        self.c.extend(np.broadcast_to(c,p.shape))
        self.uv.extend(np.zeros((len(p),2)) if uv is None else uv)
        return np.arange(start,start+len(p))
    def bridge(self,a,b,flip=False):
        assert len(a)==len(b)
        faces=np.column_stack([a,np.roll(a,-1),np.roll(b,-1),b])
        self.faces.extend((faces[:,::-1] if flip else faces).tolist())
    def loft(self,pos,color,closed=False,flipped=False,uv=None):
        first=prev=None
        for j,(p,c) in enumerate(zip(pos,color,strict=True)):
            ids=self.add(p,c,None if uv is None else uv[j])
            if prev is not None:self.bridge(prev,ids,flipped)
            else:first=ids
            prev=ids
        if closed:self.bridge(prev,first,flipped)
        return first,prev
    def cord(self,path,w,d,color,hint=(0,1,0),n=10):
        tangent=unit(np.roll(path,-1,0)-np.roll(path,1,0))
        u=unit(np.cross(tangent,hint))
        v=np.cross(tangent,u)
        rings=[];colors=[]
        for a in ang(n):
            rings.append(path+w*np.cos(a)*u+d*np.sin(a)*v)
            colors.append(color)
        self.loft(rings,colors,True,True)
    def assign(self,obj,roughness=.68):
        p=np.array(self.p);c=np.array(self.c)
        assert np.isfinite(p).all() and np.isfinite(c).all()
        m=bpy.data.meshes.new('Geo_Fitted_'+obj.name[3:])
        m.from_pydata(world(p).tolist(),[],self.faces)
        m.update()
        assert not m.validate(),obj.name
        m.polygons.foreach_set('use_smooth',np.ones(len(m.polygons),dtype=bool))
        m.materials.append(obj.data.materials[0])
        vertex_material(m,c,roughness)
        uv=np.array(self.uv)
        if uv.any():
            layer=m.uv_layers.new(name='Grain')
            ids=np.empty(len(m.loops),'i')
            m.loops.foreach_get('vertex_index',ids)
            layer.data.foreach_set('uv',uv[ids].astype('f').ravel())
        obj.data=m
        print('Fitted',obj.name,len(p),len(self.faces),flush=True)
