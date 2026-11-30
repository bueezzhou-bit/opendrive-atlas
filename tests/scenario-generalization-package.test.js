import {prepareGeneralizationRunPacket} from '../src/domain/scenario-run-cache.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {inflateRawSync} from 'node:zlib';
import {posix} from 'node:path';
import {buildGeneralizationPackage} from '../src/domain/scenario-generalization-package.js';
import {parseXml,descendants} from '../src/domain/xml-lite.js';
import {exportAdaptedScenario} from '../src/domain/scenario-export.js';
import {createGeneralizationReview} from '../src/domain/scenario-generalization-review.js';
import {MAX_GENERALIZATION_ENTRIES} from '../src/domain/scenario-generalization-budget.js';

const source=`<?xml version="1.0"?><OpenSCENARIO xmlns:meta="urn:retained"><FileHeader revMajor="1" revMinor="2"/><!-- source comment --><ParameterDeclarations><ParameterDeclaration name="Speed" parameterType="double" value="20"/><ParameterDeclaration name="CatalogName" parameterType="string" value="Vehicles"/></ParameterDeclarations><CatalogLocations><VehicleCatalog><Directory path="C:/private/catalogs"/></VehicleCatalog></CatalogLocations><RoadNetwork><LogicFile filepath="C:/private/source.xodr"/><SceneGraphFile filepath="C:/private/world.osgb"/></RoadNetwork><Entities><ScenarioObject name="Ego"><CatalogReference catalogName="$CatalogName" entryName="car"/></ScenarioObject></Entities><Storyboard><Init><Actions><Private entityRef="Ego"><PrivateAction><LongitudinalAction><SpeedAction><SpeedActionDynamics dynamicsShape="step" value="0" dynamicsDimension="time"/><SpeedActionTarget><AbsoluteTargetSpeed value="$Speed"/></SpeedActionTarget></SpeedAction></LongitudinalAction></PrivateAction></Private></Actions></Init><StopTrigger/></Storyboard><meta:Note meta:keep="yes">original</meta:Note></OpenSCENARIO>`;
const catalog='<OpenSCENARIO><FileHeader revMajor="1" revMinor="2"/><Catalog name="Vehicles"><Vehicle name="car" vehicleCategory="car"/></Catalog></OpenSCENARIO>';
const sourceMap=new Blob(['<OpenDRIVE><header name="source"/></OpenDRIVE>']),targetMap=new Blob(['<OpenDRIVE><header name="target"/></OpenDRIVE>']);
const adapted=source.replace('<CatalogLocations><VehicleCatalog><Directory path="C:/private/catalogs"/></VehicleCatalog></CatalogLocations>','<CatalogLocations/>').replace('<CatalogReference catalogName="$CatalogName" entryName="car"/>','<Vehicle name="adapted" vehicleCategory="car"/>');

test('selected batches above the retired 2048 ceiling produce a complete CRC-valid package',async()=>{
 const entries=Array.from({length:2049},(_,index)=>({id:'large-'+index,kind:'nominal',xml:adapted,selected:true}));
 const files=await unpack(await buildGeneralizationPackage({entries,sourceMap})),index=JSON.parse(files.get('results.json'));
 assert.equal(index.count,entries.length);assert.equal(index.entries.length,entries.length);
 assert.equal(files.size,entries.length*3+6);
 assert(files.has('tag-dictionary.json'));assert(files.has('scene-tags.schema.json'));
 for(const row of index.entries){assert(files.has(row.sourceFile));assert(files.has(row.tagFile));assert.equal(row.adaptedFile,null);}
 assert(files.has('scenarios/2049/source.xosc'));assert(files.has('maps/source.xodr'));
});

test('package capacity applies to the actual selection and rejects one above the shared limit',async()=>{
 const entries=Array.from({length:2049},(_,index)=>({id:'selection-'+index,kind:'nominal',xml:adapted,selected:index===2048}));
 const files=await unpack(await buildGeneralizationPackage({entries,sourceMap})),index=JSON.parse(files.get('results.json'));
 assert.equal(index.count,1);assert.equal(index.entries[0].id,'selection-2048');assert.equal(files.size,9);assert(files.has(index.entries[0].tagFile));
 await assert.rejects(buildGeneralizationPackage({entries:Array.from({length:MAX_GENERALIZATION_ENTRIES+1},(_,index)=>({id:'over-'+index,kind:'nominal',xml:adapted,selected:true})),sourceMap}),new RegExp('1–'+MAX_GENERALIZATION_ENTRIES));
});

