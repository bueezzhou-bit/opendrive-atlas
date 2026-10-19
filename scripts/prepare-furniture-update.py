"""Convert the CC0 cone and build a neutral detailed support, without source-map edits."""
import bpy, pathlib, runpy
root = pathlib.Path(__file__).resolve().parents[1]
# Reuse local geometry helpers without rebuilding the lamp collection.
helpers = (root/'scripts/build-road-lamps.py').read_text().split('for name,height,arms,reach in ')[0]
scope = {'__file__': str(root/'scripts/build-road-lamps.py')}
exec(helpers, scope)
material, box, cylinder = [scope[k] for k in ['material','box','cylinder']]
out = root/'src/web/assets/community/furniture'
out.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
steel = material('Satin galvanized steel',(.43,.47,.49),.8,.38)
dark = material('Fasteners and gasket',(.10,.12,.13),.65,.42)
cylinder('Support shaft',(0,0,3),.1,.1,6,steel,32)
box('Base plate',(0,0,.035),(.32,.32,.07),steel,.012)
for x in [-.12,.12]:
    for y in [-.12,.12]: cylinder('Anchor nut',(x,y,.085),.02,.02,.035,dark,6)
cylinder('Weather cap',(0,0,5.985),.102,.098,.03,steel,32)
box('Access hatch',(0,-.1,.6),(.09,.012,.27),dark,.008)
bpy.ops.export_scene.gltf(filepath=str(out/'support-pole.glb'),export_format='GLB')
bpy.ops.wm.read_factory_settings(use_empty=True)
source = root/'output/asset-review/city/CityEnvPack1/Traffic_Cone'
bpy.ops.import_scene.fbx(filepath=str(source/'Traffic_Cone.fbx'))
mat=material('CC0 traffic cone',(.9,.3,.05),0,.65)
nodes=mat.node_tree.nodes; links=mat.node_tree.links; bsdf=nodes.get('Principled BSDF')
for suffix,socket in [('Base_Color','Base Color'),('Roughness','Roughness')]:
    tex=nodes.new('ShaderNodeTexImage');tex.image=bpy.data.images.load(str(source/f'Traffic_Cone_{suffix}.png'))
    if suffix!='Base_Color':tex.image.colorspace_settings.name='Non-Color'
    tex.image.scale(1024,1024);links.new(tex.outputs['Color'],bsdf.inputs[socket])
for o in list(bpy.data.objects):
    if o.type!='MESH':bpy.data.objects.remove(o,do_unlink=True);continue
    o.data.materials.clear();o.data.materials.append(mat)
bpy.ops.export_scene.gltf(filepath=str(out/'traffic-cone.glb'),export_format='GLB')
