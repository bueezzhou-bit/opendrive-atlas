import collections,gzip,hashlib,json,math,sqlite3
from pathlib import Path
from lxml import etree
ROOT=Path('output/functional-audit-20261124');DATA=Path('D:/OpenDRIVE-Atlas/data')
items=json.loads((ROOT/'records.json').read_text(encoding='utf-8'));selected={i['id']:i for i in items if not i['templateId'].startswith('unit-standard-20261123-')}
db=sqlite3.connect('file:'+str(DATA/'atlas.sqlite')+'?mode=ro',uri=True);schemas={3:etree.XMLSchema(etree.parse('D:/Atlas-runtime/rule-remaining77-20261112/schemas/OpenSCENARIOv1.3.xsd')),4:etree.XMLSchema(etree.parse('D:/Atlas-runtime/road-rules-20261123/schemas/OpenSCENARIOv1.4.xsd'))};verified=set();results=[];errors=[];warnings=[]
def blob(ref):
 p=DATA/'blobs'/ref['hash'];b=p.read_bytes()
 if ref['hash'] not in verified:assert hashlib.sha256(b).hexdigest()==ref['hash'];verified.add(ref['hash'])
 return b
def text(v):return v if isinstance(v,str) else blob(v['data']).decode('utf-8')
for identifier,version,packet,xml in db.execute("select id,version,json_extract(payload,'$.packet'),json_extract(payload,'$.entry.adaptedXml') from library_records where bucket='assets'"):
 if identifier not in selected:continue
 try:
  p=json.loads(packet);run=json.loads(gzip.decompress(blob(p['blob']))) if p.get('format')=='gzip' else json.loads(text(p['json']));assert run['ended'] and len(run['frames'])>2;entities={e['name']:e for e in run['entities']};previous=None;max_speed=0;max_step=0;hidden=set();proxy=set()
  for f in run['frames']:
   assert math.isfinite(f['time']) and (previous is None or f['time']>previous['time']);prior={s['name']:s for s in previous['states']} if previous else {}
   for s in f['states']:
    assert all(math.isfinite(v) for v in [*s['position'],s['heading'],s['speed']]);e=entities[s['name']]
    if e.get('referenceOnly'):continue
    speed=abs(s['speed']);other=prior.get(s['name']);step=math.dist(s['position'],other['position'])/(f['time']-previous['time']) if other else 0
    if e.get('category') not in ['car','van','truck','bus','motorcycle','motorbike','bicycle','pedestrian']:
     if max(speed,step)>60:proxy.add(e['name'])
     continue
    limit=15 if e.get('category')=='pedestrian' else 60
    if s['visible'] and (not other or other['visible']):assert max(speed,step)<=limit+1e-5,('visible-motion',e['name'],f['time'],speed,step)
    elif max(speed,step)>limit:hidden.add(e['name'])
    max_speed=max(max_speed,speed);max_step=max(max_step,step)
   previous=f
  raw=json.loads(xml) if xml.startswith('{') else xml;doc=etree.fromstring(text(raw).encode(),etree.XMLParser(resolve_entities=False,no_network=True));minor=int(doc.find('FileHeader').get('revMinor'));schemas[minor].assertValid(doc)
  results.append({'id':identifier,'version':version,'templateId':selected[identifier]['templateId'],'kind':selected[identifier]['kind'],'passed':True,'frames':len(run['frames']),'maximumPhysicalSpeedMps':max_speed,'maximumPhysicalStepMps':max_step})
  if hidden or proxy:warnings.append({'id':identifier,'hiddenMotion':sorted(hidden),'nonVehicleProxyMotion':sorted(proxy)})
 except Exception as e:errors.append({'id':identifier,'templateId':selected[identifier]['templateId'],'kind':selected[identifier]['kind'],'error':str(e)[:1800]})
 if (len(results)+len(errors))%200==0:print(json.dumps({'checked':len(results)+len(errors),'errors':len(errors),'warnings':len(warnings)}),flush=True)
out={'expected':len(selected),'checked':len(results)+len(errors),'passed':len(results)==len(selected),'valid':len(results),'errors':errors,'warnings':warnings,'rows':results,'scope':'Read-only retained native replay, blob integrity and declared XOSC schema; hidden/non-vehicle proxy motion reported separately'};(ROOT/'archive-runtime-audit.json').write_text(json.dumps(out,ensure_ascii=False,indent=2),encoding='utf-8');print(json.dumps({k:v for k,v in out.items() if k not in ['rows','warnings','errors']}),flush=True)
