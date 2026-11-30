export {matchingRuntimeReview} from '../domain/scenario-runtime-review.js';
let pending;
export function readRuntimeReviews(){return pending??=fetch('/assets/scenario-library/runtime-remediation-20261128/status.json',{cache:'no-store'}).then(async r=>{if(r.status===404)return null;if(!r.ok)throw Error('运行复核状态读取失败');return r.json();}).catch(error=>{pending=null;throw error;});}
