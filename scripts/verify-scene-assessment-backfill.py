import gzip,hashlib,json,math,sqlite3
from pathlib import Path

root=Path('output/scenario-assessment-20261125');root.mkdir(exist_ok=True)
source=sqlite3.connect('file:D:/OpenDRIVE-Atlas/data/atlas.sqlite?mode=ro',uri=True)
derived=sqlite3.connect('file:output/scenario-assessment-20261125/scene-assessments.sqlite?mode=ro',uri=True)
base=Path('src/web/assets/scenario-assessments');errors=[];counts={'total':0,'active':0,'deleted':0};traits={k:{'scored':0,'high':0} for k in ['representativeness','danger','edge']};allocations={}
for identifier,version,raw in source.execute("SELECT id,version,payload FROM library_records WHERE bucket='assets' ORDER BY rowid"):
 try:
  asset=json.loads(raw);row=derived.execute('SELECT payload FROM assessments WHERE id=?',(identifier,)).fetchone();assert row
  assessment=json.loads(row[0]);assert assessment['id']==identifier and assessment['binding']['recordVersion']==version;assert assessment['binding']['archiveVersion']==asset.get('archiveVersion');assert assessment['existingKind']==asset['entry'].get('kind');assert assessment['deleted']==bool(asset.get('deletedAt'))
  file=base/(hashlib.sha256(identifier.encode()).hexdigest()+'.json.gz');assert json.loads(gzip.decompress(file.read_bytes()))==assessment
  entry=asset['entry'];dimensions=entry.get('provenance',{}).get('distributions',entry.get('analysisConfig',{}).get('dimensions',[]));values=entry.get('values',{});distances=[];valid=True
  for d in dimensions:
   if isinstance(d.get('min'),(int,float)) and isinstance(d.get('max'),(int,float)) and d['max']>d['min']:
    x=values.get(d['id']);valid=valid and isinstance(x,(int,float)) and not isinstance(x,bool) and d['min']<=x<=d['max']
    if valid:distances.append(min(x-d['min'],d['max']-x)/(d['max']-d['min']))
  expected_r=200*sum(distances)/len(distances) if distances and valid else None;expected_e=100*max(max(0,1-d/.05) for d in distances) if distances and valid else None
  for key,expected in [('representativeness',expected_r),('edge',expected_e)]:
   got=assessment['evaluation']['traits'][key]['score'];assert (got is None)==(expected is None)
   if expected is not None:assert abs(got-expected)<.011,(key,got,expected)
  allocation=assessment['allocation'];assert not allocation['simulationEligible'] and not allocation['physicalEligible'];assert allocation['capabilityStatus']=='unverified';assert allocation['status']=='generic_advisory_unverified'
  counts['total']+=1;counts['deleted' if asset.get('deletedAt') else 'active']+=1
  if not asset.get('deletedAt'):
   for key,value in assessment['evaluation']['traits'].items():
    if value['score'] is not None:assert 0<=value['score']<=100;traits[key]['scored']+=1;traits[key]['high']+=value['score']>=80
   allocations[allocation['recommendation']]=allocations.get(allocation['recommendation'],0)+1
 except Exception as e:errors.append({'id':identifier,'message':str(e)})
 if (counts['total']+len(errors))%1000==0:print(json.dumps({'checked':counts['total'],'errors':len(errors)}),flush=True)
before=json.loads(Path('output/scenario-test-assessment-20261124/summary.json').read_text(encoding='utf8'))['before'];preservation={}
for table in ['library_records','project_versions']:
 h=hashlib.sha256();cursor=source.execute('SELECT * FROM '+table+' ORDER BY rowid');columns=[v[0] for v in cursor.description];n=0
 for row in cursor:h.update(json.dumps(dict(zip(columns,row)),ensure_ascii=False,separators=(',',':')).encode());n+=1
 preservation[table]={'count':n,'sha256':h.hexdigest()};assert preservation[table]==before[table]
result={'passed':not errors and counts['total']==20765,'counts':counts,'activeTraits':traits,'activeRecommendations':allocations,'sourceDataUnchanged':preservation,'errors':errors};(root/'backfill-validation.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf8');print(json.dumps(result,ensure_ascii=False));assert result['passed']
