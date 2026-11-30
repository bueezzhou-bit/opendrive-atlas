import gzip,json
from pathlib import Path
root=Path('output/scenario-deep-audit-20261128');base=Path('src/web/assets/scenario-labels')
manifest=json.loads((root/'label-enrichment.json').read_text(encoding='utf8'));errors=[];checked=0;corrected=0
for row in manifest['changed']:
 try:
  before=json.loads(gzip.decompress((base/row['old']).read_bytes()));after=json.loads(gzip.decompress((base/row['next']).read_bytes()))
  behavior=after['observations'].pop('behavior');declared=after['observations'].pop('declared_actions');old=before['observations'].pop('declared_actions')
  assert before==after,'Unexpected source tag/value change'
  assert set(old)<=set(declared),'Existing action lost'
  assert set(declared)=={t for c in behavior['commands'] for t in c['types']}
  assert all(c['trigger_verified'] is False for c in behavior['commands'])
  for motion in behavior['reference_motion']:assert motion['continuous_intervals']<=max(0,motion['samples']-1)
  corrected+=set(old)!=set(declared);checked+=1
 except Exception as e:errors.append({'id':row['id'],'error':str(e)})
result={'passed':not errors and checked==21410,'checked':checked,'expandedActionInventories':corrected,'originalTagAssertionsAndValuesUnchanged':not errors,'oldFilesRetained':True,'errors':errors}
(root/'behavior-enrichment-validation.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf8');print(json.dumps(result,ensure_ascii=False));assert result['passed']
