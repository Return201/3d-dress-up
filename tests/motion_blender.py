"""Check native skin weights, saved timeline and offline clip parity."""
from json import loads
from math import radians
from pathlib import Path

import bpy
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree

root = Path(__file__).resolve().parents[1]
if not bpy.app.background:
    raise RuntimeError('Use background Blender')
bpy.ops.wm.open_mainfile(filepath=str(root/'outputs'/'Yulan.blend'), use_scripts=False)
scene = bpy.context.scene
ctrl = scene.objects['CTRL_玉兰换装']
rig, = [o for o in scene.objects if o.type == 'ARMATURE']
data = loads((root/'assets'/'motion.json').read_text(encoding='utf8'))
bones = data['bones']
assert rig.name == 'ARM_Yulan'
sections = {f'{cut}_arc_{k}' for cut in ('L','knit','dress') for k in range(11)}
digits = {f'{side}_{k}{suffix}' for side in ('L','R') for suffix in ('','_mid','_tip')
          for k in ('thumb','index','middle','ring','little')}
drape = {j for j,*_ in data['drape']['nodes'] if j}
assert len(drape) == 68 and len(digits)==30
for name in digits:
    if name.endswith(('_mid','_tip')):
        b=rig.data.bones[name]
        assert (b.head_local-b.parent.tail_local).length<1.e-6
for clip in data['clips'].values():
    assert all(j+'.q' in clip['tracks'] for j in digits)
    for name in drape:
        channel=clip['tracks'][name+'.p']
        assert channel[:3]==channel[-3:]==[0.,0.,0.]
        bound=.00501 if name.startswith('sleeve_') else .03201
        assert 1.e-7<max(map(abs,channel))<bound
assert len(bones) == sum(b.use_deform for b in rig.data.bones) == 25+len(sections)+len(digits)+1+len(drape)
assert sections | digits | drape | {'L_turnover'} <= {j for j,parent,p in bones}
assert all(rig.data.bones[b].hide for b in sections | drape)
guides = {b.name for b in rig.data.bones if not b.use_deform}
assert guides == {f'{k}_{part}' for k in ('dress','knit') for part in ('arm','forearm','hand','bend')}
assert all(rig.data.bones[k].hide for k in guides)
assert data['interval'] == 1
assert len(ctrl.children) == 67
assert rig.constraints[0].target == ctrl
assert scene.render.fps == data['fps'] == 30
assert scene.frame_current == scene.frame_start == 1
assert scene.frame_end == 804
assert len(scene.timeline_markers) == len(data['clips']) == 5
names = {b[0] for b in bones}
vertex_count = 0
for part in ctrl.children:
    deform, = [m for m in part.modifiers if m.type == 'ARMATURE']
    assert deform.object == rig and deform.show_viewport and deform.show_render
    if part.name in ('SM_Hand_0','SM_Hand_1','SM_Dress_11','SM_Dress_08'):
        skin=part.data.color_attributes.active_color
        assert skin.name=='DigitTone' and skin.domain=='CORNER'
        assert {v.value for v in part.data.attributes['Digit'].data}=={0,2,3,4,5}
        side='L' if part.name in ('SM_Hand_0','SM_Dress_11') else 'R'
        assert {j for j in digits if j.startswith(side+'_')} <= set(part.vertex_groups.keys())
    ids = {g.index for g in part.vertex_groups if g.name in names}
    assert ids
    for v in part.data.vertices:
        weights = [g.weight for g in v.groups if g.group in ids]
        assert 0 < len(weights) <= 4 and abs(sum(weights)-1) < 1e-6, (part.name, v.index, weights)
    vertex_count += len(part.data.vertices)
print('PASS 67 meshes on one armature, normalized influences on', vertex_count, 'vertices')

basis = Matrix.Rotation(radians(90),4,'X')
pivots = {j:Vector(p) for j,parent,p in bones}
start = 1
timeline = rig.animation_data.action


def sample(clip, i, frame, fit='L'):
    scene.frame_set(frame)
    world = {}
    tracks = clip['tracks']
    for j,parent,p in bones:
        offset = pivots[j] - (pivots[parent] if parent else Vector())
        if j+'.p' in tracks:
            offset += Vector(tracks[j+'.p'][3*i:3*i+3])
        rotation = Quaternion()
        channel = fit+j[1:] if j.startswith('L_') and fit+j[1:] in guides else j
        if channel+'.q' in tracks:
            x,y,z,w = tracks[channel+'.q'][4*i:4*i+4]
            rotation = Quaternion((w,x,y,z)).normalized()
        local = Matrix.Translation(offset) @ rotation.to_matrix().to_4x4()
        world[j] = world[parent] @ local if parent else local
        expected = basis @ world[j] @ Matrix.Translation(-pivots[j]) @ basis.inverted()
        actual = rig.pose.bones[j].matrix @ rig.data.bones[j].matrix_local.inverted()
        error = max(max(abs(e) for e in row) for row in actual-expected)
        assert error < 5e-6, (j,frame,error)
        if j.endswith(('_foot','_toe','_shin')):
            assert (actual.translation.length < 1e-6 and actual.to_quaternion().angle < .001), (j,frame)


def first_vertex(name):
    ob = scene.objects[name].evaluated_get(bpy.context.evaluated_depsgraph_get())
    return (ob.matrix_world @ ob.data.vertices[0].co).copy()


