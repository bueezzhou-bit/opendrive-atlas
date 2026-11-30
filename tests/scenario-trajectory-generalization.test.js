import {sampleScenarioCurve,scenarioCurvePreviews} from '../src/domain/scenario-curve-preview.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectScenarioActions,applyScenarioActionEdit} from '../src/domain/scenario-action-edit.js';
import {generalizationDimensions,generateScenarioVariants,trajectorySegmentDimension} from '../src/domain/scenario-generalization.js';
import {parseXml,descendants} from '../src/domain/xml-lite.js';
import {validateReplayPedestrianMotion,validateScenarioTrajectories} from '../src/domain/scenario-trajectory-validation.js';
import {exportAdaptedScenario} from '../src/domain/scenario-export.js';
import {validateScenarioTrajectoryMap} from '../src/domain/scenario-map-validation.js';

const scenario=({timed=true,lane=false}={})=>`<OpenSCENARIO><FileHeader revMajor="1" revMinor="2"/><ParameterDeclarations><ParameterDeclaration name="End" parameterType="double" value="2"/></ParameterDeclarations><RoadNetwork><LogicFile filepath="map.xodr"/></RoadNetwork><Entities><ScenarioObject name="Ego"><Vehicle name="car" vehicleCategory="car"/></ScenarioObject></Entities><Storyboard><Init><Actions><Private entityRef="Ego"><PrivateAction><RoutingAction><FollowTrajectoryAction><TrajectoryRef><Trajectory name="path" closed="false"><Shape><Polyline><Vertex time="0"><Position>${lane?'<LanePosition roadId="1" laneId="-1" s="0" offset="0"/>':'<WorldPosition x="0" y="0"/>'}</Position></Vertex><!-- keep source --><Vertex time="${timed?'$End':'0'}"><Position>${lane?'<LanePosition roadId="1" laneId="-1" s="20" offset="0"/>':'<WorldPosition x="20" y="0"/>'}</Position></Vertex></Polyline></Shape></Trajectory></TrajectoryRef><TimeReference>${timed?'<Timing domainAbsoluteRelative="relative" scale="1" offset="0"/>':'<None/>'}</TimeReference><TrajectoryFollowingMode followingMode="position"/></FollowTrajectoryAction></RoutingAction></PrivateAction></Private></Actions></Init></Storyboard></OpenSCENARIO>`;

test('inline trajectory coordinates and active time values are real source dimensions',()=>{
 const xml=scenario(),action=inspectScenarioActions(xml).actions[0],x=action.fields.find(f=>f.label==='轨迹点 2 · 世界坐标 X');assert(x);
 const changed=applyScenarioActionEdit(xml,action,{values:{[x.key]:'22.05'}}).xml;
 assert.equal(changed,xml.replace('x="20"','x="22.05"'));assert.match(changed,/<!-- keep source -->/);
 const dimensions=generalizationDimensions(xml).dimensions,d=dimensions.find(d=>d.fieldKey===x.key),end=dimensions.find(d=>d.id==='parameter:End');assert.equal(d.unit,'米');assert(end.usage.some(u=>u.field.includes('轨迹点 2')));
 const result=generateScenarioVariants(xml,{dimensions:[{id:d.id,min:20,max:20.1,step:.05}],count:3,seed:'trajectory'});assert.equal(result.variants.length,3);assert.deepEqual(result.variants.map(v=>Number(descendants(parseXml(v.xml),'WorldPosition')[1].attributes.x)).sort((a,b)=>a-b),[20,20.05,20.1]);
});

test('timing reversals are rejected equally by planning and materialization before native execution',()=>{
 const xml=scenario(),d=generalizationDimensions(xml).dimensions.find(d=>d.label.endsWith('轨迹点 1 · 时间'));assert(d);
 for(const planOnly of [true,false]){const r=generateScenarioVariants(xml,{dimensions:[{id:d.id,min:1.95,max:2.05,step:.05}],proposals:[{[d.id]:1.95},{[d.id]:2},{[d.id]:2.05}],count:3,planOnly});assert.equal(r.variants.length,1);assert.equal(r.rejections.trajectory,2);assert.match(r.diagnostics.join(' '),/严格递增/);}
 const action=inspectScenarioActions(xml).actions[0],time=action.fields.find(f=>f.label==='轨迹点 1 · 时间');assert.throws(()=>applyScenarioActionEdit(xml,action,{values:{[time.key]:'3'}}),/严格递增/);
 assert.throws(()=>validateScenarioTrajectories(parseXml(xml),{parameters:{End:'NaN'}}),/有限数值/);
});

