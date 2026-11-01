import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {inflateRawSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {inspectScenario,prepareScenario,writeScenarioXml} from '../src/domain/scenario-import.js';
import {inspectScenarioActions,applyScenarioActionEdit} from '../src/domain/scenario-action-edit.js';
import {generalizationDimensions} from '../src/domain/scenario-generalization.js';
import {buildScenarioPackage} from '../src/domain/scenario-package.js';
import {buildGeneralizationPackage} from '../src/domain/scenario-generalization-package.js';
import {parseXml,child,descendants} from '../src/domain/xml-lite.js';
import {deleteViewerRoad,spans} from '../src/domain/viewer-delete.js';
import {serializeTemplateNode,importStructureTemplate} from '../src/domain/viewer-structure-template.js';

async function members(blob){const data=Buffer.from(await blob.arrayBuffer()),files=new Map();let offset=0;while(data.readUInt32LE(offset)===0x04034b50){const method=data.readUInt16LE(offset+8),size=data.readUInt32LE(offset+18),nameLength=data.readUInt16LE(offset+26),extra=data.readUInt16LE(offset+28),name=data.subarray(offset+30,offset+30+nameLength).toString(),start=offset+30+nameLength+extra,payload=data.subarray(start,start+size);files.set(name,(method===8?inflateRawSync(payload):payload).toString());offset=start+size;}return files;}
const asset=name=>readFile(new URL('../src/web/assets/scenarios/cut-in/'+name,import.meta.url),'utf8');
const map='<OpenDRIVE><header name="source"/></OpenDRIVE>';
const extension='<meta:Note meta:keep="yes">before <meta:Strong/> after <![CDATA[x < y]]><!--retain--></meta:Note>';

test('the real cut-in remains inspectable, editable, traceable and packageable with legal quoted > and metadata',async()=>{
 const original=await asset('scene.xosc'),catalog=await asset('VehicleCatalog.xosc'),xml=original.replace(/description="[^"]*"/,'description="cut-in a > b"').replace('<OpenSCENARIO','<OpenSCENARIO xmlns:meta="urn:meta"').replace('</OpenSCENARIO>',extension+'</OpenSCENARIO>'),before=xml;
 assert.equal(inspectScenario(xml).description,'cut-in a > b');const action=inspectScenarioActions(xml).actions.find(a=>a.actor==='Ego'&&a.type==='SpeedAction'),field=action.fields.find(f=>f.label==='绝对目标速度');assert(field);const edited=applyScenarioActionEdit(xml,action,{values:{[field.key]:'21'}}).xml;assert(edited.includes('description="cut-in a > b"'));assert(edited.includes(extension));assert.equal(descendants(parseXml(edited),'AbsoluteTargetSpeed')[0].attributes.value,'21');
 const dimensions=generalizationDimensions(edited,{includeEvidence:true}).dimensions;assert(dimensions.length>0);assert(dimensions.some(d=>d.sourceEvidence.uses.some(u=>edited.includes(u.xml))));
 const prepared=prepareScenario(edited,'maps/prepared.xodr',[catalog]),root=parseXml(prepared.xml);assert.equal(child(child(root,'RoadNetwork'),'LogicFile').attributes.filepath,'maps/prepared.xodr');assert.equal(inspectScenario(prepared.xml).description,'cut-in a > b');assert.equal(root.children.find(n=>n.name==='meta:Note').attributes['meta:keep'],'yes');assert(prepared.xml.includes('before <meta:Strong/> after <![CDATA[x < y]]><!--retain-->'));
 const packageFiles=await members(await buildScenarioPackage({xml:edited,name:'cut-in.xosc',catalogs:[{xml:catalog}],sourceMap:map})),source=packageFiles.get('scenario.xosc'),sourceRoot=parseXml(source);assert.equal(sourceRoot.attributes['xmlns:meta'],'urn:meta');assert.equal(sourceRoot.children.find(n=>n.name==='meta:Note').attributes['meta:keep'],'yes');assert(source.includes('<!--retain-->'));assert(source.includes('<![CDATA[x < y]]>'));
 const batchFiles=await members(await buildGeneralizationPackage({entries:[{id:'ns',kind:'nominal',xml:edited}],sourceMap:map,catalogs:[{xml:catalog}]})),batch=batchFiles.get('scenarios/0001/source.xosc');assert.equal(inspectScenario(batch).description,'cut-in a > b');assert.equal(parseXml(batch).children.find(n=>n.name==='meta:Note').attributes['meta:keep'],'yes');assert.equal(xml,before);
});

test('execution preparation and both package paths keep default/prefixed standard namespaces and insert matching map nodes',async()=>{
 const plain='<OpenSCENARIO><FileHeader revMajor="1" revMinor="2" description="a > b"/><ParameterDeclarations/><CatalogLocations/><Entities><ScenarioObject name="Ego"><Vehicle name="car" vehicleCategory="car"/></ScenarioObject></Entities><Storyboard><Init><Actions/></Init><StopTrigger/></Storyboard></OpenSCENARIO>';
 for(const prefix of ['', 's'])for(const hasNetwork of [false,true]){
  let xml=hasNetwork?plain.replace('<Entities>','<RoadNetwork/><Entities>'):plain;
  xml=prefix?xml.replace(/<(\/?)([A-Za-z]+)/g,'<$1s:$2').replace('<s:OpenSCENARIO>','<s:OpenSCENARIO xmlns:s="urn:scenario">'):xml.replace('<OpenSCENARIO>','<OpenSCENARIO xmlns="urn:scenario">');
  const prepared=prepareScenario(xml,'maps/prepared.xodr').xml,files=await members(await buildScenarioPackage({xml,name:'scene',sourceMap:map})),batch=await members(await buildGeneralizationPackage({entries:[{id:'namespace',kind:'nominal',xml}],sourceMap:map}));
  for(const output of [prepared,files.get('scenario.xosc'),batch.get('scenarios/0001/source.xosc')]){const root=parseXml(output),network=child(root,'RoadNetwork'),logic=child(network,'LogicFile');assert(network&&logic);assert.equal(network.namespaceURI,'urn:scenario');assert.equal(logic.namespaceURI,'urn:scenario');assert.equal(root.name,'OpenSCENARIO');assert.equal(logic.attributes.filepath.startsWith('maps/')||logic.attributes.filepath==='../../maps/source.xodr',true);}
 }
});

test('foreign default/prefixed extension actions and declarations do not become editable or sampled standard fields',()=>{
 const speed='<Private entityRef="Ego"><PrivateAction><LongitudinalAction><SpeedAction><SpeedActionDynamics dynamicsShape="step" dynamicsDimension="time" value="0"/><SpeedActionTarget><AbsoluteTargetSpeed value="123"/></SpeedActionTarget></SpeedAction></LongitudinalAction></PrivateAction></Private>',xml='<OpenSCENARIO xmlns:m="urn:meta"><FileHeader revMajor="1" revMinor="2"/><ParameterDeclarations><m:ParameterDeclaration name="foreign" parameterType="double" value="3"/></ParameterDeclarations><Entities><ScenarioObject name="Ego"><Vehicle name="car" vehicleCategory="car"/></ScenarioObject></Entities><Storyboard><Init><Actions><Extension xmlns="urn:meta">'+speed+'</Extension><m:Extension>'+speed+'</m:Extension></Actions></Init><StopTrigger/></Storyboard></OpenSCENARIO>';
 assert.equal(generalizationDimensions(xml,{includeEvidence:true}).dimensions.length,0);assert.equal(inspectScenarioActions(xml).actions.length,0);const serialized=writeScenarioXml(parseXml(xml));assert(serialized.includes('<m:ParameterDeclaration'));assert(serialized.includes('xmlns="urn:meta"'));assert(serialized.includes('value="123"'));
});

test('road deletion and paired-tag template serialization preserve inherited qualified metadata',()=>{
 const xml='<OpenDRIVE xmlns:m="urn:meta"><header/><road id="1" m:note="a > b"><signals><signal id="s"/></signals><m:Note m:keep="yes"/></road><road id="2"><signals><signalReference id="s"/></signals><m:Note m:keep="retained"/></road></OpenDRIVE>',result=deleteViewerRoad(xml,'1').xml;assert.equal(descendants(parseXml(result),'road').length,1);assert.equal(descendants(parseXml(result),'signalReference').length,0);assert(result.includes('<m:Note m:keep="retained"/>'));assert(spans(xml,n=>n.name==='road')[0].attributes['m:note']==='a > b');
 const road=parseXml(xml).children.find(n=>n.name==='road'),text=serializeTemplateNode(structuredClone(road));assert(text.includes('xmlns:m="urn:meta"'));assert(text.includes('<m:Note m:keep="yes"></m:Note>'));assert.equal(parseXml(text).attributes['m:note'],'a > b');const hash=value=>createHash('sha256').update(value).digest('hex');assert.equal(hash(serializeTemplateNode(parseXml(text))),hash(text));
});

test('map span selection and template transforms keep foreign road/reference metadata opaque',()=>{
 const foreign='<road xmlns="urn:meta" id="metadata-road"><roadId roadId="not-a-source-road"/></road>',xml='<OpenDRIVE><header/><road id="1"/><road id="2"/>'+foreign+'</OpenDRIVE>',result=deleteViewerRoad(xml,'1').xml;
 assert.equal(spans(xml,n=>n.path.length===2&&n.name==='road').length,2);assert(result.includes(foreign));assert.throws(()=>deleteViewerRoad(xml,'metadata-road'),/找不到/);
 const source='<OpenDRIVE xmlns:m="urn:meta"><header/><road id="7" name="road" length="10" junction="-1"><planView><geometry s="0" x="0" y="0" hdg="0" length="10"><line/></geometry></planView><lanes><laneSection s="0"><center><lane id="0" type="none"/></center></laneSection></lanes><m:Reference roadId="not-a-source-road"><road xmlns="" roadId="also-metadata"/></m:Reference></road></OpenDRIVE>',imported=importStructureTemplate('<OpenDRIVE><header/></OpenDRIVE>',{name:'namespaced metadata',xml:source},{x:0,y:0,z:0}),root=parseXml(imported.xml),note=descendants(root,'m:Reference')[0];
 assert(note);assert.equal(note.attributes.roadId,'not-a-source-road');assert.equal(note.children[0].attributes.roadId,'also-metadata');assert.equal(note.children[0].name,'#foreign:road');assert.match(imported.xml,/<m:Reference roadId="not-a-source-road">/);
});
