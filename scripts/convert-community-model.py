import bpy,sys,pathlib,json,math
from mathutils import Vector
args=sys.argv[sys.argv.index('--')+1:];source=pathlib.Path(args[0]).resolve();output=pathlib.Path(args[1]).resolve();height=float(args[2])
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
if source.suffix.lower()=='.fbx':
 bpy.ops.import_scene.fbx(filepath=str(source))
else:
 with bpy.data.libraries.load(str(source),link=False) as (src,dst):dst.objects=src.objects
 for o in dst.objects:
  if o and o.type in {'MESH','EMPTY'}:bpy.context.scene.collection.objects.link(o)
meshes=[o for o in bpy.context.scene.objects if o.type=='MESH'];bpy.context.view_layer.update()
points=[o.matrix_world@Vector(c) for o in meshes for c in o.bound_box];lo=Vector(tuple(min(p[i] for p in points) for i in range(3)));hi=Vector(tuple(max(p[i] for p in points) for i in range(3)));size=hi-lo
parent=bpy.data.objects.new('Asset scale',None);bpy.context.scene.collection.objects.link(parent)
for o in list(bpy.context.scene.objects):
 if o!=parent and o.parent is None:o.parent=parent
scale=height/size.z;parent.scale=(scale,)*3;parent.location=(-(hi.x+lo.x)/2*scale,-(hi.y+lo.y)/2*scale,-lo.z*scale);bpy.context.view_layer.update()
output.parent.mkdir(parents=True,exist_ok=True)
bpy.ops.object.select_all(action='DESELECT')
for o in bpy.context.scene.objects:o.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(output),use_selection=True,export_format='GLB')
report={'source':source.name,'meshes':len(meshes),'polygons':sum(len(o.data.polygons) for o in meshes),'dimensions':[size.x*scale,height,size.y*scale],'materials':len(set(m.name for o in meshes for m in o.data.materials if m)),'images':[{'name':im.name,'size':list(im.size),'packed':bool(im.packed_file)} for im in bpy.data.images if im.size[0]>0]}
output.with_suffix('.json').write_text(json.dumps(report,indent=2),encoding='utf-8');print('AUDIT',json.dumps(report))
scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.samples=24;scene.world.use_nodes=True;scene.world.node_tree.nodes['Background'].inputs['Color'].default_value=(.65,.7,.8,1);scene.world.node_tree.nodes['Background'].inputs['Strength'].default_value=.5
bpy.ops.object.light_add(type='SUN');bpy.context.object.rotation_euler=(.4,-.5,-.4);bpy.context.object.data.energy=2.5
center=Vector((0,0,height/2));extent=max(size)*scale;bpy.ops.object.camera_add(location=center+Vector((1.3,-1.5,1))*extent);camera=bpy.context.object;camera.rotation_euler=(center-camera.location).to_track_quat('-Z','Y').to_euler();camera.data.type='ORTHO';camera.data.ortho_scale=extent*1.55;scene.camera=camera
scene.render.resolution_x=900;scene.render.resolution_y=800;scene.render.resolution_percentage=100;scene.render.filepath=str(output.with_suffix('.png'));bpy.ops.render.render(write_still=True)
