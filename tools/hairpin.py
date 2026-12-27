"""Five-petal hairpin fitted to the shared bun. All design coordinates are mm."""
from math import pi, sin, cos
from mathutils import Vector as V
import bpy
import numpy as np

Z=V((0,0,1))

def jade_atlas():
    # One continuous stone sample in head space, including the back of the drop.
    y,x=np.mgrid[0:768,0:768].astype('f')/768
    grain=np.zeros_like(x)
    warp=x+.088*np.sin(13*y+3*x)+.021*np.cos(35*x+17*y)
    for i in range(6):
        f=2**i
        grain+=np.sin(f*(warp*21-y*9))*np.sin(f*(x*9+y*19))*(.058/f**.64)
    vein=np.exp(-np.square(9*np.sin(warp*15+y*4)))
    tone=.94+.12*y+grain+vein*.057
    a=np.ones((*x.shape,4),'f')
    a[:,:,:3]=tone[:,:,None]*np.array((.217,.637,.532))
    a[:,:,0]+=.12*y+.52*grain
    atlas=bpy.data.images.new('TEX_Celadon',width=768,height=768,alpha=False)
    atlas.colorspace_settings.name='sRGB'
    atlas.pixels.foreach_set(a.ravel())
    atlas.file_format='PNG'
    atlas.pack()
    return atlas

