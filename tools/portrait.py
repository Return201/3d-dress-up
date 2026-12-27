"""Localized repairs to the shared 01 head. Blender coordinates, millimetres."""
import math
import bpy, bmesh
import numpy as np

def smooth(a,b,x):
    t=np.clip((x-a)/(b-a),0,1)
    return t*t*(3.-2.*t)

def curve(knots,x):
    # Cubic interpolation through the measured forehead/cheek sections.
    k=np.array(knots)
    u=np.clip(x,0,len(k)-1)
    i=u.astype(int)
    t=u-i
    a,b,c,d=[k[np.clip(i+j,0,len(k)-1)] for j in [-1,0,1,2]]
    return b+.5*t*(c-a+t*(2*a-5*b+4*c-d+t*(3*(b-c)+d-a)))

# Horizontal scans of the face on both sides of the eyelids, at 3mm pitch.
sections={
-1:([92.3,88.8,86.5,85.3,84.7,84.2,83.6,82.9,81.7,80.2,78.6,76.5,73.6,69.8,64.7,58.5,52.],
    [88.2,85.4,83.4,82.5,82.5,82.9,83,82.4,81.4,80.,78.1,75.6,71.9,67.8,63.,56.3,50.],
    [93.5,92.4,90.8,89.4,88.2,87.6,87.2,86.7,85.9,84.8,83.3,81.3,78.4,74.6,68.2,60.,53.]),
 1:([95.7,92.8,90.1,88.3,87.4,87.2,87.1,86.8,86.3,85.6,84.8,83.8,82.2,80.,77.4,74.1,70.],
    [91.6,88.9,86.9,85.8,85.5,85.7,86.2,86.5,86.4,85.6,84.4,82.8,80.9,78.4,75.7,72.7,69.],
    [95.2,94.5,93.5,92.3,91.3,90.5,90.3,90.2,90.2,89.8,88.9,87.7,85.8,83.4,80.2,76.,72.])}

def orbit(side,x,z):
    low,mid,high=[curve(row,(x-9)/3) for row in sections[side]]
    t=(z-1571.5)/11.5
    d=mid+.5*t*(high-low+t*(low+high-2*mid))
    u=(x-(30 if side>0 else 28))/14.
    corner=1570.+1.52*u
    arc=np.maximum(0,1.-u*u)
    upper=corner+6.27*arc
    lower=corner-1.93*arc
    lid=1.-smooth(.69,1.16,abs(u))
    def bell(a,width):
        return np.exp(-(a/width)**2)
    # Continuous cornea, lower roll and a shallow crease above the upper lid.
    d+=1.74*bell(u,.78)*bell(z-1572.,6.3)
    d+=lid*(.47*bell(z-upper-1.25,1.67)-.18*bell(z-upper-4.1,1.18)
              +.38*bell(z-lower+1.12,1.6)-.16*bell(z-lower+4.3,2.1))
    return d


def texels(image):
    w,h=image.size
    pixels=np.empty(w*h*4,'f')
    image.pixels.foreach_get(pixels)
    return pixels.reshape(h,w,4)

def from_uv(tex,uv):
    h,w,c=tex.shape
    coord=uv*[w,h]-.5
    xy=np.clip(np.floor(coord).astype(int),0,[w-2,h-2])
    x,y=xy.T
    fx,fy=np.clip((coord-xy).T,0.,1.)[:,:,None]
    return (tex[y,x]*(1-fx)+tex[y,x+1]*fx)*(1-fy)+(tex[y+1,x]*(1-fx)+tex[y+1,x+1]*fx)*fy


