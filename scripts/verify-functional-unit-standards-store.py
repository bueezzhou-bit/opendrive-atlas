import hashlib,json,sqlite3
from pathlib import Path
from lxml import etree
ROOT=Path('D:/Atlas-runtime/functional-standards-20261123');DATA=Path('D:/OpenDRIVE-Atlas/data');BASE=Path('src/web/assets/scenario-library')
load=lambda p:json.loads(p.read_text(encoding='utf-8'))
db=sqlite3.connect('file:'+str(DATA/'atlas.sqlite')+'?mode=ro',uri=True)
baseline=load(ROOT/'preservation-before.json');preservation={}
for table,rows in baseline.items():
 actual={tuple(r[:2]):hashlib.sha256(json.dumps(r,ensure_ascii=False,separators=(',',':')).encode()).hexdigest() for r in db.execute('select * from '+table)}
 changed=[r[:2] for r in rows if actual.get(tuple(r[:2]))!=r[2]];observations=[k for k in changed if table=='library_records' and k==['settings','timeline-observations-v1'] and tuple(k) in actual];preservation[table]={'before':len(rows),'changedOrMissing':changed,'observationalUpdatesRetained':observations,'protectedRecordsChanged':[k for k in changed if k not in observations]}
schemas={3:etree.XMLSchema(etree.parse('D:/Atlas-runtime/rule-remaining77-20261112/schemas/OpenSCENARIOv1.3.xsd')),4:etree.XMLSchema(etree.parse('D:/Atlas-runtime/road-rules-20261123/schemas/OpenSCENARIOv1.4.xsd'))}
manifest={i['id']:i for i in load(ROOT/'cases/execution-manifest.json')};errors=[];models={};versions={}
def text(value):
 if isinstance(value,str):return value.encode('utf-8')
 ref=value['data'];data=(DATA/'blobs'/ref['hash']).read_bytes();assert hashlib.sha256(data).hexdigest()==ref['hash'];return data
records=db.execute("select id,payload from library_records where bucket='assets' and id like 'unit-standards-case-20261123-%'").fetchall()
for identifier,payload in records:
 record=json.loads(payload);proof=record['standardExecution'];item=manifest[proof['id']];entry=record['entry']
 assert proof['passed'] and proof['repeatable'] and len(proof['attempts'])==3 and proof['sceneSha256']==item['sceneSha256'] and proof['mapSha256']==item['mapSha256']
 assert record['classificationEvidence']['accepted'] and record['kind']==item['kind'];assert record['classificationEvidence']['sceneSha256']==item['sceneSha256'];assert hashlib.sha256(text(entry['xml'])).hexdigest()==item['sceneSha256'];assert entry['admission']['accepted'] and not entry['provenance']['sutEvaluated']
 context=json.loads(db.execute("select payload from library_records where bucket='contexts' and id=?",(record['contextId'],)).fetchone()[0]);assert context['sourceMap']['hash']==item['mapSha256'] and context['targetMap']['hash']==item['mapSha256']
 models[entry.get('exportModel','unknown')]=models.get(entry.get('exportModel','unknown'),0)+1
 try:
  doc=etree.fromstring(text(entry['adaptedXml']));minor=int(doc.find('FileHeader').get('revMinor'));schemas[minor].assertValid(doc);versions[minor]=versions.get(minor,0)+1
 except Exception as e:errors.append({'id':identifier,'error':str(e)[:1500]})
result={'archives':len(records),'expected':2500,'schemaErrors':errors,'exportModels':models,'declaredMinorVersions':versions,'existingData':preservation,'passed':len(records)==2500 and not errors and all(not v['protectedRecordsChanged'] for v in preservation.values())}
(ROOT/'store-validation.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8');print(json.dumps({**result,'schemaErrors':errors[:3]},ensure_ascii=False));assert result['passed']
