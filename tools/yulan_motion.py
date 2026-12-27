"""Yulan's standing rig, authored in the same Y-up metres as the fitting room.

Called by assemble_yulan.py. The web build reuses the bind pivots, sampled local
rotations and weights from this file, including the split vertices at GLB seams.
"""
from math import cos, sin, radians, tau, sqrt, acos, atan2
from pathlib import Path
import json
import struct
import zlib

import bpy
import numpy as np
from mathutils import Vector, Quaternion, Matrix

import motion_elbow as elbow_curve
import motion_hands as fingers
import finger_surface
import motion_drape as drape
import motion_phrasing as phrase
import motion_fit as fit
import motion_lace as lace

ASSETS = Path(__file__).resolve().parents[1] / 'assets'
P = {}
PARENT = {}
END = {}


def bone(name, parent, pivot, tip):
    P[name] = Vector(pivot) / 1000
    END[name] = Vector(tip) / 1000
    PARENT[name] = parent


bone('root', None, (0, 0, 0), (0, 120, 0))
bone('pelvis', 'root', (0, 942, 4), (0, 1010, 4))
bone('spine', 'pelvis', (0, 1010, 4), (0, 1160, 7))
bone('chest', 'spine', (0, 1160, 7), (0, 1370, 0))
bone('neck', 'chest', (5, 1428, -4), (5, 1506, -1))
bone('head', 'neck', (5, 1506, -1), (5, 1660, 0))
bone('skirt', 'pelvis', (0, 960, 4), (0, 724, 4))
for side, sign in [('L', 1), ('R', -1)]:
    collar, arm, elbow, wrist = [side+'_'+n for n in ('collar', 'arm', 'forearm', 'hand')]
    a = (146*sign, 1344, -10)
    e = (166*sign, 1094, -13)
    w = (222*sign, 902, 34 if sign == 1 else 46)
    bone(collar, 'chest', (23*sign, 1378, -3), a)
    bone(arm, collar, a, e)
    bone(elbow, arm, e, w)
    bone(wrist, elbow, w, (237*sign, 765, 42))
    # A half-angle influence maintains volume on the outside of a bent elbow.
    bone(side+'_bend', arm, e, (210*sign, 1040, 18))
    thigh, shin, foot = [side+'_'+n for n in ('thigh', 'shin', 'foot')]
    hip, knee = (85*sign, 914, 3), (87*sign, 478, 18)
    ankle, ball = (94*sign, 76, 0), (105*sign, 23, 118)
    bone(thigh, 'pelvis', hip, knee)
    bone(shin, 'root', knee, ankle)
    bone(foot, shin, ankle, ball)
    bone(side+'_toe', foot, ball, (110*sign, 18, 180))

# The ribbed turnover drapes across the upper sleeve, separately from
# the torso. A small support lifts its underside without pulling the neck.
bone('L_turnover','L_collar',(180,1243,-14),(199,1252,-14))
elbow_curve.build(bone,P)
fingers.build(bone)
drape.build(bone,P)
BONES = list(P)
FPS = 30
INTERVAL = 1
# seconds, natural stop (sec), looping, Blender action label
CLIPS = {
    'breath': (4.8, 1.8, True, '自然呼吸'),
    'turn': (6.4, 1.6, True, '左右转头'),
    'hip': (4.4, 1.8, False, '单手叉腰'),
    'glance': (5.2, 2.0, False, '侧身回眸'),
    'shift': (6.0, 1.5, True, '重心转移'),
}


def ease(x):
    """Quintic ease with zero velocity and acceleration at both ends."""
    x = min(1., max(0., x))
    return x*x*x*(10.-15.*x+6.*x*x)


def rotation(rx=0, ry=0, rz=0):
    return (Quaternion((0, 1, 0), radians(ry)) @ Quaternion((1, 0, 0), radians(rx))
            @ Quaternion((0, 0, 1), radians(rz)))


