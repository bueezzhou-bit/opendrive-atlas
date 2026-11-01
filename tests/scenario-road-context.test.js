import test from 'node:test';
import assert from 'node:assert/strict';
import {readScenarioRoadContext} from '../src/domain/scenario-road-context.js';
const road=(id,links='',junction='-1')=>`<road id="${id}" length="10" junction="${junction}"><link>${links}</link><planView><geometry s="0" x="0" y="0" hdg="0" length="10"><line/></geometry></planView><lanes><laneSection s="0"><center><lane id="0" type="none"/></center><right><lane id="-1" type="driving"><width sOffset="0" a="3" b="0" c="0" d="0"/></lane></right></laneSection></lanes><objects><object id="private-fixture"/></objects></road>`;
test('road fitting context includes declared road and junction neighbors within two hops, preserving actual junction metadata',async()=>{
 const xml='<OpenDRIVE><header/>'+road('1','<successor elementType="junction" elementId="j"/>')+road('2','<successor elementType="road" elementId="3" contactPoint="start"/>','j')+road('3','<successor elementType="road" elementId="4" contactPoint="start"/>')+road('4')+road('isolated')+'<junction id="j"><connection id="c" incomingRoad="1" connectingRoad="2" contactPoint="start"><laneLink from="-1" to="-1"/></connection></junction></OpenDRIVE>',file=new Blob([xml]);
 const result=await readScenarioRoadContext(file,new Set(['1']));assert.deepEqual(result.roads.map(r=>r.id),['1','2','3']);assert.equal(result.junctions[0].attributes.id,'j');assert(result.roads.every(r=>r.objects.length===0&&r.signals.length===0));assert.equal(result.junctions[0].children[0].children[0].attributes.from,'-1');
 const minimal=await readScenarioRoadContext(file,new Set(['1']),{hops:0});assert.deepEqual(minimal.roads.map(r=>r.id),['1']);await assert.rejects(readScenarioRoadContext(file,new Set(['1']),{limit:2}),/超过/);
 const direct=await readScenarioRoadContext(new Blob([xml.replace('connectingRoad="2"','linkedRoad="2"')]),new Set(['1']));assert.deepEqual(direct.roads.map(r=>r.id),['1','2','3']);assert.equal(direct.junctions[0].children[0].attributes.linkedRoad,'2');
});
