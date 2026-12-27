"""Check the saved master in isolation, with Blender auto-execution disabled."""
from itertools import product
from math import cos, dist, hypot, sin, tau
from pathlib import Path

import bpy
from mathutils.bvhtree import BVHTree

root = Path(__file__).resolve().parents[1]
if not bpy.app.background:
    raise RuntimeError('Run in a background Blender process')
bpy.ops.wm.open_mainfile(filepath=str(root / 'outputs' / 'Yulan.blend'), use_scripts=False)
scene = bpy.context.scene
ctrl = scene.objects['CTRL_玉兰换装']
assert bpy.context.view_layer.objects.active == ctrl
assert not bpy.data.libraries and len(bpy.data.scenes) == 1
images = [im for im in bpy.data.images if im.source == 'FILE']
assert images and all(im.packed_file and min(im.size) > 0 for im in images)
assert scene.camera.name == 'CAM_FullLength'
assert {o.name for o in scene.objects if o.type == 'CAMERA'} == {
    'CAM_FullLength', 'CAM_Portrait', 'CAM_BehindTheScenes'}
assert sum(o.type == 'LIGHT' for o in scene.objects) == 4
assert all(not t.use_module for t in bpy.data.texts)
assert len(ctrl.children) == 67
assert set(ctrl.children) == {o for o in bpy.data.objects
                              if o.type == 'MESH' and not o.name.startswith('SM_Studio_')}
assert all(len(o.users_collection) == 1 for o in ctrl.children)
assert set(scene.objects['SM_Detail_17'].vertex_groups.keys()) >= {'Hairpin', 'Earring.L', 'Earring.R'}
for side in (0, 1):
    stocking = scene.objects[f'SM_Stocking_{side}']
    assert len(stocking.data.shape_keys.key_blocks) == 11
    assert '平放脚踝' in stocking.data.shape_keys.key_blocks
    assert 'PIN_Hem_and_shoes' in stocking.vertex_groups
assets = [col for col in bpy.data.collections if col.asset_data]
assert len(assets) == 9
assert all(col.preview.is_image_custom and min(col.preview.image_size) > 0 for col in assets)
dress_assets = [set(col.all_objects) for col in assets if col.name.startswith('COL_04.')]
assert len(dress_assets) == 2 and len(set.intersection(*dress_assets)) == 14
print('PASS one character, nine asset previews, shared lace, cameras, lights,',
      len(images), 'embedded images and no linked libraries')

keys = ['01 款式', '02 上装', '03 下装', '04 鞋履', '05 丝袜']
assert [ctrl[k] for k in keys] == [0, 0, 0, 0, True]
for key, count in zip(keys, (3, 2, 2, 5)):
    assert [item[-1] for item in ctrl.id_properties_ui(key).as_dict()['items']] == list(range(count))


def wear(mode, top, skirt, shoe, silk):
    for k, value in zip(keys, (mode, top, skirt, shoe, silk)):
        ctrl[k] = value
    ctrl.update_tag()
    bpy.context.view_layer.update()


def pieces(suffixes):
    return {'SM_' + part for part in suffixes.split()}


base = pieces('Face Hair Detail_17 Leg_0 Leg_1')
tops = [pieces('Jacket Bodice Sleeve_0 Sleeve_1 Detail_13 Detail_14 Detail_16 Detail_18 '
               'Detail_19 Detail_21 Detail_22 Detail_23 Detail_24'),
        pieces('Sweater_01 Sweater_04 Sweater_05 Sweater_20 Rib_L Rib_R')]
skirts = [pieces('Skirt Belt Detail_20'), pieces('Pleat_Waist Pleat_Panels')]
footwear = [pieces('Shoe_0 Shoe_1'), pieces('Loafer_06 Loafer_07'),
            pieces('RedHeel_0 RedHeel_1 Instep_0 Instep_1'), pieces('BareFoot_0 BareFoot_1'),
            pieces('BareFoot_0 BareFoot_1 FootSilk_0 FootSilk_1')]
dress = {'SM_Dress_' + part for part in
         '00 03 04 05 08 09 10 11 12 13 14 15 16 17 Strap_L Strap_R Trim'.split()}
