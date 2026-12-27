"""Clean the 01 jacket and hand allowances. Keep embroidery, seam lines and UVs."""
import bpy,bmesh,numpy as np
from garment_mesh import Fabric,ang,coords,ease,radial,set_coords,unit,world

jade=np.array([.012,.027,.020])
gold=np.array([.84,.596,.283])

def wrist(o,s):
    # Cut through a complete ring of sleeve, above the old fused binding.
    sign=s>0
    x0=s*(21.17 if sign else 21.32)
    z0=2.45 if sign else 3.59
    h=93.21 if sign else 93.85
    bm=bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.bisect_plane(bm,geom=bm.verts[:]+bm.edges[:]+bm.faces[:],
        plane_co=world([x0,h,z0]),plane_no=(.254*s,-.182,-1.),clear_outer=True,dist=.000001)
    bmesh.ops.delete(bm,geom=[v for v in bm.verts if not v.link_faces],context='VERTS')
    bm.to_mesh(o.data)
    bm.free()
    p=coords(o)
    x,y,z=p.T
    v=y-h-(x-x0)*.254*s-(z-z0)*.182
    a=np.arctan2((x-x0)*1.1,z-z0)
    near=ease(1.6,.0,v)
    r=.32*ease(.49,0.,v)
    q=radial(x0-.254*s*v,y,z0-.182*v,3.1-r,3.415-r,a)
    set_coords(o,p+(q-p)*near[:,None])
    return x0,h,z0

def cuff(o,s,base):
    x0,h,z0=base
    p=[];c=[];a=ang(112)
    for y,w,d,col in [
            (-2.85,1.73,2.37,jade*.42),(-3.77,2.13,2.87,jade*.46),
            (-3.92,2.93,3.36,jade*.72),(-3.91,3.12,3.46,gold*.62),
            (-3.83,3.23,3.55,gold*.83),(-3.62,3.235,3.56,gold),
            (-3.55,3.2,3.54,gold*.78),(-3.53,3.17,3.50,jade*.7),
            (-3.41,3.19,3.51,jade),(-1.49,3.14,3.446,jade),
            (-1.37,3.135,3.43,jade*.72),(-1.33,3.17,3.49,gold*.86),
            (-1.25,3.21,3.51,gold),(-1.04,3.196,3.51,gold),(-.97,3.145,3.48,gold*.78),
            (-.95,3.14,3.46,jade*.6),(-.85,3.12,3.441,jade),(.04,3.12,3.44,jade),
            (.19,3.105,3.41,jade*.95),(.24,3.02,3.35,jade*.88),
            (.245,2.82,3.09,jade*.52),(.12,2.27,2.81,jade*.42)]:
        x=x0-.247*s*y
        z=z0-.192*y
        tilt=.254*s*w*np.sin(a)+.182*d*np.cos(a)
        p.append(radial(x,h+y+tilt,z,w,d,a))
        c.append(col)
    g=Fabric()
    g.loft(p,c,True)
    g.assign(o,.51)

