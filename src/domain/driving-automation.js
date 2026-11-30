export const AUTOMATION_LEVELS=[
 {id:'L1',name:'部分驾驶辅助'},
 {id:'L2',name:'组合驾驶辅助'},
 {id:'L3',name:'有条件自动驾驶'},
 {id:'L4',name:'高度自动驾驶'},
 {id:'L5',name:'完全自动驾驶'}
];
export const automationLevel=value=>AUTOMATION_LEVELS.some(l=>l.id===value)?value:'';
export const automationLevelLabel=value=>{const level=AUTOMATION_LEVELS.find(l=>l.id===value);return level?level.id+' · '+level.name:'未指定等级';};
export function validateAutomationLevel(value,{required=false}={}){if(value===undefined||value===null||value===''){if(required)throw Error('请选择 L1–L5 目标驾驶自动化等级');return '';}if(!automationLevel(value))throw Error('驾驶自动化等级仅支持 L1–L5');return value;}
