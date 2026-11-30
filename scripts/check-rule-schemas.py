"""Validate staged or packaged rule inputs with local, unmodified XSD schemas."""
import argparse
import hashlib
import json
import sys
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument('--stage', required=True)
parser.add_argument('--schema-dir', required=True)
parser.add_argument('--validator-dir')
parser.add_argument('--output', required=True)
parser.add_argument('--catalog-name', default='RuleActors.xosc')
args = parser.parse_args()
if args.validator_dir:
    sys.path.insert(0, str(Path(args.validator_dir).resolve()))
import xmlschema

stage, schema_dir = Path(args.stage), Path(args.schema_dir)
schemas = {
    'map.xodr': xmlschema.XMLSchema11(schema_dir / 'OpenDRIVE_Core.xsd', allow='local'),
    'scene.xosc': xmlschema.XMLSchema(schema_dir / 'OpenSCENARIOv1.3.xsd', allow='local'),
    args.catalog_name: xmlschema.XMLSchema(schema_dir / 'OpenSCENARIOv1.3.xsd', allow='local'),
}
manifest = json.loads((stage / 'manifest.json').read_text(encoding='utf8'))
results = []
for row in manifest:
    for name, schema in schemas.items():
        file = stage / row['id'] / name
        errors = list(schema.iter_errors(file))
        results.append(dict(id=row['id'], file=name, passed=not errors,
            sha256=hashlib.sha256(file.read_bytes()).hexdigest(),
            errors=[dict(path=e.path, reason=e.reason) for e in errors[:30]]))
report = dict(passed=all(r['passed'] for r in results), documents=len(results),
    validatorVersion=xmlschema.__version__, schemas={p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in schema_dir.glob('*.xsd')}, items=results)
Path(args.output).write_text(json.dumps(report, ensure_ascii=False, indent=2)+'\n', encoding='utf8')
print(json.dumps(dict(documents=len(results), failed=sum(not r['passed'] for r in results))))
for name in schemas:
    errors = sorted({e['reason'] for r in results if r['file']==name for e in r['errors']})
    print(name, len(errors))
    for error in errors[:25]:
        print(error)
sys.exit(0 if report['passed'] else 1)
