"""Extract whole source roads and complete junctions; retain a boundary/source audit."""
import collections, hashlib, html, json, math, pathlib, xml.etree.ElementTree as E

source = pathlib.Path('chongqing_10km_repaired.xodr')
out = pathlib.Path('src/web/templates')
# A local-source rebuild must not erase independently licensed external maps.
previous = json.loads((out/'source-catalog.json').read_text(encoding='utf8')) if (out/'source-catalog.json').exists() else {}
external = [t for t in previous.get('templates',[]) if t.get('source') != source.name]
index = {r['id']: r for r in json.loads(pathlib.Path('output/template-review/source-index.json').read_text(encoding='utf8'))}
roads, junctions, members, adjacent = {}, {}, collections.defaultdict(set), collections.defaultdict(set)
for _, e in E.iterparse(source, events=['end']):
    if e.tag == 'road':
        roads[e.get('id')] = E.tostring(e, encoding='unicode')
        members[e.get('junction')].add(e.get('id'))
        e.clear()
    elif e.tag == 'junction':
        junctions[e.get('id')] = E.tostring(e, encoding='unicode')
        e.clear()
jroads = {}
for jid, raw in junctions.items():
    ids = set(members[jid])
    for c in E.fromstring(raw).findall('connection'):
        ids.update(c.get(k) for k in ['incomingRoad', 'connectingRoad', 'linkedRoad'] if c.get(k) in roads)
    for rid in list(ids):
        ids.update(l['elementId'] for l in index[rid]['links'] if l['elementType'] == 'road' and l['elementId'] in roads)
    jroads[jid] = ids
    for rid in ids:
        adjacent[rid].update(ids - {rid})
for rid, r in index.items():
    for l in r['links']:
        if l['elementType'] == 'road' and l['elementId'] in roads:
            adjacent[rid].add(l['elementId']); adjacent[l['elementId']].add(rid)

catalog, seen = [], []
def archive(core, category, title, seed):
    ids = set(core)
    # A touched connector always brings its entire junction, including every approach.
    jids = set()
    while True:
        added = {index[r]['junction'] for r in ids if index[r]['junction'] in junctions} - jids
        if not added: break
        jids.update(added)
        for jid in added: ids.update(jroads[jid])
    if any(len(ids & old) / len(ids | old) > .72 for old in seen): return
    seen.append(ids)
    points = [p for rid in ids for p in index[rid]['points']]
    center = dict(zip(['x','y','z'], [(min(p[k] for p in points)+max(p[k] for p in points))/2 for k in range(3)]))
    root = E.Element('OpenDRIVE'); E.SubElement(root, 'header', revMajor='1', revMinor='6', name=title)
    cuts, audit = [], {}
    for rid in sorted(ids):
        node = E.fromstring(roads[rid]); audit[rid] = {'lanesSha256': hashlib.sha256(E.tostring(node.find('lanes'))).hexdigest(), 'junction': node.get('junction')}
        link = node.find('link')
        if link is not None:
            for l in list(link):
                if l.get('elementId') not in (ids if l.get('elementType') == 'road' else jids):
                    cuts.append({'roadId':rid, 'side':l.tag, **l.attrib}); link.remove(l)
                    sections = node.findall('lanes/laneSection')
                    if sections:
                        for lane in sections[0 if l.tag == 'predecessor' else -1].findall('./*/lane'):
                            ll = lane.find('link')
                            if ll is not None:
                                for ref in list(ll):
                                    if ref.tag == l.tag: ll.remove(ref)
        root.append(node)
    for jid in sorted(jids): root.append(E.fromstring(junctions[jid]))
    key = 'source-' + seed
    xml = E.tostring(root, encoding='unicode')
    if len(xml.encode()) > 15*1024*1024: raise ValueError('Oversized feature '+key)
    payload = {'id':key,'name':title,'category':category,'source':source.name,'center':center,'roadIds':sorted(ids),'junctionIds':sorted(jids),'boundaryPorts':cuts,'sourceAudit':audit,'evidence':'源道路、全部车道段、路口连接与高程原样保留；仅移除已列明的模板外围连接。','xml':xml,'thumbnail':'/templates/'+key+'.svg'}
    (out/(key+'.json')).write_text(json.dumps(payload,ensure_ascii=False),encoding='utf8')
    xs=[p[0] for p in points];ys=[p[1] for p in points]; x0,x1=min(xs),max(xs);y0,y1=min(ys),max(ys); scale=440/max(x1-x0,y1-y0,1)
    paths=[]
    for rid in sorted(ids):
        r=index[rid]; lanes=max(sum(l['width'] for l in s['lanes']) for s in r['sections']) if r['sections'] else 3.5
        d=' '.join(('M' if i==0 else 'L')+f'{30+(p[0]-x0)*scale:.2f},{30+(y1-p[1])*scale:.2f}' for i,p in enumerate(r['points']))
        paths.append(f'<path d="{d}" stroke="#465961" stroke-width="{max(1,lanes*scale):.2f}"/><path d="{d}" stroke="#e8e3b7" stroke-width=".45"/>')
    (out/(key+'.svg')).write_text('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 500"><rect width="500" height="500" fill="#afc6a8"/><g fill="none" stroke-linejoin="round">'+''.join(paths)+'</g></svg>',encoding='utf8')
    catalog.append({k:v for k,v in payload.items() if k not in ['xml','sourceAudit','boundaryPorts']})