# Wrist centre in pelvis space (mm), outward angle, finger inclination,
# palm roll and lean. Each contact follows the cut of the actual waist.
FITS = {
    'L': (149.75,1087.29,29.79,26.25,17.01,2.55,5.34),
    'knit': (162.01,1108.62,7.6,21.76,20.22,-.07,7.33),
    'dress': (146.2,1091.12,24.35,25.44,25.15,-.6,4.27)
}
LINKS = ('arm', 'forearm', 'hand', 'bend')
GUIDES = {variant+'_'+part:'L_'+part for variant in ('knit','dress') for part in LINKS}


def palm_frame(phi, slope, roll, lean):
    phi, beta = radians(phi), radians(slope)
    along = Vector((-sin(phi)*cos(beta), -sin(beta), cos(phi)*cos(beta)))
    normal = Quaternion(along, radians(roll)) @ Vector((cos(phi), 0., sin(phi)))
    axes = Matrix((normal, -along, normal.cross(-along))).transposed()
    return axes.to_quaternion() @ rotation(rz=-lean)


def place_arm(r,d,target,lift,curl,settle,clearance):
    """Swing the wrist along an arc, then solve the elbow at that instant.

    Interpolating joint rotations independently made the elbow lead too far
    and left the wrist hanging at mid-stroke. Use reach direction, flexion
    and the bend plane of the actual relaxed arm as the three controls.
    """
    spine,chest,clavicle = r['spine'],r['chest'],r['L_collar']
    shoulder = P['L_arm']
    upper = P['L_forearm']-shoulder
    lower = P['L_hand']-P['L_forearm']
    wrist = Vector(target[:3])*.001 + Vector((.010,.005,.009))*clearance
    goal = P['spine'] + spine.inverted() @ (wrist-P['spine'])
    goal = P['chest'] + chest.inverted() @ (goal-P['chest']-d['chest'])
    goal = P['L_collar'] + clavicle.inverted() @ (goal-P['L_collar'])
    end = goal-shoulder
    au = r['L_arm']
    af = au @ r['L_forearm']
    u0,v0 = au @ upper,af @ lower
    start = (u0+v0).normalized()
    # Lead out over the side pleats, then approach the waist from in front.
    arc = 4*lift*(1-lift)
    direction = (start.lerp(end.normalized(),lift)+Vector((.119,.003,.265))*arc).normalized()
    alpha = u0.angle(v0)
    a,b = upper.length,lower.length
    beta = acos(max(-1.,min(1.,(end.length_squared-a*a-b*b)/(2*a*b))))
    flex = alpha+(beta-alpha)*curl
    radius = sqrt(a*a+b*b+2*a*b*cos(flex))
    reach = (a*a-b*b+radius*radius)/(2*radius)
    project = lambda v:(v-v.dot(direction)*direction).normalized()
    rest = start.rotation_difference(direction) @ (u0-start.dot(u0)*start).normalized()
    pole = project(Vector((.79,-.12,-.89)))
    theta = atan2(direction.dot(rest.cross(pole)),rest.dot(pole))
    travel = 1-(1-lift)**2.25
    radial = Quaternion(direction,theta*travel) @ rest
    joint = direction*reach+radial*sqrt(max(0.,a*a-reach*reach))
    u = u0.rotation_difference(joint) @ au
    f = v0.rotation_difference(direction*radius-joint) @ af
    palm = (spine @ chest @ clavicle).inverted() @ palm_frame(*target[3:])
    hand = (af @ r['L_hand']).slerp(palm,settle)
    twist = f.inverted() @ hand
    axis = lower.normalized()
    spin = Quaternion((twist.w,*(axis*axis.dot(Vector((twist.x,twist.y,twist.z)))))).normalized()
    f = f @ Quaternion().slerp(spin,.87*settle)
    return u,u.inverted() @ f,f.inverted() @ hand


