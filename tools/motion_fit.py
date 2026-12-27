"""Complete exposed wrist, upper-arm and underarm surfaces in the motion copy."""
import bmesh
import numpy as np
from math import cos, sin, tau
from mathutils import Vector

HANDS = {'SM_Dress_11':'SM_Hand_0','SM_Dress_08':'SM_Hand_1'}


def swatch(obj, rgb):
    # Sample near the centre of a uniform, matching texel region so lighting
    # and the existing UV/material effects also work on the added geometry.
    tex = next(n.image for n in obj.active_material.node_tree.nodes if n.type=='TEX_IMAGE')
    w,h = tex.size
    px = np.empty(w*h*4,dtype=np.float32)
    tex.pixels.foreach_get(px)
    encoded=1.055*np.power(np.asarray(rgb),1/2.4)-.055
    delta = px.reshape(h,w,4)[:,:,0:3]-encoded
    loss = np.square(delta).sum(axis=2)
    score = sum(np.roll(loss,s,axis=a) for s in (-3,-1,0,1,3) for a in (0,1))
    y,x=np.unravel_index(score.argmin(),score.shape)
    return ((x+.5)/w,(y+.5)/h)


def loft(bm, rows, uv, boundary=None):
    # Rows ascend along Z. Fit the first ring directly to the hand's open end.
    prev=boundary
    tex=bm.loops.layers.uv.active
    def face(points):
        f=bm.faces.new(points)
        f.smooth=True
        for l in f.loops:
            l[tex].uv=uv
            for attr in bm.loops.layers.color.values():
                l[attr]=(1,1,1,1)
            for attr in bm.loops.layers.float_color.values():
                l[attr]=(1,1,1,1)
    for row in rows:
        ring=[]
        for xyz in row:
            v=bm.verts.new(xyz)
            for k in bm.verts.layers.shape.values():
                v[k]=xyz
            for k in bm.verts.layers.float_color.values():
                v[k]=(1,1,1,1)
            for k in bm.verts.layers.color.values():
                v[k]=(1,1,1,1)
            ring.append(v)
        if prev is None:
            face(ring[::-1])
        else:
            for i in range(len(ring)):
                face([prev[i-1],prev[i],ring[i],ring[i-1]])
        prev=ring
    if boundary is None:
        face(prev)


def arm(obj, side):
    # Extend the original hand to meet the shoulder insert at 1188 mm.
    # The scanned dress hand was open on the side hidden by the skirt.
    bm=bmesh.new()
    bm.from_mesh(obj.data)
    border=[v for v in bm.verts if v.is_boundary]
    start=border[0]
    ring=[start]
    while len(ring)<len(border):
        v=ring[-1]
        ring.append(next(e.other_vert(v) for e in v.link_edges
                         if e.is_boundary and e.other_vert(v) not in ring))
    coords=np.array([v.co[:] for v in ring])*1000
    def winding(a):
        return np.sum(a[:,0]*np.roll(a[:,1],-1)-a[:,1]*np.roll(a[:,0],-1))
    if winding(coords)<0:
        ring.reverse()
        coords=coords[::-1]
    centre=coords.mean(axis=0)
    first=coords[0]-centre
    theta=np.arctan2(first[1]/24,first[0]/17)
    # Wrist, flexors, elbow and biceps. Use Hermite sections to keep
    # normal and curvature changes smooth, especially along the elbow.
    dims=np.array([
        [940,216,28,16.9,24.4],[958,211,24,19.9,25.5],
        [988,200,15,24,28],[1035,184,1,31,32.5],[1075,171,-12,32,34],
        [1112,161,-21,30.5,32],[1130,158,-23,31,32],
        [1188,154,-22,32.5,36]],float)
    y=dims[:,0]
    dims[:,1]=side*dims[:,1]+min(0,side)*(np.interp(y,[940,1000,1140,1260], [2,0,-6,-8]))
    if side<0:
        dims[:,2]+=np.interp(y,[940,1000,1140,1260],[13,9,5,0])
    slopes=np.gradient(dims[:,1:],y,axis=0)
    rows=[]
    for i,dy in enumerate(np.diff(y)):
        steps=int(np.ceil(dy/8))
        for j in range(1,steps+1):
            t=j/steps
            h=y[i]+t*dy
            x,z,rx,rz=((1-t)**2*((1+2*t)*dims[i,1:]+t*dy*slopes[i])+
                       t*t*((3-2*t)*dims[i+1,1:]-(1-t)*dy*slopes[i+1]))
            a=theta+np.arange(len(ring))*tau/len(ring)
            points=np.stack([x+rx*np.cos(a),-z+rz*np.sin(a),np.full(len(a),h)],axis=1)
            if h<985:
                w=min(1.,(h-940)/45.)
                points[:,:2]+=(1-w)**2*(coords[:,:2]-np.stack([
                    dims[0,1]+dims[0,3]*np.cos(a),-dims[0,2]+dims[0,4]*np.sin(a)],axis=1))
            rows.append(points*.001)
    loft(bm,rows,swatch(obj,(.663,.411,.301)),ring)
    wrist=[v for v in bm.verts if .921<v.co.z<.965]
    for _ in range(4):
        bmesh.ops.smooth_vert(bm,verts=wrist,factor=.42,use_axis_x=True,use_axis_y=True,use_axis_z=True)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()


