"""Prepare CC0 actor derivatives with anatomical bend planes and authored motion.

Run in Blender 5.2 background with --disable-autoexec. Never rewrites sources/V2.
Optional ATLAS_ACTOR_REVIEW_DIRECTORY stores the editable review scenes.
"""
import bpy
import importlib.util
import math
import sys
from pathlib import Path
from mathutils import Matrix, Quaternion, Vector

spec = importlib.util.spec_from_file_location('actor_v2_helpers', Path(__file__).with_name('prepare-scenario-actors-v2.py'))
base = importlib.util.module_from_spec(spec)
spec.loader.exec_module(base)
ROOT = base.ROOT


def clear_motion(arm):
    arm.animation_data_clear()
    for bone in arm.pose.bones:
        bone.matrix_basis.identity()
        for constraint in list(bone.constraints):
            bone.constraints.remove(constraint)
    bpy.context.view_layer.update()


def orient(arm, name, head, direction):
    bone = arm.pose.bones[name]
    rest = (arm.matrix_world @ bone.bone.matrix_local).to_quaternion()
    q = (rest @ Vector((0, 1, 0))).rotation_difference(Vector(direction).normalized()) @ rest
    scale = arm.matrix_world.to_scale().x
    matrix = q.to_matrix().to_4x4() @ Matrix.Diagonal((scale, scale, scale, 1))
    matrix.translation = Vector(head)
    bone.matrix = arm.matrix_world.inverted() @ matrix
    bpy.context.view_layer.update()


def two_bone(arm, upper_name, lower_name, target, bend):
    """Solve the elbow/knee circle in its intended plane, independent of bone roll."""
    upper, lower = arm.pose.bones[upper_name], arm.pose.bones[lower_name]
    start = arm.matrix_world @ upper.head
    scale = arm.matrix_world.to_scale().x
    a, b = upper.bone.length * scale, lower.bone.length * scale
    delta = Vector(target) - start
    distance = min(a + b - .0001, max(abs(a - b) + .0001, delta.length))
    axis = delta.normalized()
    along = (a * a - b * b + distance * distance) / (2 * distance)
    normal = Vector(bend) - start
    normal -= axis * normal.dot(axis)
    normal.normalize()
    joint = start + axis * along + normal * math.sqrt(max(0, a * a - along * along))
    end = start + axis * distance
    orient(arm, upper_name, start, joint - start)
    orient(arm, lower_name, joint, end - joint)
    return joint, end


def pose_rotation(arm, name, world_axis, angle):
    bone = arm.pose.bones[name]
    axis = (arm.matrix_world @ bone.matrix).to_3x3().inverted() @ Vector(world_axis)
    bone.rotation_mode = 'QUATERNION'
    bone.rotation_quaternion = Quaternion(axis, angle)
    bpy.context.view_layer.update()


def grasp(arm, side, wrist):
    hand = arm.pose.bones['hand_' + side]
    for bone in arm.pose.bones:
        if bone.name.endswith('_'+side) and bone.name.startswith(('index_','middle_','ring_','pinky_','thumb_')):
            bone.matrix_basis.identity()
    bpy.context.view_layer.update()
    # Align a whole palm basis, not just its wrist bone axis. The source wrist
    # axis is oblique to the palm and its left/right rolls differ.
    names=[f'{digit}_01_{side}' for digit in ['index','middle','ring','pinky']]
    h=arm.data.bones[hand.name].head_local
    forward=(sum((arm.data.bones[n].head_local for n in names),Vector())/4-h).normalized()
    across=arm.data.bones[names[0]].head_local-arm.data.bones[names[-1]].head_local
    across=(across-forward*across.dot(forward)).normalized()
    basis=Matrix((across,forward,across.cross(forward))).transposed()
    sign=1 if side=='l' else -1
    a=Vector((-sign,0,0));f=Vector((0,-1,0));desired=Matrix((a,f,a.cross(f))).transposed()
    q=(desired@basis.transposed()).to_quaternion() @ arm.data.bones[hand.name].matrix_local.to_quaternion()
    scale=arm.matrix_world.to_scale().x
    matrix=q.to_matrix().to_4x4() @ Matrix.Diagonal((scale,scale,scale,1));matrix.translation=Vector(wrist)
    hand.matrix=arm.matrix_world.inverted()@matrix;bpy.context.view_layer.update()
    for digit in ['index','middle','ring','pinky']:
        point=arm.matrix_world@arm.pose.bones[f'{digit}_01_{side}'].head
        for part,direction in [('01',(0,-.55,-.84)),('02',(0,.65,-.76)),('03',(0,1,.1))]:
            name=f'{digit}_{part}_{side}'
            orient(arm,name,point,direction)
            point=arm.matrix_world@arm.pose.bones[name].tail
    point=arm.matrix_world@arm.pose.bones[f'thumb_01_{side}'].head
    for part,direction in [('01',(-sign*.6,-.5,-.6)),('02',(-sign*.15,-.3,-.9)),('03',(sign*.6,.4,-.6))]:
        name=f'thumb_{part}_{side}';orient(arm,name,point,direction);point=arm.matrix_world@arm.pose.bones[name].tail