// Read the actual ZIP records and payload CRC independently of the exporter.
async function unpack(blob){const bytes=Buffer.from(await blob.arrayBuffer()),files=new Map();let offset=0;
 while(bytes.readUInt32LE(offset)===0x04034b50){const method=bytes.readUInt16LE(offset+8),crc=bytes.readUInt32LE(offset+14),size=bytes.readUInt32LE(offset+18),length=bytes.readUInt32LE(offset+22),names=bytes.readUInt16LE(offset+26),extra=bytes.readUInt16LE(offset+28),name=bytes.subarray(offset+30,offset+30+names).toString(),start=offset+30+names+extra,data=bytes.subarray(start,start+size),inflated=method===8?inflateRawSync(data):data;assert.equal(inflated.length,length);let actual=0xffffffff;for(const byte of inflated){actual^=byte;for(let bit=0;bit<8;bit++)actual=actual&1?0xedb88320^(actual>>>1):actual>>>1;}assert.equal((actual^0xffffffff)>>>0,crc);files.set(name,inflated.toString());offset=start+size;}
 assert.equal(bytes.readUInt32LE(offset),0x02014b50);assert.equal(bytes.readUInt32LE(bytes.length-22),0x06054b50);assert.equal(bytes.readUInt16LE(bytes.length-12),files.size);return files;
}
const packed=options=>buildGeneralizationPackage({entries:[{id:'nominal-1',kind:'nominal',label:'nominal',xml:source,parameters:{Speed:'24'}}],catalogs:[{xml:catalog}],sourceMap,...options});

test('generalization replay keeps the evaluated dense poses instead of simplifying a near-contact bend',async()=>{
 const run={ego:'Ego',duration:1,ended:true,adaptation:{mode:'route'},entities:[{name:'Ego',model:'car',category:'car',dimensions:{length:4,width:2,height:1.5},center:[0,0,.75]}],frames:[0,.5,1].map((time,index)=>({time,states:[{name:'Ego',position:[index,0,index===1?.01:0],heading:0,speed:2,visible:true}]}))};
 assert.equal(descendants(parseXml(exportAdaptedScenario(run,'map.xodr')),'Vertex').length,2);
 const files=await unpack(await packed({entries:[{id:'dense-risk',xml:source,run}],targetMap})),root=parseXml(files.get('scenarios/0001/adapted.xosc')),vertices=descendants(root,'Vertex');
 assert.deepEqual(vertices.map(node=>Number(node.attributes.time)),[0,.5,1]);
 assert.deepEqual(descendants(root,'WorldPosition').slice(-3).map(node=>Number(node.attributes.y)),[0,-.01,0]);
});

