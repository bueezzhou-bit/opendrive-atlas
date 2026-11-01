import {readLibraryInventory} from './scenario-library-data.js';
import {readTemplateAnalysis,describeTemplateArchive} from './scenario-asset-storage.js';
import {createLatestRefresh} from './latest-refresh.js';
export function connectArchivedResults({onSnapshot,onUpdate,onError,onCatalog=()=>{},templateId}={}){
 let disposed=false,query={},controller=null,catalogController=null,catalogPending=null,catalogDirty=true,catalogVersion=0;
 const channel=new BroadcastChannel('atlas-scenario-assets'),libraryChannel=new BroadcastChannel('atlas-scenario-library');
 channel.onmessage=({data})=>{if(!disposed&&data?.templateId===templateId){catalogDirty=true;catalogVersion++;onUpdate?.();}};libraryChannel.onmessage=()=>{if(!disposed)onUpdate?.();};
 async function catalog(){
  if(!catalogDirty||catalogPending)return catalogPending;const ownVersion=catalogVersion;catalogController=new AbortController();
  catalogPending=describeTemplateArchive(templateId,{signal:catalogController.signal}).then(value=>{if(!disposed){catalogDirty=ownVersion!==catalogVersion;onCatalog(value);}}).catch(error=>{if(!disposed&&error.name!=='AbortError')onCatalog({error:error.message});}).finally(()=>{catalogPending=null;});return catalogPending;
 }
 const coordinator=createLatestRefresh({
  load:async scope=>{const [value,{entries,management}]=await Promise.all([readTemplateAnalysis(templateId,scope.query,{signal:scope.signal}),readLibraryInventory()]);const template=entries.find(t=>t.id===templateId);if(template)value.title=template.title+(Object.hasOwn(management.deletedTemplates,templateId)?'（已删除）':'');return value;},
  apply:value=>{if(!disposed)onSnapshot(value);},onError:error=>{if(!disposed&&error.name!=='AbortError')onError(error);}
 });
 function refresh(nextQuery){if(disposed)return Promise.reject(Error('看板已关闭'));if(nextQuery!==undefined)query={...nextQuery};controller?.abort();controller=new AbortController();catalog();return coordinator.request({query:{...query},signal:controller.signal});}
 queueMicrotask(()=>refresh().catch(()=>{}));return {refresh,dispose(){disposed=true;controller?.abort();catalogController?.abort();coordinator.dispose();channel.close();libraryChannel.close();}};
}
