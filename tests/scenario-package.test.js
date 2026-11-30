import test from 'node:test';
import assert from 'node:assert/strict';
import {inflateRawSync} from 'node:zlib';
import {readFile} from 'node:fs/promises';
import {scenarioZip,buildScenarioPackage} from '../src/domain/scenario-package.js';
import {parseXml,descendants} from '../src/domain/xml-lite.js';

// An independent reader checks ZIP headers, DEFLATE, sizes and CRC rather than the packing call order.
async function unpack(blob){const buffer=Buffer.from(await blob.arrayBuffer()),files=new Map();let offset=0;
 while(buffer.readUInt32LE(offset)===0x04034b50){const method=buffer.readUInt16LE(offset+8),crc=buffer.readUInt32LE(offset+14),size=buffer.readUInt32LE(offset+18),length=buffer.readUInt32LE(offset+22),n=buffer.readUInt16LE(offset+26),extra=buffer.readUInt16LE(offset+28),name=buffer.subarray(offset+30,offset+30+n).toString(),start=offset+30+n+extra,payload=buffer.subarray(start,start+size),data=method===8?inflateRawSync(payload):payload;assert.equal(data.length,length);let c=0xffffffff;for(const byte of data){c^=byte;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;}assert.equal((c^0xffffffff)>>>0,crc);files.set(name,data);offset=start+size;}
 assert.equal(buffer.readUInt32LE(offset),0x02014b50);assert.equal(buffer.readUInt32LE(buffer.length-22),0x06054b50);assert.equal(buffer.readUInt16LE(buffer.length-12),files.size);assert.equal(buffer.readUInt32LE(buffer.length-6),offset);return files;
}
const asset=name=>readFile(new URL('../src/web/assets/scenarios/cut-in/'+name,import.meta.url),'utf8');
test('archived replay exports retain original commands against their original map',async()=>{
 const source=await asset('scene.xosc'),catalog=await asset('VehicleCatalog.xosc'),adapted=source.replace(/<LaneChangeAction\b[\s\S]*?<\/LaneChangeAction>/g,'');
 const files=await unpack(await buildScenarioPackage({xml:adapted,name:'archived',catalogs:[{xml:catalog}],sourceMap:new Blob(['<OpenDRIVE><header name="target"/></OpenDRIVE>']),originalSourceMap:new Blob(['<OpenDRIVE><header name="original"/></OpenDRIVE>']),originalParameters:{HeadwayTime_Brake:2.5},tagContext:{sourceXml:source}}));
 const original=parseXml(files.get('source/scenario.xosc').toString());assert.equal(descendants(original,'LaneChangeAction').length,descendants(parseXml(source),'LaneChangeAction').length);assert.equal(descendants(original,'ParameterDeclaration').find(p=>p.attributes.name==='HeadwayTime_Brake').attributes.value,'2.5');assert.equal(descendants(original,'LogicFile')[0].attributes.filepath,'maps/source.xodr');assert.equal(parseXml(files.get('source/maps/source.xodr').toString()).children[0].attributes.name,'original');assert.equal(parseXml(files.get('maps/source.xodr').toString()).children[0].attributes.name,'target');assert(files.has('source/catalogs/VehicleCatalog.xosc'));assert.equal(descendants(parseXml(files.get('scenario.xosc').toString()),'LaneChangeAction').length,0);
});
test('a source scene package preserves actions and parameter overrides with self-contained map/catalog paths',async()=>{
 const xml=await asset('scene.xosc'),catalog=await asset('VehicleCatalog.xosc'),map=new Blob([await asset('map.xodr')]),original=[xml,catalog,await map.text()];
 const blob=await buildScenarioPackage({xml,name:'cut-in.xosc',parameters:{HeadwayTime_Brake:'2.5'},catalogs:[{xml:catalog}],sourceMap:map}),files=await unpack(blob),root=parseXml(files.get('scenario.xosc').toString());
 assert(files.has('maps/source.xodr'));assert(files.has('catalogs/VehicleCatalog.xosc'));assert.deepEqual(parseXml(files.get('maps/source.xodr').toString()),parseXml(original[2]));assert.match(files.get('maps/source.xodr').toString(),/\n  <header/);assert.match(files.get('scenario.xosc').toString(),/\n  <FileHeader/);assert.equal(descendants(root,'LogicFile')[0].attributes.filepath,'maps/source.xodr');assert(descendants(root,'Directory').every(d=>d.attributes.path==='catalogs'));assert.equal(descendants(root,'ParameterDeclaration').find(p=>p.attributes.name==='HeadwayTime_Brake').attributes.value,'2.5');assert.equal(descendants(root,'LaneChangeAction').length,descendants(parseXml(xml),'LaneChangeAction').length);assert(!descendants(root,'SceneGraphFile').length);assert.deepEqual([xml,catalog,await map.text()],original);
});
test('adapted packages keep a runnable replay/target map separate from original actions/source map',async()=>{
 const xml=await asset('scene.xosc'),catalog=await asset('VehicleCatalog.xosc'),run={duration:1,adaptation:{mode:'route'},entities:[{name:'Ego',category:'car',model:'car',dimensions:{length:4,width:2,height:1.5}}],frames:[0,1].map(time=>({time,states:[{name:'Ego',position:[time*10,0,0],heading:0,visible:true,speed:10}]}))},files=await unpack(await buildScenarioPackage({xml,name:'scene.xosc',catalogs:[{xml:catalog}],sourceMap:new Blob(['<OpenDRIVE><header name="source-map"/></OpenDRIVE>']),targetMap:new Blob(['<OpenDRIVE><header name="edited-map"/></OpenDRIVE>']),run}));
 assert.equal(descendants(parseXml(files.get('scenario.xosc').toString()),'LogicFile')[0].attributes.filepath,'maps/edited.xodr');assert.equal(descendants(parseXml(files.get('source/scenario.xosc').toString()),'LogicFile')[0].attributes.filepath,'maps/source.xodr');assert(files.has('source/catalogs/VehicleCatalog.xosc'));assert.equal(parseXml(files.get('maps/edited.xodr').toString()).children[0].attributes.name,'edited-map');assert.equal(parseXml(files.get('source/maps/source.xodr').toString()).children[0].attributes.name,'source-map');assert(files.get('README.txt').toString().includes('原始 Action'));
});
test('ZIP export rejects missing required resources and unsafe or colliding paths',async()=>{
 const xml=await asset('scene.xosc');await assert.rejects(buildScenarioPackage({xml,targetMap:new Blob(['target'])}),/原场景 XODR/);await assert.rejects(buildScenarioPackage({xml,sourceMap:new Blob(['source'])}),/缺少目录/);
 for(const path of ['../outside','/absolute','a/../../x','a//b','C:/private'])await assert.rejects(scenarioZip([{path,content:'x'}]),/无效/);
 await assert.rejects(scenarioZip([{path:'maps/a.xodr',content:'x'},{path:'maps/A.xodr',content:'y'}]),/重复/);
 const files=await unpack(await scenarioZip([{path:'sample.txt',content:'中国场景'.repeat(1000)}]));assert.equal(files.get('sample.txt').toString(),'中国场景'.repeat(1000));
});

