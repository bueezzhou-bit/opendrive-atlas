from pathlib import Path

root_expression="process.argv.includes('--unexecuted')?'D:/Atlas-runtime/scenario-remediation-20261128-unexecuted':'output/scenario-remediation-20261128'"
for name in ['prepare-remediation-publication.mjs','validate-remediation-packages.mjs','execute-remediation-zips.mjs','publish-remediation-records.mjs']:
    path=Path('scripts')/name
    text=path.read_text(encoding='utf8')
    if root_expression in text:
        continue
    text=text.replace("root='output/scenario-remediation-20261128'",'root='+root_expression)
    if name=='prepare-remediation-publication.mjs':
        text=text.replace("const baselines=await json(root+'/baseline-assessments.json');", "const baselines=process.argv.includes('--unexecuted')?[]:await json(root+'/baseline-assessments.json');")
        text=text.replace("contextId='repaired-context-20261128-'+", "contextId=(process.argv.includes('--unexecuted')?'repaired-context-unexecuted-20261128-':'repaired-context-20261128-')+")
        text=text.replace("entry.provenance={...entry.provenance,remediation:", "delete entry.error;entry.provenance={...entry.provenance,remediation:")
    if name=='execute-remediation-zips.mjs':
        text="import {createHash} from 'node:crypto';\n"+text
        text=text.replace("plan=JSON.parse(await readFile(root+'/publication-plan.json','utf8'))", "planText=await readFile(root+'/publication-plan.json','utf8'),plan=JSON.parse(planText)")
        text=text.replace('actualZipInputs:true,results','actualZipInputs:true,publicationPlanSha256:createHash(\'sha256\').update(planText).digest(\'hex\'),results')
    if name=='publish-remediation-records.mjs':
        text=text.replace("'-remediation-20261128-index.json'", "(process.argv.includes('--unexecuted')?'-unexecuted-remediation-20261128-index.json':'-remediation-20261128-index.json')")
        text=text.replace("records={};for(const item of audit.incompleteRecords)", "records=process.argv.includes('--unexecuted')?(await json('src/web/assets/scenario-library/runtime-remediation-20261128/status.json')).records:{};for(const item of (process.argv.includes('--unexecuted')?audit.unexecutedRecords:audit.incompleteRecords))")
        text=text.replace("'历史30秒截断回放保留；已按相同参数延长到XOSC自然结束，另存修复版并重新分类。'", "'历史记录保留；已按相同参数执行到XOSC自然结束，另存可运行副本并重新分类。'")
    path.write_text(text,encoding='utf8')
path=Path('scripts/verify-remediation-zips.py')
text=path.read_text(encoding='utf8').replace('import hashlib,json,posixpath', 'import sys,hashlib,json,posixpath').replace("Path('output/scenario-remediation-20261128')", "Path('D:/Atlas-runtime/scenario-remediation-20261128-unexecuted' if '--unexecuted' in sys.argv else 'output/scenario-remediation-20261128')")
path.write_text(text,encoding='utf8')
