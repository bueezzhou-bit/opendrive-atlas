import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {displayUnit,displayValue,nativeValue,unitText,empiricalText,actionDisplayDimension} from '../src/domain/scenario-display-units.js';
import {generalizationDimensions,generateScenarioVariants} from '../src/domain/scenario-generalization.js';
import {inspectScenarioActions,applyScenarioActionEdit} from '../src/domain/scenario-action-edit.js';
const speed={unit:'m/s',sourceEvidence:{unitStatus:'known'}},xml=await readFile(new URL('../src/web/assets/scenario-library/resources/xosc/cut-in.xosc',import.meta.url),'utf8');
test('only explicitly identified speed units convert; factors, acceleration and ambiguous units retain native meaning',()=>{
 assert.equal(displayValue(20,speed),72);assert.equal(nativeValue(72,speed),20);assert.equal(displayUnit(speed),'km/h');
 for(const d of [{unit:'倍数'},{unit:'m/s²'},{unit:''},{unit:'m/s / 秒'},{unit:'m/s',sourceEvidence:{unitStatus:'partial'}}]){assert.equal(displayValue(20,d),20);assert.notEqual(displayUnit(d),'km/h');}
 assert.equal(unitText('$EgoSpeed',speed),'$EgoSpeed');assert.equal(unitText(-10,speed),'-36');
});
test('gaussian numeric fields and empirical values convert while empirical weights remain unchanged',()=>{
 assert.equal(unitText(5,speed),'18');assert.equal(empiricalText('10:1, 20:2;30:0.5',speed),'36:1, 72:2;108:0.5');
 assert.equal(empiricalText('36:1, 72:2;108:0.5',speed,{native:true}),'10:1, 20:2;30:0.5');
});
test('relative delta and factor modes use the actual enum, including resolved parameter references',()=>{
 const field={unit:'delta：m/s；factor：倍数'},mode={attribute:'speedTargetValueType',key:'type',value:'factor'};
 assert.equal(displayUnit(actionDisplayDimension(field,[mode])),'倍数');assert.equal(displayUnit(actionDisplayDimension(field,[mode],{type:'delta'})),'km/h');
 assert.equal(displayUnit(actionDisplayDimension(field,[{...mode,value:'$Mode'}],{},{Mode:'delta'})),'km/h');
});
test('UI speed converted back to native values remains m/s in actual sampled and action-edited XOSC',()=>{
 const dims=generalizationDimensions(xml).dimensions,d=dims.find(d=>d.unit==='m/s');assert.ok(d);
 const result=generateScenarioVariants(xml,{kind:'nominal',count:1,seed:'units',dimensions:[{id:d.id,min:nativeValue(72,d),max:nativeValue(72,d),distribution:'uniform'}]});
 assert.equal(result.variants[0].values[d.id],20);assert.equal(generalizationDimensions(result.variants[0].xml).dimensions.find(v=>v.id===d.id).value,20);
 const actions=inspectScenarioActions(xml),action=actions.actions.find(a=>a.fields.some(f=>f.unit==='m/s')),field=action.fields.find(f=>f.unit==='m/s');
 const edited=applyScenarioActionEdit(xml,action,{values:{[field.key]:unitText(72,speed,{native:true})}});
 assert.equal(inspectScenarioActions(edited.xml).actions.find(a=>a.id===action.id).fields.find(f=>f.key===field.key).value,'20');
});
test('standard vehicle and profile speed fields identify units through actual references',()=>{
 const variant='<OpenSCENARIO><FileHeader revMajor="1" revMinor="1"/><ParameterDeclarations><ParameterDeclaration name="Limit" parameterType="double" value="20"/></ParameterDeclarations><CatalogLocations/><RoadNetwork/><Entities><ScenarioObject name="Ego"><Vehicle name="car" vehicleCategory="car"><Performance maxSpeed="$Limit" maxAcceleration="4" maxDeceleration="8"/></Vehicle></ScenarioObject></Entities><Storyboard><Init><Actions/></Init></Storyboard></OpenSCENARIO>';
 const dimensions=generalizationDimensions(variant).dimensions;
 const d=dimensions.find(d=>d.parameterName==='Limit');
 assert.ok(d);assert.equal(displayUnit(d),'km/h');
});
test('explicit source parameters already expressed in km/h are never converted a second time',()=>{
 const d=generalizationDimensions(xml).dimensions.find(d=>d.parameterName==='EgoSpeed');assert.equal(d.unit,'km/h');assert.equal(displayValue(108,d),108);assert.equal(nativeValue(72,d),72);
 const result=generateScenarioVariants(xml,{kind:'nominal',count:1,seed:'preserve-expression',dimensions:[{id:d.id,min:72,max:72,distribution:'uniform'}]});
 assert.equal(result.variants[0].parameters.EgoSpeed,'72');assert.match(result.variants[0].xml,/\$EgoSpeed\s*\/\s*3\.6/);
});