def make_pin(mesh,j):
    from jewelry import add_metal
    # Slot 0 was the fused Tripo ornament. Reuse the slot and replace its atlas.
    assert mesh.materials[0].name=='MAT_Detail_17'
    stone=mesh.materials[0]
    stone.name='MAT_PinJade'
    tex=next(t for t in stone.node_tree.nodes if t.type=='TEX_IMAGE')
    tex.image=jade_atlas()
    shader=next(t for t in stone.node_tree.nodes if t.type=='BSDF_PRINCIPLED')
    for name,value in [('Metallic',0.),('Roughness',.175),('Coat Weight',.32),('Coat Roughness',.13)]:
        shader.inputs[name].default_value=value
    gold=add_metal(mesh,'PinGold',(.95,.57,.20),.81,.213)
    pearl=add_metal(mesh,'PinEnamel',(.93,.735,.426),.22,.252)
    jade=0
    front=V((.18,-1,.08)).normalized()
    right=Z.cross(front).normalized()
    up=front.cross(right)
    base=V((105.2,.12,1617.3))
    axis=V((1,.035,.46)).normalized()

    def rod(a,b,r,end=None):
        v=b-a
        d=v.length
        s=r if end is None else end
        j.turn(a,v.normalized(),[(0,0),(.01,r),(d-.01,s),(d,0)],gold,16)

    def petal(p,d,n,length,width,lift,inside,twist=0):
        # Cupped, gold-edged enamel blades. The rim is modelled on both sides.
        t=n.cross(d).normalized()
        n=d.cross(t)
        last=None
        for k in range(17):
            a=pi*k/16
            u=(1-cos(a))*.5
            mid=p+d*(length*u)+n*(lift*u*u)+t*(twist*sin(pi*u))
            w=width*sin(a)*(.49+.88*u)
            if k in (0,16):
                ring=j.loop([mid])
            else:
                ring=[]
                for i in range(20):
                    b=i*pi/10
                    x=w*cos(b)
                    y=sin(a)*(1.2*cos(b)**2+.85*sin(b))+.14*sin(a*3)*cos(b)
                    ring.append(mid+x*t+y*n)
                ring=j.loop(ring)
            if last:
                count=max(len(last),len(ring))
                for i in range(count):
                    h=(i+1)%count
                    strip=[last[i%len(last)],last[h%len(last)],ring[h%len(ring)],ring[i%len(ring)]]
                    mat=gold if i in (18,19,0,1,8,9,10,11) or k in (1,2,16) else inside
                    j.face(list(dict.fromkeys(strip)),mat)
            last=ring

    # The tapered stem enters the bun, with turned collars on either side.
    j.turn(base,axis,[(-29,0),(-26,1.4),(-10,2.45),(-9.8,2.92),(-9.1,2.92),
                      (-8.9,2.48),(7,2.24),(7.1,2.8),(8.1,2.8),(8.3,2.12),
                      (32,1.32),(33,1.47),(35,2.37),(35.4,2.37),(36,2.45),(38.8,2.63),(41,0)],gold,32)
    j.bead(base+40.45*axis,axis,4.35,4.06,gold,28)
    for h,r in [(-12,2.43),(-10.94,2.54),(9.33,2.2),(32.2,1.52),(36.55,2.5)]:
        j.hoop(base+h*axis,axis,r,r,.31,gold)
    # A gold setting, a jade bud and a pair of leaves flank the blossom.
    knot=base+axis*14
    j.bead(knot,axis,3.35,3.05,gold,20)
    bud=V((119.1,1.55,1635.2))
    stem=(bud-knot).normalized()
    rod(knot,bud,1.26,.93)
    j.bead(bud,stem,5.88,5.29,jade,32)
    j.turn(bud,stem,[(-7.5,0),(-7.4,1.39),(-6,2.14),(-4.2,4.05),(-3.64,4.31),(-3.6,0)],gold,24)
    j.hoop(bud-3.71*stem,stem,4.22,4.22,.32,gold)
    for offset,size,width in [((.92,-.07,-.61),19.3,4.33),((.47,.24,-1),14.2,3.36)]:
        leaf=V(offset).normalized()
        petal(knot,leaf,front,size,width,2.53,jade,1.06)
        rod(knot+front*.64,knot+leaf*(size*.66)+front*1.89+front.cross(leaf)*.88,.48,.1)

    # Offset each blade to avoid a single perfectly flat rosette.
    flower=base+front*2.7
    j.bead(base,front,4.62,6.18,gold,24)
    for i in range(5):
        a=pi*.57+i*2*pi/5
        d=right*cos(a)+up*sin(a)
        petal(flower,d,front,13.05+.71*sin(i*7),5.65,3.27+.75*cos(i*4),pearl,.83)
        rod(flower+front*.65,flower+d*7.86+front*2.37+front.cross(d)*.74,.41,.115)
    center=flower+front*2.36
    j.bead(center,front,2.79,4.18,gold,28)
    j.hoop(center+front*1.97,front,2.79,2.79,.38,gold)
    j.bead(center+front*2.15,front,2.24,2.55,pearl,28)
    for i in range(10):
        d=right*cos(i*pi/5)+up*sin(i*pi/5)
        tip=center+d*(4.95+.68*(i%2))+front*(1.48+.6*(i%2))
        rod(center,tip,.41,.29)
        j.bead(tip,front,.71,.72,gold,10)

    # Interlocking rings suspend a carved, capped jade pear vertically.
    p=V((117.6,-2.15,1615.9))
    rod(knot,p,.96,1.41)
    j.bead(p,front,1.67,1.72,gold)
    j.hoop(p-Z*2.5,front,1.65,2.35,.54,gold)
    j.hoop(p-Z*5.93,right,1.55,2.4,.52,gold)
    cap=p-Z*9.05
    j.bead(cap,Z,1.74,1.93,gold)
    j.turn(cap,Z,[(-33.75,0),(-33.59,1.22),(-33.27,2.25),(-32.7,3.3),(-31.83,4.31),
                 (-30.74,5.24),(-29.47,5.93),(-28,6.48),(-26.42,6.77),(-24.5,6.87),
                 (-22.9,6.8),(-21,6.57),(-18,5.93),(-14,4.82),(-10,3.64),(-6.6,2.81),
                 (-4,2.36),(-2,1.99),(0,1.76),(.09,0)],jade,48)
    j.turn(cap,Z,[(-4.25,0),(-4.2,2.55),(-3.71,2.72),(-1.3,2.17),(-.35,1.68),(0,0)],gold,28)
    j.hoop(cap-Z*2.22,Z,2.36,2.36,.31,gold)
    for k in range(8):
        d=right*cos(k*pi/4)+Z.cross(right)*sin(k*pi/4)
        j.bead(cap-Z*4.64+d*2.48,(d*.185-Z).normalized(),2.04,.48,gold,10)

    uv=j.bm.loops.layers.uv.active
    for face in j.bm.faces:
        if face.material_index==jade:
            for loop in face.loops:
                x,y,z=loop.vert.co*1000
                loop[uv].uv=((x+.51*y-83)/74,(z-.23*y-1568)/79)
