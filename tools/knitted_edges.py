"""Re-sample the fitted 02 scan as continuous knitted rows with turned edges."""
import numpy as np
from garment_mesh import Fabric,ang,cast,coords,ease,mix,points,radial,smooth,surface,unit

yarn=np.array([.799,.701,.586])
skin=np.array([.643,.409,.299])

def sample(tree,x,y,z,rx,rz,a,outer=False):
    d=points(rx*np.sin(a),0,rz*np.cos(a))
    p=points(np.full(len(a),x),y,z)
    q=cast(tree,p+2*d if outer else p,-d if outer else d)
    r=np.linalg.norm(q-p,axis=1)/np.linalg.norm(d,axis=1)
    valid=np.isfinite(r)&(r>.65)&(r<1.4)
    if not valid.any():return p+d
    r=np.interp(a,a[valid],r[valid],period=2*np.pi)
    return p+smooth(r,5)[:,None]*d

def knit(o,rows,shades,grain):
    g=Fabric()
    colors=[np.broadcast_to(s,(len(r),))[:,None]*yarn for r,s in zip(rows,shades,strict=True)]
    _,top=g.loft(rows,colors,uv=grain)
    if o.name in ("SM_Sweater_04","SM_Sweater_05"):
        # Close the armhole inside the folded neckline.
        g.faces.append(top.tolist())
    g.assign(o,.79)

def texture(a,frequency,weight):
    return np.column_stack((np.full(len(a),frequency),np.broadcast_to(weight,a.shape)))

def shoulder_skin(shoulder,rows,colors):
    """Resample skin around the full neckline. Only the clavicles take relief."""
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    from mathutils.geometry import barycentric_transform

    # Coordinates in centimetres. Preserve the geometry where the shoulder
    # meets the fold and where the neck fits under the shared head.
    x,y,z=rows.transpose(2,0,1)
    front=ease(-.5,1.70,z)*ease(15.8,11.7,abs(x-.3))
    weight=front*ease(136.50,138.05,y)*ease(144.15,141.80,y)
    m=shoulder.data
    m.calc_loop_triangles()
    xyz=[Vector(p) for p in coords(shoulder)]
    triangles=m.loop_triangles
    tree=BVHTree.FromPolygons(xyz,[t.vertices[:] for t in triangles],all_triangles=True)
    uv=m.uv_layers.active.data
    tex=next(n.image for n in m.materials[0].node_tree.nodes if n.type=='TEX_IMAGE')
    w,h=tex.size
    pixels=np.empty(w*h*4,'f')
    tex.pixels.foreach_get(pixels)
    atlas=pixels.reshape(h,w,4)

    offset=np.zeros_like(rows)
    sample_color=np.zeros_like(rows)
    confidence=np.zeros_like(rows[:,:,:1])
    for r,j in zip(*np.nonzero((y>136.24)&(y<147.25))):
        p=rows[r,j]
        q,normal,k,d=tree.find_nearest(p,1.)
        if q is None:continue
        tri=triangles[k]
        u,v,_=barycentric_transform(q,*(xyz[i] for i in tri.vertices),
                                     *(uv[i].uv.to_3d() for i in tri.loops))
        # Reject the stray dark stroke in the original shoulder texture.
        rgb=atlas[int(v*h)%h,int(u*w)%w,:3]
        if not (.68<rgb[0]<.91 and .51<rgb[1]<.75 and .4<rgb[2]<.67):continue
        if normal.z>=-.05 and weight[r,j]:
            offset[r,j]=(np.array(q)-p)*ease(.82,.36,d)
        # Read the packed sRGB scan into the linear space of vertex colours.
        sample_color[r,j]=((rgb+.055)/1.055)**2.4
        confidence[r,j]=ease(.97,.32,d)
    # Fill rejected texels from adjacent skin in both directions. Wrap only
    # around the neck, never across the neckline or the top of the neck.
    def blur(a):
        return smooth(smooth(a,1,1),2,0,False)
    contact=blur(confidence)
    recovered=blur(sample_color*confidence)/np.maximum(contact,.0001)
    detail=mix(colors,recovered,ease(.03,.6,contact))-colors
    # A line and its pale fringe run from the right shoulder to the nape
    # in the scan. Keep the broad variations only along the side seams.
    side=ease(3.6,5.,abs(x-.3))*ease(139.7,141.45,y)*ease(145.35,144.,y)
    streak=side*ease(1.5,-.50,z)*ease(-5.7,-3.8,z)
    spread=smooth(smooth(detail,8,1),18,0,False)
    detail=mix(detail,spread,streak[:,:,None])
    contrast=detail-spread
    band=weight[:,:,None]
    # Restore the narrow crest lost between the fitted cross-sections.
    # The collarbones climb laterally from either side of the jugular notch.
    u=abs(x-.38)
    span=ease(1.1,3.8,u)*ease(13.7,9.95,u)
    h=y-(139.44+.145*(u-3.)+.12*np.sin(.66*u+.5)+.065*np.sign(.38-x))
    tip=np.exp(-.5*((u-10.25)/1.10)**2)
    ridge=np.exp(-.5*(h/(.395-.116*tip))**2)
    relief=((.136+.045*tip)*ridge-.054*np.exp(-.5*((h-.69)/.48)**2))*span
    delta=smooth(smooth(offset,1,1),3,0,False)*ease(-.6,1.65,z)[:,:,None]
    delta+=points(.08*np.sign(x),.42,.86)*relief[:,:,None]
    # Keep the small highlight of the ridge and the soft hollow below it.
    sheen=(.065+.076*tip)*ridge-.029*np.exp(-.5*((h+.63)/.53)**2)
    # Keep the contact shadow at the hem and fade the scan toward the
    # calibrated neck colour before the head takes over.
    transfer=(ease(136.11,136.89,y)*ease(147.,145.12,y))[:,:,None]
    back=ease(-.7,-5.6,z)[:,:,None]
    tint=transfer*((.87+.10*back)*detail+(.16+.16*back)*contrast)
    tint+=band*(.13*detail+.34*contrast+skin*(sheen*span)[:,:,None])
    return rows+band*delta,colors+tint

