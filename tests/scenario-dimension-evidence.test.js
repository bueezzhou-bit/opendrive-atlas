import test from 'node:test';
import assert from 'node:assert/strict';
import {generalizationDimensions} from '../src/domain/scenario-generalization.js';

const scene=(declarations,story='',initial='')=>`<OpenSCENARIO>
<FileHeader revMajor="1" revMinor="2"/>
<ParameterDeclarations>${declarations}</ParameterDeclarations>
<CatalogLocations/><RoadNetwork/>
<Entities><ScenarioObject name="Ego"><Vehicle name="car" vehicleCategory="car"/></ScenarioObject></Entities>
<Storyboard><Init><Actions>${initial}</Actions></Init>${story}<StopTrigger/></Storyboard>
</OpenSCENARIO>`;
const parameter=(name,value)=>`<ParameterDeclaration name="${name}" parameterType="double" value="${value}"/>`;
const condition=value=>`<Condition name="cut-in" delay="0" conditionEdge="rising"><ByEntityCondition><TriggeringEntities triggeringEntitiesRule="any"><EntityRef entityRef="Ego"/></TriggeringEntities><EntityCondition><TimeHeadwayCondition entityRef="Target" value="${value}" freespace="true" alongRoute="true" rule="lessThan"/></EntityCondition></ByEntityCondition></Condition>`;

test('evidence traces real headway condition units, root aliases, local shadowing and original source lines',()=>{
 const xml=scene(parameter('K','1.5')+parameter('Alias','$K')+parameter('SpeedNamedButUnused','2'),`<Story name="S"><Act name="A"><StartTrigger>${condition('$Alias')}</StartTrigger><ManeuverGroup name="G"><Actors selectTriggeringEntities="false"><EntityRef entityRef="Ego"/></Actors><Maneuver name="Local"><ParameterDeclarations>${parameter('K','8')}</ParameterDeclarations><Event name="E"><StartTrigger>${condition('$K')}</StartTrigger></Event></Maneuver></ManeuverGroup></Act></Story>`),before=xml,items=generalizationDimensions(xml,{includeEvidence:true,parameters:{K:'1.8'}}).dimensions,k=items.find(d=>d.id==='parameter:K');
 assert.equal(k.unit,'秒');assert.equal(k.value,1.8);assert.equal(k.sourceEvidence.unitStatus,'known');assert.equal(k.sourceEvidence.uses.length,1);assert.equal(k.sourceEvidence.uses[0].reference,'Alias');assert.equal(k.sourceEvidence.uses[0].meaning,'车头时距比较阈值');assert.equal(k.sourceEvidence.uses[0].actor,'Ego');assert(k.sourceEvidence.uses[0].xml.includes('value="$Alias"'));assert(k.sourceEvidence.uses[0].path.endsWith('/TimeHeadwayCondition[1]'));assert.equal(k.sourceEvidence.declarations.length,2);assert(k.sourceEvidence.declarations[0].xml.includes('value="1.5"'));const use=k.sourceEvidence.uses[0];assert.equal(use.line,xml.slice(0,xml.indexOf(use.xml)).split('\n').length);assert.equal(xml,before);
 const unused=items.find(d=>d.parameterName==='SpeedNamedButUnused');assert.equal(unused.unit,'');assert.equal(unused.sourceEvidence.unitStatus,'unknown');assert.equal(generalizationDimensions(xml).dimensions[0].sourceEvidence,undefined);
});

test('evidence retains original quotes and tags, resolves action-dependent units and marks conflicting usage',()=>{
 const initial=`<Private entityRef="Ego"><PrivateAction><LongitudinalAction><SpeedAction><SpeedActionDynamics dynamicsShape='linear' dynamicsDimension='time' value='$Shared'/><SpeedActionTarget><RelativeTargetSpeed entityRef="Target" speedTargetValueType="factor" continuous="false" value="0.8"/></SpeedActionTarget></SpeedAction></LongitudinalAction></PrivateAction></Private>`,xml=scene(parameter('Shared','2'),`<Story><StartTrigger><DistanceCondition value="$Shared"/></StartTrigger></Story>`,initial),items=generalizationDimensions(xml,{includeEvidence:true}).dimensions,shared=items.find(d=>d.parameterName==='Shared');
 assert.equal(shared.sourceEvidence.unitStatus,'mixed');assert.equal(shared.sourceEvidence.uses.length,2);assert(shared.unit.includes('秒')&&shared.unit.includes('米'));assert(shared.sourceEvidence.uses.some(u=>u.xml.includes("dynamicsDimension='time' value='$Shared'")));
 const speed=items.find(d=>d.source==='action'&&d.label.includes('相对速度数值'));assert.equal(speed.unit,'无量纲（倍数）');assert.equal(speed.sourceEvidence.uses[0].attribute,'value');assert.equal(speed.sourceEvidence.uses[0].rawValue,'0.8');
});

test('foreign namespace declarations stay opaque instead of becoming standard sampling parameters',()=>{
 const xml=scene(parameter('Unknown','3'),'<Story><CustomThing value="$Unknown"/></Story>').replace('<OpenSCENARIO>','<OpenSCENARIO xmlns:osc="urn:example">').replace('<ParameterDeclaration name="Unknown"','<osc:ParameterDeclaration name="Unknown"');assert.equal(generalizationDimensions(xml,{includeEvidence:true}).dimensions.length,0);
});

test('standard prefixed and default namespace fields retain original evidence spelling and unknown units',()=>{
 const plain=scene(parameter('Unknown','3'),'<Story><CustomThing value="$Unknown"/></Story>');
 for(const xml of [plain.replace('<OpenSCENARIO>','<OpenSCENARIO xmlns="urn:scenario">'),plain.replace(/<(\/?)([A-Za-z]+)/g,'<$1osc:$2').replace('<osc:OpenSCENARIO>','<osc:OpenSCENARIO xmlns:osc="urn:scenario">')]){
  const item=generalizationDimensions(xml,{includeEvidence:true}).dimensions[0];assert.match(item.sourceEvidence.declarations[0].xml,xml.includes('<osc:')?/^<osc:ParameterDeclaration/:/^<ParameterDeclaration/);assert.equal(item.unit,'');assert.equal(item.sourceEvidence.unitStatus,'unknown');assert.equal(item.sourceEvidence.uses[0].basis,'未识别字段，未推断单位');
 }
});
