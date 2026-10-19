import json,struct,pathlib,copy,hashlib
source=pathlib.Path('src/web/assets/traffic-realistic/traffic-light-source.glb');b=source.read_bytes();n=struct.unpack_from('<I',b,12)[0];d=json.loads(b[20:20+n]);binary=b[28+n:]
out={'asset':{'version':'2.0','generator':'OpenDRIVE Atlas asset preparation','copyright':'Needle; CC BY 4.0'},'scene':0,'scenes':[{'nodes':[0]}],'nodes':[{'name':'traffic-head-canonical','rotation':[0,-2**-.5,0,2**-.5],'children':[1,2]},{'name':'housing','mesh':0},{'name':'lenses','mesh':1}]}
meshes=[copy.deepcopy(d['meshes'][i]) for i in [2,3]];material_ids=sorted({p['material'] for m in meshes for p in m['primitives']});accessor_ids=sorted({i for m in meshes for p in m['primitives'] for i in [p['indices'],*p['attributes'].values()]});materials=[copy.deepcopy(d['materials'][i]) for i in material_ids];textures=[]
for m in materials:
 for k,v in list(m.items())+list(m.get('pbrMetallicRoughness',{}).items()):
  if 'Texture' in k and isinstance(v,dict) and 'index' in v:textures.append(v['index'])
texture_ids=sorted(set(textures));image_ids=sorted({d['textures'][i]['source'] for i in texture_ids});views=sorted({d['accessors'][i]['bufferView'] for i in accessor_ids}|{d['images'][i]['bufferView'] for i in image_ids});data=bytearray();newviews=[]
for i in views:
 v=copy.deepcopy(d['bufferViews'][i]);offset=v.get('byteOffset',0);new_offset=len(data);data+=binary[offset:offset+v['byteLength']];data+=b'\0'*((-len(data))%4);v['byteOffset']=new_offset;v['buffer']=0;newviews.append(v)
for m in meshes:
 for p in m['primitives']:p['material']=material_ids.index(p['material']);p['indices']=accessor_ids.index(p['indices']);p['attributes']={k:accessor_ids.index(v) for k,v in p['attributes'].items()}
accessors=[copy.deepcopy(d['accessors'][i]) for i in accessor_ids]
for a in accessors:a['bufferView']=views.index(a['bufferView'])
images=[copy.deepcopy(d['images'][i]) for i in image_ids]
for i in images:i['bufferView']=views.index(i['bufferView'])
textures=[copy.deepcopy(d['textures'][i]) for i in texture_ids]
for t in textures:t['source']=image_ids.index(t['source'])
for m in materials:
 for k,v in list(m.items())+list(m.get('pbrMetallicRoughness',{}).items()):
  if 'Texture' in k and isinstance(v,dict) and 'index' in v:v['index']=texture_ids.index(v['index'])
out.update(meshes=meshes,materials=materials,accessors=accessors,images=images,textures=textures,samplers=d.get('samplers',[]),bufferViews=newviews,buffers=[{'byteLength':len(data)}])
j=json.dumps(out,separators=(',',':')).encode();j+=b' '*((-len(j))%4);result=struct.pack('<III',0x46546c67,2,28+len(j)+len(data))+struct.pack('<II',len(j),0x4e4f534a)+j+struct.pack('<II',len(data),0x004e4942)+data
folder=pathlib.Path('src/web/assets/traffic-realistic');folder.mkdir(exist_ok=True);(folder/'traffic-head.glb').write_bytes(result);print(len(result),hashlib.sha256(result).hexdigest())
