import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createDashboardInventory} from '../src/domain/scenario-dashboard-inventory.js';

const functional=(automationLevel,primaryUnitId)=>({automationLevel,primaryUnitId});
const template={id:'t',title:'Merge',functional:{automationLevel:'L4',primaryUnitId:'cruise',levelConfigurations:{L2:{primaryUnitId:'lane'},L4:{primaryUnitId:'cruise'}}}};
const empty={id:'empty',title:'Lane change',functional:{levelConfigurations:{L2:{primaryUnitId:'lane'}}}};
const asset=(id,templateId,kind,level,unit)=>({id,templateId,kind,label:id,status:'adapted',functional:functional(level,unit)});
const l2=asset('l2','t','nominal','L2','lane'),l4=asset('l4','t','edge','L4','cruise');
const rows=[l2,l4,l2,{...l4,id:'old',deletedAt:'2026-12-01'},asset('historical','missing','danger','L2','lane')];

test('template totals remain stable while filtered cases and pagination reuse one inventory',()=>{
 const view=createDashboardInventory([template,empty],rows,'t');
 const filter={kind:'nominal',level:'L2',unitId:'lane',query:'L2'};
 assert.deepEqual(view.filteredRows(filter),[l2]);
 assert.equal(view.filteredRows({...filter}),view.filteredRows(filter));
 assert.deepEqual(view.filteredRows({...filter,level:'L4'}),[]);
 assert.deepEqual(view.rows,[l2,l4]);
 assert.equal(view.summary.total,2);
 assert.equal(view.summary.edge,1);
});

test('overall listings count matching rows and use level-specific template membership for empty groups',()=>{
 const view=createDashboardInventory([template,empty],rows);
 assert.deepEqual(view.filteredGroups({level:'L2',unitId:'lane'}).map(group=>[group.id,group.total]),[['t',1],['empty',0],['missing',1]]);
 assert.deepEqual(view.filteredGroups({level:'L4',unitId:'lane'}),[]);
 assert.deepEqual(view.filteredGroups({level:'L4',unitId:'cruise',query:'MERGE'}).map(group=>group.total),[1]);
 assert.equal(view.summary.total,3);
});