def skin_finish(bm,uv,albedo):
    # Fit clean skin to the vertices that touched the former metal, the
    # painted flyaways beside the ears and the old drop's reflection.
    bm.verts.index_update()
    P=np.array([v.co[:] for v in bm.verts])*1000
    x,y,z=P.T
    side=np.maximum(smooth(24,38,abs(x)),smooth(4,17,y)*smooth(7,18,abs(x)))
    ear=smooth(40,61,abs(x))*smooth(-24,-6,y)*smooth(1531,1545,z)
    lobe=smooth(1485,1498,z)*smooth(1565,1550,z)*smooth(-31,-16,y)*smooth(43,28,y)
    streak=smooth(-84,-73,y)*smooth(-22,-38,y)*smooth(1517,1524,z)*smooth(1558,1542,z)
    streak*=smooth(12.,4.,abs(z-(1528.-.64*(y+45.))))
    cheek=smooth(1531,1544,z)*smooth(1564,1555,z)*smooth(-53,-70,y)*smooth(39,50,abs(x))
    weight=np.maximum.reduce([lobe*side,streak*side,cheek])
    tint=np.tile([.748,.603,.506],(len(P),1))
    tint+=ear[:,None]*[.009,-.038,-.015]
    tint+=smooth(1.,-5.,x)[:,None]*[.018,.01,-.002]
    h,w=albedo.shape[:2]
    coverage=np.zeros((h,w))
    color=np.zeros_like(albedo[:,:,:3])
    for f in bm.faces:
        idx=[v.index for v in f.verts]
        if np.max(weight[idx])<.006:continue
        t=np.array([l[uv].uv[:] for l in f.loops])*[w,h]-.5
        a,b,c=t
        m,n=b-a,c-a
        det=m[0]*n[1]-m[1]*n[0]
        if abs(det)<1e-6:continue
        x0,y0=np.maximum(0,np.floor(t.min(axis=0)-2).astype(int))
        x1,y1=np.minimum([w,h],np.ceil(t.max(axis=0)+3).astype(int))
        X=np.arange(x0,x1)-a[0]
        Y=np.arange(y0,y1)[:,None]-a[1]
        B=(X*n[1]-Y*n[0])/det
        C=(m[0]*Y-m[1]*X)/det
        A=1.-B-C
        uvw=np.stack([A,B,C],axis=-1)
        # Dilation extends only into the island's border texels.
        q=uvw.clip(0,1)
        q/=q.sum(axis=-1,keepdims=True)
        dist=np.linalg.norm((uvw-q)@t,axis=-1)
        s=smooth(1.95,.62,dist)*(q@weight[idx])
        patch=coverage[y0:y1,x0:x1]
        keep=s>patch
        color[y0:y1,x0:x1][keep]=q[keep]@tint[idx]
        patch[keep]=s[keep]
    c=albedo[:,:,:3]
    deviation=np.linalg.norm(c-color,axis=-1)
    blend=coverage*(.38+.62*smooth(.012,.051,deviation))
    c+=(color-c)*blend[:,:,None]

def relax_axes(a,edges,mask,dims,steps):
    arc=np.concatenate([edges,edges[:,::-1]])
    i,j=arc[mask[arc[:,0]]].T
    n=np.bincount(i,minlength=len(a))
    move=np.where(mask & (n>0))[0]
    for _ in range(steps):
        for dim in dims:
            axis=a[:,dim]
            delta=np.bincount(i,axis[j],minlength=len(a))[move]/n[move]-axis[move]
            axis[move]+=.73*delta

def seal_temple(bm):
    # 01 originally shared a boundary between the face and a strand of hair.
    # After tapering the separate strand the cheek needs its own continuous
    # surface. Close this loop only, retaining the original neck and scalp.
    outline=[e for e in bm.edges if e.is_boundary and
             all(.057<v.co.x<.062 and -.070<v.co.y<-.059 and 1.533<v.co.z<1.544 for v in e.verts)]
    assert len(outline)>12
    uv=bm.loops.layers.uv.active
    ref=min(bm.verts,key=lambda v:(v.co.x-.059)**2+(v.co.y+.049)**2+(v.co.z-1.534)**2)
    skin=ref.link_loops[0][uv].uv.copy()
    fill=bmesh.ops.holes_fill(bm,edges=outline,sides=0)['faces']
    assert fill and all(e.is_manifold for e in outline)
    for f in fill:
        f.smooth=True
        for loop in f.loops:loop[uv].uv=skin
    bmesh.ops.triangulate(bm,faces=fill)
    bm.normal_update()

