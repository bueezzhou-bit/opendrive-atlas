import json,zipfile,io,hashlib,posixpath,xml.etree.ElementTree as E
from pathlib import Path
root=Path('output/playwright/scenario-tagging-20261124');stage=Path('output/scenario-tagging-20261124');results=[]
def verify(z,name,tag_path='scenario-tags.json'):
 assert z.testzip() is None;files=set(z.namelist());assert {tag_path,'tag-dictionary.json','scene-tags.schema.json'}<=files;d=json.loads(z.read(tag_path));dictionary=json.loads(z.read('tag-dictionary.json'));assert len(dictionary['tags'])==825 and d['taxonomy']['source_sha256']==dictionary['source']['sha256'];assert d['standard_alignment']['iso_schema_conformance_claimed'] is False
 assert {t['source_row'] for t in d['tags']}|set(d['taxonomy_coverage']['unresolved_source_rows'])==set(range(5,830))
 assessment_path=posixpath.join(posixpath.dirname(tag_path),'scenario-assessment.json');assert assessment_path in files
 assessment=json.loads(z.read(assessment_path));assert assessment==d['assessment'];assert assessment['policyVersion']=='scenario-test-assessment-engineering-v1';assert assessment['allocation']['capabilityStatus']=='unverified';assert not assessment['allocation']['physicalEligible'];assert not assessment['allocation']['simulationEligible'];assert assessment['artifact_binding']['package_files']==d['resources']['package_files']
 for f in d['resources']['package_files']:assert hashlib.sha256(z.read(f['path'])).hexdigest()==f['sha256'],f['path']
 for tag in d['tags']:
  if tag['source_row'] in [810,823,824]:assert next(a for a in d['actors'] if a['id']==tag['scope']['actor_id'])['category'] in ['car','truck','bus','van','motorcycle','motorbike','bicycle','pedestrian','animal']
 for f in files:
  if f.endswith('.xosc'):
   xml=E.fromstring(z.read(f))
   for logic in xml.findall('.//LogicFile'):
    target=posixpath.normpath(posixpath.join(posixpath.dirname(f),logic.get('filepath')));assert target in files,(f,target)
   for directory in xml.findall('.//CatalogLocations//Directory'):
    prefix=posixpath.normpath(posixpath.join(posixpath.dirname(f),directory.get('path'))).rstrip('/')+'/';assert any(p.startswith(prefix) for p in files),(f,prefix)
 results.append({'package':name,'id':d['scenario']['id'],'kind':d['scenario']['kind'],'tagAssertions':len(d['tags']),'boundFiles':len(d['resources']['package_files']),'crc':True,'mapAndCatalogLinks':True,'tagHashes':True})
with zipfile.ZipFile(root/'single-scene.zip') as z:
 verify(z,'single-scene.zip');target=(stage/'download-roundtrip').resolve();target.mkdir(exist_ok=True)
 for name in z.namelist():
  destination=(target/name).resolve();assert destination.is_relative_to(target)
  if not name.endswith('/'):destination.parent.mkdir(exist_ok=True,parents=True);destination.write_bytes(z.read(name))
with zipfile.ZipFile(root/'two-scenes.zip') as outer:
 assert outer.testzip() is None;manifest=json.loads(outer.read('scene-list.json'));assert len(manifest['scenes'])==2
 for entry in manifest['scenes']:
  with zipfile.ZipFile(io.BytesIO(outer.read(entry['path']))) as z:verify(z,entry['path']);assert results[-1]['id']==entry['id']
for name in ['editor-scene.zip','hierarchical-replay.zip','generalization.zip']:
 with zipfile.ZipFile(root/name) as z:
  tag_files=[p for p in z.namelist() if p.endswith('scenario-tags.json')];assert len(tag_files)==1
  verify(z,name,tag_files[0])
  if name=='generalization.zip':assert json.loads(z.read(tag_files[0]))['scenario']['execution_verified'] is True
(stage/'download-validation.json').write_text(json.dumps({'passed':True,'packages':len(results),'results':results},indent=2));print(json.dumps({'passed':True,'packages':len(results)}))
