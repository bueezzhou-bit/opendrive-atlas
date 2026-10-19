"""Create bounded geometry LODs, preserving source UVs and materials."""
import bpy, sys, pathlib
source, prefix = sys.argv[sys.argv.index('--')+1:]
for level, budget in [('near', 150000), ('mid', 90000), ('far', 50000)]:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(pathlib.Path(source).resolve()))
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    triangles = sum(sum(len(p.vertices)-2 for p in o.data.polygons) for o in meshes)
    for obj in meshes:
        bpy.context.view_layer.objects.active = obj
        modifier = obj.modifiers.new('Distance detail', 'DECIMATE')
        modifier.ratio = min(1, budget / triangles)
        modifier.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier=modifier.name)
    output = pathlib.Path(f'{prefix}-{level}.glb').resolve()
    output.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(output), export_format='GLB')
    print('LOD', level, sum(len(o.data.polygons) for o in meshes))