def clean_cheek(vertices,edges):
    # The cheek contained a small folded ribbon directly underneath the
    # actual temple lock. Recover the cheek from a local least-squares fit.
    x,y,z=vertices.T
    def basis(a,b):
        return np.array([np.ones_like(a),a,b,a*b,a*a,b*b,a**3,a*a*b,a*b*b,b**3]).T
    inside=(x>43)&(y>-75)&(y<-31)&(z>1516)&(z<1551)
    def distance():
        return abs(z-(1527.8-.64*(y+45.)+.012*(y+45.)**2))
    healthy=inside&((distance()>4.6)|(y<-70)|(y>-40))
    def design():
        return basis((y+55)*.05,(z-1534)*.05)
    M=design()[healthy]
    coeff=np.linalg.lstsq(M,x[healthy],rcond=None)[0]
    active=inside&(((y+56)/17.)**2+((z-1535)/14.5)**2<1.)
    relax_axes(vertices,edges,active,(1,2),620)
    radius=np.hypot((y+56)/17.,(z-1535)/14.5)
    w=smooth(1.11,.76,radius)*inside
    x+=w*(design()@coeff-x)

def orbit_finish(patch,side,x0,z0,d):
    # The narrow discontinuities at the outline of the scanned upper lid
    # should not become a second lash line on the continuous new surface.
    h,w=patch.shape[:2]
    x=(x0+(np.arange(w)+.5)/10)[None,:]
    z=(z0+(np.arange(h)+.5)/10)[:,None]
    u=(x*side-(30. if side>0 else 28.))/14
    rim=1570.+1.52*u+6.27*np.maximum(0,1-u*u)
    jump=np.maximum(abs(np.diff(d,axis=0,prepend=0)),abs(np.diff(d,axis=1,prepend=0)))
    defect=smooth(.9,2.8,jump)*smooth(3.9,2.4,abs(z-rim-3.45))
    defect*=smooth(1.6,1.25,abs(u))
    if side>0:
        defect=np.maximum(defect,np.exp(-((x-50.)/1.2)**2-((z-1573.3)/1.18)**2))
    mask=defect>.02
    rgb=patch[:,:,:3]
    samples=np.nonzero(mask)
    if len(samples[0]):
        j,i=samples
        j=np.clip(j,6,h-7);i=np.clip(i,6,w-7)
        around=np.median([rgb[j+a,i+b] for a,b in [(-6,0),(6,0),(0,-6),(0,6),(-4,-5),(4,5)]],axis=0)
        rgb[j,i]+=(around-rgb[j,i])*defect[j,i,None]
    # Preserve the photographed line and iris. Balance the much dimmer
    # reflection in the opposite eye with a second softbox catchlight.
    xiris=-28.4 if side<0 else 29.55
    ziris=1572.4
    r=np.hypot(x-xiris,z-ziris)
    mask=smooth(15.,9.,r)*smooth(7.2,4.7,abs(z-ziris))
    blur=sum(np.roll(rgb,j,axis=i) for j in (-4,4) for i in (0,1))*.25
    rgb[:]=np.clip(rgb+.38*(rgb-blur)*mask[:,:,None],0,1)
    if side<0:
        glint=.51*np.exp(-((x-xiris-.74)/.79)**2-((z-ziris-1.13)/.49)**2)
        glint+=.26*np.exp(-((x-xiris+1.42)/.43)**2-((z-ziris-1.45)/.41)**2)
        rgb+=glint[:,:,None]*[1.,.98,.941]