def neckline(shoulder,face):
    # Use the shoulder scan to locate the turnover, then tuck both returns
    # inside the matching surfaces. The old colour split is entirely buried.
    a=ang(192)
    tree=surface(shoulder)
    rows=[];cols=[]
    face_mesh=surface(face)
    for y in np.r_[134.45,135.1,np.arange(135.7,147.8,.19),148.,148.25,148.53,148.78,149.02]:
        x=np.interp(y,[136,141,145],[.31,.27,.57])
        z=np.interp(y,[136,141,145],[-1.55,-1.55,-.32])
        rx=np.interp(y,[135,138,140,141,142,143,144,145,147],[19.2,18.5,17.1,15,9.2,6.65,5.42,4.58,4.27])
        rz=np.interp(y,[135,137,140,141,142,143,144,145,147],[7.42,7.02,6,5.20,5.1,5.1,4.95,4.49,4.07])
        p=sample(tree,x,max(135.95,min(y,147.2)),z,rx,rz,a)
        p[:,1]=y
        if y>145.3:
            neck=sample(face_mesh,.57,max(y,147.65),-.32,4.15,4,a)
            neck[:,1]=y
            neck-=unit(neck-[.57,y,-.32])*(.16*ease(148.1,149.02,y))
            p=mix(p,neck,ease(145.3,147.42,y))
        p[:,2]-=.37*ease(141.,144.2,y)*ease(147.45,144.7,y)*ease(0.,1.,np.cos(a))
        # Gently reduce the radius inside the fold to avoid a second lip.
        p-=unit(p-[x,y,z])*(1.6*ease(136.25,134.45,y))
        rows.append(p)
        tone=1.-.17*ease(136.52,135.94,y)-.025*np.cos(2*a)*ease(144.,141.,y)
        cols.append(tone[:,None]*skin)
    rows=smooth(smooth(np.array(rows),4,1),4,0,False)
    rows,cols=shoulder_skin(shoulder,rows,np.array(cols))
    g=Fabric()
    g.loft(rows,cols)
    g.assign(shoulder,.72)
    return rows[4]

