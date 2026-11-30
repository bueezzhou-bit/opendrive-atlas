import hashlib,json,posixpath,zipfile
from pathlib import Path
from lxml import etree
BASE=Path('src/web/assets/scenario-library');ROOT=Path('D:/Atlas-runtime/road-rule-fill-20261123')
load=lambda p:json.loads(p.read_text(encoding='utf-8'))
index=load(BASE/'road-rule-standard-20261123/index.json');old=load(BASE/'road-rules/index.json')
presentation=json.loads(Path('src/web/scenario-rule-presentation-data.js').read_text(encoding='utf-8').split('export const rulePresentationData=',1)[1].strip().removesuffix(';'))
entries=[{**e,**index['annotations'].get(e['id'],{}),**index.get('runtimeAnnotations',{}).get(e['id'],{})} for e in old['entries']]+index['entries']
files=set();overrides={};portable=[];cases=0
proofs={r['id']:r for r in load(Path('D:/Atlas-runtime/road-rules-20261123/execution-results.json')) if r['passed']}
proofs.update({r['id']:r for r in load(ROOT/'execution-results.json') if r['passed']})
for entry in entries:
 definition=load(BASE/entry['standardDefinitionFile']);definition['executionStatus']='reference-native-validated';files.add(entry['standardDefinitionFile']);files.add(entry['map']);files.update(entry['catalogs'])
 for c in definition['cases']:
  assert c['scenario'];case=load(BASE/c['file']);proof=proofs[c['id']];assert proof['passed'] and len(proof['attempts'])==3 and proof['sceneSha256']==hashlib.sha256((BASE/c['scenario']).read_bytes()).hexdigest();assert proof['mapSha256']==hashlib.sha256((BASE/case['map']).read_bytes()).hexdigest()
  case['executionStatus']='reference-native-validated';case['sutEvaluated']=False;c['executionStatus']=case['executionStatus'];overrides[c['file']]=(json.dumps(case,ensure_ascii=False,indent=2)+'\n').encode();files.update([c['file'],c['scenario'],case['map'],*case['catalogs']]);cases+=1
 overrides[entry['standardDefinitionFile']]=(json.dumps(definition,ensure_ascii=False,indent=2)+'\n').encode()
 portable.append({'id':entry['id'],'title':presentation[entry['id']]['title'],'subcategory':presentation[entry['id']]['ruleSubcategory'],'legalReferences':presentation[entry['id']]['legalReferences'],'category':entry['ruleCategory'],'definition':entry['standardDefinitionFile'],'scenario':definition['cases'][0]['scenario'],'map':entry['map'],'catalogs':entry['catalogs'],'source':definition['source'],'caseCount':10,'localModel':bool(entry.get('localModel')),'sutEvaluated':False})
assert len(entries)==317 and cases==3170
target=Path('D:/road-rule-complete-20261123.zip');ordinal=1
while target.exists():ordinal+=1;target=Path('D:/road-rule-complete-20261123-'+str(ordinal).zfill(2)+'.zip')
readme='''道路通行规定完整可运行参考场景集（2026-11-23）
317个模板、每模板10例，共3170例。包含附件附录C的271条定义及46个保留的旧大纲模板；不表示317条互不重复的法规。
本次补齐259个模板、2590例，另保留先前580例。新增每例完成三次原生执行，259个模板逐一完成开始、中间、结束的浏览器回放绘制检查。
本地模型为模拟输入、条件联锁与预编排参考行为；载质量等数值不是车型真实核定值；不包括真实接口、传感器和车辆动力学或被测ADS法规符合性验收。
入口索引为active-library.json。每个definition文件列出10例，每例JSON配有实际XOSC；直接运行对应的XOSC即可读取默认参数。
必须保留完整目录结构。XOSC中的LogicFile及Catalog目录均使用包内相对路径，已通过CRC与引用检查。
tailLights用例使用OpenSCENARIO1.4，其他用例使用声明的1.3。运行器须支持对应版本。新生成地图使用OpenDRIVE1.8，保留的参考地图保持原声明版本。
附件为征求意见稿，标准号GB XXXXX—XXXX，未推断现行法律效力。标准未给出的工况数值及本地状态处理均属于工程设计。
运行通过仅证明本地输入与参考行为可执行，不表示被测自动驾驶系统已通过标准测试。
'''
with zipfile.ZipFile(target,'x',zipfile.ZIP_DEFLATED,compresslevel=6,allowZip64=True) as z:
 z.writestr('README.txt',readme);z.writestr('active-library.json',json.dumps({'templates':portable,'concreteCases':cases,'sutEvaluated':False},ensure_ascii=False,indent=2))
 digests=[]
 for name in sorted(files):
  data=overrides.get(name,(BASE/name).read_bytes());z.writestr(name,data);digests.append({'file':name,'sha256':hashlib.sha256(data).hexdigest(),'bytes':len(data)})
 z.writestr('resources-sha256.json',json.dumps(digests,indent=2))
 for name in ['activation.json','execution-summary.json','file-validation.json','store-validation.json','visual-summary.json']:
  z.write(ROOT/name,'verification/'+name)
 z.write(ROOT/'ui/summary.json','verification/ui-summary.json');z.write('docs/road-rule-fill-20261123-results.md','verification/results.md')
with zipfile.ZipFile(target) as z:
 assert z.testzip() is None;names=set(z.namelist());checked=0
 for name in names:
  if not name.endswith('.xosc'):continue
  doc=etree.fromstring(z.read(name))
  for logic in doc.findall('.//LogicFile'):assert posixpath.normpath(posixpath.join(posixpath.dirname(name),logic.get('filepath'))) in names
  for directory in doc.findall('.//CatalogLocations//Directory'):
   parent=posixpath.normpath(posixpath.join(posixpath.dirname(name),directory.get('path')));catalogs={}
   for p in names:
    if posixpath.dirname(p)==parent and p.endswith('.xosc'):
     c=etree.fromstring(z.read(p)).find('Catalog')
     if c is not None:catalogs[c.get('name')]={e.get('name') for e in c}
   for ref in doc.findall('.//CatalogReference'):assert ref.get('entryName') in catalogs.get(ref.get('catalogName'),set()),(name,dict(ref.attrib))
  checked+=doc.find('Storyboard') is not None
 assert checked==3170
result={'path':str(target),'templates':317,'cases':3170,'files':len(names),'crcPassed':True,'relativeReferencesPassed':True,'bytes':target.stat().st_size,'sha256':hashlib.sha256(target.read_bytes()).hexdigest()}
(ROOT/'portable-verification.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8');print(json.dumps(result))