def project_orbit(source,bm,tri,xyz,uv,side):
    # Bake the unoccluded surface only. Undercuts in the scan have their
    # own UV islands and must not be stretched across the repaired lids.
    x0=(1 if side>0 else -62)
    z0=1545
    h,w=512,640
    k=10
    coords=(xyz[:,[0,2]]-[x0,z0])*k-.5
    height=-xyz[:,1]
    result=np.zeros((h,w,4),'f')
    depth=np.zeros((h,w),'f')
    front=(height[tri].min(axis=1)>20)
    bbox=coords[tri]
    selected=front & (bbox.max(axis=1)>[0,0]).all(axis=1) & (bbox.min(axis=1)<[w,h]).all(axis=1)
    for index in np.where(selected)[0]:
        face=bm.faces[index]
        a,b,c=coords[tri[index]]
        x1,y1=np.clip(np.floor(np.minimum(a,np.minimum(b,c))).astype(int),[0,0],[w,h])
        x2,y2=np.clip(np.ceil(np.maximum(a,np.maximum(b,c))).astype(int)+1,[0,0],[w,h])
        if x1>=x2 or y1>=y2:continue
        m=b-a
        n=c-a
        det=m[0]*n[1]-m[1]*n[0]
        if det<1e-6:continue
        x=np.arange(x1,x2)-a[0]
        y=np.arange(y1,y2)[:,None]-a[1]
        l=(x*n[1]-y*n[0])/det
        r=(m[0]*y-m[1]*x)/det
        d=height[tri[index]]
        z=d[0]+(d[1]-d[0])*l+(d[2]-d[0])*r
        mask=(l>=-1e-7)&(r>=-1e-7)&(l+r<=1.0000001)&(z>depth[y1:y2,x1:x2])
        if not mask.any():continue
        i,j=np.where(mask)
        base,p,q=np.array([loop[uv].uv[:] for loop in face.loops])
        tex=base+l[mask,None]*(p-base)+r[mask,None]*(q-base)
        result[i+y1,j+x1]=from_uv(source,tex)
        depth[i+y1,j+x1]=z[mask]
    return x0,z0,result,depth

def bake_head(face,bm):
    bm.faces.ensure_lookup_table()
    bm.faces.index_update();bm.verts.index_update()
    tex=next(n for n in face.active_material.node_tree.nodes if n.type=='TEX_IMAGE')
    buf=texels(tex.image)
    height,width=buf.shape[:2]
    assert (width,height)==(1024,1024)
    uv=bm.loops.layers.uv.active
    xyz=np.array([v.co[:] for v in bm.verts])*1000
    tri=np.array([[v.index for v in f.verts] for f in bm.faces])
    result=np.ones((1024,1664,4),'f')
    skin_finish(bm,uv,buf)
    result[:,:width]=buf
    for side in [-1,1]:
        x0,z0,patch,d=project_orbit(buf,bm,tri,xyz,uv,side)
        orbit_finish(patch,side,x0,z0,d)
        start=0 if side<0 else 512
        result[start:start+512,width:]=patch
    result[:,:,3]=1
    eyes(bm)
    for f in bm.faces:
        x,y,z=f.calc_center_median()*1000
        side=1 if x>=0 else -1
        c=33 if side>0 else 30
        project=y<-47 and c-23.5<abs(x)<c+24 and 1554.8<z<1588.
        for l in f.loops:
            if not project:
                l[uv].uv.x*=width/1664
            else:
                x,y,z=l.vert.co*1000
                l[uv].uv=((1024+(x-(1 if side>0 else -62))*10)/1664,
                           ((0 if side<0 else 512)+(z-1545)*10)/1024)
    new=bpy.data.images.new('TEX_Portrait',width=1664,height=1024,alpha=False,float_buffer=False)
    new.colorspace_settings.name='sRGB'
    new.pixels.foreach_set(result.ravel())
    new.update()
    new.file_format='PNG'
    new.pack()
    tex.image=new

