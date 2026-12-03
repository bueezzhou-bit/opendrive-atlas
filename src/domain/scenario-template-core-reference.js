const supplemental=new Set(['AtlasInteractionVehicle','AtlasRampFollowingVehicle','SupplementalWrongWayVehicle']);
/** A documented alternative cohort; it never claims equivalence to the removed traffic interaction. */
export function templateCoreReference(original,title=''){
 const removed=original.entities.filter(e=>supplemental.has(e.name)).map(e=>e.name);if(!removed.length)return {allowed:false,reason:'No recognized supplemental actor can be separated from the core template'};
 const core=original.entities.filter(e=>!removed.includes(e.name)),others=core.filter(e=>e.name!==original.ego&&!e.referenceOnly),motor=new Set(['car','sedan','suv','van','truck','bus','motorcycle','motorbike']);
 if(/跟车|跟随|切入|切出|超车|会车|对向|逆向|前车|后车|目标车|交通流|汇入|并道|车队/.test(title)&&!others.some(e=>motor.has(e.category)))return {allowed:false,reason:'The named interaction would lose its only motor-vehicle target'};
 if(/行人|横穿/.test(title)&&!others.some(e=>['pedestrian','bicycle'].includes(e.category)))return {allowed:false,reason:'The named pedestrian interaction has no retained pedestrian or cyclist'};
 if(/绕障|避障|障碍/.test(title)&&!others.some(e=>['obstacle','car','truck','bus','van','pedestrian','bicycle'].includes(e.category)))return {allowed:false,reason:'The named obstacle interaction has no retained physical target'};
 const run=structuredClone(original);run.entities=run.entities.filter(e=>!removed.includes(e.name));for(const frame of run.frames)frame.states=frame.states.filter(s=>!removed.includes(s.name));return {allowed:true,run,removed,model:'core-template-alternative-v1',scope:'Engineering inference: retain core actors, observed paths and functional input channels; omit only recognized added traffic; not equivalent to the original supplemental interaction'};
}