def shoulders(obj, hands):
    """Bridge the two original wrist loops to the scanned shoulder yoke.

    The underarm is a shared row of quads, so the side of the rib cage stays
    closed as the elbow moves away. All dimensions in the profiles are mm.
    """
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    uv = bm.loops.layers.uv.active
    colour = swatch(obj,(.663,.411,.301))
    arm=bm.verts.layers.float.new('UpperArm')
    cut = 1.326
    bmesh.ops.bisect_plane(bm,geom=[*bm.verts,*bm.edges,*bm.faces],
                           plane_co=(0,0,cut),plane_no=(0,0,1),dist=.00001,clear_inner=True)
    border = [v for v in bm.verts if v.is_boundary and v.co.z < 1.33]
    top = [max(border,key=lambda v:v.co.x)]
    while len(top)<len(border):
        v=top[-1]
        top.append(next(e.other_vert(v) for e in v.link_edges
                        if e.is_boundary and e.other_vert(v) not in top))
    if top[1].co.y < top[-1].co.y:
        top.reverse()

    def ring(points):
        return [bm.verts.new((x*.001,-z*.001,h*.001)) for x,z,h in points]

    def face(vs):
        f=bm.faces.new(vs)
        f.smooth=True
        for l in f.loops:
            l[uv].uv=colour

    def connect(lo,hi):
        # Both rings run counter-clockwise viewed from above.
        for i in range(len(lo)):
            face((lo[i-1],lo[i],hi[i],hi[i-1]))

    def lengths(row):
        ds=[(p.co-row[(i+1)%len(row)].co).length for i,p in enumerate(row)]
        return np.cumsum(ds)/sum(ds)

    def join(lo,hi):
        # Stitch a densely sampled, irregular scan to a regular section.
        j=min(range(len(hi)),key=lambda k:(hi[k].co-lo[0].co).length_squared)
        hi=hi[j:]+hi[:j]
        a,b=lengths(lo),lengths(hi)
        i=j=0
        while i<len(lo) or j<len(hi):
            p,q=lo[i%len(lo)],hi[j%len(hi)]
            if i<len(lo) and (j==len(hi) or a[i]<b[j]):
                i+=1
                face((p,lo[i%len(lo)],q))
            else:
                j+=1
                face((p,hi[j%len(hi)],q))

    # Build the two upper arms up to the axillary fold. The copied rim is
    # coincident with the lower arm even after quantisation of skin weights.
    arms={}
    for sign,hand in hands.items():
        rim=[v.co for v in hand.data.vertices if abs(v.co.z-1.188)<1.e-5]
        centre=sum(rim,Vector())/len(rim)
        rim.sort(key=lambda p:np.arctan2(p.y-centre.y,p.x-centre.x))
        prev=[bm.verts.new(p) for p in rim]
        for v in prev:
            v[arm]=1.
        for k in range(1,14):
            t=k/13
            row=[]
            for i in range(64):
                a=tau*i/64
                inside=max(0.,-sign*cos(a))
                rx=32.5+6*t
                x=4+sign*(150-3*t)+rx*cos(a)
                z=-22+4*t-(36+8*t)*sin(a)
                h=1188+93*t-11*t*t*inside
                row.append((x,z,h))
            cur=ring(row)
            for v in cur:
                v[arm]=1.
            if k==1:
                join(prev,cur)
            else:
                connect(prev,cur)
            prev=cur
        arms[sign]=cur

    # At each armpit the innermost quarter of the arm ring becomes the
    # outer edge of the body. Keep the shoulder straps clear of the back.
    r,l=arms[1],arms[-1]
    def line(a,b,reach):
        out=[]
        for i in range(1,64):
            u=i/64
            x=a.co.x+(b.co.x-a.co.x)*(.5-.5*cos(u*tau*.5))
            z=-(a.co.y*(1-u)+b.co.y*u)*1000
            out.append((x*1000,z+reach*sin(u*tau*.5)**1.04,1281-7*cos(u*tau*.5)**2))
        return ring(out)

    # Right front to left front, left back to right back in Blender space.
    front=line(r[40],l[56],100)
    back=line(l[8],r[24],-42)
    torso=front+l[56:]+l[:9]+back+r[24:41]
    # Round the side of the rib cage below the shared seam.
    prev=torso[::-1]
    for h,width,z,depth,back_depth in [(1266,118,0,111,87),(1257,118,3,109,86),
              (1242,119,7,108,86),(1222,121,13,100,87),(1209,120,18,97,86),
              (1193,119,21,88,84),(1175,114,22,76,79),(1159,105,21,65,68)]:
        row=[]
        for j in range(len(torso)):
            a=(j+9)*tau/len(torso)
            # Round the shoulder blades out to the inside of the back band.
            back_arc = max(0.,1-abs(cos(a))**3.55)**(1/3.55)
            # Tuck the front of the lower rings inside the fitted bodice.
            front_cut = max(0.,min(1.,(1226-h)/38))*max(0.,min(1.,sin(a)*3.5))
            x=4+(width-11*front_cut)*cos(a)
            row.append((x,z+((depth-6*front_cut)*sin(a) if sin(a)>0 else -back_depth*back_arc),h))
        cur=ring(row)
        cur.reverse()
        connect(cur,prev)
        prev=cur
    face(prev[::-1])

    # Join the three outer arcs to the original collar, preserving the
    # neck morph, texture and the silhouette immediately under each strap.
    outer = r[:25]+back[::-1]+l[8:57]+front[::-1]+r[40:]
    def resample(row,locations):
        points=np.array([v.co[:] for v in row+[row[0]]])
        ts=np.r_[0,lengths(row)]
        return np.column_stack([np.interp(locations,ts,p) for p in points.T])
    a=np.array([v.co[:] for v in outer])
    start=min(range(len(top)),key=lambda k:(top[k].co-outer[0].co).length_squared)
    top=top[start:]+top[:start]
    b=resample(top,np.r_[0,lengths(outer)[:-1]])
    prev=outer
    for i in range(1,9):
        t=i/9
        points=a*(1-t)+b*t
        cur=[bm.verts.new(p) for p in points]
        connect(prev,cur)
        prev=cur
    join(prev,top)
    smooth=[v for v in bm.verts if 1.193<v.co.z<1.343 and not v.is_boundary]
    for i in range(12):
        bmesh.ops.smooth_vert(bm,verts=smooth,factor=.54,use_axis_x=True,use_axis_y=True,use_axis_z=True)
    # Blend the colour and value across the edge of the original atlas.
    # The tops of the arms and the lower torso share a single skin swatch.
    col=bm.loops.layers.float_color.active
    for f in bm.faces:
        for loop in f.loops:
            h=loop.vert.co.z
            if h<1.382:
                t=max(0.,(h-1.334)/.048)
                w=t*t*(3-2*t)
                for i,base in enumerate((.796,.722,.709)):
                    val=1. if abs(loop[uv].uv.x-colour[0])<1.e-6 and abs(loop[uv].uv.y-colour[1])<1.e-6 else base
                    loop[col][i]=val+(loop[col][i]-val)*w
    for v in bm.verts:
        if v.co.z<1.35:
            for key in bm.verts.layers.shape.values():
                v[key]=v.co
    bm.normal_update()
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    match_rims(obj,*hands.values())


