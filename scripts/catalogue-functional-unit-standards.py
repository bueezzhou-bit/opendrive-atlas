import json,re
from pathlib import Path
ROOT=Path('D:/Atlas-runtime/functional-standards-20261123');cases=[]
seeds={'tunnel':[39,40,43,41,42,45,46,47,49,50,52,54,55],'uturn':[23,24,25,24,23,26,24,23,24,24,24],'roundabout':[60,60,60,61,62,61,61,60,61,61,61,61],'ramp':[58,56,59,56,58,56,59,56,58,56,56,58,56,56]}
for kind in ['tunnel','uturn','roundabout','ramp']:
 data=json.loads((ROOT/(kind+'-blocks.json')).read_text(encoding='utf-8'));blocks=data['blocks'];heads=[i for i,b in enumerate(blocks) if b.get('text','').endswith('场景') and b.get('style') in ['142','aff0','19'] and not b.get('text','').startswith('图')]
 assert len(heads)==len(seeds[kind])
 for n,start in enumerate(heads):
  end=heads[n+1] if n+1<len(heads) else next((i for i in range(start+1,len(blocks)) if blocks[i].get('text','').startswith('附录')),len(blocks));part=blocks[start:end];tables=[b for b in part if b['type']=='table'];table=tables[0] if tables else None;paragraphs=[b for b in part if b['type']=='paragraph'];title=re.sub(r'^6\.\d+\s*','',blocks[start]['text']).strip();description=next((b for b in paragraphs[1:] if len(b['text'])>55),{})
  case={'id':kind.upper()[:2]+'-'+str(n+1).zfill(3),'kind':kind,'ordinal':n+1,'title':title.removesuffix('场景'),'sourceTitle':title,'clause':'6.'+str(n+1),'source':data['source'],'sourceBlock':blocks[start]['index'],'description':description.get('text',''),'descriptionBlock':description.get('index'),'parameterTableBlock':table['index'] if table else None,'parameterRows':table['rows'] if table else [],'sourceParagraphs':paragraphs,'seed':'FM-'+str(seeds[kind][n]).zfill(3),'minimums':{'nominal':30,'danger':10,'edge':10},'realInterfaceVerified':False,'sutEvaluated':False,'sourceStatus':'送审稿' if kind=='roundabout' else '征求意见稿'}
  cases.append(case)
result={'sources':json.loads((ROOT/'sources.json').read_text(encoding='utf-8')),'cases':cases,'counts':{k:sum(c['kind']==k for c in cases) for k in seeds},'targetCases':2500,'scope':'Source requirements plus explicitly identified engineering extensions; not SUT compliance.'}
(ROOT/'catalogue.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8');print(json.dumps({'templates':len(cases),'counts':result['counts'],'targetCases':2500}))