def pose(which, t):
    """The eyes/head lead a look. The shoulder, wrist and skirt settle last."""
    duration = CLIPS[which][0]
    phase = tau*t/duration
    def window(start, peak, release, end):
        return ease((t-start)/(peak-start))*ease((end-t)/(end-release))

    # A shorter inhale, slower exhale and a small counter movement in the neck.
    # The periodic lag term also vanishes at the loop boundary.
    def breath_at(lag):
        a = phase+(.39 if which=='breath' else .23)*(1-cos(phase))
        a -= lag*(1-cos(phase))*.5
        return (.5-.5*cos(a))*(1 if which=='breath' else .51)
    air = breath_at(0)
    ribs = breath_at(.26)
    trailing = breath_at(.62)
    hip = lift = curl = settle = glance = torso = hips = shift = turn = lead = follow = 0.
    drag = clearance = bounce = linger = 0.
    if which=='breath':
        # The sternum rises before the clavicles. The weight settles quietly
        # into one hip on the exhale.
        air = phrase.curve(t,(0,0),(.62,.32),(1.63,1.),(2.17,.94),(3.24,.37),(4.8,0))
        ribs = phrase.curve(t,(0,0),(.82,.38),(1.78,1.),(2.18,.97),(3.48,.31),(4.8,0))
        bounce = phrase.curve(t,(0,0),(1.18,.52),(2.43,-.48),(3.68,-.72),(4.8,0))
    elif which == 'turn':
        lead,turn,follow = (phrase.look(t-lag) for lag in (0.,.103,.266))
        bounce = phrase.curve(t,(0,0),(.74,-.7),(1.76,.41),(2.23,.19),(3.34,-1.),
                              (4.66,.33),(5.18,.21),(5.94,-.25),(6.4,0))
    elif which == 'hip':
        t = phrase.raise_arm(t)
        hip = phrase.curve(t,(0,0),(.22,-.025),(.81,.56),(1.43,1.036),(1.82,1.),
                           (2.27,.957),(2.69,.995),(3.57,.34),(4.16,-.021),(4.4,0))
        bounce = phrase.curve(t,(0,0),(.36,-.36),(1.06,1.),(1.84,-.25),
                              (2.62,.37),(3.36,-.54),(4.04,.14),(4.4,0))
        lift = window(.01,1.66,2.74,4.39)
        curl = window(.14,1.62,2.74,4.30)
        settle = window(.20,1.75,2.63,4.26)
        clearance = window(1.08,1.37,1.4,1.715)+window(2.63,2.87,2.96,3.36)
        drag = window(.21,1.82,2.84,4.4)-hip
    elif which == 'glance':
        hips = phrase.curve(t,(0,0),(.23,-.032),(1.17,.86),(1.68,1.02),
                             (2.41,.96),(2.91,1.),(4.35,.077),(4.93,0))
        torso = phrase.curve(t,(0,0),(.35,-.021),(1.22,.79),(1.81,1.02),
                              (2.34,.974),(2.97,1.),(4.21,.18),(4.84,-.014),(5.2,0))
        glance = phrase.curve(t,(0,0),(.43,.02),(.88,.21),(1.64,.945),
                               (1.91,1.012),(2.63,.957),(3.11,.986),(4.26,.15),(4.92,0))
        drag = window(.34,2.15,3.14,5.2)-hips
        bounce = phrase.curve(t,(0,0),(.83,-1.),(1.83,.3),(2.85,.04),(3.93,-.7),(5.2,0))
    elif which == 'shift':
        # Lead from the hips. Keep the centre pass moving and round out the
        # weight-bearing portion rather than translating the whole silhouette.
        shift = phrase.transfer(t)
        drag = phrase.transfer((t-.26)%duration)-shift-phrase.transfer(duration-.26)
        linger = phrase.transfer((t-.42)%duration)-shift-phrase.transfer(duration-.42)
        bounce = sin(phase)**2*(1.4*cos(phase)-.21)
    # Small settling arcs keep the gaze, the free wrist and the load-bearing
    # side of the body from reaching each accent at exactly the same time.
    accent = sin(phase)*(1-cos(phase))
    settle_head = (lead-follow)+.46*(torso-glance)+.42*drag
    sway = shift-.48*hip+.28*hips+.073*accent*(which=='breath')+.103*follow
    twist = 8.5*hips-2.6*hip+2.*shift+.9*drag
    r = {name: Quaternion() for name in BONES}
    d = {name: Vector() for name in BONES}
    d['pelvis'] = Vector((.044*sway, -.0052*sway*sway+.001*air+.0016*bounce, .006*sway+.002*air+.004*linger))
    r['pelvis'] = rotation(-.52*air, twist, 4.6*sway)
    r['skirt'] = rotation(.35*air, -.46*twist+2.4*drag, -4.25*sway+2.8*drag)
    r['spine'] = rotation(-.64*air+.85*torso, 11.8*torso-2.7*hip+2.2*follow, -3.15*sway+.8*drag)
    r['chest'] = rotation(-1.48*ribs-.72*torso, 16.4*torso-3.0*hip+4.3*follow+1.2*drag,
                          .65*sway-1.55*glance+.55*air-.95*drag+.58*bounce)
    d['chest'] = Vector((.0013*ribs,.0051*ribs,.0035*air))
    r['neck'] = rotation(.97*ribs+1.5*glance+.85*turn*turn,10*turn-14*glance+2.8*hip,1.35*turn-.65*sway+.7*settle_head)
    r['head'] = rotation(1.08*trailing+1.1*lead*lead+3.6*glance-2.1*hip+1.48*shift**2-2.15*bounce,
                         25.8*lead-36*glance+10*hip-5.6*shift+.98*trailing+2.1*settle_head+.6*accent-3.9*linger+1.65*bounce,
                         2.35*turn+4.1*glance-3.2*hip-.84*trailing-1.7*shift-1.52*linger)
    for side,s in [('L',1),('R',-1)]:
        thigh = side+'_thigh'
        origin = P['pelvis']+d['pelvis']+r['pelvis'] @ (P[thigh]-P['pelvis'])
        aim = P[side+'_shin']-origin
        r[thigh] = r['pelvis'].inverted() @ (END[thigh]-P[thigh]).rotation_difference(aim)
        collar, arm, fore, hand, mid = [side+'_'+n for n in ('collar','arm','forearm','hand','bend')]
        load = max(0.,s*sway)
        r[collar] = rotation(-.7*trailing,-s*(1.9*ribs+.7*drag),s*(1.72*trailing+(3.1 if s>0 else -.7)*hip)-.85*shift+s*.61*bounce)
        r[arm] = rotation(1.35*trailing-4.4*s*torso+2.0*s*drag-1.8*s*follow+1.24*s*bounce,
                          -s*1.3*ribs,s*(.65*air+2.85*torso+2.1*load**2)+1.15*sway)
        r[fore] = rotation(-2.72*trailing-4.1*torso-2.7*load**2-1.5*hip,
                           s*(1.4*ribs+3.4*follow),s*(.91*air+2.8*torso)+1.6*drag+.81*s*linger)
        r[hand] = rotation(-1.9*drag+1.7*s*follow+s*1.4*settle_head,
                           s*2.1*trailing+.95*accent, -1.6*sway-1.3*drag+.9*bounce)
        r[mid] = Quaternion().slerp(r[fore],.5)
    arms = {}
    for key,fit_pose in FITS.items():
        raised,folded,palm = place_arm(r,d,fit_pose,lift,curl,settle,clearance)
        for k,q in zip(LINKS,(raised,folded,palm,Quaternion().slerp(folded,.5))):
            arms[key+'_'+k]=q
    r.update(arms)
    d['L_turnover'] = Vector((.030,.060,-.043))*lift
    elbow_curve.sweep(P,r,d)
    fingers.gesture(r,rotation,settle,4*settle*(1-settle),.92*trailing+1.08*drag+.35*bounce)
    return r,d


