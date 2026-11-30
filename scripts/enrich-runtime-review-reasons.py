import gzip,hashlib,json
from pathlib import Path

file=Path('src/web/assets/scenario-library/runtime-remediation-20261128/status.json')
document=json.loads(file.read_text(encoding='utf8'))
for identifier,review in document['records'].items():
    if review.get('replacementId') or review.get('status')!='incomplete':continue
    digest=hashlib.sha256(identifier.encode()).hexdigest()
    for root in [Path('output/scenario-remediation-20261128'),Path('D:/Atlas-runtime/scenario-remediation-20261128-unexecuted')]:
        evidence=root/'headway-reexecuted'/(digest+'-source.json.gz')
        if not evidence.exists():continue
        run=json.loads(gzip.decompress(evidence.read_bytes()))
        unfinished=[e for e in run.get('executionEvidence',{}).get('elements',[]) if e.get('kind')==7 and e.get('started') and not e.get('completed')]
        warnings=[line for line in run.get('diagnostics',[]) if '[warn]' in line]
        review['executionEvidence']={'durationS':run['duration'],'termination':run.get('executionEvidence',{}).get('termination'),'unfinishedActions':unfinished,'nativeWarnings':warnings}
        names='、'.join(e['name'] for e in unfinished)
        review['reason']+=' 实际截止'+str(run['duration'])+'秒，'+(names+'仍处于执行中。' if names else '尚未取得完整关键动作结束证据。')
        if warnings:review['reason']+=' 原生引擎另有横向运动限制/插值回退警告，需核对动作动力学与引擎兼容性。'
        break
file.write_text(json.dumps(document,ensure_ascii=False,indent=2),encoding='utf8')
print(json.dumps({'reviewed':len(document['records']),'unresolved':sum(not r.get('replacementId') for r in document['records'].values())}))
