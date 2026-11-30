import hashlib,json,posixpath,zipfile,re
from pathlib import Path
from lxml import etree
ROOT=Path('D:/Atlas-runtime/functional-standards-20261123');BASE=Path('src/web/assets/scenario-library');FOLDER='functional-unit-standards-20261123'
load=lambda p:json.loads(p.read_text(encoding='utf-8'))
index=load(BASE/FOLDER/'index.json');assert index['validation']['concreteCases']==2500
framework={u['id']:u for u in load(Path('src/web/assets/functional-framework.json'))['units']};items=load(ROOT/'cases/execution-manifest.json');group_entries={e['id']:e for e in index['entries']};structured=[]
def safe(value):return re.sub(r'[<>:"/\\|?*\x00-\x1f]','_',value).rstrip(' .')[:80]
target=Path('D:/functional-unit-standards-20261123.zip');ordinal=1
while target.exists():ordinal+=1;target=Path('D:/functional-unit-standards-20261123-'+str(ordinal).zfill(2)+'.zip')
with zipfile.ZipFile(target,'x',zipfile.ZIP_DEFLATED,compresslevel=6) as z:
 z.writestr('README.txt','四功能单元标准系列工程参考场景集\n隧道13、掉头11、环岛12、匝道14，共50个模板。每模板标称30、危险10、边缘10，共2500例。\n保留完整目录结构，通过active-library.json查找模板和具体场景。cases中的XOSC使用../map.xodr和父目录Catalog。\n每例三次esmini原生执行，并按现有模型分类；危险组逆向交通为工程扩展，边缘为工程域端点。\n掉头采用激活后低速带方向评估窗口；其余采用保留原始减速的参考运动。与前向不减速模型分别统计。\n这些结果不代表真实ADS、传感器、车辆动力学或标准符合性通过。附件为送审稿/征求意见稿，制造商ODC及真实接口待独立验证。\n')
 z.writestr('active-library.json',json.dumps(index,ensure_ascii=False,indent=2))
 z.write(BASE/FOLDER/'index.json',FOLDER+'/index.json')
 for resource in index['files']:
  data=(BASE/resource['file']).read_bytes();assert hashlib.sha256(data).hexdigest()==resource['sha256'];z.writestr(resource['file'],data)
 # The same case identities also have the user-requested human directory hierarchy.
 for item in items:
  entry=group_entries[item['templateId']];unit=framework[entry['functional']['primaryUnitId']];kind={'nominal':'标称场景','danger':'危险场景','edge':'边缘场景'}[item['kind']]
  directory='/'.join(map(safe,['标准场景集',unit['category'],unit.get('family') or unit['name'],unit['name'],entry['title'],kind,item['id']]))
  original=(BASE/item['scenario']).read_bytes();doc=etree.fromstring(original);poses=[dict(v.attrib) for v in doc.findall('.//WorldPosition')]
  for logic in doc.findall('.//LogicFile'):logic.set('filepath','map.xodr')
  for catalog in doc.findall('.//CatalogLocations//Directory'):catalog.set('path','.')
  xml=etree.tostring(doc,encoding='utf-8',xml_declaration=True);assert poses==[dict(v.attrib) for v in etree.fromstring(xml).findall('.//WorldPosition')]
  z.writestr(directory+'/scenario.xosc',xml);z.write(BASE/item['map'],directory+'/map.xodr')
  for catalog in item['catalogs']:z.write(BASE/catalog,directory+'/'+posixpath.basename(catalog))
  record={'id':item['id'],'templateId':item['templateId'],'kind':item['kind'],'parameters':item['parameters'],'engineeringExtension':item['engineeringExtension'],'source':item['source'],'scenario':'scenario.xosc','map':'map.xodr','catalogs':[posixpath.basename(c) for c in item['catalogs']],'originalCaseMetadata':item['scenario'].replace('.xosc','.json'),'configuredSourceSha256':item['sceneSha256'],'packagedSceneSha256':hashlib.sha256(xml).hexdigest(),'mapSha256':item['mapSha256'],'sutEvaluated':False}
  z.writestr(directory+'/case.json',json.dumps(record,ensure_ascii=False,indent=2));structured.append({'id':item['id'],'kind':item['kind'],'scenario':directory+'/scenario.xosc'})
 z.writestr('标准场景集/目录索引.json',json.dumps({'sameCaseIds':True,'cases':structured},ensure_ascii=False,indent=2))
 for name in ['sources.json','catalogue.json','execution-summary.json','cases/execution-results.json','cases/assessment-summary.json','cases/assessments.json','geometry-validation.json','cases/motion-validation.json','roundtrip/summary.json','file-validation.json','visual-summary.json','cases/visual-summary.json','activation.json','store-validation.json','ui/summary.json']:
  z.write(ROOT/name,'verification/'+name)
with zipfile.ZipFile(target) as z:
 assert z.testzip() is None;names=set(z.namelist());checked=0;catalogs={}
 for name in names:
  if name.endswith('FunctionalActors.xosc'):
   doc=etree.fromstring(z.read(name));c=doc.find('Catalog');catalogs[(posixpath.dirname(name),c.get('name'))]={e.get('name') for e in c}
 for name in names:
  if not name.endswith('.xosc'):continue
  doc=etree.fromstring(z.read(name))
  if doc.find('Storyboard') is None:continue
  for logic in doc.findall('.//LogicFile'):assert posixpath.normpath(posixpath.join(posixpath.dirname(name),logic.get('filepath'))) in names
  for ref in doc.findall('.//CatalogReference'):
   assert any(ref.get('entryName') in catalogs.get((posixpath.normpath(posixpath.join(posixpath.dirname(name),d.get('path'))),ref.get('catalogName')),set()) for d in doc.findall('.//CatalogLocations//Directory')),(name,dict(ref.attrib))
  checked+=1
 assert checked==5050 and len(structured)==2500
result={'path':str(target),'templates':50,'concreteCases':2500,'structuredCaseCopies':len(structured),'xoscWithStoryboard':checked,'crcPassed':True,'relativeReferencesPassed':True,'bytes':target.stat().st_size,'sha256':hashlib.sha256(target.read_bytes()).hexdigest()};(ROOT/'portable-verification.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8');print(json.dumps(result))
