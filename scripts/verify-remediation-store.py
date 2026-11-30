import gzip,hashlib,json,math,sqlite3
from pathlib import Path

root=Path('output/scenario-remediation-20261128')
data=Path('D:/OpenDRIVE-Atlas/data')
source=sqlite3.connect(f'file:{data.as_posix()}/atlas.sqlite?mode=ro',uri=True)
derived=sqlite3.connect('file:output/scenario-assessment-20261125/scene-assessments.sqlite?mode=ro',uri=True)
published=json.loads(Path('output/scenario-tagging-20261124/published-index.json').read_text(encoding='utf8'))
refs={r['id']:r for r in published['cases']}
base=Path('src/web/assets/scenario-assessments')
manifest=json.loads((base/'manifest.json').read_text(encoding='utf8'))
errors=[];counts={'total':0,'active':0,'deleted':0};allocations={}
for identifier,version,raw in source.execute("SELECT id,version,payload FROM library_records WHERE bucket='assets'"):
    try:
        asset=json.loads(raw);record=derived.execute('SELECT payload FROM assessments WHERE id=?',(identifier,)).fetchone();assert record,'Missing assessment'
        assessment=json.loads(record[0]);binding=assessment['binding'];assert binding['recordVersion']==version and binding['archiveVersion']==asset['archiveVersion']
        context=source.execute("SELECT version,payload FROM library_records WHERE bucket='contexts' AND id=?",(asset['contextId'],)).fetchone()
        assert binding['contextVersion']==context[0] and binding['contextHash']==hashlib.sha256(context[1].encode()).hexdigest()
        assert assessment['deleted']==bool(asset.get('deletedAt')) and assessment['existingKind']==asset['entry'].get('kind')
        digest=hashlib.sha256(identifier.encode()).hexdigest();pointer=manifest['files'].get(digest)
        filename=pointer['file'] if pointer else digest+'.json.gz';assert json.loads(gzip.decompress((base/filename).read_bytes()))==assessment
        ref=refs[identifier];assert ref['version']==version and ref['archiveVersion']==asset['archiveVersion'];assert binding['labelSha256']==ref['sha256']
        label_bytes=(Path('src/web/assets/scenario-labels')/ref['file']).read_bytes();assert hashlib.sha256(label_bytes).hexdigest()==ref['sha256'];label=json.loads(gzip.decompress(label_bytes));assert label['scenario']['id']==identifier and label['taxonomy']['definition_count']==825
        dimensions=asset['entry'].get('provenance',{}).get('distributions',asset['entry'].get('analysisConfig',{}).get('dimensions',[]));values=asset['entry'].get('values',{});distances=[];valid=True
        for d in dimensions:
            if isinstance(d.get('min'),(int,float)) and isinstance(d.get('max'),(int,float)) and d['max']>d['min']:
                x=values.get(d['id']);valid=valid and isinstance(x,(int,float)) and not isinstance(x,bool) and d['min']<=x<=d['max']
                if valid:distances.append(min(x-d['min'],d['max']-x)/(d['max']-d['min']))
        expected={'representativeness':200*sum(distances)/len(distances) if distances and valid else None,'edge':100*max(max(0,1-d/.05) for d in distances) if distances and valid else None}
        for key,value in expected.items():
            actual=assessment['evaluation']['traits'][key]['score'];assert (actual is None)==(value is None)
            if value is not None:assert abs(actual-value)<.011,(key,actual,value)
        for metric in assessment['evaluation']['traits'].values():assert metric['score'] is None or 0<=metric['score']<=100
        allocation=assessment['allocation'];assert allocation['status']=='generic_advisory_unverified' and not allocation['simulationEligible'] and not allocation['physicalEligible']
        counts['total']+=1;counts['deleted' if asset.get('deletedAt') else 'active']+=1;allocations[allocation['recommendation']]=allocations.get(allocation['recommendation'],0)+1
    except Exception as error:errors.append({'id':identifier,'error':str(error)})
    if (counts['total']+len(errors))%2000==0:print(json.dumps({'checked':counts['total'],'errors':len(errors)}),flush=True)
plans=[root,Path('D:/Atlas-runtime/scenario-remediation-20261128-unexecuted'),Path('D:/Atlas-runtime/scenario-remediation-20261128-precision')];new_records=[]
def verify_refs(value,staged):
    if isinstance(value,dict):
        if '$atlas' in value and isinstance(value.get('hash'),str):
            content=(data/'blobs'/value['hash']).read_bytes();assert hashlib.sha256(content).hexdigest()==value['hash'] and len(content)==value['size']
        for item in value.values():verify_refs(item,staged)
    elif isinstance(value,list):
        for item in value:verify_refs(item,staged)
for folder in plans:
    if not (folder/'publication.json').exists():continue
    plan=json.loads((folder/'publication-plan.json').read_text(encoding='utf8'))
    replay_proof={r['id']:r for r in json.loads((folder/'zip-native-validation.json').read_text(encoding='utf8'))['results']}
    for item in plan['records']:
        staged=json.loads((folder/item['file']).read_text(encoding='utf8'));actual=source.execute("SELECT payload FROM library_records WHERE bucket='assets' AND id=?",(item['id'],)).fetchone();assert actual and json.loads(actual[0])==staged;verify_refs(staged,folder)
        packet=staged['packet'];assert packet['format']=='gzip';frames=json.loads(gzip.decompress((folder/'staged/blobs'/packet['blob']['hash']).read_bytes()))['frames'];assert replay_proof[item['id']]['checkedFrames']>=len(frames)-2,'Incomplete matching-frame coverage'
        new_records.append(item['id'])
result={'passed':not errors and counts['total']==len(refs),'counts':counts,'newRecordsExactMatch':len(new_records),'assessmentVersionAliases':len(manifest['files']),'allocations':allocations,'errors':errors}
(root/'store-validation.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf8');print(json.dumps(result,ensure_ascii=False));assert result['passed']
