export const cubicValue=(c,u)=>((c[3]*u+c[2])*u+c[1])*u+c[0];
export const cubicDerivative=(c,u)=>(3*c[3]*u+2*c[2])*u+c[1];
export const cubicSecond=(c,u)=>6*c[3]*u+2*c[2];

/** Solve one global, clamped C2 interpolating spline with nonuniform stations. */
export function clampedSpline(values,knots,startSlope,endSlope){
 const n=values.length,lower=Array(n).fill(0),diagonal=Array(n).fill(0),upper=Array(n).fill(0),rhs=Array(n).fill(0),h=knots.slice(1).map((s,i)=>s-knots[i]);
 if(n<2||h.some(v=>!Number.isFinite(v)||v<=1e-8)||![...values,startSlope,endSlope].every(Number.isFinite))throw Error('样条控制点或边界方向无效');
 diagonal[0]=2*h[0];upper[0]=h[0];rhs[0]=6*((values[1]-values[0])/h[0]-startSlope);
 for(let i=1;i<n-1;i++){lower[i]=h[i-1];diagonal[i]=2*(h[i-1]+h[i]);upper[i]=h[i];rhs[i]=6*((values[i+1]-values[i])/h[i]-(values[i]-values[i-1])/h[i-1]);}
 lower[n-1]=h.at(-1);diagonal[n-1]=2*h.at(-1);rhs[n-1]=6*(endSlope-(values.at(-1)-values.at(-2))/h.at(-1));
 for(let i=1;i<n;i++){const ratio=lower[i]/diagonal[i-1];diagonal[i]-=ratio*upper[i-1];rhs[i]-=ratio*rhs[i-1];}
 const second=Array(n);second[n-1]=rhs[n-1]/diagonal[n-1];for(let i=n-2;i>=0;i--)second[i]=(rhs[i]-upper[i]*second[i+1])/diagonal[i];
 const result=h.map((width,i)=>[values[i],(values[i+1]-values[i])/width-width*(2*second[i]+second[i+1])/6,second[i]/2,(second[i+1]-second[i])/(6*width)]);
 // The clamped derivative is an input constraint, not an estimated value.
 // Store it directly rather than retaining the linear solve's roundoff residue.
 result[0][1]=startSlope;return result;
}

