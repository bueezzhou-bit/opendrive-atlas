import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm,symlink} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {resolveLocalScenarioResources} from '../src/server/scenario-resources.js';

const catalog='<OpenSCENARIO><FileHeader revMajor="1" revMinor="2"/><Catalog name="Cars"><Vehicle name="sedan" vehicleCategory="car"/></Catalog></OpenSCENARIO>';
const sourceMap='<OpenDRIVE><header name="source road network"/></OpenDRIVE>';
function scene({directory='../Catalogs',map='../Maps/source.xodr'}={}){return `<OpenSCENARIO><FileHeader revMajor="1" revMinor="2"/><ParameterDeclarations><ParameterDeclaration name="mapFile" parameterType="string" value="${map}"/></ParameterDeclarations><CatalogLocations><VehicleCatalog><Directory path="${directory}"/></VehicleCatalog></CatalogLocations><RoadNetwork><LogicFile filepath="$mapFile"/></RoadNetwork><Entities><ScenarioObject name="Ego"><CatalogReference catalogName="Cars" entryName="sedan"/></ScenarioObject></Entities><Storyboard/></OpenSCENARIO>`;}
async function fixture(t,xml=scene()){
 const temporary=await mkdtemp(path.join(os.tmpdir(),'atlas-resource-security-')),root=path.join(temporary,'bundle');
 t.after(()=>rm(temporary,{recursive:true,force:true}));
 for(const directory of ['Scenes','Catalogs','Maps'])await mkdir(path.join(root,directory),{recursive:true});
 await writeFile(path.join(root,'Scenes/main.xosc'),xml);await writeFile(path.join(root,'Catalogs/fleet.xosc'),catalog);await writeFile(path.join(root,'Maps/source.xodr'),sourceMap);
 return {temporary,root,xml};
}

test('local resources require identical XML and resolve the declared map and named catalog within the configured root',async t=>{
 const {root,xml}=await fixture(t),matched=await resolveLocalScenarioResources(root,xml,'main.xosc');
 assert.equal(matched.matched,true);assert.equal(matched.scenarioPath,'Scenes/main.xosc');assert.deepEqual(matched.missing,[]);
 assert.deepEqual(matched.map,{name:'source.xodr',path:'Maps/source.xodr',xml:sourceMap});
 assert.equal(matched.catalogs.length,1);assert.deepEqual(matched.catalogs[0].paths,['Catalogs/fleet.xosc']);assert.match(matched.catalogs[0].xml,/<Catalog name="Cars">/);
 const renamed=await resolveLocalScenarioResources(root,xml,'renamed-on-import.xosc');assert.equal(renamed.map.xml,sourceMap,'an imported filename does not replace content identity');
 const altered=await resolveLocalScenarioResources(root,xml.replace('<Storyboard/>','<Storyboard><!-- changed --></Storyboard>'),'main.xosc');assert.equal(altered.matched,false);assert.equal(altered.map,undefined);assert.equal(altered.catalogs,undefined);
 await writeFile(path.join(root,'Maps/alternate.xodr'),sourceMap.replace('source road network','alternate source'));
 const overridden=await resolveLocalScenarioResources(root,xml,'main.xosc',{mapFile:'../Maps/alternate.xodr'});assert.equal(overridden.map.path,'Maps/alternate.xodr');assert.match(overridden.map.xml,/alternate source/);
});

test('unconfigured, unavailable and ambiguous resource locations return actionable non-matches',async t=>{
 const {temporary,root,xml}=await fixture(t);
 for(const directory of [null,path.join(temporary,'missing'),path.join(root,'Scenes/main.xosc')]){const result=await resolveLocalScenarioResources(directory,xml,'main.xosc');assert.equal(result.matched,false);assert.match(result.reason,/未配置|不可用/);assert.equal(result.map,undefined);}
 await mkdir(path.join(root,'Duplicate'));await writeFile(path.join(root,'Duplicate/main.xosc'),xml);
 const ambiguous=await resolveLocalScenarioResources(root,xml,'main.xosc');assert.equal(ambiguous.matched,false);assert.match(ambiguous.reason,/多个相同场景/);
});

test('matching source XML does not authorize traversal or network catalog and map paths',async t=>{
 const {root}=await fixture(t);
 for(const directory of ['../../outside','http://127.0.0.1:9/Catalogs']){
  const xml=scene({directory});await writeFile(path.join(root,'Scenes/main.xosc'),xml);
  await assert.rejects(resolveLocalScenarioResources(root,xml,'main.xosc'),/超出|网络/);
 }
 for(const map of ['../../outside/private.xodr','http://127.0.0.1:9/private.xodr']){
  const xml=scene({map});await writeFile(path.join(root,'Scenes/main.xosc'),xml);
  const result=await resolveLocalScenarioResources(root,xml,'main.xosc');assert.equal(result.map,null);assert.match(result.mapWarning,/超出|网络/);
 }
 const untrusted=scene({directory:'http://127.0.0.1:9/not-authorized'});
 const result=await resolveLocalScenarioResources(root,untrusted,'main.xosc');assert.equal(result.matched,false,'an unmatched document cannot invoke dependency resolution');
});

test('directory links cannot expose maps or catalogs outside the configured resources',async t=>{
 const xml=scene({map:'../Linked/private.xodr'}),{temporary,root}=await fixture(t,xml),outside=path.join(temporary,'outside');await mkdir(outside);await writeFile(path.join(outside,'private.xodr'),'<OpenDRIVE><header name="outside sentinel"/></OpenDRIVE>');
 try{await symlink(outside,path.join(root,'Linked'),process.platform==='win32'?'junction':'dir');}catch(error){if(['EPERM','EACCES','ENOSYS'].includes(error.code)){t.skip('The host does not permit directory links; run this boundary check on a host with link creation enabled');return;}throw error;}
 const result=await resolveLocalScenarioResources(root,xml,'main.xosc');assert.equal(result.matched,true);assert.equal(result.map,null);assert.match(result.mapWarning,/未找到|未匹配/);assert(!JSON.stringify(result).includes('outside sentinel'));
 const throughCatalog=scene({directory:'../Linked'});await writeFile(path.join(root,'Scenes/main.xosc'),throughCatalog);await writeFile(path.join(outside,'fleet.xosc'),catalog);
 const missing=await resolveLocalScenarioResources(root,throughCatalog,'main.xosc');assert.deepEqual(missing.missing,['Cars / sedan']);assert.equal(missing.catalogs.length,0);
});

test('DTD and external entities are refused in the source document, selected catalog and source map',async t=>{
 const {root,xml}=await fixture(t);
 await assert.rejects(resolveLocalScenarioResources(root,'<!DOCTYPE OpenSCENARIO [<!ENTITY private SYSTEM "file:///private">]>'+xml,'main.xosc'),/DTD|外部实体/);
 await writeFile(path.join(root,'Catalogs/fleet.xosc'),'<!DOCTYPE OpenSCENARIO>'+catalog);
 await assert.rejects(resolveLocalScenarioResources(root,xml,'main.xosc'),/外部实体/);
 await writeFile(path.join(root,'Catalogs/fleet.xosc'),catalog);await writeFile(path.join(root,'Maps/source.xodr'),'<!DOCTYPE OpenDRIVE>'+sourceMap);
 await assert.rejects(resolveLocalScenarioResources(root,xml,'main.xosc'),/外部实体/);
});
