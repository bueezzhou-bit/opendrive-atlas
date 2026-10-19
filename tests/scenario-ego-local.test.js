import {scenarioMotionActions} from '../src/domain/scenario-motion.js';
import {parseXml} from '../src/domain/xml-lite.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {adaptScenario} from '../src/domain/scenario-adapt.js';
import {exportAdaptedScenario} from '../src/domain/scenario-export.js';
import {createAtlasServer} from '../src/server.js';
const route={distance:400,dense:Array.from({length:401},(_,i)=>({distance:i,position:[300*Math.sin(i/300),0,-300*(1-Math.cos(i/300))],roadId:'target',bank:0}))};
test('Ego local lateral motion preserves the immutable global route and longitudinal speed timing',()=>{
 const raw={duration:2,entities:[{name:'Ego',category:'car',model:'car',dimensions:{length:4.5,width:1.8,height:1.5}}],frames:[0,1,2].map(i=>({time:i,states:[{name:'Ego',position:[i*10,0,-i*1.75],referenceHeading:0,localLateral:i*1.75,heading:i===1?.2:0,speed:i===2?0:10,visible:true}]}))},snapshot=structuredClone(route),run=adaptScenario(raw,route);
 assert.deepEqual(route,snapshot);assert.equal(run.frames.at(-1).states[0].distance,20);assert.equal(run.egoLocalRoute.maxLateralOffset,3.5);assert(run.egoLocalRoute.globalRouteUnchanged);assert.equal(adaptScenario(raw,route,{fit:true}).egoLocalRoute.maxLateralOffset,3.5);assert.equal(run.frames.at(-1).states[0].speed,0);assert(run.egoLocalRoute.waypoints.length>=3);assert(run.frames[1].states[0].heading>.1);assert(exportAdaptedScenario(run,'edited.xodr').includes('FollowTrajectoryAction'));
});
test('native Ego lane change and braking survive adaptation and replay export', {skip:process.platform!=='win32',timeout:120000},async()=>{
 const server=createAtlasServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port,asset=p=>fs.readFile(new URL('../src/web/assets/scenarios/cut-in/'+p,import.meta.url),'utf8'),post=async(p,body)=>{const res=await fetch(base+p,{method:'POST',body:typeof body==='string'?body:JSON.stringify(body)}),data=await res.json();assert.equal(res.status,200,JSON.stringify(data));return data;};
 try{
 const map=await post('/api/scenario/map',await asset('map.xodr')),xml=(await asset('scene.xosc')).replaceAll('Ego','SwapMain').replaceAll('OverTaker','Ego').replaceAll('SwapMain','NPC'),raw=await post('/api/scenario/compile',{mapToken:map.token,xml,catalogs:[await asset('VehicleCatalog.xosc')],duration:20}),run=adaptScenario(raw,route,{ego:'Ego'}),ego=run.frames.map(f=>f.states.find(s=>s.name==='Ego'));
 assert(ego.some(s=>s.localActionActive));assert(Math.abs(run.egoLocalRoute.maxLateralOffset-3.1)<.03,String(run.egoLocalRoute.maxLateralOffset));assert(ego.some(s=>s.speed>5)&&ego.at(-1).speed<.1);assert(ego.some(s=>Math.abs(s.heading-raw.frames[0].states.find(s=>s.name==='Ego').heading)>.02));
 const targetXml='<OpenDRIVE><header revMajor="1" revMinor="6"/><road id="target" length="400" junction="-1"><planView><geometry s="0" x="0" y="0" hdg="0" length="400"><arc curvature="0.0033333333333333335"/></geometry></planView><lanes><laneOffset s="0" a="1.55" b="0" c="0" d="0"/><laneSection s="0"><center><lane id="0" type="none"/></center><right>'+[-1,-2].map(id=>'<lane id="'+id+'" type="driving"><width sOffset="0" a="3.1" b="0" c="0" d="0"/></lane>').join('')+'</right></laneSection></lanes></road></OpenDRIVE>',targetMap=await post('/api/scenario/map',targetXml);
 const replay=await post('/api/scenario/compile',{mapToken:targetMap.token,xml:exportAdaptedScenario(run,'edited.xodr'),duration:20});for(const t of [5,10,14]){const a=run.frames.find(f=>f.time===t).states.find(s=>s.name==='Ego'),b=replay.frames.find(f=>f.time===t).states.find(s=>s.name==='Ego');assert(Math.hypot(...a.position.map((v,i)=>v-b.position[i]))<.3);}
 await fs.mkdir(new URL('../output/',import.meta.url),{recursive:true});
 await fs.writeFile(new URL('../output/ego-local-run.json',import.meta.url),JSON.stringify(run));
 }finally{await new Promise(r=>server.close(r));await server.cleanup;}
});

test('motion callbacks resolve Story actors and Maneuver catalog parameter overrides',()=>{
 const root=parseXml('<OpenSCENARIO><Story name="Story"><ParameterDeclarations><ParameterDeclaration name="owner" value="Ego"/></ParameterDeclarations><ManeuverGroup name="Group"><Actors><EntityRef entityRef="$owner"/></Actors><CatalogReference catalogName="Maneuvers" entryName="Change"><ParameterAssignments><ParameterAssignment parameterRef="actionName" value="ActualChange"/></ParameterAssignments></CatalogReference></ManeuverGroup></Story></OpenSCENARIO>');
 const catalog=parseXml('<OpenSCENARIO><Catalog name="Maneuvers"><Maneuver name="Change"><ParameterDeclarations><ParameterDeclaration name="actionName" value="DefaultChange"/></ParameterDeclarations><Event name="Event"><Action name="$actionName"><PrivateAction><LateralAction><LaneChangeAction/></LateralAction></PrivateAction></Action></Event></Maneuver></Catalog></OpenSCENARIO>');
 const actions=scenarioMotionActions(root,[catalog]);assert.equal(actions[0].name,'ActualChange');assert.deepEqual(actions[0].actors,['Ego']);assert.equal(actions[0].kind,'lateral');
});
