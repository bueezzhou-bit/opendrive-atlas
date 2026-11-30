import collections,copy,gzip,hashlib,importlib.util,json,math,posixpath,re,sqlite3,zipfile
from pathlib import Path

spec=importlib.util.spec_from_file_location('export_helpers',Path(__file__).with_name('augment-standard-export.py'));h=importlib.util.module_from_spec(spec);spec.loader.exec_module(h)
STAGE=h.REPO/'output/standard-export-assessment-20261125'
def verify_links(path,data,files,all_bytes):
 reduced=re.sub(rb'<(?:\w+:)?Polyline\b[^>]*>[\s\S]*?</(?:\w+:)?Polyline>',b'<Polyline/>',data)
 root=h.xml_tree(reduced);assert h.local(root.tag)=='OpenSCENARIO';parameters={n.get('name'):n.get('value','') for n in root.iter() if h.local(n.tag)=='ParameterDeclaration'}
 def value(text):
  for _ in range(12):
   if not text.startswith('$') or text[1:] not in parameters:return text
   text=parameters[text[1:]]
  raise ValueError('Cyclic parameter')
 directories=[value(n.get('path','')) for n in root.iter() if h.local(n.tag)=='Directory'];bindings=[]
 for n in root.iter():
  kind=h.local(n.tag)
  if kind=='LogicFile':
   target=h.resolve(path,value(n.get('filepath','')));assert target in files;assert h.local(h.xml_tree(all_bytes[target]).tag)=='OpenDRIVE';bindings.append(target)
  elif kind=='CatalogReference':
   catalog=value(n.get('catalogName',''));entry=value(n.get('entryName',''));candidates=[h.resolve(path,d+'/'+catalog+'.xosc') for d in directories];assert any(p in files and any(h.local(c.tag)=='Catalog' and c.get('name')==catalog and any(e.get('name')==entry for e in c) for c in h.xml_tree(all_bytes[p]).iter()) for p in candidates)
  elif 'filepath' in n.attrib:assert h.resolve(path,value(n.get('filepath'))) in files
 for d in directories:
  prefix=h.resolve(path,d+'/placeholder').rsplit('/',1)[0]+'/'
  assert any(p.startswith(prefix) for p in files)
 return bindings

