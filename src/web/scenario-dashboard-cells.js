// Presentation only: retain the configured levels and assessment evidence in source records.
export function dashboardKeyTags(keys=[]){return keys.filter(tag=>!/^(?:工程代表性|模型危险性|参数边界性|代表性|危险性|边缘性|仿真测试|实车测试|测试方法)/.test(tag)).map(tag=>tag.replace(/^等级未配置/,'覆盖L2-L5'));}
export function assessmentCellValues(assessment){
 const traits=assessment?.evaluation?.traits??{};
 const scores=['representativeness','danger','edge'].map(key=>{const score=traits[key]?.score;return Number.isFinite(score)?String(score):'—';});
 const methods={simulation:'仿真优先',simulation_first:'仿真优先',physical:'实车优先',physical_first:'实车优先',physical_required:'实车优先',hybrid:'仿真+实车',hybrid_recommended:'仿真+实车'};
 return [...scores,methods[assessment?.allocation?.recommendation]??'—'];
}
