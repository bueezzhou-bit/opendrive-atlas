import hashlib,json,sys
from pathlib import Path
from lxml import etree
ROOT=Path('D:/Atlas-runtime/road-rule-fill-20261123');BASE=Path('src/web/assets/scenario-library');sys.path.insert(0,str(ROOT/'qa-lib'))
import xmlschema
schema_root=Path('D:/Atlas-runtime/rule-remaining77-20261112/schemas')
road_schema=xmlschema.XMLSchema11(str(schema_root/'OpenDRIVE_Core.xsd'))
scene_schemas={3:etree.XMLSchema(etree.parse(str(schema_root/'OpenSCENARIOv1.3.xsd'))),4:etree.XMLSchema(etree.parse('D:/Atlas-runtime/road-rules-20261123/schemas/OpenSCENARIOv1.4.xsd'))}
items=json.loads((ROOT/'execution-manifest.json').read_text(encoding='utf-8'));errors=[];maps=set();catalogs=set()
for item in items:
 path=BASE/item['scenario'];data=path.read_bytes();assert hashlib.sha256(data).hexdigest()==item['sceneSha256']
 doc=etree.fromstring(data);minor=int(doc.find('FileHeader').get('revMinor'))
 try:scene_schemas[minor].assertValid(doc)
 except Exception as e:errors.append({'id':item['id'],'type':'XOSC','error':str(e)[:1500]})
 for logic in doc.findall('.//LogicFile'):assert (path.parent/logic.get('filepath')).resolve()==(BASE/item['map']).resolve()
 for directory in doc.findall('.//CatalogLocations//Directory'):assert (path.parent/directory.get('path')/'RuleActors.xosc').is_file()
 maps.add(item['map']);catalogs.update(item['catalogs'])
for path in sorted(maps):
 for error in road_schema.iter_errors(str(BASE/path)):
  errors.append({'file':path,'type':'XODR','path':error.path,'error':error.reason})
for path in sorted(catalogs):
 doc=etree.parse(str(BASE/path));minor=int(doc.find('FileHeader').get('revMinor'))
 try:scene_schemas[minor].assertValid(doc)
 except Exception as e:errors.append({'file':path,'type':'Catalog','error':str(e)[:1500]})
result={'sceneCases':len(items),'maps':len(maps),'catalogs':len(catalogs),'roadValidator':'xmlschema 4.2.0 XMLSchema11; assertions retained','errors':errors,'passed':not errors}
(ROOT/'file-validation.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8');print(json.dumps({**result,'errors':errors[:5]},ensure_ascii=False));assert not errors
