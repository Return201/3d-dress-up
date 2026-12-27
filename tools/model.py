"""Fit a pair of independent VAT surfaces to an adult figure and generate a Blender master."""
import sys,json
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from yulan import *
bpy.context.preferences.filepaths.file_preview_type='NONE'
def normals(x):
    return norm(np.cross(np.gradient(x,axis=0),np.roll(x,-1,axis=1)-np.roll(x,1,axis=1)))

typepar=[(5.6,.84,.74),(3.65,1.43,.51),(7.3,.69,.60)]
curves=[]
for k,(h,w,power) in enumerate(typepar):
    q=np.linspace(-1,1,65)
    profile=w*np.maximum(0,1-q*q)**power
    if k==0: profile*=1-.19*q-.082*np.sin(7*q)
    if k==1: profile*=1+.027*np.cos(11*q)+.037*np.sin(7*q)
    if k==2: profile*=.35+.73*bell(q,-.2,.36)+.31*bell(q,.49,.16)
    curves.append(dict(half=h,width=np.round(profile,5).tolist()))

def make(name,grid,materials,split=()):
    n=len(grid); positions=grid.reshape(-1,3).tolist()
    refs=[(j,i,0) for j in range(n) for i in range(U)]
    dup={}
    for col,lo,hi in split:
        for j in range(lo+1,hi):
            dup[j,col]=len(positions)
            positions.append(grid[j,col].tolist())
            refs[j*U+col]=(j,col,-1)
            refs.append((j,col,1))
    fs=[]; uv=[]
    for j in range(n-1):
        for i in range(U):
            forface=((j,i),(j+1,i),(j+1,i+1),(j,i+1))
            fs.append(tuple(dup.get((l,m),l*U+m%U) if m==i else l*U+m%U for l,m in forface))
            uv.extend([(m/U,1-l/(n-1)) for l,m in forface])
    mesh=bpy.data.meshes.new('Geo_'+name)
    mesh.from_pydata(world(positions).tolist(),[],fs)
    mesh.update()
    assert not mesh.validate()
    layer=mesh.uv_layers.new(name='Knit')
    layer.data.foreach_set('uv',np.array(uv,'f').ravel())
    ob=bpy.data.objects.new('SM_'+name,mesh)
    models.objects.link(ob)
    for mat in materials: mesh.materials.append(mat)
    for f in mesh.polygons:
        f.use_smooth=f.index<(n-1)*U
    return ob,refs,np.array(positions)

outlegs=[]
def fit(side,leg):
    nvec=normals(leg)
    stock=leg+nvec*.115
    C=np.linalg.norm(np.roll(stock,-1,axis=1)-stock,axis=-1).sum(axis=1)
    seams=[(39,round(16/ds),0),(31,round(31/ds),1),(46,round(47/ds),2)]
    splits=[(i,j-int(curves[k]['half']/ds)-1,j+int(curves[k]['half']/ds)+1) for i,j,k in seams]
    sock,ref,rest=make('Stocking_'+str(side),stock,[silk],splits)
    pin=sock.vertex_groups.new(name='PIN_Hem_and_shoes')
    pin.add([x for x,(j,i,_) in enumerate(ref) if j<=round(6./ds) or j>=round(61./ds)],1,'REPLACE')
    sock.shape_key_add(name='Basis')
    def key(label,coords):
        k=sock.shape_key_add(name=label,from_mix=False)
        k.data.foreach_set('co',world(coords).ravel())
        k.value=0
        return k
    atlas=np.fromfile(assets/'cloth.rgba16f','<f2').astype('f').reshape(6,33,33,33,4)
    for k,s in enumerate(zones):
        coords=rest.copy()
        for l,(j,i,side) in enumerate(ref):
            a=(i-pullcol)*C[j]/U
            b=j*ds-s
            if abs(a)>8.7 or abs(b)>8.7: continue
            x,y=a/.55+16,b/.55+16
            x0,y0=int(x),int(y)
            h=atlas[k,16,y0:y0+2,x0:x0+2,2]
            height=np.array([1-y+y0,y-y0])@h@np.array([1-x+x0,x-x0])
            coords[l]+=nvec[j,i]*(height*100*min(1,max(0,(j*ds-1.)/2),max(0,(S-j*ds-1.)/2)))
        key('Pull_%02d'%(k+1),coords)
    for i0,j0,k in seams:
        coords=rest.copy()
        c=curves[k]
        for l,(j,i,side) in enumerate(ref):
            y=(j-j0)*ds/c['half']
            if abs(y)>=1: continue
            w=np.interp((y+1)*32,np.arange(65),c['width'])
            dx=(i-i0)*C[j]/U
            off=(side if i==i0 else np.sign(dx))*w*exp(-abs(dx)/3.)
            f=(i+off*U/C[j])%U
            ii=int(f)
            coords[l]=stock[j,ii]*(1-f+ii)+stock[j,(ii+1)%U]*(f-ii)+nvec[j,i]*(abs(off)*.085)
        key(('Split','Opening','Ladder')[k],coords)

    sock.active_shape_key_index=1
    outlegs.append(dict(circumference=np.round(C,4).tolist()))
    return sock
