"""Close the two underarms of the fitted 02 sweater without replacing its visible scan.

Work in centimetres (+Y up, +Z front). A side panel is sewn directly to the
existing, irregular armhole border. The collar, cuffs and tuck remain open.
"""
import bmesh
import numpy as np

# Rectangles of uninterrupted knit sampled from each original atlas.
# Only the repaired panels and their narrow seam margins use new UVs.
SWATCH = {1:(.48877,.74854), 4:(.48877,.33838), 5:(.22900,.53662)}

def position(v):
    return np.array((v.co.x, v.co.z, -v.co.y))*100.

def boundaries(bm):
    left={e for e in bm.edges if e.is_boundary}
    while left:
        e=left.pop()
        chain=list(e.verts)
        while chain[-1]!=chain[0]:
            v=chain[-1]
            e,=[x for x in v.link_edges if x in left]
            left.remove(e)
            chain.append(e.other_vert(v))
        yield chain[:-1]

def param(points):
    # Match the two sides by height up to the armpit, then by distance
    # around the curved shoulder. Retain a strictly increasing coordinate
    # even on folded sections where the edge briefly runs downwards.
    arc=np.r_[0.,np.cumsum(np.linalg.norm(np.diff(points,axis=0),axis=1))]
    turn=np.argmax(points[:,1]>=119.7)
    assert 1<turn<len(points)-1
    h=np.maximum.accumulate(points[:turn+1,1]-points[0,1])
    lower=.69*h/h[-1]+.31*arc[:turn+1]/arc[turn]
    upper=(arc[turn+1:]-arc[turn])/(arc[-1]-arc[turn])
    return np.r_[lower*.725,.725+upper*.275]

def sew(bm,chain,code):
    # Front and back of the missing cloth meet at the two poles of the scan gap.
    pts=np.array([position(v) for v in chain])
    sign=np.sign(pts[0,0])
    start=int(np.argmin(pts[:,1]))
    chain=chain[start:]+chain[:start]
    if position(chain[20])[2]<position(chain[-20])[2]:
        chain=chain[:1]+chain[:0:-1]
    stop=int(np.argmax([sign*v.co.x for v in chain]))
    front,back=chain[:stop+1],[chain[0]]+chain[:stop-1:-1]
    a,b=[np.array([position(v) for v in half]) for half in (front,back)]
    tf,tb=param(a),param(b)
    inner=code!=1
    uv=bm.loops.layers.uv.active
    ref=bm.edges.get((chain[0],chain[1])).link_loops[0]
    reverse=ref.vert==chain[0]
    stitch=[]
    def tri(v0,v1,v2):
        if v0==v1 or v1==v2 or v2==v0:return
        f=bm.faces.new((v2,v1,v0) if reverse else (v0,v1,v2))
        f.smooth=True
        stitch.append(f)
    def bridge(left,lt,right,rt):
        # Zipper between rows of different lengths. Only the endpoints
        # may be shared. Every old border edge gets exactly one new face.
        i=j=0
        while i+1<len(left) or j+1<len(right):
            if j+1==len(right) or (i+1<len(left) and lt[i+1]<=rt[j+1]):
                tri(left[i],left[i+1],right[j])
                i+=1
            else:
                tri(left[i],right[j+1],right[j])
                j+=1

    def sample(points,t,s):
        return np.array([np.interp(s,t,k) for k in points.T])
    rows=[]
    new=[]
    for t in np.linspace(0,1,68 if inner else 90)[1:-1]:
        p,q=sample(a,tf,t),sample(b,tb,t)
        span=np.linalg.norm(q-p)
        if span<.24:continue
        n=max(2,round(span/.355))
        u=np.arange(1,n)/n
        v=p+(q-p)*u[:,None]
        # A gently arched cross-section rolls over into the sleeve head.
        # The inner sleeve curves towards the body and the bodice outwards.
        turn=np.clip((t-.68)/.22,0,1)
        turn=turn*turn*(3.-2.*turn)
        amount=min(1.47,span*span/(55 if inner else 84))
        bow=amount*4.*u*(1.-u)
        v[:,0]+=sign*(-1 if inner else 1)*bow*(1.-turn)
        v[:,1]+=(-.25 if not inner else .25)*bow*turn
        v[:,0]+=.042*sign*np.sin(v[:,1]*1.34+u*4)*np.sin(np.pi*u)**2
        vs=[bm.verts.new((x*.01,-z*.01,y*.01)) for x,y,z in v]
        new.extend(vs)
        rows.append((t,vs,u))
    # The next row is the leading chain of each crosswise strip.
    for (_,prev,pe),(_,nxt,ne) in zip(rows,rows[1:]):
        bridge(nxt,ne,prev,pe)
    t=[row[0] for row in rows]
    f=[row[1][0] for row in rows]
    r=[row[1][-1] for row in rows]
    bridge(front,tf,f,t)
    bridge(r,t,back,tb)
    # Close the end fans if the first or last interior row has multiple points.
    for u,v in zip(rows[0][1],rows[0][1][1:]):tri(front[0],u,v)
    for u,v in zip(rows[-1][1],rows[-1][1][1:]):tri(front[-1],v,u)
    for e in (bm.edges.get((a,b)) for a,b in zip(chain,chain[1:]+chain[:1])):
        assert e.is_manifold and e.is_contiguous,'Twisted seam'
    # Relax the narrow strip bordering the scan, retaining the adjacent folds.
    rim=set(chain)
    first={e.other_vert(v) for v in rim for e in v.link_edges}-rim-set(new)
    band=first|rim|set(new)
    influence=[v for v in band if not v.is_boundary]
    for _ in range(8):
        bmesh.ops.smooth_vert(bm,verts=influence,factor=.48,use_axis_x=True,use_axis_y=True,use_axis_z=True)
    # Project the repair onto an undamaged area of the same knitted yarn.
    # Tile with a mirrored repeat to keep the stitch size close to the scan.
    cx,cy=SWATCH[code]
    def mirror(t):return 1.-abs((t+1.)%4.-2.)
    # The scan also contains a short band of dark pixels from the old
    # opening. Carry the same weave across the seam into the adjacent fabric.
    overlap=set(rim)
    for _ in range(1 if inner else 2):
        overlap.update({e.other_vert(v) for v in overlap for e in v.link_edges})
    surface=set(stitch)|{f for v in overlap for f in v.link_faces if all(pt.co.z<(1.16 if inner else 1.197) for pt in f.verts)}
    for f in surface:
        for corner in f.loops:
            x,y,z=position(corner.vert)
            corner[uv].uv=(cx+.014*mirror((z+.36*sign*x)*.54),cy+.014*mirror((y+.28*sign*x)*.5))
    print('Sewn:',code,int(sign),len(chain),'border vertices,',len(stitch),'triangles')

    return surface