test('selected mixed outcomes share maps/catalogs and resolve every XOSC dependency to the correct package map',async()=>{
 const entries=[{id:'nominal-1',kind:'nominal',label:'nominal',xml:source,parameters:{Speed:'24'},values:{speed:24},status:'generated',sourceRevision:4,mapRevision:5,routeRevision:6,goal:'count',reached:false,target:{count:10},coverage:{ratio:.4},provenance:{seed:'1'}},{id:'danger-1',kind:'danger',configuredXml:source,adaptedXml:adapted,parameters:{Speed:'30'},adaptationStatus:'adapted',risk:{status:'assessed',level:'high',options:{maxDeceleration:8,reactionDelay:0},assumptions:['kinematics'],coverage:{complete:true}}},{id:'edge-failed',kind:'edge',status:'failed',error:'No viable parameter combination'},{id:'not-selected',kind:'edge',xml:source,selected:false}];
 const files=await unpack(await packed({entries,targetMap,summary:{requested:10,reached:false,rejected:8}})),index=JSON.parse(files.get('results.json'));assert.equal(index.count,3);assert.equal(index.summary.reached,false);assert.equal(index.entries[0].reached,false);assert.deepEqual(index.entries[0].coverage,{ratio:.4});assert.equal(index.entries[0].routeRevision,6);assert.equal(index.entries[1].risk.options.maxDeceleration,8);assert.equal(index.entries[2].sourceFile,null);assert.equal(index.entries[2].adaptedFile,null);assert.equal(index.entries[2].status,'failed');assert(![...files.keys()].some(path=>path.includes('0004')));
 assert.equal([...files.keys()].filter(path=>path.endsWith('.xodr')).length,2);assert.equal([...files.keys()].filter(path=>path.startsWith('catalogs/')).length,1);
 for(const row of index.entries)for(const key of ['sourceFile','adaptedFile']){const path=row[key];if(!path)continue;const xml=files.get(path),root=parseXml(xml),reference=descendants(root,'LogicFile')[0].attributes.filepath,resolved=posix.normalize(posix.join(posix.dirname(path),reference));assert.equal(resolved,key==='sourceFile'?'maps/source.xodr':'maps/edited.xodr');assert(files.has(resolved));for(const directory of descendants(root,'Directory')){const catalogPath=posix.normalize(posix.join(posix.dirname(path),directory.attributes.path,'Vehicles.xosc'));assert(files.has(catalogPath));}assert(!descendants(root,'SceneGraphFile').length);assert(!xml.includes('C:/private'));assert(xml.includes('<meta:Note meta:keep="yes">original</meta:Note>'));assert(xml.includes('<!-- source comment -->'));assert(xml.includes('\n  <FileHeader'));}
 assert.equal(parseXml(files.get('maps/source.xodr')).children[0].attributes.name,'source');assert.equal(parseXml(files.get('maps/edited.xodr')).children[0].attributes.name,'target');assert.equal(descendants(parseXml(files.get(index.entries[0].sourceFile)),'ParameterDeclaration').find(p=>p.attributes.name==='Speed').attributes.value,'24');assert.equal(descendants(parseXml(files.get(index.entries[0].sourceFile)),'SpeedAction').length,1);assert(files.get('results.csv').includes('edge-failed'));assert(source.includes('value="20"'));
});

test('a package with no adapted entries includes only the original map and never falsely associates the current target',async()=>{
 const files=await unpack(await packed({targetMap})),index=JSON.parse(files.get('results.json'));assert(files.has('maps/source.xodr'));assert(!files.has('maps/edited.xodr'));assert.equal(index.entries[0].adaptedFile,null);assert.equal(descendants(parseXml(files.get(index.entries[0].sourceFile)),'LogicFile')[0].attributes.filepath,'../../maps/source.xodr');
});

test('map or route invalidation exports only configured source and retains stale adaptation status',async()=>{
 const files=await unpack(await packed({entries:[{id:'old-route',xml:source,adaptedXml:adapted,adaptationStatus:'stale',status:'generated',sourceRevision:1,mapRevision:2,routeRevision:3}],targetMap})),index=JSON.parse(files.get('results.json'));assert.equal(index.entries[0].adaptationStatus,'stale');assert.equal(index.entries[0].adaptedFile,null);assert(files.has('scenarios/0001/source.xosc'));assert(!files.has('maps/edited.xodr'));await assert.rejects(packed({entries:[{id:'old-source',xml:source,sourceStale:true,status:'generated'}]}),/过期结果/);
});

test('failure-only results preserve the audit list without inventing runnable files or requiring maps',async()=>{
 const files=await unpack(await buildGeneralizationPackage({entries:[{id:'unmet',kind:'edge',status:'failed',error:'Target was not reached',goal:'coverage',reached:false,target:{ratio:1}}]}));assert(files.has('results.json'));assert(files.has('results.csv'));assert(![...files.keys()].some(path=>path.endsWith('.xosc')||path.endsWith('.xodr')));assert.equal(JSON.parse(files.get('results.json')).entries[0].reached,false);
});

test('unsafe names, missing maps/dependencies and stale source outcomes reject package creation',async()=>{
 await assert.rejects(packed({sourceMap:undefined,targetMap}),/原场景 XODR/);await assert.rejects(packed({catalogs:[]}),/缺少目录/);await assert.rejects(packed({entries:[{id:'x',xml:source,adaptedXml:adapted}]}),/目标 XODR/);await assert.rejects(packed({entries:[{id:'x',xml:source,status:'stale'}]}),/过期结果/);await assert.rejects(packed({entries:[{id:'x',xml:source},{id:'x',xml:source}]}),/ID 重复/);await assert.rejects(packed({sourceMap:'not an OpenDRIVE map'}),/XML|OpenDRIVE/);await assert.rejects(packed({catalogs:[{xml:'<!DOCTYPE OpenSCENARIO>'+catalog}]}),/DTD/);await assert.rejects(packed({catalogs:[{xml:catalog},{xml:catalog.replace('name="car"','name="other"')}]}),/目录条目冲突/);await assert.rejects(packed({entries:[]}),/请选择/);
});

