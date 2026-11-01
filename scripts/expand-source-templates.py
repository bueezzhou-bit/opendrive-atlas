"""Append diverse, source-audited junction templates after scanning the complete source.

Run the index and feature-analysis scripts first. All caches and reports are placed
under --work. Protected baseline payloads are never overwritten; explicit replacement
is limited to the previously registered expansion.
"""
import argparse
import collections
import hashlib
import json
import math
import pathlib
import re
import xml.etree.ElementTree as E

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--source', default='chongqing_10km_repaired.xodr')
parser.add_argument('--work', required=True)
parser.add_argument('--out', default='src/web/templates')
parser.add_argument('--write', action='store_true')
parser.add_argument('--candidate-report', help='Write every eligible candidate for the lane-level quality audit.')
parser.add_argument('--quality', help='Connectivity quality report produced by audit-source-template-candidates.mjs.')
parser.add_argument('--replace-expansion', action='store_true', help='Replace only the previously recorded expansion, never baseline templates.')
args = parser.parse_args()
source, work, out = pathlib.Path(args.source), pathlib.Path(args.work), pathlib.Path(args.out)
work.mkdir(parents=True, exist_ok=True)
source_hash = hashlib.file_digest(source.open('rb'), 'sha256').hexdigest()
catalog_path = out / 'source-catalog.json'
catalog = json.loads(catalog_path.read_text(encoding='utf8'))
assert source_hash == catalog['sha256'], 'Source differs from the pinned catalog source.'
previous_added = set(catalog.get('expansionAnalysis', {}).get('addedTemplateIds', []))
if previous_added and not args.candidate_report and not args.replace_expansion:
    print('Catalog already contains this expansion; no existing payload or catalog will be overwritten.')
    raise SystemExit(0)
if previous_added:
    assert all(re.fullmatch(r'source-j\d+', key) for key in previous_added)
    pinned = json.loads((pathlib.Path(__file__).resolve().parent.parent / 'tests/fixtures/source-template-baseline.json').read_text(encoding='utf8'))
    assert not previous_added.intersection(pinned), 'Expansion manifest contains a protected baseline template.'
    catalog['templates'] = [entry for entry in catalog['templates'] if entry['id'] not in previous_added]
index = {r['id']: r for r in json.loads((work / 'source-index.json').read_text(encoding='utf8'))}
analysis = json.loads((work / 'full-feature-analysis.json').read_text(encoding='utf8'))
assert analysis['sha256'] == source_hash
features = analysis['features']
assert len(features) == sum(analysis['counts'].values())
cache = work / 'source-metadata.json'
if cache.exists():
    metadata = json.loads(cache.read_text(encoding='utf8'))
    assert metadata['sourceSha256'] == source_hash
else:
    road_meta, junctions = {}, {}
    for _, node in E.iterparse(source, events=['end']):
        if node.tag == 'road':
            road_meta[node.get('id')] = {
                'bytes': len(E.tostring(node, encoding='utf8')),
                'bridge': len(node.findall('.//bridge')),
                'signals': [s.get('id') for s in node.findall('signals/signal')],
                'signalReferences': [s.get('id') for s in node.findall('signals/signalReference')],
            }
            node.clear()
        elif node.tag == 'junction':
            junctions[node.get('id')] = E.tostring(node, encoding='unicode')
            node.clear()
    metadata = {'sourceSha256': source_hash, 'roads': road_meta, 'junctions': junctions}
    cache.write_text(json.dumps(metadata, ensure_ascii=False), encoding='utf8')
road_meta, junctions = metadata['roads'], metadata['junctions']
assert set(index) == set(road_meta)
members = collections.defaultdict(set)
for rid, r in index.items():
    members[r['junction']].add(rid)
junction_roads = {}
for jid, raw in junctions.items():
    ids = set(members[jid])
    for c in E.fromstring(raw).findall('connection'):
        ids.update(c.get(k) for k in ['incomingRoad', 'connectingRoad', 'linkedRoad'] if c.get(k) in index)
    for rid in list(ids):
        ids.update(l['elementId'] for l in index[rid]['links'] if l['elementType'] == 'road' and l['elementId'] in index)
    junction_roads[jid] = ids
signal_owner = {sid: rid for rid, meta in road_meta.items() for sid in meta['signals']}
quality = json.loads(pathlib.Path(args.quality).read_text(encoding='utf8')) if args.quality else None
if quality:
    assert quality['sourceSha256'] == source_hash
    quality = {item['junctionId']: item for item in quality['candidates']}


