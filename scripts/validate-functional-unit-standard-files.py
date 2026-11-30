import hashlib,json,sys
from pathlib import Path
from lxml import etree
sys.path.insert(0,'D:/Atlas-runtime/road-rule-fill-20261123/qa-lib')
import xmlschema
ROOT=Path('D:/Atlas-runtime/functional-standards-20261123');BASE=Path('src/web/assets/scenario-library')
load=lambda p:json.loads(p.read_text(encoding='utf-8'))
schemas={n:etree.XMLSchema(etree.parse(p)) for n,p in [(3,'D:/Atlas-runtime/rule-remaining77-20261112/schemas/OpenSCENARIOv1.3.xsd'),(4,'D:/Atlas-runtime/road-rules-20261123/schemas/OpenSCENARIOv1.4.xsd')]}
mapschema=xmlschema.XMLSchema11('D:/Atlas-runtime/rule-remaining77-20261112/schemas/OpenDRIVE_Core.xsd')
items=load(ROOT/'execution-manifest.json')+load(ROOT/'cases/execution-manifest.json');maps=set();catalogs=set();errors=[]
for item in items:
 try:
  scene=BASE/item['scenario'];data=scene.read_bytes();assert hashlib.sha256(data).hexdigest()==item['sceneSha256'];doc=etree.fromstring(data);schemas[int(doc.find('FileHeader').get('revMinor'))].assertValid(doc)
  for logic in doc.findall('.//LogicFile'):assert (scene.parent/logic.get('filepath')).resolve()==(BASE/item['map']).resolve()
  entries={}
  for path in item['catalogs']:
   c=etree.parse(str(BASE/path));cat=c.find('Catalog');entries[cat.get('name')]={e.get('name') for e in cat}
   if path not in catalogs:schemas[int(c.find('FileHeader').get('revMinor'))].assertValid(c);catalogs.add(path)
   assert any((scene.parent/d.get('path')).resolve()==(BASE/path).parent.resolve() for d in doc.findall('.//CatalogLocations//Directory'))
  for ref in doc.findall('.//CatalogReference'):assert ref.get('entryName') in entries.get(ref.get('catalogName'),set())
  assert hashlib.sha256((BASE/item['map']).read_bytes()).hexdigest()==item['mapSha256']
  if item['map'] not in maps:mapschema.validate(str(BASE/item['map']));maps.add(item['map'])
 except Exception as e:errors.append({'id':item['id'],'error':str(e)[:2000]})
sources=load(ROOT/'sources.json');source_checks=[]
for s in sources:
 source_checks.append({'path':s['path'],'unchanged':hashlib.sha256(Path(s['path']).read_bytes()).hexdigest()==s['sha256']})
result={'passed':not errors and all(s['unchanged'] for s in source_checks),'manifestSha256':hashlib.sha256((ROOT/'cases/execution-manifest.json').read_bytes()).hexdigest(),'sourceManifestSha256':hashlib.sha256((ROOT/'execution-manifest.json').read_bytes()).hexdigest(),'scenarios':len(items),'maps':len(maps),'catalogs':len(catalogs),'errors':errors,'originalDocuments':source_checks,'mapValidation':'OpenDRIVE 1.8 XSD 1.1 including assertions'}
(ROOT/'file-validation.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8');print(json.dumps({**result,'errors':errors[:3]},ensure_ascii=False));assert result['passed']
