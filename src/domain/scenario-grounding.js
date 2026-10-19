import {wheelSupportPlane} from './route-vehicle.js';

/** Road identity and the uncorrected XOSC height bound every visual contact query. */
export function actorSurfaceHit(surface,point,reference,roadIds){
 if(typeof surface!=='function'||!point.every(Number.isFinite)||!reference.every(Number.isFinite))return null;
 const ids=[...new Set((roadIds??[]).filter(id=>id!==undefined&&id!==null))],limit=.65+.25*Math.hypot(point[0]-reference[0],point[2]-reference[2]);
 for(const id of ids){const height=surface(point[0],point[2],[id],reference[1]);if(Number.isFinite(height)&&Math.abs(height-reference[1])<=limit)return {height,roadId:id};}
 return null;
}

/** Probe beside the real contacts so two collinear wheels can also recover road bank. */
export function actorSupportSamples(surface,points,reference,roadIds,right=[1,0,0],probe=.12){
 const contacts=points.map(point=>{const hit=actorSurfaceHit(surface,point,reference,roadIds);return hit?{point, ...hit}:null;}),samples=contacts.filter(Boolean).map(hit=>[hit.point[0],hit.height,hit.point[2]]);
 for(const hit of contacts.filter(Boolean))for(const sign of [-1,1]){const p=[hit.point[0]+right[0]*probe*sign,hit.point[1],hit.point[2]+right[2]*probe*sign],side=actorSurfaceHit(surface,p,reference,[hit.roadId]);if(side)samples.push([p[0],side.height,p[2]]);}
 let plane=wheelSupportPlane(samples,reference);
 // A curb/deck discontinuity is not a single support plane. Keep the source attitude.
 if(plane&&samples.some(p=>Math.abs((p[0]-reference[0])*plane.normal[0]+(p[1]-plane.height)*plane.normal[1]+(p[2]-reference[2])*plane.normal[2])>.08))plane=null;
 return {contacts,plane,misses:contacts.filter(hit=>!hit).length};
}

/** One stance foot supports the body; the swing foot must retain its animated lift. */
export function actorSupportOffset(contacts,pedestrian=false){
 const corrections=contacts.filter(Boolean).map(hit=>hit.height-hit.point[1]);
 if(!corrections.length)return null;
 return pedestrian?Math.max(...corrections):corrections.reduce((sum,value)=>sum+value,0)/corrections.length;
}
