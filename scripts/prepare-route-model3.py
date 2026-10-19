import bpy,bmesh,pathlib,json
from mathutils import Vector
root=pathlib.Path(__file__).resolve().parents[1];bpy.ops.wm.read_factory_settings(use_empty=True);bpy.ops.import_scene.gltf(filepath=str(root/'src/web/assets/route-car/model3-source.glb'))
wheel_meshes=[o for o in list(bpy.data.objects) if o.type=='MESH' and o.name.startswith('wheels')]
groups={}
for obj in wheel_meshes:
 for side in [-1,1]:
  bm=bmesh.new();bm.from_mesh(obj.data);remove=[v for v in bm.verts if (obj.matrix_world@v.co).x*side<0];bmesh.ops.delete(bm,geom=remove,context='VERTS')
  if not bm.faces:bm.free();continue
  mesh=bpy.data.meshes.new(obj.name+('_left' if side<0 else '_right'));bm.to_mesh(mesh);bm.free()
  for material in obj.data.materials:mesh.materials.append(material)
  new=bpy.data.objects.new(mesh.name,mesh);bpy.context.collection.objects.link(new);new.matrix_world=obj.matrix_world.copy()
  coords=[new.matrix_world@v.co for v in mesh.vertices];center=sum(coords,Vector())/len(coords);front=center.y>0;key=('Front' if front else 'Rear')+('L' if side<0 else 'R');groups.setdefault(key,[]).append(new)
 bpy.data.objects.remove(obj,do_unlink=True)
for key,parts in groups.items():
 coords=[o.matrix_world@v.co for o in parts for v in o.data.vertices];lo=Vector([min(v[i] for v in coords) for i in range(3)]);hi=Vector([max(v[i] for v in coords) for i in range(3)])
 pivot=bpy.data.objects.new('Wheel'+key,None);bpy.context.collection.objects.link(pivot);pivot.location=(lo+hi)/2;bpy.context.view_layer.update()
 for obj in parts:matrix=obj.matrix_world.copy();obj.parent=pivot;obj.matrix_world=matrix
assert len(groups)==4,groups.keys()
original=sum(len(o.data.polygons) for o in bpy.data.objects if o.type=='MESH')
for obj in list(bpy.data.objects):
 if obj.type!='MESH' or len(obj.data.polygons)<600:continue
 bpy.context.view_layer.objects.active=obj;mod=obj.modifiers.new('PreviewLOD','DECIMATE');mod.ratio=.32 if obj.name.startswith('wheels') else .22;mod.use_collapse_triangulate=True;bpy.ops.object.modifier_apply(modifier=mod.name)
for image in bpy.data.images:
 w,h=image.size
 if max(w,h)>1024:ratio=1024/max(w,h);image.scale(max(1,round(w*ratio)),max(1,round(h*ratio)))
output=root/'src/web/assets/route-car/model3-preview.glb';bpy.ops.export_scene.gltf(filepath=str(output),export_format='GLB',export_yup=True,export_animations=False,export_cameras=False,export_lights=False)
(root/'output').mkdir(parents=True,exist_ok=True)
result={'wheelGroups':list(groups),'originalFaces':original,'previewFaces':sum(len(o.data.polygons) for o in bpy.data.objects if o.type=='MESH'),'bytes':output.stat().st_size};(root/'output/model3-preparation.json').write_text(json.dumps(result,indent=2));print(result)
