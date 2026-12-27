"""Split the fused scan below the knuckles. Units inside the loft are mm."""
from math import sin,cos,tau,sqrt,exp
import bmesh
import numpy as np
from mathutils import Vector

from motion_fit import swatch
from motion_hands import LANDMARKS

CUT=.8245
WEB=813.
COUNT=32


def cut_palm(bm):
    bmesh.ops.bisect_plane(bm,geom=[*bm.verts,*bm.edges,*bm.faces],
        plane_co=(0,0,CUT),plane_no=(0,0,1),dist=.000001)
    # Flood only the connected four-finger pad. Keep the entire separate
    # thumb, including its nail, as well as the wrist boundary.
    todo=[min(bm.verts,key=lambda v:v.co.z)]
    remove=set(todo)
    while todo:
        v=todo.pop()
        for edge in v.link_edges:
            w=edge.other_vert(v)
            if w.co.z<CUT-.000001 and w not in remove:
                remove.add(w)
                todo.append(w)
    bmesh.ops.delete(bm,geom=list(remove),context='VERTS')
    ring=[v for v in bm.verts if v.is_boundary and v.co.z<.83]
    bmesh.ops.remove_doubles(bm,verts=ring,dist=.00011)
    boundary={v for v in bm.verts if v.is_boundary and v.co.z<.83}
    loop=[boundary.pop()]
    while boundary:
        v=loop[-1]
        w=next(e.other_vert(v) for e in v.link_edges if e.is_boundary and e.other_vert(v) in boundary)
        boundary.remove(w)
        loop.append(w)
    assert len(loop)>50
    return loop


def bridge(a,b,face):
    # Stitch two contours at different resolutions. A minimum length
    # triangulation keeps small web indentations opposite the right knuckle.
    def area(vertices):
        p=np.array([v.co[:2] for v in vertices])
        return np.sum(p[:,0]*np.roll(p[:,1],-1)-p[:,1]*np.roll(p[:,0],-1))
    if area(a)*area(b)<0:
        a.reverse()
    k=min(range(len(a)),key=lambda i:(a[i].co-b[0].co).length_squared)
    a=a[k:]+a[:k]
    m,n=len(a),len(b)
    p=np.array([v.co[:] for v in a+[a[0]]])
    q=np.array([v.co[:] for v in b+[b[0]]])
    cost=((p[:,None]-q[None])**2).sum(axis=2)
    for i in range(m+1):
        for j in range(n+1):
            if i+j:
                cost[i,j]+=min(cost[i-1,j] if i else np.inf,cost[i,j-1] if j else np.inf)
    i,j=m,n
    while i or j:
        if not j or i and cost[i-1,j]<=cost[i,j-1]:
            face([a[i-1],a[i%m],b[j%n]])
            i-=1
        else:
            face([a[i%m],b[j%n],b[j-1]])
            j-=1


def tone_material(material):
    tree=material.node_tree
    shade=next(n for n in tree.nodes if n.type=='BSDF_PRINCIPLED')
    base=shade.inputs['Base Color']
    source=base.links[0].from_socket
    colour=tree.nodes.new('ShaderNodeVertexColor')
    colour.layer_name='DigitTone'
    colour.location=shade.location+Vector((-550,-260))
    mix=tree.nodes.new('ShaderNodeMixRGB')
    mix.blend_type='MULTIPLY'
    mix.inputs[0].default_value=1.
    mix.location=shade.location+Vector((-260,120))
    tree.links.new(source,mix.inputs[1])
    tree.links.new(colour.outputs[0],mix.inputs[2])
    tree.links.new(mix.outputs[0],base)


