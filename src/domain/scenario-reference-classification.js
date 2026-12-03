import {parseXml,child,children,descendants} from './xml-lite.js';
import {evaluateScenarioRisk} from './scenario-risk.js';
import {brakingReferenceOutcome} from './scenario-braking-comparison.js';
import {inspectVehicleKinematics} from './scenario-vehicle-kinematics.js';

/** Only source-declared attachments confirmed against native names AND models may be grouped. */
export function referenceVehicleGroup(xml,catalogs,run,ego){
 const root=parseXml(xml),objects=new Map(children(child(root,'Entities'),'ScenarioObject').map(o=>[o.attributes.name,o])),native=new Map(run.entities.map(e=>[e.name,e])),library=new Map();
 for(const c of catalogs){const catalog=child(parseXml(c.xml??c),'Catalog');if(catalog)for(const v of children(catalog,'Vehicle'))library.set(catalog.attributes.name+'/'+v.attributes.name,v);}
 const links=[],seen=new Set();
 function vehicle(node,parameters={},depth=0){if(!node||depth>16)return null;const v=child(node,'Vehicle');if(v)return {v,parameters};const ref=child(node,'CatalogReference');if(!ref)return null;const resolve=x=>String(x??'').replace(/^\$(\w+)$/,(_,key)=>parameters[key]??'$'+key),selected=library.get(resolve(ref.attributes.catalogName)+'/'+resolve(ref.attributes.entryName));if(!selected)return null;
  const p={...parameters};for(const d of children(child(selected,'ParameterDeclarations'),'ParameterDeclaration'))p[d.attributes.name]=d.attributes.value;for(const a of descendants(ref,'ParameterAssignment'))p[a.attributes.parameterRef.replace(/^\$/,'')]=resolve(a.attributes.value);return {v:selected,parameters:p};
 }
 function follow(actor,definition,depth=0){if(!definition||depth>16||seen.has(actor))return;seen.add(actor);const trailer=child(definition.v,'Trailer');if(!trailer)return;
  const explicit=descendants(trailer,'TrailerRef')[0];if(explicit){const target=String(explicit.attributes.entityRef??'').replace(/^\$(\w+)$/,(_,key)=>definition.parameters[key]??'');if(objects.has(target)&&native.has(target)){links.push({from:actor,to:target,evidence:'Explicit TrailerRef'});follow(target,vehicle(objects.get(target),definition.parameters),depth+1);}return;}
  const wrapper=child(trailer,'Trailer')??trailer,next=vehicle(wrapper,definition.parameters,depth+1),name=actor+'+';if(next&&native.get(name)?.model===next.v.attributes.name&&!objects.has(name)){links.push({from:actor,to:name,evidence:'Declared inline trailer; native synthetic name and Vehicle model both match'});follow(name,next,depth+1);}
 }
 follow(ego,vehicle(objects.get(ego)));return {members:[...new Set([ego,...links.map(l=>l.to)])],links};
}

/** Passive bodies are identified only by the same source/native attachment proof as the towing group. */
export function referenceAttachedVehicleNames(xml,catalogs,run){
 const names=new Set();for(const actor of run.entities)for(const name of referenceVehicleGroup(xml,catalogs,run,actor.name).members.slice(1))names.add(name);return [...names];
}

export function assessReferenceBaseline({xml,catalogs=[],run,ego,riskOptions={}}){
 const options={deceleration:8,reactionTime:0,leadMin:.8,leadMax:2.2,leadStep:.1,...riskOptions},source={...run,ego},group=referenceVehicleGroup(xml,catalogs,source,ego),bodyProfiles=[];
 for(const name of group.members){const scoped={...source,ego:name,entities:source.entities.map(e=>group.members.includes(e.name)&&e.name!==name?{...e,referenceOnly:true}:e)},risk=evaluateScenarioRisk(scoped,options);bodyProfiles.push({actor:name,risk});}
 let risk=bodyProfiles[0].risk,outcome=brakingReferenceOutcome(risk,2),window=null;
 if(group.members.length>1){if(bodyProfiles.every(p=>p.risk.status==='evaluated'&&p.risk.baselineCollision===false))outcome={state:'none',reason:'All declared attached bodies have no recorded external collision'};else outcome={state:'unknown',reason:'Compound braking/collision envelope requires an articulated dynamics model'};}
 if(group.members.length===1&&outcome.state==='unknown'&&risk.diagnostics.every(d=>d.startsWith('actor-visibility-boundary:'))){
  const names=source.entities.filter(e=>!e.referenceOnly&&e.category!=='landmark').map(e=>e.name);let lastHidden=-1;for(let i=0;i<source.frames.length;i++)if(names.some(name=>!source.frames[i].states.some(s=>s.name===name&&s.visible)))lastHidden=i;
  const frames=source.frames.slice(lastHidden+1);if(frames.length>2&&frames.at(-1)===source.frames.at(-1)){const candidate=evaluateScenarioRisk({...source,frames},options),paired=brakingReferenceOutcome(candidate,2);if(['red','orange'].includes(paired.state)){risk=candidate;outcome=paired;window={start:frames[0].time,end:frames.at(-1).time,scope:'Confirmed danger after final visibility activation; full native source retained; no safety conclusion for earlier hidden interval'};}}
 }
 const kind=['red','orange'].includes(outcome.state)?'danger':['none','green'].includes(outcome.state)?'nominal':null;
 const kinematics=inspectVehicleKinematics(source);
 return {model:'fixed-authored-reference-dual-braking-v1',kind,accepted:source.ended===true&&kind!==null&&kinematics.passed,risk,outcome,window,vehicleGroup:group,bodyProfiles,kinematics,scope:'Fixed authored reference, with recorded-motion collision evidence; no sampling rarity or articulated braking capability inferred'};
}

export function referenceBaselineAdmission(assessment,expectedKind=assessment.kind){
 const reasons=[];if(!assessment.accepted)reasons.push({code:'reference-assessment-incomplete',message:'原始动作参考场景尚未取得完整分类证据。'});
 if(assessment.kinematics?.passed===false)reasons.push({code:'vehicle-kinematics-invalid',message:'车辆参考轨迹未通过运动一致性检查，不能以碰撞结果计入有效危险场景。'});
 if(expectedKind!==assessment.kind)reasons.push({code:'reference-class-changed',message:'重新评估后的类别与原类别不同，请另存新分类场景。'});
 return {model:'fixed-authored-reference-admission-v1',kind:expectedKind,accepted:reasons.length===0,reasons,warnings:[],scope:assessment.scope,assessmentWindow:assessment.window};
}