def smooth(a,b,value):
    f = np.clip((value-a)/(b-a),0,1)
    return f*f*(3-2*f)


def weights(name, xyz, vertex_ids=None):
    """Normalized skin weights for native and seam-split vertices."""
    x,y,z = xyz.T
    ax = np.abs(x)
    w = np.zeros((len(x),len(BONES)), dtype=np.float32)
    def put(j,v):
        w[:,BONES.index(j)] += v
    def sides(j,v):
        put('L_'+j, v*(x>=0))
        put('R_'+j, v*(x<0))
    if name in ('Hair','Detail_17'):
        put('head',1)
    elif name.startswith(('RedHeel','Shoe','Loafer')):
        sides('foot',1)
    elif name.startswith(('Leg_','Stocking_','FootSilk','Instep','BareFoot')):
        # Share the lower-leg falloff on both sides of the boot and stocking
        # seams. Even bind-pose skinning can round differently across bones.
        thigh = smooth(.424,.566,y)
        ankle = smooth(.078,.169,y)
        sides('thigh',thigh)
        sides('shin',ankle-thigh)
        sides('foot',1-ankle)
    else:
        # Separate sleeve caps, continuous bare shoulders and the wraparound
        # yoke need different falloffs. Keep cuffs, buttons and hems attached.
        arm = np.zeros_like(x)
        if name.startswith(('Hand_','Detail_14','Detail_16','Rib_','Dress_08','Dress_11')):
            arm[:] = 1
            if name.startswith('Dress_'):
                arm = 1+(smooth(.1,.165,ax)-1)*smooth(1.155,1.277,y)
        elif name.startswith(('Sleeve_', 'Bodice', 'Jacket')):
            # Adjacent sleeve and jacket panels share the armhole boundary.
            arm = (.21+.56*smooth(.100,.174,ax))*(1-smooth(1.243,1.397,y))
            if name.startswith('Sleeve_'):
                arm += (1-arm)*(1-smooth(1.153,1.233,y))
            else:
                arm *= smooth(1.19,1.233,y)*smooth(.074,.105,ax)
        elif name.startswith(('Sweater_04','Sweater_05')):
            arm = 1-.76*smooth(1.226,1.336,y)
        elif name=='Dress_13':
            crown = smooth(.1,.165,ax)*(1-.85*smooth(1.258,1.412,y))
            # An upper arm and the side of the torso overlap in height.
            # They share a seam at the underarm, but only the outer tube lifts.
            attr = bpy.data.objects['SM_Dress_13'].data.attributes['UpperArm']
            tube = np.empty(len(attr.data),np.float32)
            attr.data.foreach_get('value',tube)
            if vertex_ids is not None:
                tube = tube[vertex_ids]
            fade = smooth(np.where(tube>.5,1.155,1.234),1.277,y)
            arm = tube+(crown-tube)*fade
        elif name=='Sweater_01':
            arm = smooth(.114,.230,ax)*smooth(1.177,1.214,y)*(1-smooth(1.212,1.401,y))*.49
        if np.any(arm):
            wrist = 1-smooth(.877,.928,y)
            # Preserve a rounded olecranon instead of flattening the
            # forearm and upper arm into one another at large bends.
            hinge = .6*(1-smooth(.0,.06,abs(y-1.094)))
            above = (1-hinge)*smooth(1.062,1.126,y)
            below = (1-hinge)-above
            profile = elbow_curve.MESHES.get(name)
            if profile:
                for key,portion in elbow_curve.deform(profile,y):
                    drape.sleeve_weights(name,arm*portion*(1-wrist),key,y,ax,smooth,put)
            elif name in drape.SLEEVES:
                side=drape.SLEEVES[name]
                drape.sleeve_weights(name,arm*above,side+'_arm',y,ax,smooth,put)
                put(side+'_bend',arm*hinge)
                drape.sleeve_weights(name,arm*(below-wrist),side+'_forearm',y,ax,smooth,put)
            else:
                sides('arm',arm*above)
                sides('bend',arm*hinge)
                sides('forearm',arm*(below-wrist))
            grip = arm*wrist
            if name in ('Hand_0','Hand_1','Dress_08','Dress_11'):
                attr=bpy.data.objects['SM_'+name].data.attributes['Digit']
                labels=np.empty(len(attr.data),np.int32)
                attr.data.foreach_get('value',labels)
                if vertex_ids is not None:
                    labels=labels[vertex_ids]
                grip = fingers.paint(name,xyz,grip,smooth,put,labels)
            sides('hand',grip)
        remaining = 1-arm
        if name=='Sweater_01':
            fold = smooth(.118,.207,x)*smooth(1.188,1.227,y)*(1-smooth(1.245,1.359,y))
            put('L_turnover',remaining*fold)
            remaining *= 1-fold
        collar = smooth(.058,.158,ax)*smooth(1.241,1.371,y)
        head = smooth(1.47,1.512,y) if name=='Face' else 0.
        if name=='Face':
            # The chin and upper neck overlap in height. Keep the jaw rigid.
            head=np.maximum(head,smooth(.034,.076,z)*smooth(1.462,1.48,y))
        neck = smooth(1.412,1.474,y)*(1-head)
        if name not in ('Face','Sweater_20','Dress_13'):
            neck *= .24
        put('head',remaining*head)
        put('neck',remaining*neck)
        remaining = remaining*(1-head-neck)
        sides('collar',remaining*collar)
        remaining *= 1-collar
        chest = smooth(1.063,1.267,y)
        spine = smooth(.963,1.12,y)
        skirt = 1-smooth(.764,.981,y)
        put('chest',remaining*chest)
        put('spine',remaining*(1-chest)*spine)
        lower=remaining*(1-chest)*(1-spine)
        if name in drape.SKIRTS:
            # Pelvis influence ends before the first free row, keeping the
            # maximum at four influences even on a panel's angular seam.
            skirt+=(1-skirt)*(1-smooth(.810,.900,y))
            drape.skirt_weights(y,x,z,lower*skirt,put)
        else:
            put('skirt',lower*skirt)
        put('pelvis',lower*(1-skirt))
    ids = np.argsort(-w,axis=1,kind='stable')[:,:4]
    top = np.take_along_axis(w,ids,axis=1)
    top /= np.sum(top,axis=1,keepdims=True)
    assert np.all(np.isfinite(top)) and top.min()>=0, name
    return ids.astype(np.uint8), top

