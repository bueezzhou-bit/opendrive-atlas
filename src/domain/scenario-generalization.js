import {samplingGrid,quantizeGeneralizationValue,onSamplingGrid} from './scenario-sampling-grid.js';
import {MAX_GENERALIZATION_ENTRIES,MAX_GENERALIZATION_ATTEMPTS,GENERALIZATION_XML_BYTES} from './scenario-generalization-budget.js';
import {inspectScenario} from './scenario-import.js';
import {attachDimensionEvidence,attachDimensionUnits} from './scenario-dimension-evidence.js';
import {inspectScenarioActions,applyScenarioActionEdit} from './scenario-action-edit.js';
import {child,children,descendants,xmlEscape} from './xml-lite.js';
import {validateScenarioTrajectories} from './scenario-trajectory-validation.js';

const numericTypes=new Set(['double','float','int','integer','long','short','unsignedInt','unsignedShort']);
const integerTypes=new Set(['int','integer','long','short','unsignedInt','unsignedShort']);
const numberPattern=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
const referencePattern=/^\$([A-Za-z_]\w*)$/;
const finite=value=>['number','string'].includes(typeof value)&&numberPattern.test(String(value).trim())&&Number.isFinite(Number(value));
const number=value=>finite(value)?Number(value):NaN;
const clean=value=>Number(Number(value).toPrecision(12));
const compare=(left,op,right)=>({'<':()=>left<right,'<=':()=>left<=right,'>':()=>left>right,'>=':()=>left>=right,'==':()=>left===right,'!=':()=>left!==right,lessThan:()=>left<right,lessOrEqual:()=>left<=right,greaterThan:()=>left>right,greaterOrEqual:()=>left>=right,equalTo:()=>left===right,notEqualTo:()=>left!==right}[op]?.()??false);
function hash(text,initial=2166136261){let state=initial;for(let i=0;i<text.length;i++)state=Math.imul(state^text.charCodeAt(i),16777619);return (state>>>0).toString(16).padStart(8,'0');}
function randomGenerator(seed){let state=Number.parseInt(hash(String(seed)),16);return ()=>{state+=0x6d2b79f5;let t=state;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296;};}
function typeBounds(type){return type==='unsignedInt'?{min:0,max:4294967295}:type==='unsignedShort'?{min:0,max:65535}:type==='int'?{min:-2147483648,max:2147483647}:type==='short'?{min:-32768,max:32767}:{};}
function rootData(xml,parameters){
 const info=inspectScenario(xml),declarations=children(child(info.root,'ParameterDeclarations'),'ParameterDeclaration'),byName=new Map();
 for(const node of declarations){const name=node.attributes.name;if(!name||byName.has(name))throw Error('根参数名称为空或重复，无法安全泛化');byName.set(name,node);}
 if(!parameters||typeof parameters!=='object'||Array.isArray(parameters))throw Error('场景参数配置无效');
 const configured=Object.create(null);for(const [name,value]of Object.entries(parameters)){
  const node=byName.get(name);if(!node)throw Error('泛化配置含未声明的根参数 '+name);const text=String(value).trim(),type=node.attributes.parameterType;
  if(!['number','string','boolean'].includes(typeof value)||text.length>256)throw Error('根参数配置无效 '+name);
  if(numericTypes.has(type)&&!finite(value)&&!referencePattern.test(text)&&text!==node.attributes.value)throw Error('根参数需要有限数值 '+name);
  if(type==='boolean'&&!['true','false'].includes(text))throw Error('布尔根参数需要 true 或 false '+name);configured[name]=text;
 }
 const raw=name=>Object.hasOwn(configured,name)?configured[name]:byName.get(name)?.attributes.value;
 function resolve(name,seen=new Set()){
  if(seen.has(name)||!byName.has(name))return null;seen.add(name);const value=raw(name),reference=String(value??'').trim().match(referencePattern);
  if(reference)return resolve(reference[1],seen);return finite(value)?{name,value:Number(value)}:null;
 }
 return {info,declarations,byName,configured,resolve,raw};
}
function fieldUnit(field,root){
 let node=root;for(const index of field.nodePath)node=node?.children[index];
 if(field.attribute==='value'&&node?.attributes.dynamicsDimension)return ({time:'秒',distance:'米',rate:node.name==='LaneChangeActionDynamics'?'车道/秒':'m/s²'})[node.attributes.dynamicsDimension]??field.unit;
 if(node?.name==='RelativeTargetSpeed')return node.attributes.speedTargetValueType==='factor'?'倍数':'m/s';return field.unit;
}
function isRootReference(root,path,name){let node=root;for(const index of path){node=node?.children[index];if(!node)return false;if(children(child(node,'ParameterDeclarations'),'ParameterDeclaration').some(p=>p.attributes.name===name))return false;}return true;}
function mergeBounds(dimension,node){
 const type=node.attributes.parameterType,bounds=typeBounds(type);dimension.integer||=integerTypes.has(type);
 if(bounds.min!==undefined&&(dimension.min===undefined||bounds.min>dimension.min)){dimension.min=bounds.min;dimension.exclusiveMin=false;}
 if(bounds.max!==undefined&&(dimension.max===undefined||bounds.max<dimension.max)){dimension.max=bounds.max;dimension.exclusiveMax=false;}
 const groups=children(node,'ConstraintGroup');if(groups.length===1)for(const c of children(groups[0],'ValueConstraint')){const value=number(c.attributes.value);if(!Number.isFinite(value))continue;
  if(['greaterThan','greaterOrEqual'].includes(c.attributes.rule)&&(dimension.min===undefined||value>=dimension.min)){const exclusive=c.attributes.rule==='greaterThan';dimension.exclusiveMin=dimension.min===value?Boolean(dimension.exclusiveMin)||exclusive:exclusive;dimension.min=value;}
  if(['lessThan','lessOrEqual'].includes(c.attributes.rule)&&(dimension.max===undefined||value<=dimension.max)){const exclusive=c.attributes.rule==='lessThan';dimension.exclusiveMax=dimension.max===value?Boolean(dimension.exclusiveMax)||exclusive:exclusive;dimension.max=value;}
 }
}
function declarationCheck(data,values){
 const resolve=name=>{const seen=new Set();let key=name;for(;;){if(seen.has(key)||!data.byName.has(key))return NaN;seen.add(key);const value=Object.hasOwn(values,key)?values[key]:data.raw(key),ref=String(value??'').trim().match(referencePattern);if(ref){key=ref[1];continue;}return number(value);}};
 for(const node of data.declarations){const {name,parameterType:type}=node.attributes;if(!numericTypes.has(type))continue;const value=resolve(name);if(!Number.isFinite(value))continue;
  const bounds=typeBounds(type);if(integerTypes.has(type)&&(!Number.isSafeInteger(value))||bounds.min!==undefined&&value<bounds.min||bounds.max!==undefined&&value>bounds.max)return '参数类型约束 '+name;
  const groups=children(node,'ConstraintGroup');if(groups.length&&!groups.some(group=>children(group,'ValueConstraint').every(item=>{const raw=item.attributes.value,ref=String(raw??'').trim().match(referencePattern),right=ref?resolve(ref[1]):number(raw);return Number.isFinite(right)&&compare(value,item.attributes.rule,right);})))return '源参数取值约束 '+name;
 }
 return '';
}

