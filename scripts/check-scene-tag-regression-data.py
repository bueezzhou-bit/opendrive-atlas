"""Read-only snapshots of user records, referenced blobs and scenario resources."""
import hashlib
import json
import re
import sqlite3
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REPORT = ROOT / 'output/scene-tag-full-regression-20261125'
DATA = Path('D:/OpenDRIVE-Atlas/data')


def digest_file(path):
    value = hashlib.sha256()
    with path.open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            value.update(block)
    return value.hexdigest()


def snapshot():
    db = sqlite3.connect((DATA / 'atlas.sqlite').as_uri() + '?mode=ro', uri=True)
    refs = {}

    def references(value):
        if isinstance(value, dict):
            if value.get('$atlas') == 'blob':
                key, size = value['hash'], value['size']
                assert re.fullmatch('[a-f0-9]{64}', key)
                assert key not in refs or refs[key] == size
                refs[key] = size
            else:
                for item in value.values():
                    references(item)
        elif isinstance(value, list):
            for item in value:
                references(item)

    result = {'tables': {}, 'files': {}, 'blobs': {}, 'errors': []}
    db.execute('BEGIN')
    result['sqliteIntegrity'] = db.execute('PRAGMA integrity_check').fetchone()[0]
    for table in ['library_records', 'project_versions']:
        h, count = hashlib.sha256(), 0
        for row in db.execute('SELECT * FROM ' + table + ' ORDER BY rowid'):
            h.update(json.dumps(row, ensure_ascii=False, separators=(',', ':')).encode())
            references(json.loads(row[-2] if table == 'library_records' else row[-1]))
            count += 1
        result['tables'][table] = {'count': count, 'sha256': h.hexdigest()}
    db.close()
    print(json.dumps({'stage': 'records', 'tables': result['tables'],
                      'referencedBlobs': len(refs), 'blobBytes': sum(refs.values())}), flush=True)
    for n, (key, size) in enumerate(sorted(refs.items()), 1):
        path = DATA / 'blobs' / key
        try:
            actual = digest_file(path)
            assert path.stat().st_size == size and actual == key
            result['blobs'][key] = size
        except Exception as error:
            result['errors'].append({'blob': key, 'error': str(error)})
        if n % 5000 == 0:
            print(json.dumps({'stage': 'blobs', 'checked': n}), flush=True)
    for directory in ['scenario-library', 'scenario-labels', 'scenario-assessments']:
        base = ROOT / 'src/web/assets' / directory
        for path in sorted(base.rglob('*')):
            if path.is_file() and not (directory == 'scenario-assessments' and path.name == 'status.json'):
                result['files'][path.relative_to(ROOT).as_posix()] = digest_file(path)
        print(json.dumps({'stage': directory, 'files': len(result['files'])}), flush=True)
    result['passed'] = result['sqliteIntegrity'] == 'ok' and not result['errors']
    return result


REPORT.mkdir(parents=True, exist_ok=True)
mode = sys.argv[1]
assert mode in ['before', 'after']
current = snapshot()
(REPORT / (mode + '.json')).write_text(json.dumps(current, ensure_ascii=False), encoding='utf8')
if mode == 'after':
    previous = json.loads((REPORT / 'before.json').read_text(encoding='utf8'))
    changes = {}
    for category in ['tables', 'files', 'blobs']:
        changes[category] = [key for key in sorted(previous[category].keys() | current[category].keys())
                             if previous[category].get(key) != current[category].get(key)]
    summary = {'passed': previous['passed'] and current['passed'] and not any(changes.values()),
               'tables': current['tables'], 'resourceFiles': len(current['files']),
               'referencedBlobs': len(current['blobs']), 'blobBytes': sum(current['blobs'].values()),
               'sqliteIntegrity': current['sqliteIntegrity'], 'changes': changes,
               'errors': current['errors'], 'finishedAt': datetime.now(timezone.utc).isoformat(),
               'scope': 'Exact records and versions, all referenced blob bytes, scenario-library and label/assessment resources; excludes live worker status timestamp.'}
    (REPORT / 'data-preservation.json').write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding='utf8')
    print(json.dumps(summary, ensure_ascii=False), flush=True)
    assert summary['passed']
else:
    assert current['passed']