def closure(seed):
    ids, jids = set(seed), set()
    while True:
        added = {index[r]['junction'] for r in ids if index[r]['junction'] in junctions} - jids
        signal_roads = {signal_owner[sid] for rid in ids for sid in road_meta[rid]['signalReferences'] if sid in signal_owner} - ids
        if not added and not signal_roads:
            break
        jids.update(added)
        for jid in added:
            ids.update(junction_roads[jid])
        ids.update(signal_roads)
    return ids, jids


definitions = [
    {'id': 'junction-t', 'label': 'T 字路口', 'parent': 'junction'},
    {'id': 'junction-y', 'label': 'Y 形路口', 'parent': 'junction'},
    {'id': 'junction-cross', 'label': '十字路口', 'parent': 'junction'},
    {'id': 'junction-skew', 'label': 'X 形斜交路口', 'parent': 'junction'},
    {'id': 'junction-multi', 'label': '五进口及以上', 'parent': 'junction'},
    {'id': 'junction-merge', 'label': '分合流与锐角接入', 'parent': 'junction'},
    {'id': 'roundabout-underpass', 'label': '环岛与下穿组合', 'parent': 'roundabout'},
    {'id': 'elevated-interchange', 'label': '完整立交与匝道群', 'parent': 'elevated'},
    {'id': 'other-network', 'label': '复合道路与环形连接', 'parent': 'other'},
    {'id': 'source-carla', 'label': 'CARLA 完整城镇', 'parent': 'other'},
]
families = {
    't': ('junction-t', 'T 字路口', 4),
    'y': ('junction-y', 'Y 形路口', 4),
    'cross': ('junction-cross', '十字路口', 4),
    'x': ('junction-skew', 'X 形斜交路口', 4),
    'multi': ('junction-multi', '多进口路口', 4),
    'merge': ('junction-merge', '分合流与锐角接入', 6),
}


def family(feature):
    if feature['extentMeters'] > 160:
        return None
    gaps, approaches = feature['gapsDegrees'], feature['approachCount']
    if approaches >= 5:
        return 'multi'
    if approaches == 3 and min(gaps) < 45 and max(gaps) >= 160:
        return 'merge'
    return feature['family'] if feature['family'] in families else None


existing_ids = {t['id'] for t in catalog['templates']}
seen = [set(t['roadIds']) for t in catalog['templates'] if t.get('source') == source.name]
candidates = collections.defaultdict(list)
for f in features:
    kind = family(f)
    if kind is None or 'source-j' + f['junctionId'] in existing_ids:
        continue
    ids, jids = closure(f['roadIds'])
    # This expansion covers individual at-grade features, never renamed bridge slices.
    if len(jids) != 1 or any(road_meta[r]['bridge'] for r in ids):
        continue
    byte_count = sum(road_meta[r]['bytes'] for r in ids)
    if byte_count > 900_000:
        continue
    connectors = [p for rid in members[f['junctionId']] for p in index[rid]['points']]
    if not connectors or max(p[2] for p in connectors) - min(p[2] for p in connectors) > 5:
        continue
    approaches = [index[r] for r in ids if index[r]['junction'] == '-1']
    counts = sorted(max(sum(l['type'] == 'driving' for l in s['lanes']) for s in r['sections']) for r in approaches if r['sections'])
    if not counts or not max(counts):
        continue
    position = [sum(p[k] for p in connectors) / len(connectors) for k in range(2)]
    signature = (f['approachCount'], tuple(counts), round(f['extentMeters'] / 20), round(min(f['gapsDegrees']) / 15))
    grade = quality.get(f['junctionId']) if quality else None
    if grade:
        assert grade['roadIds'] == sorted(ids), 'Quality report does not match the candidate road set.'
    if quality is not None and (not grade or grade['issueCount'] or grade['routableComponents'] != 1):
        continue
    candidates[kind].append({'feature': f, 'roads': sorted(ids), 'junctions': sorted(jids), 'bytes': byte_count,
                             'position': position, 'signature': signature, 'laneCounts': counts, 'quality': grade})

if args.candidate_report:
    pathlib.Path(args.candidate_report).write_text(json.dumps({'sourceSha256': source_hash,
        'candidates': [dict(item, family=kind) for kind, pool in candidates.items() for item in pool]}, ensure_ascii=False), encoding='utf8')
    print(json.dumps({'candidateCounts': {kind: len(pool) for kind, pool in candidates.items()}, 'output': args.candidate_report}))
    raise SystemExit(0)