/** Discover only declared numeric parameters and already allowlisted inline Action fields. */
const segmentAxes={x:'X 平移',y:'Y 平移',z:'Z 平移',s:'道路纵向平移',offset:'车道横向平移',time:'点时间平移'};
const segmentPattern=/^segment:(scenario:[\d.]+):(\d+):(\d+):(x|y|z|s|offset|time)$/;

export function trajectorySegmentDimension(dimensions,id){
 const match=String(id).match(segmentPattern);if(!match)return null;
 const [,actionId,startText,endText,axis]=match,start=Number(startText),end=Number(endText);
 if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<1||end<=start||end-start>=10000)return null;
 const members=dimensions.filter(d=>d.actionId===actionId&&d.trajectoryAxis===axis&&d.trajectoryPoint>=start&&d.trajectoryPoint<=end);
 if(members.length!==end-start+1)return null;
 const {unit,usage}=members[0],minimums=members.filter(d=>d.min!==undefined).map(d=>d.min-d.value),maximums=members.filter(d=>d.max!==undefined).map(d=>d.max-d.value);
 return {id,label:`${usage[0].actor} · ${usage[0].action} · 轨迹段 ${start}–${end} · ${segmentAxes[axis]}`,source:'action',actionId,unit,value:0,type:'double',integer:false,usage,
  min:minimums.length?Math.max(...minimums):undefined,max:maximums.length?Math.min(...maximums):undefined,
  segmentFields:members.map(({fieldKey,value})=>({fieldKey,value}))};
}

function actionOverrides(dimensions,values){
 return dimensions.filter(d=>d.source==='action').flatMap(d=>d.segmentFields
  ? d.segmentFields.map(field=>[d.actionId,field.fieldKey,Number((field.value+values[d.id]).toPrecision(15))])
  : [[d.actionId,d.fieldKey,values[d.id]]]);
}

