import test from 'node:test';
import assert from 'node:assert/strict';
import {templateCoreReference} from '../src/domain/scenario-template-core-reference.js';
const run={ego:'Ego',entities:[{name:'Ego',category:'car'},{name:'Lead',category:'car'},{name:'AtlasInteractionVehicle',category:'car'}],frames:[{time:0,states:[{name:'Ego'},{name:'Lead'},{name:'AtlasInteractionVehicle'}],ruleStates:{RuleState_test:'on'}}]};
test('a core alternative retains required lead traffic, input channels and original data',()=>{const before=JSON.stringify(run),result=templateCoreReference(run,'前车减速跟车');assert(result.allowed);assert.deepEqual(result.removed,['AtlasInteractionVehicle']);assert.deepEqual(result.run.entities.map(e=>e.name),['Ego','Lead']);assert.deepEqual(result.run.frames[0].ruleStates,run.frames[0].ruleStates);assert.equal(JSON.stringify(run),before);});
test('the only required traffic target cannot be dropped to manufacture a passing replacement',()=>{const source={...run,entities:run.entities.filter(e=>e.name!=='Lead')};assert(!templateCoreReference(source,'对向会车').allowed);assert(templateCoreReference(source,'限速标志响应').allowed);});
