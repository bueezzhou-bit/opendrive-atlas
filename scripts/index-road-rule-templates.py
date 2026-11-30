import json, math, sys
from pathlib import Path
from xml.etree import ElementTree as E
base=Path('src/web/assets/scenario-library')
if any((base/'road-rules').glob('RR-*/map-source.json')):
 raise SystemExit('Matched rule packages already exist. Use publish-rule-template-maps.mjs to preserve geometry and provenance.')
specs=json.loads((base/'road-rules/specifications.json').read_text(encoding='utf8'))
checks={}
for file in sys.argv[1:]:
 for row in json.loads(Path(file).read_text(encoding='utf8')):checks[row['id']]=row
entries=[]
for spec in specs:
 key=spec['id'];folder=base/'road-rules'/key;check=checks.get(key,{})
 if check.get('error') or not check.get('ended'):continue
 p=json.loads((folder/'preview.json').read_text(encoding='utf8'));p['shapes']=[]
 for road in E.parse(folder/'map.xodr').findall('road'):
  g=road.find('planView/geometry');x,y,h,l=[float(g.get(k)) for k in ['x','y','hdg','length']]
  width=float(road.find('lanes/laneSection/right/lane/width').get('a'))
  def pos(s,t):return [x+s*math.cos(h)-t*math.sin(h),0,-(y+s*math.sin(h)+t*math.cos(h))]
  a,b,c,d=pos(0,-width),pos(l,-width),pos(l,width),pos(0,width)
  p['shapes'].append({'positions':a+b+c+a+c+d,'white':[],'yellow':[]})
 (folder/'preview.json').write_text(json.dumps(p,ensure_ascii=False),encoding='utf8')
 asset='road-rules/'+key+'/'
 entry=dict(id='rule-'+key,title=spec['title'],group=spec['category'],librarySection='rules',ruleCategory=spec['category'],ruleItemId=key,libraryStatus='draft',description=spec['title']+'。预编排参考轨迹；正式测评需接入被测系统。',file='scene.xosc',scenario=asset+'scene.xosc',map=asset+'map.xodr',catalogs=[asset+'RuleActors.xosc'],preview=asset+'preview.json',referenceReplay={'file':asset+'replay.bin'},environment='参考路网',actors=[{'name':a,'type':'参考参与者'} for a in spec['actors']],actions=['轨迹跟随'],tags=[spec['category'],key],facets={'road':spec['features'] or ['参考路面'],'ego':['预编排参考行为']},road='map.xodr',version='1.3',parameters=1,issues=[spec['explanation']]+spec['engineeringNotes'],importable=False,source='用户提供的道路通行规则测试大纲，第 '+str(spec['page'])+' 页',sourceDescription=spec['reference'],validation='原生执行自然结束，参考场景待语义验收',ego='Ego')
 entries.append(entry)
assert len(entries)==111, f'Only {len(entries)} executed templates'
(base/'road-rules/index.json').write_text(json.dumps({'entries':entries},ensure_ascii=False,indent=2)+'\n',encoding='utf8')
print(len(entries))
