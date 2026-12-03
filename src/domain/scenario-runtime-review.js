export function matchingRuntimeReview(document,asset){
 const motion=asset?.recovery?.motionReview??asset?.entry?.motionReview;
 if(motion?.archiveVersion===asset?.archiveVersion&&motion?.passed===false)return {archiveVersion:asset.archiveVersion,status:'quarantined-kinematics',reason:motion.reason,replacementId:motion.replacementIds?.[0]??null};
 if(document?.schema_version!=='atlas-runtime-review-1.0')return null;
 const review=document.records?.[asset.id];return review&&typeof asset.archiveVersion==='string'&&review.archiveVersion===asset.archiveVersion?review:null;
}
