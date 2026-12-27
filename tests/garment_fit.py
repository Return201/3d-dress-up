"""Geometry checks on the fitted 01 + 02 masters, independent of the viewer."""
import sys
from pathlib import Path
import bpy,bmesh
import numpy as np
from math import cos,sin,tau

root=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root/'tools'))
from garment_mesh import ang,boundaries,coords,surface
from shoe_edges import Last

bpy.ops.wm.open_mainfile(filepath=str(root/'outputs'/'Wardrobe.blend'))
def item(n):
    return bpy.context.scene.objects['SM_'+n]
def group(names):
    return [item(n) for n in names.split()]
def bvh(names):
    return surface(*group(names))

def check_band(label,tree,heights,center,maxdist,divisions=240):
    misses=[]
    for h in heights:
        x,z=center(h)
        for a in ang(divisions):
            q=tree.ray_cast((x,h,z),(sin(a),0,cos(a)),maxdist)[0]
            if q is None:misses.append((round(float(h),3),round(float(a),3)))
    print(label,'sampled',len(heights)*divisions,'missing',len(misses),misses[:2],misses[-2:],flush=True)
    return len(misses)

def inspect(name):
    o=item(name)
    bm=bmesh.new()
    bm.from_mesh(o.data)
    contour=sum(e.is_boundary for e in bm.edges)
    bad=sum(len(e.link_faces)>2 or e.is_wire or (e.is_manifold and not e.is_contiguous) for e in bm.edges)
    bm.free()
    assert not bad,(name,bad)
    return contour

# Distinct tones on both clavicles, with the clean neckline free of dark scan remnants.
shoulder=item('Sweater_20')
x,y,z=coords(shoulder).T
color=shoulder.data.color_attributes.active_color
assert color and color.domain=='POINT'
green=np.array([v.color[1] for v in color.data])
for side in (-1,1):
    band=(z>.7)&(y>138.25)&(y<141.75)&(side*x>2)&(side*x<10.5)
    lo,hi=np.quantile(green[band],[.1,.9])
    assert .18<lo<hi<.56 and hi-lo>.03,('lost clavicle detail',side,lo,hi)
    print('PASS clavicle',side,'tone spread',round(float(hi-lo),3))

tops=['Jacket Bodice Sleeve_0 Sleeve_1 Detail_13 Detail_18 Detail_19 Detail_21 Detail_22 Detail_23 Detail_24',
      'Sweater_01 Sweater_20']
skirts=['Skirt Belt Detail_20','Pleat_Panels Pleat_Waist']
missing=0
for i,top in enumerate(tops):
    for j,bottom in enumerate(skirts):
        tree=bvh(top+' '+bottom+(' Sash' if i and not j else ''))
        missing+=check_band('waist %d-%d'%(i,j),tree,np.arange(96.11,110.93,.185),lambda h:(0,2.7),17.)
    missing+=check_band('shoulder %d'%i,bvh(top),np.arange(111.05,141.53,.261),lambda h:(0,.8),25.)
    heights=np.arange(73.1 if i==0 else 64.,98.7,.31)
    missing+=check_band('skirt %d'%i,bvh(skirts[i]),heights,lambda h:(0,1.),26.)
    for j in range(2):
        hand='Hand_'+str(j)
        s=1 if j==0 else -1
        sleeve=['Sleeve_'+str(j)+' Detail_'+('16' if j==0 else '14'),'Sweater_0'+str(j+4)+' Rib_'+('L' if j==0 else 'R')][i]
        missing+=check_band('cuff %d-%d'%(i,j),bvh(sleeve+' '+hand),np.arange(87.26,103.,.084),
                lambda h:(s*(22.6-.227*(h-88)),(3.56 if j==0 else 4.79)-.226*(h-88)),7.5,240)
        skirt_tree=bvh(skirts[i])
        intersect=skirt_tree.overlap(bvh(hand))
        assert not intersect,('hand through skirt',i,j,len(intersect))
        cuff=sleeve.split()[1]
        assert not inspect(cuff)
        assert len(boundaries(item(hand)))==1
        shoe=('Shoe_'+str(j) if i==0 else 'Loafer_0'+str(j+6))
        mesh=item(shoe)
        inspect(shoe)
        last=Last(item('Stocking_'+str(j)))
        p=coords(mesh)
        loop,=boundaries(mesh)
        edge=p[loop]
        theta,rad=last.local(edge)
        allowance=rad-last.radius(theta,edge[:,1])
        assert np.all(allowance<-.08),(shoe,allowance.max())
        upper=surface(mesh)
        uncovered=0
        worst=0.
        count=0
        angles=ang(240)
        for a,rim in zip(angles,np.interp(angles,theta,edge[:,1],period=tau)):
            d=(sin(a),0,cos(a))
            hs=np.linspace(5.43,rim,36)
            for origin,r in zip(last.centers(hs),last.radius(np.full(len(hs),a),hs)):
                hit=upper.ray_cast(origin+np.array(d)*18.,tuple(-x for x in d),18.)[0]
                gap=-r if hit is None else np.linalg.norm(np.array(hit)-origin)-r
                uncovered+=int(gap<-.01)
                count+=1
                worst=min(worst,float(gap))
        assert uncovered==0,(shoe,uncovered,worst)
        print(shoe,'fitted opening',len(edge),'under surface',round(float(allowance.max()),2),'cm, covered',count-uncovered,'/',count,'worst',worst)
assert missing==0,missing
print('PASS no missing coverage on the four waist combinations, shoulders, skirts, wrists or shoe openings')
