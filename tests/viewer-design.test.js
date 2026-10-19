import test from 'node:test';
import assert from 'node:assert/strict';
import {createRoad,configureRoad,createViewerRoundabout,readRoadDesign} from '../src/domain/viewer-design.js';
import {parseXml,child,children} from '../src/domain/xml-lite.js';
import {parseViewerRoad,profileValue,sampleViewerRoad} from '../src/domain/viewer-map.js';
import {connectViewerXml} from '../src/domain/viewer-connect.js';
const design={type:'town',shoulder:1,curb:.2,median:2,sections:[{s:0,left:1,right:2,width:3.5,endWidth:3.8,mark:'broken'}]};
const points=[{x:0,y:0,z:10},{x:30,y:5,z:12},{x:60,y:20,z:15}];
test('drawn roads fit finite curves with templates and unique IDs',()=>{
 const r=createRoad('<OpenDRIVE></OpenDRIVE>',points,design),node=child(parseXml(r.xml),'road'),road=parseViewerRoad(node);
 assert.equal(road.id,'drawn_1');assert.ok(road.length>60);assert.ok(sampleViewerRoad(road).positions.every(Number.isFinite));assert.equal(child(node,'type').attributes.type,'town');assert.deepEqual(child(child(node,'lanes'),'laneSection').children.map(n=>n.name),['left','center','right']);
 assert.equal(createRoad(r.xml,points,design).id,'drawn_2');assert.throws(()=>createRoad(r.xml,[points[0],points[0]],design),/至少/);
});
test('section design tapers added and removed lanes and preserves reference geometry',()=>{
 const initial=createRoad('<OpenDRIVE></OpenDRIVE>',[{x:0,y:0,z:0},{x:100,y:0,z:0}],{...design,shoulder:0,curb:0,median:0});const input={...design,shoulder:0,curb:0,median:0,sections:[{s:0,left:0,right:2,width:3.5,endWidth:3.5,mark:'solid'},{s:30,left:0,right:3,width:3.5,endWidth:3.5,mark:'broken'},{s:70,left:0,right:2,width:3.5,endWidth:3.5,mark:'solid'}]};
 const result=configureRoad(initial.xml,'drawn_1',input),road=parseViewerRoad(child(parseXml(result.xml),'road')),extra=road.sections[1].lanes.find(l=>l.id===-3);assert.equal(profileValue(extra.widths,0,'sOffset'),0);assert.ok(Math.abs(profileValue(extra.widths,40,'sOffset'))<1e-8);assert.ok(profileValue(extra.widths,20,'sOffset')>3);assert.equal(readRoadDesign(result.xml,'drawn_1').design.sections.length,3);assert.equal(result.xml.match(/<planView[\s\S]*?<\/planView>/)[0],initial.xml.match(/<planView[\s\S]*?<\/planView>/)[0]);
 assert.throws(()=>configureRoad(initial.xml,'drawn_1',{...input,sections:[{...input.sections[0],s:1}]}),/首段/);
});

test('linked boundary design rejects topology changes and preserves lane links on compatible edits',()=>{
 let created=createRoad('<OpenDRIVE></OpenDRIVE>',[{x:0,y:0,z:0},{x:100,y:0,z:0}],{...design,shoulder:0,curb:0,median:0}).xml;
 created=created.replace('<planView','<link><predecessor elementType="road" elementId="outside" contactPoint="end"/></link><planView').replace('<link ></link>','<link><predecessor id="1"/></link>');
 assert.throws(()=>configureRoad(created,'drawn_1',design),/连接端/);
 const compatible={...design,shoulder:0,curb:0,median:0};assert.match(configureRoad(created,'drawn_1',compatible).xml,/elementId="outside"/);
 const accessories={...design,shoulder:.7,curb:.15,median:0,shoulderHeight:.08,curbHeight:.12};const edited=configureRoad(created,'drawn_1',accessories).xml;assert.match(edited,/elementId="outside"/);assert.equal(readRoadDesign(edited,'drawn_1').design.shoulder,.7);assert.equal(readRoadDesign(edited,'drawn_1').design.curb,.15);
});

