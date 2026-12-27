"""Generate the unshod fit and black patent pumps in the Yulan coordinate system.

Run in a fresh background Blender session. Only the cropped left and right
feet of the workspace clay reference are used. The resulting GLB is local
and can be used by both build pipelines without the original scan.
"""
import json
import struct
import sys
from math import pi, tau
from pathlib import Path

import bmesh
import bpy
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tools'))
sys.dont_write_bytecode = True
from garment_mesh import coords, world, Fabric, points, ease, unit, smooth, mix, ang, surface
from shoe_edges import Last

if not bpy.app.background or bpy.data.filepath:
    raise RuntimeError('Start with an empty background session')
bpy.ops.wm.open_mainfile(filepath=str(ROOT / 'outputs/Weave.blend'), use_scripts=False)
scene = bpy.context.scene
out = bpy.data.collections.new('Footwear')
scene.collection.children.link(out)


def scan():
    path = (Path(sys.argv[sys.argv.index('--')+1]) if '--' in sys.argv
            else ROOT.parent / '2026123101_jianmo/clayModel.glb')
    with path.open('rb') as stream:
        stream.seek(12)
        size, kind = struct.unpack('<II', stream.read(8))
        info = json.loads(stream.read(size))
        stream.read(8)
        start = stream.tell()
        mesh = info['meshes'][0]['primitives'][0]

        def read(index, dim, code):
            spec = info['accessors'][index]
            assert spec['componentType'] == code
            view = info['bufferViews'][spec['bufferView']]
            stream.seek(start + view.get('byteOffset', 0) + spec.get('byteOffset', 0))
            return np.fromfile(stream, {5126: '<f', 5125: '<u4'}[code],
                               spec['count']*dim).reshape(-1, dim)

        xyz = read(mesh['attributes']['POSITION'], 3, 5126).astype(float)
        triangles = read(mesh['indices'], 1, 5125).reshape(-1, 3)
    xyz *= 166 / xyz[:, 1].max()
    xyz[:, 0] -= .5*(xyz[:, 0].max()+xyz[:, 0].min())
    return xyz, triangles[xyz[:, 1][triangles].max(1) < 20.8]


def material(name, color, roughness, metal=0.0, coat=0.0):
    mat = bpy.data.materials.new('MAT_' + name)
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    mat.diffuse_color = (*color, 1)
    bsdf.inputs['Base Color'].default_value = mat.diffuse_color
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = metal
    bsdf.inputs['Coat Weight'].default_value = coat
    bsdf.inputs['Coat Roughness'].default_value = .17
    return mat


def make(name, p, faces, mat):
    geo = bpy.data.meshes.new('Geo_' + name)
    geo.from_pydata(world(p).tolist(), [], faces)
    geo.update()
    ob = bpy.data.objects.new('SM_' + name, geo)
    out.objects.link(ob)
    geo.materials.append(mat)
    return ob


def finish(ob):
    m = ob.data
    bm = bmesh.new()
    bm.from_mesh(m)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(m)
    bm.free()
    m.polygons.foreach_set('use_smooth', np.ones(len(m.polygons), dtype=bool))
    m.update()
    assert not m.validate() and np.isfinite(coords(ob)).all(), ob.name


# Join above the heel of the original raised last. This keeps its swelling
# out of the straight shins without touching the two original shoe fits.
LEG_CUT = .196
CUFF = 119


def flat_point(side, last, a, h):
    """Resting foot. Continue the taper above the malleoli into the calf."""
    s = 2*side - 1
    levels = [7.5, 9., 10.5, 12., 14., 16., 19.6]
    rear = curve(levels, [-3.93, -3.81, -3.65, -3.54, -3.46, -3.44, -3.48], h)
    front = curve(levels, [5.28, 4.22, 3.75, 3.54, 3.40, 3.27, 3.14], h)
    width = curve(levels, [2.85, 2.64, 2.46, 2.37, 2.33, 2.34, 2.39], h)
    z = np.cos(a)
    # A narrower posterior section defines the Achilles tendon above the heel.
    x = s*(9.045+.09*ease(10., 18., h)) + np.sin(a)*width*(1+.16*z)
    p = points(x, h, mix(rear, front, .5+.5*z))
    # Continue each shin downwards from its own centre and tangent. A
    # common mirrored centre introduces a visible kink on the left side.
    target = last.point(a, np.maximum(h, 19.6), -.126)
    depth = np.maximum(19.6-h, 0.)
    target[:, 0] -= s*depth*((.042,.016)[side]+s*.012*np.sin(a))
    target[:, 2] += depth*(.043+.007*z)
    target[:, 1] = h
    return mix(p, target, ease(11.8, 19.45, h)[:, None])