test('manifest CSV quotes untrusted labels and map insertion handles empty or absent RoadNetwork safely',async()=>{
 for(const xml of [source.replace('<RoadNetwork><LogicFile filepath="C:/private/source.xodr"/><SceneGraphFile filepath="C:/private/world.osgb"/></RoadNetwork>','<RoadNetwork/>'),source.replace('<RoadNetwork><LogicFile filepath="C:/private/source.xodr"/><SceneGraphFile filepath="C:/private/world.osgb"/></RoadNetwork>','')]){const files=await unpack(await packed({entries:[{id:'sample',xml,label:'=HYPERLINK("external")'}]}));assert(files.get('results.csv').includes("'=HYPERLINK"));assert.equal(descendants(parseXml(files.get('scenarios/0001/source.xosc')),'LogicFile')[0].attributes.filepath,'../../maps/source.xodr');}
});

test('qualified result packages retain admission evidence in JSON and CSV without changing nominal source export',async()=>{
 const admission={model:'generalization-admission-v1',accepted:true,reasons:[],metrics:{complexity:2,rarity:.96,level:'low',routeMatched:true}},run={ego:'Ego',duration:1,ended:true,adaptation:{mode:'route'},entities:[{name:'Ego',model:'car',category:'car',dimensions:{length:4,width:2,height:1.5},center:[0,0,.75]}],frames:[0,.5,1].map(time=>({time,states:[{name:'Ego',position:[time*2,0,0],heading:0,speed:2,visible:true}]}))};
 const entries=[{id:'nominal-pending',kind:'nominal',xml:source,status:'generated'},{id:'nominal-failed',kind:'nominal',xml:source,status:'failed',error:'Retain configured source'},{id:'nominal-old-route',kind:'nominal',xml:source,status:'generated',adaptationStatus:'stale',adaptedXml:adapted},{id:'danger-qualified',kind:'danger',xml:source,adaptedXml:adapted,adaptationStatus:'adapted',admission,targetMatched:true},{id:'edge-qualified',kind:'edge',xml:source,adaptedRun:run,status:'adapted',admission,targetMatched:true},{id:'unselected-unmet',kind:'danger',selected:false,status:'failed'}],before=structuredClone(entries);
 const files=await unpack(await packed({entries,targetMap,summary:{qualifiedOnly:true}})),index=JSON.parse(files.get('results.json'));
 assert.equal(index.summary.qualifiedOnly,true);assert.equal(index.count,5);assert.equal(index.entries[1].status,'failed');assert.equal(index.entries[2].adaptedFile,null);assert.equal(index.entries[2].sourceFile,'scenarios/0003/source.xosc');
 for(const row of index.entries.slice(3)){assert.equal(row.targetMatched,true);assert.deepEqual(row.admission,admission);assert(files.has(row.adaptedFile));assert.equal(descendants(parseXml(files.get(row.adaptedFile)),'LogicFile')[0].attributes.filepath,'../../maps/edited.xodr');}
 const lines=files.get('results.csv').trim().split('\r\n'),headers=lines[0].replace(/^\uFEFF/,'').split(','),cells=lines[4].match(/"(?:[^"]|"")*"/g).map(cell=>cell.slice(1,-1).replace(/""/g,'"'));assert.deepEqual(headers.slice(-2),['admission','targetMatched']);assert.deepEqual(JSON.parse(cells.at(-2)),admission);assert.equal(cells.at(-1),'true');assert.deepEqual(entries,before);
});

