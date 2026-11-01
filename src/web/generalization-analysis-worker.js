import {createGeneralizationAnalysisSession} from '/domain/scenario-generalization-analysis.js';
let session=null;
self.onmessage=({data})=>{
 try{
  if(data.type==='load'){
   const next=createGeneralizationAnalysisSession(data.snapshot);session=next;
   self.postMessage({id:data.id,type:'loaded',stats:session.inspect()});return;
  }
  if(data.type!=='analyze'||!session)throw Error('请先载入有效分析快照。');
  const {entries,cohortEntries,...report}=session.analyze(data.options);
  // The page already owns the frozen entries; do not clone their risk trees on every filter.
  self.postMessage({id:data.id,type:'result',report:{...report,entryIds:entries.map(e=>e.id),cohortIds:cohortEntries.map(e=>e.id)},stats:session.inspect()});
 }catch(error){self.postMessage({id:data?.id,type:'error',message:error.message});}
};