test('untimed lane trajectories ignore repeated time values and preserve road/lane identities',()=>{
 const xml=scenario({timed:false,lane:true});assert.doesNotThrow(()=>validateScenarioTrajectories(parseXml(xml)));
 const action=inspectScenarioActions(xml).actions[0];assert(!action.fields.some(f=>f.attribute==='time'));assert(!action.fields.some(f=>['roadId','laneId'].includes(f.attribute)));
 const dimension=generalizationDimensions(xml).dimensions.find(d=>d.label.endsWith('轨迹点 2 · 车道横向偏移'));assert(dimension);
 const r=generateScenarioVariants(xml,{dimensions:[{id:dimension.id,min:.05,max:.1,step:.05}],count:2});assert.equal(r.variants.length,2);assert(r.variants.every(v=>v.xml.includes('time="0"')));
});

test('trajectory-local declarations shadow root parameters during point validation',()=>{
 const xml=scenario().replace('<Shape>','<ParameterDeclarations><ParameterDeclaration name="End" parameterType="double" value="5"/></ParameterDeclarations><Shape>').replace('time="0"','time="3"');assert.doesNotThrow(()=>validateScenarioTrajectories(parseXml(xml),{parameters:{End:'1'}}));
});

test('Atlas time-zero replay does not offer Init poses that cannot change executed motion',()=>{
 const state={name:'Ego',position:[0,0,0],heading:0,speed:10},xml=exportAdaptedScenario({entities:[{name:'Ego',category:'car',model:'car',dimensions:{length:4,width:2,height:1.5}}],frames:[{time:0,states:[state]},{time:2,states:[{...state,position:[20,0,0]}]}],duration:2,adaptation:{mode:'route'}},'map.xodr');
 const action=inspectScenarioActions(xml).actions.find(a=>a.type==='TeleportAction');assert.match(action.generalizationDisabledReason,/Init 位姿不作为泛化维度/);assert(action.fields.length,'manual source editing remains available');
 const discovery=generalizationDimensions(xml);assert(!discovery.dimensions.some(d=>d.actionId===action.id));assert(discovery.dimensions.some(d=>d.label.includes('轨迹点 2')));assert(discovery.diagnostics.some(s=>s.includes('Init 位姿')));
 const foreign=xml.replace('author="OpenDRIVE Atlas"','author="Other"');assert(generalizationDimensions(foreign).dimensions.some(d=>d.usage.some(u=>u.field==='世界坐标 X')),'do not infer ownership for arbitrary templates');
});

test('trajectory coordinates are checked against source road length and lane sections before dispatch',()=>{
 const xml=scenario({timed:false,lane:true}),roads=new Map([['1',{length:100,sections:[{s:0,lanes:[-1]}]}]]);
 assert.doesNotThrow(()=>validateScenarioTrajectoryMap(parseXml(xml),roads));
 assert.throws(()=>validateScenarioTrajectoryMap(parseXml(xml.replace('s="20"','s="120"')),roads),/轨迹点道路 1.*超出范围/);
 assert.throws(()=>validateScenarioTrajectoryMap(parseXml(xml.replaceAll('roadId="1"','roadId="missing"')),roads),/轨迹点引用的道路 missing 不存在/);
 assert.throws(()=>validateScenarioTrajectoryMap(parseXml(xml.replaceAll('laneId="-1"','laneId="-2"')),roads),/不存在车道 -2/);
});

test('replay adaptation rejects a visible pedestrian position spike even when speed telemetry is low',()=>{
 const run={
  adaptation:{source:'edited-source'},
  entities:[{name:'pedestrian',category:'pedestrian'}],
  frames:[0,.05,.1].map((time,index)=>({
   time,states:[{name:'pedestrian',visible:true,speed:1.6,position:[index===1?20:0,0,0]}]
  }))
 };
 assert.throws(()=>validateReplayPedestrianMotion(run),/0\.050 秒.*400\.00 m\/s/);
 run.frames[1].states[0].position[0]=.1;
 assert.doesNotThrow(()=>validateReplayPedestrianMotion(run));
});

test('continuous offsets translate all selected vertices and reject overlapping writes',()=>{
 const xml=scenario().replace('time="$End"','time="2"').replace('</Polyline>','<Vertex time="4"><Position><WorldPosition x="40" y="0"/></Position></Vertex></Polyline>');
 const available=generalizationDimensions(xml).dimensions,point=available.find(d=>d.trajectoryPoint===2&&d.trajectoryAxis==='x');
 const id=['segment',point.actionId,2,3,'x'].join(':'),segment=trajectorySegmentDimension(available,id),fixed=(id,value)=>({id,min:value,max:value,step:.05});
 assert.equal(segment.segmentFields.length,2);
 const generated=generateScenarioVariants(xml,{count:1,dimensions:[fixed(id,.25)]});
 assert.deepEqual(descendants(parseXml(generated.variants[0].xml),'WorldPosition').map(p=>Number(p.attributes.x)),[0,20.25,40.25]);
 assert.throws(()=>generateScenarioVariants(xml,{count:1,dimensions:[fixed(id,.25),fixed(point.id,20)]}),/重复修改/);
 const timeId=['segment',point.actionId,2,3,'time'].join(':');
 assert.equal(generateScenarioVariants(xml,{count:1,attemptLimit:1,dimensions:[fixed(timeId,-2.05)]}).rejections.trajectory,1);
 const pedestrian=xml.replace('<Vehicle name="car" vehicleCategory="car"/>','<Pedestrian name="actor" pedestrianCategory="pedestrian"/>');
 assert.equal(generateScenarioVariants(pedestrian,{count:1,attemptLimit:1,dimensions:[fixed(id,20)]}).rejections.trajectory,1);
});