def main():
 build=json.loads((STAGE/'build.json').read_text(encoding='utf8'));source_path=Path(build['source_archive']);output_path=Path(build['output_archive']);source=sqlite3.connect('file:D:/OpenDRIVE-Atlas/data/atlas.sqlite?mode=ro',uri=True);counts=collections.Counter();scores={k:collections.Counter() for k in ['representativeness','danger','edge']};allocation=collections.Counter();unknown=[]
 with zipfile.ZipFile(source_path) as original,zipfile.ZipFile(output_path) as updated:
  assert updated.testzip() is None;old_names=original.namelist();new_names=updated.namelist();assert len(new_names)==len(set(new_names));assert set(old_names)<=set(new_names);assert h.file_sha(source_path)==build['source_sha256']
  assert json.loads(updated.read('标准场景集/scene-assessment-index.json'))==build
  manifest=json.loads(updated.read('标准场景集/导出清单.json'));assert len(manifest['scenes'])==build['scene_count'];rows={r['id']:r for r in build['scenes']};assert len(rows)==len(manifest['scenes'])
  changed={s['folder']+'/scenario-tags.json' for s in manifest['scenes']}|{'标准场景集/scene-tag-index.json'}
  for name in old_names:
   backup=name.replace('/scenario-tags.json','/scenario-tags.original.json') if name.endswith('/scenario-tags.json') else '标准场景集/scene-tag-index.original.json' if name=='标准场景集/scene-tag-index.json' else name
   assert h.sha(original.read(name))==h.sha(updated.read(backup)),name;counts['originalEntriesPreservedIncludingBackups']+=1
  old_index=json.loads(original.read('标准场景集/scene-tag-index.json'));new_index=json.loads(updated.read('标准场景集/scene-tag-index.json'));old_index_rows={r['id']:r for r in old_index['scenes']};new_index_rows={r['id']:r for r in new_index['scenes']};assert set(old_index_rows)==set(new_index_rows)==set(rows)
  expected_added={'标准场景集/scene-assessment-index.json','标准场景集/scene-assessment-guide.zh-CN.md','标准场景集/scene-tag-index.original.json'}
  for i,scene in enumerate(manifest['scenes']):
   r=rows[scene['id']];assert r['folder']==scene['folder'] and r['version']==scene['version'] and r['templateId']==scene['templateId'] and r['kind']==scene['kind']
   assessment_bytes=updated.read(r['assessment_file']);tag_bytes=updated.read(r['tag_file']);assert h.sha(assessment_bytes)==r['assessment_sha256'] and h.sha(tag_bytes)==r['tag_sha256'];a=json.loads(assessment_bytes);tag=json.loads(tag_bytes);before=json.loads(original.read(r['tag_file']));assert tag.pop('assessment')==a;assert tag==before
   assert a['id']==scene['id'] and a['templateId']==scene['templateId'] and a['existingKind']==scene['kind'];assert a['export_snapshot']==scene['version'];assert a['policyVersion']=='scenario-test-assessment-engineering-v1';assert a['evidence_binding']==r['evidence_binding'];assert a['artifact_binding']['package_files']==before['resources']['package_files']==r['files']
   files={scene['folder']+'/'+f['path'] for f in r['files']};payloads={p:updated.read(p) for p in files}
   for f in r['files']:assert h.sha(payloads[scene['folder']+'/'+f['path']])==f['sha256']
   main=scene['folder']+'/scenario.xosc';maps=verify_links(main,payloads[main],files,payloads);assert len(maps)==1
   assert h.sha(payloads[main].decode('utf-8-sig').encode())==before['resources']['source_xosc_sha256'];assert h.sha(payloads[maps[0]].decode('utf-8-sig').encode())==before['resources']['map_sha256'];counts['mapBindings']+=1
   for path in files:
    if '/catalogs/' in path:
     catalogs=[n for n in h.xml_tree(payloads[path]).iter() if h.local(n.tag)=='Catalog'];assert len(catalogs)==1 and catalogs[0].get('name')==Path(path).stem and list(catalogs[0]);counts['catalogFiles']+=1
   binding=a['evidence_binding'];assert binding['status']=='exact_match';assert binding['expectedRecordVersion']==binding['recordVersion']==scene['version'];assert binding['replayTextSha256']==before['resources']['source_xosc_sha256'];assert binding['mapSha256']==h.sha(payloads[maps[0]]);assert all(binding[k] for k in ['mapMatch','xmlMatch','valuesMatch','sameIdentity']);counts['exactEvidenceBindings']+=1
   record=source.execute("SELECT version,payload FROM library_records WHERE bucket='assets' AND id=?",(scene['id'],)).fetchone();assert record and record[0]==scene['version'];asset=json.loads(record[1]);entry=asset['entry'];assert asset['templateId']==scene['templateId'] and asset['kind']==scene['kind'];values=entry.get('values',{});distances=[];valid=True
   for d in entry.get('provenance',{}).get('distributions',entry.get('analysisConfig',{}).get('dimensions',[])):
    if isinstance(d.get('min'),(int,float)) and isinstance(d.get('max'),(int,float)) and d['max']>d['min']:
     v=values.get(d['id']);valid=valid and isinstance(v,(int,float)) and not isinstance(v,bool) and d['min']<=v<=d['max']
     if valid:distances.append(min(v-d['min'],d['max']-v)/(d['max']-d['min']))
   expected_r=200*sum(distances)/len(distances) if distances and valid else None;expected_e=100*max(max(0,1-v/.05) for v in distances) if distances and valid else None
   for key,expected in [('representativeness',expected_r),('edge',expected_e)]:
    got=a['evaluation']['traits'][key]['score'];assert (got is None)==(expected is None)
    if expected is not None:assert abs(got-expected)<.011
   for key,v in a['evaluation']['traits'].items():
    scores[key]['scored' if v['score'] is not None else 'unknown']+=1
    if v['score'] is not None:assert math.isfinite(v['score']) and 0<=v['score']<=100;scores[key]['high']+=v['score']>=80
    else:unknown.append({'id':scene['id'],'metric':key,'reason':v['reason']})
   advice=a['allocation'];assert advice['status']=='generic_advisory_unverified' and advice['capabilityStatus']=='unverified';assert advice['simulationEligible'] is False and advice['physicalEligible'] is False;allocation[advice['recommendation']]+=1
   assert new_index_rows[scene['id']]['tag_sha256']==r['tag_sha256'];restored=copy.deepcopy(new_index_rows[scene['id']]);restored['tag_sha256']=old_index_rows[scene['id']]['tag_sha256'];assert restored==old_index_rows[scene['id']]
   expected_added|={r['assessment_file'],r['original_tag_file']};assert h.sha(updated.read(r['original_tag_file']))==r['original_tag_sha256'];counts['scenes']+=1
   if (i+1)%500==0:print(h.dump({'verified':i+1,'total':len(manifest['scenes'])}),flush=True)
  assert set(new_names)-set(old_names)==expected_added
  normalized=copy.deepcopy(new_index);normalized.pop('assessment_augmentation');normalized['scenes']=old_index['scenes'];assert normalized==old_index
  report={'passed':counts['scenes']==9860,'source':str(source_path),'output':str(output_path),'sourceSha256':h.file_sha(source_path),'outputSha256':h.file_sha(output_path),'templates':len(manifest['templates']),**dict(counts),'traits':{k:dict(v) for k,v in scores.items()},'recommendations':dict(allocation),'unknownEvidence':unknown,'crcPassed':True,'originalScenePayloadsByteIdentical':True,'originalTagsBackedUpByteIdentical':True,'originalIndexBackedUpByteIdentical':True,'originalHierarchyPreserved':True,'freshSimulationPerformed':False,'uncompressedBytes':sum(i.file_size for i in updated.infolist()),'outputBytes':output_path.stat().st_size,'zipEntries':len(new_names)}
  (STAGE/'verification.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf8');print(h.dump(report),flush=True)
 source.close()

if __name__=='__main__':main()
