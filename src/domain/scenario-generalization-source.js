import {inspectScenario,writeScenarioXml} from './scenario-import.js';
import {child,children} from './xml-lite.js';
import {exportAdaptedScenario} from './scenario-export.js';

/** Capture applied editor state without modifying imported files or the editor. */
export function captureGeneralizationSource({xml,name,parameters={},catalogs=[],sourceMap,targetMap,run,replayEdited=false,geometryFrozen=false}){
 if(!xml)throw Error('请先导入源场景');
 if(replayEdited){if(!run||!targetMap)throw Error('请先适配并应用轨迹或信号编辑');return {xml:exportAdaptedScenario(run,targetMap.name,{preserveSamples:true}),name:name.replace(/\.xosc$/i,'')+'-edited.xosc',parameters:{},catalogs:[],sourceMap:targetMap,format:'replay'};}
 const root=inspectScenario(xml).root;for(const p of children(child(root,'ParameterDeclarations'),'ParameterDeclaration'))if(Object.hasOwn(parameters,p.attributes.name))p.attributes.value=String(parameters[p.attributes.name]);
 return {xml:writeScenarioXml(root),name,parameters:{},catalogs,sourceMap,format:geometryFrozen?'replay':'actions'};
}