test('trajectory geometry fields and unique catalogue assignments preserve structural geometry',()=>{
 const baseline=scenario();
 const shapes=[
  ['<Clothoid curvature="0" curvatureDot="0.001" length="10"><Position><WorldPosition x="0" y="0"/></Position></Clothoid>','length',10.05],
  ['<Nurbs order="2"><ControlPoint time="0" weight="1"><Position><WorldPosition x="0" y="0"/></Position></ControlPoint><ControlPoint time="2" weight="1"><Position><WorldPosition x="20" y="0"/></Position></ControlPoint><Knot value="0"/><Knot value="0"/><Knot value="1"/><Knot value="1"/></Nurbs>','weight',1.05]
 ];
 for(const [shape,attribute,value]of shapes){
  const xml=baseline.replace(/<Polyline>.*?<\/Polyline>/,shape);
  const d=generalizationDimensions(xml).dimensions.find(d=>d.fieldKey?.endsWith('@'+attribute));
  const output=generateScenarioVariants(xml,{count:1,dimensions:[{id:d.id,min:value,max:value,step:.05}]}).variants[0].xml;
  assert.equal(output,xml.replace(attribute+'="'+(attribute==='weight'?1:10)+'"',attribute+'="'+value+'"'));
 }
 const catalog='<OpenSCENARIO><Catalog name="Trajectories"><Trajectory name="Path" closed="false"><ParameterDeclarations><ParameterDeclaration name="X" parameterType="double" value="20"/></ParameterDeclarations><Shape><Polyline><Vertex time="0"><Position><WorldPosition x="0" y="0"/></Position></Vertex><Vertex time="2"><Position><WorldPosition x="$X" y="0"/></Position></Vertex></Polyline></Shape></Trajectory></Catalog></OpenSCENARIO>';
 const xml=baseline.replace(/<Trajectory name="path".*?<\/Trajectory>/,'<CatalogReference catalogName="Trajectories" entryName="Path"><ParameterAssignments><ParameterAssignment parameterRef="X" value="20"/></ParameterAssignments></CatalogReference>');
 const d=generalizationDimensions(xml,{catalogs:[catalog]}).dimensions.find(d=>d.label.endsWith('目录轨迹参数 X'));
 assert(d);assert(!generalizationDimensions(xml,{catalogs:[catalog,catalog]}).dimensions.some(d=>d.label.endsWith('目录轨迹参数 X')));
 const output=generateScenarioVariants(xml,{catalogs:[catalog],count:1,dimensions:[{id:d.id,min:20.25,max:20.25,step:.05}]}).variants[0].xml;
 assert.equal(output,xml.replace('parameterRef="X" value="20"','parameterRef="X" value="20.25"'));
});

test('XY preview uses actual curve fields and distinguishes the original from edited geometry',()=>{
 const xml='<OpenSCENARIO><Trajectory name="n"><Shape><Nurbs order="3">'+[[0,0],[1,2],[2,0]].map(([x,y])=>'<ControlPoint weight="1"><Position><WorldPosition x="'+x+'" y="'+y+'"/></Position></ControlPoint>').join('')+[0,0,0,1,1,1].map(value=>'<Knot value="'+value+'"/>').join('')+'</Nurbs></Shape></Trajectory><Trajectory name="c"><Shape><Clothoid curvature="0" curvatureDot="0" length="4"><Position><WorldPosition x="0" y="0"/></Position></Clothoid></Shape></Trajectory></OpenSCENARIO>';
 const [nurbs,clothoid]=scenarioCurvePreviews(xml);
 const original=sampleScenarioCurve(nurbs);
 assert.deepEqual([original[0],original[64],original.at(-1)],[[0,0],[1,1],[2,0]]);
 assert.deepEqual(sampleScenarioCurve(nurbs,{[nurbs.points[1][1].key]:4})[64],[1,2]);
 assert.deepEqual(sampleScenarioCurve(clothoid).at(-1),[4,0]);
 const [x,y]=sampleScenarioCurve(clothoid,{[clothoid.curvature.key]:.1}).at(-1);
 assert(Math.abs(x-Math.sin(.4)/.1)<1e-4);
 assert(Math.abs(y-(1-Math.cos(.4))/.1)<1e-4);
});
