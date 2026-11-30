"""Add source-bound scene labels to a new ZIP without rewriting original payloads."""
import argparse, collections, gzip, hashlib, json, math, os, posixpath, shutil, struct, subprocess, sys, zipfile
import xml.etree.ElementTree as ET
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
def sha(data): return hashlib.sha256(data).hexdigest()
def file_sha(path):
 with open(path, 'rb') as stream: return hashlib.file_digest(stream, 'sha256').hexdigest()
def dump(value): return json.dumps(value, ensure_ascii=False, separators=(',', ':'), allow_nan=False)
def local(tag): return tag.rsplit('}', 1)[-1]
def resolve(base, ref):
 if not ref or '\x00' in ref or ':' in ref or ref.startswith(('/', '\\')): raise ValueError('Unsafe reference: '+str(ref))
 result=posixpath.normpath(posixpath.join(posixpath.dirname(base), ref.replace('\\','/')))
 if result.startswith('../') or result=='..': raise ValueError('Escaping reference: '+ref)
 return result
def xml_tree(data):
 if b'<!DOCTYPE' in data.upper() or b'<!ENTITY' in data.upper(): raise ValueError('External XML declarations prohibited')
 return ET.fromstring(data)
def within(path, folder): return path.startswith(folder+'/')

def inspect_case(source, scene, names, map_cache):
 folder=scene['folder']; main=folder+'/scenario.xosc'
 files=sorted(p for p in names if within(p,folder) and not p.endswith('/'))
 if main not in files or any(p.endswith('scenario-tags.json') for p in files): raise ValueError('Missing scenario or already labelled scene: '+folder)
 payloads={p:source.read(p) for p in files}; trees={p:xml_tree(b) for p,b in payloads.items() if p.lower().endswith('.xosc')}
 bindings=[]
 for path,tree in trees.items():
  if local(tree.tag)!='OpenSCENARIO':raise ValueError('Invalid XOSC root: '+path)
  if '/catalogs/' in path:
   catalogs=[n for n in tree.iter() if local(n.tag)=='Catalog']
   if len(catalogs)!=1 or catalogs[0].get('name')!=Path(path).stem or not list(catalogs[0]):raise ValueError('Invalid Catalog identity/content: '+path)
  parameters={n.get('name'):n.get('value','') for n in tree.iter() if local(n.tag)=='ParameterDeclaration'}
  def value(text):
   for _ in range(12):
    if not text.startswith('$') or text[1:] not in parameters: return text
    text=parameters[text[1:]]
   raise ValueError('Cyclic parameter reference')
  directories=[value(n.get('path','')) for n in tree.iter() if local(n.tag)=='Directory']
  for n in tree.iter():
   kind=local(n.tag)
   if kind=='LogicFile':
    target=resolve(path,value(n.get('filepath','')))
    if target not in payloads or not within(target,folder): raise ValueError('Missing/cross-case map: '+target)
    digest=sha(payloads[target])
    if digest not in map_cache:
     if local(xml_tree(payloads[target]).tag)!='OpenDRIVE': raise ValueError('Invalid map')
     map_cache.add(digest)
    bindings.append({'xosc':path,'xodr':target})
   elif kind=='CatalogReference':
    catalog=value(n.get('catalogName',''));entry=value(n.get('entryName',''))
    candidates=[resolve(path,d+'/'+catalog+'.xosc') for d in directories]
    matching=[p for p in candidates if p in trees and any(local(c.tag)=='Catalog' and c.get('name')==catalog and any(e.get('name')==entry for e in c) for c in trees[p].iter())]
    if not matching: raise ValueError('Missing catalog/entry: '+catalog+'/'+entry)
    if not all(within(p,folder) for p in matching): raise ValueError('Cross-case Catalog')
    bindings.append({'xosc':path,'catalog':matching[0],'entry':entry})
   elif 'filepath' in n.attrib:
    target=resolve(path,value(n.get('filepath')))
    if target not in payloads: raise ValueError('Missing file dependency: '+target)
  for directory in directories:
   prefix=resolve(path,directory+'/placeholder').rsplit('/',1)[0]+'/'
   if not any(p.startswith(prefix) for p in files): raise ValueError('Empty/missing catalog directory: '+prefix)
 main_maps=[b['xodr'] for b in bindings if b.get('xosc')==main and 'xodr' in b]
 if len(main_maps)!=1: raise ValueError('Main scenario must reference one map')
 declarations=[]
 for entity in trees[main].iter():
  if local(entity.tag)=='ScenarioObject': declarations.append({'id':entity.get('name'),'trajectories':[]})
 by_actor={a['id']:a for a in declarations}
 for group in trees[main].iter():
  if local(group.tag)!='ManeuverGroup': continue
  ids=[n.get('entityRef') for n in group.iter() if local(n.tag)=='EntityRef']
  for trajectory in group.iter():
   if local(trajectory.tag)!='Trajectory': continue
   vertices=[]
   for v in trajectory.iter():
    if local(v.tag)!='Vertex': continue
    world=next((n for n in v.iter() if local(n.tag)=='WorldPosition'),None)
    if world is None: continue
    try:
     item={k:float(world.get(k,'0')) for k in ['x','y','z']};item['time']=float(v.get('time'));item['heading']=float(world.get('h')) if world.get('h') is not None else None
     if not all(math.isfinite(x) for x in item.values() if x is not None): raise ValueError('Nonfinite vertex')
     vertices.append(item)
    except (TypeError,ValueError): raise ValueError('Unresolved trajectory vertex in '+main)
   if not vertices: continue
   signed=[];magnitudes=[]
   for a,b in zip(vertices,vertices[1:]):
    dt=b['time']-a['time']
    if dt<=0: raise ValueError('Non-increasing trajectory time')
    dx,dy,dz=[b[k]-a[k] for k in ['x','y','z']];speed=math.sqrt(dx*dx+dy*dy+dz*dz)/dt;magnitudes.append(speed)
    dot=None if a['heading'] is None else dx*math.cos(a['heading'])+dy*math.sin(a['heading'])
    if speed<1e-10: signed.append(0)
    elif dot is not None and abs(dot)>1e-10: signed.append(math.copysign(speed,dot))
   bounds=lambda values:{'min':min(values),'max':max(values)} if values else None
   declaration={'name':trajectory.get('name'),'vertex_count':len(vertices),'first_vertex':vertices[0],'last_vertex':vertices[-1],'world_position_bounds_m':{k:bounds([v[k] for v in vertices]) for k in ['x','y','z']},'segment_speed_magnitude_mps':bounds(magnitudes),'signed_speed_mps':bounds(signed) if len(signed)==len(magnitudes) else None,'speed_basis':'Authored vertex local time; segment average, not instantaneous execution speed; global timing/trigger not simulated'}
   for actor in ids:
    if actor not in by_actor: raise ValueError('Unknown actor binding: '+str(actor))
    by_actor[actor]['trajectories'].append(declaration)
 files_meta=[{'path':posixpath.relpath(p,folder),'sha256':sha(payloads[p])} for p in files]
 return payloads[main].decode('utf-8-sig'),payloads[main_maps[0]].decode('utf-8-sig'),declarations,files_meta,bindings