test('qualified export rejects mixed unmet or obsolete danger and edge records while legacy audit export remains available',async()=>{
 const admitted={id:'qualified',kind:'danger',xml:source,adaptedXml:adapted,adaptationStatus:'adapted',admission:{accepted:true},targetMatched:true};
 for(const changes of [{admission:{accepted:false}},{targetMatched:false},{adaptationStatus:'failed'},{adaptationStatus:'stale'},{status:'failed'},{generationStatus:'inconclusive'},{adaptationStatus:undefined,status:'generated'},{adaptedXml:undefined},{kind:'edge',targetMatched:false},{kind:'other'}]){
  const unmet={...admitted,...changes,id:'unmet'};await assert.rejects(packed({entries:[admitted,unmet],targetMap,summary:{qualifiedOnly:true}}),/危险或边缘场景|最终场景包/);
 }
 const audit={id:'audit-rejected',kind:'edge',status:'failed',error:'No qualifying combination',admission:{accepted:false,reasons:[{code:'edge-rarity-unmet',message:'未达稀缺性目标'}]},targetMatched:false},files=await unpack(await buildGeneralizationPackage({entries:[audit]})),row=JSON.parse(files.get('results.json')).entries[0];assert.equal(row.status,'failed');assert.equal(row.targetMatched,false);assert.deepEqual(row.admission,audit.admission);assert.equal(row.adaptedFile,null);
});

test('final packages distinguish manually reviewed unqualified records and retain source-only failures honestly',async()=>{
 const item={id:'reviewed-failure',kind:'danger',xml:source,revision:{source:1,map:2,route:3},status:'failed',adaptationStatus:'failed',error:'No matched target lane',admission:{accepted:false,reasons:[{code:'road-fit',message:'No matched target lane'}]},targetMatched:false,reached:false};
 item.manualReview=createGeneralizationReview(item,{reason:'Retain source configuration for investigation'});
 const files=await unpack(await packed({entries:[item],targetMap,summary:{qualifiedOnly:true}})),row=JSON.parse(files.get('results.json')).entries[0];
 assert.equal(row.inclusion,'manual-unqualified');assert.equal(row.targetMatched,false);assert.equal(row.reached,false);assert.deepEqual(row.admission,item.admission);assert.deepEqual(row.manualReview,item.manualReview);assert.equal(row.status,'failed');assert.equal(row.adaptedFile,null);assert(files.has(row.sourceFile));assert(!files.has('maps/edited.xodr'));assert(files.get('results.csv').includes('manual-unqualified'));assert(files.get('README.txt').includes('人工收录不代表自动目标达标'));
 const run={ego:'Ego',duration:1,ended:true,entities:[{name:'Ego',category:'car',dimensions:{length:4,width:2,height:1.5},center:[0,0,.75]}],frames:[0,1].map(time=>({time,states:[{name:'Ego',position:[time,0,0],heading:0,speed:1,visible:true}]}))};
 for(const key of ['run','adaptedRun']){const sourceOnly=await unpack(await packed({entries:[{...item,[key]:run}],summary:{qualifiedOnly:true}}));assert.equal(JSON.parse(sourceOnly.get('results.json')).entries[0].adaptedFile,null);assert(!sourceOnly.has('scenarios/0001/adapted.xosc'));assert(!sourceOnly.has('maps/edited.xodr'));}
 for(const patch of [{manualReview:undefined},{error:'Changed after review'},{adaptationStatus:'stale'},{revision:{source:1,map:2,route:4}},{xml:undefined}])await assert.rejects(packed({entries:[{...item,...patch}],targetMap,summary:{qualifiedOnly:true}}),/未达目标/);
});

test('labels consume a retained packet without replacing the selected adapted XOSC',async()=>{const run={ended:true,duration:1,entities:[{name:'Ego',category:'car',model:'test',dimensions:{length:4,width:2,height:1.5}}],frames:[0,1].map((time,i)=>({time,states:[{name:'Ego',visible:true,position:[i*4,0,0],heading:0,speed:4}]}))},packet=await prepareGeneralizationRunPacket(run),files=await unpack(await buildGeneralizationPackage({entries:[{id:'with-evidence',kind:'nominal',xml:adapted,adaptedXml:adapted,tagPacket:packet}],sourceMap,targetMap})),labels=JSON.parse(files.get('scenarios/0001/scenario-tags.json'));assert.equal(labels.scenario.execution_verified,true);assert.equal(labels.actors[0].speed_mps.min,4);assert(files.get('scenarios/0001/adapted.xosc').includes('<Vehicle name="adapted"'));assert(!files.get('scenarios/0001/adapted.xosc').includes('AtlasReplay'));});