def join_ankle(ob, side, last):
    """Use exactly the boundary left by the mask on the original leg."""
    leg = bmesh.new()
    leg.from_mesh(scene.objects['SM_Leg_'+str(side)].data)
    bmesh.ops.delete(leg, geom=[v for v in leg.verts if v.co.z < LEG_CUT], context='VERTS')
    edge = [e for e in leg.edges if e.is_boundary and e.verts[0].co.z < .25]
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z > .158], context='VERTS')
    bmesh.ops.delete(bm, geom=[e for e in bm.edges if e.is_wire], context='EDGES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bridge = [e for e in bm.edges if e.is_boundary and e.verts[0].co.z > .135]
    ring = {v: bm.verts.new(v.co) for v in dict.fromkeys(v for e in edge for v in e.verts)}
    bridge += [bm.edges.new((ring[a], ring[b])) for a,b in (e.verts for e in edge)]
    bmesh.ops.bridge_loops(bm, edges=bridge)
    assert sum(e.is_boundary for e in bm.edges if e.verts[0].co.z>.135) == len(edge)
    # The two irregular cut loops have different densities. Relax the bridge
    # in cylindrical coordinates, holding the seam and the bony ankle fixed.
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if any(v.co.z>.135 for v in f.verts)])
    for height in (.166, .176, .186):
        bmesh.ops.bisect_plane(bm, geom=[*bm.verts,*bm.edges,*bm.faces],
                               plane_co=(0,0,height),plane_no=(0,0,1),dist=.00001)
    fixed = set(ring.values())
    inner = [v for v in bm.verts if v.co.z > .138 and v not in fixed]
    adjacent = list({v for p in inner for e in p.link_edges for v in e.verts})
    idx = {v:i for i,v in enumerate(adjacent)}
    rows = np.array([idx[v] for v in inner])
    ij = [(idx[v],idx[e.other_vert(v)]) for v in inner for e in v.link_edges]
    i,j = np.array(ij).T
    count = np.bincount(i, minlength=len(adjacent))[rows]
    p = np.array([v.co[:] for v in adjacent])[:,[0,2,1]]*[100,100,-100]
    phi = np.arctan2(p[:, 0] - (2*side-1)*9.065, p[:, 2]-.12)
    q = np.column_stack([np.cos(phi),np.sin(phi),p[:,1]])
    for _ in range(18):
        mean = np.zeros_like(q)
        np.add.at(mean, i, q[j])
        q[rows] = mix(q[rows], mean[rows]/count[:,None], .68)
        q[rows,:2] = unit(q[rows,:2])
    # Project every row from the same cylindrical parameterisation, including
    # the transition to the scan. A second projection at the boundary folds it.
    verts = [v for v in bm.verts if v.co.z > .081 and v not in fixed]
    orig = np.array([v.co[:] for v in verts])[:, [0,2,1]]*[100,100,-100]
    phi = np.arctan2(orig[:, 0]-(2*side-1)*9.065, orig[:, 2]-.12)
    height = orig[:, 1].copy()
    for k,v in enumerate(verts):
        if v in idx:
            u,w,height[k] = q[idx[v]]
            phi[k] = np.arctan2(w,u)
    target = flat_point(side, last, phi, height)
    loc = mix(orig, target, ease(8.1, 11.7, height)[:, None])
    for vertex, pos in zip(verts, world(loc)):
        vertex.co = pos
    relax_seam(bm)
    bm.to_mesh(ob.data)
    bm.free()
    leg.free()


def relax_seam(bm):
    # Repair skinny triangles left where the scan changes vertex density.
    # Move only interior vertices. Never change the exact leg boundary.
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    zone = [f for f in bm.faces if len(f.verts)==3 and f.calc_center_median().z > .095]
    edges = [e for e in bm.edges if not e.is_boundary and min(v.co.z for v in e.verts)>.096]
    bmesh.ops.beautify_fill(bm, faces=zone, edges=edges, method='AREA')
    # An angular peak on the scan rim can leave a long diagonal with a
    # folded sliver. Span the two adjacent valleys instead.
    bm.normal_update()
    for f in list(bm.faces):
        if not f.is_valid or len(f.verts)!=3:
            continue
        pos = f.calc_center_median()
        if pos.z < .15:
            continue
        pos.x -= np.sign(pos.x)*.091
        pos.z = 0
        if f.normal.dot(pos.normalized()) > .3:
            continue
        edge = max(f.edges, key=lambda e: e.calc_length())
        if edge.is_manifold and all(len(a.verts)==3 for a in edge.link_faces):
            bmesh.ops.rotate_edges(bm, edges=[edge], use_ccw=True)
    for _ in range(8):
        bm.normal_update()
        bad = set()
        for f in bm.faces:
            pos = f.calc_center_median()
            if pos.z < .095:
                continue
            pos.x -= np.sign(pos.x)*.091
            pos.z = 0
            if f.normal.dot(pos.normalized()) < .6 or any(
                    e.is_manifold and e.calc_face_angle() > 1.1 for e in f.edges):
                bad.update(v for v in f.verts if not v.is_boundary)
        if not bad:
            break
        bmesh.ops.smooth_vert(bm, verts=list(bad), factor=.54,
                              use_axis_x=True, use_axis_y=True, use_axis_z=True)


# Model height 170 cm. The working last is CN 240 / IT 38 on this style.
# All fitting dimensions are in cm. Keep the ankle registration in both poses.
FOOT_CM = 24.
TURN = .107


def fit_resting_length(p, side):
    """Size a foot on the ground, keeping the heel pad, ankle and toes intact."""
    x,h,z = p.T
    sign = 2*side-1
    axis = np.array([sign*TURN,1.]) / np.hypot(1.,TURN)
    planar = p[:,::2]
    # Ease a slightly broader ball into the heel, centring it under the last.
    base = ease(10.,5.,h)
    across = sign*x-9.18-TURN*z
    ball = ease(-1.,9.,z)
    x += sign*base*((.025+.044*ball)*across + mix(.29,-.27,ball))
    reach = ease(-2.,14.,z)*base
    # Longest toe and rearmost heel mark in the footprint. Use their actual
    # planar separation, independent of the toe-out and left/right asymmetry.
    sole_mask = h < 5.
    marks = planar[sole_mask]
    a = marks[:,1].argmin()
    for _ in range(5):
        b = np.argmax(np.sum((marks-marks[a])**2,axis=1))
        a = np.argmax(np.sum((marks-marks[b])**2,axis=1))
        delta = FOOT_CM - np.linalg.norm(marks[b]-marks[a])
        planar += (delta*reach)[:,None]*axis
        marks = planar[sole_mask]
    assert abs(delta) < .001


