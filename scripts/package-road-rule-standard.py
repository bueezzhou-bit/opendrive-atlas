import hashlib,json,posixpath,zipfile
from pathlib import Path
from lxml import etree
ROOT=Path('D:/Atlas-runtime/road-rules-20261123');BASE=Path('src/web/assets/scenario-library')
manifest=json.loads((ROOT/'execution-manifest.json').read_text(encoding='utf-8'))
index=json.loads((BASE/'road-rule-standard-20261123/index.json').read_text(encoding='utf-8'))
files={p for item in manifest for p in [item['map'],*item['catalogs']]}
files.update(str(p.relative_to(BASE)).replace('\\','/') for p in (BASE/'road-rule-standard-20261123').rglob('*') if p.is_file())
target=Path('D:/road-rule-standard-2025007785-20261123.zip');revision=1
while target.exists():
 revision+=1;target=Path('D:/road-rule-standard-2025007785-20261123-'+str(revision).zfill(2)+'.zip')
readme='''道路通行规定附件场景定义集（2026-11-23）
来源是用户附件 2025007785 征求意见稿，标准号仍为 GB XXXXX—XXXX。
覆盖表 C.1 的 271 个定义条目，每条 10 例，共 2710 例参数定义；按附件五个类别分类。
复用 65 个同名旧模板，新增 206 个定义模板；同名复用不是全部语义覆盖的证明。
580 例配套 XOSC 参考输入完成原生引擎三次重复执行；2130 例仅参数定义，待真实接口、专属设施和模型绑定后执行。
新建定义用例中的工程数值不是法规阈值、真实核定值或标定分布。
参考输入的执行不代表被测 ADS 符合性、真实接口或仿真可信度通过。
文件布局必须整体保留：road-rule-standard-20261123 下为条款及用例，road-rules 下为相对引用的地图和 Catalog。
执行文件在每个条目的 cases/*.xosc；先读取同名 JSON 的 RuleSpeedFactor 等参数。
涉及 tailLights 的 XOSC 正确声明 1.4，其余使用兼容的既有版本；运行器需要支持对应版本。
完整条款、前提、例外与表外通用要求需返回原附件核对，未将法律片段当作完整法律解释。
'''
with zipfile.ZipFile(target,'x',zipfile.ZIP_DEFLATED,compresslevel=6,allowZip64=True) as z:
 for name in sorted(files):z.write(BASE/name,name)
 z.writestr('README.txt',readme)
 for name in ['preparation.json','execution-summary.json','schema-verification.json','preservation.json','coverage-audit.json','package-reimport.json']:
  z.write(ROOT/name,'verification/'+name)
 z.write('docs/road-rule-standard-20261123-audit.md','verification/coverage-audit.md')
 z.write('docs/road-rule-standard-20261123-results.md','verification/results.md')
def verify(z):
 names=set(z.namelist());assert z.testzip() is None;scenes=0;catalogs=0
 for name in names:
  if not name.endswith('.xosc'):continue
  doc=etree.fromstring(z.read(name));scenes+=bool(doc.find('Storyboard') is not None)
  for logic in doc.findall('.//LogicFile'):
   assert posixpath.normpath(posixpath.join(posixpath.dirname(name),logic.get('filepath'))) in names,(name,logic.attrib)
  for directory in doc.findall('.//CatalogLocations//Directory'):
   path=posixpath.normpath(posixpath.join(posixpath.dirname(name),directory.get('path')))
   matches=[n for n in names if posixpath.dirname(n)==path and n.endswith('.xosc')]
   assert matches,(name,path)
   available={}
   for candidate in matches:
    catalog=etree.fromstring(z.read(candidate)).find('Catalog')
    if catalog is not None:available[catalog.get('name')]={v.get('name') for v in catalog}
   for ref in doc.findall('.//CatalogReference'):
    assert ref.get('entryName') in available.get(ref.get('catalogName'),set()),(name,dict(ref.attrib))
   catalogs+=1
 return {'files':len(names),'scenarioFiles':scenes,'catalogDirectoriesChecked':catalogs,'crcPassed':True,'relativeDependenciesPassed':True}
with zipfile.ZipFile(target) as z:result=verify(z)
samples=[]
for path in (ROOT/'packages').glob('*.zip'):
 with zipfile.ZipFile(path) as z:
  sample=verify(z);sample['file']=path.name;samples.append(sample)
  for name in ['scenario.xosc','maps/edited.xodr']:
   out=ROOT/'packages'/path.stem/name;out.parent.mkdir(parents=True,exist_ok=True);out.write_bytes(z.read(name))
result.update({'path':str(target),'bytes':target.stat().st_size,'sha256':hashlib.sha256(target.read_bytes()).hexdigest(),'sampleArchivePackages':samples})
(ROOT/'package-verification.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8');print(json.dumps(result))