const gaussNodes=[0,.5384693101056831,-.5384693101056831,.906179845938664,-.906179845938664];
const gaussWeights=[.5688888888888889,.4786286704993665,.4786286704993665,.2369268850561891,.2369268850561891];
const speed=(curve,t)=>Math.hypot(cubicDerivative(curve.x,t),cubicDerivative(curve.y,t));
function quadrature(curve,a,b){const half=(b-a)/2,mid=(a+b)/2;return half*gaussNodes.reduce((sum,node,i)=>sum+gaussWeights[i]*speed(curve,mid+half*node),0);}
export function curveLength(curve,a=0,b=curve.h){
 const integrate=(a,b,whole,depth)=>{const mid=(a+b)/2,left=quadrature(curve,a,mid),right=quadrature(curve,mid,b),split=left+right;if(depth>=14||Math.abs(split-whole)<1e-9*Math.max(1,split))return split;return integrate(a,mid,left,depth+1)+integrate(mid,b,right,depth+1);};
 return integrate(a,b,quadrature(curve,a,b),0);
}
export function restrictCubic(c,a,b){const h=b-a;return [cubicValue(c,a),cubicDerivative(c,a)*h,cubicSecond(c,a)*h*h/2,c[3]*h*h*h];}
function stationErrorBound(curve,a,b){
 const x=restrictCubic(curve.x,a,b),y=restrictCubic(curve.y,a,b),c0=x[1]**2+y[1]**2,c1=4*(x[1]*x[2]+y[1]*y[2]),c2=4*(x[2]**2+y[2]**2)+6*(x[1]*x[3]+y[1]*y[3]),c3=12*(x[2]*x[3]+y[2]*y[3]),c4=9*(x[3]**2+y[3]**2),bernstein=[c0,c0+c1/4,c0+c1/2+c2/6,c0+3*c1/4+c2/2+c3/4,c0+c1+c2+c3+c4];
 // Bernstein bounds enclose squared speed over the whole interval. Any speed
 // within [min,max] deviates from its average-distance line by <= (max-min)/4.
 return (Math.sqrt(Math.max(0,...bernstein))-Math.sqrt(Math.max(0,Math.min(...bernstein))))/4;
}
const roots=(a,b,c)=>{if(Math.abs(a)<1e-12)return Math.abs(b)<1e-12?[]:[-c/b];const d=b*b-4*a*c;return d<0?[]:[(-b+Math.sqrt(d))/(2*a),(-b-Math.sqrt(d))/(2*a)];};
function boundaryCurvatureSplines(points,knots,headings,curvatures){
 const slopes=headings.map(h=>({x:Math.cos(h),y:Math.sin(h)})),initial=Object.fromEntries(['x','y'].map(axis=>[axis,clampedSpline(points.map(p=>p[axis]),knots,slopes[0][axis],slopes[1][axis])])),widths=knots.slice(1).map((t,i)=>t-knots[i]);
 if(curvatures===undefined)return {knots,curves:initial};
 if(!Array.isArray(curvatures)||curvatures.length!==2||!curvatures.every(Number.isFinite))throw Error('源边界曲率无效');
 // Two internal, solved knots provide exactly the extra degrees of freedom needed
 // for endpoint curvature without moving any user control or relaxing C2 continuity.
 const augmented=[knots[0],knots[0]+widths[0]/4,...knots.slice(1,-1),knots.at(-1)-widths.at(-1)/4,knots.at(-1)],ghosts=[1,augmented.length-2],zero=augmented.map(()=>0),boundarySeconds=curves=>[cubicSecond(curves[0],0),cubicSecond(curves.at(-1),augmented.at(-1)-augmented.at(-2))],sensitivity=ghosts.map(index=>{const values=[...zero];values[index]=1;return boundarySeconds(clampedSpline(values,augmented,0,0));}),det=sensitivity[0][0]*sensitivity[1][1]-sensitivity[1][0]*sensitivity[0][1],matrixScale=Math.max(...sensitivity.flat().map(Math.abs));
 if(!Number.isFinite(det)||Math.abs(det)<1e-12*matrixScale*matrixScale)throw Error('边界曲率约束病态，请调整控制点间距');
 const vectors=[0,1].map(end=>{
  const a={x:cubicSecond(initial.x[end?initial.x.length-1:0],end?widths.at(-1):0),y:cubicSecond(initial.y[end?initial.y.length-1:0],end?widths.at(-1):0)},t=slopes[end],along=a.x*t.x+a.y*t.y,k=curvatures[end];return {x:along*t.x-k*t.y,y:along*t.y+k*t.x};
 });
 const curves={};
 for(const axis of ['x','y']){
  const values=augmented.map(t=>{const index=Math.min(initial[axis].length-1,knots.findLastIndex(k=>k<=t));return cubicValue(initial[axis][index],t-knots[index]);}),baseline=boundarySeconds(clampedSpline(values,augmented,slopes[0][axis],slopes[1][axis])),delta=[vectors[0][axis]-baseline[0],vectors[1][axis]-baseline[1]],changes=[(delta[0]*sensitivity[1][1]-delta[1]*sensitivity[1][0])/det,(sensitivity[0][0]*delta[1]-sensitivity[0][1]*delta[0])/det];
  if(!changes.every(Number.isFinite))throw Error('边界曲率求解超出有限范围');
  for(let i=0;i<2;i++)values[ghosts[i]]+=changes[i];curves[axis]=clampedSpline(values,augmented,slopes[0][axis],slopes[1][axis]);
 }
 return {knots:augmented,curves};
}

