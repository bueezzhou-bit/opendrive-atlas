"""Build grounded, textured actor display derivatives without modifying sources.

Run with Blender 5.2 --background --disable-autoexec --python this_file.
The original character/motion and MakeHuman inputs retain their CC0 provenance.
"""
import bpy
import math
import os
import sys
from pathlib import Path
from mathutils import Vector, Matrix, Quaternion
from mathutils.kdtree import KDTree

ROOT = Path(__file__).resolve().parents[1] / 'src/web/assets/scenario-actors'
REPORT = Path(os.environ['ATLAS_ACTOR_REVIEW_DIRECTORY']) if os.environ.get('ATLAS_ACTOR_REVIEW_DIRECTORY') else None


def bounds(objects, evaluated=False):
    points = []
    graph = bpy.context.evaluated_depsgraph_get() if evaluated else None
    for original in objects:
        if original.type != 'MESH':
            continue
        obj = original.evaluated_get(graph) if graph else original
        points.extend(obj.matrix_world @ v.co for v in obj.data.vertices)
    return (Vector([min(p[i] for p in points) for i in range(3)]),
            Vector([max(p[i] for p in points) for i in range(3)]))


def import_glb(filename):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(ROOT / filename))
    objects = list(set(bpy.data.objects) - before)
    for obj in list(objects):
        # Imported helper spheres otherwise put the actual shoes a metre above 0.
        if obj.type == 'MESH' and not obj.data.materials:
            bpy.data.objects.remove(obj, do_unlink=True)
            objects.remove(obj)
    return objects


def parent_root(objects, label, yaw=0, ground=True):
    root = bpy.data.objects.new(label, None)
    bpy.context.collection.objects.link(root)
    for obj in objects:
        if obj.parent not in objects:
            matrix = obj.matrix_world.copy()
            obj.parent = root
            obj.matrix_world = matrix
    root.rotation_euler.z = yaw
    bpy.context.view_layer.update()
    low, high = bounds(objects)
    root.location.x -= (low.x + high.x) / 2
    root.location.y -= (low.y + high.y) / 2
    if ground:
        root.location.z -= low.z
    bpy.context.view_layer.update()
    return root


