import {createInterface} from 'node:readline';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {createSceneTags,inspectTagRoads,sceneTagTaxonomy,sceneKeyTags,TRAFFIC_PARTICIPANT_CATEGORIES} from '../src/domain/scenario-labels.js';
import {parseXml,child,children,descendants} from '../src/domain/xml-lite.js';

const digest=s=>createHash('sha256').update(s).digest('hex'),definitions=new Map(sceneTagTaxonomy.tags.map(t=>[t.source_row,t]));
const roadCache=new Map();
export async function tagExportedScene(input){
 const {xml,mapXml,scene,functional={},files=[],declarations=[]}=input;
 const mapHash=digest(mapXml);if(!roadCache.has(mapHash)){if(roadCache.size>=128)roadCache.delete(roadCache.keys().next().value);roadCache.set(mapHash,inspectTagRoads(mapXml));}
 // Geometry vertices are analysed separately as declarations, never passed as a synthetic native run.
 const reduced=xml.replace(/<Polyline(?:\s[^>]*)?>[\s\S]*?<\/Polyline>/g,'<Polyline/>');
 const doc=await createSceneTags({id:scene.id,templateId:scene.templateId,title:scene.label,kind:scene.kind,xml:reduced,mapXml,functional,roadFacts:roadCache.get(mapHash)});
 doc.resources.source_xosc_sha256=digest(xml);doc.resources.map_sha256=mapHash;
 doc.resources.package_path_base='package_root';doc.resources.package_files=files;
 doc.resources.schema_file=input.schemaPath;doc.taxonomy.dictionary_file=input.dictionaryPath;
 doc.scenario.source_stamp=scene.version;doc.scenario.execution_verified=false;
 doc.resources.export_snapshot=input.snapshotAt;
 doc.observations.exported_xosc_declarations={scope:'Original exported XOSC declarations, not a new native execution',actors:declarations};
 const root=parseXml(reduced),objects=children(child(root,'Entities'),'ScenarioObject');
 for(const actor of doc.actors){
  const entity=objects.find(e=>e.attributes.name===actor.id),box=descendants(entity,'BoundingBox')[0];
  actor.measurement='Original XOSC declaration; no native samples or fresh execution';
  actor.dimensions=child(box,'Dimensions')?.attributes??null;actor.body_center_offset_m=child(box,'Center')?.attributes??null;
  actor.observed_interval=null;actor.road_id_frame='exported_xodr';
  const declared=declarations.find(a=>a.id===actor.id);if(declared)actor.exported_declaration=declared;
 }
 const add=(row,actor,value,unit,evidence)=>{const t=definitions.get(row);doc.tags.push({tag_id:t.id,key:t.key,label_zh:t.label_zh,path_zh:t.path_zh,source_row:row,scope:{actor_id:actor.id,role:actor.role},value,unit,evidence,status:'declared'});};
 for(const actor of doc.actors){
  if(actor.role!=='ego'&&!TRAFFIC_PARTICIPANT_CATEGORIES.has(actor.category))continue;
  const record=declarations.find(a=>a.id===actor.id),segments=record?.trajectories??[],speeds=segments.flatMap(t=>t.signed_speed_mps?[t.signed_speed_mps.min,t.signed_speed_mps.max]:[]);
  if(speeds.length)add(actor.role==='ego'?513:823,actor,{min:Math.min(...speeds)*3.6,max:Math.max(...speeds)*3.6},'km/h','Signed segment-average speed derived from authored XOSC WorldPosition vertices and time; not instantaneous native speed or an execution result');
 }
 const asserted=new Set(doc.tags.map(t=>t.source_row));doc.taxonomy_coverage.asserted_definition_count=asserted.size;doc.taxonomy_coverage.unresolved_source_rows=sceneTagTaxonomy.tags.filter(t=>!asserted.has(t.source_row)).map(t=>t.source_row);
 doc.key_tags_zh=sceneKeyTags(doc);
 doc.warnings.push({code:'export_snapshot_declarations_only',message:'Labels describe this original exported snapshot. Source trajectories and speeds are declarations/derived segment averages; current library evidence is deliberately not substituted.'});
 return doc;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 for await(const line of createInterface({input:process.stdin,crlfDelay:Infinity})){
  try{process.stdout.write(JSON.stringify({document:await tagExportedScene(JSON.parse(line))})+'\n');}
  catch(error){process.stdout.write(JSON.stringify({error:error.stack})+'\n');}
 }
}