def bare_foot(side, last):
    sign = 2*side-1
    # Crop before creating any Blender data. Weld UV seams before reduction.
    triangles = lower[sign*raw[lower[:, 0], 0] > 0]
    ids, faces = np.unique(triangles.ravel(), return_inverse=True)
    skin = material('FootSkin_' + str(side), (1, 1, 1), .64)
    ob = make('BareFoot_'+str(side), raw[ids], faces.reshape(-1, 3).tolist(), skin)
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=.000004)
    bm.to_mesh(ob.data)
    bm.free()
    bpy.context.view_layer.objects.active = ob
    reduction = ob.modifiers.new('Preserve toes', 'DECIMATE')
    reduction.ratio = min(1, 24500 / len(ob.data.polygons))
    bpy.ops.object.modifier_apply(modifier=reduction.name)
    p = coords(ob)
    # Shift the heel under the ankle, keep the arch and a relaxed turnout.
    p[:, 0] = (p[:, 0] - sign*8.34)*.987 + sign*9.19
    p[:, 2] = (p[:, 2]+3.06)*1.02
    x, h, z = p.T
    h[:] = np.maximum(0., h - .147*ease(3, -1, z) - .014*ease(7, 11, z))
    h[:] += .004
    fit_resting_length(p, side)
    ob.data.vertices.foreach_set('co', world(p).ravel())
    join_ankle(ob, side, last)
    finish(ob)
    match_skin_normals(ob, side)
    p = coords(ob)
    x, h, z = p.T
    # Match the leg albedo, adding warmth to the toes and heel pad.
    color = np.array([.674, .421, .295])
    tips = ease(11.2, 15.8, z)*ease(3.4, 1.7, h)
    heel = ease(-.1, -3.8, z)*ease(6., 1., h)
    flush = (tips + .53*heel + .35*ease(1.8, .15, h))[:, None]
    paint = color + np.array([.022, -.064, -.036])*flush
    # Local occlusion in the gaps between toes.
    norm = np.empty((len(p), 3), 'f')
    ob.data.vertices.foreach_get('normal', norm.ravel())
    shade = tips * (.12*(1-abs(norm[:, 2])) + .08*(1-ease(12.8, 15.8, z)))
    paint *= 1-shade[:, None]
    apply_complexion(ob, skin, paint)
    return ob


def match_skin_normals(ob, side):
    # Keep shading continuous where the two meshes meet. The leg retains
    # these same normals when its lower triangles are masked out.
    leg = scene.objects['SM_Leg_'+str(side)].data
    seam = {v.co[:]: v.normal[:] for v in leg.vertices if LEG_CUT <= v.co.z < .22}
    ob.data.normals_split_custom_set_from_vertices(
        [seam.get(v.co[:], v.normal[:]) for v in ob.data.vertices])