function constraintSolver(matrix){
 const count=matrix.length,rowScales=matrix.map(row=>Math.max(...row.map(Math.abs))),scaled=matrix.map((row,index)=>row.map(value=>value/rowScales[index])),columnScales=Array.from({length:count},(_,column)=>Math.max(...scaled.map(row=>Math.abs(row[column]))));
 if([...rowScales,...columnScales].some(value=>!Number.isFinite(value)||value<=0))throw Error('控制点方向约束病态，请调整控制点间距或减少方向约束');
 const lu=scaled.map(row=>row.map((value,index)=>value/columnScales[index])),permutation=Array.from({length:count},(_,index)=>index);
 for(let column=0;column<count;column++){
  let pivot=column;for(let row=column+1;row<count;row++)if(Math.abs(lu[row][column])>Math.abs(lu[pivot][column]))pivot=row;
  if(Math.abs(lu[pivot][column])<1e-10)throw Error('控制点方向约束病态，请调整控制点间距或减少方向约束');
  [lu[column],lu[pivot]]=[lu[pivot],lu[column]];[permutation[column],permutation[pivot]]=[permutation[pivot],permutation[column]];
  for(let row=column+1;row<count;row++){const ratio=lu[row][column]/lu[column][column];lu[row][column]=ratio;for(let index=column+1;index<count;index++)lu[row][index]-=ratio*lu[column][index];}
 }
 return rhs=>{
  const result=permutation.map(index=>rhs[index]/rowScales[index]);
  for(let row=1;row<count;row++)for(let column=0;column<row;column++)result[row]-=lu[row][column]*result[column];
  for(let row=count-1;row>=0;row--){for(let column=row+1;column<count;column++)result[row]-=lu[row][column]*result[column];result[row]/=lu[row][row];}
  return result.map((value,index)=>value/columnScales[index]);
 };
}

function directionConstrainedSplines(points,knots,headings,curvatures,controlHeadings){
 const interior=controlHeadings.flatMap((heading,index)=>index>0&&index<points.length-1&&heading!==null?[{index,heading}]:[]);
 if(!interior.length)return boundaryCurvatureSplines(points,knots,headings,curvatures);
 if(curvatures!==undefined&&(!Array.isArray(curvatures)||curvatures.length!==2||!curvatures.every(Number.isFinite)))throw Error('源边界曲率无效');
 // Put paired ghost knots between paired constraints. A one-sided ghost at every
 // control produces an ill-conditioned chain when many controls have directions.
 const origins={x:points[0].x,y:points[0].y},slopes=headings.map(heading=>({x:Math.cos(heading),y:Math.sin(heading)})),initial=Object.fromEntries(['x','y'].map(axis=>[axis,clampedSpline(points.map(point=>point[axis]-origins[axis]),knots,slopes[0][axis],slopes[1][axis])])),widths=knots.slice(1).map((value,index)=>value-knots[index]),constraints=interior.map(({index,heading})=>({time:knots[index],order:1,target:{x:Math.cos(heading),y:Math.sin(heading)}})),ghostTimes=interior.map(({index},ordinal)=>ordinal%2?knots[index-1]+widths[index-1]*2/3:knots[index]+widths[index]/3);
 if(curvatures!==undefined){
  for(const end of [0,1]){
   const index=end?initial.x.length-1:0,t=end?widths.at(-1):0,acceleration={x:cubicSecond(initial.x[index],t),y:cubicSecond(initial.y[index],t)},tangent=slopes[end],along=acceleration.x*tangent.x+acceleration.y*tangent.y,k=curvatures[end];
   constraints.push({time:end?knots.at(-1):0,order:2,target:{x:along*tangent.x-k*tangent.y,y:along*tangent.y+k*tangent.x}});
  }
  ghostTimes.push(knots[0]+widths[0]/4,knots.at(-1)-widths.at(-1)/4);
 }
 // Each free ghost ordinate adds one degree of freedom per coordinate. Solve all
 // requested derivatives together; every interval remains part of one C2 spline.
 const augmented=[...knots,...ghostTimes].sort((a,b)=>a-b),ghosts=ghostTimes.map(time=>augmented.indexOf(time)),evaluate=(curves,time,order)=>{const index=Math.min(curves.length-1,augmented.findLastIndex(knot=>knot<=time)),u=time-augmented[index];return (order===1?cubicDerivative:cubicSecond)(curves[index],u);};
 if(augmented.length>132||augmented.slice(1).some((time,index)=>time-augmented[index]<=1e-8)||new Set(ghosts).size!==ghosts.length)throw Error('控制点方向约束过密，请调整控制点间距');
 const sensitivity=ghosts.map(index=>{const values=augmented.map(()=>0);values[index]=1;const curves=clampedSpline(values,augmented,0,0);return constraints.map(constraint=>evaluate(curves,constraint.time,constraint.order));}),solve=constraintSolver(constraints.map((_,row)=>sensitivity.map(column=>column[row]))),curves={};
 for(const axis of ['x','y']){
  const values=augmented.map(time=>{const index=Math.min(initial[axis].length-1,knots.findLastIndex(knot=>knot<=time));return cubicValue(initial[axis][index],time-knots[index]);}),baseline=clampedSpline(values,augmented,slopes[0][axis],slopes[1][axis]),changes=solve(constraints.map(constraint=>constraint.target[axis]-evaluate(baseline,constraint.time,constraint.order)));
  if(!changes.every(Number.isFinite))throw Error('控制点方向求解超出有限范围');
  for(let index=0;index<ghosts.length;index++)values[ghosts[index]]+=changes[index];
  const fitted=clampedSpline(values,augmented,slopes[0][axis],slopes[1][axis]);
  if(constraints.some(constraint=>Math.abs(evaluate(fitted,constraint.time,constraint.order)-constraint.target[axis])>1e-7*Math.max(1,Math.abs(constraint.target[axis]))))throw Error('控制点方向约束无法稳定求解，请调整控制点间距或减少约束');
  curves[axis]=fitted.map(coefficients=>[coefficients[0]+origins[axis],...coefficients.slice(1)]);
 }
 return {knots:augmented,curves};
}

