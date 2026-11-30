import {readFile,writeFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import path from 'node:path';
import framework from '../src/domain/data/functional-framework.json' with {type:'json'};
import {parseXml,child,children,descendants} from '../src/domain/xml-lite.js';
import {reviewFunctionalReference} from '../src/domain/functional-template-review.js';
const folder=process.argv[2],output=process.argv[3];if(!folder||!output)throw Error('Pass package directory and audit output');
const hash=v=>createHash('sha256').update(v).digest('hex'),index=JSON.parse(await readFile(path.join(folder,'index.json'),'utf8'));
const report={scope:'scenario-input-and-authored-reference-motion',passed:false,completeCoverage:false,catalogueVersion:framework.version,unitCount:framework.units.length,suggestedCapabilities:framework.units.reduce((n,u)=>n+u.capabilities.length,0),cases:[],units:[],limitations:['Suggested capabilities are design references, not minimum requirements.','Unit presence, scenario-input coverage and SUT capability verification are separate.','A deterministic reference replay is not a closed-loop SUT or dynamics validation.']};
for(const e of index.entries){
 const dir=path.join(folder,e.standardCaseId),[xml,mapXml,planText,replay,nativeText]=await Promise.all(['scene.xosc','map.xodr','execution-plan.json','replay.bin','native-validation.json'].map(n=>readFile(path.join(dir,n))));
 const root=parseXml(xml.toString()),map=parseXml(mapXml.toString()),plan=JSON.parse(planText),native=JSON.parse(nativeText),run=JSON.parse(gunzipSync(replay)),checks=reviewFunctionalReference({run,plan});
 const check=(name,pass,detail='')=>checks.push({name,pass:Boolean(pass),detail});
 check('exact-executed-inputs',native.evidenceInputs.sceneSha256===hash(xml)&&native.evidenceInputs.mapSha256===hash(mapXml)&&native.evidenceInputs.planSha256===hash(planText));
 check('native-replay-retained',native.passed&&native.replaySha256===hash(JSON.stringify(run)));
 const sun=descendants(root,'Sun')[0],fog=descendants(root,'Fog')[0],env=plan.environments[0],c=plan.matrixCase;
 check('environment-input-matches-description',Number(fog.attributes.visualRange)===env.visibility&&(!env.night||Number(sun.attributes.illuminance)===0&&Number(sun.attributes.elevation)<0));
 if(['高速公路通行','城市快速路通行'].includes(c.group))check('declared-divided-road-environment',children(map,'road').some(r=>child(r,'type')?.attributes.type===(c.group==='高速公路通行'?'motorway':'town'))&&descendants(map,'lane').some(l=>l.attributes.type==='median'));
 if(c.mode.startsWith('gate-'))check('gate-and-signal-present',run.entities.some(a=>a.name==='GateArm')&&plan.controls.length>0);
 if(c.unit===43)check('charging-facility-present',run.entities.some(a=>a.name==='ChargingPedestal'));
 if(c.unit===36&&c.state?.changed==='visibility')check('low-visibility-warning-has-fog-input',env.visibility<=60);
 if(c.unit===37&&c.state?.changed==='lowBeam')check('low-light-case-has-night-input',env.night);
 const result={id:e.standardCaseId,title:e.title,unitId:e.functional.primaryUnitId,mode:c.mode,contexts:e.functionalRelations.contextFamilies,passed:checks.every(c=>c.pass),checks,sceneSha256:hash(xml),mapSha256:hash(mapXml),planSha256:hash(planText),replaySha256:native.replaySha256,reviewModuleSha256:hash(await readFile(new URL('../src/domain/functional-template-review.js',import.meta.url)))};
 report.cases.push(result);if(process.argv.includes('--record'))await writeFile(path.join(dir,'semantic-review.json'),JSON.stringify(result,null,2));
}
for(const u of framework.units){const rows=report.cases.filter(c=>c.unitId===u.id);report.units.push({id:u.id,name:u.name,category:u.category,templates:rows.map(c=>c.id),contexts:[...new Set(rows.flatMap(c=>c.contexts))],allReferenceChecksPassed:rows.length>0&&rows.every(c=>c.passed),capabilityChecklist:u.capabilities.map(c=>({...c,status:'requires-explicit-scenario-input-mapping',sutVerified:false})),completeCoverage:false});}
report.unitsWithTemplates=report.units.filter(u=>u.templates.length).length;report.passed=report.cases.length===131&&report.cases.every(c=>c.passed);
await writeFile(output,JSON.stringify(report,null,2));console.log(JSON.stringify({cases:report.cases.length,passed:report.cases.filter(c=>c.passed).length,failures:report.cases.filter(c=>!c.passed).map(c=>({id:c.id,checks:c.checks.filter(k=>!k.pass)})),unitsWithTemplates:report.unitsWithTemplates,suggestedCapabilities:report.suggestedCapabilities,completeCoverage:false}));
if(!report.passed)process.exitCode=1;
