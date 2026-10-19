"""Prepare display derivatives in a separate Blender process; original GLBs remain intact."""
import bpy
import math
import sys
import re
from pathlib import Path
from mathutils import Vector, Quaternion, Matrix

ROOT=Path(__file__).resolve().parents[1]/'src/web/assets/scenario-actors'

def points(objects):
    return [o.matrix_world@Vector(p) for o in objects if o.type=='MESH' for p in o.bound_box]

def bounds(objects):
    p=points(objects)
    return Vector([min(v[i] for v in p) for i in range(3)]),Vector([max(v[i] for v in p) for i in range(3)])

def images():
    for image in bpy.data.images:
        if image.size[0]>1024 or image.size[1]>1024:
            scale=1024/max(image.size);image.scale(max(1,round(image.size[0]*scale)),max(1,round(image.size[1]*scale)))

def batch(objects):
    groups={}
    for o in objects:
        if o.type!='MESH' or o.find_armature() or len(o.data.materials)!=1:continue
        material=o.data.materials[0];groups.setdefault((material.name if material else '',o.parent),[]).append(o)
    for group in groups.values():
        if len(group)<2:continue
        bpy.ops.object.select_all(action='DESELECT')
        for o in group:o.select_set(True)
        bpy.context.view_layer.objects.active=group[0];bpy.ops.object.join()

def import_source(kind):
    bpy.context.scene.render.fps=30;before=set(bpy.data.objects);bpy.ops.import_scene.gltf(filepath=str(ROOT/f'{kind}-source.glb'))
    return list(set(bpy.data.objects)-before)

def normalize(objects,kind):
    yaw={'suv':math.pi/2,'truck':math.pi/2,'bus':math.pi/2,'motorcycle':-math.pi/2,'bicycle':0,'pedestrian':0}[kind]
    root=bpy.data.objects.new('ActorRoot_'+kind,None);bpy.context.collection.objects.link(root)
    for o in objects:
        if o.parent not in objects:
            world=o.matrix_world.copy();o.parent=root;o.matrix_world=world
    root.rotation_euler.z=yaw;bpy.context.view_layer.update()
    low,high=bounds(objects);root.location.x-=(low.x+high.x)/2;root.location.y-=(low.y+high.y)/2;root.location.z-=low.z;bpy.context.view_layer.update()
    return root

def rig_wheels(objects,root,kind):
    if kind=='pedestrian':return
    low,high=bounds(objects);width=high.x-low.x;length=high.y-low.y;height=high.z-low.z;groups={}
    for o in objects:
        label=o.name.lower().replace('_',' ')
        if o.type!='MESH' or not re.search(r'\b(tire|tyre|rim|spoke|wheel|rotor|lug|tread)\b|center cap|valve stem|bearing (cap|hub)',label):continue
        # Wheelchair ramps, wheelhouse liners and fenders belong to the fixed body, not rolling wheels.
        if any(k in label for k in ['spare','steering','arch','body','wheelchair','wheelhouse','wheel house','fender','liner','mudguard','mud flap','exhaust','step']):continue
        a,b=bounds([o]);c=(a+b)/2
        if c.z>height*.55:continue
        if kind in ['suv','truck','bus'] and abs(c.x)<width*.25:continue
        side='L' if c.x>0 else 'R';front='Front' if c.y<0 else 'Rear'
        if kind in ['bicycle','motorcycle']:side='L'
        groups.setdefault('Wheel'+front+side,[]).append(o)
    # Snapshot before changing a parent: several authored wheel pieces have nested mesh parents.
    transforms={o:o.matrix_world.copy() for group in groups.values() for o in group}
    centers={name:(bounds(group)[0]+bounds(group)[1])/2 for name,group in groups.items()}
    for name,group in groups.items():
        pivot=bpy.data.objects.new(name,None);bpy.context.collection.objects.link(pivot);pivot.parent=root;pivot.matrix_world=Matrix.Translation(centers[name]);bpy.context.view_layer.update()
        for o in group:
            o.parent=pivot;o.matrix_world=transforms[o];bpy.context.view_layer.update()
    bpy.context.view_layer.update()

def export(kind,animation=False):
    images();
    if kind=='pedestrian':bpy.context.scene.frame_start=1;bpy.context.scene.frame_end=61
    bpy.ops.export_scene.gltf(filepath=str(ROOT/f'{kind}.glb'),export_format='GLB',export_animations=animation,export_force_sampling=True,export_frame_range=True)

