"""Soft knuckle weights on the shared hands. Rest pose is the original scan."""
import numpy as np

# Hand-local hinge origins in millimetres. The thumb lies on the +Z side.
DIGITS = {
    'thumb':  (215,851,64),
    'index':  (247,821,56),
    'middle': (246,819,40),
    'ring':   (242,819,24),
    'little': (236,818,9)
}


def build(bone):
    for side,s in [('L',1),('R',-1)]:
        for name,(x,y,z) in DIGITS.items():
            centre=(s*x,y,z+(13 if s<0 else 0))
            bone(side+'_'+name,side+'_hand',centre,(s*x,y-38,centre[2]))


def paint(name,xyz,hand,smooth,put):
    side='L' if name in ('Hand_0','Dress_11') else 'R'
    x,y,z=xyz.T
    # The web of the thumb curves in toward the palm. Follow its actual
    # diagonal in the scan, avoiding any split at a UV seam.
    z=z-(.013 if side=='R' else 0.)
    thumb=smooth(.059,.071,z+.45*(.230-abs(x)))*(1-smooth(.824,.868,y))
    fingers=(1-thumb)*(1-smooth(.794,.843,y))
    put(side+'_thumb',hand*thumb)
    left=np.ones_like(y)
    for digit,edge in [('index',.049),('middle',.032),('ring',.016)]:
        split=smooth(edge-.005,edge+.005,z)
        put(side+'_'+digit,hand*fingers*(left*split))
        left*=1-split
    put(side+'_little',hand*fingers*left)
    return hand*(1-thumb-fingers)


def gesture(rotations,rotate,extend,carry,soften):
    # Open the thumb and fan the fingertips during approach. Release the
    # little finger last. Let the other hand soften slightly with the torso.
    for side,s in [('L',1),('R',-1)]:
        for i,(digit,spread,open_angle) in enumerate(zip(DIGITS,
                    (-11.5,-4.2,-.8,1.7,6.1),(1.,1.2,.3,1.3,4.9))):
            placed=extend if s>0 else 0.
            sweep=carry*(1-.14*i) if s>0 else 0.
            curl=soften*(.8+.27*i)
            rotations[side+'_'+digit]=rotate(spread*(placed+.38*sweep),
                s*(-4.5 if i==0 else .55)*placed,
                s*(placed*open_angle+sweep*(4.1+i*.64)-curl))
