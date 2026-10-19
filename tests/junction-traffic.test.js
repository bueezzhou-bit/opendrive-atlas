import test from 'node:test';
import assert from 'node:assert/strict';
import {parseXml,children,child} from '../src/domain/xml-lite.js';
import {readJunctionTraffic,patchJunctionTraffic} from '../src/domain/junction-traffic.js';
import {parseViewerRoad} from '../src/domain/viewer-map.js';
import {furnitureKind} from '../src/domain/road-furniture.js';
import {resolveTrafficLight} from '../src/domain/traffic-lights.js';
import {resolveTrafficSign} from '../src/domain/traffic-signs.js';
import {routeSpeedAt} from '../src/domain/route-speed.js';
import {registerHooks} from 'node:module';

const road=(id,junction,signals='',objects='',links='')=>`<road id="${id}" name="${id}" junction="${junction}" length="300"><link>${links}</link><planView><geometry s="0" x="0" y="0" hdg="0" length="300"><line/></geometry></planView><lanes><laneSection s="0"><right><lane id="-1" type="driving"><width sOffset="0" a="3.5" b="0" c="0" d="0"/></lane></right></laneSection></lanes><objects>${objects}</objects><signals>${signals}</signals></road>`;
const signal=(id,s,attrs='',inner='')=>`<signal id="${id}" s="${s}" t="-4" ${attrs.includes('dynamic=')?'':'dynamic="no"'} orientation="+" ${attrs.includes('name=')?'':'name="Source &amp; name"'} custom="retain" ${attrs}>${inner}</signal>`;
const source=`<OpenDRIVE><!-- source layout must survive -->${road('arm','-1',signal('near',250,'country="CN" type="1010203800001413" subtype="100" value="100" unit="km/h"','<validity fromLane="-1" toLane="-1"/><userData code="vendor.keep" value="&amp;raw"/>')+signal('far',10,'name="TrafficLight" dynamic="yes"')+signal('stop-line',290,'name="Stop_Line"','<dependency id="physical" type="trafficLight"/>')+'<signalReference id="referenced" s="295" t="0" orientation="+"/>', '<object id="park" s="280" type="trafficSign" name="NoParking"/><object id="building" s="280" type="building"/>','<successor elementType="junction" elementId="J"/>')}${road('connector','J',signal('lamp',10,'dynamic="yes" type="1000011" subtype="10" country="CN"'))}${road('other','-1',signal('physical',20,'name="TrafficLight" dynamic="yes"')+signal('referenced',25,'name="TrafficLight" dynamic="yes"')+signal('controlled',30,'name="TrafficLight" dynamic="yes"')+signal('unrelated',290,'name="TrafficLight" dynamic="yes"'))}<controller id="C"><control signalId="controlled"/></controller><junction id="J"><controller id="C"/></junction></OpenDRIVE>`;
const item=(xml,id)=>readJunctionTraffic(xml,'J').items.find(i=>i.id===id);
const target={roadId:'arm',id:'near',element:'signal'};

test('junction inventory uses explicit topology, bounded approach stations and signal/controller references',()=>{
 const result=readJunctionTraffic(source,'J');
 assert.deepEqual(result.items.map(i=>i.id).sort(),['controlled','lamp','near','park','physical','referenced','stop-line']);
 assert.equal(item(source,'near').association,'approach');assert.equal(item(source,'lamp').association,'connector');
 assert.equal(item(source,'controlled').association,'controller');assert.equal(item(source,'physical').association,'dependency');assert.equal(item(source,'referenced').association,'reference');
 assert.equal(item(source,'park').kind,'sign');assert.equal(item(source,'lamp').face,'left');
 assert(!result.items.some(i=>['far','unrelated','building'].includes(i.id)));
 assert.equal(readJunctionTraffic(source,'J',{approachDistance:20}).items.some(i=>i.id==='near'),false);
 assert.deepEqual(readJunctionTraffic(source,'absent').items,[]);
});

