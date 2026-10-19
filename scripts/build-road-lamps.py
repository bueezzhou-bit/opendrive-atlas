"""Original illustrative road lighting assets, metres, Z-up before glTF export."""
import bpy, math, pathlib
from mathutils import Vector
root=pathlib.Path(__file__).resolve().parents[1]/'src/web/assets/community/road-lamps'
root.mkdir(parents=True,exist_ok=True)
def material(name,color,metal=0,rough=.4):
    m=bpy.data.materials.new(name);m.diffuse_color=(*color,1);m.use_nodes=True
    p=m.node_tree.nodes.get('Principled BSDF');p.inputs['Base Color'].default_value=(*color,1);p.inputs['Metallic'].default_value=metal;p.inputs['Roughness'].default_value=rough
    return m
def finish(o,name,mat):
    o.name=name;o.data.materials.append(mat)
    for p in o.data.polygons:p.use_smooth=True
    return o
def box(name,p,s,mat,bevel=.02):
    bpy.ops.mesh.primitive_cube_add(size=1,location=p);o=bpy.context.object;o.scale=s;bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    if bevel:
        m=o.modifiers.new('Rounded edges','BEVEL');m.width=bevel;m.segments=3;bpy.context.view_layer.objects.active=o;bpy.ops.object.modifier_apply(modifier=m.name)
    return finish(o,name,mat)
def cylinder(name,p,r1,r2,depth,mat,vertices=24):
    bpy.ops.mesh.primitive_cone_add(vertices=vertices,radius1=r1,radius2=r2,depth=depth,location=p);return finish(bpy.context.object,name,mat)
for name,height,arms,reach in [('urban',8,1,1.7),('highway',12,2,2.4),('residential',5,1,1.0)]:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    metal=material('Galvanized steel',(.42,.46,.49),.78,.32);dark=material('Graphite housing',(.075,.09,.105),.65,.32);glass=material('Frosted LED cover',(.83,.87,.89),.05,.25)
    p=glass.node_tree.nodes.get('Principled BSDF');p.inputs['Emission Color'].default_value=(1,.88,.66,1);p.inputs['Emission Strength'].default_value=.35
    base=.32 if name!='highway' else .42
    box('Anchor plate',(0,0,.035),(base,base,.07),metal,.015)
    for x in [-base*.36,base*.36]:
        for y in [-base*.36,base*.36]:cylinder('Anchor bolt',(x,y,.09),.024,.024,.055,dark,6)
    cylinder('Tapered pole',(0,0,height/2),.105 if name!='highway' else .14,.045,height,metal)
    box('Service cover',(0,-.104,.65),(.105,.016,.36),dark,.012)
    cylinder('Pole cap',(0,0,height),.051,.048,.08,metal)
    for side in ([1,-1] if arms==2 else [1]):
        curve=bpy.data.curves.new('Swept arm','CURVE');curve.dimensions='3D';curve.bevel_depth=.043;curve.bevel_resolution=3;curve.resolution_u=12
        spline=curve.splines.new('BEZIER');spline.bezier_points.add(2)
        for pt,co in zip(spline.bezier_points,[(0,0,height-.75),(side*reach*.45,0,height-.17),(side*reach,0,height-.08)]):pt.co=co;pt.handle_left_type='AUTO';pt.handle_right_type='AUTO'
        o=bpy.data.objects.new('Curved outreach arm',curve);bpy.context.collection.objects.link(o);o.data.materials.append(metal)
        x=side*(reach+.27);z=height-.1
        box('LED die-cast housing',(x,0,z),(.8,.34,.11),dark,.045)
        box('LED lens',(x,0,z-.058),(.65,.27,.02),glass,.025)
        for i in range(10):box('Cooling fin',(x-.3+i*.064,0,z+.071),(.02,.25,.04),dark,.006)
        for dx in [-.3,.3]:
            for dy in [-.12,.12]:cylinder('Housing screw',(x+dx,dy,z+.06),.009,.009,.015,metal,8)
    bpy.ops.object.select_all(action='SELECT')
    for o in list(bpy.context.selected_objects):
        if o.type=='CURVE':bpy.context.view_layer.objects.active=o;bpy.ops.object.convert(target='MESH')
    bpy.ops.export_scene.gltf(filepath=str(root/f'{name}.glb'),export_format='GLB')
