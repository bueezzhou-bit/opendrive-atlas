import {referenceHeadingErrors} from './functional-reference-motion.js';

/** Evidence checks for authored reference scenarios, never a SUT acceptance verdict. */
export function reviewFunctionalReference({run,plan}){
 const checks=[],check=(name,pass,detail='')=>checks.push({name,pass:Boolean(pass),detail}),c=plan.matrixCase;
 if(!c)return checks;
 const own=frame=>frame.states.find(s=>s.name==='Ego'),frames=run.frames;
 const at=time=>frames.find(f=>f.time>=time*(plan.sourceRecipe?.kinematicScale??1))??frames.at(-1);
 if(c.mode.startsWith('park-'))check('parking-bay-type-matches-input',plan.targetParkingBay&&Math.abs(plan.targetParkingBay.heading-(c.mode==='park-parallel'?0:c.mode==='park-angle'?Math.PI/4:Math.PI/2))<1e-6);
 const headings=referenceHeadingErrors(run);check('body-heading-follows-motion',headings.length<=2,JSON.stringify(headings.slice(0,3)));
 if(c.mode==='park-out-wait'){
  check('parking-yield-has-approach-wait-and-resume',Math.abs(own(at(5)).speed)>.05&&Math.abs(own(at(12)).speed)<.05&&own(at(27)).speed>.05);
  const p=at(14).states.find(s=>s.name==='ParkingPedestrian');check('pedestrian-crosses-exit-path',p&&Math.abs(p.position[0]-80)<.1&&Math.abs(p.position[2]-12)<.2);
 }
 if(c.mode==='park-cruise')check('parking-cruise-waits-for-crossing',Math.abs(own(at(15)).speed)<.05&&own(at(26)).speed>.05);
 if((c.mode.startsWith('park-')||c.mode==='cross-floor')&&!['park-out','park-out-wait','park-search','park-cruise'].includes(c.mode)&&!['occupied','unavailable-local'].includes(c.state?.changed)){
  const s=own(frames.at(-1)),e=run.entities.find(e=>e.name==='Ego'),h=s.heading,centreX=s.position[0]+Math.cos(h)*(e.center?.[0]??0),centreY=-s.position[2]+Math.sin(h)*(e.center?.[0]??0),halfX=Math.abs(Math.cos(h))*e.dimensions.length/2+Math.abs(Math.sin(h))*e.dimensions.width/2,halfY=Math.abs(Math.sin(h))*e.dimensions.length/2+Math.abs(Math.cos(h))*e.dimensions.width/2;
  const bay=plan.targetParkingBay;
  if(bay){const dx=centreX-bay.x,dy=centreY-bay.y,along=dx*Math.cos(bay.heading)+dy*Math.sin(bay.heading),across=-dx*Math.sin(bay.heading)+dy*Math.cos(bay.heading),angle=h-bay.heading,hx=Math.abs(Math.cos(angle))*e.dimensions.length/2+Math.abs(Math.sin(angle))*e.dimensions.width/2,hy=Math.abs(Math.sin(angle))*e.dimensions.length/2+Math.abs(Math.cos(angle))*e.dimensions.width/2;check('whole-car-inside-oriented-target-bay',Math.abs(along)+hx<=bay.length/2+.05&&Math.abs(across)+hy<=bay.width/2+.05);}
  else check('whole-car-inside-target-bay',centreX-halfX>=76-.05&&centreX+halfX<=84+.05&&centreY-halfY>=-7-.05&&centreY+halfY<=-2+.05);
 }
 if(c.mode.startsWith('park-out'))check('bay-not-reported-vacant-during-exit',at(8).ruleStates?.RuleState_parkingBay!=='bay-80-free');
 if(plan.crossFloor){check('cross-floor-physical-ramp-and-upper-deck',frames.some(f=>own(f).sourceRoadId==='parking-ramp')&&frames.some(f=>own(f).sourceRoadId==='parking-upper')&&Math.abs(own(frames.at(-1)).position[1]-3)<.05);}
 if(c.mode.startsWith('n-')){
  const e=run.entities.find(e=>e.name==='Ego');
  check('whole-car-inside-narrow-road',frames.every(f=>{const s=own(f),h=s.heading,y=-s.position[2]+Math.sin(h)*(e.center?.[0]??0),half=Math.abs(Math.sin(h))*e.dimensions.length/2+Math.abs(Math.cos(h))*e.dimensions.width/2;return y-half>=-9-.05&&y+half<=.05;}));
 }
 if(['overtake','work-bypass','tunnel-work'].includes(c.mode))check('returns-to-original-lane-after-bypass',own(frames.at(-1)).sourceLaneId===own(frames[0]).sourceLaneId);
 if(c.mode==='overtake')check('passes-on-inner-same-direction-lane',own(frames[0]).sourceLaneId===-2&&frames.some(f=>own(f).sourceLaneId===-1));
 if(c.mode==='work-wait')check('unavailable-adjacent-lane-is-occupied',run.entities.some(e=>e.name==='AdjacentBlocker')&&at(10).ruleStates?.RuleState_adjacentLane==='occupied-example');
 if(c.state?.key==='light'){
  const type=c.state.changed,early=own(at(2)).lights?.[type],late=frames.filter(f=>f.time>6).map(f=>own(f).lights?.[type]);
  const flashing=['warningLights','indicatorLeft','indicatorRight'].includes(type);
  check('light-input-and-native-change-agree',early?.mode===0&&late.some(l=>l?.mode===(flashing?2:1)));
  if(flashing)check('hazard-light-really-flashes',new Set(late.map(l=>l?.emitting)).size===2);
 }
 for(const step of plan.lightSequence??[]){const next=(plan.lightSequence??[]).filter(s=>s.type===step.type&&s.time>step.time).sort((a,b)=>a.time-b.time)[0],samples=frames.filter(f=>f.time>step.time+.1&&f.time<(next?.time??Infinity)),mode=step.mode==='off'?0:step.mode==='flashing'?2:1;check('native-light-sequence-'+step.type+'-'+step.time,samples.length>0&&samples.every(f=>own(f).lights?.[step.type]?.mode===mode));}
 if(plan.safeDisableTime){const disabled=frames.filter(f=>f.ruleStates?.RuleState_systemAvailability==='disabled-local');check('reference-disable-only-after-stopping',disabled.length>0&&disabled.every(f=>Math.abs(own(f).speed)<.05));}
 if(c.unit===31)check('odd-precedes-activation-or-exit',at(4.2).ruleStates?.RuleState_ODD===(c.state.changed==='active'?'inside-example':'outside-example'));
 if(c.unit===34)check('takeover-result-has-local-follow-up',c.state.changed==='confirmed'?at(6).ruleStates?.RuleState_controlAuthority==='human-local':at(6).ruleStates?.RuleState_riskResponse==='MRM-request-local');
 if(c.unit===36&&c.state.changed==='obstacle')check('warning-has-physical-obstacle',run.entities.some(e=>e.name==='WarningObstacle'));
 if(c.unit===39)check('vehicle-message-has-braking-lead',at(2).states.find(s=>s.name==='MessageLead')?.speed>4.5&&Math.abs(at(10).states.find(s=>s.name==='MessageLead')?.speed)<.05);
 if(plan.roundaboutExit)check('completed-physical-roundabout-exit',frames.some(f=>own(f).sourceRoadId==='60004')&&own(frames.at(-1)).sourceRoadId==='60005');
 if(['ramp-merge','ramp-wait'].includes(c.mode)){
  const samples=frames.map(own);check('uses-physical-merge-map',samples.some(s=>s.sourceRoadId==='5'),JSON.stringify(plan.routeRoadIds));
  if(c.mode==='ramp-merge')check('completed-ramp-merge',samples.some(s=>s.sourceRoadId==='0'&&s.sourceLaneId===-2));
 }
 if(['ramp-exit','tunnel-exit','tunnel-fork'].includes(c.mode))check('completed-tangent-exit',plan.exitMidpoint&&frames.some(f=>Math.hypot(own(f).position[0]-plan.exitMidpoint[0],own(f).position[2]-plan.exitMidpoint[2])<.6)&&own(frames.at(-1)).sourceRoadId==='5');
 return checks;
}