features=json.loads((out/'feature-analysis.json').read_text(encoding='utf8'))
labels={'t':'T 字路口','y':'Y 形路口','cross':'十字路口','x':'X 形路口'}
for family, examples in features['examples'].items():
    signatures=set()
    for f in examples:
        ids=set(f['roadIds']); approaches=[index[r] for r in ids if index[r]['junction']=='-1']
        signature=tuple(sorted(tuple(sum(l['type']=='driving' for l in s['lanes']) for s in r['sections']) for r in approaches))
        if signature in signatures: continue
        signatures.add(signature)
        archive(ids,'junction',labels[family]+f' · 源路口 {f["junctionId"]}', 'j'+f['junctionId'])
        if len(signatures)>=3: break

# Hairpin/loop ramps form seeds. Group nearby loops before selecting the complete connected structure.
loops=[r for r in index.values() if abs(r['turn'])>3.5 and 70<r['length']<1600]
centers={r['id']:[sum(p[k] for p in r['points'])/len(r['points']) for k in range(2)] for r in loops}
pending=set(centers)
while pending:
    seed=min(pending); cluster={seed}; queue=[seed];pending.remove(seed)
    while queue:
        a=queue.pop()
        near={b for b in pending if math.dist(centers[a],centers[b])<650}
        pending-=near;cluster|=near;queue.extend(near)
    cx,cy=[sum(centers[r][k] for r in cluster)/len(cluster) for k in range(2)]
    radius=max(450,max(math.dist([cx,cy],centers[r]) for r in cluster)+350)
    spatial={rid for rid,r in index.items() if any(math.hypot(p[0]-cx,p[1]-cy)<radius for p in r['points'])}
    component=set(cluster);queue=list(cluster)
    while queue:
        new=(adjacent[queue.pop()] & spatial)-component;component|=new;queue.extend(new)
    bridge=any('<bridge ' in roads[r] for r in component)
    name=next((index[r]['name'] for r in sorted(cluster) if index[r]['name']), '重庆道路')
    category='elevated' if bridge or '立交' in name else 'other'
    shapes={'225716':'四叶苜蓿叶立交','250176':'多主线复合立交','230512':'双环匝道立交','224164':'双环匝道立交','257986':'非对称多层立交','258160':'城市快速路立交','273779':'环形集散立交','274274':'斜交匝道立交','250293':'沿线双环匝道','250269':'沿线回转连接','271046':'双环交叉结构'}
    title=shapes.get(seed,'立交路网' if category=='elevated' else '复合道路结构')+f' · {name} · {seed}'
    archive(component,category,title,'c'+seed)

for group in json.loads(pathlib.Path('output/template-review/circle-seeds.json').read_text(encoding='utf8')):
    ring={v['id'] for v in group}
    if sum(index[r]['junction']=='-1' for r in ring)<3: continue
    cx,cy,radius=[sum(v[k] for v in group)/len(group) for k in ['x','y','r']]
    ring_z=sum(p[2] for r in ring for p in index[r]['points'])/sum(len(index[r]['points']) for r in ring)
    crossings={rid for rid,r in index.items() if rid not in ring and any(math.hypot(p[0]-cx,p[1]-cy)<radius*.65 and abs(p[2]-ring_z)>2.5 for p in r['points'])}
    if not crossings: continue  # Ordinary roundabouts remain in the custom-roundabout editor.
    spatial={rid for rid,r in index.items() if any(math.hypot(p[0]-cx,p[1]-cy)<radius+140 for p in r['points'])}
    component=ring|crossings;queue=list(component)
    while queue:
        new=(adjacent[queue.pop()] & spatial)-component;component|=new;queue.extend(new)
    key=min(ring)
    category='roundabout' if key in ['251155','253193'] else 'elevated' if key=='248276' else 'other'
    label='环岛与下穿' if category=='roundabout' else '环形集散立交' if category=='elevated' else '沿线环形连接'
    archive(component,category,label+' · 源结构 '+key,'r'+key)

catalog.extend(external)
report={'source':source.name,'sha256':hashlib.file_digest(source.open('rb'),'sha256').hexdigest(),'counts':dict(collections.Counter(t['category'] for t in catalog)),'templates':catalog}
if previous.get('sources'): report['sources'] = previous['sources']
(out/'source-catalog.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf8')
print(json.dumps({'counts':report['counts'],'sizes':[(t['id'],len(t['roadIds']),len(t['junctionIds'])) for t in catalog]},ensure_ascii=False))