# Greedy farthest-first selection searches all eligible junctions. Diversity is
# measured against already chosen examples, with a penalty for duplicate shapes.
selected = []
for kind, (tag, label, limit) in families.items():
    pool = sorted(candidates[kind], key=lambda c: c['feature']['junctionId'])
    chosen, signatures = [], set()
    for _ in range(limit):
        eligible = [c for c in pool if not any(len(set(c['roads']) & old) / len(set(c['roads']) | old) > .55 for old in seen)]
        if not eligible:
            break
        def score(c):
            distance = min((math.dist(c['position'], d['position']) for d in chosen), default=1000)
            novelty = 1 if c['signature'] not in signatures else .1
            return (novelty, min(distance, 5000), len(set(c['laneCounts'])), -c['bytes'])
        best = max(eligible, key=score)
        pool.remove(best); chosen.append(best); seen.append(set(best['roads'])); signatures.add(best['signature'])
        f = best['feature']
        best.update({'id': 'source-j' + f['junctionId'], 'category': 'junction', 'tags': [tag],
                     'name': (str(f['approachCount']) + ' 进口路口' if kind == 'multi' else label) + ' · 源路口 ' + f['junctionId']})
        selected.append(best)
plan = {
    'source': source.name, 'sourceSha256': source_hash, 'sourceBytes': source.stat().st_size,
    'totalRoads': len(index), 'totalJunctions': len(features), 'familyCounts': analysis['counts'],
    'approachCounts': dict(collections.Counter(f['approachCount'] for f in features)),
    'eligibleCounts': {k: len(v) for k, v in candidates.items()},
    'selectionCounts': dict(collections.Counter(c['tags'][0] for c in selected)),
    'selected': selected, 'estimatedXmlBytes': sum(c['bytes'] for c in selected),
    'method': 'Complete-source junction scan; full-road and touched-junction closure; zero lane-graph errors and one weak component of routable roads; diverse lane, angle and location sampling; geometric classifications are inferred, not surveyed.',
}
(work / 'expansion-plan.json').write_text(json.dumps(plan, ensure_ascii=False, indent=2), encoding='utf8')
print(json.dumps({k: v for k, v in plan.items() if k != 'selected'}, ensure_ascii=False))
if not args.write:
    raise SystemExit(0)

assert quality is not None, 'Writing requires a lane-level quality report; run audit-source-template-candidates.mjs first.'
baseline = {t['id']: {suffix: hashlib.sha256((out / (t['id'] + suffix)).read_bytes()).hexdigest()
                     for suffix in ['.json', '.svg']} for t in catalog['templates']}
(work / 'baseline-payload-hashes.json').write_text(json.dumps(baseline, indent=2), encoding='utf8')

wanted = set(r for item in selected for r in item['roads'])
raw_roads = {}
for _, node in E.iterparse(source, events=['end']):
    if node.tag == 'road':
        if node.get('id') in wanted:
            raw_roads[node.get('id')] = E.tostring(node, encoding='unicode')
        node.clear()
    elif node.tag == 'junction':
        node.clear()