def bsdf(material):
    if not material.use_nodes:
        material.use_nodes = True
    return next(n for n in material.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')


def color(material, rgba, metal=0, roughness=.6):
    node = bsdf(material)
    node.inputs['Base Color'].default_value = rgba
    node.inputs['Metallic'].default_value = metal
    node.inputs['Roughness'].default_value = roughness
    material.diffuse_color = rgba


def textured_color(material, rgba, metal=0, roughness=.6):
    """Tint actual embedded albedo pixels; glTF cannot multiply an arbitrary graph."""
    node = bsdf(material)
    links = list(node.inputs['Base Color'].links)
    if links and links[0].from_node.type == 'TEX_IMAGE':
        image = links[0].from_node.image
        if image:
            # Every source keeps its original; only the imported image datablock changes.
            import numpy as np
            pixels = np.array(image.pixels[:], dtype=np.float32).reshape((-1, 4))
            pixels[:, :3] *= rgba[:3]
            image.pixels[:] = pixels.ravel()
            image.pack()
    else:
        for link in links:
            material.node_tree.links.remove(link)
    color(material, rgba if not links else (1, 1, 1, rgba[3]), metal, roughness)


def shrink_textures():
    for image in bpy.data.images:
        if image.size[0] > 1024 or image.size[1] > 1024:
            scale = 1024 / max(image.size)
            image.scale(max(1, round(image.size[0] * scale)), max(1, round(image.size[1] * scale)))
        if image.has_data:
            image.pack()


def load_targets(filename):
    values = {}
    for line in (ROOT / 'makehuman-sources' / filename).read_text().splitlines():
        if not line.strip() or line.lstrip().startswith('#'):
            continue
        index, x, y, z = line.split()
        values[int(index)] = Vector((float(x), float(y), float(z)))
    return values


def asian_face(objects):
    """Interpolate licensed Asian-vs-Caucasian head morph offsets onto the rigged mesh.

    This is an authored fictional appearance, not an identity assertion about Sam.
    The deformation changes geometry (nose bridge, cheek/jaw and eyelid regions),
    with a matching official Asian male UV skin rather than a skin-color relabel.
    """
    base = []
    for line in (ROOT / 'makehuman-sources' / 'base.obj').read_text().splitlines():
        if line.startswith('v '):
            base.append(Vector(tuple(float(v) for v in line.split()[1:4])))
    asian, caucasian = load_targets('asian-male-young.target'), load_targets('caucasian-male-young.target')
    candidates = [(i, p + caucasian.get(i, Vector())) for i, p in enumerate(base) if p.y > 6.2]
    body = next(o for o in objects if o.type == 'MESH' and any(m and m.name.endswith('.body') for m in o.data.materials))
    head = [body.matrix_world @ v.co for v in body.data.vertices if (body.matrix_world @ v.co).z > 1.49]
    lo = Vector([min(p[i] for p in head) for i in range(3)])
    hi = Vector([max(p[i] for p in head) for i in range(3)])
    transformed = [Vector((p.x, -p.z, p.y)) for _, p in candidates]
    a = Vector([min(p[i] for p in transformed) for i in range(3)])
    b = Vector([max(p[i] for p in transformed) for i in range(3)])
    scale = Vector([(hi[i] - lo[i]) / max(.001, b[i] - a[i]) for i in range(3)])
    tree = KDTree(len(candidates))
    displacements = []
    for n, ((index, point), p) in enumerate(zip(candidates, transformed)):
        tree.insert(Vector([lo[i] + (p[i] - a[i]) * scale[i] for i in range(3)]), n)
        d = asian.get(index, Vector()) - caucasian.get(index, Vector())
        # Macro height differences must not move the chin into a fixed shirt collar.
        # Preserve head/neck height and use the actual lateral/depth facial offsets.
        displacements.append(Vector((d.x * scale.x, -d.z * scale.y, 0)) * .55)
    tree.balance()
    for obj in objects:
        if obj.type != 'MESH' or any(t in obj.name.lower() for t in ['casualsuit', 'shoes', 'lining']):
            continue
        inverse = obj.matrix_world.inverted().to_3x3()
        for vertex in obj.data.vertices:
            p = obj.matrix_world @ vertex.co
            if p.z < 1.56:
                continue
            nearest = tree.find_n(p, 5)
            total, delta = 0.0, Vector()
            for _, index, distance in nearest:
                weight = 1 / max(.002, distance) ** 2
                total += weight
                delta += displacements[index] * weight
            fade = min(1, (p.z - 1.56) / .06)
            vertex.co += inverse @ (delta / max(.001, total) * fade)
    skin = bpy.data.images.load(str(ROOT / 'makehuman-sources' / 'young_lightskinned_male_diffuse3.png'))
    skin.colorspace_settings.name = 'sRGB'
    for material in bpy.data.materials:
        if material.name.endswith('.body'):
            material.name = 'Asian appearance | MakeHuman young_asian_male CC0'
            node = next(n for n in material.node_tree.nodes if n.type == 'TEX_IMAGE')
            node.image = skin
            color(material, (1, .97, .92, 1), 0, .62)
        if 'original top' in material.name:
            color(material, (.045, .16, .28, 1), 0, .78)
        if 'original bottom' in material.name:
            color(material, (.035, .048, .067, 1), 0, .84)
        if any(t in material.name for t in ['short01', 'fine hair roots']):
            textured_color(material, (.12, .115, .11, 1), 0, .72)
    bpy.context.view_layer.update()


def human():
    objects = import_glb('pedestrian-sam-source.glb')
    for obj in list(objects):
        if obj.type == 'MESH' and any(t in obj.name.lower() for t in ['accessory', 'phone']):
            bpy.data.objects.remove(obj, do_unlink=True)
            objects.remove(obj)
    armature = next(o for o in objects if o.type == 'ARMATURE')
    armature.data.pose_position = 'REST'
    bpy.context.view_layer.update()
    root = parent_root(objects, 'HumanRoot')
    asian_face(objects)
    armature.data.pose_position = 'POSE'
    return objects, root, armature


def bake_locomotion(armature):
    source = {a.name: a for a in bpy.data.actions}
    if armature.animation_data:
        armature.animation_data.action = None
        for track in list(armature.animation_data.nla_tracks):
            armature.animation_data.nla_tracks.remove(track)
    chosen = {'Idle': 'Idle_Standing', 'Walk': 'Walk_Relaxed', 'Run': 'Run'}
    keep = []
    for label, name in chosen.items():
        action = source[name]
        action.name = label
        # These source clips contain two repeated gait cycles. Derivative clip
        # lengths are 1.2/.8 s; runtime cycleCount=2 compensates that repetition.
        # Original sources remain immutable; see README's reference playback rate.
        factor = .6 if label in {'Walk', 'Run'} else 1
        for layer in action.layers:
            for strip in layer.strips:
                for bag in strip.channelbags:
                    for curve in bag.fcurves:
                        for point in curve.keyframe_points:
                            point.co.x *= factor
                            point.handle_left.x *= factor
                            point.handle_right.x *= factor
                        curve.update()
        action.use_fake_user = True
        keep.append(action)
        track = armature.animation_data.nla_tracks.new()
        track.name = label
        strip = track.strips.new(label, 0, action)
        strip.name = label
        track.mute = label != 'Idle'
    for action in list(bpy.data.actions):
        if action not in keep:
            bpy.data.actions.remove(action)
    armature.animation_data.action = None
    bpy.context.scene.frame_set(0)


def bike_materials(objects):
    mats = {m for obj in objects if obj.type == 'MESH' for m in obj.data.materials if m}
    for material in mats:
        name = material.name.lower()
        if 'red outdoor paint' in name:
            textured_color(material, (.52, .018, .026, 1), .25, .27)
        elif any(t in name for t in ['tyre', 'rubber', 'black finished iron']):
            textured_color(material, (.035, .04, .047, 1), .12 if 'iron' in name else 0, .8)
        elif 'leather' in name:
            textured_color(material, (.028, .024, .022, 1), 0, .87)
        elif 'polished steel' in name:
            textured_color(material, (.56, .62, .69, 1), .9, .23)
        elif 'aluminium' in name:
            textured_color(material, (.42, .48, .55, 1), .82, .33)


def wheel_rig(objects, root):
    groups = {'WheelFrontL': [], 'WheelRearL': []}
    for obj in objects:
        name = obj.name.lower()
        if obj.type != 'MESH' or not any(t in name for t in ['tyre', 'tire', 'rim', 'spoke', 'rotor', 'hub', 'valve', 'tread']):
            continue
        if any(t in name for t in ['seat', 'mudguard', 'mount', 'steering', 'fixing']):
            continue
        low, high = bounds([obj])
        center = (low + high) / 2
        if center.z > .65:
            continue
        groups['WheelFrontL' if center.y < 0 else 'WheelRearL'].append(obj)
    for name, group in groups.items():
        if not group:
            raise RuntimeError('Wheel assembly not found: ' + name)
        # Tire bounds alone give the true axle; attachments can bias the full group.
        tires = [obj for obj in group if any(t in obj.name.lower() for t in ['tyre', 'tire'])] or group
        low, high = bounds(tires)
        pivot = bpy.data.objects.new(name, None)
        bpy.context.collection.objects.link(pivot)
        pivot.parent = root
        pivot.matrix_world = Matrix.Translation((low + high) / 2)
        transforms = {obj: obj.matrix_world.copy() for obj in group}
        for obj in group:
            obj.parent = pivot
            obj.matrix_world = transforms[obj]
        bpy.context.view_layer.update()


def material(name, rgba, metal=0, rough=.5):
    value = bpy.data.materials.new(name)
    color(value, rgba, metal, rough)
    return value


def helmet(armature, kind):
    head = armature.pose.bones['head']
    matrix = armature.matrix_world @ head.matrix
    center = armature.matrix_world @ ((head.head + head.tail) / 2)
    center.z += .035
    shell = material('Helmet | blue composite shell' if kind == 'bicycle' else 'Helmet | red composite shell',
                     (.025, .14, .28, 1) if kind == 'bicycle' else (.38, .018, .025, 1), .2, .29)
    dark = material('Helmet | smoked visor and trim', (.018, .031, .044, 1), .18, .20)
    for name, location, scale, mat in [
        ('HelmetShell', center, (.115, .145, .12 if kind == 'bicycle' else .16), shell),
        *([] if kind == 'bicycle' else [('HelmetVisor', center + Vector((0, -.108, .018)), (.107, .063, .067), dark)]),
    ]:
        bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, location=location)
        obj = bpy.context.object
        obj.name = name
        obj.scale = scale
        # Bake dimensions before bone parenting; animated armature scale must not
        # turn an unapplied unit sphere into a metre-wide helmet on glTF roundtrip.
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        if kind == 'bicycle':
            # Upper shell only, leaving the face visible.
            import bmesh
            bm = bmesh.new(); bm.from_mesh(obj.data)
            bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < -.10], context='VERTS')
            bm.to_mesh(obj.data); bm.free()
        obj.data.materials.append(mat)
        for polygon in obj.data.polygons:
            polygon.use_smooth = True
        bpy.context.view_layer.update()
        matrix_world = obj.matrix_world.copy()
        obj.parent = armature
        obj.parent_type = 'BONE'
        obj.parent_bone = 'head'
        bpy.context.view_layer.update()
        obj.matrix_world = matrix_world


