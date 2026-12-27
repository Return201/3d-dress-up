"""Procedural retopology for the closed pleated panels, sash and knitted cuffs (cm)."""
import bpy, numpy as np
from math import cos, sin, tau, pi
def shell(name,group,rings,color):
    # Parameters travel from the hem to the waist. Give folds real thickness.
    n=len(rings[0])
    assert all(len(r)==n for r in rings)
    verts=[(x*.01,-z*.01,y*.01) for ring in rings for x,y,z,gain in ring]
    faces=[]
    for j in range(len(rings)-1):
        for i in range(n):
            a=j*n+i
            b=j*n+(i+1)%n
            faces.append((a,b,b+n,a+n))
    if name in ('Sash','Pleat_Waist'):
        last=(len(rings)-1)*n
        for i in range(n):
            j=(i+1)%n
            faces.append((last+i,last+j,j,i))
    mesh=bpy.data.meshes.new('Geo_'+name)
    mesh.from_pydata(verts,[],faces)
    mesh.update()
    mesh.polygons.foreach_set('use_smooth',np.ones(len(faces),dtype=bool))
    attr=mesh.color_attributes.new(name='Color',type='FLOAT_COLOR',domain='POINT')
    attr.data.foreach_set('color',np.array([(g,g,g,1) for r in rings for x,y,z,g in r],dtype='f').ravel())
    mesh.color_attributes.active_color=attr
    mat=bpy.data.materials.new('MAT_'+name)
    mat.use_nodes=True
    shader=next(n for n in mat.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    shader.inputs['Base Color'].default_value=(*color,1)
    shader.inputs['Roughness'].default_value=.73
    shader.inputs['Specular IOR Level'].default_value=.23
    mat.diffuse_color=(*color,1.)
    mesh.materials.append(mat)
    obj=bpy.data.objects.new('SM_'+name,mesh)
    group.objects.link(obj)
    obj.select_set(True)
    return obj
def pleats(group):
    # The parted scan is interrupted at both wrists. Redrape eighteen box pleats
    # from the fitted waist to a continuous hem, with a folded-under return.
    rings=[]
    knots=[0,.12,.30,.52,.73,.9,1]
    for t,lip,gain in [(.975,-.60,.48),(.996,-.57,.55),(1.001,-.48,.62),(1.004,-.296,.70),(1.004,-.131,.83),(1.002,-.043,.9),(.999,-.003,.97),(.996,0,1),(.991,0,1),(.987,-.012,.88),(.984,0,1)]+[(i/48,0,1) for i in range(47,-1,-1)]:
        row=[]
        rx=np.interp(t,knots,[13.33,15.74,18.26,19.94,21.35,22.58,23.15])
        rz=np.interp(t,knots,[9.91,11.59,13.54,14.51,15.17,15.84,16.15])
        cz=np.interp(t,knots,[2.72,1.98,1.18,.77,.7,.61,.55])
        for i in range(18):
            for a,r,shade in [(0,-1,.48),(.097,-.99,.57),(.13,-.83,.61),(.128,-.49,.69),(.099,-.21,.75),(.106,-.05,.9),(.144,0,.94),(.27,.014,1),(.49,.032,.97),(.66,.024,.91),(.78,-.012,.87),(.84,-.043,.95),(.865,-.17,.85),(.83,-.58,.68),(.845,-.88,.53),(.9,-.98,.33)]:
                phi=tau*(i+a-.5)/18
                swing=.012*sin(phi*5+.3)+.01*cos(phi*3+1.1)
                w=.38+1.09*t
                rr=r*w+lip+(.27*sin(5*phi+1.7*t)+.14*sin(phi*6+.55))*t
                theta=phi+swing*(t+.15)+.014*t*t*cos(phi*6)
                x=(rx+rr)*sin(theta)
                y=100.3-38.03*t+t*t*(.5*cos(3*phi-.55)+.41*cos(2*phi+1)+r*.064)
                z=cz+(rz+rr)*cos(theta)
                row.append((x,y,z,gain*shade*(.94+.06*sin(i*2.6))))
        rings.append(row)
    shell('Pleat_Panels',group,rings,(.034,.034,.041))
    belt(group,False)
def belt(group,jade):
    rings=[]
    # The shorter sash covers the original hidden scan seam under the sweater.
    bands=[(99.2,-.25,.53),(99.15,.02,.54),(99.23,.14,.81),(99.39,.18,.95),(99.62,.15,.97),(99.81,.14,.74),(99.92,.13,.88),(100.06,.13,1),(101.9,.11,1),(103.04,.075,.95),(103.17,.064,.92),(103.22,.038,.79),(103.28,.055,.95),(103.42,.052,1),(103.59,.024,.95),(103.69,-.046,.85),(103.74,-.21,.74),(103.72,-.47,.68),(103.49,-.61,.62),(99.31,-.59,.5)]
    for y,d,g in bands:
        rx=13.97-(y-100)*.413+(1.21 if jade else 0)
        rz=10.47-(y-100)*.208+(.56 if jade else 0)
        cz=2.71+(y-100)*.054
        back=0 if jade else .48*min(1,max(0,(y-101.2)/2.1))
        rings.append([((rx+d)*sin(a),y+.23*cos(2*a+.27),cz+(rz+d)*cos(a)+back*max(0,-cos(a))**4,g) for a in np.arange(128)*tau/128])
    shell('Sash' if jade else 'Pleat_Waist',group,rings,(.013,.036,.03) if jade else (.031,.031,.037))
def cuff(group,s):
    # The fitted cuff mesh is generated from the new sleeve profile in
    # knitted_edges.sleeve. Register an empty material slot for that object.
    name='Rib_'+('L' if s>0 else 'R')
    mesh=bpy.data.meshes.new('Geo_'+name)
    material=bpy.data.materials.new('MAT_'+name)
    material.use_nodes=True
    mesh.materials.append(material)
    ob=bpy.data.objects.new('SM_'+name,mesh)
    group.objects.link(ob)
    ob.select_set(True)