def apply_complexion(ob, skin, paint):
    attr = ob.data.color_attributes.new(name='Complexion', type='FLOAT_COLOR', domain='POINT')
    attr.data.foreach_set('color', np.column_stack([paint, np.ones(len(paint))]).astype('f').ravel())
    ob.data.color_attributes.active_color = attr
    tree = skin.node_tree
    node = tree.nodes.new('ShaderNodeVertexColor')
    node.layer_name = attr.name
    node.location = (-600, 240)
    tree.links.new(node.outputs[0], next(n for n in tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs[0])


def ankle_course(side, sock):
    """Both inserts join the same straightened shin above the ankle bones."""
    grid = coords(sock)[:(CUFF+1)*80].reshape(-1,80,3)
    base = grid[CUFF].copy()
    base[:,::2] = grid[CUFF-4,:,::2]
    base[:,0] += (.086,-.032)[side]
    base[:,0] = mix(base[:,0].mean(), base[:,0], .98)
    base[:,2] += .086
    return base, grid[CUFF-4]


def foot_silk(side, foot, sock):
    """Sweep close-fitting sections around the heel and across all five toes."""
    p = coords(foot)
    edges = np.empty((len(foot.data.edges), 2), 'i')
    foot.data.edges.foreach_get('vertices', edges.ravel())
    u, v = edges.T
    base, upper = ankle_course(side,sock)
    a = ang(80)-pi
    uv = np.stack([np.sin(a), np.cos(a)], axis=1)
    n = ang(128)
    support = np.stack([np.sin(n), np.cos(n)], axis=1)
    denom = np.maximum(.0001, uv @ support.T)
    rings = [base]
    # The fan has its centre outside the instep so sections never cross.
    def section(y, z, angle):
        forward = np.array([0, -np.cos(angle), np.sin(angle)])
        up = np.array([0, np.sin(angle), np.cos(angle)])
        center = np.array([0, y, z])
        d = (p-center) @ forward
        hit = (d[u] < 0) != (d[v] < 0)
        i, j = u[hit], v[hit]
        samples = mix(p[i], p[j], (d[i]/(d[i]-d[j]))[:, None])
        if z > 11.:
            # The cloth bridges the round ends of adjacent toes. Include a
            # narrow band on either side of the section to avoid vertical steps.
            samples = np.vstack([samples, p[np.abs(d) < .33]])
        pts = np.column_stack([samples[:, 0], (samples-center) @ up])
        pivot = (pts.min(0)+pts.max(0))*.5
        # Support lines describe the taut convex perimeter between adjacent toes.
        lim = ((pts-pivot) @ support.T).max(0) + .12
        r = (lim[None, :] / denom).min(1)
        profile = pivot + uv*r[:, None]
        rings.append(center + profile[:, :1]*[1., 0., 0.] + profile[:, 1:]*up)

    for y in np.linspace(base[0, 1]-.21, 10.8, 27):
        section(y, 9., 0.)
    for t in np.linspace(0., pi/2, 65)[1:]:
        section(10.8, 9., t)
    for z in np.linspace(9., p[:, 2].max()-.018, 57)[1:]:
        section(10.8, z, pi/2)
    rings = smooth(np.array(rings), 2, axis=0, loop=False)
    # Ease the regular round sections into the slightly asymmetric upper
    # grid over multiple courses, preserving the tangent at the join.
    tangent = (base-upper)/4
    tangent *= .21/(70/144)
    for k in range(1,12):
        continuation = base + min(k,2)*tangent
        continuation[:, 1] = rings[k, :, 1]
        rings[k] = mix(continuation, rings[k], ease(0,12,k))
    # The end cap is a single convex plane in front of the last complete row.
    rings[-1, :, 2] = p[:,2].max()+.024
    tip = rings[-1].mean(0)
    extra = [mix(tip, rings[-1], r)+[0., 0., z] for r, z in ((.74,.081),(.4,.134),(.15,.156))]
    rings = np.concatenate([rings, extra])
    b = rings[:, :, 1]
    b[:] = np.maximum(.0005, b)
    g = Fabric()
    first, end = g.loft(rings, [1]*len(rings))
    pole = g.add(tip+[0.,0.,.164], 1)[0]
    g.faces.extend([[i,j,pole] for i,j in zip(end,np.roll(end,-1))])
    ob = make('FootSilk_'+str(side), np.asarray(g.p), g.faces, cover)
    finish(ob)
    knit_uv(ob, rings)


def knit_uv(ob, rings):
    mesh = ob.data
    layer = mesh.uv_layers.new(name='Knit')
    # One continuous knit coordinate through the ankle. Split UVs at the back.
    arc = np.r_[0., np.cumsum(np.linalg.norm(np.diff(rings, axis=0), axis=2).mean(1))]
    arc = np.r_[arc,arc[-1]+.175]
    for face in mesh.polygons:
        indices = np.array(face.vertices)
        row, col = indices//80, (indices % 80).astype(float)
        pole = row == len(rings)
        if np.ptp(col[~pole]) > 40:
            col = np.where(col == 0, 80, col)
        if pole.any():
            col[pole] = col[~pole].mean()
        for index, x, y in zip(face.loop_indices, col/80, 1-CUFF/144-arc[row]/70):
            layer.data[index].uv = x, y
    return ob


def curve(samples, values, query):
    """Monotone cubic profile with continuous tangents."""
    x, y = np.asarray(samples, float), np.asarray(values, float)
    slopes = np.diff(y)/np.diff(x)
    a, b = slopes[:-1], slopes[1:]
    d = np.r_[slopes[0], np.where(a*b > 0, 2*a*b/(a+b+1e-12), 0), slopes[-1]]
    q = np.clip(query, x[0], x[-1])
    k = np.clip(np.searchsorted(x, q)-1, 0, len(x)-2)
    h = x[k+1]-x[k]
    t = (q-x[k])/h
    return mix(y[k], y[k+1], t*t*(3-2*t)) + h*t*(1-t)*((1-t)*d[k]-t*d[k+1])


HEEL_CM = 6.
PIN_Z = -3.91


def sole(z):
    """Ground to underside of the red outsole, in centimetres."""
    return curve([-6.,-3.,-1.75,0.,1.85,3.5,5.25,6.75,8.5,9.7,10.8,12.,15.,17.,19.6],
                 [HEEL_CM,HEEL_CM,5.93,5.45,4.63,3.40,1.93,.82,.14,.024,0.,.018,.10,.20,.379],z)


class RaisedFoot:
    """Six-centimetre last. Cross sections turn from forefoot to shin."""
    def __init__(self, side, last):
        self.sign = 2*side - 1
        self.side = side
        self.last = last

    def axis(self, z):
        return self.sign*(9.18+TURN*z)

    def section(self, a, station):
        # Pair the dorsal ridge and plantar contact line independently.
        # The axes of the sections pivot around the heel rather than
        # compressing the whole foot when the heel comes down.
        a,t = np.broadcast_arrays(np.atleast_1d(a), np.atleast_1d(station))
        levels = [0.,.4,1.,1.75,2.6,3.45,4.08,5.35,6.50,7.55,8.45,9.35,10.1,
                  10.95,11.90,12.85,13.65,14.7,16.,17.2]
        front = curve(levels,[17.31,17.18,16.75,15.92,14.79,13.62,12.54,10.98,9.43,
                              8.18,7.02,5.95,5.30,4.68,4.16,3.82,3.60,3.46,3.34,3.25],t)
        top = curve(levels,[1.76,2.04,2.35,2.75,3.17,3.57,*levels[6:]],t)
        back = curve(levels,[17.31,17.14,16.72,15.84,14.55,13.28,11.96,9.19,7.35,
                             5.90,4.47,3.02,1.48,-.48,-3.22,-5.07,-4.94,-4.45,-3.80,-3.5],t)
        bed = sole(back) + .529
        bed += curve(levels,[.974,.451,.214,.108,.053,.022,.01,.009,.035,.085,.118,.098,
                             .057,.034,.123,1.46,3.43,6.76,9.01,10.67],t)
        width = curve(levels,[.22,.75,1.39,2.23,3.17,3.83,4.13,4.02,3.63,3.20,
                              2.94,2.73,2.67,2.71,2.74,2.715,2.68,2.54,2.5,2.52],t)
        sn,cs = np.sin(a),np.cos(a)
        outside = self.sign*sn
        load = ease(1.2,3.8,t)*ease(13.75,10.55,t)
        arch = ease(4.,7.8,t)*ease(11.95,9.6,t)*np.maximum(0.,-outside)**2
        u = (.5+.5*cs)**(1.+.43*load)
        z = mix(back,front,u)
        h = mix(bed,top,u)+.344*arch*ease(.38,-.74,cs)
        x = self.axis(z)+sn*(width-.192*arch+.087*load*outside)
        # A shallow medial bias leaves room for the longest toe and
        # draws the shorter lateral toes away from the tapering vamp.
        x -= self.sign*.110*ease(3.6,1.1,t)
        x -= self.sign*.403*ease(5.55,13.8,t)*u
        # Malleoli lie at different heights. Blend the Achilles and its
        # two hollows into the same lower shin used for the bare foot.
        bone = np.exp(-((h-12.32+.425*outside)/1.05)**2-((cs+.09)/.54)**2)
        # Preserve the hollows beside the tendon behind each ankle bone.
        hollow = np.exp(-((h-12.52)/1.67)**2-((cs+.63)/.285)**2)
        x += sn*(.252*bone-.18*hollow-.142*ease(12.4,14.4,t)*ease(.15,-.72,cs))

        # The instep fans out towards the toes. Small ridges and a shallow
        # medial hollow keep light moving across the stretched skin.
        fan = mix(.58,.23,ease(4.,12.,t))
        tendon = np.exp(-((outside+.83*fan)/.115)**2)
        tendon += .68*np.exp(-((outside-.6*fan)/.119)**2)
        relief = .058*tendon*ease(3.8,6.,t)*ease(14.,10.,t)*ease(.46,.96,cs)
        relief -= .094*np.exp(-((h-11.8)/1.22)**2-((cs-.54)/.26)**2)
        relief += .074*np.exp(-((t-8.8)/1.22)**2-((outside+.71)/.26)**2)*ease(0.,.5,cs)
        x += sn*relief
        h += cs*relief*ease(11.,7.,t)
        z += cs*relief*ease(4.,10.,t)
        p = points(x,h,z)
        shin = flat_point(self.side,self.last,a,t)+.123*points(sn,0.,cs)
        return mix(p,shin,ease(13.35,16.15,t)[:,None])

    def normal(self, a, t):
        across = self.section(a+.005,t)-self.section(a-.005,t)
        up = self.section(a,t+.006)-self.section(a,t-.006)
        return unit(np.cross(across,up))

    def point(self, a, t, extra=0.):
        a,t = np.broadcast_arrays(np.atleast_1d(a),np.atleast_1d(t))
        p = self.section(a,t)
        return p if extra == 0 else p + self.normal(a,t)*extra


def instep(side, last, sock):
    """Local raised-foot insert and sheer cover for the open sides of the shoe."""
    a = ang(80)-pi
    base, upper = ankle_course(side, sock)
    for sheer in (False, True):
        offset = 0 if sheer else -.123
        # Keep the two UV rings aligned while turning the cross-sections
        # around the ball, arch, heel pad and Achilles.
        steps = np.linspace(16.94,.22,116)
        rings = list(last.point(np.tile(a,len(steps)),np.repeat(steps,len(a)),offset)
                     .reshape(len(steps),len(a),3))
        if sheer:
            anchor = base
            prev = upper
        else:
            anchor = last.point(a,17.16,offset)
            prev = last.point(a,17.65,offset)
        slope = (anchor-prev)/(prev[:,1:2]-anchor[:,1:2])
        for j in range(9):
            drop = anchor[:,1:2]-rings[j][:,1:2]
            profile = anchor+slope*drop
            rings[j] = mix(profile,rings[j],ease(.25,1.50,drop))
        rings.insert(0,anchor)
        if not sheer:
            for h in (17.55,18.04,18.53,19.02):
                rings.insert(0,last.point(a,h,offset))
        # Round the enclosed toe bed towards the tip, keeping clearance
        # between skin and nylon around the free end.
        bed = rings[-1]
        center = bed.mean(0)
        for r in (.72,.40,.16):
            rings.append(mix(center,bed,r)+[0,0,.093*(1.-r*r)])
        g = Fabric()
        top, bottom = g.loft(rings, [1]*len(rings))
        g.faces.append(bottom.tolist())
        if sheer:
            ob = make('InstepSilk_'+str(side), np.array(g.p), g.faces, cover)
            finish(ob)
            knit_uv(ob, np.array(rings))
        else:
            skin = material('InstepSkin_'+str(side), (.674,.421,.295), .63)
            ob = make('Instep_'+str(side), np.array(g.p), g.faces, skin)
            leg = bmesh.new()
            leg.from_mesh(scene.objects['SM_Leg_'+str(side)].data)
            bmesh.ops.delete(leg, geom=[v for v in leg.verts if v.co.z < LEG_CUT], context='VERTS')
            edge = [e for e in leg.edges if e.is_boundary and e.verts[0].co.z < .25]
            bm = bmesh.new()
            bm.from_mesh(ob.data)
            bridge = [e for e in bm.edges if e.is_boundary]
            rim = {v: bm.verts.new(v.co) for v in dict.fromkeys(v for e in edge for v in e.verts)}
            bridge += [bm.edges.new((rim[u],rim[v])) for u,v in (e.verts for e in edge)]
            bmesh.ops.bridge_loops(bm, edges=bridge)
            bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if any(v.co.z>.17 for v in f.verts)])
            relax_seam(bm)
            bm.to_mesh(ob.data)
            bm.free()
            leg.free()
            finish(ob)
            match_skin_normals(ob, side)