for side in [0,1]:
    sock=fit(side,limb(side))

# Refine cut-and-sew boundaries on the shared figure before exporting.
from skirt_edges import refine_skirt
from shoe_edges import shoe
refine_skirt(models.objects)
for i in (0,1):shoe(models.objects['SM_Shoe_'+str(i)],models.objects['SM_Stocking_'+str(i)],i,False)
from jacket_edges import refine_jacket
refine_jacket(models.objects,assets/'Jacket.base.blend')

# Apply once to the original 01 head, before exporting all outfits' shared rig.
from portrait import refine_head
refine_head(models.objects)

# Display stage for the editable Blender master
def aim(o,target=(0,0,.86)):
    o.rotation_euler=(Vector(target)-o.location).to_track_quat('-Z','Y').to_euler()
def light(name,loc,power,size,col):
    obj=bpy.data.objects.new(name,bpy.data.lights.new(name,'AREA'))
    studio.objects.link(obj);obj.location=loc;obj.data.energy=power
    obj.data.shape='DISK';obj.data.size=size;obj.data.color=col;aim(obj)
light('LGT_Key',(-.83,-1.95,2.4),101,.68,(1,.89,.78))
light('LGT_Edge',(1.,1.2,1.9),123,.75,(.79,.9,1))
light('LGT_Fill',(-1.75,-.5,1.11),73,.7,(1,.93,.87))
cam=bpy.data.objects.new('CAM_Product',bpy.data.cameras.new('CAM_Product'))
studio.objects.link(cam);cam.location=(.7,-2.83,1.03);aim(cam)
cam.data.type='ORTHO';cam.data.ortho_scale=1.93;scene.camera=cam
scene.world=bpy.data.worlds.new('Studio');scene.world.color=(.62,.59,.56)
scene.render.resolution_x=700;scene.render.resolution_y=980;scene.render.resolution_percentage=100
for area in bpy.context.screen.areas:
    if area.type=='VIEW_3D':
        r=area.spaces.active.region_3d
        r.view_location=(0,0,.85);r.view_rotation=cam.rotation_euler.to_quaternion()
        r.view_distance=2.33;r.view_perspective='ORTHO'
        area.spaces.active.overlay.show_overlays=False
        area.spaces.active.shading.color_type='TEXTURE'
for o in models.objects:o.select_set(True)
bpy.context.view_layer.objects.active=sock
scene.frame_set(1)

meta=dict(columns=U,rows=H,length=S,zones=zones.tolist(),tears=curves,
    height=1.70,focusHeight=.372,labels=['裙摆下方','膝盖上方','膝部','小腿上段','小腿下段','脚踝'],
    legs=outlegs,play=[7.0,58.0],pullColumn=pullcol,keys=[k.name for k in sock.data.shape_keys.key_blocks])
(assets/'model.json').write_text(json.dumps(meta,ensure_ascii=False),encoding='utf-8')
for o in models.objects:
    print(o.name,len(o.data.vertices),sum(len(f.vertices)-2 for f in o.data.polygons))
bpy.ops.export_scene.gltf(filepath=str(assets/'form.glb'),export_format='GLB',use_selection=True,
   export_vertex_color='ACTIVE',export_image_format='AUTO',export_animations=False,export_yup=True,export_morph=True,export_morph_normal=False,
   export_morph_tangent=False,export_normals=True,export_texcoords=True,export_materials='EXPORT')
bpy.ops.outliner.orphans_purge(do_recursive=True)
bpy.ops.wm.save_as_mainfile(filepath=str(root/'outputs'/'Weave.blend'),compress=True)