export function generalizationDimensions(xml,{catalogs=[],parameters={},includeEvidence=false,segmentIds=[]}={}){
 const data=rootData(xml,parameters),dimensions=[],diagnostics=[],byParameter=new Map(),seenFields=new Set();
 for(const node of data.declarations){const {name,parameterType:type}=node.attributes;if(!numericTypes.has(type))continue;const resolved=data.resolve(name);
  if(!resolved){diagnostics.push(`参数 ${name} 不是可安全解析的有限数值，未列为采样维度。`);continue;}
  if(resolved.name!==name){diagnostics.push(`参数 ${name} 引用 ${resolved.name}，仅采样被引用的根参数。`);continue;}
  const dimension={id:'parameter:'+name,label:name,source:'parameter',parameterName:name,value:resolved.value,type,integer:integerTypes.has(type),...typeBounds(type),unit:'',usage:[]};
  mergeBounds(dimension,node);
  dimensions.push(dimension);byParameter.set(name,dimension);
 }
 for(const node of data.declarations){const resolved=data.resolve(node.attributes.name);if(resolved?.name!==node.attributes.name&&byParameter.has(resolved?.name))mergeBounds(byParameter.get(resolved.name),node);}
 for(const action of inspectScenarioActions(xml,{catalogs,parameters}).actions){if(action.sourceKind!=='scenario'||action.readonlyReason)continue;
  if(action.generalizationDisabledReason){diagnostics.push(action.actor+'：'+action.generalizationDisabledReason);continue;}
  for(const field of action.fields){if(field.kind!=='number'||!field.present||seenFields.has(field.key))continue;seenFields.add(field.key);const unit=fieldUnit(field,data.info.root),usage={actionId:action.id,action:action.name,actor:action.actor,field:field.label,fieldKey:field.key,unit},ref=String(field.value).trim().match(referencePattern);
   if(ref){const name=ref[1],resolved=isRootReference(data.info.root,field.nodePath,name)?data.resolve(name):null,dimension=resolved?byParameter.get(resolved.name):null;
    if(!dimension){diagnostics.push(`动作 ${action.name} 的 ${field.label} 引用局部或不可解析参数，未重复采样。`);continue;}
    dimension.usage.push(usage);dimension.integer||=Boolean(field.integer);if(field.min!==undefined&&(dimension.min===undefined||field.min>=dimension.min)){if(dimension.min!==field.min)dimension.exclusiveMin=false;dimension.min=field.min;dimension.exclusiveMin||=Boolean(field.exclusiveMin);}if(field.max!==undefined&&(dimension.max===undefined||field.max<dimension.max)){dimension.max=field.max;dimension.exclusiveMax=false;}if(field.rateConvention)dimension.rateConvention=field.rateConvention;continue;
   }
   if(!finite(field.value)){diagnostics.push(`动作 ${action.name} 的 ${field.label} 含表达式，保留原定义且不执行表达式。`);continue;}
   dimensions.push({id:'action:'+field.key,label:action.actor+' · '+action.name+' · '+field.label,source:'action',actionId:action.id,fieldKey:field.key,trajectoryPoint:field.trajectoryPoint,trajectoryAxis:field.trajectoryAxis,trajectoryRoad:field.trajectoryRoad,value:Number(field.value),unit,type:'double',integer:Boolean(field.integer),min:field.min,max:field.max,rateConvention:field.rateConvention,exclusiveMin:field.exclusiveMin,usage:[usage]});
  }
 }
 for(const dimension of dimensions.filter(d=>d.source==='parameter'))dimension.unit=[...new Set(dimension.usage.map(u=>u.unit).filter(Boolean))].join(' / ');
 attachDimensionUnits(data.info.root,dimensions,data.resolve);
 if(includeEvidence)attachDimensionEvidence(xml,data.info.root,dimensions,data.resolve);
 for(const id of new Set(segmentIds)){const segment=trajectorySegmentDimension(dimensions,id);if(segment)dimensions.push(segment);}
 return {dimensions,diagnostics};
}

export function generalizationAllowedRange(dimension){return `${dimension.min===undefined||dimension.exclusiveMin?'(':'['}${dimension.min??'-∞'}, ${dimension.max??'+∞'}${dimension.max===undefined||dimension.exclusiveMax?')':']'}`;}
export function generalizationRangeIssue(dimension,config){
 const min=number(config.min),max=number(config.max),label=dimension.label??dimension.id,range=`[${config.min}, ${config.max}]`,allowed=generalizationAllowedRange(dimension);
 if(!Number.isFinite(min)||!Number.isFinite(max)||min>max||!Number.isFinite(max-min))return {fields:['min','max'],message:`“${label}”参数范围需要有限数值且下限不大于上限，当前 ${range}。`};
 if(dimension.integer&&(!Number.isSafeInteger(min)||!Number.isSafeInteger(max)||!Number.isSafeInteger(max-min+1)))return {fields:['min','max'],message:`“${label}”整数参数范围需要安全整数，当前 ${range}。`};
 const violations=[];
 if(dimension.min!==undefined&&(dimension.exclusiveMin?min<=dimension.min:min<dimension.min))violations.push({field:'min',text:`最小值必须${dimension.exclusiveMin?'大于':'大于或等于'} ${dimension.min}`});
 if(dimension.max!==undefined&&(dimension.exclusiveMax?max>=dimension.max:max>dimension.max))violations.push({field:'max',text:`最大值必须${dimension.exclusiveMax?'小于':'小于或等于'} ${dimension.max}`});
 return violations.length?{fields:violations.map(v=>v.field),message:`“${label}”采样范围超出参数或 Action 允许范围：当前 ${range}，允许 ${allowed}；${violations.map(v=>v.text).join('；')}。`}:null;
}

