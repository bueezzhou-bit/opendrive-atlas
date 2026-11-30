import argparse, collections, gzip, importlib.util, json, posixpath, zipfile
from pathlib import Path
spec=importlib.util.spec_from_file_location('augment_standard_export',Path(__file__).with_name('augment-standard-export.py'));helpers=importlib.util.module_from_spec(spec);spec.loader.exec_module(helpers)
sha=helpers.sha;file_sha=helpers.file_sha;inspect_case=helpers.inspect_case;resolve=helpers.resolve

def main():
 parser=argparse.ArgumentParser();parser.add_argument('source');parser.add_argument('destination');parser.add_argument('--stage',required=True);args=parser.parse_args();stage=Path(args.stage);build=json.loads((stage/'build.json').read_text(encoding='utf-8'));index=json.loads((stage/'index.json').read_text(encoding='utf-8'));errors=[];counts=collections.Counter();map_cache=set()
 with zipfile.ZipFile(args.source) as original,zipfile.ZipFile(args.destination) as updated:
  old_names=original.namelist();new_names=updated.namelist();assert len(new_names)==len(set(new_names));assert set(old_names)<=set(new_names)
  assert file_sha(args.source)==build['source_sha256'];assert updated.testzip() is None
  for old in original.infolist():
   # Compare actual expanded bytes, not ZIP metadata or only CRC.
   assert sha(original.read(old.filename))==sha(updated.read(old.filename)),old.filename;counts['unchangedOriginalEntries']+=1
  manifest=json.loads(updated.read('标准场景集/导出清单.json'));assert len(index['scenes'])==len(manifest['scenes']);expected_ids={s['id'] for s in manifest['scenes']};assert expected_ids=={s['id'] for s in index['scenes']}
  assert json.loads(updated.read('标准场景集/scene-tag-index.json'))==index
  rows={s['id']:s for s in index['scenes']};templates={t['id']:t for t in manifest['templates']};dictionary=json.loads(updated.read('标准场景集/tag-dictionary.json'));definitions={t['source_row']:t for t in dictionary['tags']};assert len(definitions)==825
  grouped=collections.defaultdict(list);folders={s['folder'] for s in manifest['scenes']}
  for p in old_names:
   if p.endswith('/'):continue
   cursor=posixpath.dirname(p)
   while cursor not in folders and '/' in cursor:cursor=posixpath.dirname(cursor)
   if cursor in folders:grouped[cursor].append(p)
  assert updated.read('标准场景集/scene-tags.schema.json')==(helpers.REPO/'src/web/assets/scenario-labels/scene-tags.schema.json').read_bytes()
  assert updated.read('标准场景集/tag-dictionary.json')==(helpers.REPO/'src/web/assets/scenario-labels/tag-dictionary.json').read_bytes()
  guide=updated.read('标准场景集/scene-tag-guide.zh-CN.md').decode('utf-8');assert all('`'+t['key']+'`' in guide for t in dictionary['tags']);assert len(dictionary['units'])==41 and all(u['key'] in guide for u in dictionary['units'])
  expected_added={'标准场景集/'+p for p in ['tag-dictionary.json','scene-tags.schema.json','scene-tag-index.json','scene-tag-guide.zh-CN.md']}
  for ordinal,scene in enumerate(manifest['scenes']):
   row=rows[scene['id']];folder=scene['folder'];assert row['folder']==folder and row['kind']==scene['kind'] and row['templateId']==scene['templateId'];tag_path=folder+'/scenario-tags.json';expected_added.add(tag_path);content=updated.read(tag_path);assert sha(content)==row['tag_sha256'];doc=json.loads(content)
   assert doc['scenario']['id']==scene['id'] and doc['scenario']['kind']==scene['kind'] and doc['scenario']['template_id']==scene['templateId']
   assert doc['scenario']['execution_verified'] is False and doc['scenario']['representation']=='source_declaration';assert doc['scenario']['source_stamp']==scene['version']
   assert doc['taxonomy']['source_sha256']==dictionary['source']['sha256'];assert doc['standard_alignment']['iso_schema_conformance_claimed'] is False
   assert resolve(tag_path,doc['taxonomy']['dictionary_file'])=='标准场景集/tag-dictionary.json';assert resolve(tag_path,doc['resources']['schema_file'])=='标准场景集/scene-tags.schema.json'
   declared=set()
   for tag in doc['tags']:
    definition=definitions[tag['source_row']];assert tag['tag_id']==definition['id'] and tag['key']==definition['key'] and tag['path_zh']==definition['path_zh'] and tag['label_zh']==definition['label_zh'];assert tag['status']=='declared';declared.add(tag['source_row'])
   unresolved=set(doc['taxonomy_coverage']['unresolved_source_rows']);assert not declared&unresolved and declared|unresolved==set(definitions);assert len(declared)==doc['taxonomy_coverage']['asserted_definition_count']
   original_scene_files=grouped[folder]
   assert {f['path'] for f in doc['resources']['package_files']}=={posixpath.relpath(p,folder) for p in original_scene_files}
   for f in doc['resources']['package_files']:assert sha(updated.read(folder+'/'+f['path']))==f['sha256']
   xml,map_xml,actors,files,bindings=inspect_case(updated,scene,original_scene_files,map_cache);assert sha(xml.encode())==doc['resources']['source_xosc_sha256'];assert sha(map_xml.encode())==doc['resources']['map_sha256'];assert bindings==row['bindings'];assert actors==doc['observations']['exported_xosc_declarations']['actors'];assert files==row['files']
   assert json.loads(gzip.decompress((stage/'labels'/(str(ordinal).zfill(5)+'.json.gz')).read_bytes()))==doc
   counts['scenes']+=1;counts['xoscMapBindings']+=sum('xodr' in b for b in bindings);counts['catalogEntryBindings']+=sum('catalog' in b for b in bindings);counts['tagAssertions']+=len(doc['tags']);counts['tagFiles']+=1
   if (ordinal+1)%500==0:print(json.dumps({'verified':ordinal+1,'total':len(manifest['scenes'])}),flush=True)
  assert set(new_names)-set(old_names)==expected_added
  report={'passed':True,'source':args.source,'output':args.destination,'sourceSha256':file_sha(args.source),'outputSha256':file_sha(args.destination),'templates':len(templates),**dict(counts),'xodrFiles':sum(p.endswith('.xodr') for p in old_names),'mainXoscFiles':sum(p.endswith('/scenario.xosc') for p in old_names),'catalogFiles':sum('/catalogs/' in p and p.endswith('.xosc') for p in old_names),'kinds':dict(collections.Counter(s['kind'] for s in manifest['scenes'])),'sourcePayloadsByteIdentical':True,'originalHierarchyPreserved':True,'allMapAndCatalogReferencesResolved':True,'all825DefinitionRowsAccountedFor':True,'guideCorrespondences':825,'newExecutionPerformed':False,'sourceManifestByteIdentical':True,'crcPassed':True,'errors':errors}
  (stage/'verification.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8');print(json.dumps(report,ensure_ascii=False),flush=True)

if __name__=='__main__': main()
