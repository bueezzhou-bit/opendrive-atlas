"""Compare actual UI JSON downloads with each row's exported package."""
import hashlib
import json
import posixpath
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

base = Path('output/playwright/scene-tag-full-regression-20261125')
results = []
for folder in sorted(base.iterdir()):
    if not folder.is_dir():
        continue
    ui = json.loads((folder / 'labels-before.json').read_text(encoding='utf8'))
    assessment = json.loads((folder / 'assessment.json').read_text(encoding='utf8'))
    with zipfile.ZipFile(folder / 'scene.zip') as package:
        assert package.testzip() is None
        names = set(package.namelist())
        tags = json.loads(package.read('scenario-tags.json'))
        advice = json.loads(package.read('scenario-assessment.json'))
        assert advice == tags['assessment']
        # Export adds an artifact binding, while the UI carries the retained-record binding.
        for key in ['evaluation', 'allocation', 'requirements', 'existingKind', 'id', 'templateId', 'policyVersion']:
            assert assessment.get(key) == advice.get(key), (folder.name, key)
        for key in ['tags', 'actors', 'taxonomy_coverage', 'functions', 'parameters']:
            assert ui[key] == tags[key], (folder.name, key)
        assert ui['scenario']['id'] == tags['scenario']['id']
        assert ui['taxonomy_dictionary'] == json.loads(package.read('tag-dictionary.json'))
        assert advice['artifact_binding']['package_files'] == tags['resources']['package_files']
        for resource in tags['resources']['package_files']:
            assert hashlib.sha256(package.read(resource['path'])).hexdigest() == resource['sha256']
        for name in names:
            if not name.endswith('.xosc'):
                continue
            xml = ET.fromstring(package.read(name))
            for logic in xml.findall('.//LogicFile'):
                assert posixpath.normpath(posixpath.join(posixpath.dirname(name), logic.get('filepath'))) in names
            for directory in xml.findall('.//CatalogLocations//Directory'):
                prefix = posixpath.normpath(posixpath.join(posixpath.dirname(name), directory.get('path'))).rstrip('/') + '/'
                assert any(path.startswith(prefix) for path in names)
        results.append({'template': folder.name, 'id': ui['scenario']['id'], 'passed': True,
                        'treeAssertionsAndRawValuesEqual': True, 'assessmentAndAdviceEqual': True,
                        'dictionaryEqual': True, 'packageHashesAndReferencesValid': True})
report = {'passed': len(results) == 2, 'results': results}
Path('output/scene-tag-full-regression-20261125/ui-export-consistency.json').write_text(
    json.dumps(report, ensure_ascii=False, indent=2), encoding='utf8')
print(json.dumps(report, ensure_ascii=False))
assert report['passed']
