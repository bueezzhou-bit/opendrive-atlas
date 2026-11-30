import hashlib,json,sqlite3
from pathlib import Path
from lxml import etree
ROOT=Path('D:/Atlas-runtime/road-rules-20261123')
BASE=Path('src/web/assets/scenario-library')
DATA=Path('D:/OpenDRIVE-Atlas/data')
def load(path):return json.loads(path.read_text(encoding='utf-8'))
def save(name,data):(ROOT/name).write_text(json.dumps(data,ensure_ascii=False,indent=2),encoding='utf-8')
schemas={3:Path('D:/Atlas-runtime/rule-remaining77-20261112/schemas/OpenSCENARIOv1.3.xsd'),4:ROOT/'schemas/OpenSCENARIOv1.4.xsd'}
validators={v:etree.XMLSchema(etree.parse(str(p))) for v,p in schemas.items()}
errors=[];versions={};models={}
def check(identifier,kind,xml):
 try:
  doc=etree.fromstring(xml);minor=int(doc.find('FileHeader').get('revMinor'));validators[4 if minor==4 else 3].assertValid(doc);versions[str(minor)]=versions.get(str(minor),0)+1
 except Exception as e:errors.append({'id':identifier,'type':kind,'error':str(e)[:1000]})
manifest=load(ROOT/'execution-manifest.json')
for item in manifest:
 data=(BASE/item['scenario']).read_bytes();assert hashlib.sha256(data).hexdigest()==item['sceneSha256'];check(item['id'],'source',data)
connection=sqlite3.connect('file:'+str(DATA/'atlas.sqlite')+'?mode=ro',uri=True)
def textblob(value):
 ref=value['data'];p=DATA/'blobs'/ref['hash'];data=p.read_bytes();assert hashlib.sha256(data).hexdigest()==ref['hash'];return data
archives=connection.execute("SELECT id,payload FROM library_records WHERE bucket='assets' AND id LIKE 'standard-20261123-%'").fetchall()
for identifier,payload in archives:
 record=json.loads(payload);entry=record['entry'];proof=record['standardExecution'];assert proof['passed'] and len(proof['attempts'])==3 and not entry['provenance']['sutEvaluated'] and not entry['admission']['accepted'];models[entry.get('exportModel','retained-timed-replay')]=models.get(entry.get('exportModel','retained-timed-replay'),0)+1;check(identifier,'archive',textblob(entry['adaptedXml']))
save('schema-verification.json',{'sourceCases':len(manifest),'archivedCases':len(archives),'exportModels':models,'declaredMinorVersions':versions,'schemaSha256':{str(v):hashlib.sha256(p.read_bytes()).hexdigest() for v,p in schemas.items()},'errors':errors,'passed':not errors})
baseline=sqlite3.connect('file:'+str(ROOT/'baseline/atlas-before.sqlite')+'?mode=ro',uri=True)
preservation={}
for table,keys in [('library_records',['bucket','id']),('project_versions',['project_id','version_id'])]:
 columns=[r[1] for r in connection.execute('pragma table_info('+table+')')];indices=[columns.index(k) for k in keys];old=baseline.execute('SELECT * FROM '+table).fetchall();changed=[]
 for row in old:
  key=tuple(row[i] for i in indices);actual=connection.execute('SELECT * FROM '+table+' WHERE '+' AND '.join(k+'=?' for k in keys),key).fetchone()
  if actual!=row:changed.append(key)
 preservation[table]={'before':len(old),'changedOrMissing':changed}
save('preservation.json',preservation)
print(json.dumps({'schemasPassed':not errors,'documents':len(manifest)+len(archives),'errors':errors[:2],'preservation':{k:{'before':v['before'],'changed':len(v['changedOrMissing'])} for k,v in preservation.items()}}))
assert not errors and len(archives)==580 and all(not v['changedOrMissing'] for v in preservation.values())
