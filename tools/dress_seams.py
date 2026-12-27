"""Re-cut the fused shoulder straps of 03 and tailor the upper dress edge.
The source blender cache and all image maps stay unmodified. Distances are mm.
"""
import bpy, bmesh
from mathutils.bvhtree import BVHTree
import numpy as np
from math import pi, cos

SCALE=np.array([1000.,-1000.,1000.])
def normals(v):
    return v/np.maximum(np.linalg.norm(v,axis=-1,keepdims=True),1.e-10)

def smoothstep(x):
    x=np.clip(x,0.,1.)
    return x*x*(3-2*x)

def mix(a,b,k):
    return a+(b-a)*k

def getloop(bm):
    # Remove isolated flecks and tongues before sliding the boundary.
    def border(e):
        return len(e.link_faces)==2 and e.link_faces[0].material_index!=e.link_faces[1].material_index
    for _ in range(12):
        changed=0
        for face in bm.faces:
            if sum(border(e) for e in face.edges)<2:continue
            face.material_index=1-face.material_index
            changed+=1
        if not changed:break
    unseen=set(bm.faces)
    while unseen:
        first=unseen.pop()
        island=[first]
        for face in island:
            for e in face.edges:
                for f in e.link_faces:
                    if f in unseen and f.material_index==first.material_index:
                        unseen.remove(f)
                        island.append(f)
        if len(island)<35:
            for f in island:f.material_index=1-f.material_index
    seams={e for e in bm.edges if border(e)}
    loops=[]
    while seams:
        edge=seams.pop()
        start,v=edge.verts
        loop=[start]
        while v!=start:
            loop.append(v)
            candidates=[e for e in v.link_edges if e in seams]
            assert len(candidates)==1,('ambiguous seam',v.co,len(candidates))
            e=candidates[0]
            seams.remove(e)
            v=e.other_vert(v)
        loops.append(loop)
    print('Upper binding loops',[len(loop) for loop in loops])
    loops.sort(key=len,reverse=True)
    # The scan has a tiny tunnel where the two sides of the
    # upper lace meet. Separate both rims locally and close each one.
    for loop in loops[1:]:
        assert len(loop)<8
        chosen=[bm.edges.get((a,b)) for a,b in zip(loop,loop[1:]+loop[:1])]
        bmesh.ops.split_edges(bm,edges=chosen)
        rims=[e for e in bm.edges if e.is_boundary and 1.28<e.verts[0].co.z<1.34]
        caps=bmesh.ops.holes_fill(bm,edges=rims,sides=0)['faces']
        assert len(caps)==2
        for f in caps:
            f.material_index=next(n for e in f.edges for n in e.link_faces if n!=f).material_index
            f[bm.faces.layers.int['source']]=2
        bmesh.ops.triangulate(bm,faces=caps)
    bm.verts.index_update()
    bm.verts.ensure_lookup_table()
    return np.array([v.index for v in loops[0]])

