/** Display-only orientation, in the existing OpenDRIVE XY heading convention. */
export function scenarioPreviewHeading({run,preview}){
 const name=run?.ego??run?.entities?.find(e=>/ego|host|hero/i.test(e.name))?.name??run?.entities?.find(e=>!e.referenceOnly)?.name;
 const states=run?.frames.map(f=>f.states.find(s=>s.name===name&&s.visible!==false)).filter(Boolean)??[];
 const track=(preview?.tracks??[]).find(t=>t.name===name)??preview?.tracks?.[0],points=states.length?states.map(s=>s.position):track?.points??[];
 if(points.length>1){const a=points[0],b=points.at(-1),dx=b[0]-a[0],dy=-(b[2]-a[2]);if(Math.hypot(dx,dy)>.5)return Math.atan2(dy,dx);}
 const heading=states[0]?.heading??preview?.points?.find(p=>/ego|host|hero/i.test(p.name))?.heading??preview?.points?.[0]?.heading;
 return Number.isFinite(heading)?heading:0;
}
export function previewPlanePoint(point,heading=0){const c=Math.cos(heading),s=Math.sin(heading),x=point[0],y=-point[2];return [x*c+y*s,-x*s+y*c];}