def jumper(o,seat):
    a=ang(len(seat))
    tree=surface(o)
    rows=[];shades=[];uv=[]
    s=np.sin(a);c=np.cos(a)
    def row(p,tone,weight=1.,freq=152):
        rows.append(p);shades.append(tone);uv.append(texture(a,freq,weight))
    # Keep the shaped fabric and low ripple from the scan above the sash.
    heights=np.r_[100.48,101.25,np.arange(101.75,119.95,.375),120.,121.,122.,123.,124.,125.,126.,127.]
    trunk=[]
    for y in heights:
        rx=np.interp(y,[101,104,107,111,116,121,127],[12.1,14.15,13.91,12.79,13.11,14.1,14.8])
        rz=np.interp(y,[101,104,107,112,116,121,127],[9,10.95,11.31,11.11,11.1,11.72,11])
        z=np.interp(y,[101,112,117,121,127],[2.92,2.9,2.67,1.82,1.82])
        base=radial(.07,y,z,rx,rz,a)
        p=sample(tree,.07,y,z,rx,rz,a)
        w=.83*ease(101.,105.,y)*(1-ease(119.,124.,y))
        p=mix(base,p,w)
        p[:,2]-=1.14*ease(122.,126.,y)*ease(.08,.91,c)
        p[:,1]=y
        # A soft gathered waist, narrowing under the two alternative belts.
        drop=ease(106,102.1,y)
        h=y+.23*np.cos(2*a+.27)
        wrap=radial(.02,h,2.71+(y-100)*.054,12.36,9.37,a)
        p=mix(p,wrap,drop)
        trunk.append(p)
    for y,p in zip(heights,smooth(np.array(trunk),2,0,False)):
        shadow=1.-.24*ease(104.46,103.48,y)-.19*ease(122.3,126,y)
        drape=.038*np.sin(17*a+y*.23)+.024*np.cos(11*a-y*.11)
        p+=points(s,0,c)*drape[:,None]*ease(113,106,y)
        row(p,shadow,.59+.35*ease(116,123,y))
    # Turn out from the torso and back in again around the shoulder.
    # Match rows by their angular coordinate; rotate the rib direction with the fold.
    y0=125.75-2.1*s*s-2.64*ease(0,-1,c)+.30*np.sin(3*a+.6)
    y1=136.1-.27*ease(.2,-1,c)+.13*s
    first=sample(tree,.16,y0+1.5,.50,20.83,11.14,a,True)
    last=sample(tree,.28,134.67,-1.,20.4,9.42,a,True)
    def fold(t,rise=0.,inset=0.):
        curve=radial(.22,0.,.55-1.62*t,20.96-.66*t,11.32-1.97*t,a)
        p=mix(curve,mix(first,last,t),.86)
        p[:,1]=mix(y0,y1,t)+rise
        p[:,2]+=(.31+.28*(1.-t))*ease(.26,.95,c)
        p[:,0]-=.39*s*t*t
        p[:,0]+=.1*np.sin(4*a+.2)*t
        p+=points(s,0,c)*(inset+.105*np.sin(np.pi*t)+.015*np.cos(a*64))[:,None]
        return p
    for j in range(1,6):
        p=mix(trunk[-1],fold(0,.12,-.70),j/5.)
        row(p,.64,.4)
    for rise,inset,tone in [(0,-.42,.71),(.035,-.21,.90),(.18,-.06,.98),(.39,0,1)]:
        row(fold(0,rise,inset),tone,.89,128)
    for t in np.linspace(.055,.943,21):
        row(fold(t),1.,1.06,128)
    for rise,inset,tone in [(-.32,-.01,1),(-.12,-.09,.99),(0,-.29,.96),(.018,-.55,.93)]:
        row(fold(1,rise,inset),tone,.85,128)
    lip=fold(1,.018,-.55)
    for t in [.48,.78,.95,1.10,1.36]:
        p=mix(lip,seat,t)
        p[:,1]=y1+.018-.32*t**3
        row(p,1.-.18*t,.84-.52*t,128)
    knit(o,rows,shades,uv)