neck = scene.objects['SM_Face'].data.shape_keys.key_blocks[1]
dye = next(n for n in bpy.data.node_groups['玉兰 · 月蓝染色'].nodes if n.type == 'MATH')
combinations = set()
for top, skirt, shoe, silk in product(range(2), range(2), range(5), (True, False)):
    for mode in (0, 1, 2, 0):
        wear(mode, top, skirt, shoe, silk)
        expected = base | footwear[shoe]
        if (silk and shoe < 3) or shoe == 4:
            expected |= pieces('Stocking_0 Stocking_1')
        if shoe == 2 and silk:
            expected |= pieces('InstepSilk_0 InstepSilk_1')
        if mode:
            expected |= dress | {f'SM_Dress_Hem_{mode-1}'}
        else:
            expected |= tops[top] | skirts[skirt] | pieces('Hand_0 Hand_1')
            if top and not skirt:
                expected.add('SM_Sash')
        visible = {o.name for o in ctrl.children if o.visible_get()}
        rendered = {o.name for o in ctrl.children if not o.hide_render}
        assert visible == rendered == expected, (mode, top, skirt, shoe, silk,
                                                    visible ^ expected, rendered ^ expected)
        assert neck.value == bool(mode or top)
        assert dye.inputs[1].default_value == (mode == 2)
        for side in (0, 1):
            leg = scene.objects[f'SM_Leg_{side}']
            hand = scene.objects[f'SM_Hand_{side}']
            for key in ('show_viewport', 'show_render'):
                assert [getattr(m, key) for m in leg.modifiers if m.type=='MASK'] == [
                    not mode and not skirt, not mode and bool(skirt), mode == 1, mode == 2, shoe >= 2]
                sock = scene.objects[f'SM_Stocking_{side}']
                assert sock.data.shape_keys.key_blocks['平放脚踝'].value == (shoe in (2, 4))
                assert getattr(next(m for m in sock.modifiers if m.type=='MASK'), key) == (shoe in (2, 4))
                assert getattr(hand.modifiers[0], key) == (not mode and bool(top))
        combinations.add(frozenset(visible))
assert len(combinations) == 48
for data in (bpy.data.objects, bpy.data.shape_keys, bpy.data.node_groups):
    for item in data:
        if item.animation_data:
            for curve in item.animation_data.drivers:
                assert curve.driver.is_simple_expression and curve.driver.is_valid
assert not bpy.app.autoexec_fail
print('PASS 48 shod, barefoot and hosiery looks, matching viewport/render state, '
      'wrist and leg masks, sash, dye, neck fit, return to separates')


def surface(name):
    ob = scene.objects[name].evaluated_get(bpy.context.evaluated_depsgraph_get())
    return BVHTree.FromPolygons([v.co for v in ob.data.vertices],
                                [p.vertices[:] for p in ob.data.polygons])


def points(name):
    ob = scene.objects[name].evaluated_get(bpy.context.evaluated_depsgraph_get())
    return {tuple(round(c, 6) for c in ob.matrix_world @ v.co) for v in ob.data.vertices}


def check_folds(name):
    mesh = scene.objects[name].evaluated_get(bpy.context.evaluated_depsgraph_get()).data
    tree = surface(name)
    for a, b in tree.overlap(tree):
        if a < b:
            assert set(mesh.polygons[a].vertices).intersection(mesh.polygons[b].vertices), (name, a, b)


def check_shin(*parts, raised=False):
    # Measure the actual silhouette between the ankle and calf. A join can
    # be watertight and still widen abruptly when viewed from the front.
    low = 130 if raised else 140
    sections = {mm: [] for mm in range(low, 213, 2)}
    for name in parts:
        mesh = scene.objects[name].evaluated_get(bpy.context.evaluated_depsgraph_get()).data
        for e in mesh.edges:
            a,b = (mesh.vertices[i].co for i in e.vertices)
            if a.z > b.z:
                a,b = b,a
            if b.z < low / 1000 or a.z >= .212:
                continue
            for mm, xs in sections.items():
                h = mm / 1000
                if a.z <= h < b.z:
                    xs.append(a.x + (b.x-a.x)*(h-a.z)/(b.z-a.z))
    widths = [max(xs)-min(xs) for xs in sections.values()]
    if raised:
        # Above the raised malleoli, the ankle tapers up to the strap.
        # Check that the taper is smooth before testing the straight shin.
        end = (150-low)//2
        taper = [b-a for a,b in zip(widths[:end], widths[1:end+1])]
        assert all(-.001 < d < .0001 for d in taper), (parts, 'ankle taper', taper)
        assert max(abs(a-b) for a,b in zip(taper,taper[1:])) < .0003, (parts, 'ankle kink')
        widths = widths[end:]
    assert max(widths) - widths[-1] < .00065, (parts, 'shin swelling', widths)
    assert max(abs(a-b) for a,b in zip(widths,widths[1:])) < .00047, (parts, 'width jump')


