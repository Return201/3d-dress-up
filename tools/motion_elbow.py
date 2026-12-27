"""Curved elbow deformation for Yulan. All vectors use Y-up metres.

Each cross-section has its own rigid frame. The centreline meets the upper
arm and forearm tangentially. A wider sleeve needs a larger inside radius
and different centre offsets than a bare arm.
"""
from math import sin, cos, tan
import numpy as np
from mathutils import Vector, Quaternion

# Bend half-width, followed by surveyed section centres (height, X, Z) in mm.
PROFILES = {
    'L': (57, [(980,200,16),(1040,184,7),(1070,176,2),(1100,168,-3),
               (1130,162,-3),(1160,156,-1),(1190,150,1)]),
    'knit': (76, [(980,205,15),(1010,198,21),(1040,193,16),(1070,183,-1),
                  (1100,176,-14),(1130,169,-19),(1160,164,-24),(1190,161,-24)]),
    'dress': (49, [(980,203,17),(1035,184,1),(1075,171,-12),(1112,161,-21),
                   (1130,158,-23),(1188,154,-22)])
}
MESHES = {'Sleeve_0':'L','Sweater_04':'knit','Dress_11':'dress'}
SECTIONS = {}
COUNT = 10


def build(add_bone, pivots):
    elbow = pivots['L_forearm']
    for name,(half,profile) in PROFILES.items():
        h,x,z = np.asarray(profile).T
        for i in range(COUNT+1):
            k = name+'_arc_'+str(i)
            t = i/COUNT
            y = elbow.y*1000+(1-2*t)*half
            centre = (np.interp(y,h,x),y,np.interp(y,h,z))
            add_bone(k,'L_arm',centre,(centre[0],y-8,centre[2]))
            SECTIONS[k] = name,t


def deform(name,y):
    # Quadratic B-spline weights keep the derivative continuous at every
    # section. End supports blend into the rigid parts of the two limbs.
    half = PROFILES[name][0]*.001
    u = (.5+(1.094-y)/(2*half))*COUNT
    taper = np.maximum(abs(u-COUNT*.5)-COUNT*.5,0)
    u = np.clip(u,0,COUNT) + np.sign(u-COUNT*.5)*taper*.41
    for i in range(-1,COUNT+2):
        delta = abs(u-i)
        if i==-1:
            delta = np.where(u<-1,0,delta)
            key = 'L_arm'
        elif i==COUNT+1:
            delta = np.where(u>COUNT+1,0,delta)
            key = 'L_forearm'
        else:
            key = name+'_arc_'+str(i)
        value = np.where(delta<.5,.75-delta**2,.5*np.maximum(0,1.5-delta)**2)
        if i==-1:
            value = np.where(u<-.5,1-.5*np.maximum(0,u+1.5)**2,value)
        elif i==COUNT+1:
            value = np.where(u>COUNT+.5,1-.5*np.maximum(0,COUNT+1.5-u)**2,value)
        yield key,value


def sweep(pivots, rotations, translations):
    a,e,w = (pivots['L_'+k] for k in ('arm','forearm','hand'))
    upper = (e-a).normalized()
    down = Vector((0.,-1.,0.))
    for name,(half,_) in PROFILES.items():
        fore = rotations[name+'_forearm']
        lower = fore @ (w-e).normalized()
        angle = upper.angle(lower)
        strength = min(1.,max(0.,(angle-.45)/1.05))
        strength = strength*strength*(3.-2.*strength)
        radius = .001*half/tan(max(1.e-4,angle*.5))
        axis = upper.cross(lower).normalized()
        inward = axis.cross(upper)
        start = e-upper*(half*.001)
        # The scanned garments do not share exactly the same axis as the
        # bones. Continue the centre offset from each rigid sleeve section
        # into the arc, with a flat derivative at either tangent.
        pre = pivots[name+'_arc_0']-start
        post = fore @ (pivots[name+'_arc_'+str(COUNT)]-e)-lower*(half*.001)
        q0 = down.rotation_difference(upper)
        q1 = fore @ down.rotation_difference((w-e).normalized())
        # Isolate pronation from the hinge. Delay the forearm roll until
        # past the crease so the elbow itself bends in a single plane.
        roll = (Quaternion(axis,angle) @ q0).inverted() @ q1
        for i in range(COUNT+1):
            key = name+'_arc_'+str(i)
            t = i/COUNT
            theta = t*angle
            p = start+radius*(upper*sin(theta)+inward*(1-cos(theta)))
            q = Quaternion(axis,theta) @ q0 @ Quaternion().slerp(roll,t*t*(3-2*t))
            centre = pivots[key]
            resting = Quaternion().slerp(fore,t)
            moved = e+resting @ (centre-e)
            edge = abs(2*t-1)
            edge = edge*edge*(3-2*edge)
            p += (pre if t<.5 else post)*edge*(.59 if name=='knit' else .84)
            q = q.slerp(resting,edge*.68)
            translations[key] = moved.lerp(p,strength)-centre
            rotations[key] = resting.slerp(q,strength)
