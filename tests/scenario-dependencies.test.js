import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolveScenarioDependencies} from '../src/domain/scenario-dependencies.js';
import {prepareScenario} from '../src/domain/scenario-import.js';
import {child,children,parseXml} from '../src/domain/xml-lite.js';

const catalog=(name,content)=>`<OpenSCENARIO><FileHeader revMajor="1" revMinor="2"/><Catalog name="${name}">${content}</Catalog></OpenSCENARIO>`;
const vehicle=name=>`<Vehicle name="${name}" vehicleCategory="car"/>`;
const scene=(directory='../Catalogs',entry='sedan',extra='')=>`<OpenSCENARIO><FileHeader revMajor="1" revMinor="2"/><ParameterDeclarations><ParameterDeclaration name="vehicleDir" parameterType="string" value="${directory}"/><ParameterDeclaration name="vehicle" parameterType="string" value="${entry}"/></ParameterDeclarations><CatalogLocations><VehicleCatalog><Directory path="$vehicleDir"/></VehicleCatalog></CatalogLocations><RoadNetwork><LogicFile filepath="../Maps/source.xodr"/></RoadNetwork><Entities><ScenarioObject name="Ego"><CatalogReference catalogName="Cars" entryName="$vehicle"/></ScenarioObject></Entities><Storyboard>${extra}</Storyboard></OpenSCENARIO>`;
function entries(xml,extras={}){return Object.entries({'bundle/Scenes/main.xosc':xml,...extras}).map(([path,text])=>({path,getFile:async()=>new File([text],path.split('/').at(-1))}));}

test('XOSC relative paths automatically find named catalog entries and source map, independent of filenames',async()=>{
 const xml=scene(),map='<OpenDRIVE/>',run=await resolveScenarioDependencies(xml,'main.xosc',entries(xml,{'bundle/Catalogs/unrelated-filename.xosc':catalog('Cars',vehicle('sedan')),'bundle/Maps/source.xodr':map,'bundle/private.xosc':'unrelated file outside declared directories'}));
 assert.deepEqual(run.missing,[]);assert.equal(run.catalogs.length,1);assert.deepEqual(run.catalogs[0].paths,['Catalogs/unrelated-filename.xosc']);assert.equal(await run.map.text(),map);assert.equal(run.scenarioPath,'Scenes/main.xosc');assert.equal(prepareScenario(xml,'map.xodr',run.catalogs.map(c=>c.xml)).catalogFiles[0].name,'Cars');
});

test('parameter overrides and authorized Windows absolute or backslash paths select the actual requested vehicle',async()=>{
 const xml=scene('unavailable'),files=entries(xml,{'bundle/Catalogs/fleet.xosc':catalog('Cars',vehicle('sedan')+vehicle('bus'))});
 for(const vehicleDir of ['..\\Catalogs','D:\\bundle\\Catalogs','file:///D:/bundle/Catalogs']){const run=await resolveScenarioDependencies(xml,'main.xosc',files,{parameters:{vehicleDir,vehicle:'bus'}});assert.deepEqual(run.missing,[]);assert.equal(run.catalogs.length,1);}
 const missing=await resolveScenarioDependencies(xml,'main.xosc',files,{parameters:{vehicleDir:'../Catalogs',vehicle:'missing'}});assert.deepEqual(missing.missing,['Cars / missing']);
});

test('split catalog files merge needed entries while conflicting definitions are rejected',async()=>{
 const xml=scene('../Catalogs','sedan','<CatalogReference catalogName="Cars" entryName="bus"/>'),files=entries(xml,{'bundle/Catalogs/a.xosc':catalog('Cars',vehicle('sedan')),'bundle/Catalogs/b.xosc':catalog('Cars',vehicle('bus'))});
 const run=await resolveScenarioDependencies(xml,'main.xosc',files);assert.equal(run.catalogs.length,1);assert.deepEqual(children(child(parseXml(run.catalogs[0].xml),'Catalog'),'Vehicle').map(n=>n.attributes.name),['sedan','bus']);
 await assert.rejects(resolveScenarioDependencies(xml,'main.xosc',entries(xml,{'bundle/Catalogs/a.xosc':catalog('Cars',vehicle('sedan')),'bundle/Catalogs/b.xosc':catalog('Cars','<Vehicle name="sedan" vehicleCategory="bus"/>')})),/冲突/);
});

