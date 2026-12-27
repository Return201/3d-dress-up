"""Build the portrait stage in an isolated Blender background process.

Run from the project root with blender -b -t 8 --factory-startup
--python-exit-code 1 -P tools/studio.py [-- previews].
All dimensions in metres. +Z is up. Cameras look along +Y towards the paper.
"""
from pathlib import Path
import bpy
import math as M
import sys
from mathutils import Vector as V, Matrix
from math import pi, sin, cos

ROOT = Path(__file__).resolve().parents[1]
ASSETS, OUT, TMP = (ROOT / name for name in ('assets', 'outputs', 'work'))
OUT.mkdir(exist_ok=True)
TMP.mkdir(exist_ok=True)
if not bpy.app.background or bpy.data.filepath:
    raise RuntimeError('Start a fresh, isolated background process for the studio build')
bpy.ops.wm.read_factory_settings(use_empty=True)
s = bpy.context.scene
s.name = 'Yulan | Studio 01'
s.unit_settings.system = 'METRIC'
s.render.resolution_x, s.render.resolution_y = 1920, 1200
s.render.resolution_percentage = 100
s.render.image_settings.file_format = 'PNG'
s.render.image_settings.color_mode = 'RGB'
s.render.film_transparent = False
s.render.engine = 'CYCLES'
s.cycles.samples = 64
s.cycles.use_denoising = True
s.cycles.max_bounces = 5
s.cycles.diffuse_bounces = 2
s.cycles.glossy_bounces = 3
s.cycles.use_adaptive_sampling = True
s.cycles.adaptive_threshold = .022
s.view_settings.view_transform = 'AgX'
s.view_settings.exposure = -.76
s.view_settings.look = 'AgX - Medium High Contrast'
s.world = bpy.data.worlds.new('World_Studio')
s.world.use_nodes = True
world = next(n for n in s.world.node_tree.nodes if n.type == 'BACKGROUND')
world.inputs[0].default_value = (.72, .77, .84, 1)
world.inputs[1].default_value = .16
bpy.context.preferences.filepaths.save_version = 0
bpy.context.preferences.filepaths.file_preview_type = 'NONE'

def group(name):
    c = bpy.data.collections.new('COL_' + name)
    s.collection.children.link(c)
    return c

setcol, keycol, bouncecol, rimcol, lights, cameras, model = map(group, (
    '01_Seamless', '02_Octa', '03_Reflector', '04_Strip',
    '05_Lights', '06_Cameras', '07_Yulan'))
origin, X, Y, Z = V((0, 0, 0)), V((1, 0, 0)), V((0, 1, 0)), V((0, 0, 1))
def linear(hexcolor):
    def decode(b):
        x = b/255
        return x/12.92 if x <= .04045 else ((x + .055)/1.055)**2.4
    return tuple(map(decode, bytes.fromhex(hexcolor)))