def rebuild(ob,side):
    sign=1 if side=='L' else -1
    bm=bmesh.new()
    bm.from_mesh(ob.data)
    tag=bm.verts.layers.int.new('Digit')
    tone=bm.loops.layers.float_color.new('DigitTone')
    rim=cut_palm(bm)
    for f in bm.faces:
        for loop in f.loops:
            loop[tone]=(1,1,1,1)
    tex=bm.loops.layers.uv.active
    uv=swatch(ob,(.756,.439,.339))

    # Match the original sRGB atlas along the cut, in linear light. Each
    # corner on the loft side has its own multiplier so that the old palm
    # UVs and shading remain untouched, even where the atlas has a seam.
    image=next(n.image for n in ob.active_material.node_tree.nodes if n.type=='TEX_IMAGE')
    w,h=image.size
    pixels=np.empty((h,w,4),np.float32)
    image.pixels.foreach_get(pixels.ravel())
    def sample(st):
        x,y=st[0]*w-.5,st[1]*h-.5
        i,j=int(x),int(y)
        a,b=x-i,y-j
        def row(k):
            col=pixels[k%h,[i%w,(i+1)%w],:3]
            linear=np.where(col<.04045,col/12.92,((col+.055)/1.055)**2.4)
            return linear[0]*(1-a)+linear[1]*a
        return row(j)*(1-b)+row(j+1)*b
    swatch_rgb=sample(uv)
    colours={v:np.clip(np.mean([sample(l[tex].uv) for l in v.link_loops],axis=0)/swatch_rgb,.35,1.15)
             for v in rim}
    # A few stretched atlas triangles on the left thumb sample a dark
    # island between texels. Interpolate the surrounding skin across them.
    if side=='L':
        fleck=Vector((.2294,-.0802,.8245))
        for f in bm.faces:
            if (f.calc_center_median()-fleck).length>.0045:
                continue
            for loop in f.loops:
                blend=max(0.,1.-(loop.vert.co-fleck).length/.0042)
                original=sample(loop[tex].uv)/swatch_rgb
                colour=original*(1-blend)+np.array([.91,.811,.79])*blend
                loop[tone]=(*colour,1)
                loop[tex].uv=uv

    def vertex(x,y,z,identifier=0,colour=(.886,.779,.745)):
        v=bm.verts.new((sign*x*.001,-z*.001,y*.001))
        v[tag]=identifier
        colours[v]=colour
        return v

    def face(vertices):
        f=bm.faces.new(vertices if sign>0 else vertices[::-1])
        f.smooth=True
        for loop in f.loops:
            loop[tex].uv=uv
            loop[tone]=(*colours[loop.vert],1)

    # A short shared row between neighbouring fingers forms each web.
    # Only its outer edges participate in the join to the original palm.
    bounds=[.8,16.2,32.4,49.3,66.7] if sign>0 else [16,31.3,46.9,63.2,80.4]
    widths=[6.9,7.65,8.,7.55]
    centres=[242,246.2,248.9,247.] if sign>0 else [238.8,243.2,246.6,247.3]
    shared={}
    loops=[]
    for j in range(4):
        row=[]
        for i in range(COUNT):
            c,s=cos(tau*i/COUNT),sin(tau*i/COUNT)
            seam=None
            if j<3 and 6<=i<=10:seam=(j+1,8-i)
            if j and 22<=i<=26:seam=(j,i-24)
            if seam:
                k,part=seam
                if seam not in shared:
                    x=.5*(centres[k-1]+centres[k])+part*1.72
                    shared[seam]=vertex(x,WEB+.55*(2-abs(part)),bounds[k])
                v=shared[seam]
            else:
                z=bounds[j]+(bounds[j+1]-bounds[j])*(.5+.5*s)
                v=vertex(centres[j]+(widths[j]+1.37)*c,WEB,z)
            row.append(v)
        loops.append(row)
    edges={}
    for row in loops:
        for a,b in zip(row,row[1:]+row[:1]):
            if (b,a) in edges:del edges[b,a]
            else:edges[a,b]=True
    ring=dict(edges.keys())
    border=[loops[0][24]]
    while ring:
        border.append(ring.pop(border[-1]))
    assert border.pop()==border[0]
    bridge(rim,border,face)

    for j,(name,prev) in enumerate(zip(('little','ring','middle','index'),loops)):
        path=LANDMARKS[side][name]
        _,(x1,y1,z1),(x2,y2,z2),(x3,y3,z3)=path
        z0=.5*(bounds[j]+bounds[j+1])
        # Retain the lengths and relaxed curl of the scan, leaving clearance
        # on the two sides that originally shared triangles.
        z3=[10,25.0,40.5,57][j]+(13 if sign<0 else 0)
        z2=z0*.49+z3*.51
        z1=z0*.87+z3*.13
        x0=centres[j]
        height=np.array([y3,y2,y1,WEB])
        path=np.array([[x3,z3],[x2,z2],[x1,z1],[x0,z0]])
        slope=np.gradient(path,height,axis=0)
        slope[0]*=.31
        radius=widths[j]
        length=WEB-y3
        nail=[8.8,11,12,11.2][j]
        steps=np.unique(np.r_[np.arange(WEB-2,y3+12,-2),y3+np.arange(13,.49,-.65),y3+.17])[::-1]
        for y in steps:
            i=np.searchsorted(height,y)-1
            span=height[i+1]-height[i]
            t=(y-height[i])/span
            x,z=((1-t)**2*((1+2*t)*path[i]+t*span*slope[i])+
                 t*t*((3-2*t)*path[i+1]-(1-t)*span*slope[i+1]))
            d=y-y3
            u=d/length
            cap=sqrt(max(.001,1-max(0,1-d/(radius*.71))**2))
            crease=exp(-((y-y1)/3.3)**2)+.78*exp(-((y-y2)/2.7)**2)
            rx=radius*(.77+.43*u+.051*crease)*cap
            rz=radius*(.723+.239*u+.027*crease)*cap
            row=[]
            for k in range(COUNT):
                c,s=cos(tau*k/COUNT),sin(tau*k/COUNT)
                mask=0.
                lift=0.
                if c>0:
                    # Gently convex, rounded natural nail bed and free edge.
                    edge=((s/.695)**4+((d/nail-.535)/.485)**4)**.25
                    mask=float(np.clip((1.06-edge)*9,0,1))
                    lift=mask*(.38+.28*s*s)-.095*exp(-((edge-1.12)/.08)**2)
                colour=np.array([.892,.794,.766])*(.968+.042*c-.041*crease)
                colour[1:]*=1-.055*(1-u)
                if mask:
                    polish=np.array([.995,.771,.87]) if d>2.25 else np.array([1.,1.,1.])
                    colour+=mask*(polish-colour)
                row.append(vertex(x+rx*c+lift,y,z+rz*s,5-j,colour))
            for k in range(COUNT):
                face([prev[k-1],prev[k],row[k],row[k-1]])
            prev=row
        top=vertex(x3,y3,z3,5-j)
        for k in range(COUNT):
            face([prev[k-1],prev[k],top])
    for _ in range(3):
        bmesh.ops.smooth_vert(bm,verts=list(set(border)|set(shared.values())),
                              factor=.28,use_axis_x=True,use_axis_y=True,use_axis_z=True)
    bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
    assert all(not e.is_boundary or e.verts[0].co.z>.925 for e in bm.edges)
    bm.to_mesh(ob.data)
    bm.free()
    ob.data.color_attributes.active_color=ob.data.color_attributes['DigitTone']
    ob.data.update()
    tone_material(ob.active_material)
