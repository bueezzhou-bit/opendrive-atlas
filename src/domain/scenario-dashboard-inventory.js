import {archiveMatchesFilter} from './scenario-archive-recovery.js';
import {automationLevel} from './driving-automation.js';
import {summarizeScenarioAssets} from './scenario-asset-summary.js';

function templateMatches(template,level,unitId){
 const functional=template.functional??{},configurations=Object.entries(functional.levelConfigurations??{}).filter(([id])=>automationLevel(id));
 const legacy=Array.isArray(functional.automationLevels)?functional.automationLevels:[];
 const entries=configurations.length?configurations:(automationLevel(functional.automationLevel)?[functional.automationLevel]:legacy)
  .filter(automationLevel).map(id=>[id,functional]);
 if(level==='unspecified'&&entries.length)return false;
 if(!entries.length)return archiveMatchesFilter({functional},{unitId})&&(!level||level==='unspecified');
 return entries.some(([id,config])=>(!level||level===id)&&archiveMatchesFilter({functional:config},{unitId}));
}

export function createDashboardInventory(templates,rows,templateId){
 const scopedTemplates=templateId?templates.filter(template=>template.id===templateId):templates;
 const ids=new Set(),scopedRows=rows.filter(row=>{
  if(templateId&&row.templateId!==templateId||row.deletedAt||row.isSource||row.entry?.isSource||!['nominal','danger','edge'].includes(row.kind)||ids.has(row.id))return false;
  ids.add(row.id);return true;
 });
 const summary=summarizeScenarioAssets(scopedTemplates,scopedRows);
 let rowKey,rowMatches,groupKey,groupMatches;
 return {summary,rows:scopedRows,filteredRows(filter){
  const key=JSON.stringify(filter);
  if(rowKey!==key){rowMatches=scopedRows.filter(row=>archiveMatchesFilter(row,filter));rowKey=key;}
  return rowMatches;
 },filteredGroups({level='',unitId='',query=''}){
  const key=JSON.stringify([level,unitId]);
  if(groupKey!==key){
   if(level||unitId){
    const matching=scopedRows.filter(row=>archiveMatchesFilter(row,{level,unitId})),matchingIds=new Set(matching.map(row=>row.templateId));
    groupMatches=summarizeScenarioAssets(scopedTemplates.filter(template=>matchingIds.has(template.id)||templateMatches(template,level,unitId)),matching).groups;
   }else groupMatches=summary.groups;
   groupKey=key;
  }
  const term=query.toLowerCase().trim();
  return term?groupMatches.filter(group=>group.title.toLowerCase().includes(term)):groupMatches;
 }};
}