test('speed edits round-trip source metadata without stale catalog subtype becoming a maximum limit',()=>{
 const beforeOther=source.match(/<road id="other"[\s\S]*?<\/road>/)[0];
 const result=patchJunctionTraffic(source,'J',{...target,kind:'sign',signKind:'minimum-speed',value:40,unit:'km/h'}),node=children(parseXml(result.xml),'road').find(n=>n.attributes.id==='arm'),roadData=parseViewerRoad(node),sign=roadData.signals.find(s=>s.id==='near');
 assert.equal(resolveTrafficSign(sign).kind,'minimum-speed');assert.equal(resolveTrafficSign(sign).value,40);assert.equal(sign.subtype,'100');
 const rawSignal=children(child(node,'signals'),'signal').find(n=>n.attributes.id==='near');assert.equal(rawSignal.attributes.value,'40');assert.equal(rawSignal.attributes.unit,'km/h');assert(!rawSignal.children.some(n=>n.attributes.code==='atlas.traffic.value'||n.attributes.code==='atlas.traffic.unit'));
 assert.equal(routeSpeedAt(roadData,0,-1,260).kmh,60);
 assert.equal(result.xml.match(/<road id="other"[\s\S]*?<\/road>/)[0],beforeOther);
 assert(result.xml.includes('<!-- source layout must survive -->'));assert(result.xml.includes('<validity fromLane="-1" toLane="-1"/>'));assert(result.xml.includes('<userData code="vendor.keep" value="&amp;raw"/>'));assert(result.xml.includes('custom="retain"'));assert(result.xml.includes('name="Source &amp; name"'));
 const maximum=patchJunctionTraffic(result.xml,'J',{...target,signKind:'speed-limit',value:35,unit:'mph'}).xml,newRoad=parseViewerRoad(children(parseXml(maximum),'road').find(n=>n.attributes.id==='arm'));
 assert.equal(routeSpeedAt(newRoad,0,-1,260).kmh,35*1.609344);
 assert.equal(children(child(children(parseXml(maximum),'road')[0],'signals'),'signal')[0].children.filter(n=>n.name==='userData'&&n.attributes.code==='atlas.traffic.sign').length,1);
});

test('source face and sign overrides survive the production road parser while unknown codes stay unknown',()=>{
 const lamp=patchJunctionTraffic(source,'J',{roadId:'connector',id:'lamp',element:'signal',kind:'light',face:'right'}).xml,parsed=parseViewerRoad(children(parseXml(lamp),'road').find(n=>n.attributes.id==='connector')).signals[0];
 assert.equal(resolveTrafficLight(parsed),'right');assert.equal(furnitureKind(parsed),'light');assert.equal(parsed.type,'1000011');assert.equal(parsed.subtype,'10');
 const parking=patchJunctionTraffic(source,'J',{roadId:'arm',id:'park',element:'object',kind:'sign',signKind:'prohibited'}).xml,object=parseViewerRoad(children(parseXml(parking),'road')[0]).objects[0];
 assert.equal(furnitureKind(object),'sign');assert.equal(resolveTrafficSign(object).kind,'prohibited');assert.equal(resolveTrafficSign(object).shape,'circle');
 const objectLimit=patchJunctionTraffic(source,'J',{roadId:'arm',id:'park',element:'object',kind:'sign',signKind:'speed-limit',value:25,unit:'km/h'}).xml,objectRoad=parseViewerRoad(children(parseXml(objectLimit),'road')[0]);
 const rawObject=children(child(children(parseXml(objectLimit),'road')[0],'objects'),'object')[0];assert(!Object.hasOwn(rawObject.attributes,'value'));assert(!Object.hasOwn(rawObject.attributes,'unit'));
 assert.equal(rawObject.children.find(n=>n.attributes.code==='atlas.traffic.value').attributes.value,'25');assert.equal(rawObject.children.find(n=>n.attributes.code==='atlas.traffic.unit').attributes.value,'km/h');
 // No lane validity or orientation is invented when the source object has none.
 objectRoad.signals=[];assert.equal(routeSpeedAt(objectRoad,0,-1,290).kmh,25);
 assert.equal(resolveTrafficSign({country:'CN',type:'999',value:'60'}).kind,'unknown');
 assert.equal(resolveTrafficSign({name:'NoParking'}).kind,'no-parking');
});

test('invalid speeds, ambiguous or out-of-scope identities and cross-type fields cannot mutate XML',()=>{
 for(const value of [-1,0,Infinity,NaN,'',301])assert.throws(()=>patchJunctionTraffic(source,'J',{...target,kind:'sign',signKind:'speed-limit',value,unit:'km/h'}),/限速/);
 assert.throws(()=>patchJunctionTraffic(source,'J',{...target,kind:'sign',signKind:'speed-limit',value:200,unit:'mph'}),/限速/);
 assert.throws(()=>patchJunctionTraffic(source,'J',{...target,kind:'light',face:'left',value:40}),/不能配置/);
 assert.throws(()=>patchJunctionTraffic(source,'J',{...target,signKind:'no-parking',value:40}),/仅最高/);
 assert.throws(()=>patchJunctionTraffic(source,'J',{...target,id:'far',kind:'light',face:'round'}),/唯一交通信号/);
 const duplicate=source.replace('</OpenDRIVE>',road('duplicate','-1',signal('near',280))+'</OpenDRIVE>');
 assert.throws(()=>patchJunctionTraffic(duplicate,'J',{...target,signKind:'no-entry'}),/唯一交通信号/);
 assert.throws(()=>patchJunctionTraffic(source,'missing',{...target,signKind:'no-entry'}),/找不到该路口/);
 assert(source.includes('value="100"'));
});

