import {readFile,writeFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {evaluateScenarioRisk} from '../src/domain/scenario-risk.js';
const root='D:/Atlas-runtime/scenario-remediation-20261128-unexecuted',db=new DatabaseSync('D:/OpenDRIVE-Atlas/data/atlas.sqlite',{readOnly:true}),results=[];
for(const id of ['2a34255c-572d-4ad7-88ea-43e7e94065a9','d76d1d9c-db79-4901-96b1-c6a4d382f6d7']){const file=createHash('sha256').update(id).digest('hex'),run=JSON.parse(gunzipSync(await readFile(root+'/reexecuted/'+file+'.json.gz'))),asset=JSON.parse(db.prepare("SELECT payload FROM library_records WHERE bucket='assets' AND id=?").get(id).payload),risk=evaluateScenarioRisk(run,{...asset.entry.riskOptions,timeTolerance:.00001});results.push({id,parameters:asset.entry.parameters,risk});}
db.close();await writeFile(root+'/unclassified-details.json',JSON.stringify(results,null,2));console.log(JSON.stringify(results.map(r=>({id:r.id,risk:r.risk}))));
