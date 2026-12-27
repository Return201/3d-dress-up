"""Reconstruct the small drop earrings at the original lobe attachment points."""
from math import sin, cos, pi
import bmesh, bpy
from mathutils import Vector

def trim_drops(bm):
    """Follow each fused drop up to the earlobe. Never cut through the cheek."""
    existing={e for e in bm.edges if e.is_boundary}
    for side in (-1,1):
        seed=min((v for v in bm.verts if v.co.x*side>.052 and v.co.z<1.51),
                 key=lambda v: v.co.z)
        limit=.0485 if side<0 else .056
        for level in (1.53255,1.53225,1.532,1.5316):
            old={seed}
            stack=[seed]
            while stack:
                v=stack.pop()
                for edge in v.link_edges:
                    w=edge.other_vert(v)
                    if w.co.z<level and w not in old:
                        old.add(w)
                        stack.append(w)
            if min(v.co.x*side for v in old)>limit:break
        assert 15<len(old)<2000 and min(v.co.x*side for v in old)>limit
        print('Lobe',side,level,len(old))
        rim={f for v in old for f in v.link_faces}
        touched={v for f in rim for v in f.verts}|{e for f in rim for e in f.edges}|rim
        bmesh.ops.bisect_plane(bm,geom=list(touched),plane_co=(0,0,level),
                               plane_no=(0,0,1),dist=1e-7,clear_inner=True)
        border=[e for e in bm.edges if e.is_boundary and e not in existing]
        assert border
        uv=bm.loops.layers.uv.active
        cutverts={v for e in border for v in e.verts}
        sample=min((v for v in bm.verts if v.co.z>1.538),key=lambda v:(v.co-seedpos[side]).length)
        color=sample.link_loops[0][uv].uv.copy()
        fill=bmesh.ops.holes_fill(bm,edges=border,sides=0)['faces']
        assert fill
        for f in fill:
            f.smooth=True
            for loop in f.loops:
                loop[uv].uv=color
        bmesh.ops.triangulate(bm,faces=fill)
        for _ in range(3):
            bmesh.ops.smooth_vert(bm,verts=list(cutverts),factor=.33,use_axis_x=True,use_axis_y=True,use_axis_z=True)
        lobe=[v for v in bm.verts if (v.co-seedpos[side]).length<.0104 and v.co.z<1.5375
              and v.co.x*side>(.053 if side<0 else .061)]
        for _ in range(8):
            bmesh.ops.smooth_vert(bm,verts=lobe,factor=.38,use_axis_x=True,use_axis_y=True,use_axis_z=True)
        assert all(not e.is_boundary or e in existing for e in bm.edges)
    bm.normal_update()

seedpos={-1:Vector((-.057,-.010,1.54)),1:Vector((.066,-.015,1.54))}
Z=Vector((0,0,1))
def normal(v):
    return v.normalized()
def add_metal(mesh,label,color,metal,roughness):
    m=bpy.data.materials.new('MAT_'+label)
    m.use_nodes=True
    n=next(k for k in m.node_tree.nodes if k.type=='BSDF_PRINCIPLED')
    n.inputs['Base Color'].default_value=(*color,1)
    n.inputs['Roughness'].default_value=roughness
    n.inputs['Metallic'].default_value=metal
    if not metal:
        n.inputs['Coat Weight'].default_value=.25
        n.inputs['Coat Roughness'].default_value=.16
    m.diffuse_color=(*color,1)
    mesh.materials.append(m)
    return len(mesh.materials)-1

