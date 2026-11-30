const rules = [
 {unit: '002', capability: '应对车辆切入能力', pattern: /车辆切入|前车切入|切入|\bcut[- ]in\b/i},
 {unit: '002', capability: '应对前车切出能力', pattern: /前车切出|\bcut[- ]out\b/i},
 {unit: '002', capability: '跟车距离控制能力', pattern: /主车.*(?:跟车|保持纵向间距)|跟车行驶|跟驰|\bcar following\b/i},
 {unit: '014', capability: '汇入主路的能力', pattern: /道路汇入|汇入主路|主车.*合流|合流通行/},
 {unit: '015', capability: '进入目标分流车道的能力', pattern: /主车.*分流|分流通行/},
 {unit: '003', capability: '换道条件确认能力', pattern: /驾驶员触发.*换道/},
 {unit: '004', pattern: /驾驶员确认.*换道/},
 {unit: '005', pattern: /系统触发.*换道/},
 {unit: '012', pattern: /U[型形字].*掉头/i},
 {unit: '013', pattern: /N[型形字].*掉头/i},
 {unit: '018', pattern: /环岛通行|主车.*(?:驶入|驶出)环岛/},
 {unit: '023', pattern: /车位泊入|主车.*泊入车位/},
 {unit: '024', pattern: /车位泊出|主车.*泊出车位/},
 {unit: '001', capability: '车道居中能力', pattern: /车道居中|车道跟随|主车.*车道保持/},
];

/** Suggestions use explicit behavior phrases and the current reference catalog. */
export function suggestScenarioFunctions(entry, standardTags, catalog) {
 const evidence = [entry.title, entry.sourceDescription, ...(entry.tags ?? []),
  ...standardTags.map(tag => tag.label)].filter(value => typeof value === 'string');
 const matches = [];
 for (const rule of rules) {
  const phrase = evidence.find(value => rule.pattern.test(value));
  if (!phrase) continue;
  const unit = catalog.units.find(item => item.id === `fu-20260413-${rule.unit}`);
  if (!unit || matches.some(match => match.unit.id === unit.id)) continue;
  const capability = unit.capabilities.find(item => item.name === rule.capability)?.name ?? '';
  matches.push({unit, capability, phrase});
 }
 if (!matches.length) return null;
 const [primary, ...others] = matches;
 return {
  primaryUnitId: primary.unit.id,
  capability: primary.capability,
  associatedUnitIds: others.map(match => match.unit.id),
  reasons: matches.map(match => `「${match.phrase}」→ ${match.capability || match.unit.name}`),
 };
}
