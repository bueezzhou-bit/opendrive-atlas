// Exact aliases only: no scale conversion, guessed units or source reconciliation.
const aliases=new Map([
 ['秒','s'],['second','s'],['seconds','s'],['米','m'],['meter','m'],['metre','m'],
 ['米/秒','m/s'],['米每秒','m/s'],['m/s^2','m/s²'],['m/s2','m/s²'],
 ['无量纲（倍数）','倍数'],['无量纲(倍数)','倍数']
]);
export function canonicalAnalysisUnit(value){return aliases.get(value.trim())??value.trim();}