class Jewels:
    """Closed revolved solids with real jump rings. All dimensions are in mm."""
    def __init__(self,bm):
        self.bm=bm
        self.parts=[]
    def loop(self,points):
        pts=[self.bm.verts.new(p*.001) for p in points]
        self.parts.extend(pts)
        return pts
    def face(self,pts,material):
        f=self.bm.faces.new(pts)
        f.material_index=material
        f.smooth=True
    def connect(self,a,b,mat):
        n=max(len(a),len(b))
        for i in range(n):
            j=(i+1)%n
            pts=[a[i%len(a)],a[j%len(a)],b[j%len(b)],b[i%len(b)]]
            self.face(list(dict.fromkeys(pts)),mat)
    def turn(self,origin,axis,profile,mat,steps=24,sides=1):
        # Cross sections (level, radius) run from bottom to top.
        u=axis.orthogonal().normalized()
        v=axis.cross(u)
        last=None
        for z,r in profile:
            center=origin+axis*z
            ring=self.loop([center+r*(cos(a)*u+sides*sin(a)*v)
                            for a in (2*pi*i/steps for i in range(steps))] if r else [center])
            if last:self.connect(last,ring,mat)
            last=ring
    def bead(self,pole,n,rise,r,mat,steps=16):
        self.turn(pole,n,[(-rise*cos(t*pi/10),r*sin(t*pi/10) if 0<t<10 else 0) for t in range(11)],mat,steps)
    def hoop(self,origin,n,rx,ry,wire,mat):
        u=Z.cross(n).normalized() if abs(n.z)<.99 else Vector((1,0,0))
        v=n.cross(u)
        rings=[]
        for t in range(28):
            a=2*pi*t/28
            p=origin+u*(rx*cos(a))+v*(ry*sin(a))
            normal_vec=(u*(ry*cos(a))+v*(rx*sin(a))).normalized()
            rings.append(self.loop([p+wire*(cos(b)*normal_vec+sin(b)*n) for b in (pi*i/4 for i in range(8))]))
        for i,row in enumerate(rings):self.connect(row,rings[i-1],mat)
    def earring(self,side,gold,jade):
        # Face the stud halfway between the profile and front cameras.
        x,y=(-59.15,-8.18) if side<0 else (67.85,-14.48)
        n=normal(Vector((side*.71,-.85,0)))
        u=Z.cross(n)
        p=Vector((x,y,1534.15))
        self.bead(p-.85*n,n,1.53,2.39,gold)
        self.bead(p+.83*n,n,.87,1.56,jade)
        for i in range(6):
            a=i*pi/3+pi/6
            w=cos(a)*u+sin(a)*Z
            self.bead(p+w*2.03+n*.43,w,1.10,.88,gold,12)
        self.hoop(p-Z*3.58,normal(n+.25*u),1.33,2.08,.43,gold)
        self.hoop(p-Z*6.65,u,1.19,2.03,.42,gold)
        self.bead(p-Z*8.94,Z,1.16,1.47,gold)
        self.hoop(p-Z*9.76,Z,1.47,1.47,.27,gold)
        top=p-Z*10.0
        # Polished pear with a broad round base. No open end or flat cap.
        profile=[(-24.4,0),(-24.31,1.13),(-24,2.17),(-23.47,3.27),(-22.75,4.12),
                 (-21.84,4.88),(-20.65,5.56),(-19.15,6.02),(-17.6,6.26),(-16,6.27),
                 (-14.2,6.05),(-12,5.61),(-9.6,4.94),(-7.2,4.11),(-5.1,3.24),
                 (-3.2,2.45),(-1.68,1.95),(0,1.53),(.18,0)]
        self.turn(top,Z,profile,jade,40)
        self.turn(top,Z,[(-2.15,0),(-2.02,2.25),(-1.86,2.32),(-.44,1.87),(.07,1.62),(.15,0)],gold)
        for i in range(6):
            w=cos(i*pi/3)*u+sin(i*pi/3)*n
            self.bead(top-Z*2.21+w*2.165,normal(w*.354-Z),1.37,.39,gold,10)

def make_earrings(detail):
    mesh=detail.data
    gold=add_metal(mesh,'Filigree',(.88,.485,.164),.78,.238)
    jade=add_metal(mesh,'Jade',(.047,.332,.246),0.,.191)
    bm=bmesh.new()
    # This mesh originally contains only the fused hairpin.
    from hairpin import make_pin
    bm.loops.layers.uv.new("UVMap")
    jewelry=Jewels(bm)
    make_pin(mesh,jewelry)
    groups=[('Hairpin',jewelry.parts)]
    for side,name in ((-1,'Earring.R'),(1,'Earring.L')):
        jewelry.parts=[]
        jewelry.earring(side,gold,jade)
        groups.append((name,jewelry.parts))
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces[:])
    assert all(e.is_manifold for e in bm.edges)
    bm.verts.index_update()
    bm.to_mesh(mesh)
    for name,verts in groups:
        detail.vertex_groups.new(name=name).add([v.index for v in verts],1,'REPLACE')
    bm.free()
    mesh.update()