test('adding shoulder and curb to a connected road preserves reciprocal lane mappings',()=>{
 const base={...design,shoulder:0,curb:0,median:0,sections:[{...design.sections[0],endWidth:3.5}]},a=createRoad('<OpenDRIVE></OpenDRIVE>',[{x:0,y:0,z:0},{x:100,y:0,z:0}],base),b=createRoad(a.xml,[{x:100,y:0,z:0},{x:200,y:0,z:0}],base),connected=connectViewerXml(b.xml,a.id,b.id).xml;
 const edited=configureRoad(connected,a.id,{...base,shoulder:.6,curb:.15,shoulderHeight:.08,curbHeight:.12}).xml,root=parseXml(edited),roads=children(root,'road').map(n=>parseViewerRoad(n)),first=roads.find(r=>r.id===a.id),second=roads.find(r=>r.id===b.id);
 assert.deepEqual(first.sections.at(-1).lanes.filter(l=>l.id&&l.type==='driving').map(l=>[l.id,l.links.find(link=>link.type==='successor')?.id]),second.sections[0].lanes.filter(l=>l.id&&l.type==='driving').map(l=>[l.id,l.links.find(link=>link.type==='predecessor')?.id]));
 assert.equal(readRoadDesign(edited,a.id).design.shoulder,.6);assert.equal(readRoadDesign(edited,a.id).design.curb,.15);
 const oneSide=configureRoad(connected,a.id,{...base,accessories:{sidewalk:{left:{width:0,height:0},right:{width:1.5,height:.15}}}}).xml,firstSide=parseViewerRoad(children(parseXml(oneSide),'road').find(r=>r.attributes.id===a.id));assert(!firstSide.sections[0].lanes.some(l=>l.type==='sidewalk'&&l.id>0));assert(firstSide.sections[0].lanes.some(l=>l.type==='sidewalk'&&l.id<0));assert.deepEqual(firstSide.sections.at(-1).lanes.filter(l=>l.type==='driving').map(l=>[l.id,l.links.find(x=>x.type==='successor')?.id]),first.sections.at(-1).lanes.filter(l=>l.type==='driving').map(l=>[l.id,l.links.find(x=>x.type==='successor')?.id]));
});

test('per-lane markings and raised cross-sections round trip and render above road base',()=>{
 const c={...design,shoulderHeight:.1,curbHeight:.25,medianHeight:.5,sections:[{...design.sections[0],laneMarks:{'0':'solid solid','-2':'solid','-3':'none'}}]};
 const result=createRoad('<OpenDRIVE></OpenDRIVE>',[{x:0,y:0,z:0},{x:50,y:0,z:0}],c),road=parseViewerRoad(child(parseXml(result.xml),'road')),read=readRoadDesign(result.xml,result.id).design;
 assert.equal(read.shoulder,1);assert.equal(read.curb,.2);assert.equal(read.median,2);assert.equal(read.shoulderHeight,.1);assert.equal(read.curbHeight,.25);assert.equal(read.medianHeight,.5);assert.equal(read.sections[0].laneMarks['-2'],'solid');assert.equal(read.sections[0].laneMarks['-3'],'none');
 const mesh=sampleViewerRoad(road,2);assert.ok([...mesh.positions].filter((v,i)=>i%3===1).some(v=>Math.abs(v-.5)<1e-6));assert.ok([...mesh.white].filter((v,i)=>i%3===1).some(v=>v>.3));assert.equal(mesh.bounds[4],.5);assert.ok([...mesh.yellow].filter((v,i)=>i%3===1).every(v=>v>.5));
 assert.throws(()=>configureRoad(result.xml,result.id,{...c,curbHeight:-1}),/高度/);
});

