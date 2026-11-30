"""Augment a historical tagged ZIP using strictly matched retained record evidence."""
import collections,concurrent.futures,copy,importlib.util,json,os,shutil,subprocess,threading,zipfile
from pathlib import Path

spec=importlib.util.spec_from_file_location('export_helpers',Path(__file__).with_name('augment-standard-export.py'));helpers=importlib.util.module_from_spec(spec);spec.loader.exec_module(helpers)
ROOT=helpers.REPO;dump=helpers.dump;sha=helpers.sha
SOURCE=Path('D:/标准场景集_20261119_01_tags_20261124.zip');DESTINATION=Path('D:/标准场景集_20261119_01_assessed_20261125.zip');STAGE=ROOT/'output/standard-export-assessment-20261125'
DATA=Path('D:/OpenDRIVE-Atlas/data')

def main():
 partial=Path(str(DESTINATION)+'.partial')
 if DESTINATION.exists() or partial.exists():raise ValueError('A new destination is required; existing archives are retained')
 if shutil.disk_usage(DESTINATION.parent).free<SOURCE.stat().st_size*2+300_000_000:raise ValueError('Insufficient free space')
 STAGE.mkdir(exist_ok=False);source_hash=helpers.file_sha(SOURCE);local=threading.local();processes=[];process_lock=threading.Lock()
 def worker():
  if not hasattr(local,'process'):
   p=subprocess.Popen(['node',str(ROOT/'scripts/assess-exported-scene.mjs'),'--data-dir',str(DATA)],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,encoding='utf8',cwd=ROOT,creationflags=subprocess.CREATE_NO_WINDOW if os.name=='nt' else 0)
   with process_lock:processes.append(p)
   local.process=p
  return local.process
 try:
  # Raw compressed copying must not seek the file handle used by parallel ZipFile readers.
  with zipfile.ZipFile(SOURCE) as source,zipfile.ZipFile(SOURCE) as copy_source,zipfile.ZipFile(partial,'x',zipfile.ZIP_DEFLATED,compresslevel=6) as target:
   names=source.namelist();name_set=set(names);assert len(names)==len(name_set)
   assert all(n.startswith('标准场景集/') and helpers.resolve('root',n)==n.rstrip('/') for n in names)
   manifest=json.loads(source.read('标准场景集/导出清单.json'));tag_index=json.loads(source.read('标准场景集/scene-tag-index.json'));indexed={s['id']:s for s in tag_index['scenes']};assert len(indexed)==len(manifest['scenes']);seen=set();rows=[];counts={k:collections.Counter() for k in ['representativeness','danger','edge']};allocations=collections.Counter();bindings=collections.Counter();replaced={'标准场景集/scene-tag-index.json'}
   def assess(scene):
    old_path=scene['folder']+'/scenario-tags.json';raw=source.read(old_path);old=json.loads(raw);assert sha(raw)==indexed[scene['id']]['tag_sha256'];assert old['scenario']['id']==scene['id'] and old['scenario']['template_id']==scene['templateId'] and old['scenario']['kind']==scene['kind'];assert 'assessment' not in old
    p=worker();p.stdin.write(dump({'scene':scene,'label':old})+'\n');p.stdin.flush();result=json.loads(p.stdout.readline())
    if 'error' in result:raise ValueError(result['error'])
    assessment=result['assessment'];new={**old,'assessment':assessment};return scene,raw,dump(new).encode('utf8'),dump(assessment).encode('utf8'),assessment
   with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
    for i,(scene,original_tag,new_tag,assessment_bytes,assessment) in enumerate(pool.map(assess,manifest['scenes'],buffersize=16)):
     assert scene['id'] not in seen;seen.add(scene['id']);folder=scene['folder'];tag_path=folder+'/scenario-tags.json';assessment_path=folder+'/scenario-assessment.json';backup_path=folder+'/scenario-tags.original.json';assert assessment_path not in name_set and backup_path not in name_set
     target.writestr(tag_path,new_tag);target.writestr(assessment_path,assessment_bytes);backup=copy.copy(source.getinfo(tag_path));backup.filename=backup_path;helpers.copy_compressed(target,copy_source,backup);replaced.add(tag_path)
     indexed[scene['id']]['tag_sha256']=sha(new_tag)
     row={'id':scene['id'],'templateId':scene['templateId'],'kind':scene['kind'],'version':scene['version'],'folder':folder,'tag_file':tag_path,'tag_sha256':sha(new_tag),'assessment_file':assessment_path,'assessment_sha256':sha(assessment_bytes),'original_tag_file':backup_path,'original_tag_sha256':sha(original_tag),'files':assessment['artifact_binding']['package_files'],'evidence_binding':assessment['evidence_binding']};rows.append(row)
     for key,value in assessment['evaluation']['traits'].items():
      counts[key]['scored' if value['score'] is not None else 'unknown']+=1
      if value['score'] is not None and value['score']>=80:counts[key]['high']+=1
     allocations[assessment['allocation']['recommendation']]+=1;bindings[assessment['evidence_binding']['status']]+=1
     if (i+1)%500==0:print(dump({'assessed':i+1,'total':len(manifest['scenes']),'bindings':dict(bindings)}),flush=True)
   for original in source.infolist():
    if original.filename not in replaced:helpers.copy_compressed(target,copy_source,original)
   backup_index=copy.copy(source.getinfo('标准场景集/scene-tag-index.json'));backup_index.filename='标准场景集/scene-tag-index.original.json';helpers.copy_compressed(target,copy_source,backup_index)
   tag_index['assessment_augmentation']={'policyVersion':'scenario-test-assessment-engineering-v1','index':'scene-assessment-index.json','guide':'scene-assessment-guide.zh-CN.md','source_archive_sha256':source_hash};target.writestr('标准场景集/scene-tag-index.json',dump(tag_index).encode('utf8'))
   index={'source_archive':str(SOURCE),'source_sha256':source_hash,'output_archive':str(DESTINATION),'policyVersion':'scenario-test-assessment-engineering-v1','scene_count':len(rows),'template_count':len(manifest['templates']),'traits':{k:dict(v) for k,v in counts.items()},'recommendations':dict(allocations),'evidenceBindings':dict(bindings),'scenes':rows}
   target.writestr('标准场景集/scene-assessment-index.json',dump(index).encode('utf8'));target.writestr('标准场景集/scene-assessment-guide.zh-CN.md',(ROOT/'docs/standard-export-assessment-guide-20261125.md').read_bytes())
  if helpers.file_sha(SOURCE)!=source_hash:raise ValueError('Source archive changed')
  (STAGE/'build.json').write_text(dump(index),encoding='utf8');os.rename(partial,DESTINATION);print(dump({'built':str(DESTINATION),'scenes':len(rows),'evidenceBindings':dict(bindings),'traits':index['traits']}),flush=True)
 finally:
  for p in processes:
   if p.stdin and not p.stdin.closed:p.stdin.close()
   try:p.wait(timeout=15)
   except subprocess.TimeoutExpired:p.terminate();p.wait(timeout=15)
   for stream in [p.stdin,p.stdout,p.stderr]:
    if stream and not stream.closed:stream.close()

if __name__=='__main__':main()