def eyes(bm):
    bm.verts.ensure_lookup_table()
    bm.verts.index_update()
    bm.faces.index_update()
    xyz=np.array([v.co[:] for v in bm.verts])*1000
    X,Y,Z=xyz.T
    edges=np.array([[v.index for v in e.verts] for e in bm.edges])
    tri=np.array([[v.index for v in f.verts] for f in bm.faces])
    clean_cheek(xyz,edges)
    for side in [-1,1]:
        x=X*side
        c=33 if side>0 else 30
        bounds=(Y< -51)&(x>c-22)&(x<c+23)&(Z>1556)&(Z<1586)
        edit=np.where(bounds)[0]
        regions=np.where(bounds[tri].all(axis=1))[0]
        active=bounds&(Z>1559.3)&(Z<1583.1)&(x>c-20.4)&(x<c+21.8)
        relax_axes(xyz,edges,active,(0,2),520)
        x=X*side
        w=smooth(c-22,c-18.5,x)*smooth(c+23,c+19.6,x)*smooth(1556,1562,Z)*smooth(1586,1582.6,Z)
        Y[edit]+=w[edit]*(-orbit(side,x[edit],Z[edit])-Y[edit])
        # Feather the transition into the upper cheek and orbital ridge,
        # with the nose, lashes, iris and brow colour left in place.
        margin=((Y< -53)&(x>c-15.)&(x<c+19.)&(((Z>1581)&(Z<1588))|((Z<1563)&(Z>1553))))|(bounds&(x>c+18.))
        links=np.concatenate([edges,edges[:,::-1]])
        vi,vj=links[margin[links[:,0]]].T
        vert=np.where(margin)[0]
        valence=np.maximum(1,np.bincount(vi,minlength=len(Y))[vert])
        for _ in range(7):
            m=np.bincount(vi,Y[vj],minlength=len(Y))[vert]/valence
            Y[vert]+=.34*(m-Y[vert])
        tris=xyz[tri[regions]]
        n=np.cross(tris[:,1]-tris[:,0],tris[:,2]-tris[:,0])
        mid=tris.mean(axis=1)
        inner=(abs(mid[:,0]*side-c)<17.6)&(mid[:,2]>1562)&(mid[:,2]<1582.)
        n=n[inner]
        print('Eyelid fold count',side,np.sum(n[:,1]>=0),'out of',len(n))
        assert len(n)>500 and np.all(n[:,1]<0), 'Folded eyelid'
    # Blend into the old triangle fan at the bottom corners of the socket.
    # A local quadratic fit keeps the curve of the cheeks, including when
    # the remaining source triangles have very different edge lengths.
    # The scan has a reversed triangle just below the left lid. Relax
    # its projection first so the fitted surface has continuous normals.
    lower=(Y< -63)&(np.hypot(X+39.,Z-1558.8)<5.4)
    relax_axes(xyz,edges,lower,(0,2),24)
    for cx in (-38.5,50.5):
        D=np.hypot((X-cx)/1.24,Z-1558)
        near=(Y< -54)&(D<7.1)
        x=(X[near]-cx)/6.
        z=(Z[near]-1558)/6.
        design=np.stack((np.ones_like(x),x,z,x*x,x*z,z*z),axis=1)
        fit=np.linalg.lstsq(design,Y[near],rcond=None)[0]
        Y[near]+=smooth(6.95,2.52,D[near])*(design@fit-Y[near])
    for v,co in zip(bm.verts,xyz):
        if np.linalg.norm(np.array(v.co[:])*1000-co)>1e-7:v.co=co*.001
    bm.normal_update()

