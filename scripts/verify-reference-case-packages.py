import json,zipfile,hashlib,xml.etree.ElementTree as E
from pathlib import Path
root=Path('output/scenario-deep-audit-20261128')
manifest=json.loads((root/'reference-cases/index.json').read_text(encoding='utf8'))
entries={e['id']:e for e in json.loads((root/'templates.json').read_text(encoding='utf8'))}
def signature(node):return (node.tag,sorted(node.attrib.items()),(node.text or '').strip(),[signature(c) for c in node])
for item in manifest['cases']:
 entry=entries[item['templateId']];source=entry.get('executionScenario') or entry['scenario']
 original=E.fromstring((Path('src/web'+source) if source.startswith('/assets/') else Path('src/web/assets/scenario-library')/source).read_bytes())
 folder=(root/'reference-cases/extracted'/item['templateId']).resolve();folder.mkdir(parents=True,exist_ok=True)
 with zipfile.ZipFile(root/'reference-cases'/item['file']) as package:
  assert package.testzip() is None
  names=set(package.namelist());xml=E.fromstring(package.read('scenario.xosc'))
  assert [signature(a) for a in original.findall('.//Action')]==[signature(a) for a in xml.findall('.//Action')]
  tags=json.loads(package.read('scenario-tags.json'))
  assert tags['assessment']==json.loads(package.read('scenario-assessment.json')) and tags['scenario']['execution_verified']
  for resource in tags['resources']['package_files']:assert hashlib.sha256(package.read(resource['path'])).hexdigest()==resource['sha256']
  for logic in xml.findall('.//LogicFile'):assert logic.get('filepath') in names
  for directory in xml.findall('.//CatalogLocations//Directory'):assert any(p.startswith(directory.get('path').rstrip('/')+'/') for p in names)
  for name in names:
   target=(folder/name).resolve();assert target.is_relative_to(folder)
   target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(package.read(name))
result={'passed':True,'packages':len(manifest['cases']),'actionsPreserved':True,'hashesAndReferencesValid':True}
(root/'reference-package-validation.json').write_text(json.dumps(result),encoding='utf8');print(json.dumps(result))
