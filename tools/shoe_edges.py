"""Re-last the four scanned shoes on the fitted stocking. Distances in cm."""
import bmesh
from mathutils.bvhtree import BVHTree
import numpy as np
from garment_mesh import Fabric,ang,coords,points,cast,ease,mix,smooth,unit,boundaries
from math import tau,pi

class Last:
    def __init__(self,stocking):
        # The first 145 x 80 vertices are the uninterrupted reference grid.
        rings=coords(stocking)[:145*80].reshape(145,80,3)[::-1]
        self.origin=rings.mean(1)
        delta=rings-self.origin[:,None]
        radius=np.linalg.norm(delta,axis=2)
        phi=np.arctan2(delta[:,:,0],delta[:,:,2])
        self.distance=np.array([np.interp(ang(256),p,r,period=tau) for r,p in zip(radius,phi)])
    def centers(self,h):
        return points(np.interp(h,self.origin[:,1],self.origin[:,0]),h,
                      np.interp(h,self.origin[:,1],self.origin[:,2]))
    def local(self,p):
        d=p-self.centers(p[:,1])
        return np.arctan2(d[:,0],d[:,2]),np.linalg.norm(d,axis=1)
    def radius(self,a,h):
        f=(a*256/tau)%256
        i=np.floor(f).astype(int)%256
        h=np.clip((h-5)*144/70,0,143.999)
        j=h.astype(int)
        def rho(y):return mix(self.distance[y,i],self.distance[y,(i+1)%256],f-np.floor(f))
        return mix(rho(j),rho(j+1),h-j)
    def point(self,a,h,d):
        return self.centers(h)+points(np.sin(a),0.,np.cos(a))*(d+self.radius(a,h))[:,None]

def smooth_scan(m,p,scale):
    edges=np.empty((len(m.edges),2),'i')
    m.edges.foreach_get('vertices',edges.ravel())
    i,j=np.vstack((edges,edges[:,::-1])).T
    w=1./np.maximum(np.linalg.norm(p[i]-p[j],axis=1),.016)
    w=w/np.bincount(i,w)[i]
    for _ in range(4):
        target=np.column_stack([np.bincount(i,weights=w*q[j]) for q in p.T])
        p=mix(p,target,scale[:,None])
    return p

def square(g,s,base):
    # Gold frame and a shaped tongue follow the slope of the original vamp.
    x=s*10.11
    center=np.array([x,5.66,7.78])
    right=unit(np.array([1.,0.,-.126*s]))
    normal=unit(np.array([.098*s,.728,.68]))
    along=unit(np.cross(normal,right))
    def rounded(w,h,r):
        p=[]
        for sign,other,a in ((1,1,0),(-1,1,1),(-1,-1,2),(1,-1,3)):
            t=np.linspace(a*pi/2,(a+1)*pi/2,9)
            u=(w-r)*sign+r*np.cos(t)
            v=(h-r)*other+r*np.sin(t)
            p.extend(center+u[:,None]*right+v[:,None]*along-(.065*u**2)[:,None]*normal)
        return np.array(p)
    # A narrow leather pad encloses the whole irregular scanned fitting.
    pad=rounded(1.56,1.27,.28)
    lo,hi=g.loft([mix(center,pad,k)+normal*z for k,z in
            [(1.,-.51),(1.,.03),(.98,.115),(.89,.158),(.35,.171),(.07,.171)]],
           [base*k for k in [.54,.79,1.,1.15,.92,.88]])
    g.faces.extend([lo[::-1].tolist(),hi.tolist()])
    gold=np.array([.842,.566,.223])
    g.cord(rounded(1.29,.961,.212)+normal*.262,.154,.142,gold,normal,14)

def bit(g,s,base):
    # A connected silver horsebit. The two rings are seated on a saddle strap.
    origin=np.array([s*9.98,12.84,7.16])
    axis=unit(np.array([1.,-.12*s,-.11*s]))
    n=unit(np.array([.146*s,.619,.774]))
    up=unit(np.cross(n,axis))
    silver=np.array([.66,.635,.604])
    # Fit a quadratic saddle directly to the vamp, before constructing the clasp.
    tree=BVHTree.FromPolygons(g.p,g.faces)
    x,y=np.meshgrid(np.linspace(-2.63,2.63,26),np.linspace(-1.1,.31,12))
    x=x.ravel()
    y=y.ravel()
    start=origin+x[:,None]*axis+y[:,None]*up
    z=(cast(tree,start+n*3,np.broadcast_to(-n,start.shape),6)-start)@n
    q=np.isfinite(z)
    coef=np.linalg.lstsq(np.stack([x*x,x,y,x*y,x*0+1],1)[q],z[q],rcond=None)[0]
    def seat(x,y,offset):
        d=coef[0]*x*x+coef[1]*x+coef[2]*y+coef[3]*x*y+coef[4]
        return origin+x[...,None]*axis+(y-.27)[...,None]*up+(offset+d)[...,None]*n
    for side in [-1,1]:
        rows=[];colors=[]
        # Leather tabs close through the outer ends of the metal rings.
        for xx,hh in [(2.22,-.38),(2.23,.055),(2.32,.306),(2.41,.39),(2.58,.391),(2.72,.29),(2.93,.037),(3.,-.65)]:
            t=ang(20)
            dy=np.tanh(np.sin(t)*2.4)*.365
            rows.append(seat(np.array(side*xx),dy,hh+np.cos(t)*.065))
            colors.append(base*1.18)
        lo,hi=g.loft(rows,colors,flipped=side<0)
        g.faces.extend([lo.tolist() if side<0 else lo[::-1].tolist(),hi[::-1].tolist() if side<0 else hi.tolist()])
    a=ang(64)
    for side in [-1,1]:
        path=seat(side*(1.96+.507*np.cos(a)),.715*np.sin(a),.146)
        g.cord(path,.108,.105,silver,n)
    rings=[];colors=[]
    for x,r,h in [(-1.79,.08,.24),(-1.62,.19,.29),(-1.48,.2,.36),(-1.31,.131,.41),
                  (-.43,.123,.405),(-.32,.224,.416),(-.17,.225,.413),(-.108,.145,.405),
                  (.108,.145,.405),(.17,.225,.413),(.32,.224,.416),(.43,.123,.405),
                  (1.31,.131,.41),(1.48,.2,.36),(1.62,.19,.29),(1.79,.08,.24)]:
        t=ang(16)
        rings.append(seat(np.array(x),np.array(0.),h-.152)+r*(np.cos(t)[:,None]*n+np.sin(t)[:,None]*up))
        colors.append(silver)
    lo,hi=g.loft(rings,colors,flipped=True)
    g.faces.extend([lo.tolist(),hi[::-1].tolist()])

