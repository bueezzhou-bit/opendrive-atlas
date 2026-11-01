/** Availability is separate from selection, so editing never silently advances a stage. */
export function scenarioWorkflowState({imported=false,applied=false,ready=false,pending=false,busy=false,boundaryConfirmed=false,blockedReason=''}={}){
 const locked=busy?'当前任务正在运行，请完成或取消后再切换步骤。':'';
 const sourceReason=locked||(!imported?'请先导入场景。':pending?'请先应用或取消当前编辑。':!ready?blockedReason||'请先完成地图、路线与场景依赖配置。':!applied?'请先适配并应用源场景。':'');
 const generationReason=sourceReason||(!boundaryConfirmed?'请先校验并确认泛化边界与制动模型。':'');
 return {steps:[
  {id:'editing',label:'1 参数编辑',enabled:imported&&!busy,reason:locked||(!imported?'请先导入场景。':'')},
  {id:'boundary',label:'2 泛化边界',enabled:!sourceReason,reason:sourceReason},
  {id:'generalization',label:'3 参数泛化',enabled:!generationReason,reason:generationReason},
 ]};
}
