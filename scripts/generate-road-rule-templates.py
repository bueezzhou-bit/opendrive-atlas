import json, math, shutil
from pathlib import Path
from xml.sax.saxutils import escape as esc
ROOT=Path(__file__).resolve().parents[1]
BASE=ROOT/'src/web/assets/scenario-library'
RULES=json.loads((BASE/'road-rules-outline.json').read_text(encoding='utf8'))
OUT=BASE/'road-rules'
OUT.mkdir(exist_ok=True)
if any(OUT.glob('RR-*/map-source.json')):
 raise SystemExit('Matched rule packages already exist. Generate into an isolated workspace; do not overwrite verified maps or evidence.')
def node(tag,attrs='',body=''): return f'<{tag} {attrs}>{body}</{tag}>'
def pose(x,y,z=0,h=0):return f'<Position><WorldPosition x="{x:.4f}" y="{y:.4f}" z="{z:.4f}" h="{h:.6f}"/></Position>'
def actor(name,kind='car'):
 return f'<ScenarioObject name="{name}"><CatalogReference catalogName="RuleActors" entryName="{kind}"/></ScenarioObject>'
catalog='''<?xml version="1.0" encoding="UTF-8"?><OpenSCENARIO><FileHeader revMajor="1" revMinor="3" date="2026-11-11T00:00:00" description="Rule template actors" author="Atlas"/><Catalog name="RuleActors">'''
for name,cat,length,width,height in [('car','car',4.5,1.8,1.5),('emergency','car',4.8,1.9,1.7),('delivery','van',2.5,1.2,1.8),('worktruck','truck',6,2.1,2.8),('bicycle','bicycle',1.8,.6,1.6)]:
 catalog+=f'<Vehicle name="{name}" vehicleCategory="{cat}"><ParameterDeclarations/><BoundingBox><Center x="0" y="0" z="{height/2}"/><Dimensions width="{width}" length="{length}" height="{height}"/></BoundingBox><Performance maxSpeed="40" maxAcceleration="5" maxDeceleration="10"/><Axles><FrontAxle maxSteering=".5" wheelDiameter=".6" trackWidth="1.4" positionX="1.2" positionZ=".3"/><RearAxle maxSteering="0" wheelDiameter=".6" trackWidth="1.4" positionX="-1.2" positionZ=".3"/></Axles><Properties/></Vehicle>'
catalog+='<Pedestrian name="person" model="pedestrian" mass="75" pedestrianCategory="pedestrian"><ParameterDeclarations/><BoundingBox><Center x="0" y="0" z=".85"/><Dimensions width=".5" length=".5" height="1.7"/></BoundingBox><Properties/></Pedestrian></Catalog></OpenSCENARIO>'
def road(identifier,x,y,heading,length=220,width=3.5,special=''):
 lane=lambda i:f'<lane id="{i}" type="driving" level="false"><link/><width sOffset="0" a="{width}" b="0" c="0" d="0"/><roadMark sOffset="0" type="solid" weight="standard" color="white" width=".12"/></lane>'
 return f'<road name="Rule road {identifier}" length="{length}" id="{identifier}" junction="-1"><link/><type s="0" type="town"><speed max="30" unit="km/h"/></type><planView><geometry s="0" x="{x}" y="{y}" hdg="{heading}" length="{length}"><line/></geometry></planView><elevationProfile/><lateralProfile/><lanes><laneSection s="0"><left>{lane(1)}</left><center><lane id="0" type="none" level="false"><roadMark sOffset="0" type="solid" color="yellow" width=".12"/></lane></center><right>{lane(-1)}</right></laneSection></lanes>{special}</road>'
def light(kind,mode='on'):
 return f'<PrivateAction><AppearanceAction><LightStateAction transitionTime="0"><LightType><VehicleLight vehicleLightType="{kind}"/></LightType><LightState mode="{mode}" luminousIntensity="1"/></LightStateAction></AppearanceAction></PrivateAction>'
def interpolate(path,t):
 a=next((i for i in range(len(path)-1) if t<=path[i+1][0]),len(path)-2)
 t0,x0,y0=path[a];t1,x1,y1=path[a+1];v=max(0,min(1,(t-t0)/(t1-t0)))
 return x0+(x1-x0)*v,y0+(y1-y0)*v