def ik(armature, bone_name, target, pole):
    empty = bpy.data.objects.new('IK_' + bone_name, None)
    bpy.context.collection.objects.link(empty)
    empty.location = target
    pole_object = bpy.data.objects.new('Pole_' + bone_name, None)
    bpy.context.collection.objects.link(pole_object)
    pole_object.location = pole
    constraint = armature.pose.bones[bone_name].constraints.new('IK')
    constraint.target = empty
    constraint.pole_target = pole_object
    constraint.chain_count = 2
    # The authored left/right bone roll differs; choose the bend plane by geometry.
    bone = armature.pose.bones[bone_name]
    best, best_score = 0, -1e9
    for step in range(32):
        constraint.pole_angle = step / 32 * math.tau
        bpy.context.view_layer.update()
        joint = armature.matrix_world @ bone.head
        upper = armature.matrix_world @ bone.parent.head
        wanted = Vector(pole) - upper
        wanted.normalize()
        score = (joint - upper).dot(wanted)
        if score > best_score:
            best, best_score = constraint.pole_angle, score
    constraint.pole_angle = best
    bpy.context.view_layer.update()
    return empty


def rider(kind):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = 30
    bike = import_glb(kind + '-source.glb')
    bike_root = parent_root(bike, 'BikeRoot', -math.pi / 2 if kind == 'motorcycle' else 0)
    bike_materials(bike)
    wheel_rig(bike, bike_root)
    person, human_root, armature = human()
    # A matching undershirt covers the source garment's small shoulder seam gaps
    # when the rig bends forward. Preserve exposed hands, neck and facial skin.
    body = next(obj for obj in person if obj.type == 'MESH' and 'anatomical body' in obj.name and len(obj.data.vertices) > 10000)
    lining = material('Rider | blue jersey inner lining', (.045, .16, .28, 1), 0, .78)
    body.data.materials.append(lining)
    slot = len(body.data.materials) - 1
    for polygon in body.data.polygons:
        points = [body.matrix_world @ body.data.vertices[index].co for index in polygon.vertices]
        if all(1.12 < p.z < 1.58 and abs(p.x) > .085 for p in points):
            polygon.material_index = slot
    armature.animation_data_clear()
    for action in list(bpy.data.actions):
        bpy.data.actions.remove(action)
    for bone in armature.pose.bones:
        bone.matrix_basis.identity()
    bpy.context.view_layer.update()
    human_root.scale = (.96, .96, .96)
    bpy.context.view_layer.update()
    pelvis = armature.matrix_world @ armature.pose.bones['pelvis'].head
    # Pelvis is above the saddle, not centered inside its top surface.
    seat = Vector((0, .18 if kind == 'bicycle' else .26, 1.10 if kind == 'bicycle' else .95))
    human_root.location += seat - pelvis
    for name, lean in [('spine_01', .28), ('spine_02', .24), ('spine_03', .18)]:
        bone = armature.pose.bones[name]
        axis = bone.bone.matrix_local.to_3x3().inverted() @ (armature.matrix_world.to_3x3().inverted() @ Vector((1, 0, 0)))
        bone.rotation_mode = 'QUATERNION'
        bone.rotation_quaternion = Quaternion(axis, lean)
    bpy.context.view_layer.update()
    feet = []
    for side, sign in [('l', 1), ('r', -1)]:
        # IK controls are wrists and ankles; account for the hand/shoe contact offsets.
        wrist = (sign * (.235 if kind == 'bicycle' else .278), -.395, 1.085 if kind == 'bicycle' else 1.018)
        ik(armature, 'lowerarm_' + side, wrist, (sign * .6, -.05, 1.15))
        ankle = (sign * (.13 if kind == 'bicycle' else .25), .15 if kind == 'bicycle' else .37, .38 if kind == 'bicycle' else .55)
        target = ik(armature, 'calf_' + side, ankle, (sign * .25, -.40, .72))
        feet.append((target, sign))
        foot = armature.pose.bones['foot_' + side]
        # MakeHuman game-rig feet are independent root bones, not calf children.
        # Rotation alone leaves shoes at the original standing position.
        location = foot.constraints.new('COPY_LOCATION')
        location.target = target
        location.owner_space = location.target_space = 'WORLD'
        orientation = bpy.data.objects.new('ShoeOrientation_' + side, None)
        bpy.context.collection.objects.link(orientation)
        orientation.rotation_mode = 'QUATERNION'
        # The source foot bone points from ankle toward ball of foot while shoes
        # are flat in rest pose. Preserve that orientation for pedal contact.
        orientation.rotation_quaternion = (armature.matrix_world @ foot.bone.matrix_local).to_quaternion()
        constraint = foot.constraints.new('COPY_ROTATION')
        constraint.target = orientation
        constraint.owner_space = constraint.target_space = 'WORLD'
        hand = armature.pose.bones['hand_' + side]
        hand_orientation = bpy.data.objects.new('ShoeOrientation_hand_' + side, None)
        bpy.context.collection.objects.link(hand_orientation)
        hand_orientation.rotation_mode = 'QUATERNION'
        resting = (armature.matrix_world @ hand.bone.matrix_local).to_quaternion()
        direction = resting @ Vector((0, 1, 0))
        desired_direction = Vector((0, -1, -.12)).normalized()
        alignment = direction.rotation_difference(desired_direction)
        hand_orientation.rotation_quaternion = Quaternion(desired_direction, sign * math.pi / 2) @ alignment @ resting
        hand_constraint = hand.constraints.new('COPY_ROTATION')
        hand_constraint.target = hand_orientation
        hand_constraint.owner_space = hand_constraint.target_space = 'WORLD'
        for digit in ['index', 'middle', 'ring', 'pinky']:
            for part in ['01', '02', '03']:
                finger = armature.pose.bones.get(f'{digit}_{part}_{side}')
                if finger:
                    finger.rotation_mode = 'XYZ'
                    finger.rotation_euler.x = .48
    bpy.context.scene.frame_start = 0
    bpy.context.scene.frame_end = 36 if kind == 'bicycle' else 1
    if kind == 'bicycle':
        moving_pedals = []
        crank_parts = [obj for obj in bike if obj.type == 'MESH' and obj.name.lower().startswith('crank arm')]
        crank = bpy.data.objects.new('PedalCrank', None)
        bpy.context.collection.objects.link(crank)
        crank.parent = bike_root
        crank.matrix_world = Matrix.Translation((0, .08, .29))
        bpy.context.view_layer.update()
        for obj in crank_parts:
            matrix = obj.matrix_world.copy(); obj.parent = crank; obj.matrix_world = matrix
        for obj in bike:
            if obj.type == 'MESH' and obj.name.lower().startswith('pedal'):
                low, high = bounds([obj]); center = (low + high) / 2
                moving_pedals.append((obj, center, obj.location.copy(), 1 if center.x > 0 else -1))
        for frame in range(37):
            phase = frame / 36 * math.tau
            for target, sign in feet:
                angle = phase + 1.079 + (0 if sign > 0 else math.pi)
                target.location.y = .08 + math.cos(angle) * .16 + .12
                target.location.z = .29 + math.sin(angle) * .16 + .09
                target.keyframe_insert(data_path='location', frame=frame)
            crank.rotation_euler.x = phase
            crank.keyframe_insert(data_path='rotation_euler', frame=frame)
            for obj, center, initial, sign in moving_pedals:
                angle = phase + 1.079 + (0 if sign > 0 else math.pi)
                desired = Vector((center.x, .08 + math.cos(angle) * .16, .29 + math.sin(angle) * .16))
                obj.location = initial + bike_root.matrix_world.to_3x3().inverted() @ (desired - center)
                obj.keyframe_insert(data_path='location', frame=frame)
    bpy.context.view_layer.update()
    bpy.ops.object.select_all(action='DESELECT')
    armature.select_set(True)
    bpy.context.view_layer.objects.active = armature
    bpy.ops.nla.bake(frame_start=0, frame_end=bpy.context.scene.frame_end, only_selected=False,
                    visual_keying=True, clear_constraints=True, use_current_action=False, bake_types={'POSE'})
    armature.animation_data.action.name = 'Ride'
    # Shared NLA track names merge body and mechanical pedal motion into one clip.
    for obj in bpy.data.objects:
        if not obj.animation_data or not obj.animation_data.action:
            continue
        action = obj.animation_data.action
        track = obj.animation_data.nla_tracks.new()
        track.name = 'Ride'
        track.strips.new('Ride', 0, action)
        obj.animation_data.action = None
    bpy.context.scene.frame_set(0)
    for obj in list(bpy.data.objects):
        if obj.name.startswith(('IK_', 'Pole_', 'ShoeOrientation_')):
            bpy.data.objects.remove(obj, do_unlink=True)
    helmet(armature, kind)
    filename = 'cyclist-v2.glb' if kind == 'bicycle' else 'motorcyclist-v2.glb'
    finish(filename)