new_entries = []
for item in selected:
    root = E.Element('OpenDRIVE')
    E.SubElement(root, 'header', revMajor='1', revMinor='6', name=item['name'])
    ids, jids = set(item['roads']), set(item['junctions'])
    cuts, audit = [], {}
    for rid in item['roads']:
        road = E.fromstring(raw_roads[rid])
        audit[rid] = {'lanesSha256': hashlib.sha256(E.tostring(road.find('lanes'))).hexdigest(), 'junction': road.get('junction')}
        for link in list(road.findall('link/*')):
            if link.get('elementId') in (ids if link.get('elementType') == 'road' else jids):
                continue
            cuts.append({'roadId': rid, 'side': link.tag, **link.attrib})
            road.find('link').remove(link)
            sections = road.findall('lanes/laneSection')
            if sections:
                for lane_link in sections[0 if link.tag == 'predecessor' else -1].findall('./*/lane/link'):
                    for ref in list(lane_link):
                        if ref.tag == link.tag:
                            lane_link.remove(ref)
        root.append(road)
    for jid in item['junctions']:
        root.append(E.fromstring(junctions[jid]))
    points = [p for rid in item['roads'] for p in index[rid]['points']]
    center = dict(zip(['x', 'y', 'z'], [(min(p[k] for p in points) + max(p[k] for p in points)) / 2 for k in range(3)]))
    feature = item['feature']
    evidence = {'method': 'approach-heading-and-connectivity', 'inferred': True, 'sourceJunctionId': feature['junctionId'],
                'approachCount': feature['approachCount'], 'gapsDegrees': feature['gapsDegrees'], 'extentMeters': feature['extentMeters'],
                'approachDrivingLaneCounts': item['laneCounts'], 'completeJunction': True,
                'connectivity': {key: item['quality'][key] for key in ['issueCount', 'routableComponents', 'routableRoads', 'openCount']}}
    payload = {'id': item['id'], 'name': item['name'], 'category': item['category'], 'tags': item['tags'], 'source': source.name,
               'sourceSha256': source_hash, 'center': center, 'roadIds': item['roads'], 'junctionIds': item['junctions'],
               'boundaryPorts': cuts, 'sourceAudit': audit, 'classificationEvidence': evidence,
               'evidence': '几何分型为推断；源道路、全部车道段、路口连接与高程原样保留，仅移除已列明的外围连接。',
               'xml': E.tostring(root, encoding='unicode'), 'thumbnail': '/templates/' + item['id'] + '.svg'}
    target = out / (item['id'] + '.json')
    assert not target.exists() or item['id'] in previous_added, 'Refusing to overwrite existing template: ' + str(target)
    target.write_text(json.dumps(payload, ensure_ascii=False), encoding='utf8')
    xs, ys = [p[0] for p in points], [p[1] for p in points]
    x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
    scale = 440 / max(x1 - x0, y1 - y0, 1)
    paths = []
    for rid in item['roads']:
        r = index[rid]
        lanes = max((sum(l['width'] for l in s['lanes']) for s in r['sections']), default=3.5)
        d = ' '.join(('M' if i == 0 else 'L') + f'{30 + (p[0] - x0) * scale:.2f},{30 + (y1 - p[1]) * scale:.2f}' for i, p in enumerate(r['points']))
        paths.append(f'<path d="{d}" stroke="#465961" stroke-width="{max(1, lanes * scale):.2f}"/><path d="{d}" stroke="#e8e3b7" stroke-width=".45"/>')
    (out / (item['id'] + '.svg')).write_text('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 500"><rect width="500" height="500" fill="#afc6a8"/><g fill="none" stroke-linejoin="round">' + ''.join(paths) + '</g></svg>', encoding='utf8')
    new_entries.append({k: v for k, v in payload.items() if k not in ['xml', 'sourceAudit', 'boundaryPorts']})

retained = {entry['id'] for entry in new_entries}
for key in previous_added - retained:
    for suffix in ['.json', '.svg']:
        target = out / (key + suffix)
        assert target.resolve().parent == out.resolve() and key not in baseline
        if target.exists():
            target.unlink()

by_junction = {f['junctionId']: f for f in features}
for entry in catalog['templates']:
    if entry.get('source') != source.name:
        entry['tags'] = ['source-carla']
    elif entry['category'] == 'junction':
        f = by_junction.get(entry['id'].removeprefix('source-j'))
        if f and f['family'] in families:
            entry['tags'] = [families[f['family']][0]]
    else:
        entry['tags'] = [{'roundabout': 'roundabout-underpass', 'elevated': 'elevated-interchange', 'other': 'other-network'}[entry['category']]]
catalog['templates'].extend(new_entries)
catalog['counts'] = dict(collections.Counter(t['category'] for t in catalog['templates']))
catalog['categoryDefinitions'] = definitions
catalog['expansionAnalysis'] = {k: v for k, v in plan.items() if k not in ['selected', 'source']}
catalog['expansionAnalysis']['addedTemplateIds'] = [t['id'] for t in new_entries]
catalog_path.write_text(json.dumps(catalog, ensure_ascii=False, indent=2), encoding='utf8', newline='\n')
for key, hashes in baseline.items():
    for suffix, digest in hashes.items():
        assert hashlib.sha256((out / (key + suffix)).read_bytes()).hexdigest() == digest, 'Existing payload changed: ' + key
assert hashlib.file_digest(source.open('rb'), 'sha256').hexdigest() == source_hash
print(json.dumps({'written': len(new_entries), 'catalogCount': len(catalog['templates']), 'sourceUnchanged': True}, ensure_ascii=False))
