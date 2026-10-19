export const blend = (a,z,L,b=0,endSlope=0) => ({a,b,c:3*(z-a)/L**2-(2*b+endSlope)/L,d:2*(a-z)/L**3+(b+endSlope)/L**2});
const value = (p,t) => ((p.d*t+p.c)*t+p.b)*t+p.a;
const derivative = (p,t) => (3*p.d*t+2*p.c)*t+p.b;

/** Subdivision keeps normalized parameter / arc-distance differences small. */
export function connectorGeometry(a,b) {
  const chord=Math.hypot(b.x-a.x,b.y-a.y),x=blend(a.x,b.x,1,chord*Math.cos(a.heading),chord*Math.cos(b.heading)),y=blend(a.y,b.y,1,chord*Math.sin(a.heading),chord*Math.sin(b.heading));
  const count=Math.ceil(chord/10),segments=[];let s=0;
  for(let i=0;i<count;i++){
    const t=i/count,h=1/count,px=value(x,t),py=value(y,t),hdg=Math.atan2(derivative(y,t),derivative(x,t));
    const dx=[derivative(x,t)*h,(x.c+3*x.d*t)*h*h,x.d*h**3],dy=[derivative(y,t)*h,(y.c+3*y.d*t)*h*h,y.d*h**3];
    const u=dx.map((v,j)=>v*Math.cos(hdg)+dy[j]*Math.sin(hdg)),v=dx.map((q,j)=>-q*Math.sin(hdg)+dy[j]*Math.cos(hdg));
    const speed=p=>Math.hypot(u[0]+2*u[1]*p+3*u[2]*p*p,v[0]+2*v[1]*p+3*v[2]*p*p);
    let sum=speed(0)+speed(1);for(let j=1;j<32;j++)sum+=(j%2?4:2)*speed(j/32);const length=sum/96;
    segments.push({s,x:px,y:py,hdg,length,type:'paramPoly3',aU:0,bU:u[0],cU:u[1],dU:u[2],aV:0,bV:v[0],cV:v[1],dV:v[2],pRange:'normalized'});s+=length;
  }
  return {segments,length:s};
}

