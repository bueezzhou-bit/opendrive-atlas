import argparse,json,xml.etree.ElementTree as E,pathlib,collections,hashlib
parser=argparse.ArgumentParser(description='Verify source-faithful template content and closed road/junction references.')
parser.add_argument('--source',default='chongqing_10km_repaired.xodr')
parser.add_argument('--out',default='src/web/templates')
parser.add_argument('--report',default='output/template-review/source-audit.json')
args=parser.parse_args()
out=pathlib.Path(args.out);catalog=json.loads((out/'source-catalog.json').read_text(encoding='utf8'))
assert hashlib.file_digest(pathlib.Path(args.source).open('rb'),'sha256').hexdigest()==catalog['sha256'],'Source hash differs from catalog'
local=[t for t in catalog['templates'] if t.get('source')==catalog['source']]
sourceRoads={};sourceJunctions={};wanted=set(r for t in local for r in t['roadIds']);wantedJ=set(j for t in local for j in t['junctionIds'])
for _,e in E.iterparse(args.source,events=['end']):
 if e.tag=='road':
  if e.get('id') in wanted:sourceRoads[e.get('id')]=E.tostring(e,encoding='unicode')
  e.clear()
 elif e.tag=='junction':
  if e.get('id') in wantedJ:sourceJunctions[e.get('id')]=E.tostring(e,encoding='unicode')
  e.clear()
report=[]
for entry in local:
 t=json.loads((out/(entry['id']+'.json')).read_text(encoding='utf8'));root=E.fromstring(t['xml']);roads={r.get('id'):r for r in root.findall('road')};js={j.get('id'):j for j in root.findall('junction')}
 for rid,r in roads.items():
  original=E.fromstring(sourceRoads[rid]);ports=[p for p in t['boundaryPorts'] if p['roadId']==rid]
  for port in ports:
   link=original.find('link');link.remove(link.find(port['side']));ss=original.findall('lanes/laneSection')
   for l in ss[0 if port['side']=='predecessor' else -1].findall('./*/lane/link'):
    for ref in list(l):
     if ref.tag==port['side']:l.remove(ref)
  assert E.tostring(original)==E.tostring(r),(entry['id'],rid,'source mismatch')
  for l in r.findall('link/*'):assert l.get('elementId') in (roads if l.get('elementType')=='road' else js),(entry['id'],rid,'external ref')
 for jid,j in js.items():
  assert E.tostring(j)==E.tostring(E.fromstring(sourceJunctions[jid]))
  for c in j.findall('connection'):
   for key in ['incomingRoad','connectingRoad','linkedRoad']:
    if c.get(key):assert c.get(key) in roads,(entry['id'],jid,key)
 report.append(dict(id=entry['id'],roads=len(roads),junctions=len(js),boundaryPorts=len(t['boundaryPorts']),laneSections=sum(len(r.findall('lanes/laneSection')) for r in roads.values()),drivingLaneRecords=sum(len(r.findall("lanes/laneSection/*/lane[@type='driving']")) for r in roads.values()),junctionLaneLinks=sum(len(j.findall('connection/laneLink')) for j in js.values()),sourceMatch=True))
external=[]
for entry in catalog['templates']:
 if entry in local:continue
 t=json.loads((out/(entry['id']+'.json')).read_text(encoding='utf8'))
 assert hashlib.sha256(t['xml'].encode('utf8')).hexdigest()==t['sourceSha256'],(t['id'],'whole-source byte hash mismatch')
 assert not t['boundaryPorts'],(t['id'],'external complete map unexpectedly cropped')
 root=E.fromstring(t['xml']);roads={r.get('id'):r for r in root.findall('road')};js={j.get('id'):j for j in root.findall('junction')}
 assert set(roads)==set(t['roadIds']) and set(js)==set(t['junctionIds'])
 for r in roads.values():
  for l in r.findall('link/*'):assert l.get('elementId') in (roads if l.get('elementType')=='road' else js)
 for j in js.values():
  for c in j.findall('connection'):
   for key in ['incomingRoad','connectingRoad','linkedRoad']:
    if c.get(key):assert c.get(key) in roads
 external.append(dict(id=t['id'],sourceSha256=t['sourceSha256'],roads=len(roads),junctions=len(js),sourceMatch=True))
destination=pathlib.Path(args.report);destination.parent.mkdir(parents=True,exist_ok=True)
destination.write_text(json.dumps({'sourceSha256':catalog['sha256'],'templates':report,'externalTemplates':external},indent=2))
print('PASS',len(report),'local templates;',len(sourceRoads),'distinct original roads;',len(sourceJunctions),'distinct original junctions;',len(external),'complete external maps')
