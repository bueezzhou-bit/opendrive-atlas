import legacy from './data/functional-units.json' with {type:'json'};
import current from './data/functional-framework.json' with {type:'json'};
export const currentFunctionalCatalogue={version:current.version,source:current.sources[0].name,sourceNotes:current.sourceNotes,units:current.units};
export const compatibleFunctionalCatalogue={version:current.version,units:[...current.units,...legacy.units]};
export const legacyFunctionalCatalogue=legacy;
