/** This round is source-row scoped. Legacy templates do not inherit its quotas. */
export const CAPABILITY_CAMPAIGN_ID='functional-capabilities-20261115';
export const CAPABILITY_MINIMUMS=Object.freeze({nominalCount:30,danger:10,edge:10});

export function capabilityCampaignPlan(framework,checklist){
 if(framework.version!==checklist.catalogueVersion)throw Error('Capability source versions differ');
 const byId=new Map(checklist.rows.map(row=>[row.id,row])),groups=new Map();
 for(const [index,unit] of framework.units.entries())for(const capability of unit.capabilities){
  const source=byId.get(capability.id);if(!source||source.unitId!==unit.id||source.name!==capability.name)throw Error('Capability source mismatch: '+capability.id);
  const identity=unit.id+'\0'+capability.name;
  if(groups.has(identity)){const group=groups.get(identity);group.capabilityIds.push(capability.id);group.sourceRows.push(capability.sourceRow);continue;}
  groups.set(identity,{campaignId:CAPABILITY_CAMPAIGN_ID,id:`FC-${String(index+1).padStart(3,'0')}-${String(unit.capabilities.indexOf(capability)+1).padStart(3,'0')}`,unitId:unit.id,unitNumber:index+1,unit:unit.name,capability:capability.name,capabilityIds:[capability.id],sourceRows:[capability.sourceRow],priority:source.inputExamples.length?2:1,priorExamples:[...source.inputExamples],minimums:{...CAPABILITY_MINIMUMS}});
 }
 return {id:CAPABILITY_CAMPAIGN_ID,catalogueVersion:framework.version,sourceRows:checklist.rows.length,templates:[...groups.values()].sort((a,b)=>a.priority-b.priority||a.id.localeCompare(b.id))};
}

export function capabilityGenerationTargets(entry){
 if(entry?.capabilityCampaign?.id!==CAPABILITY_CAMPAIGN_ID)return null;
 return {...CAPABILITY_MINIMUMS};
}

/** Only counts already accepted unique test inputs, never source or failed candidates. */
export function capabilityQuotaStatus(counts,minimums=CAPABILITY_MINIMUMS){
 const actual={nominal:Number(counts?.nominal??0),danger:Number(counts?.danger??0),edge:Number(counts?.edge??0)};
 if(Object.values(actual).some(n=>!Number.isSafeInteger(n)||n<0))throw Error('Invalid accepted scenario counts');
 const missing={nominal:Math.max(0,minimums.nominalCount-actual.nominal),danger:Math.max(0,minimums.danger-actual.danger),edge:Math.max(0,minimums.edge-actual.edge)};
 return {actual,missing,reached:Object.values(missing).every(n=>n===0)};
}