test('adapted environment catalog references resolve from the root replay as well as the retained source',async()=>{
 const original=await asset('scene.xosc'),xml=original.replace('<CatalogLocations>','<CatalogLocations><EnvironmentCatalog><Directory path="external"/></EnvironmentCatalog>').replace('<Actions>','<Actions><GlobalAction><EnvironmentAction><CatalogReference catalogName="Weather" entryName="Night"/></EnvironmentAction></GlobalAction>'),catalog=await asset('VehicleCatalog.xosc');
 const environment='<OpenSCENARIO><Catalog name="Weather"><Environment name="Night"/></Catalog></OpenSCENARIO>',run={duration:1,entities:[{name:'Ego',category:'car',model:'car',dimensions:{length:4,width:2,height:1.5}}],frames:[0,1].map(time=>({time,states:[{name:'Ego',position:[10*time,0,0],heading:0,speed:10,visible:true}]}))};
 const files=await unpack(await buildScenarioPackage({xml,name:'environment.xosc',catalogs:[{xml:catalog},{xml:environment}],sourceMap:new Blob(['<OpenDRIVE/>']),targetMap:new Blob(['<OpenDRIVE/>']),run}));
 const replay=parseXml(files.get('scenario.xosc').toString());assert.equal(descendants(replay,'EnvironmentAction').length,1);assert(descendants(replay,'Directory').every(n=>files.has(n.attributes.path+'/Weather.xosc')));assert(files.has('source/catalogs/Weather.xosc'));assert(files.has('catalogs/Weather.xosc'));
});
