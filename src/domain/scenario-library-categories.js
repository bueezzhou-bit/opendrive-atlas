export const libraryCategorySection=entry=>['functional','rules'].includes(entry.librarySection)?entry.librarySection:'custom';
export function libraryCategoryScope(value={}){
 const section=value.section??'custom';if(!['custom','functional','rules'].includes(section))throw Error('模板分类无效');
 if(section==='custom')return {section,field:'group'};
 if(section==='functional')return {section,field:'group',unitIds:Array.isArray(value.unitIds)?[...new Set(value.unitIds)].sort():[]};
 if(!['motor','delivery'].includes(value.subject))throw Error('请选择机动车或无人配送车');
 const field=value.field??'ruleCategory';if(!['ruleCategory','ruleSubcategory'].includes(field)||field==='ruleSubcategory'&&!value.parent)throw Error('请选择子类所属大类');
 return {section,subject:value.subject,field,...(field==='ruleSubcategory'?{parent:value.parent}:{})};
}
export function libraryCategoryMatches(entry,scope){
 if(libraryCategorySection(entry)!==scope.section)return false;
 if(scope.section==='rules')return entry.ruleSubject===scope.subject&&(scope.field!=='ruleSubcategory'||entry.ruleCategory===scope.parent);
 return scope.section!=='functional'||scope.unitIds.includes(entry.functional?.primaryUnitId);
}
export const libraryCategoryKey=(scope,name)=>scope.section==='custom'?name:'category:'+JSON.stringify([scope.section,scope.subject??'',scope.parent??'',scope.field,scope.unitIds??[],name]);
export const libraryCategoryPatch=(entry,scope,target)=>({[scope.field]:target,...(scope.section==='rules'&&scope.field==='ruleCategory'&&entry.group===entry.ruleCategory?{group:target}:{})});
