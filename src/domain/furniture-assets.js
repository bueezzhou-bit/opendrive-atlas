import {furnitureKind,furnitureOmission,dimension} from './road-furniture.js';

export function furnitureAssetKind(o){
 const kind=furnitureKind(o);
 if(kind==='pole')return 'poles';
 if(kind==='cone')return 'cones';
 if(kind==='light')return 'signals';
 if(kind==='guardrail')return 'guardrails';
 if(kind==='sign'){
  const label=[o.name,o.type,o.subtype].filter(Boolean).join(' ');
  return /^(US|USA|United States)$/i.test(o.country??'')&&/\bstop\b|\bR1-1\b/i.test(label)?'stopSigns':'signs';
 }
 if(kind==='barrier'&&/concrete|混凝土/i.test([o.type,o.subtype,o.name].join(' ')))return 'barriers';
 return null;
}

/** Render-only transforms; keep the source mounting offset and every road file unchanged. */
export function furnitureAssetPlacements(o,grounded=true,budget=512){
 const kind=furnitureAssetKind(o);
 const concretePiece=kind==='barriers'&&!o.end&&dimension(o.length,3)<=6;
 if(!kind||(!concretePiece&&furnitureOmission(o))||(kind==='barriers'&&o.end))return [];
 const base=a=>[a.p[0],(grounded&&Number.isFinite(a.groundY)?a.groundY:a.p[1])+Number(a.zOffset??0),a.p[2]];
 if(kind==='poles'||kind==='cones'){
  const pole=kind==='poles',h=dimension(o.height,pole?6:.75),diameter=dimension(Number(o.radius)*2,pole?.2:.45);
  const a=base(o);
  return [{p:[a[0],a[1]+h/2,a[2]],s:[dimension(o.length,diameter),h,dimension(o.width,diameter)],height:h,r:Number(o.heading)||0}];
 }
 const h=dimension(o.height,kind==='signals'?1.1:kind==='guardrails'?.75:1),width=dimension(o.width,kind==='signals'?.35:kind==='guardrails'?.3:.8),a=base(o);
 // Sign panels face +X: depth is X, height is Y, and face width is Z.
 // Do not pass height: the asset loader would override these source dimensions with uniform scaling.
 if(kind==='signs'||kind==='stopSigns')return [{p:[a[0],a[1]+h/2,a[2]],s:[dimension(o.length,.06),h,width],r:Number(o.heading)||0}];
 // Decorative replacement meshes keep their native proportions; source bounds are not mesh axes.
 if(kind!=='guardrails')return [{p:[a[0],a[1]+h/2,a[2]],s:[dimension(o.length,kind==='signals'?.4:.06),h,width],height:h,r:Number(o.heading)||0}];
 const yaw=Number(o.heading)||0,length=dimension(o.length,3),b=o.end?base(o.end):[a[0]+Math.cos(yaw)*length,a[1],a[2]-Math.sin(yaw)*length];
 const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2],horizontal=Math.hypot(dx,dz);if(horizontal<.001)return [];
 const count=Math.ceil(horizontal/3);if(count>budget)return [];
 const items=[];
 for(let i=0;i<count;i++){
  const f=(i+.5)/count,p=[a[0]+dx*f,a[1]+dy*f+h/2,a[2]+dz*f],x=dx/count,y=dy/count,z=dz/count;
  // Shear the beam along the elevation gradient while keeping the posts vertical.
  const matrix=[x,y,z,0,0,h,0,0,-dz/horizontal*width,0,dx/horizontal*width,0,...p,1];
  items.push({p,s:[horizontal/count,h+Math.abs(y),width],matrix});
 }
 return items;
}