def attach_mesh(arm, obj, bone='head'):
    bpy.context.view_layer.update()
    matrix = obj.matrix_world.copy()
    obj.parent, obj.parent_type, obj.parent_bone = arm, 'BONE', bone
    bpy.context.view_layer.update()
    obj.matrix_world = matrix


def mesh_object(name, points, faces, material):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(points, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(material)
    for polygon in mesh.polygons:
        polygon.use_smooth = True
    return obj


def tube(name, points, radius, material, arm=None, bone='head'):
    curve = bpy.data.curves.new(name, 'CURVE')
    curve.dimensions, curve.bevel_depth, curve.bevel_resolution = '3D', radius, 3
    spline = curve.splines.new('POLY')
    spline.points.add(len(points) - 1)
    for p, value in zip(spline.points, points):
        p.co = (*value, 1)
    obj = bpy.data.objects.new(name, curve)
    bpy.context.collection.objects.link(obj)
    curve.materials.append(material)
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.convert(target='MESH')
    obj = bpy.context.object
    if arm:
        attach_mesh(arm, obj, bone)
    return obj


def full_face_helmet(arm):
    """Authored shell, face opening, flush visor and chin guard; no sphere overlay."""
    head = arm.matrix_world @ arm.pose.bones['head'].head
    # Head pose can lean slightly; the helmet is built in world space then bound.
    center = head + Vector((0, .004, .108))
    red = base.material('Helmet | graphite painted composite', (.065, .075, .085, 1), .25, .28)
    dark = base.material('Helmet | recessed smoke visor', (.015, .032, .046, 1), .15, .21)
    edge = base.material('Helmet | black rubber edging', (.008, .01, .012, 1), 0, .8)
    # Azimuth zero faces forward (-Y). Only the visor window is omitted.
    rows = [(-.205, .70), (-.155, .94), (-.06, 1.02), (-.012, 1.02), (.055, .94), (.12, .72), (.16, .28), (.168, .02)]
    points, faces = [], []
    count = 64
    for z, radius in rows:
        for i in range(count):
            a = i / count * math.tau
            y = -.143 * radius * math.cos(a)
            # Project the chin guard ahead of the mouth, while the visor stays flush.
            if z < -.04 and math.cos(a) > .4:
                y -= .042 * math.cos(a)
            points.append(center + Vector((.121 * radius * math.sin(a), y, z)))
    for row in range(len(rows) - 1):
        for i in range(count):
            a = (i + .5) / count * math.tau
            window = row in [2, 3] and math.cos(a) > .48
            if not window:
                faces.append((row * count + i, row * count + (i + 1) % count, (row + 1) * count + (i + 1) % count, (row + 1) * count + i))
    shell = mesh_object('Full-face helmet shell and chin guard', points, faces, red)
    solid = shell.modifiers.new('Shell thickness', 'SOLIDIFY');solid.thickness=.006
    bpy.context.view_layer.objects.active=shell;shell.select_set(True);bpy.ops.object.modifier_apply(modifier=solid.name)
    attach_mesh(arm, shell)
    vp, vf = [], []
    for z, radius in rows[2:5]:
        for i in range(25):
            a = -1.06 + i / 24 * 2.12
            vp.append(center + Vector((.122 * radius * math.sin(a), -.145 * radius * math.cos(a), z)))
    for row in range(2):
        for i in range(24):
            vf.append((row*25+i,row*25+i+1,(row+1)*25+i+1,(row+1)*25+i))
    visor=mesh_object('Helmet flush wraparound visor',vp,vf,dark);attach_mesh(arm,visor)
    for row in [2,4]:
        z,radius=rows[row]
        pts=[center+Vector((.123*radius*math.sin(-1.06+i/24*2.12),-.146*radius*math.cos(-1.06+i/24*2.12),z)) for i in range(25)]
        tube('Visor rubber seal',pts,.003,edge,arm)
    for sign in [-1,1]:
        bpy.ops.mesh.primitive_cylinder_add(vertices=24,radius=.012,depth=.006,location=center+Vector((sign*.119,-.015,-.004)),rotation=(0,math.pi/2,0))
        obj=bpy.context.object;obj.name='Visor hinge';obj.data.materials.append(edge);attach_mesh(arm,obj)
    tube('Helmet neck opening rubber', [center+Vector((.087*math.sin(i/64*math.tau),-.105*math.cos(i/64*math.tau),-.205)) for i in range(65)], .005, edge, arm)
    vent=[center+Vector((x,-.183,z)) for x,z in [(-.028,-.12),(.028,-.12),(.024,-.145),(-.024,-.145)]]
    obj=mesh_object('Helmet chin guard vent',vent,[(0,1,2,3)],edge);attach_mesh(arm,obj)


def recolor_rider(objects, kind):
    for obj in objects:
        if obj.type!='MESH':continue
        for mat in obj.data.materials:
            if not mat:continue
            if 'original top' in mat.name:base.color(mat,(.32,.34,.35,1),0,.89)
            if 'original bottom' in mat.name:base.color(mat,(.022,.027,.034,1),0,.88)
            if 'shoes01' in mat.name:
                node=base.bsdf(mat)
                for link in list(node.inputs['Base Color'].links):mat.node_tree.links.remove(link)
                base.color(mat,(.76,.78,.77,1),0,.72)


def rider(kind):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps=30
    bike=base.import_glb(kind+'-source.glb')
    bike_root=base.parent_root(bike,'BikeRoot',-math.pi/2 if kind=='motorcycle' else 0)
    base.bike_materials(bike);base.wheel_rig(bike,bike_root)
    if kind=='bicycle':
        # The downloaded city bicycle has a high adjustable saddle. Fit its
        # display seat/post to this character instead of clamping a too-short leg.
        for obj in bike:
            if obj.type!='MESH':continue
            if obj.name.lower().startswith('saddle'):obj.location.z-=.11
            elif obj.name.lower().startswith('seat post'):
                for vertex in obj.data.vertices:
                    p=obj.matrix_world@vertex.co
                    if p.z>.88:
                        p.z=.88+(p.z-.88)*.12
                        vertex.co=obj.matrix_world.inverted()@p
        bpy.context.view_layer.update()
    for mat in bpy.data.materials:
        if 'red outdoor paint' in mat.name.lower():base.textured_color(mat,(.02,.16,.32,1),.35,.3)
    person,human_root,arm=base.human();clear_motion(arm);recolor_rider(person,kind)
    for action in list(bpy.data.actions):bpy.data.actions.remove(action)
    human_root.scale=(.96,)*3;bpy.context.view_layer.update()
    hip=arm.matrix_world @ arm.pose.bones['pelvis'].head
    seat=Vector((0,.17 if kind=='bicycle' else .23,.985 if kind=='bicycle' else .99))
    human_root.location+=seat-hip;bpy.context.view_layer.update()
    # A single hip hinge keeps a neutral spine rather than adding three hunched bends.
    pose_rotation(arm,'pelvis',(1,0,0),.62 if kind=='bicycle' else .50)
    pose_rotation(arm,'neck_01',(1,0,0),-.32 if kind=='bicycle' else -.24)
    bpy.context.scene.frame_start=0;bpy.context.scene.frame_end=36 if kind=='bicycle' else 1
    rest_feet={side:(arm.matrix_world @ arm.data.bones['foot_'+side].matrix_local).to_quaternion() for side in ['l','r']}
    evidence=[]
    for frame in range(bpy.context.scene.frame_end+1):
        bpy.context.scene.frame_set(frame)
        phase=frame/36*math.tau
        for side,sign in [('l',1),('r',-1)]:
            wrist=Vector((sign*(.245 if kind=='bicycle' else .278),-.325 if kind=='bicycle' else -.30,1.074 if kind=='bicycle' else 1.022))
            elbow,_=two_bone(arm,'upperarm_'+side,'lowerarm_'+side,wrist,(sign*.36,-.11,1.2))
            grasp(arm,side,wrist)
            angle=phase+1.079+(0 if sign>0 else math.pi)
            ankle=Vector((sign*(.13 if kind=='bicycle' else .245),.195+math.cos(angle)*.16 if kind=='bicycle' else .39,.367+math.sin(angle)*.16 if kind=='bicycle' else .54))
            # Keep each knee in the hip/pedal sagittal plane, never wide to the side.
            knee,end=two_bone(arm,'thigh_'+side,'calf_'+side,ankle,(sign*.13,-.65,.66))
            if kind=='bicycle' and (ankle-end).length>.002:
                raise RuntimeError(f'Unreachable cyclist ankle at frame {frame}: {(ankle-end).length:.4f} m')
            foot=arm.pose.bones['foot_'+side]
            scale=arm.matrix_world.to_scale().x
            matrix=rest_feet[side].to_matrix().to_4x4() @ Matrix.Diagonal((scale,scale,scale,1));matrix.translation=end
            foot.matrix=arm.matrix_world.inverted() @ matrix;bpy.context.view_layer.update()
            if frame%6==0:evidence.append({'frame':frame,'side':side,'knee':list(knee),'ankle':list(end),'wrist':list(wrist),'elbow':list(elbow)})
        for bone in arm.pose.bones:
            bone.keyframe_insert(data_path='location',frame=frame)
            bone.rotation_mode='QUATERNION';bone.keyframe_insert(data_path='rotation_quaternion',frame=frame)
            bone.keyframe_insert(data_path='scale',frame=frame)
    arm.animation_data.action.name='Ride'
    # Pedal geometry follows the same phase and radius as both foot targets.
    if kind=='bicycle':
        crank=bpy.data.objects.new('PedalCrank',None);bpy.context.collection.objects.link(crank);crank.parent=bike_root
        crank.matrix_world=Matrix.Translation((0,.08,.29));bpy.context.view_layer.update()
        for obj in bike:
            if obj.type=='MESH' and obj.name.lower().startswith('crank arm'):
                matrix=obj.matrix_world.copy();obj.parent=crank;obj.matrix_world=matrix
        for frame in range(37):
            crank.rotation_euler.x=frame/36*math.tau;crank.keyframe_insert(data_path='rotation_euler',frame=frame)
        for obj in bike:
            if obj.type=='MESH' and obj.name.lower().startswith('pedal'):
                lo,hi=base.bounds([obj]);center=(lo+hi)/2;initial=obj.location.copy();sign=1 if center.x>0 else -1
                obj.name='PedalLeft' if sign>0 else 'PedalRight'
                for frame in range(37):
                    phase=frame/36*math.tau+1.079+(0 if sign>0 else math.pi)
                    p=Vector((center.x,.08+math.cos(phase)*.16,.29+math.sin(phase)*.16))
                    obj.location=initial+bike_root.matrix_world.to_3x3().inverted()@(p-center);obj.keyframe_insert(data_path='location',frame=frame)
    bpy.context.scene.frame_set(0)
    if kind=='motorcycle':full_face_helmet(arm)
    for obj in bpy.data.objects:
        if obj.animation_data and obj.animation_data.action:
            action=obj.animation_data.action;track=obj.animation_data.nla_tracks.new();track.name='Ride';track.strips.new('Ride',0,action);obj.animation_data.action=None
    if base.REPORT:
        import json
        base.REPORT.mkdir(parents=True,exist_ok=True)
        (base.REPORT/(kind+'-v3-contacts.json')).write_text(json.dumps(evidence,indent=2))
    base.finish('cyclist-v3.glb' if kind=='bicycle' else 'motorcyclist-v3.glb')


def pedestrian():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps=30
    objects,root,arm=base.human();clear_motion(arm)
    for action in list(bpy.data.actions):bpy.data.actions.remove(action)
    before=set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(ROOT/'quaternius-sources/UAL1_Standard.glb'))
    imported=list(set(bpy.data.objects)-before);source=next(o for o in imported if o.type=='ARMATURE');source.animation_data_clear()
    actions={a.name:a for a in bpy.data.actions}
    source.animation_data_create()
    arm.animation_data_create()
    # The source rest arms are T-pose, the target arms are A-pose. Copy anatomical
    # world directions, never raw same-name local quaternions between these rigs.
    rest={b.name:(arm.matrix_world @ b.matrix_local).to_quaternion() for b in arm.data.bones}
    order=[b.name for b in arm.data.bones if b.name not in ['Root','foot_l','foot_r','ball_l','ball_r','held_accessory']]
    keep=[]
    for label,source_name,frames in [('Idle','Idle_Loop',180),('Walk','Walk_Loop',36),('Run','Jog_Fwd_Loop',24)]:
        source.animation_data.action=actions[source_name]
        start,end=source.animation_data.action.frame_range
        arm.animation_data.action=None
        for bone in arm.pose.bones:bone.matrix_basis.identity()
        for frame in range(frames+1):
            value=start+(end-start)*frame/frames
            bpy.context.scene.frame_set(int(value),subframe=value%1)
            for name in order:
                src=source.pose.bones.get('Head' if name=='head' else name)
                if not src:continue
                target=arm.pose.bones[name]
                if name=='pelvis':
                    delta=src.matrix.to_quaternion() @ source.data.bones['pelvis'].matrix_local.to_quaternion().inverted()
                    q=delta @ rest[name];m=q.to_matrix().to_4x4()
                    origin=arm.matrix_world @ arm.data.bones[name].head_local
                    m.translation=origin+Vector((0,0,(src.head.z-source.data.bones[name].head_local.z)*.97))
                    target.matrix=arm.matrix_world.inverted() @ m;bpy.context.view_layer.update()
                else:orient(arm,name,arm.matrix_world@target.head,src.tail-src.head)
            for side in ['l','r']:
                src=source.pose.bones['foot_'+side]
                orient(arm,'foot_'+side,arm.matrix_world@arm.pose.bones['calf_'+side].tail,src.tail-src.head)
                orient(arm,'ball_'+side,arm.matrix_world@arm.pose.bones['ball_'+side].head,source.pose.bones['ball_'+side].tail-source.pose.bones['ball_'+side].head)
            # Different source/target shoe and leg lengths require a stance-height
            # correction after retargeting. Move the pelvis and both independent
            # foot roots together, preserving swing-foot lift and joint angles.
            graph=bpy.context.evaluated_depsgraph_get()
            shoes=[o for o in objects if o.type=='MESH' and 'shoes01' in o.name]
            minimum=min((o.evaluated_get(graph).matrix_world@v.co).z for o in shoes for v in o.evaluated_get(graph).data.vertices)
            matrices={name:arm.pose.bones[name].matrix.copy() for name in ['pelvis','foot_l','foot_r']}
            for name,matrix in matrices.items():
                matrix.translation.z-=minimum
                arm.pose.bones[name].matrix=matrix
            bpy.context.view_layer.update()
            for bone in arm.pose.bones:
                bone.rotation_mode='QUATERNION'
                bone.keyframe_insert(data_path='location',frame=frame)
                bone.keyframe_insert(data_path='rotation_quaternion',frame=frame)
                bone.keyframe_insert(data_path='scale',frame=frame)
        action=arm.animation_data.action;action.name=label;action.use_fake_user=True;keep.append(action)
        track=arm.animation_data.nla_tracks.new();track.name=label;track.mute=label!='Idle';track.strips.new(label,0,action)
    source.animation_data_clear()
    for obj in imported:bpy.data.objects.remove(obj,do_unlink=True)
    for action in list(bpy.data.actions):
        if action not in keep:bpy.data.actions.remove(action)
    arm.animation_data.action=None
    bpy.context.scene.frame_set(0)
    base.finish('pedestrian-v3.glb')


if __name__=='__main__':
    if '--riders-only' not in sys.argv and '--cyclist-only' not in sys.argv:pedestrian()
    if '--pedestrian-only' not in sys.argv:
        rider('bicycle')
        if '--cyclist-only' not in sys.argv:rider('motorcycle')