def pumps(side, last):
    """A curved patent upper, bevelled welt, scarlet outsole and pin heel."""
    sign = 2*side-1
    parts = []
    def part(mat):
        shape = Fabric()
        parts.append((mat, shape))
        return shape

    def seal(g, rings):
        lo, hi = g.loft(rings, [1]*len(rings))
        g.faces.extend([lo[::-1].tolist(), hi.tolist()])

    axis = last.axis

    def plan(theta):
        k = np.arange(0,181,15)
        t = np.degrees(np.arccos(np.cos(theta)))
        z = curve(k,[19.52,17.88,15.70,13.13,10.6,8.1,5.45,2.35,.16,-1.81,-3.78,-4.95,-5.45],t)
        x = curve(k,[0.,1.403,3.074,4.10,4.30,3.86,3.21,2.83,2.82,3.,2.70,1.66,0.],t)
        return z,x*np.sign(np.sin(theta))

    a = ang(256)
    z,half = (smooth(q,1) for q in plan(a))

    def outline(inset, rise):
        zz = z + (4.-z)*inset*.105
        return points(axis(zz)+half*(1.-inset*.22), sole(zz)+rise, zz)

    # Nested sole contours meet along the middle, forming a real curved
    # underfoot surface. A planar ngon here would cut through the arch.
    facing = set()
    def outsole(mat, contour, sockliner=False):
        g = part(mat)
        cross = []
        for inset, rise in contour:
            ring = outline(inset, rise)
            if sockliner and rise == contour[-1][1]:
                # A bound black margin hides the pale edge under the arch.
                center = axis(ring[:,2])
                waist = ease(-3.,1.8,ring[:,2])*ease(12.,7.,ring[:,2])
                ring[:,0] = mix(ring[:,0],center,.05+.245*waist)
            # Connect the matching left and right spans along each crosscut.
            cross.append(g.add(ring, 1))
        for one, two in zip(cross, cross[1:]):
            g.bridge(one, two)
        for ring in (cross[0], cross[-1]):
            for j in range(len(a)//2):
                faces = [ring[j], ring[j+1], ring[-j-1], ring[-j]]
                if sockliner and ring is cross[-1]:
                    facing.add((g,len(g.faces)))
                g.faces.append(list(dict.fromkeys(faces)))

    outsole(rouge, [(.102,0.),(.032,.005),(.005,.047),(0.,.088),(0.,.181),(.034,.215)])
    outsole(welt, [(.045,.212),(-.003,.221),(-.011,.27),(.015,.332),(.036,.352)])
    outsole(welt, [(.15,.325),(.14,.374),(.168,.436),(.24,.458),(.31,.463)], sockliner=True)

    circle = ang(52)
    def heel_loop(y, z0, rx, rz, tilt=0):
        zz = z0+rz*np.cos(circle)
        return points(axis(z0)+rx*np.sin(circle), y-tilt*np.cos(circle), zz)
    part(welt).cord(outline(.055,.438),.058,.06,1,n=8)

    # Set the straight pin near the back of the seat, then flare into the arch.
    profile = [(.35,PIN_Z,.395,.395,0.), (.72,PIN_Z,.377,.38,0.),
               (1.7,PIN_Z-.025,.377,.385,0.), (2.58,PIN_Z-.055,.407,.441,.008),
               (3.21,PIN_Z-.043,.458,.528,.027)]
    gheel = part(patent)
    pin = [heel_loop(*p) for p in profile]
    # Follow the curved underside in three dimensions. A planar cap on
    # the heel seat would otherwise cross the insole and the instep.
    seat = heel_loop(0,-2.68,2.53,2.64)
    seat[:,1] = sole(seat[:,2])+.105
    start = pin[-1]
    for t in np.linspace(0.,1.,21)[1:]:
        p = mix(start,seat,t*t*(1.18-.18*t))
        p[:,1] = mix(start[:,1],sole(p[:,2])+.105,1.-(1.-t)**1.97)
        pin.append(p)
    lo,hi = gheel.loft(pin,[1]*len(pin))
    gheel.faces.append(lo[::-1].tolist())
    for j in range(len(circle)//2):
        gheel.faces.append(list(dict.fromkeys((hi[j],hi[j+1],hi[-j-1],hi[-j]))))
    seal(part(welt), [heel_loop(y,PIN_Z,r,r) for y,r in
                      [(0.,.376),(.024,.43),(.082,.444),(.526,.435),(.61,.415)]])
    seal(part(hardware), [heel_loop(y,PIN_Z,r,r) for y,r in
                           [(.512,.43),(.527,.442),(.572,.442),(.59,.422)]])

    def panel(rows, lining_direction, facing_rows=None):
        # Two broad surfaces and four thin edges, with open sides between
        # the toe cap and heel cup. Give the upper a real turned-in edge.
        mat = part(patent)
        ids = [mat.add(row, 1) for row in rows]
        back = [mat.add(row-off, 1) for row,off in zip(rows,lining_direction)]
        def link(r,s):
            mat.faces.extend(np.column_stack([r[:-1],r[1:],s[1:],s[:-1]]).tolist())
        for lo,hi in zip(ids,ids[1:]):
            link(lo,hi)
        for row,(lo,hi) in enumerate(zip(back,back[1:])):
            link(lo,hi)
            if facing_rows is None or row < facing_rows:
                facing.update((mat, j) for j in range(len(mat.faces)-len(lo)+1,len(mat.faces)))
        for end in (0,-1):
            link(ids[end],back[end])
            link(np.array(ids)[:,end],np.array(back)[:,end])

    def toe_surface(q):
        # Front opening is high in the middle and drops at the two corners.
        return last.point(q*1.84,4.08+1.27*q*q,.226)

    q = np.linspace(-1,1,109)
    zz,xx = plan(np.radians(70.)*q)
    bed = points(axis(zz)+xx,sole(zz)+.305,zz)
    top = toe_surface(q)
    toe, lining_d = [],[]
    seams = np.linspace(0.,1.,33)
    for t in seams:
        p = mix(bed,top,t)
        bulge = np.sin(t*pi)
        p[:,0] += .457*np.sin(q*2.08)*bulge
        p[:,1] += (.381-.145*np.exp(-(q/.23)**2))*np.cos(q*pi*.5)*bulge
        p[:,2] += .772*np.cos(1.66*q)*bulge
        toe.append(p)
        lining_d.append(.127*points(np.sin(q*1.99),.46*(1.-q*q),np.cos(q*1.99)))
    panel(toe,lining_d)

    # Lace the open waist to the heel quarter. Its upper edge is sampled
    # on the worn last so it wraps both sides of the heel and clears the
    # Achilles. The two wings flow into the central tab under the buckle.
    u = np.linspace(-1,1,129)
    bottom_z,bottom_x = plan(pi - u*np.radians(75))
    bottom = points(axis(bottom_z)+bottom_x,sole(bottom_z)+.312,bottom_z)
    f = np.abs(u)
    steps = [0.,.09,.21,.35,.44,.54,.65,.77,.88,1.]
    # The two wings sweep from the rear tab to the instep band. Each
    # point is offset along the local normal of the new foot.
    rim_t = curve(steps,[15.43,15.34,14.88,14.36,13.98,13.59,13.04,12.16,11.14,10.10],f)
    angle = curve(steps,[pi,2.974,2.87,2.72,2.55,2.31,2.01,1.78,1.78,1.84],f)
    rim_a = np.where(u<0,-angle,angle)
    rim_n = last.normal(rim_a,rim_t)
    rim = smooth(last.section(rim_a,rim_t)+.241*rim_n,5,loop=False)
    cup, lining_d = [],[]
    for t in seams:
        p = mix(bottom,rim,t)
        p[:,0] += .63*np.sin(u*2.54)*np.sin(t*pi)*(1.-t)
        p[:,2] -= .393*np.cos(u*pi*.5)*np.sin(t*pi)
        cup.append(p)
        lining_d.append(.112*unit(mix(points(np.sin(u*1.64),0,-np.cos(u*1.64)),rim_n,t)))
    panel(cup,lining_d,27)

    # The sidewalls are cut to the sole curve, turn in over the lining,
    # then meet the toe box and rear quarter along their actual edges.
    for side_sign, j in ((-1,0),(1,-1)):
        t = np.linspace(0.,1.,72)
        zz,dx = plan(side_sign*np.radians(70.+35.*t))
        rail = points(axis(zz)+dx,sole(zz)+.308,zz)
        edge = last.point(side_sign*1.84,mix(5.35,10.10,t),.206)
        edge += (top[j]-edge[0])*ease(.24,0.,t)[:,None]
        edge += (rim[j]-edge[-1])*ease(.76,1.,t)[:,None]
        rows, lining_d = [], []
        for n,k in enumerate(seams):
            p = mix(rail,edge,k)
            p[:,0] += .072*side_sign*np.sin(k*pi)
            # Sew every boundary sample to its matching cap/quarter row.
            # Independent rounded edges leave a triangular hole in side view.
            p += (toe[n][j]-p[0])*ease(.235,0.,t)[:,None]
            p += (cup[n][j]-p[-1])*ease(.766,1.,t)[:,None]
            rows.append(p)
            lining_d.append(np.array([.095*side_sign,0.,0.]))
        panel(rows,lining_d,1)

    studs = part(hardware)
    buckle_angle = 1.845
    def stud(origin, tangent, along, normal, size):
        # The four tiny bevels catch a line of light on the pyramid ridges.
        corners = np.array([[-1,-.952],[-.952,-1],[.952,-1],[1,-.952],
                            [1,.952],[.952,1],[-.952,1],[-1,.952]])
        sq = corners[:,0:1]*tangent + corners[:,1:2]*along
        seal(studs, [origin+size*(s*sq+h*normal) for s,h in
                     ((.84,-.32),(.99,-.03),(1.,.09),(.925,.18),(.087,.824),(.04,.864))])

    def strap(path, outward, width, spacing=0, start=.5, stop=.5,
              closed=False, keep_center=False, size=.356):
        tangent = unit(np.gradient(path,axis=0) if not closed else
                       np.roll(path,-1,axis=0)-np.roll(path,1,axis=0))
        sideways = unit(np.cross(outward,tangent))
        normal = unit(np.cross(tangent,sideways))
        # Round the leather edges without rounding off the flat patent top.
        tape = part(patent)
        shape = [(-.5,-.062),(-.5,.052),(-.48,.092),(-.42,.114),
                 (.42,.114),(.48,.092),(.50,.052),(.50,-.062),
                 (.465,-.092),(-.465,-.092)]
        rings = [p + np.array([w*width*e+d*n for w,d in shape])
                 for p,e,n in zip(path,sideways,normal)]
        if closed:
            tape.loft(rings,[1]*len(path),closed=True)
            # Pale leather backing is visible along the inside of the cuff.
            facing.update((tape,j) for j in range(8,len(tape.faces),len(shape)))
        else:
            seal(tape,rings)
        if not spacing:
            return
        travelled = np.r_[0.,np.cumsum(np.linalg.norm(np.diff(path,axis=0),axis=1))]
        if closed:
            plen = travelled[-1]+np.linalg.norm(path[-1]-path[0])
            ticks = np.arange(round(plen/spacing))*plen/round(plen/spacing)
        elif keep_center:
            count = max(1,round((travelled[-1]-start-stop)/spacing/2))
            ticks = np.linspace(start,travelled[-1]-stop,count*2+1)
        else:
            ticks = np.linspace(start,travelled[-1]-stop,1+round((travelled[-1]-start-stop)/spacing))
        for distance in ticks:
            i = min(len(path)-2, np.searchsorted(travelled,distance,side='right')-1)
            t = (distance-travelled[i])/(travelled[i+1]-travelled[i])
            vec = lambda v: mix(v[i],v[i+1],t)
            pos = vec(path)
            n = unit(vec(normal))
            # Reserve the same arc around both buckles, independent of the
            # natural left/right offset of the character's shins.
            if closed and abs((sign*(i+t)*tau/len(path)) % tau - buckle_angle)<.497:
                continue
            stud(pos+n*.121,unit(vec(tangent)),unit(vec(sideways)),n,size)

    # At each crossing the stud is seated on the outermost band only.
    front = np.array([0.,0.,1.])
    def radial(a):
        return points(np.sin(a),0.,np.cos(a))

    instep_center = 8.68
    collar = 15.47
    t = np.linspace(3.96,collar-.47,146)
    spine_n = last.normal(np.zeros_like(t),t)
    spine = last.section(0.,t)+.165*spine_n
    anchors = [4.08,instep_center,collar-.63]
    spine[:,0] = curve(anchors,last.section(0.,anchors)[:,0],t)
    spine = smooth(spine,10,loop=False)
    for lo,hi in ((4.08,instep_center),(instep_center,collar-.63)):
        ok = (t>=lo-.13)&(t<=hi+.13)
        strap(spine[ok],spine_n[ok],.817,1.54,1.46,1.5,size=.337)
    toe_n = last.normal(1.84*q,4.08+1.27*q*q)
    strap(top+.09*toe_n,toe_n,.95,1.66,.68,.68,keep_center=True,size=.354)

    # Follow the sloping instep down both sides, blending the last few
    # millimetres into the heel quarter without a change in strap width.
    a_mid = np.linspace(-1.84,1.84,119)
    mid_t = mix(instep_center,10.10,(1.-np.cos(a_mid))/(1.-np.cos(1.84)))
    mid_n = last.normal(a_mid,mid_t)
    mid = last.section(a_mid,mid_t)
    mid += mid_n*(.171+.169*ease(.6,0.,np.abs(a_mid)))[:,None]
    for s,j in ((-1,0),(1,-1)):
        contact = rim[j]+[s*.155,0.,-.112]
        fade = ease(1.38,1.84,s*a_mid)[:,None]
        mid += (contact-mid[j])*fade
        mid_n = unit(mix(mid_n,[s,0.,0.],fade))
    strap(smooth(mid,4,loop=False),mid_n,.909,1.63,.95,.95,keep_center=True,size=.34)
    for s in [-1,1]:
        idx = np.where(s*u>.114)[0][::s]
        line = rim[idx]
        normal = unit(mix([s,0.,0.],rim_n[idx],ease(9.,14.8,line[:,1])[:,None]))
        strap(line+normal*.083,normal,.790,1.67,1.82,1.55,size=.315)
    # Small folded tab and a raised back seam along the heel counter.
    seam = np.array(cup)[:,len(u)//2]
    strap(seam-[0.,0.,.021],-front,.205)

    a_ring = ang(144)
    def ankle(a,d):
        return last.point(a,collar-.63*np.cos(a),d)
    strap(ankle(a_ring,.208),radial(a_ring),1.03,1.635,closed=True,size=.364)
    h = np.linspace(collar-.41,collar+.73,15)
    strap(last.point(pi,h,.337),-front,1.04)

    # Rounded metal buckle, pin and short overlapping leather tail.
    outer = sign*buckle_angle
    tongue = np.linspace(outer, outer+sign*.56,22)
    strap(ankle(tongue,.399),radial(tongue),1.012)
    def belt_point(x,y,d):
        a = outer+sign*x/3.23
        return ankle(a,d)[0]+[0,y,0]
    buckle=[]
    for x0,y0,corner in ((.554,.365,0),(-.554,.365,1),(-.554,-.365,2),(.554,-.365,3)):
        for t in np.linspace(corner*pi/2,(corner+1)*pi/2,9):
            buckle.append(belt_point(x0+.339*np.cos(t),y0+.339*np.sin(t),.548))
    part(hardware).cord(np.array(buckle),.103,.103,1,hint=(sign,0.,-.4),n=12)
    seal(part(hardware), [belt_point(t,0,.587)+points(.079*np.sin(circle),
                        .079*np.cos(circle),0.) for t in np.linspace(-.83,.12,9)])
    verts, faces, slots = [], [], []
    materials = [patent, rouge, hardware, welt, lining]
    for mat, g in parts:
        faces.extend([tuple(int(i)+len(verts) for i in f) for f in g.faces])
        verts.extend(g.p)
        slots.extend(materials.index(lining if (g,j) in facing else mat)
                     for j in range(len(g.faces)))
    obj = make('RedHeel_'+str(side), np.array(verts), faces, patent)
    for mat in materials[1:]:
        obj.data.materials.append(mat)
    obj.data.polygons.foreach_set('material_index', np.array(slots, 'i'))
    finish(obj)
    # Keep crisp facets on the small pyramids.
    for f in obj.data.polygons:
        if f.material_index == 2 and len(f.vertices) == 4:
            f.use_smooth = False
    return obj


def tint_instep(foot, shoe):
    """Keep the cuff colour shared. Add slight warmth over the metatarsals
    and a soft contact shadow from the fitted upper in the real-time view."""
    p = coords(foot)
    h,z = p[:,1:].T
    trim = surface(shoe)
    gap = np.array([trim.find_nearest(v)[3] for v in p])
    shadow = .145*ease(.68,.16,gap)
    flush = .48*ease(6.6,13.5,z)+.27*np.exp(-((h-12.3)/1.5)**2)*ease(2.2,-.1,z)
    paint = np.array([.674,.421,.295])+np.array([.020,-.048,-.034])*flush[:,None]
    apply_complexion(foot,foot.active_material,paint*(1.-shadow[:,None]))


def check_pump(ob):
    """Check each piece separately. Panels meet at their joined edges, and
    the studs, straps and buckle must all be connected back to the sole."""
    mesh = ob.data
    group = np.arange(len(mesh.vertices))
    edges = np.empty((len(mesh.edges),2), 'i')
    mesh.edges.foreach_get('vertices', edges.ravel())
    a,b = edges.T
    while np.any(group[a] != group[b]):
        parent = np.minimum(group[a], group[b])
        np.minimum.at(group, a, parent)
        np.minimum.at(group, b, parent)
        group = group[group]
    faces = [set(f.vertices) for f in mesh.polygons]
    which = [group[f.vertices[0]] for f in mesh.polygons]
    linked = {k:set() for k in set(which)}
    tree = surface(ob)
    for i,j in tree.overlap(tree):
        if i >= j:
            continue
        left,right = which[i],which[j]
        if left == right:
            assert faces[i] & faces[j], ('fold', ob.name, i, j)
        else:
            linked[left].add(right)
            linked[right].add(left)
    reached = {which[0]}
    stack = list(reached)
    while stack:
        found = linked[stack.pop()] - reached
        stack.extend(found)
        reached.update(found)
    assert len(reached) == len(linked), ('loose part', ob.name, linked.keys() - reached)
    return len(linked)


raw, lower = scan()
cover = material('FootSilk', (.008, .006, .009), .36)
patent = material('PatentBlack', (.006, .0055, .0075), .156, coat=.54)
rouge = material('ScarletSole', (.59, .006, .011), .257, coat=.24)
hardware = material('ChampagneStud', (.87, .548, .251), .211, .81)
lining = material('Lining', (.434, .238, .155), .58)
welt = material('Welt', (.012, .008, .009), .43)
components = []
for i in (0, 1):
    stock = scene.objects['SM_Stocking_'+str(i)]
    last = Last(stock)
    foot = bare_foot(i, last)
    foot_silk(i, foot, stock)
    raised = RaisedFoot(i, last)
    instep(i, raised, stock)
    pump = pumps(i, raised)
    components.append(check_pump(pump))
    tint_instep(scene.objects['SM_Instep_'+str(i)],pump)
assert components[0] == components[1], components
print('PASS', components[0], 'parts per pump, no folded panels or detached hardware')

bpy.ops.object.select_all(action='DESELECT')
for ob in out.objects:
    ob.select_set(True)
    print(ob.name, len(ob.data.vertices), 'verts', len(ob.data.polygons), 'faces')
bpy.context.view_layer.objects.active = foot
bpy.context.view_layer.update()
bpy.ops.export_scene.gltf(filepath=str(ROOT / 'assets/footwear.glb'),
                          export_format='GLB', use_selection=True, export_yup=True,
                          export_animations=False, export_vertex_color='ACTIVE',
                          export_materials='EXPORT')