test('single-side accessories round trip without changing legacy dual-side width semantics',()=>{
 const base={...design,sidewalk:2,sidewalkHeight:.15,accessories:{shoulder:{left:{width:1,height:.1},right:{width:0,height:0}},curb:{left:{width:0,height:0},right:{width:.2,height:.2}},median:{left:{width:2,height:.4},right:{width:0,height:0}},sidewalk:{left:{width:0,height:0},right:{width:2,height:.15}}}},result=createRoad('<OpenDRIVE></OpenDRIVE>',[{x:0,y:0,z:0},{x:90,y:0,z:0}],base),read=readRoadDesign(result.xml,result.id).design;
 assert.deepEqual(read.accessories,base.accessories);assert.equal(read.median,2);assert.equal(read.accessoryDifferences.sidewalk,true);
 const road=parseViewerRoad(child(parseXml(result.xml),'road'));assert.deepEqual(road.sections[0].lanes.filter(l=>l.id>0).map(l=>l.type),['median','driving','shoulder']);assert.deepEqual(road.sections[0].lanes.filter(l=>l.id<0).map(l=>l.type),['driving','driving','curb','sidewalk']);assert(sampleViewerRoad(road).positions.every(Number.isFinite));
 const legacy=createRoad('<OpenDRIVE></OpenDRIVE>',[{x:0,y:0,z:0},{x:90,y:0,z:0}],design);assert.equal(readRoadDesign(legacy.xml,legacy.id).design.accessories.median.left.width,1);
 assert.throws(()=>createRoad('<OpenDRIVE></OpenDRIVE>',points,{...base,accessories:{shoulder:{left:{width:NaN,height:0}}}}),/宽度/);
});

test('editing one side retains the other source lane profiles and metadata across section splits',()=>{
 const base={...design,median:0,curb:0,shoulder:2,sections:[{...design.sections[0],left:1,right:1,endWidth:3.5}]};let xml=createRoad('<OpenDRIVE></OpenDRIVE>',[{x:0,y:0,z:0},{x:100,y:0,z:0}],base).xml;
 const root=child(parseXml(xml),'road'),right=children(child(child(child(root,'lanes'),'laneSection'),'right'),'lane').find(l=>l.attributes.type==='shoulder'),old=serializeForTest(right),replacement=old.replace(/<width[^>]*>[\s\S]*?<\/width>/,'<width sOffset="0" a="2" b=".01" c=".0001" d="0"/><width sOffset="30" a="2.39" b=".02" c="0" d="0"/>').replace('</lane>','<material sOffset="0" surface="paving" friction="0.7"/><userData code="source-side" value="retain"/></lane>');
 const spanStart=xml.indexOf('<right'),spanEnd=xml.indexOf('</right>',spanStart);xml=xml.slice(0,spanStart)+xml.slice(spanStart,spanEnd).replace(old,replacement)+xml.slice(spanEnd);
 const source=parseViewerRoad(child(parseXml(xml),'road')),read=readRoadDesign(xml,'drawn_1').design;read.accessories.shoulder.left={width:1.2,height:.2};read.accessoryPreserve.shoulder.left=false;read.sections.push({...read.sections[0],s:50});
 const output=configureRoad(xml,'drawn_1',read).xml,updated=parseViewerRoad(child(parseXml(output),'road'));
 for(const station of [0,10,29,30,49,50,60,99]){const before=source.sections.filter(s=>s.s<=station).at(-1),after=updated.sections.filter(s=>s.s<=station).at(-1),a=before.lanes.find(l=>l.type==='shoulder'&&l.id<0),b=after.lanes.find(l=>l.type==='shoulder'&&l.id<0);assert.ok(Math.abs(profileValue(a.widths,station-before.s,'sOffset')-profileValue(b.widths,station-after.s,'sOffset'))<1e-10);}
 assert.equal(readRoadDesign(output,'drawn_1').design.accessories.shoulder.left.width,1.2);assert.match(output,/code="source-side"/);assert.match(output,/friction="0.7"/);assert.throws(()=>configureRoad(xml,'drawn_1',{...read,accessorySourceRoadId:'other'}),/来源道路/);
});

function serializeForTest(n){return `<${n.name} ${Object.entries(n.attributes).map(([k,v])=>`${k}="${v}"`).join(' ')}>${n.children.map(serializeForTest).join('')}</${n.name}>`;}