def unpick(bodice,shoulders):
    bm=bmesh.new()
    bm.from_mesh(bodice.data)
    bm.from_mesh(shoulders.data)
    for face in bm.faces:
        face.material_index=int(face.index>=len(bodice.data.polygons))
    source=bm.faces.layers.int.new('source')
    for face in bm.faces:face[source]=face.material_index
    bmesh.ops.remove_doubles(bm,verts=[v for v in bm.verts if v.is_boundary],dist=.000001)
    # Remove the suspended portions of the stock straps away from their
    # attachments. Preserve the intact surface underneath each free span.
    for height in (1.322,1.369):
        faces=[f for f in bm.faces if f.material_index==0 and f.calc_center_median().y<-.020]
        eds={e for f in faces for e in f.edges}
        vs={v for f in faces for v in f.verts}
        bmesh.ops.bisect_plane(bm,geom=faces+list(eds)+list(vs),dist=1.e-6,
            plane_co=(0,0,height),plane_no=(0,0,1))
    span=[]
    for face in bm.faces:
        if face.material_index:continue
        x,y,z=face.calc_center_median()
        if y<-.020 and 1.322<z<1.369:span.append(face)
    assert len(span)>40
    bmesh.ops.delete(bm,geom=span,context='FACES')
    rims=[e for e in bm.edges if e.is_boundary and 1.30<e.verts[0].co.z<1.39]
    caps=bmesh.ops.holes_fill(bm,edges=rims,sides=0)['faces']
    print('Suspended triangles',len(span),'caps',len(caps))
    assert len(caps)==4
    for f in caps:
        f[source]=2
        f.material_index=int(f.calc_center_median().z>1.35)
    bmesh.ops.triangulate(bm,faces=caps)
    # On the back, the old scan fused its edging to both shoulders.
    # Move all that surface into the shoulder insert and cut a low arc.
    for f in bm.faces:
        x,y,z=np.array(f.calc_center_median())*SCALE
        w=abs(x-5)
        if z>1340:f.material_index=1
        elif y < -48 and w<124 and z>1188:
            line=1214+4.5*cos(pi*min(w/90,1))+.017*max(w-90,0)**2
            if z>line:f.material_index=1
            elif w<110:f.material_index=0
    bm.verts.index_update()
    bm.verts.ensure_lookup_table()
    ring=getloop(bm)
    positions=np.array([tuple(v.co) for v in bm.verts])*SCALE
    edges=np.array([[a.index,b.index] for a,b in (e.verts for e in bm.edges)])
    edges=np.concatenate([edges,edges[:,::-1]])
    i,j=edges.T
    # Diffuse local irregularities into the adjacent rows. Leave the waist,
    # cuffs and neck join precisely where they were fitted.
    x,y,z=positions.T
    w=np.abs(x-5)
    shoulder=smoothstep((z-1195)/28)*smoothstep((1442-z)/21)*smoothstep((48-abs(w-112))/26)
    stump=smoothstep((31-abs(w-109))/16)*smoothstep((33-abs(z-1321))/20)*smoothstep((y-57)/16)
    strap=shoulder*smoothstep((z-1260)/65)
    strap=np.maximum(strap,shoulder*smoothstep((-y-28)/30))
    dist=np.full(len(x),1.e5)
    dist[ring]=0.
    lengths=np.linalg.norm(positions[i]-positions[j],axis=1)
    for _ in range(19):np.minimum.at(dist,i,dist[j]+lengths)
    influence=smoothstep((16-dist)/14)
    rate=np.maximum.reduce([influence*.6,strap*.39,stump*.93])
    rate[[v.index for v in bm.verts if v.is_boundary]]=0
    # A loop with nonuniform edge lengths benefits from smoothing in arc length.
    adjacent=np.bincount(i)
    q=positions.copy()
    for step in range(19):
        mean=np.column_stack([np.bincount(i,q[j,axis])/adjacent for axis in range(3)])
        old=q[ring]
        mid=(np.roll(old,1,axis=0)+np.roll(old,-1,axis=0))*.5
        # Avoid shrinking the curved shoulder while reducing scan ridges.
        q=mix(q,mean,(rate*(1 if step<6 else .55))[:,None])
        q[ring]=mix(old,mid,.68)
    # Ease the old shoulder mounts into the surrounding surface, where
    # the upper ends of the free spans were welded into the shoulders.
    cap=smoothstep((22-abs(w-114))/10)*smoothstep((35-abs(z-1378))/14)*smoothstep((y-6)/15)
    for _ in range(52):
        mean=np.column_stack([np.bincount(i,q[j,axis])/adjacent for axis in range(3)])
        q+=.63*cap[:,None]*(mean-q)
    for v,p in zip(bm.verts,q/SCALE):v.co=p
    bm.normal_update()
    return bm,q,dist,source