export function splineGeometry(points,headings,curvatures,controlHeadings){
 if(!Array.isArray(points)||points.length<2||points.length>65||!Array.from(points).every(point=>point&&Number.isFinite(point.x)&&Number.isFinite(point.y)))throw Error('样条控制点无效或超过 65 点');
 if(!Array.isArray(headings)||headings.length!==2||!headings.every(Number.isFinite))throw Error('边界方向必须为两个有限弧度值');
 if(controlHeadings!==undefined&&(!Array.isArray(controlHeadings)||controlHeadings.length!==points.length||!Array.from(controlHeadings).every(heading=>heading===null||Number.isFinite(heading))))throw Error('控制点方向需与控制点等长，使用有限弧度值或 null');
 const directions=controlHeadings??points.map(()=>null),boundaryHeadings=[directions[0]??headings[0],directions.at(-1)??headings[1]];
 const knots=[0];for(let i=1;i<points.length;i++){const distance=Math.hypot(points[i].x-points[i-1].x,points[i].y-points[i-1].y);if(distance<.05)throw Error('相邻控制点的水平距离至少为 0.05 米');knots.push(knots.at(-1)+distance);}
 const fit=directionConstrainedSplines(points,knots,boundaryHeadings,curvatures,directions),curves=fit.curves.x.map((x,i)=>({x,y:fit.curves.y[i],h:fit.knots[i+1]-fit.knots[i]})),pieces=[],stations=[0],controlKnots=new Set(knots);let length=0;
 for(const [index,curve]of curves.entries()){
  const candidates=[0,curve.h,...roots(3*curve.x[3],2*curve.x[2],curve.x[1]),...roots(3*curve.y[3],2*curve.y[2],curve.y[1])];
  if(candidates.some(t=>t>=0&&t<=curve.h&&speed(curve,t)<1e-5))throw Error('控制点导致曲线停滞或折返尖点，请调整控制点或端点方向');
  const chord={x:cubicValue(curve.x,curve.h)-curve.x[0],y:cubicValue(curve.y,curve.h)-curve.y[0]},chordLength=Math.hypot(chord.x,chord.y);
  if(chordLength<1e-7||Array.from({length:17},(_,i)=>i*curve.h/16).some(t=>(cubicDerivative(curve.x,t)*chord.x+cubicDerivative(curve.y,t)*chord.y)<-.05*speed(curve,t)*chordLength))throw Error('边界方向、曲率或控制点导致局部折返，请扩大转弯空间或调整控制点');
  const split=(a,b,depth)=>{
   const arc=curveLength(curve,a,b),error=stationErrorBound(curve,a,b);
   if(error>.001){if(depth>=18||pieces.length>=4095)throw Error('线形过于复杂，无法在 1 毫米里程误差预算内平滑重建');const mid=(a+b)/2;split(a,mid,depth+1);split(mid,b,depth+1);return;}
   if(pieces.length>=4096||!Number.isFinite(arc)||arc<=1e-8)throw Error('线形超出有限几何预算');
   const x=restrictCubic(curve.x,a,b),y=restrictCubic(curve.y,a,b);pieces.push({s:length,length:arc,x,y});length+=arc;
  };
  split(0,curve.h,0);if(controlKnots.has(fit.knots[index+1]))stations.push(length);
 }
 return {length,pieces,stations,curves,directions:knots.map(time=>{const index=Math.min(curves.length-1,fit.knots.findLastIndex(knot=>knot<=time)),u=time-fit.knots[index];return Math.atan2(cubicDerivative(curves[index].y,u),cubicDerivative(curves[index].x,u));})};
}

