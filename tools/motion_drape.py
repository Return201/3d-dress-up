"""Low resolution cloth controls shared by native and browser skinning."""
import json
from math import cos, sin, tau
from pathlib import Path
import subprocess

import numpy as np
from mathutils import Matrix, Vector

# Surveyed ellipses in mm. Row zero is pinned, with no extra deform bones.
RINGS = [(900,180,134,10),(810,201,145,8),(710,217,152,6),
         (610,228,160,7),(512,231,167,10)]
COLUMNS = 16
SKIRTS = {'Skirt','Detail_20','Pleat_Panels','Dress_Hem_0','Dress_Hem_1'}
SKIRTS.update('Dress_'+s for s in ('00','04','09','10','12','14','15','16','17'))
SLEEVES = {'Sleeve_0':'L','Sleeve_1':'R','Sweater_04':'L','Sweater_05':'R'}
NODES = []
SPEC = {'columns':COLUMNS,'rows':len(RINGS),'nodes':NODES}
COLLIDERS = [s+'_'+j for s in ('L','R') for j in ('hand','middle_tip','thigh','shin')]


def knot(row,col):
    return f'drape_{row}_{col:02d}' if row else 'skirt'


def build(bone,pivots):
    NODES.clear()
    def node(key,parent,xyz):
        if key:
            x,y,z=xyz
            bone(key,parent,xyz,(x,y-12,z))
        offset=Vector(xyz)*.001-pivots[parent]
        NODES.append([key,parent,*(round(v,7) for v in offset)])
    for row,(height,width,depth,z) in enumerate(RINGS):
        for col in range(COLUMNS):
            a=tau*col/COLUMNS
            node(knot(row,col) if row else None,'skirt',
                 (width*cos(a),height,z+depth*sin(a)))
    # Keep the shoulders, elbow crease and cuffs fixed to the tailored fit.
    for s,sign in [('L',1),('R',-1)]:
        node('sleeve_'+s+'_upper',s+'_arm',(155*sign,1201,-6))
        node('sleeve_'+s+'_lower',s+'_forearm',(196*sign,1008,13 if sign==1 else 24))


def skirt_weights(y,x,z,amount,put):
    # Bilinear skin coordinates are measured on the common cage. All lace,
    # lining, gold trim and UV duplicates thus move together, including at 2π.
    h,rx,rz,offset=np.array(RINGS[::-1],float).T*.001
    u=(np.arctan2((z-np.interp(y,h,offset))/np.interp(y,h,rz),
                  x/np.interp(y,h,rx))*(COLUMNS/tau))%COLUMNS
    v=np.interp(y,h,np.arange(len(h))[::-1])
    put('skirt',amount*np.maximum(1-v,0))
    for row in range(1,len(RINGS)):
        w=amount*np.maximum(1-abs(v-row),0.)
        for col in range(COLUMNS):
            gap=abs(u-col)
            put(knot(row,col),w*np.maximum(1-np.minimum(gap,COLUMNS-gap),0))


def sleeve_weights(name,portion,key,y,ax,smooth,put):
    side=SLEEVES.get(name)
    if side and key in (side+'_arm',side+'_forearm'):
        upper=key.endswith('_arm')
        low,centre,high=(1.144,1.19,1.233) if upper else (.963,1.002,1.044)
        influence=smooth(low,centre,y)*(1-smooth(centre,high,y))
        if upper:
            # The embroidery scan contains folded triangles close to the
            # axilla. Pin the inside seam and let the outside drape freely.
            influence*=smooth(.130,.169,ax)
        if name.startswith('Sleeve_'):
            influence*=.62
        put('sleeve_'+side+('_upper' if upper else '_lower'),portion*influence)
        portion=portion*(1-influence)
    put(key,portion)


def bake(samples,pivots,parents,fps):
    """Run the very same fixed-step solver as the site, offline, at build time."""
    sources={parent for _,parent,*_ in NODES}.union(COLLIDERS)
    frames=[]
    for rotations,displacements in samples:
        world={}
        def matrix(key):
            if key not in world:
                parent=parents[key]
                offset=pivots[key]+displacements[key]
                if parent:
                    offset-=pivots[parent]
                local=Matrix.Translation(offset) @ rotations[key].to_matrix().to_4x4()
                world[key]=matrix(parent) @ local if parent else local
            return world[key]
        frames.append({key:[v for column in matrix(key).col for v in column] for key in sources})
    job={'spec':SPEC,'frames':frames,'fps':fps}
    script=Path(__file__).with_name('drape_bake.mjs')
    result=subprocess.run(['node',str(script)],input=json.dumps(job),stdout=subprocess.PIPE,
                          check=True,text=True,encoding='utf8')
    data=json.loads(result.stdout)
    assert len(data)==len(samples)
    for (_,offsets),values in zip(samples,data):
        for i,(key,*_) in enumerate(NODES):
            if key:
                offsets[key]=Vector(values[3*i:3*i+3])