def skin_tones(bm,obj,source,dist,straps):
    # Sample the original vertex albedo only where the old strap and its
    # shadows haven't been baked into the scan. Diffuse across the removed
    # strip on the surface, so neither the arm nor the collar has a hard edge.
    im=next(n.image for n in obj.data.materials[0].node_tree.nodes if n.type=='TEX_IMAGE')
    w,h=im.size[:]
    pixels=np.empty(w*h*4,'f')
    im.pixels.foreach_get(pixels)
    uv=bm.loops.layers.uv.active
    loops=[l for f in bm.faces if f.material_index and f[source]==1 for l in f.loops]
    ids=np.array([l.vert.index for l in loops])
    coord=np.array([l[uv].uv[:] for l in loops])
    ix,iy=np.floor(coord*[w,h]).astype(int).T
    rgb=pixels.reshape(h,w,4)[iy%h,ix%w,:3]
    del pixels
    p=np.array([tuple(v.co) for v in bm.verts])*SCALE
    x,y,z=p.T
    # Do not admit any old binding colours into the interpolation.
    r=np.abs(x-5)
    dirty=((z>1193)&(r>84)&(r<137)&((y<0)|(z>1350)))|(dist<7)
    good=(rgb[:,0]>.711)&(rgb[:,1]>.515)&(rgb[:,2]>.43)&~dirty[ids]
    good|=(z[ids]<1186)|(r[ids]>148)
    ids=ids[good]
    count=np.bincount(ids,minlength=len(p))
    known=count>0
    color=np.column_stack([np.bincount(ids,channel,minlength=len(p)) for channel in rgb[good].T])
    color/=np.maximum(1,count[:,None])
    color[~known]=[.824,.665,.584]
    color=np.minimum(color,[.906,.766,.68])
    original=color.copy()
    edges=np.array([(a.index,b.index) for e in bm.edges if any(f.material_index for f in e.link_faces)
                    for a,b in (e.verts,tuple(reversed(e.verts)))])
    a,b=edges.T
    denom=np.maximum(1,np.bincount(a,minlength=len(p)))[:,None]
    for i in range(32):
        adjacent=np.column_stack([np.bincount(a,ch[b],minlength=len(p)) for ch in color.T])/denom
        color=mix(color,adjacent,(.62 if i>29 else (~known)[:,None]*.91))
    # Blend into the untouched arm maps far from the armholes.
    blend=smoothstep((z-1160)/80)*smoothstep((155-r)/15)
    color=mix(original,color,np.maximum(blend,smoothstep((22-dist)/12))[:,None])
    # Ground the ribbons with a soft contact falloff, including where
    # the front span leaves the shoulder. The effect follows the mesh.
    shadow=np.zeros(len(p))
    for strip in straps:
        tree=BVHTree.FromPolygons([tuple(v.co) for v in strip.data.vertices],
                                  [tuple(f.vertices) for f in strip.data.polygons])
        for v in bm.verts:
            i=v.index
            if z[i]<1180 or abs(r[i]-112)>36:continue
            _,_,_,d=tree.find_nearest(v.co,.016)
            if d is not None:shadow[i]=max(shadow[i],np.exp(-d*1000/3.3))
    return ((color+.055)/([.9245+.055,.7833+.055,.6892+.055]))**2.4 * (
            1-.24*shadow-.17*np.exp(-dist/3.))[:,None]