entries=[]
for item in RULES:
 n=int(item['id'][3:]);folder=OUT/item['id'];folder.mkdir(exist_ok=True)
 title=item['title'];actors=[('Ego','delivery' if n>=105 else 'car')];paths={}
 cross=n in [17,18,19,20,34,35,36,37,38,41,69,71,72,73,74,75,76,77,78,79,80,81,83,84]
 stop=n in [3,5,6,25,27,33,36,40,42,43,73,81,83,84,94,108,111]
 yield_to=n in [22,23,24,28,29,37,60,61,66,74,75,76,79,80,103,104]
 features=[]
 if cross: features.append('几何交叉口')
 if n in [42,43,44,52]: features.append('铁路道口位置标识')
 if n in [22,23,24,83,98]:features.append('人行横道位置标识')
 if n in [2,51,106,109]:features.append('专用车道位置标识')
 if n in [29,99,104]:features.append('施工作业区位置标识')
 if n in [31]:features.append('停车泊位')
 if n in [64,65,68,95,96,97,100,101,105]:features.append(title)
 path=[(0,15,-1.75),(12,75,-1.75)]
 if stop:path=[(0,15,-1.75),(3,30,-1.75),(5,34,-1.75),(12,34,-1.75)]
 elif yield_to:path=[(0,15,-1.75),(3,30,-1.75),(6,30,-1.75),(12,60,-1.75)]
 elif n==35:path=[(0,73,-1.75),(12,133,-1.75)]
 elif n in [38,74]:path=[(0,15,-1.75),(4,35,-1.75),(6,35,-1.75),(8,40,-5),(12,40,-25)]
 elif n in [71,75,79]:path=[(0,15,-1.75),(4,35,-1.75),(7,35,-1.75),(9,43,0),(12,43,18)]
 elif n==67:path=[(0,30,-1.75),(3,30,-1.75),(8,20,-1.75),(12,20,-1.75)]
 elif n in [26,31,32,86]:path=[(0,15,-1.75),(5,35,-1.75),(8,42,-4.5),(12,42,-4.5)]
 elif n in [45,57,85]:path=[(0,15,-1.75),(3,30,-1.75),(6,45,-5.25),(12,75,-5.25)]
 elif n==66:path=[(0,15,-1.75),(5,35,-1.75),(8,42,1.75),(12,20,1.75)]
 elif n==70:
  path=[(0,15,-1.75),(3,35,-1.75)]+[(3+i*.75,45-10*math.cos(i*math.pi/6),-1.75+10*math.sin(i*math.pi/6)) for i in range(1,13)]
 elif n in [53,54,61,91,92]:
  path=[(i,15+i*4,-1.75+3*math.sin(i*math.pi/12)) for i in range(13)]
 paths['Ego']=path
 if yield_to or n in [3,23,24,37]:
  ped=n in [3,22,23,24,37,66];name='TrafficOfficer' if n==3 else 'CrossingPedestrian' if ped else 'PriorityVehicle'
  actors.append((name,'person' if ped else 'emergency' if n==28 else 'worktruck' if n in [29,104] else 'car'))
  paths[name]=[(0,40,-7 if ped else -18),(3,40,-4),(7,40,6),(12,40,16)]
 if n in [12,13,15,21,58,82,90]:
  actors.append(('LeadVehicle','emergency' if n==15 else 'car'));paths['LeadVehicle']=[(0,32,-1.75),(12,92,-1.75)]
 if n in [14,59,62,63]:
  actors.append(('Oncoming','bicycle' if n==63 else 'car'));paths['Oncoming']=[(0,100,1.75),(12,40,1.75)]
 if n==107:
  actors.append(('OtherDelivery','delivery'));paths['OtherDelivery']=[(0,32,-1.75),(12,92,-1.75)]
 signals=n in [17,34,35,36,38,39,40,41,42,43,44,73]
 signalState='red' if stop else 'yellow' if n==35 else 'yellow flashing' if n==41 else 'green'
 marker=f'<objects><object id="marker" name="{esc(title)}" s="40" t="-5" zOffset="0" hdg="0" type="none" orientation="none" length="1" width=".1" height="1.5"/></objects>'
 signal='<signals><signal id="1" s="45" t="-4" zOffset="3" name="_Sg12" dynamic="yes" orientation="+" hOffset="0" country="OpenDRIVE" type="1000001" subtype="-1" value="0" height="1" width=".3"/></signals>' if signals else ''
 mapXml='<?xml version="1.0" encoding="UTF-8"?><OpenDRIVE><header revMajor="1" revMinor="4" name="'+item['id']+'" version="1.0" date="2026-11-11" north="100" south="-100" east="220" west="0"/>'+road('1',0,0,0,width=7 if n in [26,31,32,45,57,66,67,85,86] else 3.5,special=marker)+(road('2',42,-80,math.pi/2,160) if cross or yield_to else '')+'</OpenDRIVE>'
 private=''
 for name,kind in actors:
  x,y=interpolate(paths[name],0)
  private+=f'<Private entityRef="{name}"><PrivateAction><TeleportAction>{pose(x,y)}</TeleportAction></PrivateAction>'
  if name=='Ego':
   if n in [9,62,63,72,87,88,90,91]:private+=light('lowBeam')
   if n in [11,55,89]:private+=light('fogLights')
   if n==85:private+=light('indicatorLeft')
   if n in [26,86]:private+=light('indicatorRight')
   if n in [25,27,33]:private+=light('warningLights')
  private+='</Private>'
 story=''
 for name,kind in actors:
  points=paths[name];vertices=''
  for i,(t,x,y) in enumerate(points):
   before=points[max(0,i-1)];after=points[min(len(points)-1,i+1)];heading=0 if n==67 else math.atan2(after[2]-before[2],after[1]-before[1]);
   vertices+=f'<Vertex time="{t}">{pose(x,y,h=heading)}</Vertex>'
  action=f'<PrivateAction><RoutingAction><FollowTrajectoryAction><Trajectory name="{item["id"]}-{name}" closed="false"><Shape><Polyline>{vertices}</Polyline></Shape></Trajectory><TimeReference><Timing domainAbsoluteRelative="absolute" scale="1" offset="0"/></TimeReference><TrajectoryFollowingMode followingMode="position"/></FollowTrajectoryAction></RoutingAction></PrivateAction>'
  trigger='<StartTrigger><ConditionGroup><Condition name="Begin" delay="0" conditionEdge="none"><ByValueCondition><SimulationTimeCondition value="0" rule="greaterOrEqual"/></ByValueCondition></Condition></ConditionGroup></StartTrigger>'
  story+=f'<Act name="Act-{name}"><ManeuverGroup name="Group-{name}" maximumExecutionCount="1"><Actors selectTriggeringEntities="false"><EntityRef entityRef="{name}"/></Actors><Maneuver name="Maneuver-{name}"><Event name="ReferenceMotion-{name}" priority="overwrite"><Action name="Trajectory-{name}">{action}</Action>{trigger}</Event></Maneuver></ManeuverGroup>{trigger}<StopTrigger/></Act>'
 globalInit=f'<GlobalAction><InfrastructureAction><TrafficSignalAction><TrafficSignalStateAction name="1" state="{signalState}"/></TrafficSignalAction></InfrastructureAction></GlobalAction>' if signals else ''
 xml=f'<?xml version="1.0" encoding="UTF-8"?><OpenSCENARIO><FileHeader revMajor="1" revMinor="3" date="2026-11-11T00:00:00" description="{esc(title)} reference episode" author="Atlas"/><ParameterDeclarations><ParameterDeclaration name="RuleItemId" parameterType="string" value="{item["id"]}"/></ParameterDeclarations><CatalogLocations><VehicleCatalog><Directory path="."/></VehicleCatalog><PedestrianCatalog><Directory path="."/></PedestrianCatalog></CatalogLocations><RoadNetwork><LogicFile filepath="map.xodr"/></RoadNetwork><Entities>{"".join(actor(*a) for a in actors)}</Entities><Storyboard><Init><Actions>{globalInit}{private}</Actions></Init><Story name="RuleReference">{story}</Story><StopTrigger><ConditionGroup><Condition name="End" delay="0" conditionEdge="none"><ByValueCondition><SimulationTimeCondition value="12" rule="greaterThan"/></ByValueCondition></Condition></ConditionGroup></StopTrigger></Storyboard></OpenSCENARIO>'
 # Explicit stimulus specification accompanies every executable reference episode.
 notes=['速度、位置和时序为工程示例设定。','轨迹为预先编排的参考行为，测评时需接入被测系统控制。']
 if n in [3,27,39,40,42,43,94,95,108,111]:notes.append('手势、报警、特定灯型、车门、喇叭或运行条件信号需测评接口接入；可视化以参与者或场地标识表示输入位置。')
 if n in [9,11,53,54,55,56,61,72,87,88,89,91,92,102,111]:notes.append('特殊天气、坡度、窄桥和漫水等条件需进一步布置对应环境与物理参数。当前地图为参考轨迹承载路面。')
 spec={**item,'actors':[a[0] for a in actors],'features':features,'expectedBehavior':title,'engineeringNotes':notes,'referencePaths':paths}
 for filename,data in [('map.xodr',mapXml),('scene.xosc',xml),('RuleActors.xosc',catalog),('specification.json',json.dumps(spec,ensure_ascii=False,indent=2))]:(folder/filename).write_text(data,encoding='utf8')
 entries.append(spec)
(OUT/'specifications.json').write_text(json.dumps(entries,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
print('Generated reference episode packages',len(entries))
