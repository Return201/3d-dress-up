"""Check the fitted 03 seam boundaries, both linings, and the garment-only export."""
from pathlib import Path
import bpy, bmesh, math, json, struct
from mathutils.bvhtree import BVHTree

root=Path(__file__).resolve().parents[1]
bpy.ops.wm.open_mainfile(filepath=str(root/'outputs'/'Dress.blend'))
groups=bpy.context.scene.collection.children
dress,insert,short,long,refs=[groups['COL_'+key] for key in
    ('03 Dress','03 Shoulders and arms','03 Short lining','03 Long lining','01 Shared reference')]
assert [len(c.objects) for c in (dress,insert,short,long,refs)]==[14,3,1,1,9]
assert long.hide_viewport and long.hide_render and not short.hide_viewport and not short.hide_render
parts=[*dress.objects,*insert.objects]
for ob in [*parts,*short.objects,*long.objects]:
    assert len(ob.data.polygons)>0 and not ob.data.materials[0].use_backface_culling
    assert all(math.isfinite(c) for v in ob.data.vertices for c in v.co)
details=[dress.objects['SM_Dress_'+suffix] for suffix in ('Strap_L','Strap_R','Trim')]
for ob in parts:
    if ob in details:continue
    maps=[n.image for n in ob.data.materials[0].node_tree.nodes if n.type=='TEX_IMAGE']
    assert maps and all(im.packed_file and im.size[0] for im in maps)

def tree_for(ob):
    return BVHTree.FromPolygons([v.co[:] for v in ob.data.vertices],
                                [tuple(f.vertices) for f in ob.data.polygons])

bodice=dress.objects['SM_Dress_03']
shoulder=insert.objects['SM_Dress_13']
cloth=tree_for(bodice)
body=tree_for(shoulder)
for ob in [bodice,shoulder,*details]:
    assert ob.data.color_attributes.render_color_index>=0
    assert any(n.type=='VERTEX_COLOR' for n in ob.data.materials[0].node_tree.nodes)
for ob in details:
    bm=bmesh.new()
    bm.from_mesh(ob.data)
    assert all(e.is_manifold for e in bm.edges),ob.name
    assert bm.calc_volume(signed=True)>0
    bm.free()
    surface=tree_for(ob)
    hits=surface.overlap(body)
    assert not hits,(ob.name,'intersects skin',len(hits))
    joins=[ob.data.polygons[i].center.z for i,_ in surface.overlap(cloth)]
    if 'Strap' in ob.name:
        assert min(joins)<1.21 and max(joins)>1.29,(ob.name,'detached end')
    else:
        assert min(joins)<1.275 and max(joins)>1.304,'loose neckline trim'
    print('PASS',ob.name,'closed, no skin intersections, connected to dress')

# Check shared seams with the material boundaries welded again.
bm=bmesh.new()
for obj in parts:bm.from_mesh(obj.data)
bmesh.ops.remove_doubles(bm,verts=bm.verts[:],dist=.000001)
edges={e for e in bm.edges if e.is_boundary}
loops=[]
while edges:
    queue=[edges.pop().verts[0]]
    heights=[]
    while queue:
        v=queue.pop()
        heights.append(v.co.z)
        for e in v.link_edges:
            if e in edges:
                edges.remove(e)
                queue.append(e.other_vert(v))
    loops.append((min(heights),max(heights)))
bm.free()
loops.sort()
print('Boundary ranges',loops)
assert len(loops)==2 and loops[0][1]<.85 and loops[1][0]>1.45,loops

# Test every degree, every 5 mm. Rays originate inside the dress.
for col,start in ((short,69),(long,54)):
    bm=bmesh.new()
    for obj in [*parts,*col.objects]:bm.from_mesh(obj.data)
    tree=BVHTree.FromBMesh(bm)
    bm.free()
    samples=0
    for mm in range(10*start,1351,5):
        for deg in range(360):
            a=math.radians(deg)
            hit=tree.ray_cast((.0037,-.008,mm/1000),(math.cos(a),math.sin(a),0),.35)[0]
            assert hit is not None,(col.name,deg,mm)
            samples+=1
    print('PASS',col.name,samples,'rays')

for file,expected in [(root/'outputs'/'Dress-03.glb',[*dress.objects,*short.objects]),
                      (root/'assets'/'dress.glb',[*parts,*short.objects,*long.objects])]:
    with file.open('rb') as stream:
        assert stream.read(4)==b'glTF'
        stream.seek(12)
        size,kind=struct.unpack('<I4s',stream.read(8))
        assert kind==b'JSON'
        data=json.loads(stream.read(size))
    assert {n['name'] for n in data['nodes']}=={ob.name for ob in expected}
    for node in data['nodes']:
        if node['name'] in {ob.name for ob in [*details,bodice,shoulder]}:
            primitive=data['meshes'][node['mesh']]['primitives'][0]
            assert 'COLOR_0' in primitive['attributes'],node['name']
    assert all(m.get('doubleSided') for m in data['materials'])
    assert all('bufferView' in im for im in data['images'])
    print('PASS',file.name,len(expected),'meshes with embedded textures and double-sided materials')