function settings(input,available){
 if(!Array.isArray(input)||input.length<1||input.length>12)throw Error('请选择 1–12 个泛化维度');const seen=new Set(),fields=new Set();
 return input.map(config=>{const dimension=available.find(d=>d.id===config.id);if(!dimension||seen.has(config.id))throw Error('泛化维度未知或重复');seen.add(config.id);
  if(dimension.source==='action')for(const field of dimension.segmentFields??[dimension]){if(fields.has(field.fieldKey))throw Error('轨迹段与单点或其他轨迹段重复修改同一字段');fields.add(field.fieldKey);}
  const min=number(config.min),max=number(config.max),distribution=config.distribution??'uniform';
  const issue=generalizationRangeIssue(dimension,config);if(issue)throw Error(issue.message);
  if(!['uniform','gaussian','empirical'].includes(distribution))throw Error('未知参数分布');const item={...dimension,min,max,distribution,...(config.step!==undefined?{step:config.step}:{})};samplingGrid(item);
  if(distribution==='gaussian'){item.mean=config.mean===undefined?min+(max-min)/2:number(config.mean);item.std=config.std===undefined?(max-min)/6||1:number(config.std);if(!Number.isFinite(item.mean)||item.mean<min||item.mean>max||!Number.isFinite(item.std)||item.std<=0)throw Error('高斯均值须在范围内，标准差须为正有限数值');}
  if(distribution==='empirical'){if(!Array.isArray(config.values)||!config.values.length||config.values.length>1024)throw Error('经验分布需要 1–1024 个带权数值');const weights=new Map();for(const entry of config.values){const value=number(typeof entry==='object'&&entry!==null?entry.value:entry),weight=typeof entry==='object'&&entry!==null?number(entry.weight??1):1;if(!Number.isFinite(value)||value<min||value>max||dimension.integer&&!Number.isSafeInteger(value)||!Number.isFinite(weight)||weight<=0)throw Error('经验分布的数值须在范围内，权重须为正有限数值');weights.set(value,(weights.get(value)??0)+weight);}const total=[...weights.values()].reduce((a,b)=>a+b,0);if(!Number.isFinite(total))throw Error('经验分布权重总和过大');item.values=[...weights].map(([value,weight])=>({value,weight:weight/total}));}
  return item;
 });
}
/** Normalized source-backed dimensions for the serializable feedback search. */
export function generalizationSearchSpace(xml,{catalogs=[],parameters={},dimensions:input}={}){
 const discovery=generalizationDimensions(xml,{catalogs,parameters,segmentIds:Array.isArray(input)?input.slice(0,12).map(d=>d?.id).filter(id=>String(id).startsWith("segment:")):[]});return {dimensions:settings(input,discovery.dimensions),diagnostics:discovery.diagnostics};
}
function boundaryValues(dimension){return dimension.min===dimension.max?[]:[dimension.min,dimension.max].filter(value=>dimension.distribution!=='empirical'||dimension.values.some(item=>item.value===value));}
function sample(dimension,random){
 const {min,max,distribution}=dimension;if(min===max)return min;
 if(distribution==='uniform')return dimension.integer?Math.floor(random()*(max-min+1))+min:min+random()*(max-min);
 if(distribution==='empirical'){const draw=random();let sum=0;for(const item of dimension.values){sum+=item.weight;if(draw<sum)return item.value;}return dimension.values.at(-1).value;}
 for(let i=0;i<256;i++){const z=Math.sqrt(-2*Math.log(Math.max(Number.MIN_VALUE,random())))*Math.cos(2*Math.PI*random()),value=dimension.mean+dimension.std*z,rounded=dimension.integer?Math.round(value):value;if(rounded>=min&&rounded<=max)return rounded;}return NaN;
}
function binCount(dimension,bins){return dimension.min===dimension.max?1:dimension.integer?Math.min(bins,dimension.max-dimension.min+1):bins;}
function binOf(value,dimension,bins){const count=binCount(dimension,bins);if(count===1)return 0;return Math.max(0,Math.min(count-1,Math.floor((value-dimension.min)/(dimension.max-dimension.min+(dimension.integer?1:0))*count)));}
function cdf(value){const x=Math.abs(value)/Math.sqrt(2),t=1/(1+.3275911*x),erf=1-(((((1.061405429*t-1.453152027)*t+1.421413741)*t-.284496736)*t+.254829592)*t)*Math.exp(-x*x);return (1+Math.sign(value)*erf)/2;}
function binMass(value,dimension,bins){
 const count=binCount(dimension,bins);if(count===1)return 1;const bin=binOf(value,dimension,bins);
 if(dimension.distribution==='empirical')return dimension.values.filter(item=>binOf(item.value,dimension,bins)===bin).reduce((sum,item)=>sum+item.weight,0);
 const width=(dimension.max-dimension.min+(dimension.integer?1:0))/count,lower=dimension.min+width*bin,upper=dimension.min+width*(bin+1);
 // A near-flat truncated Gaussian has the same bin mass as a uniform distribution;
 // subtracting two CDF values near .5 would otherwise lose all floating precision.
 if(dimension.distribution==='uniform'||(dimension.max-dimension.min)/dimension.std<1e-5){if(!dimension.integer)return 1/count;return (Math.ceil(Math.min(dimension.max+1,upper))-Math.ceil(lower))/(dimension.max-dimension.min+1);}
 const a=dimension.integer?Math.ceil(lower)-.5:lower,b=dimension.integer?Math.min(dimension.max,Math.ceil(upper)-1)+.5:upper,rangeA=dimension.min-(dimension.integer?.5:0),rangeB=dimension.max+(dimension.integer?.5:0),mass=(cdf((b-dimension.mean)/dimension.std)-cdf((a-dimension.mean)/dimension.std))/(cdf((rangeB-dimension.mean)/dimension.std)-cdf((rangeA-dimension.mean)/dimension.std));return Math.max(0,Math.min(1,mass));
}
function patchParameters(xml,root,overrides){
 if(!Object.keys(overrides).length)return xml;const nodes=[];function visit(node){nodes.push(node);node.children.forEach(visit);}visit(root);
 const tags=[...xml.matchAll(/<\?[\s\S]*?\?>|<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<(?:(?:"[^"]*"|'[^']*')|[^'">])*>/g)].filter(match=>!/^<[!?/]/.test(match[0]));if(tags.length!==nodes.length)throw Error('无法安全定位根参数');
 const declarations=new Set(children(child(root,'ParameterDeclarations'),'ParameterDeclaration')),patches=[];nodes.forEach((node,index)=>{if(!declarations.has(node)||!Object.hasOwn(overrides,node.attributes.name))return;const tag=tags[index],value=xmlEscape(overrides[node.attributes.name]),matches=[...tag[0].matchAll(/([^\s=<>/]+)\s*=\s*("[^"]*"|'[^']*')/g)].filter(match=>match[1]==='value');if(matches.length!==1)throw Error('根参数 value 属性缺失或重复');const attribute=matches[0],quote=attribute[2][0],start=attribute.index+attribute[0].indexOf(quote)+1,end=attribute.index+attribute[0].length-1;patches.push({start:tag.index+start,end:tag.index+end,value});});let output=xml;for(const patch of patches.sort((a,b)=>b.start-a.start))output=output.slice(0,patch.start)+patch.value+output.slice(patch.end);return output;
}
function materialize(xml,data,dimensions,values,catalogs){
 const parameters={...data.configured};for(const d of dimensions)if(d.source==='parameter')parameters[d.parameterName]=String(values[d.id]);let output=patchParameters(xml,data.info.root,parameters);
 const groups=new Map();for(const [id,key,value] of actionOverrides(dimensions,values)){if(!groups.has(id))groups.set(id,{});groups.get(id)[key]=String(value);}
 for(const [id,fields]of groups){const selection=inspectScenarioActions(output,{catalogs,parameters}).actions.find(action=>action.id===id);output=applyScenarioActionEdit(output,selection,{catalogs,parameters,values:fields}).xml;}
 inspectScenario(output);return {xml:output,parameters};
}
function combinationGroups(dimensions,bins,critical=[]){
 if(!Array.isArray(critical)||critical.length!==0&&critical.length!==3||new Set(critical).size!==critical.length||critical.some(id=>!dimensions.some(d=>d.id===id)))throw Error('关键三维组合需选择三个不同且已启用的参数');
 const groups=[];for(let i=0;i<dimensions.length;i++)for(let j=i+1;j<dimensions.length;j++)groups.push([dimensions[i],dimensions[j]]);
 if(dimensions.length===1)groups.push([dimensions[0]]);
 if(critical.length)groups.push(critical.map(id=>dimensions.find(d=>d.id===id)));
 return groups.map(dims=>({dims,total:dims.reduce((n,d)=>n*binCount(d,bins),1),seen:new Set()}));
}
function coverageReport(dimensions,seen,bins,target,groups){
 const perDimension=dimensions.map(d=>({id:d.id,bins:binCount(d,bins),covered:seen.get(d.id).size,seen:[...seen.get(d.id)].sort((a,b)=>a-b)})),marginalTotal=perDimension.reduce((sum,d)=>sum+d.bins,0),marginalCovered=perDimension.reduce((sum,d)=>sum+d.covered,0);
 if(!groups)return {model:'marginal-bins-v1',bins,target,total:marginalTotal,covered:marginalCovered,ratio:marginalCovered/marginalTotal,perDimension,reached:marginalCovered/marginalTotal+1e-12>=target};
 const combinations=groups.map(g=>({ids:g.dims.map(d=>d.id),shape:g.dims.map(d=>binCount(d,bins)),total:g.total,covered:g.seen.size,ratio:g.seen.size/g.total,reached:g.seen.size/g.total+1e-12>=target})),total=combinations.reduce((n,g)=>n+g.total,0),covered=combinations.reduce((n,g)=>n+g.covered,0);
 return {model:'pairwise-bins-v1',bins,target,total,covered,ratio:covered/total,perDimension,combinations,reached:combinations.every(g=>g.reached),minimumGroupRatio:Math.min(...combinations.map(g=>g.ratio)),denominator:'configured-rectangular-bins',feasibility:'unproven'};
}

/** Apply the same configured-grid denominator to persisted, qualified samples across rounds. */
export function cumulativeGeneralizationCoverage(dimensions,values,{bins=4,target=.8,criticalDimensions=[]}={}){
 if(!Array.isArray(dimensions)||!dimensions.length||dimensions.length>12||!Number.isInteger(bins)||bins<2||bins>12||!Number.isFinite(target)||target<=0||target>1)throw Error('累计覆盖配置无效');
 const groups=combinationGroups(dimensions,bins,criticalDimensions),seen=new Map(dimensions.map(d=>[d.id,new Set()]));
 for(const sample of values){if(!dimensions.every(d=>Number.isFinite(sample[d.id])&&sample[d.id]>=d.min&&sample[d.id]<=d.max))continue;for(const d of dimensions)seen.get(d.id).add(binOf(sample[d.id],d,bins));for(const group of groups)group.seen.add(group.dims.map(d=>binOf(sample[d.id],d,bins)).join('/'));}
 return coverageReport(dimensions,seen,bins,target,groups);
}

/** The first accepted prefix reaching every configured combination coverage target for this exact seed and
 * configuration, not a probabilistic guarantee or a joint-domain sample bound.
 * A fixed attempt budget keeps planning and requested-count generation aligned.
 */
export function recommendNominalSampleCount(xml,options={}){
 const result=generateScenarioVariants(xml,{coverageModel:'pairwise-bins-v1',...options,kind:'nominal',count:Math.min(MAX_GENERALIZATION_ENTRIES,Math.max(1,Math.floor(GENERALIZATION_XML_BYTES/Math.max(1,new TextEncoder().encode(xml).length*2)))),goal:'coverage',attemptLimit:MAX_GENERALIZATION_ATTEMPTS,proposals:undefined,planOnly:true});
 return {model:'seeded-combination-plan-v1',minimum:result.coverage.reached?result.variants.length:null,maxCount:Math.min(MAX_GENERALIZATION_ENTRIES,Math.max(1,Math.floor(GENERALIZATION_XML_BYTES/Math.max(1,new TextEncoder().encode(xml).length*2)))),lowerBound:Math.max(...(result.coverage.combinations??result.coverage.perDimension.map(d=>({total:d.bins}))).map(g=>Math.ceil(g.total*result.coverage.target-1e-12))),coverage:result.coverage,attempted:result.attempted,diagnostics:result.diagnostics};
}

export function generatePlannedNominalVariants(xml,options={}){
 const plan=recommendNominalSampleCount(xml,options);
 if(plan.minimum===null)throw Error('当前配置在预采样预算内未达到覆盖目标，请调整分箱、覆盖率、范围、分布、约束或种子');
 if(!Number.isInteger(options.count)||options.count<plan.minimum)throw Error(`泛化场景数量不得小于推荐的最小样本量 ${plan.minimum}`);
 const result=generateScenarioVariants(xml,{coverageModel:'pairwise-bins-v1',...options,kind:'nominal',goal:'count',attemptLimit:MAX_GENERALIZATION_ATTEMPTS,proposals:undefined});
 return {...result,samplePlan:plan};
}

/** Materialize deterministic, bounded, traceable source XOSC variants. This is sampling, not simulator validation. */
export function generateScenarioVariants(xml,{catalogs=[],parameters={},dimensions:input,kind='nominal',count=20,seed='1',goal='count',coverageBins=5,coverageTarget=1,coverageModel='marginal-bins-v1',criticalDimensions=[],complexity=1,rarity=0,constraints=[],attemptLimit,proposals,planOnly=false}={}){
 if(!['nominal','danger','edge'].includes(kind)||!['count','coverage'].includes(goal))throw Error('泛化类型或目标无效');if(!Number.isInteger(count)||count<1||count>MAX_GENERALIZATION_ENTRIES)throw Error('单次泛化数量超过资源保护边界');if(!Number.isInteger(coverageBins)||coverageBins<2||coverageBins>12||!Number.isFinite(coverageTarget)||coverageTarget<=0||coverageTarget>1)throw Error('覆盖目标需要 2–12 个分箱和 (0,1] 比例');if(String(seed).length>256)throw Error('随机种子过长');
 const data=rootData(xml,parameters),discovery=generalizationDimensions(xml,{catalogs,parameters,segmentIds:Array.isArray(input)?input.slice(0,12).map(d=>d?.id).filter(id=>String(id).startsWith("segment:")):[]}),dimensions=settings(input,discovery.dimensions),ids=new Set(dimensions.map(d=>d.id));
 if(!Number.isInteger(complexity)||complexity<1||complexity>dimensions.length||!Number.isFinite(rarity)||rarity<0||rarity>1)throw Error('边缘复杂度或稀缺性目标无效');
 if(!Array.isArray(constraints)||constraints.length>64)throw Error('组合约束过多或无效');for(const item of constraints)if(!ids.has(item.left)||!['<','<=','>','>=','==','!='].includes(item.op)||(item.right!==undefined?!ids.has(item.right):!finite(item.value)))throw Error('组合约束需要已选择维度和有限比较值');
 if(!['marginal-bins-v1','pairwise-bins-v1'].includes(coverageModel))throw Error('覆盖模型无效');const jointGroups=coverageModel==='pairwise-bins-v1'?combinationGroups(dimensions,coverageBins,criticalDimensions):null;
 const limit=attemptLimit??Math.min(MAX_GENERALIZATION_ATTEMPTS,Math.max(512,count*64));if(!Number.isInteger(limit)||limit<1||limit>MAX_GENERALIZATION_ATTEMPTS)throw Error('采样尝试上限超过资源保护边界');if(proposals!==undefined&&(!Array.isArray(proposals)||proposals.length>MAX_GENERALIZATION_ATTEMPTS))throw Error('显式候选需要有界数值列表');const initialCheck=declarationCheck(data,data.configured);if(initialCheck)throw Error('当前配置不满足'+initialCheck);
 const textBudget=64*1024*1024,random=randomGenerator(seed),variants=[],signatures=new Set(),seen=new Map(dimensions.map(d=>[d.id,new Set()])),rejections={duplicate:0,combination:0,sourceConstraint:0,trajectory:0,distribution:0,boundary:0,rarity:0},diagnostics=[...discovery.diagnostics],eligibleBoundaries=dimensions.filter(d=>boundaryValues(d).length),boundaryUnsupported=kind==='edge'&&eligibleBoundaries.length<complexity,boundaryImpossible=proposals!==undefined&&boundaryUnsupported;let attempted=0,outputBytes=0,budgetReached=false,coverage=coverageReport(dimensions,seen,coverageBins,coverageTarget,jointGroups);
 if(boundaryUnsupported)diagnostics.push('配置分布的有效支持不足以满足边界组合维度数；不会伪造经验分布中不存在的端点。');
 while(!boundaryImpossible&&variants.length<count&&attempted<limit&&(proposals===undefined||attempted<proposals.length)){if(!planOnly&&variants.length&&outputBytes+xml.length*2>textBudget){budgetReached=true;break;}attempted++;let values={};
  if(proposals!==undefined){const proposal=proposals[attempted-1];if(!proposal||typeof proposal!=='object'||Array.isArray(proposal)||Object.keys(proposal).length!==dimensions.length||Object.keys(proposal).some(id=>!ids.has(id))){rejections.distribution++;continue;}values={...proposal};}
  else{for(const d of dimensions){const sampled=sample(d,random);values[d.id]=d.min===d.max?d.min:Math.max(d.min,Math.min(d.max,clean(sampled)));}if(kind==='edge'){const choices=eligibleBoundaries.map(d=>({d,order:random()})).sort((a,b)=>a.order-b.order);for(const {d}of choices.slice(0,complexity)){const ends=boundaryValues(d);values[d.id]=ends[Math.floor(random()*ends.length)];}}}
  if(!dimensions.every(d=>Number.isFinite(values[d.id])&&values[d.id]>=d.min&&values[d.id]<=d.max)){rejections.distribution++;continue;}
  for(const d of dimensions)values[d.id]=quantizeGeneralizationValue(values[d.id],d);
  if(!dimensions.every(d=>onSamplingGrid(values[d.id],d)&&(d.distribution!=='empirical'||d.values.some(item=>item.value===values[d.id])))){rejections.distribution++;continue;}
  if(!dimensions.every(d=>Number.isFinite(values[d.id])&&values[d.id]>=d.min&&values[d.id]<=d.max&&(!d.integer||Number.isSafeInteger(values[d.id]))&&(d.distribution!=='empirical'||d.values.some(item=>item.value===values[d.id])))){rejections.distribution++;continue;}
  if(proposals!==undefined&&kind==='edge'&&dimensions.filter(d=>d.min!==d.max&&(values[d.id]===d.min||values[d.id]===d.max)).length<complexity){rejections.boundary++;continue;}
  if(!constraints.every(item=>compare(values[item.left],item.op,item.right!==undefined?values[item.right]:Number(item.value)))){rejections.combination++;continue;}
  const parametersCandidate={...data.configured};for(const d of dimensions)if(d.source==='parameter')parametersCandidate[d.parameterName]=values[d.id];if(declarationCheck(data,parametersCandidate)){rejections.sourceConstraint++;continue;}
  try{validateScenarioTrajectories(data.info.root,{parameters:parametersCandidate,fields:Object.fromEntries(actionOverrides(dimensions,values).map(([,key,value])=>[key,value])),checkSegmentMotion:dimensions.some(d=>d.segmentFields)});}catch(error){rejections.trajectory++;if(!diagnostics.includes(error.message))diagnostics.push(error.message);continue;}
  const signature=JSON.stringify(dimensions.map(d=>values[d.id]));if(signatures.has(signature)){rejections.duplicate++;continue;}
  const mass=dimensions.reduce((product,d)=>product*binMass(values[d.id],d,coverageBins),1),rarityEstimate={score:Math.max(0,Math.min(1,1-mass)),binMass:mass,bins:coverageBins,assumption:'独立参数分箱概率质量估计，不是真实事故概率或真实交通发生率'};
  if(kind==='edge'&&rarityEstimate.score+1e-12<rarity){rejections.rarity++;continue;}
  const configured=planOnly?{xml:'',parameters:parametersCandidate}:materialize(xml,data,dimensions,values,catalogs);if(variants.length&&outputBytes+configured.xml.length*2>textBudget){budgetReached=true;break;}outputBytes+=configured.xml.length*2;const identity=planOnly?signature:xml+'\0'+JSON.stringify(configured.parameters)+'\0'+kind+'\0'+String(seed)+'\0'+signature,id='gen-'+hash(identity)+hash(identity,2246822519),index=variants.length+1;
  variants.push(planOnly?{id,values}:{id,label:({nominal:'标称',danger:'危险候选',edge:'边缘'})[kind]+' '+String(index).padStart(3,'0'),kind,...configured,values,status:'generated',provenance:{model:'parameter-sampling-v1',seed:String(seed),index,distributions:dimensions.map(d=>({id:d.id,min:d.min,max:d.max,distribution:d.distribution,...(d.step!==undefined?{step:d.step}:{}),...(d.distribution==='gaussian'?{mean:d.mean,std:d.std}:{}),...(d.distribution==='empirical'?{values:d.values}:{})})),complexity:kind==='edge'?dimensions.filter(d=>d.min!==d.max&&(values[d.id]===d.min||values[d.id]===d.max)).length:0,rarityEstimate,sourceFingerprint:hash(xml)+hash(xml,2246822519),validation:'参数类型、显式取值约束及用户组合约束通过；未验证道路、触发可达性、动力学或真实博弈'}});
  signatures.add(signature);for(const d of dimensions)seen.get(d.id).add(binOf(values[d.id],d,coverageBins));if(jointGroups)for(const group of jointGroups)group.seen.add(group.dims.map(d=>binOf(values[d.id],d,coverageBins)).join('/'));coverage=coverageReport(dimensions,seen,coverageBins,coverageTarget,jointGroups);if(goal==='coverage'&&coverage.reached)break;
 }
 if(jointGroups)diagnostics.push('覆盖率统计所有两两分箱组合及选定的关键三维组合，每组均须达标；分母是配置矩形网格，未命中格不等于不可行，也不代表完整高维组合或真实交通风险覆盖。');else if(goal==='coverage')diagnostics.push('覆盖率仅指已选参数各自范围的边际分箱覆盖，不代表所有参数组合、行为或交通风险覆盖。');
 if(kind==='danger')diagnostics.push('本阶段只生成危险候选参数；危险等级必须由后续运动学制动模型评估，未评估项不能称为事故场景。');
 if(kind==='edge')diagnostics.push('边缘样本强制部分维度取范围端点；稀缺性依据假设独立分布的分箱质量，不能证明真实驾驶博弈或交通发生率。');
 if(budgetReached)diagnostics.push('达到单次已生成 XML 文本 64 MiB 内存预算，保留已生成结果；请缩小批次数量或源场景。');
 if((goal==='count'&&variants.length<count)||(goal==='coverage'&&!coverage.reached))diagnostics.push(`采样未达到目标：已生成 ${variants.length}/${count}，${jointGroups?'组合':'边际'}覆盖 ${(coverage.ratio*100).toFixed(1)}%；保留不足和拒绝统计。`);
 return {variants,coverage,attempted,rejected:Object.values(rejections).reduce((a,b)=>a+b,0),rejections,diagnostics};
}

export {binOf as generalizationBin,combinationGroups as generalizationCombinationGroups};