hand = first_vertex('SM_Hand_0')
shoe = first_vertex('SM_Shoe_0')
for key,clip in data['clips'].items():
    take = bpy.data.actions['AN_Yulan_'+key+' · '+clip['label']]
    assert take.use_fake_user and take.layers
    count = round(clip['seconds']*data['fps']/data['interval'])
    hold = round(clip['hold']*data['fps']/data['interval'])
    assert scene.timeline_markers[clip['label']].frame == start
    for i in (0,hold,count//2,count-4,count):
        sample(clip,i,start+i*data['interval'])
        assert (first_vertex('SM_Shoe_0')-shoe).length < 1e-6
        if key=='hip' and i==hold:
            assert (first_vertex('SM_Hand_0')-hand).length > .15
    # Test playing an individual Action from rest as well as the joined timeline.
    rig.animation_data.action = take
    sample(clip,hold,1+hold*data['interval'])
    rig.animation_data.action = timeline
    print('PASS', key, 'native action, timeline, fixed feet and web transforms')
    start += count*data['interval']
assert scene.frame_end == start-1

def geometry(name):
    ob = scene.objects['SM_'+name].evaluated_get(bpy.context.evaluated_depsgraph_get())
    return ob.data


def surface(name, hand=False):
    mesh = geometry(name)
    points = [v.co.copy() for v in mesh.vertices]
    faces = [p.vertices[:] for p in mesh.polygons]
    if hand and name.startswith('Dress'):
        source = scene.objects['SM_'+name].data
        faces = [face for face in faces if max(source.vertices[j].co.z for j in face) < .95]
    return BVHTree.FromPolygons(points, faces)


def rim(name):
    mesh = geometry(name)
    return {tuple(round(k,6) for k in mesh.vertices[v.index].co)
            for v in scene.objects['SM_'+name].data.vertices if abs(v.co.z-1.188)<.000001}


def check_patch(name,low,high):
    # Select in rest space so the same patch is checked throughout the bend.
    source = scene.objects['SM_'+name].data
    mesh = geometry(name)
    mesh.calc_loop_triangles()
    height = [v.co.z for v in source.vertices]
    faces = [tri.vertices[:] for tri in mesh.loop_triangles
             if max(height[j] for j in tri.vertices) > low
             and min(height[j] for j in tri.vertices) < high]
    assert faces, name
    tree = BVHTree.FromPolygons([v.co for v in mesh.vertices], faces, all_triangles=True)
    for a,b in tree.overlap(tree):
        if a < b and set(faces[a]).isdisjoint(faces[b]):
            raise AssertionError((name,scene.frame_current,'self-intersection',low,high,a,b))


# Test the actual driven arm, including both clothing changes while held
# and the otherwise occluded pleats when the hands return to the sides.
hip = data['clips']['hip']
start = scene.timeline_markers[hip['label']].frame
for mode,top,skirt,fit in [(0,0,0,'L'),(0,1,1,'knit'),(1,0,0,'dress'),(2,0,0,'dress')]:
    ctrl['01 款式'],ctrl['02 上装'],ctrl['03 下装'] = mode,top,skirt
    ctrl.update_tag()
    scene.frame_set(start)
    bpy.context.view_layer.update()
    hands = ('Dress_11','Dress_08') if mode else ('Hand_0','Hand_1')
    waist = ['Dress_05','Dress_03'] if mode else ['Sweater_01'] if top else ['Jacket','Bodice','Detail_24']
    panels = (['Dress_'+i for i in ('00','09','10','14','17')] if mode
              else ['Pleat_Waist','Pleat_Panels'] if skirt else ['Belt','Skirt'])
    for i in (0,9,18,26,34,43,49,54,66,75,79,88,101,115,125,132):
        sample(hip,i,start+i,fit)
        if i in (26,34,54,101):
            check_patch('Dress_11' if mode else 'Sweater_04' if top else 'Sleeve_0',.955,1.275)
        if i in (0,26,34,54,101) and not top:
            for name in hands:
                check_patch(name,.7,.87)
        if mode:
            joined = rim('Dress_13')
            assert len(joined)>180 and joined==rim('Dress_11')|rim('Dress_08'), (i,'arm seam')
        pieces = {n:surface(n) for n in waist+panels}
        for arm in hands:
            moving = surface(arm,True)
            for name,mesh in pieces.items():
                assert not moving.overlap(mesh), (i,mode,top,arm,name,'penetration')
        if i==54:
            arm = rig.pose.bones['L_forearm']
            shoulder = rig.pose.bones['L_arm']
            assert .15 < shoulder.head.z-arm.head.z < .235, (fit, 'elbow lift',arm.head)
            assert arm.head.x-shoulder.head.x > .095
            assert all(rig.pose.bones[k].rotation_quaternion.angle>.0001 for k in digits if k.startswith('L_'))
            hand = geometry(hands[0])
            # Only the original hand, not the lofted forearm, may establish contact.
            fingers = [v.co.copy() for v in hand.vertices if 1.003<v.co.z<1.108]
            gap = min(mesh.find_nearest(p)[3] for p in fingers for name,mesh in pieces.items() if name in waist)
            assert .0001 < gap < .004,(mode,top,gap)
    print('PASS', mode,top,fit,'sleeve fit, hand clearance and wrist placement',round(gap*1000,2),'mm')
