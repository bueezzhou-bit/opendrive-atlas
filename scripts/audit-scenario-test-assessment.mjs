import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {createWriteStream} from 'node:fs';
import {mkdir,writeFile} from 'node:fs/promises';
import {once} from 'node:events';
import {assessScenarioTraits,proposeTestAllocation,TEST_ASSESSMENT_POLICY} from '../src/domain/scenario-test-assessment.js';
const root='output/scenario-test-assessment-20261124';await mkdir(root,{recursive:true});
const db=new DatabaseSync('D:/OpenDRIVE-Atlas/data/atlas.sqlite',{readOnly:true}),parse=v=>v?JSON.parse(v):null;
const state=()=>{const result={};for(const table of ['library_records','project_versions']){const h=createHash('sha256');let count=0;for(const row of db.prepare('SELECT * FROM '+table+' ORDER BY rowid').iterate()){h.update(JSON.stringify(row));count++;}result[table]={count,sha256:h.digest('hex')};}return result;};
const before=state(),stream=createWriteStream(root+'/draft-assessments.jsonl',{flags:'wx'}),summary={policyVersion:TEST_ASSESSMENT_POLICY,mode:'read_only_draft',approvalStatus:'awaiting_user_confirmation',total:0,active:0,deleted:0,traits:{},proposedKinds:{},recommendations:{},errors:[]};for(const k of ['representativeness','danger','edge'])summary.traits[k]={scored:0,unknown:0,particularlyHigh:0};
try{
 for(const row of db.prepare(`SELECT id,version,stamp,json_extract(payload,'$.templateId') templateId,json_extract(payload,'$.kind') kind,json_extract(payload,'$.deletedAt') deletedAt,json_extract(payload,'$.entry.risk') risk,json_extract(payload,'$.entry.provenance') provenance,json_extract(payload,'$.entry.values') sampleValues FROM library_records WHERE bucket='assets' ORDER BY rowid`).iterate()){
  try{const provenance=parse(row.provenance),input={risk:parse(row.risk),dimensions:provenance?.distributions??[],values:parse(row.sampleValues)??{}},assessment=assessScenarioTraits(input),allocation=proposeTestAllocation();summary.total++;summary[row.deletedAt?'deleted':'active']++;
   for(const [key,value]of Object.entries(assessment.traits)){summary.traits[key][value.score===null?'unknown':'scored']++;if(value.score!==null&&value.score>=80)summary.traits[key].particularlyHigh++;}
   for(const kind of assessment.proposedKinds)summary.proposedKinds[kind]=(summary.proposedKinds[kind]??0)+1;summary.recommendations[allocation.recommendation]=(summary.recommendations[allocation.recommendation]??0)+1;
   const output={id:row.id,templateId:row.templateId,archiveRecordVersion:row.version,stamp:row.stamp,deleted:Boolean(row.deletedAt),existingKind:row.kind,inputSha256:createHash('sha256').update(JSON.stringify(input)).digest('hex'),assessment,allocation,productionLabelsWritten:false};
   if(!stream.write(JSON.stringify(output)+'\n'))await once(stream,'drain');
  }catch(error){summary.errors.push({id:row.id,error:error.message});}
  if(summary.total%1000===0)console.log(JSON.stringify({assessed:summary.total,errors:summary.errors.length}));
 }
 stream.end();await once(stream,'finish');summary.before=before;summary.after=state();summary.existingDataUnchanged=JSON.stringify(summary.before)===JSON.stringify(summary.after);summary.passed=summary.errors.length===0&&summary.existingDataUnchanged;await writeFile(root+'/summary.json',JSON.stringify(summary,null,2));console.log(JSON.stringify(summary));if(!summary.passed)process.exitCode=1;
}finally{db.close();if(!stream.writableFinished)stream.destroy();}
