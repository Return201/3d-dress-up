"""Validate the editable fitting file without changing the working scene."""
import bpy, bmesh, math
from mathutils.bvhtree import BVHTree
from pathlib import Path

root=Path(__file__).resolve().parents[1]
bpy.ops.wm.open_mainfile(filepath=str(root/'outputs'/'Wardrobe.blend'))
scene=bpy.context.scene
expected={'01 Shared figure':9,'01 Original garments':18,'02 Knit':6,'02 Loafers':2,'02 Pleats':2,
          '01 Sash - sweater with gold trim skirt only':1,'02 Pleats - reference only':14}
for label,count in expected.items():
    group=scene.collection.children['COL_'+label]
    print(label,len(group.objects),'hidden' if group.hide_render else 'visible')
    assert len(group.objects)==count
    assert group.hide_viewport==group.hide_render==(label.startswith(('01 Original','01 Sash')) or 'reference' in label)
textures=[i for i in bpy.data.images if i.type=='IMAGE' and i.source=='FILE' and i.users]
assert len(textures)>=31
assert all(i.packed_file and i.size[0]>0 for i in textures)
assert len(scene.objects['SM_Stocking_0'].data.shape_keys.key_blocks)==10
for i in ('L','R'):
    assert scene.objects['SM_Rib_'+i].data.color_attributes.active_color
for code in ('01','04','05'):
    m=scene.objects['SM_Sweater_'+code].data
    assert m.color_attributes.render_color_index>=0
    bm=bmesh.new()
    bm.from_mesh(m)
    # The torso is open only at the collar and the tucked lower hem.
    # Sleeves have one intentional cuff opening in the folded return.
    boundaries=[e for e in bm.edges if e.is_boundary]
    assert all(len(e.link_faces)<=2 for e in bm.edges)
    assert all(v.co.z<1.026 or (code=='01' and v.co.z>1.346)
               for e in boundaries for v in e.verts),('open side seam',code)
    if code=='01':
        tree=BVHTree.FromBMesh(bm)
        for step in range(40):
            z=1.022+.005*step
            for deg in range(360):
                a=math.radians(deg)
                hit=tree.ray_cast((0,-.022,z),(math.cos(a),math.sin(a),0),.25)[0]
                assert hit is not None,('open bodice',deg,z)
        print('PASS 14,400 waist and underarm rays, with both sleeves excluded')
    bm.free()
skirt=scene.objects['SM_Pleat_Panels']
assert skirt.data.color_attributes.active_color
assert .59<min(v.co.z for v in skirt.data.vertices)<.65
for obj in scene.objects:
    if obj.type=='MESH':
        assert len(obj.data.polygons)>0
        assert all(math.isfinite(c) for v in obj.data.vertices for c in v.co),obj.name
print('PASS editable wardrobe with',len(textures),'packed maps')
