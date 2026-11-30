export function matchingRuntimeReview(document,asset){
 if(document?.schema_version!=='atlas-runtime-review-1.0')return null;
 const review=document.records?.[asset.id];return review&&typeof asset.archiveVersion==='string'&&review.archiveVersion===asset.archiveVersion?review:null;
}