# Blender Z up, -Y forward. Use absolute rest frames to conjugate the local
# rotations so a single clip works with Blender bone roll and Three's Bone.
BASIS = Quaternion((1,0,0), radians(90))


def bind(scene, ctrl):
    coll = bpy.data.collections.new("COL_08 人物动作")
    scene.collection.children.link(coll)
    skeleton = bpy.data.armatures.new('ARM_Yulan')
    obj = bpy.data.objects.new('ARM_Yulan',skeleton)
    coll.objects.link(obj)
    obj.show_in_front = True
    obj.display_type = 'WIRE'
    skeleton.display_type = 'STICK'
    follow = obj.constraints.new('COPY_TRANSFORMS')
    follow.target = ctrl
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode='EDIT')
    for j in BONES:
        b = skeleton.edit_bones.new(j)
        b.head = BASIS @ P[j]
        b.tail = BASIS @ END[j]
        if PARENT[j]:
            b.parent = skeleton.edit_bones[PARENT[j]]
    # Hidden local guides only change the raised arm. The actual weights
    # are shared by all outfits, including the two underlying hand scans.
    for name,source in GUIDES.items():
        b = skeleton.edit_bones.new(name)
        b.head = BASIS @ P[source]
        b.tail = BASIS @ END[source]
        b.use_deform = False
        parent = PARENT[source]
        key = name.split('_')[0]
        b.parent = skeleton.edit_bones[parent if parent=='L_collar' else key+parent[1:]]
    bpy.ops.object.mode_set(mode='OBJECT')
    for key,*_ in drape.NODES:
        if key:
            skeleton.bones[key].hide=True
    skeleton.bones['L_turnover'].hide = True
    for key in elbow_curve.SECTIONS:
        skeleton.bones[key].hide = True
    for name,source in GUIDES.items():
        skeleton.bones[name].hide = True
        link = obj.pose.bones[source].constraints.new('COPY_ROTATION')
        link.name = '腰部贴合 · '+name
        link.target = obj
        link.subtarget = name
        link.target_space = link.owner_space = 'LOCAL'
        driver = link.driver_add('influence').driver
        for label,field in [('mode','01 款式'), ('top','02 上装')]:
            var = driver.variables.new()
            var.name = label
            var.targets[0].id = ctrl
            var.targets[0].data_path = '["'+field+'"]'
        driver.expression = 'mode != 0' if name.startswith('dress') else 'mode == 0 and top == 1'
    for index,side in enumerate(('L','R')):
        finger_surface.rebuild(scene.objects['SM_Hand_'+str(index)],side)
    for part in sorted(ctrl.children, key=lambda ob: ob.name):
        if part.name=='SM_Sweater_04':
            fit.knit_cap(part)
        if part.name in fit.HANDS:
            source = scene.objects[fit.HANDS[part.name]]
            part.data = source.data.copy()
            part.vertex_groups.clear()
            part.data.name = part.name+'_Fitted'
            fit.arm(part, 1 if part.name.endswith('11') else -1)
        if part.name in lace.REPAIR:
            lace.tailor(part,scene.objects['SM_Dress_00'].active_material)
        if part.name.startswith('SM_Dress_Strap_'):
            fit.strap(part)
        if part.name=='SM_Dress_13':
            fit.shoulders(part,{1:scene.objects['SM_Dress_11'],-1:scene.objects['SM_Dress_08']})
        xyz = np.empty(len(part.data.vertices)*3, np.float32)
        part.data.vertices.foreach_get('co',xyz)
        mat = np.array(part.matrix_world)
        co = xyz.reshape(-1,3) @ mat[:3,:3].T+mat[:3,3]
        raw = co[:,[0,2,1]]*[1,1,-1]
        ids,f = weights(part.name[3:],raw)
        # Quantize to exactly the same normalized influence vector as WebGL.
        q = quantize(f)
        for j in np.unique(ids[q>0]):
            group = part.vertex_groups.new(name=BONES[j])
            indices,cols = np.where((ids==j)&(q>0))
            amounts = q[indices,cols]
            for level in np.unique(amounts):
                group.add(indices[amounts==level].tolist(),int(level)/255.,'REPLACE')
        deform = part.modifiers.new('玉兰 · 共用骨骼','ARMATURE')
        deform.object = obj
        deform.use_vertex_groups = True
    obj.select_set(False)
    ctrl.select_set(True)
    bpy.context.view_layer.objects.active = ctrl
    return obj


