"""Restore the side pleats occluded by the hands in the source scan."""
from math import sin, cos, pi, exp
import bmesh
import numpy as np

FLAPS = {'SM_Dress_09':-1, 'SM_Dress_10':1, 'SM_Dress_14':1, 'SM_Dress_17':-1}
REPAIR = {*FLAPS, 'SM_Dress_00'}


def slope(x):
    s = min(1., max(0., x))
    return s*s*(3-2*s)


def floral(u, v):
    # Mirror the intact lace repeat from Dress_00's atlas across each fold.
    a = 1-abs(1-(u % 2))
    b = 1-abs(1-(v % 2))
    return ((535+108*a)/1024, 1-(384+112*b)/1024)


def side_panel(bm, side, lower=False, back=False):
    # Sweep the upper ruffle from beneath the belt into the existing folds.
    # A second, longer return closes the side even from a low camera angle.
    uv = bm.loops.layers.uv.active
    prev = None
    cols, rows = (66,42) if not back else (30,25)
    for j in range(rows+1):
        row = []
        v = j/rows
        for i in range(cols+1):
            u = i/cols
            t = 2*u-1
            if back:
                top, edge = 894, 735+18*t+7*sin(8*u)
            elif lower:
                top, edge = 894, 599+102*t*t+16*sin(10*u+side)+12*cos(19*u)
            else:
                top, edge = 1036, 723+41*t*t+22*sin(8.5*u-side*.65)+11*cos(18*u+.5*side)
            y = top*(1-v)+edge*v
            if back:
                z = -63+t*(32+8*v)
            else:
                z = (8 if lower else 16)+t*(91 if lower else 82+25*v)+7*sin(6*u+v)*v
            width = np.interp(y,[555,630,716,776,836,874,927,976,1011,1036],
                              [224,223,221,214,211,204,187,164,141,113])
            if lower:
                width -= 5+29*(1-v)**2
            if back:
                width -= 22-14*v
            phase = (u*4.2+.15*sin(8*u+.53*side)+.16*v)*2*pi+side*.6
            fold = sin(phase)+.22*sin(2*phase-.76)+.17*cos(2*pi*u*2+v)
            depth = ((6+6*v) if lower else (3+9*v))*fold
            x = width - (z-15)**2/(255 if not lower else 306) + depth
            # Bury the two vertical edges, then turn the hem under.
            x -= (22 if back else 30)*slope((abs(t)-.66)/.34)
            x += (3 if not lower else -4)*sin(pi*v)
            x -= 2.8*slope((v-.96)/.04)
            if not lower:
                # Turn the top allowance into the corset, including the corners.
                x -= (17+24*t*t)*slope((y-979)/57)
            point = bm.verts.new(((side*x+3.5)*.001,-z*.001,y*.001))
            coord = floral(u*2.7+.08*side, v*3.1+.15*sin(4*u))
            row.append((point,coord))
            if i and prev:
                corners = [prev[i-1],prev[i],row[i],row[i-1]]
                if side<0:
                    corners.reverse()
                face = bm.faces.new([p for p,_ in corners])
                face.smooth = True
                for loop,(_,tex) in zip(face.loops,corners):
                    loop[uv].uv = tex
        prev = row


def tailor(obj, fabric):
    bm = bmesh.new()
    if obj.name in FLAPS:
        # These four fragments contained the outlines and colours of the
        # original hands. Retain the objects and their garment drivers.
        obj.data.materials[0] = fabric
        bm.loops.layers.uv.new('UVMap')
        side_panel(bm, FLAPS[obj.name], True, obj.name.endswith(('14','17')))
    else:
        bm.from_mesh(obj.data)
        uv = bm.loops.layers.uv.active
        for face in bm.faces:
            x,z,y = face.calc_center_median()*1000
            if abs(x)>112 and abs(z+12)<119 and y<1006:
                for loop in face.loops:
                    p = loop.vert.co
                    loop[uv].uv = floral(-p.y*9.2,p.z*9.2)
        # Roll the scan under both new panels, keeping the waist and
        # centre-front lace in their original positions.
        for v in bm.verts:
            x,z,y = v.co*1000
            span = slope((abs(x)-110)/38)*slope((1040-y)/95)
            inset = span*slope((111-abs(z+12))/44)
            v.co.x -= np.sign(x)*inset*.036
            # Shorten the narrow trailing strips on either side of the hem.
            v.co.z += max(0., 727-y)*slope((abs(x)-118)/42)*.00046
        for side in (-1,1):
            side_panel(bm,side)
    # Shape a shallow hollow underneath each relaxed palm, fading smoothly
    # across the folds, so the fingertips can pass on the return stroke.
    for v in bm.verts:
        x,z,y = v.co*1000
        recess = slope((y-673)/121)*slope((1009-y)/113)*slope((131-abs(z+30))/65)
        # Ease the change of slope from the fitted waist to the full skirt.
        waist = 12.5*exp(-((y-975)/41)**2)*slope((abs(x)-95)/49)
        v.co.x -= np.sign(x)*(max(0.,abs(x)-119)*.33*recess+waist)*.001
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