def material(name, hexcolor, rough=.6, metal=0, emit=0):
    m = bpy.data.materials.new('MAT_Studio_' + name)
    m.use_nodes = True
    n = next(x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED')
    rgb = (*linear(hexcolor), 1)
    n.inputs['Base Color'].default_value = rgb
    n.inputs['Metallic'].default_value = metal
    n.inputs['Roughness'].default_value = rough
    m.diffuse_color = rgb
    if emit:
        n.inputs['Emission Color'].default_value = rgb
        n.inputs['Emission Strength'].default_value = emit
    return m

paper = material('PearlGrey','A5A2A0',.94)
shell = material('Plaster','847F78',.9)
floor = material('Microcement','8F8D88',.65)
rod = material('Graphite','272A2E',.32,.42)
paint = material('Enamel','393B40',.42,.24)
satin = material('Canvas','202127',.64)
seam = material('Cord','47484E',.49)
steel = material('Steel','B8BCC1',.26,.72)
brass = material('Brass','BB8752',.33,.63)
stop = material('Rubber','131519',.85)
cloth = material('Bouncer','F7F4EC',.88)
silk = material('Diffuser','FFFAF1',.73,0,1.45)
screen = material('Display','9CDCCD',.29,0,.9)
exports = []

def link(name,data,col,pos=origin):
    obj = bpy.data.objects.new(name,data)
    col.objects.link(obj)
    obj.location = pos
    return obj

# Components are grouped by their mechanical function. Each assembly uses
# a small number of shared finishes instead of one draw call per screw.
class Part:
    def __init__(self):
        self.vertices, self.faces, self.assign, self.mat, self.smooth = [], [], [], [], []
    def loop(self,points):
        start = len(self.vertices)
        self.vertices.extend(tuple(v) for v in points)
        return list(range(start,len(self.vertices)))
    def face(self,ids,m,smooth=False):
        if m not in self.mat:
            self.mat.append(m)
        self.faces.append(ids)
        self.assign.append(self.mat.index(m))
        self.smooth.append(smooth)
    def skin(self,a,b,m,smooth=True,open_edge=False):
        for i in range(len(a)-int(open_edge)):
            j = (i+1)%len(a)
            self.face([a[i],a[j],b[j],b[i]],m,smooth)
    def path(self,rows,m,caps=True,smooth=True):
        base = last = self.loop(rows[0])
        for pts in rows[1:]:
            row = self.loop(pts)
            self.skin(last,row,m,smooth)
            last = row
        if caps:
            self.face(base[::-1],m)
            self.face(last,m)
    def tube(self,p,q,r,m,n=12,end=None):
        p,q = V(p),V(q)
        up = (q-p).normalized()
        a = up.orthogonal().normalized()
        b = up.cross(a)
        circ = [a*cos(2*pi*i/n)+b*sin(2*pi*i/n) for i in range(n)]
        self.path([[p+r*d for d in circ],[q+(end or r)*d for d in circ]],m)
    def box(self,ctr,u,v,n,w,h,d,m):
        self.path([[ctr + u*(a*w*.5) + v*(b*h*.5) + n*(k*d*.5)
                    for a,b in ((-1,-1),(1,-1),(1,1),(-1,1))] for k in (-1,1)],m,smooth=False)
    def done(self,name,col,anchor=origin):
        mesh = bpy.data.meshes.new('Geo_' + name)
        mesh.from_pydata(self.vertices,[],self.faces)
        for mat in self.mat:
            mesh.materials.append(mat)
        mesh.polygons.foreach_set('material_index', self.assign)
        mesh.polygons.foreach_set('use_smooth', self.smooth)
        mesh.transform(Matrix.Translation(-V(anchor)))
        if mesh.validate(verbose=True):
            raise ValueError('Invalid geometry in '+name)
        mesh.update()
        obj = link('SM_Studio_' + name,mesh,col,anchor)
        exports.append(obj)
        return obj

# Continuous tangent from flat paper into a vertical sweep, 3.54 m wide.
R, back, width, height = .68, 1.95, 3.54, 2.81
profile = [(-3.85,-.002),(back-R,-.002)]
for i in range(1,49):
    a = pi*.5*i/48
    profile.append((back-R+R*sin(a),R*(1-cos(a))-.002))
profile.append((back,height))
strip = Part()
for i,(y,z) in enumerate(profile):
    row = strip.loop([(-width*.5,y,z),(width*.5,y,z)])
    if i:
        strip.face([prev[0],prev[1],row[1],row[0]],paper,True)
    prev = row
sweep = strip.done('Sweep',setcol)
sweep['paperWidth'],sweep['radius'] = width,R
uv = sweep.data.uv_layers.new(name='Paper')
lengths = [0.]
for a,b in zip(profile,profile[1:]):
    lengths.append(lengths[-1]+M.dist(a,b))
for loop in sweep.data.loops:
    i = loop.vertex_index
    uv.data[loop.index].uv = (i%2,lengths[i//2]/lengths[-1])
room = Part()
room.box(V((0,0,-.024)),X,Y,Z,28,26,.042,floor)
room.box(V((0,3.26,3.97)),X,Y,Z,28,.08,8,shell)
room.done('Loft',setcol)

def stand(name,col,base,h,radius=.46,angle=.12):
    g = Part()
    p = lambda t: base+t*Z
    g.tube(p(.08),p(.54),.021,rod,16)
    for a,b,r,mat in [(0.095,.155,.031,paint),(.39,.445,.034,paint),
                      (.455,h*.63,.018,rod),(.49,.52,.024,steel),
                      (h*.63-.06,h*.63,.027,paint),(h*.63,h*.87,.014,steel),
                      (h*.87-.044,h*.87,.023,rod),(h*.87,h,.012,steel),
                      (h-.025,h+.01,.018,brass)]:
        g.tube(p(a),p(b),r,mat,16)
    for i in range(3):
        a = angle+i*2*pi/3
        e = cos(a)*X+sin(a)*Y
        side = Z.cross(e)
        ankle = p(.024)+e*radius
        root = p(.415)+e*.019
        g.tube(root,ankle,.014,rod)
        g.tube(ankle.lerp(root,.096),ankle,.021,stop)
        g.tube(p(.131)+e*.024,root.lerp(ankle,.61),.0075,paint,10)
        g.tube(root-side*.019,root+side*.019,.008,steel,10)
        g.tube(ankle-Z*.021,ankle+Z*.006,.024,stop)
    for t in (.42,h*.63-.03,h*.87-.022):
        g.tube(p(t),p(t)-Y*.05,.006,brass)
        g.tube(p(t)-Y*.044,p(t)-Y*.067,.018,stop,14)
        g.tube(p(t)-Y*.065,p(t)-Y*.069,.008,steel)
    return g.done(name+'_Tripod',col,base)

bar=Part()
axis=V((0,back-.065,height))
bar.tube(axis-1.98*X,axis+1.98*X,.021,steel,24)
bar.tube(axis-width*.5*X,axis+width*.5*X,.065,paper,64)
for sign in (-1,1):
    p=axis+sign*1.91*X
    stand(('Left' if sign<0 else 'Right')+'Roll',setcol,V((p.x,p.y,0)),height,.407,.35)
    bar.tube(p-.04*X,p+.04*X,.045,rod,20)
    bar.tube(p-sign*.144*X,p-sign*.099*X,.072,stop,32)
    bar.tube(p-sign*.10*X,p-sign*.074*X,.044,brass,24)
    for k in (-1,1):
        bar.tube(p+Y*.03+Z*.066*k,p+Y*.053+Z*.095*k,.007,rod)
bar.done('PaperRoll',setcol,axis)

def direct(obj,aim):
    obj.rotation_euler=(V(aim)-obj.location).to_track_quat('-Z','Y').to_euler()
    return obj

spec={}

def area(name,ctr,aim,size,rgb,power,web,disk=False):
    data=bpy.data.lights.new(name,'AREA')
    data.energy=power
    data.color=linear(rgb)
    data.shape='DISK' if disk else 'RECTANGLE'
    data.size=size[0]
    if not disk:
        data.size_y=size[1]
    obj=direct(link('LGT_'+name,data,lights,ctr),aim)
    # glTF doesn't carry area lights. Export their centres, targets and
    # dimensions with the mesh and calibrate radiance for Three's LTC model.
    webvec=lambda v:[v[0],v[2],-v[1]]
    spec[name]=[webvec(ctr),webvec(aim),list(size),list(data.color),web]
    return obj

def basis(ctr,aim):
    n=(V(aim)-ctr).normalized()
    u=Z.cross(n).normalized()
    v=n.cross(u)
    return u,v,n
def ring(ctr,u,v,w,h,sides=8,phase=pi/8):
    return [ctr+w*cos(i*2*pi/sides+phase)*u+h*sin(i*2*pi/sides+phase)*v for i in range(sides)]
def trim(g,points,r,m):
    for i,a in enumerate(points):
        g.tube(a,points[(i+1)%len(points)],r,m,8)

def boxlight(name,col,center,aim,w,h,depth,color,power,radiance,octa):
    ctr=V(center)
    u,v,n=basis(ctr,aim)
    backplate=ctr-depth*n
    def rim(p,scale):
        if octa:
            return ring(p,u,v,scale*w*.5,scale*h*.5)
        return [p+u*a*scale*w*.5+v*b*scale*h*.5 for a,b in ((-1,-1),(1,-1),(1,1),(-1,1))]
    front=rim(ctr,1)
    crease=rim(ctr-.068*n,.996)
    shoulder=rim(ctr-depth*.42*n,.865)
    boss=rim(backplate,.23 if octa else .17)
    housing=Part()
    housing.path([boss,shoulder,crease,front],satin,False,False)
    housing.face(housing.loop(boss[::-1]),satin)
    trim(housing,front,.009,stop)
    trim(housing,crease,.005,seam)
    for bottom,mid,top in zip(boss,shoulder,crease):
        housing.tube(bottom,mid,.004,seam,8)
        housing.tube(mid,top,.004,seam,8)
    # A recessed white face and a narrow black skirt. Separate the
    # emitter from the modeled diffuser so it cannot be shadowed by it.
    diffuser=Part()
    diffuser.path([rim(ctr-n*.038,.988),rim(ctr-n*.035,.988)],silk,smooth=False)
    diffuser.done(name+'_Silk',col,ctr)
    housing.done(name+'_Softbox',col,ctr)
    area(name,ctr+.012*n,aim,(w*.93,h*.93),color,power,radiance,octa)
    # Bowens mount, flash head, controls, ventilation fins and yoke.
    mech=Part()
    a=backplate
    for z1,z2,r,finish in ((0,.038,.106,rod),(.038,.046,.103,brass),(.046,.085,.077,steel),
                           (.085,.301,.092,paint),(.103,.131,.095,rod),(.297,.323,.093,stop)):
        mech.tube(a-z1*n,a-z2*n,r,finish,24)
    for i in range(13):
        ang=2*pi*i/13
        p=a+.091*(u*sin(ang)+v*cos(ang))
        mech.tube(p-.17*n,p-.254*n,.004,stop,6)
    p=a-.324*n
    mech.box(p+.023*v,u,v,n,.102,.038,.005,screen)
    for i in (-1,0,1):
        q=p+u*i*.038-v*.025
        mech.tube(q,q-.012*n,.013,brass if not i else paint)
    pin=a-.154*n
    mech.tube(pin-.115*u,pin+.115*u,.026,rod,16)
    for d in (-1,1):
        p=pin+.105*u*d
        mech.tube(p,p-.14*Z,.012,paint)
        mech.tube(p,p+u*d*.018,.022,steel)
    cross=pin-.14*Z
    mech.tube(cross-.11*u,cross+.11*u,.016,rod)
    mech.tube(cross-.063*Z,cross,.023,rod)
    base=V((cross.x,cross.y,0))
    stand(name,col,base,cross.z-.04,.46,-.28)
    mech.done(name+'_Flash',col,pin)
    return base

boxlight('Key',keycol,(-1.28,-1.12,2.10),(0,0,1.325),1.38,1.38,.485,'FFF6ED',149,4.18,True)
boxlight('Rim',rimcol,(1.12,.79,1.856),(0,0,1.42),.435,1.48,.33,'FFF4E2',65,4.33,False)
ctr=V((1.285,-1.21,1.19))
aim=V((0,0,1.36))
u,v,n=basis(ctr,aim)
g=Part()
g.path([ring(ctr+t*n,u,v,.508,.595,64,0) for t in (-.005,.005)],cloth,smooth=False)
trim(g,ring(ctr,u,v,.517,.605,64,0),.013,rod)
trim(g,ring(ctr+.006*n,u,v,.501,.589,64,0),.003,steel)
base=V((ctr.x-.14*n.x,ctr.y-.14*n.y,0))
stand('Bounce',bouncecol,base,ctr.z,.406,-.62)
pin=base+ctr.z*Z
g.tube(pin,ctr-n*.02,.022,rod)
g.tube(pin-.07*v,pin+.062*v,.021,paint)
for d in (-1,1):
    p=ctr+v*.60*d
    g.tube(ctr-n*.03,p-n*.028,.011,paint)
    g.box(p,u,v,n,.074,.049,.063,rod)
    g.tube(p-n*.042,p-n*.063,.017,brass)
g.done('Reflector',bouncecol,ctr)
area('Fill',ctr+n*.036,aim,(.99,1.15),'EEF5FF',32,1.79,True)
area('Wash',V((-.46,.82,2.33)),(.06,1.95,1.3),(.95,.56),'FFFAF4',54,0)

def camera(name,eye,focus,lens,fstop):
    data=bpy.data.cameras.new(name)
    data.lens=lens
    data.sensor_width=36
    data.clip_start=.025
    data.clip_end=45
    c=direct(link('CAM_'+name,data,cameras,eye),focus)
    obj=link('EMPTY_CamTarget_'+name,None,cameras,focus)
    obj.empty_display_size=.035
    obj.hide_render=True
    data.dof.use_dof=True
    data.dof.focus_object=obj
    data.dof.aperture_fstop=fstop
    data.dof.aperture_blades=9
    return c

# Use a level portrait lens and a vertical shift so the eyes, rather than
# the centre of the chest, stay at the plane of focus.
portrait=camera('Portrait',(.19,-3.30,1.56),(.005,-.091,1.566),85,2.4)
portrait.data.shift_y=-.163
wide=camera('BehindTheScenes',(-.18,-7.95,2.18),(0,.06,1.27),43,8.)
full=camera('FullLength',(0,-5.42,1.13),(0,0,.86),60,5.6)
s.camera=portrait
s['Blender_metres']=True
s['About']='Yulan · Studio | portrait 85 mm • full length 60 mm • set 43 mm'
# Only the physical studio is included in the realtime asset. The original
# fitted figure remains the single interactive character on the website.
for o in exports:
    o.select_set(True)
    assert tuple(o.scale)==(1,1,1)
    assert all(M.isfinite(x) for v in o.data.vertices for x in v.co)
    assert not any(p.area<1e-12 for p in o.data.polygons)
    assert not any(v.is_loose for v in o.data.edges)
    o.data.calc_loop_triangles()
tri=sum(len(o.data.loop_triangles) for o in exports)
assert tri<26000,tri
bpy.context.view_layer.objects.active=sweep
bpy.context.view_layer.update()
# Preserve the lighting metadata in the GLB node extras.
import json
sweep['lighting']=json.dumps(spec,separators=(',',':'))
bpy.ops.export_scene.gltf(filepath=str(ASSETS/'studio.glb'),export_format='GLB',
    use_selection=True,export_extras=True,export_yup=True,export_apply=True,
    export_lights=False,export_cameras=False,export_animations=False,export_tangents=False)
bpy.ops.object.select_all(action='DESELECT')
before=set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=str(ASSETS/'form.glb'))
for ob in set(bpy.data.objects)-before:
    model.objects.link(ob)
    for c in list(ob.users_collection):
        if c!=model:
            c.objects.unlink(ob)
    if ob.name=='SM_Face' or ob.name.startswith('SM_Hand_'):
        m=ob.active_material
        n=next(t for t in m.node_tree.nodes if t.type=='BSDF_PRINCIPLED')
        n.inputs['Roughness'].default_value=.54
        n.inputs['Subsurface Weight'].default_value=.065
        n.inputs['Subsurface Scale'].default_value=.003
        noise=m.node_tree.nodes.new('ShaderNodeTexNoise')
        noise.location=n.location+V((-610,-640))
        noise.inputs['Scale'].default_value=228.
        noise.inputs['Detail'].default_value=2.5
        bump=m.node_tree.nodes.new('ShaderNodeBump')
        bump.location=n.location+V((-280,-520))
        bump.inputs['Strength'].default_value=.17
        bump.inputs['Distance'].default_value=.00009
        m.node_tree.links.new(noise.outputs['Fac'],bump.inputs['Height'])
        m.node_tree.links.new(bump.outputs['Normal'],n.inputs['Normal'])
    if ob.name=='SM_Hair':
        tree=ob.active_material.node_tree
        n=next(t for t in tree.nodes if t.type=='BSDF_PRINCIPLED')
        n.inputs['Roughness'].default_value=.465
        n.inputs['Specular IOR Level'].default_value=.135
        # UV0 crosses the locks. Stretch the reflection across, rather than
        # along, the length of each fibre. UV1 stores the web ribbon widths.
        tangent=tree.nodes.new('ShaderNodeTangent')
        tangent.location=n.location+V((-300,-630))
        tangent.direction_type='UV_MAP'
        tangent.uv_map=ob.data.uv_layers[0].name
        tree.links.new(tangent.outputs['Tangent'],n.inputs['Tangent'])
        n.inputs['Anisotropic'].default_value=.58
        colour=next(t for t in tree.nodes if t.type=='TEX_IMAGE')
        bump=tree.nodes.new('ShaderNodeBump')
        bump.location=n.location+V((-285,-370))
        bump.inputs['Strength'].default_value=.38
        bump.inputs['Distance'].default_value=.0017
        tree.links.new(colour.outputs['Color'],bump.inputs['Height'])
        tree.links.new(bump.outputs['Normal'],n.inputs['Normal'])
        # Soften the white rim on dark hair with the diffuse response of
        # the underlayer, without changing the studio lights or the face.
        out=next(t for t in tree.nodes if t.type=='OUTPUT_MATERIAL')
        matte=tree.nodes.new('ShaderNodeBsdfDiffuse')
        matte.location=n.location+V((40,270))
        tree.links.new(colour.outputs['Color'],matte.inputs['Color'])
        tree.links.new(bump.outputs['Normal'],matte.inputs['Normal'])
        mix=tree.nodes.new('ShaderNodeMixShader')
        mix.location=n.location+V((395,130))
        mix.inputs[0].default_value=.245
        tree.links.new(matte.outputs[0],mix.inputs[1])
        tree.links.new(n.outputs[0],mix.inputs[2])
        out.location=mix.location+V((280,0))
        tree.links.new(mix.outputs[0],out.inputs['Surface'])
    if ob.name=='SM_Detail_17':
        for mat in ob.data.materials:
            if mat.name not in ('MAT_Jade','MAT_PinJade'):continue
            jade=next(t for t in mat.node_tree.nodes if t.type=='BSDF_PRINCIPLED')
            jade.inputs['Subsurface Weight'].default_value=.29
            jade.inputs['Subsurface Scale'].default_value=.002
            jade.inputs['Subsurface Radius'].default_value=(.26,1.,.73)
            jade.inputs['Coat Weight'].default_value=.32
bpy.ops.object.select_all(action='DESELECT')
bpy.context.view_layer.objects.active=portrait
for screen in bpy.data.screens:
    for region in screen.areas:
        if region.type=='VIEW_3D':
            space=region.spaces.active
            space.overlay.show_overlays=False
            space.region_3d.view_perspective='CAMERA'
            space.region_3d.view_camera_zoom=10
            space.shading.color_type='TEXTURE'
bpy.ops.file.pack_all()
assert all(x.packed_file or x.source!='FILE' for x in bpy.data.images)
s.render.filepath='//Portrait.png'
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'Studio.blend'),compress=True)
print('STUDIO OK',len(exports),'meshes,',tri,'triangles,',len(bpy.data.images),'textures')
if 'previews' in sys.argv:
    for shot,name in ((portrait,'Portrait'),(wide,'BehindTheScenes')):
        s.camera=shot
        s.render.resolution_percentage=55
        s.cycles.samples=8
        s.render.filepath=str(TMP/('studio-'+name+'.png'))
        bpy.ops.render.render(write_still=True)