def match_rims(*parts):
    # Use one normal on both sides of the duplicated material boundary.
    rims={}
    for part in parts:
        for v in part.data.vertices:
            if abs(v.co.z-1.188)<1.e-6:
                rims.setdefault(tuple(v.co),[]).append(v.normal.copy())
    assert all(len(n)==2 for n in rims.values())
    joint={p:(a+b).normalized() for p,(a,b) in rims.items()}
    for ob in parts:
        me=ob.data
        me.normals_split_custom_set_from_vertices([joint.get(tuple(v.co),v.normal) for v in me.vertices])
        me.update()


def knit_cap(obj):
    """Continue the scan beyond the rolled neckline.

    The old flat cap ended 84 mm below the shoulder. In a lifted pose the
    edge became visible beside the fold. Extend the existing rows, keeping
    their UVs, rib direction and the sewn cuff completely unchanged.
    """
    for v in obj.data.vertices:
        x,z,h=v.co*1000
        if h<=1198:
            continue
        t=min(1.,(h-1198)/62)
        f=t*t
        v.co.z += .062*f
        v.co.x += (.137-v.co.x)*(.40*f*f)
        v.co.y += (.012-v.co.y)*(.49*f*f)
    obj.data.update()


def strap(obj):
    # The free span from the shoulder to the bodice is already tangent.
    # Take up only the slack on the back, preserving the sewn ends.
    for v in obj.data.vertices:
        x,z,h=v.co*1000
        if z>0:
            t=np.interp(h,[1192,1208,1235,1255,1280,1310,1330],[0,1,5,6,5,2,0])
            v.co.x-=np.sign(x)*.00045*t
            v.co.y-=.00082*t
    obj.data.update()


