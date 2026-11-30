import hashlib,json,sqlite3
from pathlib import Path

data=Path('D:/OpenDRIVE-Atlas/data')
db=sqlite3.connect(f'file:{data.as_posix()}/atlas.sqlite?mode=ro',uri=True)
before=json.loads(Path('output/scenario-remediation-20261128/preservation-before.json').read_text(encoding='utf8'))
current={json.dumps(row[:2],ensure_ascii=False):hashlib.sha256(json.dumps(row,ensure_ascii=False,separators=(',',':')).encode()).hexdigest() for row in db.execute('SELECT * FROM library_records')}
assert all(current.get(key)==value for key,value in before['library_records'].items())
versions={json.dumps(row[:2],ensure_ascii=False):hashlib.sha256(json.dumps(row,ensure_ascii=False,separators=(',',':')).encode()).hexdigest() for row in db.execute('SELECT * FROM project_versions')}
assert all(versions.get(key)==value for key,value in before['project_versions'].items())
latest=json.loads(Path('output/weather-refinement-20261130/data-before.json').read_text(encoding='utf8'))
assert all(current.get(key)==value for key,value in latest['library_records'].items())
assert all(versions.get(key)==value for key,value in latest['project_versions'].items())
new_assets=0;new_contexts=0;blobs={}
def refs(value):
    if isinstance(value,dict):
        if value.get('$atlas')=='blob':blobs[value['hash']]=value['size']
        for item in value.values():refs(item)
    elif isinstance(value,list):
        for item in value:refs(item)
for folder in [Path('output/scenario-remediation-20261128'),Path('D:/Atlas-runtime/scenario-remediation-20261128-unexecuted'),Path('D:/Atlas-runtime/scenario-remediation-20261128-precision')]:
    plan=json.loads((folder/'publication-plan.json').read_text(encoding='utf8'))
    for item in plan['records']:
        value=json.loads((folder/item['file']).read_text(encoding='utf8'));actual=db.execute("SELECT payload FROM library_records WHERE bucket='assets' AND id=?",(item['id'],)).fetchone();assert actual and json.loads(actual[0])==value;refs(value);new_assets+=1
    for item in json.loads((folder/'staged/context-records.json').read_text(encoding='utf8')):
        actual=db.execute("SELECT payload FROM library_records WHERE bucket='contexts' AND id=?",(item['id'],)).fetchone();assert actual and json.loads(actual[0])==item['value'];refs(item['value']);new_contexts+=1
for digest,size in blobs.items():
    content=(data/'blobs'/digest).read_bytes();assert len(content)==size and hashlib.sha256(content).hexdigest()==digest
assert len(current)==len(before['library_records'])+new_assets+new_contexts
result={'passed':True,'originalRowsUnchanged':len(before['library_records']),'projectVersionsUnchanged':len(latest['project_versions']),'projectVersionAdditionsSinceOriginalBaseline':len(versions)-len(before['project_versions']),'currentBaselineRowsUnchanged':len(latest['library_records']),'newArchivePayloadsUnchanged':new_assets,'newContextsUnchanged':new_contexts,'resourceHashesVerified':len(blobs),'currentRows':len(current)}
Path('output/weather-refinement-20261130/data-preservation.json').write_text(json.dumps(result,indent=2),encoding='utf8');print(json.dumps(result))