def hand(o,s):
    # The little finger shared a cut with the gold tape. Round off that small
    # opening in the finger surface and reassign only the affected UV loops.
    m=o.data
    bm=bmesh.new()
    bm.from_mesh(m)
    pixels=next(n.image for n in m.materials[0].node_tree.nodes if n.type=='TEX_IMAGE')
    w,h=pixels.size
    image=np.empty(w*h*4,'f')
    pixels.pixels.foreach_get(image)
    image=image.reshape(h,w,4)
    uv=bm.loops.layers.uv.active
    def color(l):
        u,v=l[uv].uv
        return image[int(h*v)%h,int(w*u)%w,:3]
    # Preserve nail detail. Sample a clean, flat pixel in the adjoining skin,
    # never interpolate a face through unrelated islands in the atlas.
    def swatch(y):
        loops=[l for f in bm.faces for l in f.loops if abs(l.vert.co.z-y)<.018]
        good=[l for l in loops if .71<color(l)[0]<.987 and .46<color(l)[1]<.79 and .32<color(l)[2]<.71]
        target=np.median([color(l) for l in good],axis=0)
        return min(good,key=lambda l:np.linalg.norm(color(l)-target))[uv].uv.copy()
    finger=swatch(.785)
    arm=swatch(.875)
    edges=[e for e in bm.edges if e.is_boundary and max(v.co.z for v in e.verts)<.79]
    cap=set()
    if edges:
        vs=list({v for e in edges for v in e.verts})
        center=sum((v.co for v in vs),vs[0].co*0.)/len(vs)
        center.x-=s*.0021
        mid=bm.verts.new(center)
        for e in edges:
            l=e.link_loops[0]
            cap.add(bm.faces.new((l.link_loop_next.vert,l.vert,mid)))
        for f in cap:
            f.smooth=True
            for l in f.loops:l[uv].uv=finger
        vs=list({v for f in cap for v in f.verts})
        for _ in range(3):
            bmesh.ops.smooth_vert(bm,verts=vs,factor=.49,use_axis_x=True,use_axis_y=True,use_axis_z=True)
    for f in bm.faces:
        y=f.calc_center_median().z
        if y<.787 or y>.892:
            if any(color(l)[0]<.57 or color(l)[1]>color(l)[0]*.97 for l in f.loops):
                for l in f.loops:l[uv].uv=finger if y<.787 else arm
    # Both scan wrists used to end at a ragged seam up inside the jacket.
    # Cut at a complete cross section and continue the skin into both cuffs.
    bmesh.ops.bisect_plane(bm,geom=bm.verts[:]+bm.edges[:]+bm.faces[:],
        plane_co=(0,0,.8918),plane_no=(0,0,1),clear_outer=True,dist=.000001)
    bmesh.ops.delete(bm,geom=[v for v in bm.verts if not v.link_faces],context='VERTS')
    ring=[e for e in bm.edges if e.is_boundary]
    assert ring and all(abs(v.co.z-.8918)<.00001 for e in ring for v in e.verts)
    for cm in [.23,.56,.83,1.44,1.73]:
        layer=bmesh.ops.extrude_edge_only(bm,edges=ring)['geom']
        for v in layer:
            if isinstance(v,bmesh.types.BMVert):
                v.co.z+=cm*.01
                v.co.x-=s*cm*.00183
                v.co.y+=cm*.00178
        for f in layer:
            if isinstance(f,bmesh.types.BMFace):
                f.smooth=True
                for l in f.loops:l[uv].uv=arm
        ring=[e for e in layer if isinstance(e,bmesh.types.BMEdge) and e.is_boundary]
        assert ring
    bm.normal_update()
    bm.to_mesh(m);bm.free()
    p=coords(o)
    p[:,0]+=s*.79*ease(88.,75.5,p[:,1])
    # Tuck the torn upper edge of the scan inside both wrist openings.
    blend=ease(89.23,91.44,p[:,1])
    dx=p[:,0]-s*((22.39 if s>0 else 22.59)-.183*(p[:,1]-89.18))
    dz=p[:,2]-((3.46 if s>0 else 4.85)-.178*(p[:,1]-89.18))
    p[:,0]-=.18*dx*blend
    p[:,2]-=.18*dz*blend
    set_coords(o,p)

def share_normals(items):
    # One normal per welded boundary, including both sides of each dart.
    joins={}
    for o in items:
        bm=bmesh.new()
        bm.from_mesh(o.data)
        for v in bm.verts:
            if v.is_boundary:
                key=tuple(round(x,6) for x in v.co)
                joins.setdefault(key,[]).append((o,v.index))
        bm.free()
    normals={o:np.array([v.normal[:] for v in o.data.vertices]) for o in items}
    for group in joins.values():
        if len(group)<2:continue
        avg=unit(sum(normals[o][v] for o,v in group))
        for o,v in group:normals[o][v]=avg
    for o,n in normals.items():o.data.normals_split_custom_set_from_vertices(n.tolist())

def refine_jacket(items,cache):
    # Reuse the existing packed image materials. Only vertex positions,
    # connectivity and UV corners come from the jointly decimated panels.
    with bpy.data.libraries.load(str(cache),link=False) as (src,dst):
        dst.meshes=[n for n in src.meshes if n.startswith('Geo_')]
    for mesh in dst.meshes:
        o=items['SM_'+mesh.name.split('.')[0][4:]]
        mesh.materials.clear()
        mesh.materials.append(o.data.materials[0])
        o.data=mesh
    for i,s in [(0,1),(1,-1)]:
        base=wrist(items['SM_Sleeve_'+str(i)],s)
        cuff(items['SM_Detail_'+('16' if i==0 else '14')],s,base)
        hand(items['SM_Hand_'+str(i)],s)
    share_normals([items['SM_'+n] for n in ('Jacket','Bodice','Sleeve_0','Sleeve_1')])