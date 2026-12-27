"""Digit chains in Y-up scan coordinates (mm). No change to the bind pose."""
import numpy as np

# Base, proximal and distal hinges, fingertip. For the thumb these start at
# the saddle joint. Survey both scans independently before mirroring X.
LANDMARKS = {
    'L': {
        'thumb':  [(215,851,64),(222,830,73),(226,810,76),(227,792,85)],
        'index':  [(247,821,56),(250,790,57),(244,769,56),(240,750,55)],
        'middle': [(246,819,40),(246,786,40),(234,767,39),(229,748,41)],
        'ring':   [(242,819,24),(242,791,24),(233,775,25),(226,762,29)],
        'little': [(236,818,9), (236,800,9), (228,788,11),(224,779,13)]
    },
    'R': {
        'thumb':  [(216,853,76),(222,831,82),(224,812,84),(225,795,91)],
        'index':  [(247,823,70),(247,794,70),(240,774,70),(236,755,66)],
        'middle': [(246,822,53),(242,790,54),(232,771,54),(225,755,51)],
        'ring':   [(243,821,37),(237,795,38),(227,776,39),(222,762,40)],
        'little': [(238,821,23),(233,805,24),(224,793,26),(222,784,29)]
    }
}
SEGMENTS = ('','_mid','_tip')


def build(bone):
    for side,digits in LANDMARKS.items():
        sign=1 if side=='L' else -1
        for name,points in digits.items():
            chain=[(sign*x,y,z) for x,y,z in points]
            parent=side+'_hand'
            for suffix,p,q in zip(SEGMENTS,chain,chain[1:]):
                key=side+'_'+name+suffix
                bone(key,parent,p,q)
                parent=key


def paint(name,xyz,hand,smooth,put,labels):
    """Blend along each centreline, including the web between adjacent fingers."""
    side='L' if name in ('Hand_0','Dress_11') else 'R'
    x,y,z=xyz.T*1000.
    x=abs(x)
    paths=LANDMARKS[side]
    # Assign by distance to the curved centreline, not a constant Z slice.
    # This keeps the tips of the ring and middle finger independent.
    distances=[]
    for points in paths.values():
        px,py,pz=np.array(points[::-1]).T
        distances.append(np.hypot(x-np.interp(y,py,px),z-np.interp(y,py,pz)))
    dist=np.array(distances)
    shares=1-smooth(0.,np.where(y>802,9.,4.),dist-dist.min(axis=0))
    shares/=shares.sum(axis=0)
    # A topology tag follows the free phalanges even where successive
    # fingers pass close together. Fall back to the smooth palm weights
    # at the joined web and on the unmodified thumb.
    isolation=(labels>0)*(1-smooth(806.,813.,y))
    shares*=1-isolation
    for i,part in enumerate(shares):
        part+=isolation*(labels==i+1)
    remaining=np.ones_like(hand)
    for (digit,points),part in zip(paths.items(),shares):
        width=18 if digit=='thumb' else 16
        proximal,mid,tip=(1-smooth(p[1]-w,p[1]+w,y)
                            for p,w in zip(points,(width,9,6)))
        assigned=part*proximal
        remaining-=assigned
        for suffix,w in zip(SEGMENTS,(1-mid,mid*(1-tip),mid*tip)):
            put(side+'_'+digit+suffix,hand*assigned*w)
    return hand*np.maximum(remaining,0.)


def gesture(rotations,rotate,extend,carry,soften):
    """Uncurl through the reach. The last two joints settle after the palm."""
    for side,s in [('L',1),('R',-1)]:
        for i,(digit,spread,open_angle) in enumerate(zip(LANDMARKS[side],
                    (-11.5,-2.75,-.6,1.25,4.35),(1.,1.2,.3,1.3,4.9))):
            placed=extend if s>0 else 0.
            sweep=carry*(1-.14*i) if s>0 else 0.
            curl=soften*(.8+.27*i)
            key=side+'_'+digit
            rotations[key]=rotate(spread*(placed+.38*sweep),
                s*(-4.5 if i==0 else .55)*placed,
                s*(placed*open_angle+sweep*(4.1+i*.64)-curl))
            # The thumb flexes across the palm. The others close towards -X
            # on the character's left. Positive local Z extends a left digit.
            a=(.95+.16*i)*curl
            mid=(7.8+i*.85)*sweep+(1.5,2.5,3.6,2.3,1.2)[i]*placed-a
            tip=(4.3+i*.63)*sweep*placed+.46*mid-.21*a
            if i==0:
                rotations[key+'_mid']=rotate(-.76*mid,s*.18*mid,s*.38*mid)
                rotations[key+'_tip']=rotate(-.83*tip,0,s*.55*tip)
            else:
                rotations[key+'_mid']=rotate(0,0,s*mid)
                rotations[key+'_tip']=rotate(0,0,s*tip)
