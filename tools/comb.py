"""Swept, centre-parted updo. Dimensions in millimetres in the character's local axes."""
import bpy, bmesh
from mathutils.bvhtree import BVHTree
import numpy as np
from math import pi

def silk_map():
    """A periodic 44 mm wide strip with correlated roots and tapered fibre groups."""
    w,h=1024,512
    u=np.arange(w,dtype=float)[None,:]
    v=np.arange(h,dtype=float)[:,None]/h*2*pi
    rng=np.random.default_rng(11057)
    def band(scale,phase):
        a=rng.normal(0.,1.,int(w//scale))
        p=(u+phase)/scale
        i=np.floor(p).astype(int)
        t=p-i
        t=t*t*(3.-2.*t)
        return a[i%len(a)]*(1.-t)+a[(i+1)%len(a)]*t
    angle=u*(2*pi/w)
    # Neighbouring strands follow the same larger wave but wander within it.
    big=8.2*np.sin(v+angle*3)+4.6*np.cos(2*v-angle*4)+3.3*np.cos(v*3+angle*2)
    flow=big+1.4*np.sin(4*v+angle*10)+.86*np.sin(7*v-angle*6)
    cover=.5+.5*np.sin(v+angle*5)
    locks=.47*band(64,big*.75)+.45*band(32,big)
    grain=.36*band(8,flow)+.33*band(4,flow)
    grain+=.42*band(2,flow+1.8*np.sin(v*3+angle*4))+.25*band(1,flow)
    grain+=.39*band(2,flow+3.4*np.cos(v*2+angle*3))*(.35+.65*cover)
    grain+=.22*band(1,big+9*np.sin(2*v+angle*2))*(1.-cover)
    l=np.clip(24.8+6.1*locks+12.8*grain+1.4*np.sin(v+angle*7),6.,61.)
    pix=np.ones((h,w,4),'f')
    pix[:,:,:3]=l[:,:,None]*np.array((1.045,.992,.964))/255.
    atlas=bpy.data.images.new('TEX_SweptSilk',width=w,height=h,alpha=False,float_buffer=False)
    atlas.colorspace_settings.name='sRGB'
    atlas.pixels.foreach_set(pix.ravel())
    atlas.update()
    atlas.file_format='PNG'
    atlas.pack()
    return atlas

def taper(bm,seedpoint,top,reach,width=.54):
    """Slim just one connected free end, leaving its root undisturbed."""
    v=min(bm.verts,key=lambda x:sum((1000*x.co[j]-seedpoint[j])**2 for j in range(3)))
    root=v.co.z*1000
    part={v}
    stack=[v]
    while stack:
        v=stack.pop()
        for e in v.link_edges:
            w=e.other_vert(v)
            if w not in part and w.co.z*1000<top:
                part.add(w)
                stack.append(w)
    if len(part)>200:raise ValueError('The tip should not contain scalp vertices')
    a=np.array([v.co[:] for v in part])*1000
    # Distance along the curved centre line, rather than a horizontal cut.
    for v,p in zip(part,a):
        d=np.linalg.norm(a-p,axis=1)
        w=np.exp(-(d/3.25)**2)
        q=np.average(a,axis=0,weights=w)
        blend=np.clip((top-p[2])/(top-root),0,1)
        v.co=(p+(q-p)*(.28+width*blend)*np.clip(blend*6.,0,1)
              +np.asarray(reach)*blend**2)*.001

def comb(ob):
    mesh=ob.data
    bm=bmesh.new()
    bm.from_mesh(mesh)
    taper(bm,(-72,.2,1508),1548,(-1.15,-2.1,-3.1))
    taper(bm,(-69,-22,1530),1558,(-.55,2.6,-2.25))
    taper(bm,(61,-61,1535),1574,(.72,9.8,-6.6))
    # Relax decimation notches first, then round the ridges with a single
    # extra level. Preserve the hairline and the overall silhouette.
    for _ in range(2):
        bmesh.ops.smooth_vert(bm,verts=bm.verts[:],factor=.295,
                              use_axis_x=True,use_axis_y=True,use_axis_z=True)
    bmesh.ops.subdivide_edges(bm,edges=bm.edges[:],cuts=1,use_grid_fill=True)
    for _ in range(2):
        bmesh.ops.smooth_vert(bm,verts=bm.verts[:],factor=.36,
                              use_axis_x=True,use_axis_y=True,use_axis_z=True)
    bm.normal_update()
    # Give the crossing locks just enough overlap at the left temple to
    # cover the slit between two ribbons when seen from the side.
    for v in bm.verts:
        x,y,z=v.co*1000
        if x< -63 and -82<y<-20 and 1554<z<1584:
            weight=np.exp(-((y+53.)/16.)**2-((z-1565.)/6.7)**2)
            v.co+=v.normal*(.00048*weight)
    bm.normal_update()
    for f in bm.faces:f.smooth=True
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()

    groom(ob)

# The scalp is charted around the front-to-back axis. Both poles stay clear
# of the crown, in the forehead and inside the tied portion at the nape.
ORIGIN=np.array([5.,-12.,1586.])
RADIUS=np.array([87.,94.,109.])

def ramp(x,a,b):
    t=np.clip((x-a)/(b-a),0,1)
    return t*t*(3-2*t)

def frame(p):
    x,y,z=((p-ORIGIN)/RADIUS).T
    x=x-(.037*y-.0006)
    r=np.hypot(x,z)
    return np.arctan2(x,z),np.arctan2(y,r),np.hypot(r,y)

def direction(t,b):
    y=np.sin(b)
    return np.stack((np.sin(t)*np.cos(b)+.037*y-.0006,y,np.cos(t)*np.cos(b)),axis=-1)

def width(b):
    return 1+.29*np.exp(-((b+.52)/.60)**2)+.23*ramp(b,.25,1.16)

def part_root(b):
    # Blend the part into a backward sweep with a continuous derivative.
    x=-b-.414
    return 3.22*(np.maximum(0.,x-.21)+.0525*(1.+np.clip(x/.21,-1.,1.))**2)

def cross(t,b):
    return np.hypot(t*width(b),part_root(b))

def key(t,b):
    # Cross-section of the part. On either side, elliptical arcs fan out
    # at the root, turn above the ears and tighten again behind the pin.
    a=cross(t,b)
    length=96*b+38*(np.hypot(t,.23)-.23)
    wave=.92*np.sin(4.7*a+.029*length)+.52*np.sin(9.1*a-.042*length)
    wave+=np.tanh(4*t)*(.96*np.sin(5.8*a+.017*length)+1.35)
    return 68*a+wave*ramp(a,0.,.25),length

class Surface:
    """Gather the outer scan on a regular angular grid and smooth in physical space."""
    def __init__(self,t,b,r):
        self.grid=np.zeros((281,441))
        i,j=self.coords(t,b)
        valid=(r>.78)&(r<1.159)
        np.maximum.at(self.grid,(np.rint(i[valid]).astype(int),np.rint(j[valid]).astype(int)),r[valid])
        w=(self.grid>0).astype(float)
        def blend(a,scale):
            count=int(np.ceil(3.5*scale))
            taps=np.arange(-count,count+1)
            taps=np.exp(-.5*(taps/scale)**2)
            taps/=taps.sum()
            for axis in [0,1]:
                a=np.apply_along_axis(lambda row:np.convolve(row,taps,'same'),axis,a)
            return a
        weights=blend(w,4.95)
        mean=(blend(self.grid,4.95)+.001)/(weights+.001)
        # Loose flat strips from the scan must not lift a whole patch.
        limited=np.clip(self.grid,mean-.032,mean+.027)
        fitted=(blend(limited*w,4.35)+.001)/(blend(w,4.35)+.001)
        # The scan has small, deep divots over the temples where two
        # locks overlapped. Carry the neighbouring curvature across them.
        yy,xx=np.indices(fitted.shape)
        sides=ramp(abs(xx-220),89,121)*ramp(yy,130,94)
        smooth=blend(fitted,9.4)-fitted
        self.grid=fitted+smooth*(.22+.73*sides)*ramp(yy,16,43)*ramp(yy,271,228)*ramp(abs(xx-220),213,177)
    def coords(self,t,b):
        return np.clip(b*100+129,0,279.999),np.clip(t*100+220,0,439.999)
    def sample(self,t,b):
        y,x=self.coords(t,b)
        i,j=y.astype(int),x.astype(int)
        h,w=y-i,x-j
        g=self.grid
        return ((1-w)*g[i,j]+w*g[i,j+1])*(1-h)+((1-w)*g[i+1,j]+w*g[i+1,j+1])*h

def lock_height(s,l):
    return .50*np.sin(s*.323+.55*np.sin(l*.041))+.224*np.cos(s*.657+l*.017)+.085*np.sin(1.13*s-.012*l)


def limit(b):
    return 1.99+.286*np.exp(-((b+.51)/.40)**2)*ramp(b,-.98,-.76)

def weight(t,b):
    # Sink the perimeter into the scanned locks where they meet the ears
    # and the knot. Keep the fine free ends from the original hairline.
    return ramp(cross(t,b),limit(b),limit(b)-.33)*ramp(b,1.505,1.38)

def crown(shell,t,b):
    s,l=key(t,b)
    s=s*np.sign(t)
    r=shell.sample(t,b)
    part=ramp(b,-.20,-.52)
    r+=.0125*lock_height(s,l)*ramp(abs(t),0.,.10)
    r+=part*(.010*np.exp(-((abs(t)-.12)/.08)**2)-.017*np.exp(-(t/.041)**2))
    return ORIGIN+RADIUS*direction(t,b)*r[...,None]


def detail(bm,layer,width_layer,shell):
    """Tapered outer fibres. Build them into the same primitive as the hair."""
    surface=BVHTree.FromBMesh(bm)
    random=np.random.default_rng(31415).uniform
    def unit(a):
        return a/np.maximum(1.e-8,np.linalg.norm(a,axis=-1,keepdims=True))

    # The second UV records width in mm for the projected fibre pass.
    # UV0 remains a normal hair texture in the editable Blender scene.
    def strand(points,n,radius):
        dist=np.r_[0.,np.cumsum(np.linalg.norm(np.diff(points,axis=0),axis=1))]
        tangent=unit(np.gradient(points,axis=0))
        u=unit(np.cross(tangent,n))
        v=unit(np.cross(u,tangent))
        f=dist/dist[-1]
        r=radius*(.08+.92*np.sin(pi*f)**.54)
        edge=unit(u+random(-1.,1.)*v)*r[:,None]
        a=[bm.verts.new(p*.001) for p in points-edge]
        b=[bm.verts.new(p*.001) for p in points+edge]
        x=random(0.,1.)
        for i in range(len(a)-1):
            face=bm.faces.new([a[i],b[i],b[i+1],a[i+1]])
            face.smooth=True
            for loop,sign,index in zip(face.loops,(-1,1,1,-1),(i,i,i+1,i+1)):
                loop[layer].uv=(x+sign*.0015,dist[index]/153.)
                loop[width_layer].uv=(sign*r[index],f[index])

    def offset(points,d,lift,rad):
        for _ in range(3):
            points[1:-1]=.25*points[:-2]+.5*points[1:-1]+.25*points[2:]
        along=np.linspace(0.,1.,len(points))
        arch=np.sin(pi*along)**.88
        normal=unit(d)
        rise=lift*arch-1.04+.20*np.sin(along*12.+random(0,2*pi))*arch
        strand(points+normal*rise[:,None],normal,rad)

    for side in (-1,1):
        for k in range(89):
            a=.08+1.73*((k+random(0.,1.))/89.)
            start=-.414-a/3.22
            if a<.21*3.22:
                start=-.204-2*np.sqrt(.21*a/3.22)
            f0=0. if k%3==0 else random(0.,.66)
            f1=min(1.,f0+random(.25,.60))
            f=np.linspace(f0,f1,int(13+(f1-f0)*27))
            b=start+(1.19-.30*a-start)*f**1.70
            t=side*np.sqrt(np.maximum(0.,a*a-part_root(b)**2))/width(b)
            phase=random(0.,2*pi)
            flex=np.sin(np.linspace(0.,pi,len(t)))
            t+=flex*(random(-.055,.055)+.016*np.cos(17*f+phase))
            b+=flex*random(-.033,.033)*np.sin(16*f+phase)
            p=crown(shell,t,b)
            offset(p,direction(t,b),random(1.45,3.95),random(.037,.086))


    # Short tapered hairs around the hairline. These curves start in
    # the original locks and follow the differing left/right temple arcs.
    def tuft(controls,count,radius,bend):
        for _ in range(count):
            f=np.linspace(0,random(.6,1.),19)[:,None]
            anchors=np.asarray(controls,float)
            anchors+=random(-1,1,(4,3))*np.array([.6,1.45,1.35,1.])[:,None]*bend
            a,b,c,d=anchors
            p=a*(1-f)**3+3*b*f*(1-f)**2+3*c*f*f*(1-f)+d*f**3
            strand(p,unit((p-ORIGIN)/RADIUS),random(.036,radius))
    for sign in (-1,1):
        tuft([(sign*4,-93,1644),(sign*16,-95,1629),(sign*31,-95,1648),
              (sign*42,-88,1607)],12,.072,3.1)
        tuft([(sign*18,-97,1642),(sign*39,-104,1624),(sign*36,-91,1626),
              (sign*47,-90,1587)],15,.075,3.)
        tuft([(sign*32,-99,1634),(sign*32,-92,1627),(sign*44,-93,1608),
              (sign*45,-90,1582)],10,.064,3.5)
    tuft([(51,-92,1598),(63,-94,1568),(57,-65,1541),(63,-45,1526)],14,.074,3.1)
    tuft([(-53,-79,1585),(-64,-77,1560),(-67,-60,1550),(-70,-45,1539)],14,.068,3.)

    tuft([(55,12,1538),(55,1,1524),(40,18,1514),(25,32,1505)],7,.073,3.1)
    tuft([(-49,19,1542),(-51,6,1519),(-33,24,1513),(-27,30,1503)],7,.072,3.4)

    # Trace the curved coils on the outside of the knot. A few soft
    # loops break the otherwise perfectly smooth outline of the bun.
    center=np.array([12.,91.,1555.])
    for side in (-1,1):
        for k in range(24):
            x=side*random(.16,.94)
            j=np.linspace(random(.12,.76),random(-.82,-.23),26)
            i=x-.17*j-.18*j*j+.045*np.sin(6*j+random(-1.,1.))
            norm=unit(np.stack((182*i,54*(1.-i*i-j*j),112*j),axis=1))
            pts=[]
            for d in norm:
                hit=surface.ray_cast((center+155*d)*.001,-d)[0]
                if hit is None or hit.y<.067 or hit.z>1.619:break
                pts.append(np.array(hit)*1000)
            if len(pts)>13:
                offset(np.array(pts),norm[:len(pts)],random(2.,3.65),random(.04,.08))

def overlay(mesh,shell,interior):
    bm=bmesh.new()
    bm.from_mesh(mesh)
    bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm,geom=[bm.faces[i] for i in np.flatnonzero(interior)],context='FACES')
    layer=bm.loops.layers.uv.active
    def patch(grid,uv):
        rows=[[bm.verts.new(pt*.001) for pt in row] for row in grid]
        for i,(a,b) in enumerate(zip(rows,rows[1:])):
            for j in range(len(a)-1):
                points=(a[j],a[j+1],b[j+1],b[j])
                mapping=(uv[i,j],uv[i,j+1],uv[i+1,j+1],uv[i+1,j])
                for tri in ((0,1,2),(0,2,3)):
                    face=bm.faces.new([points[k] for k in tri])
                    face.smooth=True
                    for loop,k in zip(face.loops,tri):
                        loop[layer].uv=mapping[k]
    # A regular outer surface replaces the crossed strips on the crown.
    # Keep a shared physical centreline with distinct UV islands at roots.
    step=np.linspace(0.,1.,81)
    alpha=step*(.44+.56*step)
    t,b=np.meshgrid(np.r_[-alpha[:0:-1],alpha],np.linspace(-1.026,1.505,128))
    t*=np.sqrt(limit(b)**2-part_root(b)**2)/width(b)
    pos=crown(shell,t,b)-direction(t,b)*((1-weight(t,b))**2*5.6)[...,None]
    s,l=key(t,b)
    cut=len(alpha)-1
    patch(pos[:,:cut+1],np.stack((-s[:,:cut+1]/44.,l[:,:cut+1]/153.),axis=-1))
    patch(pos[:,cut:],np.stack((s[:,cut:]/44.,l[:,cut:]/153.),axis=-1))
    bmesh.ops.remove_doubles(bm,verts=[v for v in bm.verts if v.index<0],dist=.000001)
    width_layer=bm.loops.layers.uv.new('Fibre')
    detail(bm,bm.loops.layers.uv['Swept'],width_layer,shell)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()


def hairline(mesh):
    """Keep the two fine brow tips and roll the nape under the knot."""
    bm=bmesh.new()
    bm.from_mesh(mesh)
    taper(bm,(45.25,-90.73,1591.21),1599.8,(1.38,.45,-.85),.66)
    taper(bm,(-50.53,-78.07,1583.62),1599.,(-.4,.18,-.5),.66)
    rim=[]
    for v in bm.verts:
        x,y,z=v.co*1000
        if abs(x)<70 and 0<y<48 and z<1549:
            rim.append(v)
            fall=ramp(z,1518.,1501.)*ramp(y,50.,38.)
            v.co.y-=.0030*fall+.0016*ramp(y,23.,12.)*ramp(z,1547.,1534.)
            v.co.z+=.0013*fall
            v.co.x*=1-.045*fall
    for _ in range(4):
        bmesh.ops.smooth_vert(bm,verts=rim,factor=.39,
                              use_axis_x=True,use_axis_y=True,use_axis_z=True)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()

def groom(ob):
    mesh=ob.data
    hairline(mesh)
    pos=np.empty(len(mesh.vertices)*3,'f')
    mesh.vertices.foreach_get('co',pos)
    p=pos.reshape(-1,3).astype(float)*1000
    x,y,z=p.T
    t,b,r=frame(p)
    shell=Surface(t,b,r)
    s,l=key(t,b)
    # Retain the scan at the face, ears, lower hairline and at the join
    # of the double bun. Relax the high floating ridges on the cap only.
    region=ramp(cross(t,b),limit(b)+.15,limit(b)-.14)*ramp(b,-1.07,-.90)*ramp(r,.78,.923)
    region*=ramp(r,1.17,1.105)*ramp(b,1.49,1.32)
    region*=1.-ramp(y,69.,86.)*ramp(z,1625,1600)
    height=lock_height(s*np.sign(t),l)
    snug=shell.sample(t,b)-r
    relief=np.clip(.83*snug,-.088,.065)+.0095*height
    p+=((region*relief/np.maximum(r,.001))[:,None])*(p-ORIGIN)
    sink=weight(t,b)*ramp(r,.79,.89)*ramp(r,1.17,1.115)
    p-=direction(t,b)*(1.62*sink**2)[:,None]
    mesh.vertices.foreach_set('co',(p*.001).astype('f').ravel())
    mesh.update()
    ids=np.empty(len(mesh.loops),'i')
    mesh.loops.foreach_get('vertex_index',ids)
    faces=ids.reshape(-1,3)
    # Wrap the two coils as broad folded locks. No radial projection at
    # the centre of either knot. The small undercut hides the UV join.
    m=p[faces].mean(axis=1)
    neck=39.+.66*np.maximum(0.,m[:,2]-1560.)+.20*np.maximum(0.,1530.-m[:,2])
    bun=(m[:,1]>neck)&(m[:,2]<1617.-.059*np.abs(m[:,0]-12.))
    # Across the part the two sides start independently. Beyond the part
    # the coordinate runs continuously, including over the centre line.
    h=np.where(t[faces]<0.,-1.,1.)
    split=b[faces].mean(axis=1)<-.204
    h[split]=np.where(t[faces[split]].sum(axis=1,keepdims=True)<0.,-1.,1.)
    uv=np.stack([s[faces]*h/44.,l[faces]/153.],axis=-1)
    idx=faces[bun]
    xx=(x[idx]-12.)/91.
    yy=(y[idx]-91.)/54.
    zz=(z[idx]-1555.)/56.
    inv=1./np.maximum(.35,np.sqrt(xx*xx+yy*yy+zz*zz)+yy)
    i,j=xx*inv,zz*inv
    wrap=i+.19*j+.23*j*j+.05*np.sin(5*i+3*j)+.03*np.sin(9*j-3*i)
    uv[bun,:,0]=130*wrap/44.
    uv[bun,:,1]=116*j/153.
    mesh.uv_layers.active.data.foreach_set('uv',uv.astype('f').ravel())
    mesh.uv_layers.active.name='Swept'
    overlay(mesh,shell,(sink[faces].min(axis=1)>.999)&(~bun|(m[:,1]<85)))
    mesh.uv_layers.active_index=0
    mesh.uv_layers[0].active_render=True
    mat=ob.active_material
    tex=next(n for n in mat.node_tree.nodes if n.type=='TEX_IMAGE')
    tex.image=silk_map()
    tex.extension='REPEAT'
    shader=next(n for n in mat.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    shader.inputs['Roughness'].default_value=.455
    shader.inputs['Specular IOR Level'].default_value=.156
    mat.diffuse_color=(.011,.009,.008,1)
    print('Hair:',len(mesh.vertices),len(mesh.polygons))
