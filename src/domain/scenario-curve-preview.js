import {parseXml,child,children} from './xml-lite.js';

export function scenarioCurvePreviews(xml){
 const curves=[],paths=new WeakMap();
 function index(node,path=[]){paths.set(node,path);for(const [i,c]of node.children.entries())index(c,[...path,i]);}
 function walk(node,label=''){
  if(curves.length>=64)return;
  if(node.name==='Action')label=node.attributes.name??label;
  const at=(parent,name)=>child(parent,name);
  const field=(owner,key,fallback)=>{
   if(!owner)return {value:NaN};
   const value=owner.attributes[key];
   return {key:'action:'+paths.get(owner).join('.')+'@'+key,value:value===undefined?fallback:/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value)?Number(value):NaN};
  };
  const world=owner=>at(at(owner,'Position'),'WorldPosition');
  if(node.name==='Trajectory'){
   const shape=at(node,'Shape'),nurbs=at(shape,'Nurbs'),spiral=at(shape,'Clothoid');
   if(nurbs)curves.push({kind:'NURBS',label:label||node.attributes.name,order:field(nurbs,'order').value,knots:children(nurbs,'Knot').map(k=>field(k,'value').value),points:children(nurbs,'ControlPoint').map(p=>[field(world(p),'x'),field(world(p),'y'),field(p,'weight',1)])});
   if(spiral)curves.push({kind:'Clothoid',label:label||node.attributes.name,x:field(world(spiral),'x'),y:field(world(spiral),'y'),heading:field(world(spiral),'h',0),curvature:field(spiral,'curvature'),rate:field(spiral,Object.hasOwn(spiral.attributes,'curvaturePrime')?'curvaturePrime':'curvatureDot',0),length:field(spiral,'length')});
   return;
  }
  for(const next of node.children)walk(next,label);
 }
 const root=parseXml(xml);index(root);walk(root);
 return curves;
}

export function sampleScenarioCurve(curve,overrides={}){
 const value=field=>Object.hasOwn(overrides,field.key)?overrides[field.key]:field.value;
 if(curve.kind==='Clothoid'){
  let x=value(curve.x),y=value(curve.y);
  const heading=value(curve.heading),curvature=value(curve.curvature),rate=value(curve.rate),length=value(curve.length);
  if(![x,y,heading,curvature,rate,length].every(Number.isFinite)||length<=0)return [];
  const turn=length*(Math.abs(curvature)+Math.abs(rate)*length);
  if(turn>256)return [];
  const count=Math.max(128,Math.ceil(turn*24)),step=length/count,points=[[x,y]];
  for(let i=0;i<count;i++){
   const s=(i+.5)*step,angle=heading+curvature*s+rate*s*s/2;
   x+=step*Math.cos(angle);y+=step*Math.sin(angle);points.push([x,y]);
  }
  return points;
 }
 const {order,knots}=curve,points=curve.points.map(p=>p.map(value)),n=points.length,degree=order-1;
 if(!Number.isInteger(order)||order<2||order>Math.min(24,n)||n>256||knots.length!==n+order
  ||knots.some((k,i)=>!Number.isFinite(k)||i>0&&k<knots[i-1])||knots[n]<=knots[degree]
  ||points.some(p=>!p.every(Number.isFinite)||p[2]<=0))return [];
 const samples=[];
 for(let i=0,span=degree;i<=128;i++){
  const t=knots[degree]+(knots[n]-knots[degree])*i/128;
  while(span<n-1&&t>=knots[span+1])span++;
  const work=points.slice(span-degree,span+1).map(([x,y,w])=>[x*w,y*w,w]);
  for(let r=1;r<=degree;r++)for(let j=degree;j>=r;j--){
   const k=span-degree+j,denominator=knots[k+order-r]-knots[k],a=denominator?(t-knots[k])/denominator:0;
   work[j]=work[j].map((v,k)=>a*v+(1-a)*work[j-1][k]);
  }
  const [x,y,w]=work[degree];if(!Number.isFinite(x/w)||!Number.isFinite(y/w))return [];
  samples.push([x/w,y/w]);
 }
 return samples;
}
