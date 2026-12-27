"""Build a self-contained Yulan fitting room from the four editable sources.

blender -b --factory-startup --disable-autoexec --python-exit-code 1 -P tools/assemble_yulan.py
"""
import base64
import json
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

import bpy
from mathutils import Euler, Vector
from mathutils.bvhtree import BVHTree

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'outputs'
if not bpy.app.background or bpy.data.filepath:
    raise RuntimeError('Build from a fresh background Blender session')

# Keep the studio settings, light rig, cameras and skin shaders. Replace the GLB
# round trip with the native meshes, UVs, shape keys and jewellery groups.
bpy.ops.wm.open_mainfile(filepath=str(OUT / 'Studio.blend'), use_scripts=False)
scene = bpy.context.scene
scene.name = '玉兰 · 试衣间'
# The original studio sweep sat 2 mm below the model. Allow only a tiny
# offset for coplanar surfaces so the heel tips meet their shadows.
scene.objects['SM_Studio_Sweep'].location.z = .00199
stage = list(scene.collection.children)
old_figure = bpy.data.collections['COL_07_Yulan']
stage.remove(old_figure)
studio_shaders = {}
for mat in bpy.data.materials:
    if mat.name in ('MAT_Face', 'MAT_Hair', 'MAT_Hand_0', 'MAT_Hand_1',
                    'MAT_Jade', 'MAT_PinJade'):
        studio_shaders[mat.name] = mat
        mat.name = 'Studio_' + mat.name
        mat.use_fake_user = True
        for node in mat.node_tree.nodes:
            if node.type == 'TEX_IMAGE':
                node.image = None
assert len(studio_shaders) == 6
bpy.data.collections.remove(old_figure)
bpy.data.orphans_purge(do_recursive=True)


def group(name, parent=None, color='COLOR_05'):
    result = bpy.data.collections.new('COL_' + name)
    (parent or scene.collection).children.link(result)
    result.color_tag = color
    return result


body = group('01 玉兰', color='COLOR_03')
tops = group('02 上装', color='COLOR_04')
skirts = group('03 下装', color='COLOR_04')
dresses = group('04 连衣裙', color='COLOR_06')
shoes = group('05 鞋履', color='COLOR_02')
silk = group('06 丝袜', color='COLOR_07')
studio = group('07 摄影棚', color='COLOR_08')
for col in stage:
    studio.children.link(col)
    scene.collection.children.unlink(col)

ctrl = bpy.data.objects.new('CTRL_玉兰换装', None)
scene.collection.objects.link(ctrl)
ctrl.empty_display_type = 'CIRCLE'
ctrl.empty_display_size = .31

# Integer menus are native ID properties. All visibility and fit expressions
# belong to Blender's simple driver subset and need no registered Python code.
menus = {
    'mode': ('01 款式', ['分体搭配', '紫藤蕾丝裙', '月蓝长裙'], '切回分体搭配即可恢复上装和下装'),
    'top': ('02 上装', ['盘扣绣花衫', '一字领针织衫'], '分体搭配时生效'),
    'skirt': ('03 下装', ['金边褶裙', '高腰百褶裙'], '分体搭配时生效，腰封自动匹配'),
    'shoe': ('04 鞋履', ['方扣跟鞋', '马衔扣乐福鞋', '黑色红底高跟鞋', '光脚', '只穿丝袜'],
             '足长 24 厘米。红底鞋为 CN 240 / IT 38，跟高 6 厘米。光脚露出原肤，只穿丝袜会启用包脚袜面。穿回鞋后恢复丝袜开关。'),
}
props = {key: label for key, (label, _, _) in menus.items()}
for key, (label, choices, tip) in menus.items():
    ctrl[label] = 0
    ctrl.id_properties_ui(label).update(
        min=0, max=len(choices) - 1, default=0, description=tip,
        items=[(f'{key.upper()}_{i}', name, name, i) for i, name in enumerate(choices)])
props['silk'] = '05 丝袜'
ctrl[props['silk']] = True
ctrl.id_properties_ui(props['silk']).update(default=True, description='穿鞋时生效，光脚和只穿丝袜由鞋履菜单单独控制')


