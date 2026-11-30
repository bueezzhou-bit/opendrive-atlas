import {child,children,parseXml} from './xml-lite.js';

export function readDeterministicScenarioDistribution(xml){
 const root=parseXml(xml),distribution=child(root,'ParameterValueDistribution');
 const file=child(distribution,'ScenarioFile')?.attributes.filepath,deterministic=child(distribution,'Deterministic');
 if(root.name!=='OpenSCENARIO'||!file||!deterministic||!/^[\p{L}\p{N}_. -]+\.xosc$/iu.test(file))throw Error('需要同目录配套 XOSC 的确定性参数分布');
 let rows=[{}];
 for(const dimension of deterministic.children){
  let choices;
  if(dimension.name==='DeterministicMultiParameterDistribution'){
   choices=children(child(dimension,'ValueSetDistribution'),'ParameterValueSet').map(set=>Object.fromEntries(children(set,'ParameterAssignment').map(n=>[n.attributes.parameterRef,n.attributes.value])));
  }else if(dimension.name==='DeterministicSingleParameterDistribution'){
   const name=dimension.attributes.parameterName,set=child(dimension,'DistributionSet'),range=child(dimension,'DistributionRange');
   let values=children(set,'Element').map(n=>n.attributes.value);
   if(range){
    const bounds=child(range,'Range')?.attributes??{},min=Number(bounds.lowerLimit),max=Number(bounds.upperLimit),step=Number(range.attributes.stepWidth);
    const count=Math.floor((max-min)/step+1e-9)+1;
    if(![min,max,step,count].every(Number.isFinite)||step<=0||count<1||count>100)throw Error('参数范围或步长无效');
    values=Array.from({length:count},(_,i)=>String(Number((min+i*step).toPrecision(15))));
   }
   choices=values.map(value=>({[name??'']:value}));
  }else throw Error('暂不支持该参数分布类型');
  if(!choices.length||rows.length*choices.length>100||choices.some(choice=>!Object.keys(choice).length||Object.entries(choice).some(([key,value])=>!key||key==='undefined'||value===undefined)))throw Error('参数分布无有效组合或超过 100 组');
  rows=rows.flatMap(row=>choices.map(choice=>{
   if(Object.keys(choice).some(key=>Object.hasOwn(row,key)))throw Error('多个分布维度重复声明同一参数');
   return {...row,...choice};
  }));
 }
 if(!deterministic.children.length)throw Error('未声明参数分布维度');
 return {file,rows};
}