def remap(bm,bodice,shoulders,dist,source,straps):
    # UVs must follow material assignment after separating the shoulder and
    # bodice. Use clean swatches on the original atlases for the new faces.
    tints=skin_tones(bm,shoulders,source,dist,straps)
    x,y,z=(np.array([tuple(v.co) for v in bm.verts])*SCALE).T
    # The piping rolls over the original scan. Fade the old edge and
    # preserve the floral fabric below it even if the user changes its dye.
    front,h=neckline(x)
    fade=smoothstep((dist-3.)/11.)
    fade=np.minimum(fade,1.-smoothstep((y-front+62)/26.)*smoothstep((z-h+17.)/9.))
    fade=np.minimum(fade,1.-smoothstep((z-1194.)/12.)*smoothstep((-y-30.)/26.))
    layers=bm.loops.layers.float_color
    layer=layers.new('Seam blend')
    uv=bm.loops.layers.uv.active
    source=bm.faces.layers.int['source']
    for f in bm.faces:
        k=f.material_index
        x,y,z=np.array(f.calc_center_median())*SCALE
        r=abs(x-5)
        d=min(dist[v.index] for v in f.verts)
        redo=f[source]!=k
        if k:
            redo|=z>1090 or d<16
            patch=(.099609375,.158203125)
        else:
            redo|=all(fade[v.index]<.12 for v in f.verts)
            patch=(.3515625,.2265625)
        for l in f.loops:
            if k:l[layer]=(*tints[l.vert.index],1.) if redo else (1.,1.,1.,1.)
            else:
                gain=fade[l.vert.index]**2
                l[layer]=(gain,gain,gain,1.)
            if redo:l[uv].uv=patch
        f.smooth=True
    bm.faces.layers.int.remove(source)
    for code,obj in enumerate((bodice,shoulders)):
        m=bm.copy()
        bmesh.ops.delete(m,geom=[f for f in m.faces if f.material_index!=code],context='FACES')
        for f in m.faces:f.material_index=0
        bmesh.ops.triangulate(m,faces=[f for f in m.faces if len(f.verts)>3])
        m.normal_update()
        m.to_mesh(obj.data)
        m.free()
        obj.data.update()
        obj.data.color_attributes.active_color=obj.data.color_attributes['Seam blend']
        obj.data.color_attributes.render_color_index=0