def match_yarn(bm,material,panel):
    # Use per-corner gains to continue the scan's soft colour variation
    # through the new cloth. Preserve the source image and the other UVs.
    tex=next(n.image for n in material.node_tree.nodes if n.type=='TEX_IMAGE')
    w,h=tex.size
    pixels=np.empty(w*h*4,'f')
    tex.pixels.foreach_get(pixels)
    rgb=pixels.reshape(h,w,4)[:,:,:3]
    uv=bm.loops.layers.uv.active
    def sample(c):
        u,v=c[uv].uv
        return rgb[int(v*h)%h,int(u*w)%w]
    verts=list({p for f in panel for p in f.verts})
    index={v:i for i,v in enumerate(verts)}
    # Solve a harmonic colour field with the original knit as boundary.
    edges=np.array([(index[v],index[e.other_vert(v)]) for v in verts for e in v.link_edges if e.other_vert(v) in index])
    row,col=edges.T
    coord=np.array([position(v) for v in verts])
    length=np.linalg.norm(coord[row]-coord[col],axis=1)
    weights=1./np.maximum(.14,length)
    weights/=np.bincount(row,weights)[row]
    border=[]
    target=[]
    for i,v in enumerate(verts):
        samples=[sample(l) for l in v.link_loops if l.face not in panel]
        if samples:
            border.append(i)
            target.append(np.median(samples,axis=0))
    seed=np.median(target,axis=0)
    target=np.clip(target,seed-.075,seed+.051)
    colours=np.tile(seed,(len(verts),1))
    colours[border]=target
    for _ in range(86):
        for k in range(3):
            colours[:,k]=np.bincount(row,weights*colours[col,k])
        colours[border]=target
    # Colours read from this scan's byte atlas are sRGB. Vertex tints
    # multiply the material after texture decoding, in linear light.
    yarn=np.mean([sample(f.loops[0]) for f in panel],axis=0)
    factor=np.clip(((colours+.055)/(yarn+.055))**2.4,.63,1.)
    tint=bm.loops.layers.float_color.new('Color')
    for f in bm.faces:
        for l in f.loops:
            l[tint]=(*factor[index[l.vert]],1.) if f in panel else (1.,1.,1.,1.)

def mend(m,code):
    if code not in SWATCH:return
    bm=bmesh.new()
    bm.from_mesh(m)
    loops=list(boundaries(bm))
    repair=[c for c in loops if min(v.co.z for v in c)<1.10 and max(v.co.z for v in c)>1.18]
    assert len(repair)==(2 if code==1 else 1)
    panel=set()
    for c in repair:panel.update(sew(bm,c,code))
    match_yarn(bm,m.materials[0],panel)
    assert not any(v.is_boundary and 1.026<v.co.z<1.346 for v in bm.verts)
    assert not any(len(e.link_faces)>2 for e in bm.edges)
    bm.normal_update()
    bm.to_mesh(m)
    bm.free()
    m.color_attributes.active_color=m.color_attributes['Color']
    # glTF and Blender use the render layer, which is separate from
    # the selected attribute in edit mode.
    m.color_attributes.render_color_index=m.color_attributes.find('Color')
    tree=m.materials[0].node_tree
    bsdf=next(n for n in tree.nodes if n.type=='BSDF_PRINCIPLED')
    tex=next(n for n in tree.nodes if n.type=='TEX_IMAGE')
    gain=tree.nodes.new('ShaderNodeVertexColor')
    gain.layer_name='Color'
    gain.label='Side seam tint'
    mix=tree.nodes.new('ShaderNodeMixRGB')
    mix.blend_type='MULTIPLY'
    mix.inputs[0].default_value=1.
    mix.location=(bsdf.location.x-260,bsdf.location.y+50)
    tex.location=(mix.location.x-370,mix.location.y+90)
    gain.location=(tex.location.x,tex.location.y-325)
    tree.links.new(tex.outputs['Color'],mix.inputs[1])
    tree.links.new(gain.outputs['Color'],mix.inputs[2])
    tree.links.new(mix.outputs[0],bsdf.inputs['Base Color'])
    m.update()

