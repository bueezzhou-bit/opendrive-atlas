import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const source='D:/Atlas-runtime/scenario-remediation-20261128-unexecuted',root='D:/Atlas-runtime/scenario-remediation-20261128-precision',ids=['2a34255c-572d-4ad7-88ea-43e7e94065a9','d76d1d9c-db79-4901-96b1-c6a4d382f6d7'],old=JSON.parse(await readFile(source+'/reexecution.json','utf8')),results=old.results.filter(r=>ids.includes(r.id)).map(r=>({...r,assessmentTimeTolerance:.00001,assessmentRefinement:{originalTimeTolerance:.001,timeTolerance:.00001,reason:'Refine continuous collision interval subdivision only; physical parameters and trajectory unchanged'}}));
await mkdir(root+'/reexecuted',{recursive:true});
for(const r of results)for(const suffix of ['','-source']){const file=createHash('sha256').update(r.id).digest('hex')+suffix+'.json.gz';await copyFile(source+'/reexecuted/'+file,root+'/reexecuted/'+file);}
await writeFile(root+'/reexecution.json',JSON.stringify({results}));for(const file of ['factor-reexecution.json','headway-reexecution.json'])await writeFile(root+'/'+file,JSON.stringify({results:[]}));