def check_length(side):
    # Project the marks of the heel and longest toe onto the floor.
    flat = [(x, y) for x, y, h in points(f'SM_BareFoot_{side}') if h < .05]
    heel = max(flat, key=lambda p: p[1])
    toe = max(flat, key=lambda p: dist(p, heel))
    heel = max(flat, key=lambda p: dist(p, toe))
    length = dist(heel, toe)
    # Trace the centre of the leather footbed through the arch and ball.
    # Sampling the lining avoids counting the welt or back of the counter.
    shoe = scene.objects[f'SM_RedHeel_{side}']
    mesh = shoe.data
    lining = mesh.materials.find('MAT_Lining')
    sign = 2*side-1

    def offset(p):
        return sign*p.x-.0918+.107*p.y

    spans = set()
    for poly in mesh.polygons:
        if poly.material_index != lining or poly.normal.z < .6:
            continue
        v = [shoe.matrix_world @ mesh.vertices[k].co for k in poly.vertices]
        for a, b in zip(v, v[1:]+v[:1]):
            if abs(offset(a)) < 1e-6 or (abs(a.y-b.y) < 1e-6 and offset(a)*offset(b) <= 0):
                spans.add((round(-a.y,6), round(a.z,6)))
    bed = sorted((z*hypot(1.,.107),h) for z,h in spans)
    assert len(bed) > 100 and max(dist(a,b) for a,b in zip(bed,bed[1:])) < .005

    def along(name):
        return [(sign*x*.107-.0918*.107-y)/hypot(1.,.107) for x,y,z in points(name)]
    worn = along(f'SM_Instep_{side}')
    shell = along(shoe.name)
    arc = sum(dist(a,b) for a,b in zip(bed,bed[1:]))
    outside = max(shell)-min(shell)
    # The lifted foot projects a shorter distance on the ground. Add only
    # the extra travel over the curved bed when comparing with the flat foot.
    inset = arc - (bed[-1][0]-bed[0][0])
    raised = max(worn)-min(worn)+inset
    extension = max(shell)-max(worn)
    assert abs(length-.240) < .0001 and abs(raised-length) < .0005, (side, length, raised)
    assert .257 < arc < .261 and .251 < outside < .254, (side, arc, outside)
    assert .021 < extension < .025, (side, extension)
    assert bed[0][0] < min(worn) < max(worn) < bed[-1][0]
    print(f'PASS foot {side} barefoot {length*1000:.2f}, raised {raised*1000:.2f}, '
          f'insole {arc*1000:.2f}, shoe {outside*1000:.2f}, toe extension {extension*1000:.2f} mm')


def check_heel_fit(name, stocking, tree):
    shoe = scene.objects[name]
    # Trace the rear underside of the outsole, excluding the thickness of
    # the welt and leather. The tip and the ball must both touch the sweep.
    red = shoe.data.materials.find('MAT_ScarletSole')
    verts = {v for p in shoe.data.polygons if p.material_index == red for v in p.vertices}
    seat = [shoe.matrix_world @ shoe.data.vertices[i].co for i in verts]
    bottom = min(p.z for p in seat if p.y > .032)
    tip = min(z for x,y,z in points(name) if y > .032)
    assert abs(bottom-tip-.060) < .00002, (name, bottom-tip)
    # Follow the back of the heel pad. A collision test alone misses an
    # oversize counter. Inspect several sections of the fitted stocking.
    cover = points(stocking)
    gaps = []
    for mm in (80,90,100,110):
        rear = max((p for p in cover if abs(p[2]*1000-mm) < 1.05),key=lambda p:p[1])
        gaps.append(tree.find_nearest(rear)[3]*1000)
    assert max(gaps) < 2.5, (name, 'counter gap in mm', gaps)
    print(f'PASS {name} {(bottom-tip)*1000:.2f} mm heel, rear clearance {max(gaps):.2f} mm max')