def drive(target, path, expression):
    driver = target.driver_add(path).driver
    for key in props:
        if key not in expression.split():
            continue
        var = driver.variables.new()
        var.name = key
        var.targets[0].id = ctrl
        var.targets[0].data_path = '["' + props[key] + '"]'
    driver.expression = expression
    assert driver.variables and driver.is_simple_expression, expression


def place(obj, col, hidden=None):
    col.objects.link(obj)
    obj.parent = ctrl
    if hidden:
        for path in ('hide_viewport', 'hide_render'):
            drive(obj, path, hidden)


def append_parts(file, accept, count):
    with bpy.data.libraries.load(str(OUT / file), link=False) as (src, dest):
        dest.objects = [n for n in src.objects if accept(n)]
    parts = dest.objects
    assert len(parts) == count and all(parts), (file, len(parts))
    return parts


def apply_studio_shaders(ob):
    for index, mat in enumerate(ob.data.materials):
        new = studio_shaders.get(mat.name)
        if new is None:
            continue
        for node in new.node_tree.nodes:
            if node.type == 'TEX_IMAGE':
                node.image = next(n.image for n in mat.node_tree.nodes if n.type == 'TEX_IMAGE')
            if node.type == 'TANGENT':
                node.uv_map = ob.data.uv_layers[0].name
        ob.data.materials[index] = new
        new.use_fake_user = False


def under_cloth(ob, height, condition):
    # Reversible masks keep the original leg and wrist scans editable.
    vg = ob.vertex_groups.new(name=f'覆盖 {height * 100:.1f} cm')
    vg.add([v.index for v in ob.data.vertices if v.co.z > height], 1, 'REPLACE')
    mod = ob.modifiers.new(vg.name, 'MASK')
    mod.vertex_group = vg.name
    mod.invert_vertex_group = True
    for path in ('show_viewport', 'show_render'):
        drive(mod, path, condition)


def ankle_mask(ob, indices, condition):
    group = ob.vertex_groups.new(name='鞋履 · 切换脚部')
    group.add(indices, 1., 'REPLACE')
    mask = ob.modifiers.new(group.name, 'MASK')
    mask.vertex_group = group.name
    mask.invert_vertex_group = True
    for path in ('show_viewport', 'show_render'):
        drive(mask, path, condition)


def ease(a, b, x):
    u = min(1, max(0, (x - a) / (b - a)))
    return u*u*(3 - 2*u)


def fit_neck(face):
    # Both low necklines use the fitted neck from src/wardrobe.js, in Z-up.
    face.shape_key_add(name='Basis')
    fit = face.shape_key_add(name='露肩装 · 收颈', from_mix=False)
    for point in fit.data:
        pos = point.co
        w = .23 * (1 - ease(1.467, 1.483, pos.z))
        pos.x += w * (.0057 - pos.x)
        pos.y += w * (.0032 - pos.y)
    drive(fit, 'value', 'mode != 0 or top == 1')


head = group('01.1 头部 · 发型 · 首饰', body)
legs = group('01.2 双腿', body)
hands = group('01.3 分体装双手', body)
collar = group('01.4 一字领肩颈', body)
arms = group('01.5 连衣裙肩臂和双手', body)
jacket = group('02.1 盘扣绣花衫', tops)
knit = group('02.2 一字领针织衫', tops)
gold = group('03.1 金边褶裙', skirts)
pleats = group('03.2 高腰百褶裙', skirts)
sash = group('03.3 混搭腰封', skirts)
violet = group('04.1 紫藤蕾丝裙', dresses)
blue = group('04.2 月蓝长裙', dresses)
lace = group('04.0 共用蕾丝裙身', violet)
blue.children.link(lace)  # One collection and one set of meshes in both assets.
heels = group('05.1 方扣跟鞋', shoes)
loafers = group('05.2 马衔扣乐福鞋', shoes)
red_heels = group('05.3 黑色红底高跟鞋', shoes)
feet = group('01.6 光脚', body)
toe_cover = group('06.1 包脚袜面', silk)
raised_feet = group('01.7 高跟鞋脚背', body)
raised_silk = group('06.2 高跟鞋袜面', silk)


