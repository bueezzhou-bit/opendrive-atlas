"""Read-only native archive, label evidence, XML and preservation audit."""
import collections,gzip,hashlib,json,math,sqlite3,xml.etree.ElementTree as E
from pathlib import Path
ROOT=Path('output/scenario-deep-audit-20261128'); DATA=Path('D:/OpenDRIVE-Atlas/data')
db=sqlite3.connect((DATA/'atlas.sqlite').as_uri()+'?mode=ro',uri=True)
def snapshot():
 result={}
 for table in ['library_records','project_versions']:
  h=hashlib.sha256();n=0
  for row in db.execute('SELECT * FROM '+table+' ORDER BY rowid'):
   h.update(json.dumps(row,ensure_ascii=False,separators=(',',':')).encode());n+=1
  result[table]={'count':n,'sha256':h.hexdigest()}
 return result
before=snapshot();(ROOT/'records-before.json').write_text(json.dumps(before),encoding='utf8')
def blob(ref):
 b=(DATA/'blobs'/ref['hash']).read_bytes()
 assert hashlib.sha256(b).hexdigest()==ref['hash'] and len(b)==ref['size']
 return b
def text(v):return v if isinstance(v,str) else blob(v['data']).decode('utf8')
manifest=json.loads(Path('output/scenario-tagging-20261124/published-index.json').read_text(encoding='utf8'))
labels={r['id']:r for r in manifest['cases']};errors=[];warnings=[];rows=[];actions=collections.Counter()
for identifier,version,raw in db.execute("SELECT id,version,payload FROM library_records WHERE bucket='assets'"):
 r=json.loads(raw)
 if r.get('deletedAt'):continue
 try:
  p=r['packet'];run=json.loads(gzip.decompress(blob(p['blob']))) if p.get('format')=='gzip' else json.loads(text(p['json']))
  assert run.get('ended') and len(run['frames'])>2
  xml=text(r['entry']['xml']);root=E.fromstring(xml);types=collections.Counter(n.tag for n in root.iter() if n.tag.endswith('Action'));actions.update(types)
  lr=labels[identifier];b=(Path('src/web/assets/scenario-labels')/lr['file']).read_bytes();assert hashlib.sha256(b).hexdigest()==lr['sha256'];label=json.loads(gzip.decompress(b));assert label['resources']['source_xosc_sha256']==hashlib.sha256(xml.encode()).hexdigest();assert lr['version']==version
  native=r.get('nativeSourcePacket');context=db.execute("SELECT payload FROM library_records WHERE bucket='contexts' AND id=?",(r['contextId'],)).fetchone();c=json.loads(context[0]);selected=native if native and c.get('sourceMap',{}).get('hash')==c.get('targetMap',{}).get('hash') else p
  evidence=run if selected is p else json.loads(gzip.decompress(blob(selected['blob']))) if selected.get('format')=='gzip' else json.loads(text(selected['json']))
  speeds=collections.defaultdict(list);previous=-math.inf;last={};teleports=set()
  for frame in evidence['frames']:
   assert math.isfinite(frame['time']) and frame['time']>previous
   for state in frame['states']:
    assert all(math.isfinite(v) for v in [*state['position'],state['heading'],state['speed']])
    if state.get('visible',True):
     speeds[state['name']].append(state['speed']);prior=last.get(state['name'])
     if prior and prior.get('visible',True) and math.dist(state['position'],prior['position'])/(frame['time']-previous)>65:teleports.add(state['name'])
    last[state['name']]=state
   previous=frame['time']
  for a in label['actors']:
   v=speeds.get(a['id'],[])
   if v:assert a['samples']==len(v) and abs(a['speed_mps']['min']-min(v))<1e-9 and abs(a['speed_mps']['max']-max(v))<1e-9,('speed-evidence',a['id'])
  declared=set(label['observations']['declared_actions']);actual={n for n in ['FollowTrajectoryAction','SpeedAction','LaneChangeAction'] if types[n]}
  if declared!=actual:warnings.append({'id':identifier,'type':'action_inventory_incomplete','declared':sorted(declared),'actual':sorted(actual)})
  if teleports:warnings.append({'id':identifier,'type':'visible_pose_step_over_65mps','actors':sorted(teleports)})
  rows.append({'id':identifier,'templateId':r.get('templateId'),'kind':r.get('kind'),'frames':len(evidence['frames']),'actions':dict(types),'nativeEvidence':True})
 except Exception as e:errors.append({'id':identifier,'error':str(e)})
 if (len(rows)+len(errors))%500==0:print(json.dumps({'checked':len(rows)+len(errors),'errors':len(errors),'warnings':len(warnings)}),flush=True)
after=snapshot();result={'checked':len(rows)+len(errors),'valid':len(rows),'errors':errors,'warnings':warnings,'actionTypes':dict(actions),'before':before,'after':after,'sourceRecordsUnchanged':before==after,'rows':rows}
(ROOT/'archive-audit.json').write_text(json.dumps(result,ensure_ascii=False),encoding='utf8');print(json.dumps({k:v for k,v in result.items() if k not in ['rows','warnings','errors']},ensure_ascii=False),flush=True)
