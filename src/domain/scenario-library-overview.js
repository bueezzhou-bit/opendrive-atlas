import {archiveNeedsWork} from './scenario-archive-recovery.js';

export const libraryOverviewSettings=['categories','hiddenCategories','deletedTemplates','metadata','timeline-observations-v1'];
export function librarySyncStampValue(bucket,id,value){
 return bucket==='settings'&&id==='timeline-observations-v1'&&value?{...value,templateDates:[...(value.templateDates??[])],assetDates:[...(value.assetDates??[])]}:value;
}
const scalar=value=>value?.$atlas==='undefined'?undefined:value;
export function compactLibraryAsset(row){
 const {id,label,templateId,templateTitle,kind,createdAt,archiveVersion,deletedAt,functional,recovery}=row,entry=row.entry??{},analysis=row.analysisRow??{};
 return {id,label,templateId,templateTitle,kind,createdAt,archiveVersion,deletedAt,functional:functional??entry.functional,recovery,
  status:scalar(row.status)??scalar(entry.status),adaptationStatus:scalar(row.adaptationStatus)??scalar(entry.adaptationStatus),sourceStale:Boolean(scalar(row.sourceStale)||scalar(entry.sourceStale)),isSource:Boolean(scalar(row.isSource)||scalar(entry.isSource)),
  analysisRow:{batchId:analysis.batchId,values:analysis.values??{},dimensions:(Array.isArray(analysis.dimensions)?analysis.dimensions:[]).map(({sourceEvidence,evidence,...dimension})=>dimension)},needsRecovery:row.needsRecovery??archiveNeedsWork({...row,entry:undefined})};
}
/** Keep browser edits and deletion markers; a clean cached row must not hide newer server data. */
export function preferLocalOverview(local,localStamp,previous,remote){
 if(local===undefined)return false;
 if(scalar(remote?.value?.deletedAt))return false;
 if(local.deletedAt)return true;
 if(!remote)return true;
 if(localStamp===remote.stamp)return false;
 return localStamp!==previous?.stamp;
}
