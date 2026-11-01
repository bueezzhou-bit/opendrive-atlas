import {inspectScenarioStorage} from './scenario-storage-maintenance.js';
self.onmessage=async({data})=>{try{
 if(!['inspect','reclaim'].includes(data?.action))throw Error('空间管理操作无效');
 const result=await inspectScenarioStorage({reclaimIds:data.action==='reclaim'?data.ids:null,onProgress:progress=>self.postMessage({type:'progress',...progress})});
 self.postMessage({type:'result',result});
}catch(error){self.postMessage({type:'error',message:error.message});}};