def quantize(values):
    q = np.rint(values*255.).astype(np.int16)
    q[:,0] += 255-np.sum(q,axis=1)
    assert q.max()<=255 and q.min()>=0
    return q.astype(np.uint8)


def write_skins(doc):
    # Use the actual POSITION accessor order: glTF duplicates UV seam vertices.
    # Packing only moving meshes keeps the existing standalone assets intact.
    buf=bytearray()
    for asset in ['form','knit','dress']:
        raw = (ASSETS/(asset+'.glb')).read_bytes()
        length = struct.unpack_from('<I',raw,12)[0]
        gltf=json.loads(raw[20:20+length])
        for n in gltf['nodes']:
            name=n['name']
            if name.startswith(('SM_Hair','SM_Detail_17','SM_Stocking_','SM_Shoe_','SM_Loafer_')):
                continue
            assert not any(k in n for k in ['rotation','scale','translation','matrix'])
            prim, = gltf['meshes'][n['mesh']]['primitives']
            a = gltf['accessors'][prim['attributes']['POSITION']]
            view = gltf['bufferViews'][a['bufferView']]
            assert a['componentType']==5126 and view.get('byteStride',12)==12
            offset = 28+length+view.get('byteOffset',0)+a.get('byteOffset',0)
            xyz = np.frombuffer(raw,dtype='<f4',count=a['count']*3,offset=offset).reshape(-1,3)
            vertex_ids=None
            if name in fit.HANDS or name in ('SM_Sweater_04','SM_Hand_0','SM_Hand_1') or name.startswith(('SM_Dress_13','SM_Dress_Strap_')) or name in lace.REPAIR:
                xyz,vertex_ids=fit.web_surface(bpy.data.objects[name],doc,buf)
            ids,f = weights(name[3:],xyz,vertex_ids)
            doc['meshes'][name] = [len(buf),len(xyz)]
            buf.extend(ids.tobytes())
            buf.extend(quantize(f).tobytes())
    (ASSETS/'yulan.rig').write_bytes(zlib.compress(buf,9))


