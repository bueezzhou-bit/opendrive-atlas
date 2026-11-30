import sys,hashlib,json,posixpath,xml.etree.ElementTree as E,zipfile
from pathlib import Path
root=Path('D:/Atlas-runtime/scenario-remediation-20261128-precision' if '--precision' in sys.argv else 'D:/Atlas-runtime/scenario-remediation-20261128-unexecuted' if '--unexecuted' in sys.argv else 'output/scenario-remediation-20261128');plan=json.loads((root/'publication-plan.json').read_text(encoding='utf8'));rows=[]
for item in plan['records']:
 folder=(root/'extracted'/item['id']).resolve();folder.mkdir(parents=True,exist_ok=True)
 with zipfile.ZipFile(root/'validated-packages'/(item['id']+'.zip')) as package:
  assert package.testzip() is None;names=set(package.namelist());label=json.loads(package.read('scenario-tags.json'));assert label['scenario']['id']==item['id'] and label['scenario']['kind']==item['kind'];assert label['assessment']==json.loads(package.read('scenario-assessment.json'));assert label['observations']['classification_context'];assert len(json.loads(package.read('tag-dictionary.json'))['tags'])==825
  for resource in label['resources']['package_files']:assert hashlib.sha256(package.read(resource['path'])).hexdigest()==resource['sha256']
  staged=json.loads((root/item['file']).read_text(encoding='utf8'))
  source_name='source/scenario.xosc' if 'source/scenario.xosc' in names else 'scenario.xosc'
  source_xml=E.fromstring(package.read(source_name));declarations={p.get('name'):p.get('value') for p in source_xml.findall('./ParameterDeclarations/ParameterDeclaration')}
  for key,value in staged['entry'].get('parameters',{}).items():assert declarations.get(key)==str(value),'Configured source parameter mismatch'
  for name in names:
   if name.endswith('.xosc'):
    xml=E.fromstring(package.read(name))
    for logic in xml.findall('.//LogicFile'):assert posixpath.normpath(posixpath.join(posixpath.dirname(name),logic.get('filepath'))) in names
    for directory in xml.findall('.//CatalogLocations//Directory'):
     prefix=posixpath.normpath(posixpath.join(posixpath.dirname(name),directory.get('path'))).rstrip('/')+'/'
     assert any(n.startswith(prefix) for n in names)
   target=(folder/name).resolve();assert target.is_relative_to(folder)
   if '--no-extract' not in sys.argv:target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(package.read(name))
  rows.append({'id':item['id'],'passed':True,'files':len(names)})
result={'passed':len(rows)==len(plan['records']),'total':len(rows),'results':rows};(root/'zip-validation.json').write_text(json.dumps(result,indent=2),encoding='utf8');print(json.dumps({'passed':result['passed'],'total':len(rows)}))