test('references inside selected maneuver entries also bring in their route catalog',async()=>{
 const xml=scene('../Catalogs','sedan','<CatalogReference catalogName="Maneuvers" entryName="go"/>'),run=await resolveScenarioDependencies(xml,'main.xosc',entries(xml,{'bundle/Catalogs/car.xosc':catalog('Cars',vehicle('sedan')),'bundle/Catalogs/maneuver.xosc':catalog('Maneuvers','<Maneuver name="go"><CatalogReference catalogName="Routes" entryName="destination"/></Maneuver>'),'bundle/Catalogs/route.xosc':catalog('Routes','<Route name="destination"/>')}));
 assert.deepEqual(run.missing,[]);assert.equal(run.catalogs.length,3);
});

test('folder resolution rejects escaped/network paths, unsafe catalog XML and ambiguous source copies',async()=>{
 for(const directory of ['../../outside','https://untrusted.example/Catalogs','D:/other/Catalogs']){const xml=scene(directory);await assert.rejects(resolveScenarioDependencies(xml,'main.xosc',entries(xml)),/超出|网络|绝对路径/);}
 const xml=scene();await assert.rejects(resolveScenarioDependencies(xml,'main.xosc',entries(xml,{'bundle/Catalogs/unsafe.xosc':'<!DOCTYPE OpenSCENARIO>'+catalog('Cars',vehicle('sedan'))})),/外部实体/);
 await assert.rejects(resolveScenarioDependencies(xml,'main.xosc',entries(xml,{'bundle/Other/main.xosc':xml})),/多个/);
 await assert.rejects(resolveScenarioDependencies(xml,'main.xosc',[]),/文件夹/);
});

test('the bundled real cut-in resolves its original directory layout and catalog parameters without manual selection',async()=>{
 const read=name=>readFile(new URL('../src/web/assets/scenarios/cut-in/'+name,import.meta.url),'utf8'),xml=await read('scene.xosc');
 const run=await resolveScenarioDependencies(xml,'main.xosc',[{path:'esmini/xosc/main.xosc',getFile:async()=>new File([xml],'main.xosc')},{path:'esmini/xosc/Catalogs/Vehicles/fleet.xosc',getFile:async()=>new File([await read('VehicleCatalog.xosc')],'fleet.xosc')},{path:'esmini/xodr/straight_500m.xodr',getFile:async()=>new File([await read('map.xodr')],'straight_500m.xodr')}]);
 assert.deepEqual(run.missing,[]);assert.equal(run.catalogs.length,1);assert.equal(run.map.name,'straight_500m.xodr');assert.equal(prepareScenario(xml,'new.xodr',run.catalogs.map(c=>c.xml)).catalogFiles[0].name,'VehicleCatalog');
});

test('unused controller declarations are stripped without accepting active controller catalogs',()=>{
 const declaration='<ControllerCatalog><Directory path="../../missing-driver-catalog"/></ControllerCatalog>';
 const xml=scene().replace('</CatalogLocations>',declaration+'</CatalogLocations>');
 const catalogs=[catalog('Cars',vehicle('sedan'))];
 assert.doesNotMatch(prepareScenario(xml,'map.xodr',catalogs).xml,/ControllerCatalog|missing-driver-catalog/);
 assert.throws(()=>prepareScenario(xml.replace('</Storyboard>','<ControllerAction/></Storyboard>'),'map.xodr',catalogs),/调用了控制器目录/);
 assert.throws(()=>prepareScenario(xml.replace('</CatalogLocations>',declaration+'</CatalogLocations>'),'map.xodr',catalogs),/控制器目录/);
 assert.throws(()=>prepareScenario(xml,'map.xodr',[catalog('Cars',vehicle('sedan')+'<Controller name="external"/>')]),/控制器目录/);
});