export function curvatureAt(pieces,s){const p=pieces.findLast(piece=>piece.s<=s)??pieces[0],t=Math.max(0,Math.min(1,(s-p.s)/p.length)),dx=cubicDerivative(p.x,t),dy=cubicDerivative(p.y,t);return (dx*cubicSecond(p.y,t)-dy*cubicSecond(p.x,t))/Math.hypot(dx,dy)**3;}

/** PCHIP interior slopes avoid overshooting the bounded bank samples. Source seam rates stay explicit. */
export function bankProfile(geometry,{speedKmh=50,maxPercent=6,transition=20},endValues,endRates){
 if(![speedKmh,maxPercent,transition].every(Number.isFinite)||speedKmh<1||speedKmh>160||maxPercent<.1||maxPercent>12||transition<1||transition>1000)throw Error('自动超高需速度 1–160 km/h、最大横坡 0.1–12%、过渡 1–1000 米');
 const maximum=Math.atan(maxPercent/100),length=geometry.length,count=Math.min(2000,Math.max(2,Math.ceil(length/2))),step=length/count,stations=Array.from({length:count+1},(_,i)=>i*step),raw=stations.map(s=>Math.max(-maximum,Math.min(maximum,-Math.atan((speedKmh/3.6)**2*curvatureAt(geometry.pieces,s)/9.81))));
 if(endValues.some(v=>!Number.isFinite(v)||Math.abs(v)>maximum+1e-10)||endRates.some(v=>!Number.isFinite(v)))throw Error('原道路端点超高超过当前上限，请提高最大横坡；不能截断已连接端的原超高');
 const smooth=stations.map(s=>{let sum=0,weight=0;for(let i=Math.max(0,Math.floor((s-transition)/step));i<=Math.min(count,Math.ceil((s+transition)/step));i++){const w=Math.max(0,1-Math.abs(stations[i]-s)/transition);sum+=raw[i]*w;weight+=w;}return sum/Math.max(weight,1e-10);}),fade=u=>{u=Math.max(0,Math.min(1,u));return u*u*u*(10+u*(-15+6*u));},zone=Math.min(transition,length/2);
 const values=smooth.map((v,i)=>{const s=stations[i];if(s<zone){const w=fade(s/zone);v=(endValues[0]+endRates[0]*s)*(1-w)+v*w;}if(length-s<zone){const w=fade((length-s)/zone);v=(endValues[1]-endRates[1]*(length-s))*(1-w)+v*w;}return v;});values[0]=endValues[0];values[count]=endValues[1];
 const secants=values.slice(1).map((v,i)=>(v-values[i])/step),slopes=values.map((_,i)=>i===0?endRates[0]:i===count?endRates[1]:secants[i-1]*secants[i]<=0?0:2*secants[i-1]*secants[i]/(secants[i-1]+secants[i]));
 return values.slice(0,-1).map((a,i)=>{
  const u=slopes[i],v=slopes[i+1],delta=values[i+1]-a,c=3*delta/step**2-(2*u+v)/step,d=-2*delta/step**3+(u+v)/step**2,coefficients=[a,u,c,d];
  const extrema=[0,step,...roots(3*d,2*c,u).filter(t=>t>0&&t<step)];if(extrema.some(t=>Math.abs(cubicValue(coefficients,t))>maximum+1e-8))throw Error('端点原超高变化率与当前上限不兼容，请增加最大横坡或过渡长度');
  return {s:stations[i],a,b:u,c,d};
 });
}