def copy_compressed(target, source, original):
 if original.flag_bits&1: raise ValueError('Encrypted source entry')
 source.fp.seek(original.header_offset);header=source.fp.read(30)
 if header[:4]!=b'PK\x03\x04': raise ValueError('Invalid local ZIP header')
 name_len,extra_len=struct.unpack_from('<HH',header,26);source.fp.seek(name_len+extra_len,1);data=source.fp.read(original.compress_size)
 if len(data)!=original.compress_size: raise ValueError('Truncated source entry')
 info=zipfile.ZipInfo(original.filename,original.date_time);info.compress_type=original.compress_type;info.CRC=original.CRC;info.file_size=original.file_size;info.compress_size=original.compress_size;info.external_attr=original.external_attr;info.create_system=original.create_system;info.comment=original.comment;info.flag_bits=0x800;info.header_offset=target.fp.tell()
 if max(info.header_offset,info.file_size,info.compress_size)>=zipfile.ZIP64_LIMIT: raise ValueError('Raw copy requires ZIP64')
 target._writecheck(info);target._didModify=True;target.fp.write(info.FileHeader(False));target.fp.write(data);target.filelist.append(info);target.NameToInfo[info.filename]=info;target.start_dir=target.fp.tell()

def main():
 parser=argparse.ArgumentParser();parser.add_argument('source');parser.add_argument('destination');parser.add_argument('--stage',required=True);parser.add_argument('--resume',action='store_true');args=parser.parse_args()
 source_path=Path(args.source).resolve();destination=Path(args.destination).resolve();stage=Path(args.stage).resolve();partial=Path(str(destination)+'.partial')
 if source_path==destination or destination.exists() or partial.exists(): raise ValueError('Use a new destination; source and existing exports are preserved')
 if shutil.disk_usage(destination.parent).free<source_path.stat().st_size*2+300_000_000: raise ValueError('Insufficient free space')
 stage.mkdir(parents=True,exist_ok=args.resume);labels=stage/'labels';labels.mkdir(exist_ok=args.resume);source_hash=file_sha(source_path)
 dictionary=(REPO/'src/web/assets/scenario-labels/tag-dictionary.json').read_bytes();schema=(REPO/'src/web/assets/scenario-labels/scene-tags.schema.json').read_bytes()
 node=subprocess.Popen(['node',str(REPO/'scripts/tag-exported-scene.mjs')],cwd=REPO,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,encoding='utf-8',creationflags=subprocess.CREATE_NO_WINDOW if os.name=='nt' else 0)
 index={'source_archive':str(source_path),'source_sha256':source_hash,'source_payloads_unchanged':True,'scope':'Labels for original exported snapshot; no current library substitution or new simulation','scenes':[]};map_cache=set()
 try:
  with zipfile.ZipFile(source_path) as source,zipfile.ZipFile(partial,'x',zipfile.ZIP_DEFLATED,compresslevel=6) as target:
   names=source.namelist()
   if len(names)!=len(set(names)): raise ValueError('Duplicate source ZIP names')
   for p in names:
    if not p.startswith('标准场景集/') or resolve('root',p)!=p.rstrip('/'): raise ValueError('Unsafe source hierarchy')
   manifest=json.loads(source.read('标准场景集/导出清单.json'));templates={t['id']:t for t in manifest['templates']};scenes=manifest['scenes']
   if len({s['folder'] for s in scenes})!=len(scenes) or len({s['id'] for s in scenes})!=len(scenes): raise ValueError('Duplicate scene folder/ID')
   grouped=collections.defaultdict(list)
   folders={s['folder'] for s in scenes}
   for p in names:
    if p.endswith('/'): continue
    cursor=posixpath.dirname(p)
    while cursor not in folders and '/' in cursor: cursor=posixpath.dirname(cursor)
    if cursor in folders: grouped[cursor].append(p)
   for i,scene in enumerate(scenes):
    xml,map_xml,declarations,files,bindings=inspect_case(source,scene,grouped[scene['folder']],map_cache)
    request={'xml':xml,'mapXml':map_xml,'scene':scene,'functional':templates[scene['templateId']].get('functional',{}),'files':files,'declarations':declarations,'snapshotAt':manifest['snapshotAt'],'dictionaryPath':posixpath.relpath('标准场景集/tag-dictionary.json',scene['folder']),'schemaPath':posixpath.relpath('标准场景集/scene-tags.schema.json',scene['folder'])}
    checkpoint=labels/(str(i).zfill(5)+'.json.gz')
    if args.resume and checkpoint.exists():
     content=gzip.decompress(checkpoint.read_bytes());doc=json.loads(content)
     if doc['scenario']['id']!=scene['id'] or doc['scenario']['source_stamp']!=scene['version'] or doc['resources']['package_files']!=files or doc['resources']['source_xosc_sha256']!=sha(xml.encode('utf-8')):raise ValueError('Checkpoint differs from original scene')
    else:
     node.stdin.write(dump(request)+'\n');node.stdin.flush();response=json.loads(node.stdout.readline())
     if 'error' in response: raise ValueError(response['error'])
     doc=response['document'];content=dump(doc).encode('utf-8');checkpoint.write_bytes(gzip.compress(content))
    tag_file=scene['folder']+'/scenario-tags.json';target.writestr(tag_file,content)
    index['scenes'].append({'id':scene['id'],'templateId':scene['templateId'],'kind':scene['kind'],'folder':scene['folder'],'tag_file':tag_file,'tag_sha256':sha(content),'files':files,'bindings':bindings})
    if (i+1)%250==0: print(dump({'labelled':i+1,'total':len(scenes)}),flush=True)
   for original in source.infolist(): copy_compressed(target,source,original)
   target.writestr('标准场景集/tag-dictionary.json',dictionary);target.writestr('标准场景集/scene-tags.schema.json',schema)
   target.writestr('标准场景集/scene-tag-index.json',dump(index).encode('utf-8'))
   guide=(REPO/'docs/standard-export-tagging-20261124-guide.md').read_text(encoding='utf-8')+'\n\n| 原表行 | 中文标签路径 | 英文检索键 |\n|---|---|---|\n'
   for definition in json.loads(dictionary)['tags']:
    chinese=' / '.join(definition['path_zh']).replace('|','\\|').replace('\n',' ')
    guide+=f"| {definition['source_row']} | {chinese} | `{definition['key']}` |\n"
   target.writestr('标准场景集/scene-tag-guide.zh-CN.md',guide.encode('utf-8'))
  node.stdin.close();node.wait(timeout=30)
  if node.returncode: raise ValueError(node.stderr.read())
  (stage/'index.json').write_text(dump(index),encoding='utf-8')
  if file_sha(source_path)!=source_hash: raise ValueError('Original source archive changed')
  os.rename(partial,destination)
  (stage/'build.json').write_text(dump({'completed':True,'source':str(source_path),'destination':str(destination),'source_sha256':source_hash,'templates':len(templates),'scenes':len(scenes),'labels':len(index['scenes']),'kinds':dict(collections.Counter(s['kind'] for s in scenes))}),encoding='utf-8')
  print(dump({'built':str(destination),'scenes':len(scenes),'templates':len(templates)}),flush=True)
 finally:
  if node.poll() is None: node.terminate();node.wait(timeout=15)
  for stream in [node.stdin,node.stdout,node.stderr]:
   if stream and not stream.closed:stream.close()

if __name__=='__main__': main()
