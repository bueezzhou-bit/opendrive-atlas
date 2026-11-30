"""Extract a source-bounded Appendix C inventory; text similarity is not coverage."""
import json,re,hashlib,difflib,collections
from pathlib import Path
root=Path('D:/Atlas-runtime/road-rules-20261123')
pages=json.loads((root/'pages.json').read_text(encoding='utf8'))
tables=json.loads((root/'tables.json').read_text(encoding='utf8'))
old=json.loads(Path('src/web/assets/scenario-library/road-rules/index.json').read_text(encoding='utf8'))['entries']
clean=lambda s:re.sub(r'\s+','',s or '')
rows=[];law=article=legal=category=''
for page in tables:
 for table in page['tables']:
  for index,row in enumerate(table):
   if len(row)!=5 or not row[4] or clean(row[4])=='测试内容':continue
   law=clean(row[0]) or law;article=clean(row[1]) or article
   legal=clean(row[2]) or legal;category=clean(row[3]) or category
   title=clean(row[4]);matches=[e for e in old if clean(e['title'])==title]
   suggestions=sorted(old,key=lambda e:difflib.SequenceMatcher(None,title,clean(e['title'])).ratio(),reverse=True)[:3]
   rows.append({'id':f'RTC-2025007785-C-{len(rows)+1:03d}','title':title,'category':category,'pdfPage':page['page'],'printedPage':page['page']-4,'table':'C.1','tableRow':index,'law':law,'article':article,'legalTextFragment':legal,'sourceSha256':pages['sha256'],'titleMatches':[e['id'] for e in matches],'mappingStatus':'title-match-scope-review-required' if matches else 'gap-or-split-review-required','suggestions':[{'templateId':e['id'],'title':e['title'],'similarity':round(difflib.SequenceMatcher(None,title,clean(e['title'])).ratio(),4)} for e in suggestions]})
categories=['特征道路通行','交通信号理解与响应','特殊环境应对','交通参与者交互','交通风险预测与应对']
assert len(rows)==271 and all(r['category'] in categories for r in rows)
summary={'sourceStatus':'征求意见稿；GB XXXXX—XXXX；不推断现行有效状态','sourceSha256':pages['sha256'],'pdfPages':len(pages['pages']),'requirements':len(rows),'categories':dict(collections.Counter(r['category'] for r in rows)),'existingTemplates':len(old),'exactTitleMatches':sum(bool(r['titleMatches']) for r in rows),'mappingLimit':'同名和相似度都不证明设施、参与者、时序、接口或行为覆盖。跨页条文片段需连同原 PDF 阅读。','generationTargetPerTemplate':10,'requestedScopeAssumption':'按每个最终模板10个不同参数的具体场景；不把5个大类各10个当作逐条覆盖。','repeatRequirement':{'source':'6.2.2 c；PDF 第10页','distinctCases':10,'repeatsPerCase':3,'state':'需分别保留实测重复执行记录；本清单不代表已执行'},'rows':rows}
(root/'coverage-audit.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2),encoding='utf8')
out=Path('docs/road-rule-standard-20261123-audit.md')
lines=['# 新道路通行规定附件：覆盖差距审计','',summary['sourceStatus']+'。以下数字是条目与映射统计，不是已生成或已验证数量。','',f'附录 C 表 C.1 共提取 {len(rows)} 项测试内容，现有 {len(old)} 个道路通行规定模板中，65 项标题与附件完全相同；其余 206 项需要拆分、补充或语义复核，不能直接宣称全部缺失或已有覆盖。','', '| 附件分类 | 条目数 |','| --- | --- |']
for k in categories:lines.append(f"| {k} | {summary['categories'][k]} |")
lines+=['','附件 5.1.2–5.1.6 的事故过错、不合理风险、ODC/可激活区域、自动驾驶标志灯、最小风险策略是额外的跨场景检查项。6.1.1 的传感器、车辆动力学及附录 D 真实接口能力不能由预编排轨迹或本地状态参数代替。','', '附件 6.2.2 c 要求平均每条规定至少10例、每场景重复不少于3次；用户本次生成目标按每最终模板10例执行。尚未执行的重复测试不得写成通过。','', '座位、安全带、载质量、批准通行、报警及事故处置等项目，需要真实接口或明确的本地输入模型；未建模时应标为输入/定义模板，不能用普通直行回放冒充该条验证。','', '## 附录 C 对照','', '| 条目 | 分类 | 测试内容 | PDF页 | 同名旧模板 |','| --- | --- | --- | --- | --- |']
for r in rows:lines.append(f"| {r['id']} | {r['category']} | {r['title']} | {r['pdfPage']} | {', '.join(r['titleMatches']) or '待拆分或补充'} |")
out.write_text('\n'.join(lines)+'\n',encoding='utf8')
print(json.dumps({k:v for k,v in summary.items() if k!='rows'},ensure_ascii=False))
