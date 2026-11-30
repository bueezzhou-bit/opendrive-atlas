import {readFile,writeFile,copyFile,stat} from 'node:fs/promises';
import {gunzipSync,gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {parseXml,child,children} from '../src/domain/xml-lite.js';
import {signalProgramColor} from '../src/domain/scenario-signals.js';
import {inspectScenario} from '../src/domain/scenario-import.js';
import {assertRuleEvidence} from './rule-native-evidence.mjs';
const staged=process.argv[2],visualFile=process.argv[3];if(!staged)throw Error('Pass staging folder and optionally a completed browser report');
const base=new URL('../src/web/assets/scenario-library/road-rules/',import.meta.url),hash=b=>createHash('sha256').update(b).digest('hex');
const read=async file=>JSON.parse(await readFile(file,'utf8'));
const index=await read(new URL('index.json',base)),specifications=await read(new URL('specifications.json',base));
const manifest=await read(staged+'/manifest.json');if(![34,77].includes(manifest.length)||new Set(manifest.map(i=>i.id)).size!==manifest.length||manifest.some(i=>!index.entries.some(e=>e.ruleItemId===i.id)))throw Error('Incomplete repair set');
const visuals=visualFile?await read(visualFile):null;
if(visuals&&(!visuals.passed||visuals.items.length!==manifest.length||visuals.items.some(i=>!i.passed)))throw Error('Incomplete visual verification');
// Validate all artifacts before changing any packaged file.
const packages=[];
for(const item of manifest){
 const folder=staged+'/'+item.id,plan=await read(folder+'/execution-plan.json'),validation=await read(folder+'/execution-validation.json');
 if(manifest.length===77&&(plan.batch!=='remaining-77'||index.entries.find(e=>e.ruleItemId===item.id).executionValidated&&index.entries.find(e=>e.ruleItemId===item.id).repairBatch!=='remaining-77'))throw Error('Refusing to overwrite an earlier accepted package');
 const scene=await readFile(folder+'/scene.xosc'),map=await readFile(folder+'/map.xodr'),run=JSON.parse(gunzipSync(await readFile(folder+'/replay.bin')));
 if(!validation.passed||!run.ended||hash(scene)!==plan.sceneSha256||hash(map)!==plan.mapSha256)throw Error('Unverified package '+item.id);
 assertRuleEvidence({scene,map,planBytes:await readFile(folder+'/execution-plan.json'),run,validation});
 const visual=visuals?.items.find(i=>i.id===item.id);
 if(visual&&(visual.sceneSha256!==plan.sceneSha256||visual.mapSha256!==plan.mapSha256))throw Error('Stale visual proof '+item.id);
 if(visual){if(visual.screenshots.length<3)throw Error('Incomplete visual moments');for(const file of visual.screenshots)if(!(await stat(file)).size)throw Error('Missing screenshot');}
 packages.push({item,folder,plan,validation,run,visual});
}
for(const {item,folder,plan,validation,run,visual}of packages){
 const entry=index.entries.find(e=>e.ruleItemId===item.id),spec=await read(new URL(item.id+'/specification.json',base));
 run.source.ruleInputs??=inspectScenario(await readFile(folder+'/scene.xosc','utf8')).ruleInputs;
 const inputEnvironments=plan.environments.map(e=>({...e,appliedTime:e.time===0?0:run.executionEvidence.elements.find(a=>a.kind===7&&a.name.startsWith('Environment-'+e.id)&&a.completed)?.time??e.time}));
 run.rulePresentation={id:item.id,scope:plan.scope,selectedCase:plan.selectedCase,facilities:plan.facilities,environments:inputEnvironments,controls:plan.controls,localStates:plan.localStates,limitations:plan.limitations};
 const first=run.frames[0],preview={shapes:[],signals:run.sourceSignals.map(head=>({...head,...signalProgramColor(run.signalProgram,head.id,first.signals?.[head.id])})),initialFrame:first,
  points:first.states.map(s=>({name:s.name,point:s.position,heading:s.heading,lights:s.lights})),
  tracks:run.entities.map(e=>({name:e.name,points:run.frames.flatMap(f=>f.states.filter(s=>s.name===e.name&&s.visible!==false).map(s=>s.position))})),rulePresentation:run.rulePresentation,label:'已修复参考子场景 · '+item.id};
 await writeFile(folder+'/preview.json',JSON.stringify(preview));await writeFile(folder+'/replay.bin',gzipSync(JSON.stringify(run)));
 for(const name of ['map.xodr','scene.xosc','RuleActors.xosc','preview.json','replay.bin','map-preview.json','execution-plan.json','execution-validation.json'])await copyFile(folder+'/'+name,new URL(item.id+'/'+name,base));
 const reviewedControls=plan.controls.map(c=>{const actors=run.entities.filter(e=>run.frames.some(f=>f.states.some(s=>s.name===e.name&&s.sourceRoadId===c.roadId&&s.sourceLaneId===c.laneId))).map(e=>e.name),actor=c.actor??(actors.includes('Ego')?'Ego':actors.length===1?actors[0]:null);if(!actor)throw Error('Unresolved controlled approach actor '+item.id+':'+c.signalId);return {...c,actor};});
 const review={version:1,id:item.id,sceneSha256:plan.sceneSha256,mapSha256:plan.mapSha256,scope:plan.scope,batch:plan.batch??'initial-34',pendingConfirmations:plan.pendingConfirmations??[],
  acceptance:visual?(plan.semanticPending?'native-visual-validated-pending-semantics':'selected-case-validated'):'native-validated-awaiting-visual',semanticPending:Boolean(plan.semanticPending),native:validation,ruleInputs:run.source.ruleInputs,controls:reviewedControls,
  visual:visual??null,selectedCase:plan.selectedCase??entry.title,assumptions:plan.assumptions,limitations:plan.limitations,
  thresholdPending:validation.thresholdPending,interfaceUnverified:Boolean(plan.interfaceUnverified)||[3,27,94,95].includes(Number(item.id.slice(3))),
  decisions:{localInterfaceScope:'用户确认采用本地状态与事件，真实接口分开验收',engineeringThresholds:'用户确认先用工程示例，装备阈值继续待确认'},verifiedOn:'2026-11-12'};
 await writeFile(new URL(item.id+'/repair-review.json',base),JSON.stringify(review,null,2)+'\n');
 const match={...plan.source,id:item.id,reason:plan.selectedCase??entry.environment,mapSha256:plan.mapSha256,sceneSha256:plan.sceneSha256,
  roadIds:plan.routeRoadIds,laneIds:plan.routeLaneIds,native:{ended:run.ended,duration:run.duration,frames:run.frames.length},matchedAt:'2026-11-12',augmentation:'execution-plan.json'};
 await writeFile(new URL(item.id+'/map-source.json',base),JSON.stringify(match,null,2)+'\n');
 Object.assign(entry,{mapMatch:match,mapPreview:'road-rules/'+item.id+'/map-preview.json',executionReview:'road-rules/'+item.id+'/repair-review.json',
  repairBatch:plan.batch??'initial-34',semanticPending:Boolean(plan.semanticPending),nativeExecutionValidated:Boolean(visual),executionValidated:Boolean(visual)&&!plan.semanticPending,libraryStatus:plan.semanticPending?'reference-pending':visual?'reference-validated':'draft',importable:Boolean(visual)&&!plan.semanticPending,validation:visual?(plan.semanticPending?'执行与可视化通过，测试项口径待确认':'所选参考子情况执行与可视化核对通过；不代表被测系统符合性通过'):'原生断言通过，等待可视化核对',
  description:(plan.selectedCase??entry.title)+'。'+(plan.thresholdPending?'存在待确认条件，见详情。':'')+'已补齐参考运行条件。',
  actors:run.entities.map(e=>({name:e.name,type:e.category})),parameters:children(child(parseXml(await readFile(folder+'/scene.xosc','utf8')),'ParameterDeclarations'),'ParameterDeclaration').length});
 const roadTags=[plan.source.sourceName];if(plan.railCrossing)roadTags.push('铁路平交道口');if(item.id==='RR-063')roadTags.push('窄桥');
 const environmentTags=[];if(plan.environments.some(e=>e.night))environmentTags.push('夜间');if(plan.environments.some(e=>e.fog))environmentTags.push('雾天');if(plan.environments.some(e=>e.snow))environmentTags.push('冰雪路面');
 const categoryNames={car:'轿车',truck:'货车',bicycle:'自行车',pedestrian:'行人',bus:'客车',van:'厢式车'};
 const participants=run.entities.map(e=>(e.name==='Ego'?'主车':'目标 '+e.name)+'：'+(categoryNames[e.category]??e.category));
 const target=run.entities.filter(e=>e.name!=='Ego').map(e=>e.name+'：'+(run.frames.some(f=>f.states.some(s=>s.name===e.name&&Math.abs(s.speed)>.05))?'沿参考轨迹运动':'保持静止'));
 entry.facets={...entry.facets,road:roadTags,participants,ego:[review.selectedCase],target:target.length?target:['无其他动态参与者'],other:[...environmentTags,...(review.interfaceUnverified?['本地状态轨道','真实接口未验证']:[]),...(plan.thresholdPending?['工程示例阈值']:[])]};
 entry.tags=[...new Set([...entry.tags,...Object.values(entry.facets).flat()])];
 entry.issues=[spec.explanation,...plan.limitations,...plan.assumptions,...(plan.pendingConfirmations??[])];
 const nativePaths=Object.fromEntries(run.entities.map(e=>[e.name,run.frames.filter((f,i)=>i%20===0||i===run.frames.length-1).flatMap(f=>f.states.filter(s=>s.name===e.name).map(s=>[f.time,s.position[0],-s.position[2]]))]));
 Object.assign(spec,{originalReferencePaths:spec.originalReferencePaths??spec.referencePaths,referencePaths:nativePaths,referencePathsModel:'native-xy-samples-v1',mapMatch:match,executionReview:'repair-review.json',selectedCase:review.selectedCase,executionAssumptions:plan.assumptions});
 await writeFile(new URL(item.id+'/specification.json',base),JSON.stringify(spec,null,2)+'\n');
 const master=specifications.find(s=>s.id===item.id);Object.assign(master,{originalReferencePaths:master.originalReferencePaths??master.referencePaths,referencePaths:nativePaths,referencePathsModel:'native-xy-samples-v1',selectedCase:review.selectedCase,executionReview:'road-rules/'+item.id+'/repair-review.json'});
}
await writeFile(new URL('index.json',base),JSON.stringify(index,null,2)+'\n');await writeFile(new URL('specifications.json',base),JSON.stringify(specifications,null,2)+'\n');
console.log((visuals?'Accepted ':'Published ')+manifest.length+(visuals?' selected reference subcases':' candidates for browser review'));
