/** Source matrix evidence and template coverage are independent relations. */
export function productUnitEvidence(catalogue,unitId,productId){
 if(!catalogue.units.some(u=>u.id===unitId)||!catalogue.products.some(p=>p.id===productId))throw Error('未知功能单元或产品');
 return catalogue.productRelations.find(r=>r.unitId===unitId&&r.productId===productId)??{unitId,productId,state:'unspecified',sourceMark:null};
}
export function validateTemplateFunctionalRelations(catalogue,record){
 const units=new Map(catalogue.units.map(u=>[u.id,u])),seen=new Set();let primary=0;
 if(!Array.isArray(record.contextFamilies)||!record.contextFamilies.length||record.contextFamilies.some(c=>typeof c!=='string'||!c.trim()))throw Error('模板需记录道路区域或应用情境');
 if(!Array.isArray(record.relations)||!record.relations.length)throw Error('模板需记录功能关联');
 for(const relation of record.relations){
  const unit=units.get(relation.unitId);if(!unit||seen.has(unit.id))throw Error('功能单元未知或重复');seen.add(unit.id);
  if(!['primary','associated','prerequisite'].includes(relation.role))throw Error('功能关联角色无效');if(relation.role==='primary')primary++;
  if(!Array.isArray(relation.capabilityIds)||new Set(relation.capabilityIds).size!==relation.capabilityIds.length||relation.capabilityIds.some(id=>!unit.capabilities.some(c=>c.id===id)))throw Error('应对能力必须属于关联功能单元');
  if(!['definition-only','input-only','reference-executed'].includes(relation.evidence))throw Error('当前模板链不提供被测系统通过证据');
  if(relation.role==='prerequisite'&&relation.evidence==='reference-executed')throw Error('前置依赖不能自动计为已执行覆盖');
 }
 if(primary!==1)throw Error('仅设置一个统计主归属；其他功能使用关联或前置依赖');return record;
}
export function templateRelationCounts(records){
 const totals=new Set(),byUnit=new Map();
 for(const r of records){totals.add(r.id);for(const link of r.relations??[]){if(link.role==='prerequisite')continue;const ids=byUnit.get(link.unitId)??new Set();ids.add(r.id);byUnit.set(link.unitId,ids);}}
 return {templates:totals.size,unitTemplateCounts:Object.fromEntries([...byUnit].map(([id,values])=>[id,values.size])),additive:false};
}
