import json,hashlib
from pathlib import Path
from lxml import etree
R=Path('output/functional-audit-20261124');B=Path('src/web/assets/scenario-library');schemas={3:etree.XMLSchema(etree.parse('D:/Atlas-runtime/rule-remaining77-20261112/schemas/OpenSCENARIOv1.3.xsd')),4:etree.XMLSchema(etree.parse('D:/Atlas-runtime/road-rules-20261123/schemas/OpenSCENARIOv1.4.xsd'))}
errors=[];checked=0
for manifest in [R/'execution-manifest.json',R/'cases/execution-manifest.json']:
 for i in json.loads(manifest.read_text()):
  try:
   scene=B/i['scenario'];raw=scene.read_bytes();assert hashlib.sha256(raw).hexdigest()==i['sceneSha256'];assert hashlib.sha256((B/i['map']).read_bytes()).hexdigest()==i['mapSha256']
   doc=etree.fromstring(raw,etree.XMLParser(resolve_entities=False,no_network=True));schemas[int(doc.find('FileHeader').get('revMinor'))].assertValid(doc)
   for n in doc.findall('.//LogicFile'):
    assert (scene.parent/n.get('filepath')).resolve()==(B/i['map']).resolve()
   for n in doc.findall('.//CatalogLocations//Directory'):assert (scene.parent/n.get('path')).is_dir()
   for c in i['catalogs']:
    catalog=etree.parse(str(B/c));schemas[int(catalog.find('FileHeader').get('revMinor'))].assertValid(catalog)
   mapdoc=etree.parse(str(B/i['map']));roadids={r.get('id') for r in mapdoc.findall('road')};assert roadids
   for n in doc.findall('.//LanePosition')+doc.findall('.//RoadPosition'):assert n.get('roadId') in roadids
   checked+=1
  except Exception as e:errors.append({'id':i['id'],'error':str(e)[:1200]})
result={'passed':not errors and checked==1174,'checked':checked,'errors':errors,'manifestSha256':hashlib.sha256((R/'cases/execution-manifest.json').read_bytes()).hexdigest(),'sourceManifestSha256':hashlib.sha256((R/'execution-manifest.json').read_bytes()).hexdigest(),'scope':'Declared XOSC/catalog XSD, map XML/road identifiers, source hashes and relative dependencies; original map geometry unchanged'}
(R/'file-validation.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8');print(json.dumps({**result,'errors':errors[:5]},ensure_ascii=False))
