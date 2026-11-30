import {sceneTagExport,sceneTagSupportFiles} from '../src/domain/scenario-tag-export.js';
import {scenarioZip} from '../src/domain/scenario-package.js';
import {parseXml,child,descendants} from '../src/domain/xml-lite.js';
import {writeScenarioXml} from '../src/domain/scenario-import.js';
export async function replayPackage(xml,context,asset,ref,sceneTags){
 let maps=0;xml=xml.replace(/<(?:\w+:)?LogicFile\b[^>]*\/>/g,tag=>{maps++;return tag.replace(/\bfilepath\s*=\s*(['"])[\s\S]*?\1/,'filepath="maps/source.xodr"');});if(maps!==1)throw Error('Replay must have exactly one map reference');
 xml=xml.replace(/<(?:\w+:)?Directory\b[^>]*\/>/g,tag=>tag.replace(/\bpath\s*=\s*(['"])[\s\S]*?\1/,'path="catalogs"'));
 const files=[{path:'scenario.xosc',content:xml},{path:'maps/source.xodr',content:context.targetMap}];if(!context.targetMap)throw Error('Missing evaluated map');
 for(const c of context.catalogs??[]){if(/<!DOCTYPE|<!ENTITY/i.test(c.xml))throw Error('Unsafe catalog');const root=parseXml(c.xml),name=child(root,'Catalog')?.attributes.name;if(!/^[-\w .]{1,100}$/.test(name??''))throw Error('Invalid catalog name');for(const d of descendants(root,'Directory'))d.attributes.path='.';files.push({path:'catalogs/'+name+'.xosc',content:writeScenarioXml(root)});}
 const labels=await sceneTagExport({xml:asset.entry.xml,mapXml:context.targetMap,sceneTags,parameters:asset.entry.parameters??{},tagContext:{id:ref.id,templateId:ref.templateId,title:asset.label,kind:ref.kind,functional:asset.functional,assessmentEntry:asset.entry},files});files.push({path:'scenario-tags.json',content:JSON.stringify(labels,null,2)},{path:'scenario-assessment.json',content:JSON.stringify(labels.assessment,null,2)},...sceneTagSupportFiles());return scenarioZip(files);
}