def sleeve(o,cuff,sign):
    # Use one fabric wall instead of intersecting scan and patch pieces.
    a=ang(96);s=np.sin(a);c=np.cos(a)
    tree=surface(o)
    right=sign>0
    def center(y):
        return sign*(22.6-(y-88)*.217),(3.56 if right else 4.79)-(y-88)*(.226 if right else .246)
    def gathered(y,rx,rz):
        x,z=center(y)
        tilt=(.36-.17*(y-88)/8)*sign*s+.18*c
        return radial(x,y+tilt,z,rx,rz,a)
    main=[];shade=[];grain=[]
    for h,w,d,g in [(95.14,2.62,3.07,.59),(95.69,2.88,3.39,.71),(95.96,3.20,3.85,.81),(96.2,3.49,4.02,.9)]:
        main.append(gathered(h,w,d));shade.append(g);grain.append(texture(a,60,.64))
    heights=np.linspace(96.37,126.04,90)
    arm=[]
    for y in heights:
        x,z=center(y)
        x=sign*np.interp(y,[96,99,102,104,107,111,115,122,126],[20.87,20.12,19.5,19.25,18.46,17.45,16.58,16.03,15.3])
        z=np.interp(y,[96,99,102,104,107,111,115,122,126],
            [1.75,1.42,2.13,1.73,0.,-1.45,-2.03,-2.33,-1.77] if right else
            [2.82,2.28,1.23,.34,-.78,-1.61,-1.64,-1.6,-1.5])
        w=np.interp(y,[96,97,99,101,103,106,112,118,121,126],[3.45,3.65,3.75,3.71,4.28,4.3,4.14,4.29,4.43,4.22])
        d=w+np.interp(y,[96,102,107,122],[.52,.31,.23,.88])
        base=radial(x,y,z,w,d,a)
        raw=sample(tree,x,y,z,w,d,a)
        strength=ease(98,104,y)*ease(122,119.7,y)
        amt=(.73-.53*ease(.2,-.85,s*sign))*strength
        p=mix(base,raw,amt[:,None])
        p=mix(gathered(y,w,d),p,ease(96,101,y))
        r=(.143*np.cos(5*a+.43*y)+.15*np.sin(.34*y+3*a)+.184*np.sin(2.3*y+1.35*np.cos(a*2)+2.5*s))*ease(96,98,y)*ease(119.,101.,y)
        p+=points(s,0,c)*r[:,None]
        # The top edge tucks into the underside of the fold before it closes.
        wgt=ease(122.74,126.35,y)
        p=mix(p,radial(14.35*sign,y,-1.15,3.72,4.49,a),wgt)
        arm.append(p)
    for h,p in zip(heights,smooth(np.array(arm),6,0,False)):
        main.append(p);shade.append(1.-.26*ease(120.,123.,h));grain.append(texture(a,60,.69))
    knit(o,main,shade,grain)
    rings=[];tints=[]
    for y,w,d,r,g in [(89.41,2.36,2.93,0,.46),(88.32,2.51,3.52,0,.6),
        (88.18,2.89,3.73,.01,.8),(88.19,3.06,3.89,.022,.92),(88.33,3.14,3.94,.04,.98),
        (88.62,3.14,3.94,.055,1),(89.16,3.11,3.93,.058,1),(91.3,3.04,3.83,.061,1),
        (93.7,3.02,3.74,.06,.99),(95.32,3.11,3.78,.057,.97),(95.61,3.13,3.79,.03,.93),
        (95.81,3.08,3.73,.009,.83),(95.89,2.97,3.55,0,.74),(95.84,2.55,3.22,0,.56)]:
        a=ang(144);s=np.sin(a);c=np.cos(a)
        wave=np.sin(36*a)
        rings.append(gathered(y,w+r*wave,d+r*wave))
        tints.append(g*(1-r*(1-wave))[:,None]*yarn)
    g=Fabric()
    g.loft(rings,tints,True)
    g.assign(cuff,.76)

def refine_knit(items,face):
    neck=neckline(items['SM_Sweater_20'],face)
    jumper(items['SM_Sweater_01'],neck)
    for s,code,end in [(1,'04','L'),(-1,'05','R')]:
        sleeve(items['SM_Sweater_'+code],items['SM_Rib_'+end],s)
