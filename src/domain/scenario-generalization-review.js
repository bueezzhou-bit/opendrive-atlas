const textStamps=new WeakMap();
const sameRevision=(a,b)=>a&&b&&['source','map','route'].every(key=>a[key]===b[key]);
function stamp(text){let hash=2166136261;for(let i=0;i<(text?.length??0);i++)hash=Math.imul(hash^text.charCodeAt(i),16777619);return `${text?.length??0}:${hash>>>0}`;}
function evidence(entry){
 // XML is immutable in the editor. Cache its audit checksum so list rendering
 // does not repeatedly traverse the retained scenario text. This is not a signature.
 let cached=textStamps.get(entry);const xml=entry.configuredXml??entry.xml,adapted=entry.adaptedXml;
 if(!cached||cached.xml!==xml||cached.adapted!==adapted){cached={xml,adapted,sourceStamp:stamp(xml),adaptedStamp:stamp(adapted)};textStamps.set(entry,cached);}
 return JSON.stringify({id:entry.id,kind:entry.kind,revision:entry.revision,status:entry.status,adaptationStatus:entry.adaptationStatus,generationStatus:entry.generationStatus,error:entry.error,warning:entry.warning,admission:entry.admission,targetMatched:entry.targetMatched,target:entry.target,risk:entry.risk,values:entry.values,parameters:entry.parameters,provenance:entry.provenance,diagnostics:entry.diagnostics,sourceStamp:cached.sourceStamp,adaptedStamp:cached.adaptedStamp});
}
export function generalizationReviewBlock(entry,current=entry?.revision){
 if(!entry||!['danger','edge'].includes(entry.kind))return '仅危险或边缘生成记录需要人工收录。';
 if(!entry.revision||['source','map','route'].some(key=>!['string','number'].includes(typeof entry.revision[key])||typeof entry.revision[key]==='number'&&!Number.isFinite(entry.revision[key])))return '缺少可核对的场景、地图或路线版本。';
 if(entry.sourceStale||entry.stale||entry.adaptationStatus==='stale'||!sameRevision(entry.revision,current))return '源场景、地图或路线已变更，请重新生成并审核。';
 if(entry.status==='adapting')return '请等待当前评估完成。';
 if(![entry.configuredXml??entry.xml,entry.adaptedXml].some(value=>typeof value==='string'&&value.trim()))return '缺少实际场景文件，不能人工收录。';
 return '';
}
/** A human exception preserves the automatic verdict and binds the reviewed evidence. */
export function createGeneralizationReview(entry,{reason,current=entry?.revision,at=new Date().toISOString()}={}){
 const blocked=generalizationReviewBlock(entry,current);if(blocked)throw Error(blocked);
 if(typeof reason!=='string'||!reason.trim()||reason.trim().length>1000)throw Error('请填写 1–1000 字的人工收录理由。');
 if(typeof at!=='string'||!Number.isFinite(Date.parse(at)))throw Error('人工审核时间无效。');
 return {model:'generalization-manual-review-v1',decision:'include-unqualified',reason:reason.trim(),at,revision:{...entry.revision},evidence:evidence(entry),automaticAccepted:entry.admission?.accepted===true};
}
export function hasCurrentGeneralizationReview(entry,current=entry?.revision){
 const review=entry?.manualReview;return Boolean(review&&review.model==='generalization-manual-review-v1'&&review.decision==='include-unqualified'&&typeof review.reason==='string'&&review.reason.trim()&&review.reason.length<=1000&&Number.isFinite(Date.parse(review.at))&&!generalizationReviewBlock(entry,current)&&sameRevision(review.revision,entry.revision)&&review.evidence===evidence(entry));
}