def shoe(o,stocking,side,loafer):
    s=1 if side else -1
    last=Last(stocking)
    p=coords(o)
    loop,=boundaries(o)
    a0,d=last.local(p[loop])
    grid=ang(192)
    # Use a low-pass fit in stocking coordinates, including the slope of the instep.
    h=p[loop,1]
    samples=np.array([np.median(h[np.argsort(abs((a0-a+pi)%tau-pi))[:11]]) for a in grid])
    top=smooth(samples,36 if loafer else 26)
    margin=.31 if loafer else .25
    if loafer:
        # A higher tongue, a dipped side and a well-fitted heel counter.
        top+=.17
    else:
        top=np.maximum(6.08,top+.10)
        top=smooth(top,10)
    base=np.array([.009,.0082,.0081] if loafer else [.016,.012,.010])
    # Polish noise in the leather but retain the outsole and toe stitching.
    x,y,z=p.T
    deco=ease(3.,1.93,abs(x-10*s))*ease(4.8,6.86,z)*ease(10.,8.,z)*ease(3.2,4.7,y)
    p=smooth_scan(o.data,p,.143+.49*deco)
    if not loafer:
        # Ease the old cast square into the vamp beneath the new hardware.
        normal=unit(np.array([.098*s,.728,.68]))
        center=np.array([s*10.11,5.66,7.78])
        loc=p-center
        delta=loc@normal
        flat=ease(.9,-.08,delta)*ease(-1.4,-.53,delta)*ease(2.63,1.36,abs(loc[:,0]))*ease(2.43,1.18,abs(loc@unit(np.array([0,.68,-.728]))))
        p-=normal*(flat*np.maximum(0.,delta+.31+.06*loc[:,0]**2))[:,None]
    a,r=last.local(p)
    hh=p[:,1]
    rim=np.interp(a,grid,top,period=tau)
    excess=r-last.radius(a,hh)
    influence=ease(4.63,5.45,hh)
    if loafer:influence=ease(4.23,5.17,hh)
    # Grow undersized quarters around the stocking. Preserve the last and soles.
    gap=.215 if loafer else .163
    extra=np.maximum(0.,gap-excess)*influence
    p+=points(np.sin(a),0.,np.cos(a))*extra[:,None]
    # Turn the end of the scanned upper into the new rolled binding.
    # The ordered seam is re-spaced before the return to avoid spurs.
    bm=bmesh.new();bm.from_mesh(o.data)
    bm.verts.ensure_lookup_table()
    starts=bm.verts[loop[0]]
    edge=next(e for e in starts.link_edges if e.other_vert(starts).index==loop[1])
    rev=edge.link_loops[0].vert==starts
    bm.free()
    if rev:loop=loop[::-1]
    phi=np.unwrap(a[loop])
    slope=1 if phi[-1]>phi[0] else -1
    step=slope*tau/len(phi)
    t=np.arange(len(phi))*step
    phi=t+smooth(phi-t,25)
    for _ in range(50):
        bad=(np.roll(phi-t,-1)-(phi-t)+step)*slope<.17*abs(step)
        if not bad.any():break
        phi=np.where(bad|np.roll(bad,1),t+smooth(phi-t),phi)
    level=np.interp(phi,grid,top,period=tau)
    p[loop]=last.point(phi,level-.204,margin-.06)
    x,y,z=p.T
    tone=.90+.08*ease(1.,5.,y)
    tone*=1.-.37*ease(1.4,.52,y)
    if loafer:
        tone*=1.-.35*ease(3.9,3.15,y)
    f=Fabric()
    f.add(p,tone[:,None]*base)
    f.faces=[tuple(poly.vertices) for poly in o.data.polygons]
    prev=loop
    for dh,rad,v in [(-.16,margin+.035,.69),(-.092,margin+.076,.89),
                  (-.017,margin+.062,1.09),(.041,margin+.005,1.13),(.058,margin-.058,1.),
                  (.052,.082,.74),(.012,.004,.58),(-.073,-.096,.45),(-.24,-.14,.42)]:
        ids=f.add(last.point(phi,level+dh,rad),base*v)
        f.bridge(prev,ids)
        prev=ids
    if loafer:bit(f,s,base)
    else:square(f,s,base)
    f.assign(o,.44 if not loafer else .51)