def web_surface(obj,doc,buf):
    """Retain UV splits while sharing the amended Blender surface with WebGL."""
    me=obj.data
    me.calc_loop_triangles()
    pos=np.array([v.co[:] for v in me.vertices],np.float32)
    idx=np.array([l.vertex_index for l in me.loops],np.int32)
    norm=np.array([v.normal[:] for v in me.vertices],np.float32)
    if me.has_custom_normals:
        norm[idx]=np.array([n.vector[:] for n in me.corner_normals],np.float32)
    # Solid-colour straps have no UV channel in the original .blend.
    uv=np.zeros((len(idx),2),np.float32)
    if me.uv_layers.active:
        me.uv_layers.active.data.foreach_get('uv',uv.ravel())
        uv[:,1]=1-uv[:,1]
    col=me.color_attributes.active_color
    c=np.array([v.color[:3] for v in col.data],np.float32) if col else None
    attributes=[idx[:,None],uv]
    if col:
        attributes.append(c[idx] if col.domain=='POINT' else c)
    keys,inv=np.unique(np.concatenate(attributes,axis=1),axis=0,return_inverse=True)
    ids=keys[:,0].astype(int)
    faces=inv.ravel()[np.array([t.loops[:] for t in me.loop_triangles])]
    xyz=pos[ids][:,[0,2,1]]*[1,1,-1]
    normals=norm[ids][:,[0,2,1]]*[1,1,-1]
    doc['surfaces'][obj.name]=[len(buf),len(ids),faces.size,bool(col)]
    for attr in [xyz,normals,keys[:,1:3],keys[:,3:]]:
        buf.extend(attr.astype('<f4').tobytes())
    buf.extend(faces.astype('<u4').tobytes())
    return xyz,ids