test('all existing recognized sign types can be saved without being silently converted',()=>{
 for(const kind of ['stop','yield','parking','turn-left','turn-right','straight','warning','no-parking','no-stopping']){
  const edited=patchJunctionTraffic(source,'J',{...target,kind:'sign',signKind:kind}).xml;
  assert.equal(item(edited,'near').sign.kind,kind);
  const unchanged=patchJunctionTraffic(edited,'J',target).xml;assert.equal(item(unchanged,'near').sign.kind,kind);
 }
});

test('object speed extensions override legacy vendor attributes and incompatible changes remove stale overrides',()=>{
 const legacy=source.replace('<object id="park" s="280" type="trafficSign" name="NoParking"/>','<object id="park" s="280" type="trafficSign" name="NoParking" value="90" unit="km/h" vendor="keep"/>');
 const targetObject={roadId:'arm',id:'park',element:'object'},edited=patchJunctionTraffic(legacy,'J',{...targetObject,kind:'sign',signKind:'speed-limit',value:22.5,unit:'km/h'}).xml;
 assert.equal(item(edited,'park').sign.value,22.5);const raw=children(child(children(parseXml(edited),'road')[0],'objects'),'object')[0];assert.equal(raw.attributes.value,'90');assert.equal(raw.attributes.unit,'km/h');assert.equal(raw.attributes.vendor,'keep');
 const noEntry=patchJunctionTraffic(edited,'J',{...targetObject,signKind:'no-entry'}).xml;
 assert.equal(item(noEntry,'park').sign.kind,'no-entry');assert.equal(item(noEntry,'park').sign.value,null);assert(!noEntry.includes('atlas.traffic.value'));assert(!noEntry.includes('atlas.traffic.unit'));
 const lamp=patchJunctionTraffic(edited,'J',{...targetObject,kind:'light',face:'right'}).xml;
 assert.equal(item(lamp,'park').kind,'light');assert.equal(item(lamp,'park').sign.kind,'unknown');assert(!lamp.includes('atlas.traffic.value'));assert(!lamp.includes('atlas.traffic.unit'));assert(!lamp.includes('atlas.traffic.sign'));
 const convertedSignal=patchJunctionTraffic(source,'J',{...target,kind:'light',face:'round'}).xml,roadData=parseViewerRoad(children(parseXml(convertedSignal),'road')[0]);assert.equal(routeSpeedAt(roadData,0,-1,260).kmh,60);
});

test('invalid object speed extension pairs cannot revive stale vendor speed values',()=>{
 for(const [value,unit]of [['Infinity','km/h'],['-1','km/h'],['60','invalid'],['100','m/s'],['','km/h']]){
  const extension=`<object id="park" s="280" type="trafficSign" name="SpeedLimit" value="90" unit="km/h"><userData code="atlas.traffic.kind" value="sign"/><userData code="atlas.traffic.sign" value="speed-limit"/><userData code="atlas.traffic.value" value="${value}"/><userData code="atlas.traffic.unit" value="${unit}"/></object>`;
  const invalid=source.replace('<object id="park" s="280" type="trafficSign" name="NoParking"/>',extension),parsed=parseViewerRoad(children(parseXml(invalid),'road')[0]);
  parsed.signals=[];assert.equal(resolveTrafficSign(parsed.objects[0]).value,null,`${value} ${unit}`);assert.equal(routeSpeedAt(parsed,0,-1,290).kmh,60);
 }
});

test('the production routing worker retains edited object speed signs after pruning source furniture',async()=>{
 const hooks=registerHooks({resolve(specifier,context,next){return next(specifier.startsWith('/domain/')?new URL('../src'+specifier,import.meta.url).href:specifier,context);}}),messages=[];
 const previousSelf=globalThis.self,previousPost=globalThis.postMessage;
 try{
  globalThis.self={};globalThis.postMessage=message=>messages.push(message);
  await import('../src/web/viewer-route-worker.js');
  const xml=patchJunctionTraffic(source,'J',{roadId:'arm',id:'park',element:'object',kind:'sign',signKind:'speed-limit',value:25,unit:'km/h'}).xml;
  await self.onmessage({data:{action:'load',file:new Blob([xml])}});assert.equal(messages.at(-1).type,'ready');
  const stops=[];for(const x of [270,295]){await self.onmessage({data:{action:'snap',role:'stop',roadId:'arm',position:[x,0,1.75]}});assert.equal(messages.at(-1).type,'snap');stops.push(messages.at(-1).point);}
  await self.onmessage({data:{action:'plan',stops}});assert.equal(messages.at(-1).type,'route');
  const route=messages.at(-1).route;assert.deepEqual(route.speedLimits.map(limit=>limit.kmh),[100,25]);assert(route.dense.filter(point=>point.position[0]>=280).every(point=>point.speedLimitKmh===25));
 }finally{hooks.deregister();if(previousSelf===undefined)delete globalThis.self;else globalThis.self=previousSelf;if(previousPost===undefined)delete globalThis.postMessage;else globalThis.postMessage=previousPost;}
});