for kind in ([] if '--riders-only' in sys.argv else ['suv','truck','bus','bicycle','motorcycle','pedestrian']):
    bpy.ops.wm.read_factory_settings(use_empty=True);objects=import_source(kind);root=normalize(objects,kind);rig_wheels(objects,root,kind);batch(list(bpy.data.objects));export(kind,kind=='pedestrian')

def rider(kind,out):
    bpy.ops.wm.read_factory_settings(use_empty=True);bike=import_source(kind);bike_root=normalize(bike,kind);rig_wheels(bike,bike_root,kind);human=import_source('pedestrian');root=normalize(human,'pedestrian')
    armature=next(o for o in human if o.type=='ARMATURE');armature.animation_data_clear()
    for o in list(human):
        if o.type=='MESH' and any(k in o.name.lower() for k in ['accessory','briefcase','bag','case']):bpy.data.objects.remove(o,do_unlink=True);human.remove(o)
    for bone in armature.pose.bones:bone.matrix_basis.identity()
    root.scale=(.93,.93,.93);bpy.context.view_layer.update()
    pelvis=armature.matrix_world@armature.pose.bones['pelvis'].head
    seat=Vector((0,.25,1.04 if kind=='bicycle' else .92));root.location+=seat-pelvis;bpy.context.view_layer.update()
    for name,lean in [('spine_01',.20),('spine_02',.13),('spine_03',.10)]:
        bone=armature.pose.bones[name];axis=bone.bone.matrix_local.to_3x3().inverted()@(armature.matrix_world.to_3x3().inverted()@Vector((1,0,0)));bone.rotation_mode='QUATERNION';bone.rotation_quaternion=Quaternion(axis,lean)
    bpy.context.view_layer.update();targets=[]
    def ik(bone_name,target,pole):
        empty=bpy.data.objects.new('IK_'+bone_name,None);bpy.context.collection.objects.link(empty);empty.location=target
        pole_object=bpy.data.objects.new('Pole_'+bone_name,None);bpy.context.collection.objects.link(pole_object);pole_object.location=pole
        constraint=armature.pose.bones[bone_name].constraints.new('IK');constraint.target=empty;constraint.pole_target=pole_object;constraint.chain_count=2;constraint.pole_angle=math.pi/2 if bone_name.endswith('_l') else -math.pi/2
        return empty
    for side,sign in [('l',1),('r',-1)]:
        ik('lowerarm_'+side,(sign*.23,-.48,1.03 if kind=='bicycle' else .96),(sign*.65,-.28,1.12))
        foot=ik('calf_'+side,(sign*.13,.10,.36),(sign*.15,-.45,.73));targets.append((foot,sign))
        orientation=bpy.data.objects.new('ShoeOrientation_'+side,None);bpy.context.collection.objects.link(orientation);orientation.rotation_mode='QUATERNION';orientation.rotation_quaternion=(armature.matrix_world@armature.pose.bones['foot_'+side].matrix).to_quaternion();constraint=armature.pose.bones['foot_'+side].constraints.new('COPY_ROTATION');constraint.target=orientation;constraint.owner_space='WORLD';constraint.target_space='WORLD'
    bpy.context.scene.render.fps=30;bpy.context.scene.frame_start=1;bpy.context.scene.frame_end=61
    if kind=='bicycle':
        for frame in range(1,62):
            a=(frame-1)/60*math.tau
            for target,sign in targets:target.location.y=.12+math.cos(a+(0 if sign>0 else math.pi))*.10;target.location.z=.36+math.sin(a+(0 if sign>0 else math.pi))*.10;target.keyframe_insert(data_path='location',frame=frame)
    bpy.ops.object.select_all(action='DESELECT');armature.select_set(True);bpy.context.view_layer.objects.active=armature
    bpy.ops.nla.bake(frame_start=1,frame_end=61,only_selected=False,visual_keying=True,clear_constraints=True,use_current_action=False,bake_types={'POSE'})
    armature.animation_data.action.name='Ride_'+out
    for action in list(bpy.data.actions):
        if action!=armature.animation_data.action:bpy.data.actions.remove(action)
    bpy.context.scene.frame_set(1)
    for o in list(bpy.data.objects):
        if o.name.startswith(('IK_','Pole_','ShoeOrientation_')):bpy.data.objects.remove(o,do_unlink=True)
    batch(list(bpy.data.objects));export(out,True)

rider('bicycle','cyclist');rider('motorcycle','motorcyclist')
