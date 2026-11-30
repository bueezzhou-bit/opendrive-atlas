import {rulePresentationData} from './scenario-rule-presentation-data.js';

/** Keep presentation separate from source requirements and immutable archive identities. */
export function presentRuleEntry(entry,metadata={}){
 const presentation=rulePresentationData[entry.id];if(!presentation)return {...entry,...metadata};
 const legalTags=presentation.legalReferences.map(r=>'对应法条：'+r.label);
 const tags=[...new Set([...(metadata.tags??entry.tags??[]),...legalTags,presentation.ruleRequirement])];
 const decorated={...entry,...presentation,...metadata,tags,legalReferences:presentation.legalReferences,ruleRequirement:presentation.ruleRequirement};
 // Old automatic law-based subcategories are presentation metadata, not scene types.
 if(!metadata.ruleSubcategory||/《|第.+条/.test(metadata.ruleSubcategory))decorated.ruleSubcategory=presentation.ruleSubcategory;
 return decorated;
}

export function mountRuleReferences(host,entry,{onFilter}={}){
 if(!entry.legalReferences?.length)return;
 const section=document.createElement('section'),heading=document.createElement('h3');heading.textContent='对应法条与原始测试要求';section.append(heading);
 for(const ref of entry.legalReferences){const label=document.createElement('p'),requirement=document.createElement('p'),source=document.createElement('p');label.textContent=ref.label;requirement.textContent='原始测试要求：'+ref.requirement;source.textContent=[ref.source,ref.pdfPage?'附件 PDF 第 '+ref.pdfPage+' 页':'',ref.pending?'适用范围待确认':''].filter(Boolean).join(' · ');section.append(label,requirement,source);if(ref.fragment){const details=document.createElement('details'),summary=document.createElement('summary'),text=document.createElement('p');summary.textContent='附件条文摘录（需结合原文前提与例外）';text.textContent=ref.fragment;details.append(summary,text);section.append(details);}if(onFilter){const button=document.createElement('button');button.type='button';button.textContent='筛选同一法条的场景';button.onclick=()=>onFilter('对应法条：'+ref.label);section.append(button);}}
 host.append(section);
}
