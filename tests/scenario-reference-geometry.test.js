import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectReferenceGeometry,referenceVehicleLimits} from '../src/domain/scenario-reference-geometry.js';
const circle=radius=>({entities:[{name:'Ego',category:'car',dimensions:{length:4.5}}],frames:Array.from({length:101},(_,i)=>{const a=i*.01;return {time:i*.05,states:[{name:'Ego',visible:true,position:[radius*Math.sin(a),0,-radius*Math.cos(a)],heading:-a}]};})}),xml='<OpenSCENARIO><Entities><ScenarioObject name="Ego"><Vehicle name="car"><Axles><FrontAxle positionX="2.7" maxSteering="0.6"/><RearAxle positionX="0"/></Axles></Vehicle></ScenarioObject></Entities></OpenSCENARIO>';
test('slowing a geometrically impossible turn cannot satisfy the declared axle limit',()=>{assert(!inspectReferenceGeometry(circle(2),{xml}).passed);assert(inspectReferenceGeometry(circle(6),{xml}).passed);assert.equal(referenceVehicleLimits(circle(6),{xml}).get('Ego').source,'declared_axles');});
test('vehicle rotation while stationary is rejected, with explicit exclusion for proven attached bodies',()=>{const run=circle(6);for(const f of run.frames)f.states[0].position=[0,0,0];assert(!inspectReferenceGeometry(run,{xml}).passed);assert(inspectReferenceGeometry(run,{xml,excludeNames:['Ego']}).passed);});

test('declared rear steering contributes to the necessary curvature envelope',()=>{const fourWheel=xml.replace('RearAxle positionX="0"','RearAxle maxSteering="0.6" positionX="0"');assert(inspectReferenceGeometry(circle(2),{xml:fourWheel}).passed);});
