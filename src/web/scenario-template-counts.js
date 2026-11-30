import {countCachedScenarioAssets,listScenarioAssets} from './scenario-asset-storage.js';
import {summarizeScenarioAssets} from '/domain/scenario-asset-summary.js';
import {flushLocalDatabase} from './local-database.js';
let migration;
export async function readTemplateCounts(){const response=await fetch('/api/storage/template-counts');if(response.status===404){const rows=await listScenarioAssets(undefined,{compact:'counts'});return {groups:summarizeScenarioAssets([],rows).groups,pending:false,compatibility:true};}if(!response.ok)throw Error('模板数量汇总暂不可用，未将未知数量显示为0');const data=await response.json(),cached=await countCachedScenarioAssets();return {...data,pending:cached>data.assetRecords};}
export function migrateCachedScenarioCounts(){return migration??=flushLocalDatabase().finally(()=>{migration=null;});}
