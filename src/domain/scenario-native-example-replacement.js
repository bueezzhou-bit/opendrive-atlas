import {parseXml,child,children,descendants,serializeXml} from './xml-lite.js';
const node=xml=>parseXml(xml);
/** Reviewed straight-road alternatives retain native Actions and source vehicle/catalog definitions. */
export function nativeExampleReplacement(xml,templateId){
 if(!['esmini-routing-test','esmini-trailers'].includes(templateId))return null;
 const root=parseXml(xml),name='native-example-reference.xodr',mapXml=`<?xml version="1.0" encoding="UTF-8"?><OpenDRIVE><header revMajor="1" revMinor="6" name="Engineering straight-road reference" version="1.0" north="0" south="-24" east="600" west="0"/><road name="Reference road" length="600" id="1" junction="-1"><planView><geometry s="0" x="0" y="0" hdg="0" length="600"><line/></geometry></planView><elevationProfile><elevation s="0" a="0" b="0" c="0" d="0"/></elevationProfile><lanes><laneSection s="0"><center><lane id="0" type="none" level="false"/></center><right>${[1,2,3,4].map(i=>`<lane id="-${i}" type="driving" level="false"><link/><width sOffset="0" a="6" b="0" c="0" d="0"/><roadMark sOffset="0" type="broken" weight="standard" color="standard" width="0.12"/></lane>`).join('')}</right></laneSection></lanes></road></OpenDRIVE>`;
 const roadNetwork=child(root,'RoadNetwork');child(roadNetwork,'LogicFile').attributes.filepath=name;roadNetwork.children=roadNetwork.children.filter(n=>n.name!=='SceneGraphFile');
 if(templateId==='esmini-trailers'){
  const speed=children(child(root,'ParameterDeclarations'),'ParameterDeclaration').find(n=>n.attributes.name==='DefaultSpeed');if(!speed)throw Error('Native trailer example has no reviewed speed parameter');speed.attributes.value='1.5';
  const leaders=children(child(child(child(root,'Storyboard'),'Init'),'Actions'),'Private');
  for(const [index,actor]of leaders.entries()){
   for(const teleport of descendants(actor,'TeleportAction'))child(teleport,'Position').children=[node(`<LanePosition roadId="1" laneId="-${index+1}" offset="0" s="90"/>`)];
   for(const acquire of descendants(actor,'AcquirePositionAction'))child(acquire,'Position').children=[node(`<LanePosition roadId="1" laneId="-${index+1}" offset="0" s="400"/>`)];
  }
  for(const condition of descendants(root,'SimulationTimeCondition'))if(Number(condition.attributes.value)>0)condition.attributes.value='30';
 }else{
  const locations=child(root,'CatalogLocations');if(locations)locations.children=locations.children.filter(n=>n.name!=='RouteCatalog');
  const route=node('<Route name="ReviewedStraightRoute" closed="false"><ParameterDeclarations/><Waypoint routeStrategy="shortest"><Position><LanePosition roadId="1" laneId="-1" offset="0" s="20"/></Position></Waypoint><Waypoint routeStrategy="shortest"><Position><LanePosition roadId="1" laneId="-1" offset="0" s="140"/></Position></Waypoint></Route>');
  for(const assign of descendants(root,'AssignRouteAction'))assign.children=[structuredClone(route)];
  for(const teleport of descendants(root,'TeleportAction'))child(teleport,'Position').children=[node('<LanePosition roadId="1" laneId="-1" offset="0" s="20"/>')];
  for(const acquire of descendants(root,'AcquirePositionAction'))child(acquire,'Position').children=[node('<LanePosition roadId="1" laneId="-1" offset="0" s="80"/>')];
  for(const event of descendants(root,'Event'))for(const reach of descendants(event,'ReachPositionCondition'))child(reach,'Position').children=[node(`<LanePosition roadId="1" laneId="-1" offset="0" s="${event.attributes.name==='Stop event'?90:40}"/>`)];
  for(const target of descendants(root,'AbsoluteTargetSpeed'))if(Number(target.attributes.value)>0)target.attributes.value='5';
  for(const dynamics of descendants(root,'SpeedActionDynamics'))if(dynamics.attributes.dynamicsDimension==='rate')dynamics.attributes.value='3';
 }
 return {xml:serializeXml(root),mapXml,mapName:name,model:'reviewed-native-straight-example-v1',contract:templateId==='esmini-trailers'?'Retain all source towing assemblies and declared attachments; drive in separated straight lanes at low speed.':'Assign a straight route, acquire a position, then stop smoothly using the original native Action structure.',scope:'Separate engineering alternative on a newly authored local map; original geography, complex junction route coverage, original speed coverage and articulated braking capability are not claimed'};
}
