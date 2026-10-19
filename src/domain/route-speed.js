import {resolveTrafficSign} from './traffic-signs.js';
export const isSpeedCancellation=o=>!o.atlasTrafficSign&&/(?:end|cancel|解除).*?(?:speed|限速)/i.test([o.name,o.text].filter(Boolean).join(' ').replace(/[_-]/g,' '));

export function speedKmh(value,unit='m/s'){
 if(value===null||value===undefined||String(value).trim()==='')return null;
 const n=Number(value);if(!Number.isFinite(n)||n<0)return null;
 const multiplier=({'m/s':3.6,'km/h':1,kmh:1,mph:1.609344})[String(unit).toLowerCase()];
 const kmh=n*multiplier;return Number.isFinite(kmh)&&kmh<=300?kmh:null;
}
/** Limits are road-station records, independent of the lane's travel direction. */
export function routeSpeedAt(road,sectionIndex,laneId,s,direction=(road.rule==='LHT'?Math.sign(laneId):-Math.sign(laneId))){
 const section=road.sections[sectionIndex],lane=section?.lanes.find(l=>l.id===laneId),type=road.types?.findLast(t=>Number(t.s)<=s);
 const laneRecord=lane?.speeds?.findLast(r=>Number(r.sOffset)<=s-section.s),laneLimit=laneRecord&&speedKmh(laneRecord.max,laneRecord.unit);
 const roadLimit=type?.speed&&speedKmh(type.speed.max,type.speed.unit);
 let signLimit=null;
 for(const sign of road.speedSignals??[...(road.signals??[]),...(road.objects??[])]){
  if((direction>0&&sign.orientation==='-')||(direction<0&&sign.orientation==='+'))continue;
  if(sign.validity?.length&&!sign.validity.some(v=>laneId>=Number(v.fromLane)&&laneId<=Number(v.toLane)))continue;
  const station=Number(sign.s);if(!Number.isFinite(station)||(direction>0?s<station:s>station))continue;
  const limit=resolveTrafficSign(sign),kmh=limit.unit?speedKmh(limit.value,limit.unit):null;
  if((limit.kind==='speed-limit'&&kmh||isSpeedCancellation(sign))&&(!signLimit||Math.abs(s-station)<signLimit.gap))signLimit={kmh:isSpeedCancellation(sign)?null:kmh,gap:Math.abs(s-station)};
 }
 if(signLimit?.kmh)return {kmh:signLimit.kmh,source:'speed-sign'};
 if(Number.isFinite(laneLimit))return {kmh:laneLimit,source:'lane-speed'};
 if(Number.isFinite(roadLimit))return {kmh:roadLimit,source:'road-speed'};
 const environment=String(type?.type||road.environmentType||'').toLowerCase(),ramp=/ramp|_link/.test(environment)||['entry','exit','onRamp','offRamp','connectingRamp'].includes(lane?.type);
 return {kmh:ramp?30:road.junction&&road.junction!=='-1'?40:/motorway|highway|freeway/.test(environment)?100:60,source:ramp?'fallback-ramp':road.junction&&road.junction!=='-1'?'fallback-junction':/motorway|highway|freeway/.test(environment)?'fallback-motorway':'fallback-city'};
}

/** Build a bounded acceleration/deceleration envelope, stopping exactly at the end. */
export function createRouteSpeedProfile(points,acceleration=1.5,deceleration=2.5){
 const samples=[];for(const p of points){const distance=Number(p.distance),limit=speedKmh(p.speedLimitKmh,'km/h')??60;if(!Number.isFinite(distance)||distance<0)throw Error('Invalid route speed station');const prev=samples.at(-1);if(prev&&distance<prev.distance)throw Error('Unsorted route speed stations');if(prev&&distance===prev.distance)prev.limit=Math.min(prev.limit,limit/3.6);else samples.push({distance,limit:limit/3.6});}
 if(samples.length<2||samples.at(-1).distance<=0)throw Error('Invalid route speed profile');
 if(samples.length===2)samples.splice(1,0,{distance:(samples[0].distance+samples[1].distance)/2,limit:Math.min(samples[0].limit,samples[1].limit)});
 // A limit change applies conservatively to its entering interval.
 const speeds=samples.map((p,i)=>Math.min(p.limit,samples[i-1]?.limit??p.limit,samples[i+1]?.limit??p.limit));speeds[0]=0;speeds[speeds.length-1]=0;
 for(let i=1;i<samples.length;i++)speeds[i]=Math.min(speeds[i],Math.sqrt(speeds[i-1]**2+2*acceleration*(samples[i].distance-samples[i-1].distance)));
 for(let i=samples.length-2;i>=0;i--)speeds[i]=Math.min(speeds[i],Math.sqrt(speeds[i+1]**2+2*deceleration*(samples[i+1].distance-samples[i].distance)));
 let time=0;const intervals=[];
 for(let i=1;i<samples.length;i++){const a=samples[i-1],b=samples[i],v=speeds[i-1],w=speeds[i],length=b.distance-a.distance;if(v+w===0)throw Error('路线包含零限速区间，无法进行车辆预览');const duration=2*length/(v+w);intervals.push({distance:a.distance,length,speed:v,acceleration:(w-v)/duration,time,duration});time+=duration;}
 return {intervals,distance:samples.at(-1).distance,duration:time};
}
export function sampleRouteSpeedProfile(profile,time){
 if(time>=profile.duration)return {distance:profile.distance,speed:0,braking:true,done:true};
 let lo=0,hi=profile.intervals.length-1;while(lo<hi){const mid=(lo+hi+1)>>1;if(profile.intervals[mid].time<=time)lo=mid;else hi=mid-1;}
 const p=profile.intervals[lo],t=Math.max(0,time-p.time);
 return {distance:p.distance+Math.min(p.length,p.speed*t+.5*p.acceleration*t*t),speed:Math.max(0,p.speed+p.acceleration*t),braking:p.acceleration<-.02,done:false};
}