def shade_ankle(ob):
    # Masking the ankle removes neighbouring faces. Keep the original normals
    # and blend the scanned albedo into the colour baked into the foot cuff.
    mesh = ob.data
    mesh.normals_split_custom_set_from_vertices([v.normal[:] for v in mesh.vertices])
    weight = mesh.attributes.new('AnkleBlend', 'FLOAT', 'POINT')
    for v in mesh.vertices:
        t = min(1., max(0., (abs(v.co.z - .207) - .012) / .024))
        weight.data[v.index].value = 1 - t*t*(3 - 2*t)
    tree = ob.active_material.node_tree
    color = next(n for n in tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Base Color']
    attr = tree.nodes.new('ShaderNodeAttribute')
    attr.location = (-440, 490)
    attr.attribute_name = weight.name
    blend = tree.nodes.new('ShaderNodeMixRGB')
    blend.location = (-210, 310)
    blend.inputs[2].default_value = (.674, .421, .295, 1.)
    tree.links.new(attr.outputs['Fac'], blend.inputs[0])
    tree.links.new(color.links[0].from_socket, blend.inputs[1])
    tree.links.new(blend.outputs[0], color)


for ob in append_parts('Weave.blend', lambda name: name.startswith('SM_'), 27):
    apply_studio_shaders(ob)
    n = ob.name
    if n in ('SM_Face', 'SM_Hair', 'SM_Detail_17'):
        place(ob, head)
        if n == 'SM_Face':
            fit_neck(ob)
    elif n.startswith('SM_Leg_'):
        place(ob, legs)
        shade_ankle(ob)
        under_cloth(ob, .793, 'mode == 0 and skirt == 0')
        under_cloth(ob, .758, 'mode == 0 and skirt == 1')
        under_cloth(ob, .728, 'mode == 1')
        under_cloth(ob, .605, 'mode == 2')
        ankle_mask(ob, [v.index for v in ob.data.vertices if v.co.z < .196], 'shoe >= 2')
    elif n.startswith('SM_Hand_'):
        place(ob, hands, 'mode != 0')
        under_cloth(ob, .932, 'mode == 0 and top == 1')
    elif n.startswith('SM_Stocking_'):
        place(ob, silk, 'shoe == 3 or shoe < 3 and silk == 0')
        # The lower edge of course 119 matches the new foot cuff exactly.
        uv = ob.data.uv_layers.active.data
        below = {loop.vertex_index for loop in ob.data.loops
                 if uv[loop.index].uv.y < 1 - 119.5/144}
        ankle_mask(ob, sorted(below), 'shoe == 4 or shoe == 2')
    elif n.startswith('SM_Shoe_'):
        place(ob, heels, 'shoe != 0')
    elif n in ('SM_Belt', 'SM_Skirt', 'SM_Detail_20'):
        place(ob, gold, 'mode != 0 or skirt != 0')
    else:
        place(ob, jacket, 'mode != 0 or top != 0')

bpy.data.orphans_purge(do_recursive=True)
for key, mat in studio_shaders.items():
    mat.name = key

# Leave reference scans and earlier copies of the person in the source files.
def fitted02(name):
    return name.startswith(('SM_Sweater_', 'SM_Rib_', 'SM_Loafer_')) or name in (
        'SM_Sash', 'SM_Pleat_Panels', 'SM_Pleat_Waist')


for ob in append_parts('Wardrobe.blend', fitted02, 11):
    if ob.name == 'SM_Sash':
        place(ob, sash, 'mode != 0 or top != 1 or skirt != 0')
    elif ob.name.startswith('SM_Pleat_'):
        place(ob, pleats, 'mode != 0 or skirt != 1')
    elif ob.name.startswith('SM_Loafer_'):
        place(ob, loafers, 'shoe != 1')
    else:
        place(ob, collar if ob.name == 'SM_Sweater_20' else knit, 'mode != 0 or top != 1')

for ob in append_parts('Dress.blend', lambda name: name.startswith('SM_Dress_'), 19):
    if ob.name in ('SM_Dress_08', 'SM_Dress_11', 'SM_Dress_13'):
        place(ob, arms, 'mode == 0')
    elif ob.name == 'SM_Dress_Hem_0':
        place(ob, violet, 'mode != 1')
    elif ob.name == 'SM_Dress_Hem_1':
        place(ob, blue, 'mode != 2')
    else:
        place(ob, lace, 'mode == 0')

def match_collars():
    # Match the open rim on 03 to the already fitted 02 neckline. Keep the
    # original coordinates in Basis and leave the shoulders and straps alone.
    shoulder = scene.objects['SM_Sweater_20']
    insert = scene.objects['SM_Dress_13']
    mesh = shoulder.data
    surface = BVHTree.FromPolygons([v.co for v in mesh.vertices],
                                   [p.vertices[:] for p in mesh.polygons])
    insert.shape_key_add(name='Basis')
    fit = insert.shape_key_add(name='贴合共用颈口', from_mix=False)
    for point in fit.data:
        p = point.co
        if p.z <= 1.436:
            continue
        center = Vector((.0057, .0032, p.z))
        up = .0133 * ease(1.445, 1.4765, p.z)
        hit = surface.ray_cast(center + Vector((0, 0, up)), p - center, .12)[0]
        assert hit is not None
        point.co = p.lerp(hit, ease(1.436, 1.464, p.z))
    fit.value = 1

    # Match colour and normals only where the two scans overlap. The radius
    # excludes the chin and jaw; the original portrait stays intact in Basis.
    group = bpy.data.node_groups.new('玉兰 · 肩颈衔接', 'ShaderNodeTree')
    for direction in ('INPUT', 'OUTPUT'):
        group.interface.new_socket(name='皮肤', in_out=direction, socket_type='NodeSocketShader')
    link = group.links.new
    def node(kind, x, y):
        n = group.nodes.new(kind)
        n.location = (x, y)
        return n

    coords = node('ShaderNodeTexCoord', -930, -20)
    radial = node('ShaderNodeVectorMath', -720, -15)
    radial.operation = 'MULTIPLY_ADD'
    radial.inputs[1].default_value = (1, 1, 0)
    radial.inputs[2].default_value = (-.0057, -.0032, 0)
    link(coords.outputs['Object'], radial.inputs[0])
    normal = node('ShaderNodeVectorTransform', -505, -20)
    normal.vector_type = 'NORMAL'
    normal.convert_from, normal.convert_to = 'OBJECT', 'WORLD'
    link(radial.outputs[0], normal.inputs[0])
    skin = node('ShaderNodeBsdfPrincipled', -270, -30)
    skin.inputs['Base Color'].default_value = (.643, .409, .299, 1)
    skin.inputs['Roughness'].default_value = .54
    link(normal.outputs[0], skin.inputs['Normal'])
    weight = node('ShaderNodeAttribute', -715, 255)
    weight.attribute_name = 'NeckBlend'
    active = node('ShaderNodeMath', -490, 245)
    active.operation = 'MULTIPLY'
    link(weight.outputs['Fac'], active.inputs[0])
    drive(active.inputs[1], 'default_value', 'mode != 0 or top == 1')
    mix = node('ShaderNodeMixShader', 75, 155)
    link(active.outputs[0], mix.inputs[0])
    link(node('NodeGroupInput', -250, 170).outputs[0], mix.inputs[1])
    link(skin.outputs[0], mix.inputs[2])
    link(mix.outputs[0], node('NodeGroupOutput', 285, 155).inputs[0])
    for obj in (scene.objects['SM_Face'], shoulder, insert):
        attr = obj.data.attributes.new('NeckBlend', 'FLOAT', 'POINT')
        for vertex, value in zip(obj.data.vertices, attr.data):
            x, y, z = vertex.co
            if obj.name == 'SM_Face':
                radius = ((x - .0057)**2 + (y - .0032)**2)**.5
                value.value = (1-ease(.049, .065, radius)) * (1-ease(1.487, 1.505, z))
            else:
                value.value = ease(1.422, 1.46, z)
        tree = obj.active_material.node_tree
        out = next(n for n in tree.nodes if n.type == 'OUTPUT_MATERIAL')
        blend = tree.nodes.new('ShaderNodeGroup')
        blend.node_tree = group
        blend.location = out.location.copy()
        out.location.x += 230
        tree.links.new(out.inputs['Surface'].links[0].from_socket, blend.inputs[0])
        tree.links.new(blend.outputs[0], out.inputs['Surface'])


match_collars()

# The fitted pleats, sash and long lining store fold shading in COLOR_0.
for name in ('SM_Pleat_Waist', 'SM_Pleat_Panels', 'SM_Sash', 'SM_Dress_Hem_1'):
    ob = scene.objects[name]
    tree = ob.active_material.node_tree
    shader = next(n for n in tree.nodes if n.type == 'BSDF_PRINCIPLED')
    base = shader.inputs['Base Color']
    if not base.is_linked:
        paint = tree.nodes.new('ShaderNodeVertexColor')
        paint.layer_name = ob.data.color_attributes.active_color.name
        paint.location = (-850, 60)
        mix = tree.nodes.new('ShaderNodeMixRGB')
        mix.location = (-590, 240)
        mix.blend_type = 'MULTIPLY'
        mix.inputs[0].default_value = 1.
        mix.inputs[1].default_value = base.default_value
        tree.links.new(paint.outputs['Color'], mix.inputs[2])
        tree.links.new(mix.outputs[0], base)


def moon_blue():
    """Preserve dark lace detail while changing the dye, as in the viewer."""
    graph = bpy.data.node_groups.new('玉兰 · 月蓝染色', 'ShaderNodeTree')
    for direction, label in [('INPUT', '原色'), ('OUTPUT', '布色')]:
        graph.interface.new_socket(name=label, in_out=direction, socket_type='NodeSocketColor')

    def make(kind, x, y):
        node = graph.nodes.new(kind)
        node.location = (x, y)
        return node

    connect = graph.links.new
    # Replace baked background colour at the lower edge with the violet
    # underlay used by the web material. Do this before applying the blue dye.
    raw = make('NodeGroupInput', -1730, 150).outputs[0]
    height = make('ShaderNodeSeparateXYZ', -1480, 490)
    connect(make('ShaderNodeTexCoord', -1730, 490).outputs['Object'], height.inputs[0])
    lower = make('ShaderNodeMapRange', -1250, 490)
    lower.interpolation_type = 'SMOOTHSTEP'
    for i, v in enumerate((.70, .765, .92, 0.), 1):
        lower.inputs[i].default_value = v
    connect(height.outputs['Z'], lower.inputs[0])
    luminance = make('ShaderNodeVectorMath', -1490, -20)
    luminance.operation = 'DOT_PRODUCT'
    luminance.inputs[1].default_value = (.28, .51, .21)
    connect(raw, luminance.inputs[0])
    shade = make('ShaderNodeMapRange', -1260, -20)
    for i, v in enumerate((.21 * .04, .21 * 1.22, .04, 1.22), 1):
        shade.inputs[i].default_value = v
    connect(luminance.outputs['Value'], shade.inputs[0])
    lining = make('ShaderNodeVectorMath', -1040, -20)
    lining.operation = 'SCALE'
    lining.inputs[0].default_value = (.175, .099, .206)
    connect(shade.outputs[0], lining.inputs['Scale'])
    clean = make('ShaderNodeMixRGB', -865, 220)
    connect(lower.outputs[0], clean.inputs[0])
    connect(raw, clean.inputs[1])
    connect(lining.outputs[0], clean.inputs[2])
    base = clean.outputs[0]
    lum = make('ShaderNodeRGBToBW', -665, -55)
    connect(base, lum.inputs[0])
    mask = make('ShaderNodeMapRange', -445, 40)
    mask.interpolation_type = 'SMOOTHSTEP'
    mask.inputs[1].default_value = .009
    mask.inputs[2].default_value = .07
    connect(lum.outputs[0], mask.inputs[0])
    value = make('ShaderNodeMapRange', -445, -250)
    for i, v in enumerate((.102 * .18, .102 * 1.44, .24314, 1.40612), 1):
        value.inputs[i].default_value = v
    connect(lum.outputs[0], value.inputs[0])
    blue_dye = make('ShaderNodeVectorMath', -195, -250)
    blue_dye.operation = 'SCALE'
    blue_dye.inputs[0].default_value = tuple(((c/255+.055)/1.055)**2.4 for c in (62, 104, 142))
    connect(value.outputs[0], blue_dye.inputs['Scale'])
    enabled = make('ShaderNodeMath', -195, 50)
    enabled.operation = 'MULTIPLY'
    connect(mask.outputs[0], enabled.inputs[0])
    drive(enabled.inputs[1], 'default_value', 'mode == 2')
    dye = make('ShaderNodeMixRGB', 45, 160)
    connect(enabled.outputs[0], dye.inputs[0])
    connect(base, dye.inputs[1])
    connect(blue_dye.outputs[0], dye.inputs[2])
    connect(dye.outputs[0], make('NodeGroupOutput', 270, 160).inputs[0])
    return graph


palette = moon_blue()
for ob in lace.objects:
    if ob.name in ('SM_Dress_05', 'SM_Dress_Trim', 'SM_Dress_Strap_L', 'SM_Dress_Strap_R'):
        continue
    graph = ob.active_material.node_tree
    shader = next(n for n in graph.nodes if n.type == 'BSDF_PRINCIPLED')
    socket = shader.inputs['Base Color']
    origin = socket.links[0].from_socket
    tint = graph.nodes.new('ShaderNodeGroup')
    tint.node_tree = palette
    tint.location = shader.location.copy()
    shader.location.x += 250
    next(n for n in graph.nodes if n.type == 'OUTPUT_MATERIAL').location.x += 250
    graph.links.new(origin, tint.inputs[0])
    graph.links.new(tint.outputs[0], socket)

def fit_flat_stocking(leg, foot):
    # Pull the lower four knit courses onto the resting ankle. Look up the
    # matching course by UV because GLB splits the seam at the rear.
    edge = {}
    uv = foot.data.uv_layers.active.data
    for loop in foot.data.loops:
        u, v = uv[loop.index].uv
        if abs((1-v)*144-119) < .001:
            edge[round(u*80) % 80] = foot.data.vertices[loop.vertex_index].co.copy()
    assert len(edge) == 80
    key = leg.shape_key_add(name='平放脚踝', from_mix=False)
    for i, target in edge.items():
        start = leg.data.vertices[115*80+i].co
        for j in range(116, 120):
            key.data[j*80+i].co = start.lerp(target, (j-115)/4)
    # The ankle now sits above the 6 cm heel. Both inserts share this cuff.
    drive(key, 'value', 'shoe == 2 or shoe == 4')


def sheer_heel_material(mat):
    """The heel stretches the same nylon over the leg and instep."""
    tree = mat.node_tree
    bsdf = next(n for n in tree.nodes if n.type == 'BSDF_PRINCIPLED')

    def node(kind, name, x, y):
        n = tree.nodes.new('ShaderNode' + kind)
        n.label = name
        n.location = (x, y)
        return n

    # Both parts share the continuous Knit UV at course 119. Match the
    # stitch dimensions in the two directions, including the wrap at U=1.
    uv = node('TexCoord', '连续袜面', -1440, 620)
    stretch = node('VectorMath', '经纬比例', -1220, 620)
    stretch.operation = 'MULTIPLY'
    stretch.inputs[1].default_value = (1., 3.68, 1.)
    tree.links.new(uv.outputs['UV'], stretch.inputs[0])
    yarn = node('TexNoise', '细旦尼龙', -1000, 620)
    tree.links.new(stretch.outputs[0], yarn.inputs[0])
    yarn.inputs['Scale'].default_value = 212.
    yarn.inputs['Detail'].default_value = 1.2
    density = node('Math', '透肤度', -775, 580)
    density.operation = 'MULTIPLY_ADD'
    tree.links.new(yarn.outputs['Fac'], density.inputs[0])
    density.inputs[1].default_value = .296
    density.inputs[2].default_value = .389
    edge = node('LayerWeight', '边缘叠色', -775, 340)
    thickness = node('Math', '侧面密度', -540, 500)
    thickness.operation = 'MULTIPLY_ADD'
    tree.links.new(edge.outputs['Facing'], thickness.inputs[0])
    thickness.inputs[1].default_value = .334
    tree.links.new(density.outputs[0], thickness.inputs[2])
    wear = node('Mix', '抬跟张力', -330, 440)
    wear.data_type = 'FLOAT'
    drive(wear.inputs[0], 'default_value', 'shoe == 2')
    wear.inputs[2].default_value = bsdf.inputs['Alpha'].default_value
    tree.links.new(thickness.outputs[0], wear.inputs[3])
    tree.links.new(wear.outputs[0], bsdf.inputs['Alpha'])
    drive(bsdf.inputs['Roughness'], 'default_value', '.528 if shoe == 2 else .36')
    tint = node('MixRGB', '薄纱反光', -330, 720)
    drive(tint.inputs[0], 'default_value', 'shoe == 2')
    tint.inputs[1].default_value = bsdf.inputs['Base Color'].default_value
    tint.inputs[2].default_value = (.015, .014, .029, 1.)
    tree.links.new(tint.outputs[0], bsdf.inputs['Base Color'])


sheer_heel_material(scene.objects['SM_Stocking_0'].active_material)

# Only the two foot poses, their covers and the pumps are imported. They share
# the existing controller, and the leg and foot use the same stocking shader.
bpy.ops.object.select_all(action='DESELECT')
bpy.ops.import_scene.gltf(filepath=str(ROOT / 'assets/footwear.glb'))
for ob in list(bpy.context.selected_objects):
    for col in list(ob.users_collection):
        col.objects.unlink(ob)
    if ob.name.startswith('SM_RedHeel_'):
        place(ob, red_heels, 'shoe != 2')
    elif ob.name.startswith('SM_Instep_'):
        place(ob, raised_feet, 'shoe != 2')
    elif ob.name.startswith('SM_InstepSilk_'):
        ob.data.materials[0] = scene.objects['SM_Stocking_0'].active_material
        place(ob, raised_silk, 'shoe != 2 or silk == 0')
    elif ob.name.startswith('SM_BareFoot_'):
        place(ob, feet, 'shoe < 3')
    elif ob.name.startswith('SM_FootSilk_'):
        ob.data.materials[0] = scene.objects['SM_Stocking_0'].active_material
        fit_flat_stocking(scene.objects['SM_Stocking_' + ob.name[-1]], ob)
        place(ob, toe_cover, 'shoe != 4')
    else:
        raise ValueError(ob.name)
assert all(len(group.objects) == 2 for group in (red_heels, feet, toe_cover, raised_feet, raised_silk))

# Reuse the project's product photos as embedded asset icons.
cards = json.loads((ROOT / 'assets' / 'closet-previews.json').read_text(encoding='utf-8'))
products = ((jacket, 'top0'), (knit, 'top1'), (gold, 'bottom0'), (pleats, 'bottom1'),
            (violet, 'dress0'), (blue, 'dress1'), (heels, 'shoes0'), (loafers, 'shoes1'),
            (red_heels, 'shoes2'))
(ROOT / 'work').mkdir(exist_ok=True)
with TemporaryDirectory(dir=ROOT / 'work') as tmp:
    for col, key in products:
        col.asset_mark()
        col.asset_data.description = '玉兰试衣间 · 选择 CTRL_玉兰换装，在物体自定义属性中换装'
        col.asset_data.tags.new('玉兰')
        if col == red_heels:
            col.asset_data.description = '黑色漆皮铆钉 T 带 · CN 240 / IT 38 · 跟高 6 厘米'
            col.asset_data.tags.new('CN 240')
            col.asset_data.tags.new('IT 38')
        photo = Path(tmp) / (key + '.jpg')
        photo.write_bytes(base64.b64decode(cards[key].split(',')[1]))
        # Assign the preview directly, without writing to a user thumbnail cache.
        image = bpy.data.images.load(str(photo))
        image.colorspace_settings.name = 'Non-Color'
        scale = 256 / max(image.size)
        image.scale(*(round(v * scale) for v in image.size))
        preview = col.preview_ensure()
        preview.image_size = image.size
        preview.image_pixels_float[:] = image.pixels[:]
        bpy.data.images.remove(image)
        assert preview.is_image_custom

instructions = bpy.data.texts.new('玉兰 · 换装说明')
instructions.write("""选择 CTRL_玉兰换装 → 物体属性 → 自定义属性  |  先选「款式」，再选上装、下装或鞋履。

玉兰  /  试衣间

01  分体搭配下可分别更换上装和下装。选连衣裙会暂时收起两件分体装。
02  紫藤和月蓝共用同一组蕾丝衣片。肩臂、内衬和配色随款式自动切换。
03  足长 24 厘米。「04 鞋履」可选黑色红底高跟鞋（CN 240 / IT 38，跟高 6 厘米）、光脚或只穿丝袜。穿鞋时使用「05 丝袜」开关。
04  F12 渲染当前造型。场景属性中可选择全身、肖像或棚景相机。
05  服装集合已标记资产，缩略图来自网页。请在本文件用控制器试穿。
06  空格播放五段站姿动作。时间轴有分段标记，第 1 帧为原始站姿。
07  回到第 1 帧，选中 ARM_Yulan，在动作编辑器中选择单段 AN_Yulan 动作或「玉兰 · 动作预览」。
08  服装显隐由驱动器管理。五段动作保留双脚着地，适用于当前分件模型。
09  每指有三节骨骼，例如 L_index、L_index_mid、L_index_tip 分别控制左手食指的三个关节。
10  裙摆与衣袖的物理结果已烘焙进动作，打开即可播放。网页播放时会按动作速度和切换过程实时求解。
""")
instructions.cursor_set(0)
instructions.use_fake_user = True
scene['About'] = '玉兰 · 选择 CTRL_玉兰换装 → 物体属性 → 自定义属性'
scene.camera = scene.objects['CAM_FullLength']
scene.render.filepath = '//Yulan-render.png'
bpy.ops.object.select_all(action='DESELECT')
bpy.context.view_layer.objects.active = ctrl
ctrl.select_set(True)
bpy.context.workspace.name = '玉兰 · 换装'
for area in bpy.context.screen.areas:
    if area.type == 'VIEW_3D':
        space = area.spaces.active
        space.region_3d.view_rotation = Euler((1.554, 0, .095)).to_quaternion()
        space.region_3d.view_location = (0, 0, .85)
        space.region_3d.view_distance = 2.12
        space.region_3d.view_perspective = 'ORTHO'
        space.overlay.show_overlays = False
        space.shading.type = 'MATERIAL'
    elif area.type == 'PROPERTIES':
        area.spaces.active.context = 'OBJECT'
    elif area.type == 'DOPESHEET_EDITOR':
        area.ui_type = 'TIMELINE'

scene.frame_set(1)
bpy.context.view_layer.update()
bpy.data.orphans_purge(do_recursive=True)
# Blender can retain empty library handles until the next file load.
for library in list(bpy.data.libraries):
    assert not library.users_id, library.name
    bpy.data.libraries.remove(library)
assert not bpy.data.libraries
assert len(ctrl.children) == 67
sys.path.insert(0, str(ROOT / 'tools'))
import yulan_motion
yulan_motion.build()
assert all(im.packed_file for im in bpy.data.images if im.source == 'FILE')
bpy.context.preferences.filepaths.file_preview_type = 'NONE'
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT / 'Yulan.blend'), compress=True)
print('YULAN', len(ctrl.children), 'parts,', len(products), 'catalogued pieces,',
      len(bpy.data.images), 'images')
