/** Repair only the known early automatic-input shape; unknown formats still fail normal validation. */
export function normalizeAutomaticProjectSnapshot(state,{label=''}={}){
 const scenario=state?.editor?.scenario,g=scenario?.generalization;
 if(state?.schemaVersion!==1||! /^(?:导入：)*自动泛化输入快照$/.test(label)||!scenario?.xml||scenario.generationSource?.xml!==scenario.xml||!Array.isArray(g?.entries)||g.entries.length||!Array.isArray(g.packets)||g.packets.length)return state;
 if(scenario.version!==undefined&&scenario.version!==1||g.version!==undefined&&g.version!==1)return state;
 const settings=scenario.generationSource.persistenceSettings??{};
 return {...state,editor:{...state.editor,scenario:{...scenario,version:1,ego:scenario.ego??settings.ego,mode:scenario.mode??settings.mode??'route',fit:scenario.fit??settings.fit??false,models:scenario.models??settings.models??{},generalization:{...g,version:1,evidenceVersion:g.evidenceVersion??0}}}};
}