def rounded(v):
    return [round(x,7) for x in v]


def animate(scene, obj):
    scene.render.fps = FPS
    scene.render.fps_base = 1
    doc={'fps':FPS,'interval':INTERVAL,'bones':[], 'clips':{}, 'meshes':{},'surfaces':{},'drape':drape.SPEC}
    for j in BONES:
        doc['bones'].append([j,PARENT[j],rounded(P[j])])
    ad = obj.animation_data_create()
    timeline = bpy.data.actions.new('玉兰 · 动作预览')
    timeline.use_fake_user = True
    ad.action = timeline
    start = 1
    scene.timeline_markers.clear()
    bases = {b.name:b.matrix_local.to_quaternion().inverted() @ BASIS for b in obj.data.bones}
    for key,(seconds,hold,loop,title) in CLIPS.items():
        count = round(seconds*FPS/INTERVAL)
        scene.timeline_markers.new(title,frame=start)
        clip = {'label':title,'seconds':seconds,'hold':hold,'loop':loop,'tracks':{}}
        doc['clips'][key] = clip
        samples = [pose(key,i*INTERVAL/FPS) for i in range(count+1)]
        drape.bake(samples,P,PARENT,FPS/INTERVAL)
        action = bpy.data.actions.new('AN_Yulan_'+key+' · '+title)
        action.use_fake_user = True
        moving = []
        for j in [*BONES,*GUIDES]:
            qs = [r[j] for r,d in samples]
            # Keep signs continuous in both exports even over a half-turn.
            for prev,q in zip(qs,qs[1:]):
                if prev.dot(q)<0:
                    q.negate()
            ds = [d.get(j,Vector()) for r,d in samples]
            rotations = any(abs(q.x)+abs(q.y)+abs(q.z)>1e-6 for q in qs)
            offsets = any(d.length>1e-6 for d in ds)
            if rotations:
                clip['tracks'][j+'.q'] = [v for q in qs for v in rounded((q.x,q.y,q.z,q.w))]
            if offsets:
                clip['tracks'][j+'.p'] = [v for d in ds for v in rounded(d)]
            if rotations or offsets:
                moving.append((j,rotations,offsets))
        for take,first in ((action,1),(timeline,start)):
            ad.action=take
            for i,(r,d) in enumerate(samples):
                frame = first+i*INTERVAL
                for name,rot,loc in moving:
                    pb=obj.pose.bones[name]
                    b=bases[name]
                    if rot:
                        pb.rotation_quaternion = b @ r[name] @ b.inverted()
                        pb.keyframe_insert(data_path='rotation_quaternion',frame=frame,group=name)
                    if loc:
                        pb.location = b @ d[name]
                        pb.keyframe_insert(data_path='location',frame=frame,group=name)
        start += count*INTERVAL
    scene.frame_start=1
    scene.frame_end=start-1
    scene.frame_set(1)
    bpy.context.view_layer.update()
    write_skins(doc)
    (ASSETS/'motion.json').write_text(json.dumps(doc,separators=(',',':'),ensure_ascii=False)+'\n', encoding='utf8')


def build():
    scene=bpy.context.scene
    ctrl=scene.objects['CTRL_玉兰换装']
    assert not bpy.data.armatures and len(ctrl.children)==67
    obj=bind(scene,ctrl)
    animate(scene,obj)
    print('MOTION',len(BONES),'bones',len(ctrl.children),'skinned parts',len(CLIPS),'clips')