def check_stocking_join(leg, foot):
    def edge_normals(name):
        mesh = scene.objects[name].evaluated_get(bpy.context.evaluated_depsgraph_get()).data
        return {tuple(round(x, 6) for x in mesh.vertices[p.vertex_index].co):
                mesh.corner_normals[p.index].vector.copy() for p in mesh.loops
                if .171 < mesh.vertices[p.vertex_index].co.z < .172}
    a,b = edge_normals(leg),edge_normals(foot)
    seam = a.keys() & b.keys()
    assert len(seam) == 80
    assert min(a[p].dot(b[p]) for p in seam) > cos(3*tau/360), (leg, foot, 'cuff shading')


wear(0, 0, 0, 4, False)
floor = min(p[2] for p in points('SM_Studio_Sweep'))
for side, ring in enumerate((50, 48)):
    foot, leg = f'SM_BareFoot_{side}', f'SM_Leg_{side}'
    cover, stocking = f'SM_FootSilk_{side}', f'SM_Stocking_{side}'
    pump = f'SM_RedHeel_{side}'
    assert len(points(foot) & points(leg)) == ring
    check_shin(foot, leg)
    check_shin(cover, stocking)
    check_stocking_join(stocking, cover)
    assert scene.objects[cover].active_material == scene.objects[stocking].active_material
    for mesh in (foot, cover):
        check_folds(mesh)
    for layer in (cover, stocking):
        assert not surface(foot).overlap(surface(layer)), (foot, layer)
        assert not surface(leg).overlap(surface(layer)), (leg, layer)
    assert set(scene.objects[pump].data.materials.keys()) == {
        'MAT_PatentBlack', 'MAT_ScarletSole', 'MAT_ChampagneStud', 'MAT_Welt', 'MAT_Lining'}
    for item in (pump, foot, cover):
        geometry = points(item)
        for front in (True, False):
            lowest = min(z for x, y, z in geometry if (y < -.06) == front)
            assert 0 <= lowest - floor < .0002, (item, front, lowest, floor)
wear(0, 0, 0, 2, True)
for side, ring in enumerate((50, 48)):
    instep, leg = f'SM_Instep_{side}', f'SM_Leg_{side}'
    cover, stocking = f'SM_InstepSilk_{side}', f'SM_Stocking_{side}'
    assert len(points(instep) & points(leg)) == ring
    check_shin(instep, leg, raised=True)
    check_shin(cover, stocking, raised=True)
    check_stocking_join(stocking, cover)
    assert scene.objects[cover].active_material == scene.objects[stocking].active_material
    pump = surface(f'SM_RedHeel_{side}')
    check_length(side)
    check_heel_fit(f'SM_RedHeel_{side}', cover, pump)
    for mesh in (instep, cover):
        check_folds(mesh)
    for mesh in (instep, cover, stocking, leg):
        assert not pump.overlap(surface(mesh)), ('heel clearance', mesh)
    for layer in (cover, stocking):
        assert not surface(instep).overlap(surface(layer)), (instep, layer)
print('PASS matched cuffs, no foot folds or shoe intersections, heel and forefoot contact')


for mode, name in [(0, 'SM_Sweater_20'), (1, 'SM_Dress_13')]:
    wear(mode, 1, 0, 0, True)
    head, shoulders = surface('SM_Face'), surface(name)
    for mm in range(1440, 1499):
        origin = (.0057, .0032, mm / 1000)
        for angle in range(180):
            a = tau * angle / 180
            direction = (sin(a), -cos(a), 0)
            assert any(tree.ray_cast(origin, direction, .13)[0] is not None
                       for tree in (shoulders, head)), (name, mm, angle)
    print('PASS', name, 'neck coverage from 1440 to 1498 mm')
