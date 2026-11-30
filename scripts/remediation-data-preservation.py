import hashlib,json,sqlite3,sys
from pathlib import Path
root=Path('output/scenario-remediation-20261128');root.mkdir(exist_ok=True)
db=sqlite3.connect('file:D:/OpenDRIVE-Atlas/data/atlas.sqlite?mode=ro',uri=True)
state={}
for table in ['library_records','project_versions']:
 state[table]={json.dumps(row[:2],ensure_ascii=False):hashlib.sha256(json.dumps(row,ensure_ascii=False,separators=(',',':')).encode()).hexdigest() for row in db.execute('SELECT * FROM '+table)}
state['sourceFiles']={p.as_posix():hashlib.sha256(p.read_bytes()).hexdigest() for p in Path('src/web/assets/scenario-library').rglob('*') if p.is_file()}
if sys.argv[1]=='before':
 target=root/'preservation-before.json'
 if target.exists():raise ValueError('Preserve existing baseline')
 target.write_text(json.dumps(state,ensure_ascii=False),encoding='utf8');print({k:len(v) for k,v in state.items()})
else:
 before=json.loads((root/'preservation-before.json').read_text(encoding='utf8'));result={'tables':{}}
 for category,rows in before.items():result['tables'][category]={'before':len(rows),'after':len(state[category]),'changedOrMissing':[k for k,v in rows.items() if state[category].get(k)!=v],'added':[k for k in state[category] if k not in rows]}
 result['passed']=all(not x['changedOrMissing'] for x in result['tables'].values());(root/'data-preservation.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf8');print(json.dumps({k:{q:len(v) if isinstance(v,list) else v for q,v in row.items()} for k,row in result['tables'].items()}));assert result['passed']
