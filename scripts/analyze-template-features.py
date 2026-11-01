"""Measure complete junction approaches; do not promote arbitrary road slices to templates."""
import argparse, collections, hashlib, json, math, pathlib, xml.etree.ElementTree as E
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--source',default='chongqing_10km_repaired.xodr')
parser.add_argument('--output',default='src/web/templates/feature-analysis.json')
parser.add_argument('--all',action='store_true',help='Retain every measured junction instead of only display examples.')
args=parser.parse_args()
source=pathlib.Path(args.source)
roads={};junctions={}
def endpoint(g,end=False):
 a=g.attrib;h=float(a['hdg']);length=float(a['length']);x=float(a['x']);y=float(a['y']);shape=list(g)[0];p=shape.attrib
 if not end:return [x,y,h]
 if shape.tag=='line':return [x+length*math.cos(h),y+length*math.sin(h),h]
 if shape.tag=='arc':
  k=float(p['curvature'])
  if abs(k)<1e-12:return [x+length*math.cos(h),y+length*math.sin(h),h]
  return [x+(math.sin(h+k*length)-math.sin(h))/k,y-(math.cos(h+k*length)-math.cos(h))/k,h+k*length]
 if shape.tag=='paramPoly3':
  t=1 if p.get('pRange')=='normalized' else length
  def value(axis):return sum(float(p.get(k+axis,0))*t**i for i,k in enumerate(['a','b','c','d']))
  def slope(axis):return sum(i*float(p.get(k+axis,0))*t**(i-1) for i,k in enumerate(['a','b','c','d']) if i)
  u,v=value('U'),value('V');return [x+u*math.cos(h)-v*math.sin(h),y+u*math.sin(h)+v*math.cos(h),h+math.atan2(slope('V'),slope('U'))]
 return None
for _,e in E.iterparse(source,events=['end']):
 if e.tag=='road':
  gs=e.findall('planView/geometry');p=endpoint(gs[0]);q=endpoint(gs[-1],True);z=e.find('elevationProfile/elevation')
  roads[e.get('id')]={'junction':e.get('junction','-1'),'name':e.get('name',''),'length':float(e.get('length')),'start':p,'end':q,'z':float(z.get('a')) if z is not None else 0,'bridge':bool(e.findall('.//bridge')),'links':{n.tag:n.attrib for n in e.findall('link/*')}};e.clear()
 elif e.tag=='junction':junctions[e.get('id')]=[n.attrib for n in e.findall('connection')];e.clear()
members=collections.defaultdict(list)
for rid,r in roads.items():
 if r['junction']!='-1':members[r['junction']].append(rid)
features=[]
for jid,connections in junctions.items():
 ids=members[jid];ends=[];external=set()
 for c in connections:external.add(c.get('incomingRoad'))
 for rid in ids:
  for link in roads[rid]['links'].values():
   if link.get('elementType')=='road':external.add(link.get('elementId'))
 for rid in external:
  r=roads.get(rid)
  if not r or r['junction']!='-1':continue
  for side,link in r['links'].items():
   if link.get('elementType')=='junction' and link.get('elementId')==jid:
    p=r['start' if side=='predecessor' else 'end']
    if p:ends.append((rid,(p[2]+(math.pi if side=='successor' else 0))%(2*math.pi),p))
 bearings=[]
 for _,angle,_ in sorted(ends,key=lambda v:v[1]):
  if not any(abs(math.atan2(math.sin(angle-b),math.cos(angle-b)))<math.radians(22) for b in bearings):bearings.append(angle)
 bearings.sort();gaps=[math.degrees((bearings[(i+1)%len(bearings)]-a)%(2*math.pi)) for i,a in enumerate(bearings)] if bearings else []
 family='other'
 if len(gaps)==3:
  if 155<=max(gaps)<=205:family='t'
  elif all(85<=g<=150 for g in gaps):family='y'
 if len(gaps)==4:
  if all(70<=g<=110 for g in gaps):family='cross'
  elif all(30<=g<=150 for g in gaps) and max(gaps)-min(gaps)>35:family='x'
 points=[p for _,_,p in ends];extent=max([math.hypot(p[0]-q[0],p[1]-q[1]) for p in points for q in points] or [0])
 if extent>160 or not ids:family='other'
 features.append({'junctionId':jid,'family':family,'approachCount':len(bearings),'gapsDegrees':[round(g,1) for g in gaps],'extentMeters':round(extent,1),'roadIds':sorted(set(ids)|{r for r,_,_ in ends}),'status':'geometry-inferred; not a source-copy template'})
report={'source':source.name,'sha256':hashlib.file_digest(source.open('rb'),'sha256').hexdigest(),'counts':dict(collections.Counter(f['family'] for f in features)),'explicitBridgeRoads':sum(r['bridge'] for r in roads.values()),'examples':{k:[f for f in features if f['family']==k][:12] for k in ['t','y','cross','x']},'unclassifiedCount':sum(f['family']=='other' for f in features),'limits':'Approach headings identify planar features only. Interchanges and roundabouts require a complete multi-junction assembly; do not label individual bridge roads as complete interchanges. Standard presets derive from the supplied reference images, not exact source road copies.'}
if args.all:report['features']=features
destination=pathlib.Path(args.output);destination.parent.mkdir(parents=True,exist_ok=True)
destination.write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps({k:v for k,v in report.items() if k not in ['examples','limits','features']},ensure_ascii=False))
