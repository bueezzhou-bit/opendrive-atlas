import test from 'node:test';
import assert from 'node:assert/strict';
import {scenarioWorkflowState} from '../src/domain/scenario-workflow.js';
const steps=state=>Object.fromEntries(scenarioWorkflowState(state).steps.map(s=>[s.id,s]));
test('scenario stages expose prerequisites and only advance after an applied source and confirmed boundary',()=>{
 assert.equal(steps({}).boundary.enabled,false);
 const source={imported:true,ready:true};assert.equal(steps(source).editing.enabled,true);assert.match(steps(source).boundary.reason,/适配并应用/);
 const applied={...source,applied:true};assert.equal(steps(applied).boundary.enabled,true);assert.equal(steps(applied).generalization.enabled,false);
 assert.equal(steps({...applied,boundaryConfirmed:true}).generalization.enabled,true);
});
test('pending edits, missing dependencies, running tasks and invalidated boundaries block forward navigation',()=>{
 const valid={imported:true,applied:true,ready:true,boundaryConfirmed:true};
 assert.match(steps({...valid,pending:true}).boundary.reason,/应用或取消/);
 assert.equal(steps({...valid,pending:true}).generalization.enabled,false);
 assert.equal(steps({...valid,ready:false,blockedReason:'需要原地图'}).boundary.reason,'需要原地图');
 assert(scenarioWorkflowState({...valid,busy:true}).steps.every(s=>!s.enabled));
 assert.equal(steps({...valid,boundaryConfirmed:false}).generalization.enabled,false);assert.equal(steps({...valid,boundaryConfirmed:false}).boundary.enabled,true);
});
