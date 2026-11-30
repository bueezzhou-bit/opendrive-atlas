import {child,children,descendants} from '../src/domain/xml-lite.js';
import {N,ensure} from './rule-reference-helpers.mjs';

/** Upgrade only generated copies; keep vendor metadata and control identities explicit. */
export function normalizeRuleMap(map,controls=[]){
 child(map,'header').attributes.revMinor='8';
 const objectIds=new Set(),signals=children(map,'road').flatMap(road=>children(child(road,'signals'),'signal').map(signal=>({road,signal}))),signalIds=new Set();
 signals.sort((a,b)=>Number(controls.some(c=>c.roadId===b.road.attributes.id&&c.signalId===b.signal.attributes.id))-Number(controls.some(c=>c.roadId===a.road.attributes.id&&c.signalId===a.signal.attributes.id)));
 for(const {road,signal}of signals){const original=signal.attributes.id;if(signalIds.has(original)){let candidate='Atlas-'+road.attributes.id+'-'+original,ordinal=2;while(signalIds.has(candidate))candidate='Atlas-'+road.attributes.id+'-'+original+'-'+ordinal++;signal.attributes.id=candidate;signal.children.push(N('userData',{code:'AtlasSourceSignalId',value:original}));}signalIds.add(signal.attributes.id);const country=signal.attributes.country??'';signal.attributes.country=country.length===2?country.toUpperCase():country||'OpenDRIVE';}
 for(const road of children(map,'road')){
  for(const lane of descendants(road,'lane').filter(l=>l.attributes.id==='0')){const metadata=children(lane,'userData');if(metadata.length){road.children.push(N('userData',{code:'AtlasSourceCenterLaneMetadata',value:road.attributes.id},metadata));lane.children=lane.children.filter(c=>c.name!=='userData');}}
  const objects=child(road,'objects');if(objects){for(const object of children(objects,'object')){const original=object.attributes.id;if(objectIds.has(original)){let candidate='Atlas-'+road.attributes.id+'-'+original,ordinal=2;while(objectIds.has(candidate))candidate='Atlas-'+road.attributes.id+'-'+original+'-'+ordinal++;object.attributes.id=candidate;object.children.push(N('userData',{code:'AtlasSourceObjectId',value:original}));}objectIds.add(object.attributes.id);object.attributes.zOffset??='0';if(['rail-pole','guide-post'].includes(object.attributes.type)){object.children.push(N('userData',{code:'AtlasSourceObjectType',value:object.attributes.type}));object.attributes.type='pole';}}
   objects.children.sort((a,b)=>['object','objectReference','tunnel','bridge','userData','include','dataQuality'].indexOf(a.name)-['object','objectReference','tunnel','bridge','userData','include','dataQuality'].indexOf(b.name));
  }
 }
 return map;
}
