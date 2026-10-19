import test from 'node:test';
import assert from 'node:assert/strict';
import {selectScenarioControl} from '../src/domain/scenario-control-selection.js';

test('Shift selection includes both endpoints, works backwards and retains its original anchor',()=>{
 const controls=Array.from({length:8},()=>({visible:true}));controls[3].visible=false;
 const first=selectScenarioControl(controls,[],6),range=selectScenarioControl(controls,first.selection,1,{anchorIndex:first.anchorIndex,shift:true});
 assert.deepEqual(range,{selection:[1,2,4,5,6],activeIndex:1,anchorIndex:6});
 assert.deepEqual(selectScenarioControl(controls,range.selection,4,{anchorIndex:range.anchorIndex,shift:true}).selection,[4,5,6]);
 assert.deepEqual(selectScenarioControl(controls,[],2,{shift:true}).selection,[2]);
 assert.deepEqual(selectScenarioControl(controls,[0,1,2,4,5,6,7],2,{shift:true}).selection,[2]);
});

test('Ctrl toggles, Ctrl Shift adds the range and a normal click retains an existing group for dragging',()=>{
 const controls=Array.from({length:8},()=>({visible:true}));
 assert.deepEqual(selectScenarioControl(controls,[0,1],1,{toggle:true}).selection,[0]);
 assert.deepEqual(selectScenarioControl(controls,[0,7],4,{anchorIndex:2,shift:true,toggle:true}).selection,[0,2,3,4,7]);
 assert.deepEqual(selectScenarioControl(controls,[1,2,3],2).selection,[1,2,3]);
 assert.deepEqual(selectScenarioControl(controls,[1,2,3],5).selection,[5]);
});