def soften_islands(obj):
    # Several UV islands on the *front* of the scan have mismatched motifs.
    # Resample only the triangles near those seams onto the same vertices
    # on both sides. Leave the rest of the garment and its maps untouched.
    bm=bmesh.new()
    bm.from_mesh(obj.data)
    uv=bm.loops.layers.uv.active
    tint=bm.loops.layers.float_color['Seam blend']
    mask=bm.faces.layers.int.new('Repair')
    def mismatch(e):
        if not e.is_manifold:return False
        a,b=e.link_loops
        x,y,z=np.array(e.verts[0].co+e.verts[1].co)*.5*SCALE
        if not (1248<z<1278 and y>105 and 12<abs(x-4.5)<107):return False
        return (a[uv].uv-b.link_loop_next[uv].uv).length>.005
    near={f for e in bm.edges if mismatch(e) for f in e.link_faces}
    near.update({f for face in near for v in face.verts for f in v.link_faces})
    near={f for f in near if all(l[tint][0]>.98 for l in f.loops)}
    for f in near:f[mask]=1
    edges=[e for e in {e for f in near for e in f.edges} if e.calc_length()>.00045]
    bmesh.ops.subdivide_edges(bm,edges=edges,cuts=4,use_grid_fill=True)
    bmesh.ops.triangulate(bm,faces=[f for f in bm.faces if len(f.verts)>3])
    bm.verts.index_update()
    bm.normal_update()
    uv=bm.loops.layers.uv.active
    tint=bm.loops.layers.float_color['Seam blend']
    corners=[l for f in bm.faces if f[mask] for l in f.loops]
    ids=np.asarray([l.vert.index for l in corners])
    im=next(n.image for n in obj.data.materials[0].node_tree.nodes if n.type=='TEX_IMAGE')
    w,h=im.size[:]
    pixels=np.empty(w*h*4,'f')
    im.pixels.foreach_get(pixels)
    pixels=pixels.reshape(h,w,4)[:,:,:3]
    xy=np.array([l[uv].uv[:] for l in corners])*[w,h]-.5
    ix,iy=np.floor(xy).astype(int).T
    dx,dy=(xy-np.floor(xy)).T
    c0=mix(pixels[iy%h,ix%w],pixels[iy%h,(ix+1)%w],dx[:,None])
    c1=mix(pixels[(iy+1)%h,ix%w],pixels[(iy+1)%h,(ix+1)%w],dx[:,None])
    samples=mix(c0,c1,dy[:,None])
    count=len(bm.verts)
    color=np.column_stack([np.bincount(ids,ch,minlength=count) for ch in samples.T])
    color/=np.maximum(1.,np.bincount(ids,minlength=count)[:,None])
    # Diffuse the colour discontinuity over a few millimetres only.
    seed={v for e in bm.edges if mismatch(e) for v in e.verts}
    dist=np.full(count,100.)
    dist[[v.index for v in seed]]=0.
    edges=np.array([(l.vert.index,l.link_loop_next.vert.index) for l in corners])
    a,b=edges.T
    co=np.array([tuple(v.co) for v in bm.verts])*1000
    lengths=np.linalg.norm(co[a]-co[b],axis=1)
    denom=np.maximum(1.,np.bincount(a,minlength=count))[:,None]
    for _ in range(8):np.minimum.at(dist,a,dist[b]+lengths)
    strength=smoothstep((4.-dist)/3.5)
    for _ in range(4):
        avg=np.column_stack([np.bincount(a,ch[b],minlength=count) for ch in color.T])/denom
        color=mix(color,avg,strength[:,None]*.72)
    # The reference swatch is from the same image and is bright enough to
    # encode all three channels of the dark fabric as vertex multipliers.
    gain=np.clip(((color+.055)/np.array([1.0239,.8846,.7548]))**2.4,0.,1.)
    for l in corners:
        l[uv].uv=(.8154296875,.4365234375)
        l[tint]=(*gain[l.vert.index],1.)
    print('Aligned',len(seed),'seam samples on',len(corners)//3,'triangles')
    bm.faces.layers.int.remove(mask)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    obj.data.color_attributes.render_color_index=0

def soften(x,sig):
    n=int(np.ceil(3*sig))
    kernel=np.exp(-.5*(np.arange(-n,n+1)/sig)**2)
    return np.apply_along_axis(lambda row:np.convolve(np.pad(row,n,mode='reflect',reflect_type='odd'),
                              kernel/kernel.sum(),mode='valid'),0,x)

def binding(name,collection,sections,tone=(.011,.009,.012),roughness=.58):
    # Sweep a closed cross-section with rounded welts. Give each ribbon its
    # own editable mesh so it remains separate in the garment-only export.
    pieces=sections if isinstance(sections,list) else [sections]
    geo=[]
    colors=[]
    faces=[]
    offset=0
    for points,gains in pieces:
        m,n=points.shape[:2]
        for row in range(m-1):
            for j in range(n):
                a=offset+row*n+j
                b=offset+row*n+(j+1)%n
                faces.append((a,b,b+n,a+n))
        faces.extend([tuple(reversed(range(offset,offset+n))),tuple(range(offset+n*(m-1),offset+n*m))])
        geo.append(points.reshape(-1,3))
        colors.append(np.broadcast_to(gains,(m,n)).ravel())
        offset+=n*m
    points=np.concatenate(geo)
    gains=np.concatenate(colors)
    geom=bpy.data.meshes.new('Geo_Dress_'+name)
    geom.from_pydata((points.reshape(-1,3)/SCALE).tolist(),[],faces)
    geom.update()
    bm=bmesh.new()
    bm.from_mesh(geom)
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces[:])
    for f in bm.faces:f.smooth=True
    bm.to_mesh(geom)
    bm.free()
    color=geom.color_attributes.new(name='Binding',type='FLOAT_COLOR',domain='POINT')
    color.data.foreach_set('color',np.column_stack([gains]*3+[np.ones(len(points))]).astype('f').ravel())
    geom.color_attributes.active_color=color
    mat=bpy.data.materials.new('MAT_Dress_'+name)
    mat.use_nodes=True
    mat.use_backface_culling=False
    shader=next(n for n in mat.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    shader.inputs['Base Color'].default_value=(*tone,1.)
    shader.inputs['Roughness'].default_value=roughness
    shader.inputs['Specular IOR Level'].default_value=.24
    mat.diffuse_color=(*tone,1.)
    geom.materials.append(mat)
    obj=bpy.data.objects.new('SM_Dress_'+name,geom)
    collection.objects.link(obj)
    return obj

def strap(tree,side):
    # Fit a continuous strip from the back seam to the front attachment.
    # The middle is supported by the curved shoulder. The front free span
    # follows the tangent from the shoulder to the bodice under tension.
    angles=np.arange(-161,21,dtype=float)
    rad=np.deg2rad(angles)
    rays=np.column_stack([np.zeros(len(rad)),np.sin(rad),np.cos(rad)])
    width=soften(np.interp(angles,[-161,-155,-149,-140,-125,-100,-70,-20,20],
                           [97,101,104,108,111.5,115,117,117,116]),4.)
    cols=[]
    for dx in [-4.5,0,4.5]:
        origin=np.column_stack([5+side*(width+dx),np.full(len(rad),-9),np.full(len(rad),1322)])
        rho=[]
        for o,n in zip(origin,rays):
            hit=tree.ray_cast((o+180*n)/SCALE,-n*np.sign(SCALE),.18)
            assert hit[0] is not None
            rho.append(180-1000*hit[3])
        cols.append(origin+np.array(rho)[:,None]*rays)
    # Smooth the normals along both edges, keeping the fold tight over
    # the shoulder. Continue the same tangent to the seam at the front.
    center=soften(cols[1],2.1)
    direction=soften((cols[2]-cols[0])/9.,3.5)
    z=np.arange(1389.,1300.,-1)
    x=5+side*(106+(z-1300)*.113)
    y=(101.7 if side<0 else 99.3)-(z-1300)*(.859 if side<0 else .849)
    dy=-.23-.56*smoothstep((1390-z)/88.)
    center=soften(np.vstack([center,np.column_stack([x,y,z])]),2.6)
    direction=soften(np.vstack([direction,np.column_stack([np.full(len(z),side),dy,z*0])]),4.)
    tangent=normals(np.gradient(center,axis=0))
    normal=normals(np.cross(direction,tangent))*side
    across=normals(np.cross(tangent,normal))*side
    # Sink just the two ends into the seam. No transparent polygons.
    ends=smoothstep(np.arange(len(tangent))/3.4)*smoothstep(np.arange(len(tangent))[::-1]/12.)
    crown=.42*smoothstep((center[:,2]-1382.)/18.)
    center+=normal*(.99+crown-2.8*(1.-ends))[:,None]
    section=[(-4.65,-.3,.6),(-4.65,.17,.76),(-4.53,.51,.95),(-4.28,.69,1.29),
             (-4.04,.68,1.13),(-3.82,.49,.76),(-3.54,.54,.93),(0,.63,1.05),
             (3.54,.54,.93),(3.82,.49,.76),(4.04,.68,1.13),(4.28,.69,1.29),
             (4.53,.51,.95),(4.65,.17,.76),(4.65,-.3,.6),(4.48,-.55,.6),
             (4.1,-.61,.63),(0,-.65,.7),(-4.1,-.61,.63),(-4.48,-.55,.6)]
    u,v,gain=np.array(section).T
    points=center[:,None,:]+across[:,None,:]*u[None,:,None]+normal[:,None,:]*v[None,:,None]
    return points,gain

def neckline(x):
    # Fair curves in the source garment's coordinates. The original neckline
    # rises from the centre to the tops of the cups and rolls behind the tape.
    r=np.abs(x-4.5)
    u=np.minimum(1,(np.hypot(r,5)-5)/96.)
    h=1272.+43.3*u*(2-u)-.066*np.maximum(r-105.,0)**2
    base=np.arange(-140.,141.)
    fy=soften(np.interp(abs(base),[0,9,18,36,52,62,74,88,98,108,114,130],
                          [127,126,123,122,122.5,118,107,96,93,87,81,67]),4.)
    forward=np.interp(r,base,fy)-.91*np.tanh(.09*(x-4.5))*smoothstep((r-85)/20)
    return forward,h

def press_edge(bm,q,dist):
    # Recede the scan behind the new binding. Keep the fitted seam shared
    # with the shoulder insert and stop well before the opposite surface.
    x,y,z=q.T
    r=np.abs(x-4.5)
    front,h=neckline(x)
    is_cloth=np.array([any(f.material_index==0 for f in v.link_faces) for v in bm.verts])
    weight=smoothstep((119-r)/10)*smoothstep((y-front+28)/15)
    weight*=np.where(is_cloth,1.,smoothstep((11-dist)/10))
    # Soft limits leave room for one even, continuous row of scallops.
    delta=z-h
    new_z=z-1.3*np.logaddexp(0.,(delta+2.65)/1.3)
    bound=front-.65+np.minimum(8.,.53*np.maximum(0,h-2.65-new_z))
    new_y=y-1.3*np.logaddexp(0.,(y-bound)/1.3)
    q[:,1]=mix(y,new_y,weight*smoothstep((delta+17)/12))
    q[:,2]=mix(z,new_z,weight)
    for v,p in zip(bm.verts,q/SCALE):v.co=p
    bm.normal_update()

def lace_band():
    # Folded bias binding along the neckline. Sink the ends into the straps.
    x=np.linspace(-103.5,112.5,221)
    y,h=neckline(x)
    end=smoothstep((abs(x-4.5)-101.)/7.)
    y-=3.8*end
    h-=2.*end
    rim=[(-4,-8,.58),(-4.6,-3,.72),(-3.,-.78,.89),(-1.8,-.12,1.),(-1.08,.05,1.),
         (-.32,-.06,.97),(.08,-.38,1.),(.37,-.88,.84),(.26,-1.18,.62),(.55,-1.52,.94),
         (1.53,-3.16,.92),(1.66,-3.72,.75),(2.06,-4.,1.),(2.08,-4.38,.72),(1.85,-4.8,.74),
         (.9,-5.64,.63),(-1.6,-8,.52)]
    dy,dz,g=np.array(rim).T
    band=np.stack([np.broadcast_to(x[:,None],(len(x),len(g))),y[:,None]+dy,h[:,None]+dz],axis=-1)
    yield band,g
    # Two interlaced rows of fine cord. Sample in length along the three-
    # dimensional neckline to keep stitch sizes even on the curved sides.
    grid=np.linspace(-96.,105.,401)
    path=np.column_stack([grid,*neckline(grid)])
    arc=np.r_[0,np.cumsum(np.linalg.norm(np.diff(path,axis=0),axis=1))]
    loops=24
    def thread(s,t,depth,rad,shade):
        xx=np.interp(s,arc/arc[-1],grid)
        y,z=neckline(xx)
        center=np.column_stack([xx,y-1.4-.38*t+depth,z+t])
        tangent=normals(np.gradient(center,axis=0))
        normal=normals(np.cross(tangent,[0.,1.,.35]))
        frame=normals(np.cross(normal,tangent))
        phi=np.arange(6)*pi/3.
        pts=center[:,None,:]+rad*(normal[:,None,:]*np.cos(phi)[None,:,None]+frame[:,None,:]*np.sin(phi)[None,:,None])
        return pts,shade*(.92+.08*np.cos(phi))
    s=np.linspace(0.,1.,loops*22+1)
    u=pi*s*loops
    height=4.25*np.sqrt(np.sin(u)**2+.013)-.48
    yield thread(s,height,.02*np.sin(2*u),.535,1.)
    yield thread(s,.69*height-.28,.14*np.cos(2*u),.34,.88)
    yield thread(s,1.56*np.sin(2*u)**2-.22,.2*np.cos(4*u),.315,.97)
    yield thread(s,1.94*np.sin(u)**6-.09,.14*np.sin(4*u),.38,.94)

def repair_upper(garments):
    bodice,shoulders=[bpy.data.objects['SM_Dress_'+code] for code in ('03','13')]
    bm,q,dist,source=unpick(bodice,shoulders)
    press_edge(bm,q,dist)
    tree=BVHTree.FromBMesh(bm)
    binding('Trim',garments,list(lace_band()),tone=(.014,.0095,.014))
    straps=[binding('Strap_'+label,garments,strap(tree,side)) for side,label in [(-1,'R'),(1,'L')]]
    remap(bm,bodice,shoulders,dist,source,straps)
    bm.free()
    soften_islands(bodice)