def finish(filename):
    shrink_textures()
    meshes = [obj for obj in bpy.data.objects if obj.type == 'MESH']
    # Static bike pieces can be grouped by material while preserving wheel pivots.
    groups = {}
    for obj in meshes:
        # Animated pedals must keep their own transforms when V3 reuses this helper.
        if obj.find_armature() or obj.animation_data or len(obj.data.materials) != 1 or obj.parent_type == 'BONE':
            continue
        groups.setdefault((obj.data.materials[0].name, obj.parent), []).append(obj)
    for group in groups.values():
        if len(group) < 2:
            continue
        bpy.ops.object.select_all(action='DESELECT')
        for obj in group:
            obj.select_set(True)
        bpy.context.view_layer.objects.active = group[0]
        bpy.ops.object.join()
    bpy.ops.export_scene.gltf(filepath=str(ROOT / filename), export_format='GLB',
                              export_animations=True, export_animation_mode='ACTIONS' if filename.startswith('pedestrian') else 'NLA_TRACKS',
                              export_frame_range=False, export_force_sampling=True)
    if REPORT:
        REPORT.mkdir(parents=True, exist_ok=True)
        bpy.ops.wm.save_as_mainfile(filepath=str(REPORT / filename.replace('.glb', '.blend')))


if __name__ == '__main__':
    if '--riders-only' not in sys.argv:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.context.scene.render.fps = 30
        objects, root, armature = human()
        bake_locomotion(armature)
        finish('pedestrian-v2.glb')
    if '--pedestrian-only' not in sys.argv:
        rider('bicycle')
        rider('motorcycle')