def close_lips(mesh):
    """Match the shallow contact fold to the existing lip colour on the 01 head."""
    xyz=np.empty((len(mesh.vertices),3),'f')
    mesh.vertices.foreach_get('co',xyz.ravel())
    x,y,z=(xyz.astype(float)*1000).T
    # Front-view measurements every 3 mm, from left to right. The scan
    # pinches above the painted contact, creating a second bright ridge.
    u=(x+20.5)/3.
    seam=curve([13.88,13.68,13.60,13.60,13.58,13.48,13.40,13.24,13.20,
                13.40,13.56,13.65,13.67,13.92,14.60,16.00],u)+1500.
    h=z-seam
    corners=smooth(15.,23.,abs(x-2.))
    fade=smooth(22.5,16.5,abs(x-2.))*smooth(3.92,1.68,abs(h)+1.1*corners)
    ids=np.flatnonzero((fade>0)&(y<-77.))
    assert 120<len(ids)<1400,'Unexpected lip mesh'
    # Keep the two lip volumes anchored just outside the fold. Adjust
    # only depth, leaving the painted UVs and the lip outline untouched.
    lo=curve([81.52,83.74,86.96,90.47,92.97,94.86,96.08,96.82,97.01,
              96.63,95.56,93.99,91.90,89.04,86.73,85.09],u[ids])
    hi=curve([83.01,85.95,89.38,92.24,94.59,96.22,97.53,98.39,98.35,
              97.68,96.66,95.42,93.53,91.13,88.99,87.35],u[ids])
    a=h[ids]
    roll=(a+np.hypot(a,.64))/6.
    contact=(.83-.43*corners[ids])*np.exp(-((a+.04)/1.39)**2)
    fit=lo+(hi-lo)*roll**1.72-contact
    delta=(-fit-y[ids])*fade[ids]
    print('Lip contact:',len(ids),'vertices, peak shift (mm)',np.max(abs(delta)))
    assert np.max(abs(delta))<2.6
    xyz[ids,1]+=delta*.001
    # A nearly collinear triangle at the lip centre can still turn the
    # highlight white. Match its depth slope to the adjoining faces.
    mesh.calc_loop_triangles()
    tri=np.empty(len(mesh.loop_triangles)*3,'i')
    mesh.loop_triangles.foreach_get('vertices',tri)
    tri=tri.reshape(-1,3)
    local=tri[np.isin(tri,ids).all(axis=1)]
    p=xyz[local].astype(float)*1000
    normals=np.cross(p[:,1]-p[:,0],p[:,2]-p[:,0])
    grazing=abs(normals[:,1])<.34*np.linalg.norm(normals,axis=1)
    for i in np.flatnonzero(grazing):
        # The short altitude is measured in front view. Hold both ends
        # of the longest edge still and correct only the opposite vertex.
        q=p[i]
        j=np.argmax(np.linalg.norm(np.roll(q,-1,axis=0)[:,::2]-q[:,::2],axis=1))
        a,b,c=q[[j,(j+1)%3,(j+2)%3]]
        e=b-a
        d=c-(a+e*np.dot((c-a)[::2],e[::2])/np.dot(e[::2],e[::2]))
        n=normals[(np.isin(local,local[i]).sum(axis=1)>=2)&~grazing].sum(axis=0)
        assert abs(n[1])>1.e-9,'Degenerate lip edge or missing neighbours'
        xyz[local[i,(j+2)%3],1]-=.001*np.dot(d,n)/n[1]
    assert np.isfinite(xyz[ids]).all()
    mesh.vertices.foreach_set('co',xyz.ravel())
    mesh.update()

def refine_head(objects):
    from comb import comb
    comb(objects["SM_Hair"])
    face=objects['SM_Face']
    bm=bmesh.new()
    bm.from_mesh(face.data)
    bmesh.ops.remove_doubles(bm,verts=bm.verts[:],dist=.000001)
    seal_temple(bm)
    from jewelry import trim_drops,make_earrings
    bake_head(face,bm)
    trim_drops(bm)
    make_earrings(objects['SM_Detail_17'])
    bm.to_mesh(face.data)
    bm.free()
    face.data.update()
    close_lips(face.data)
