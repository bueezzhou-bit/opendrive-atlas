import { parseXml, child, children, lexXmlTokens } from './xml-lite.js';

/** Collect selected XML spans without reserializing or interpreting comments/CDATA. */
export function spans(xml,predicate,options={}) {
  const stack=[],result=[];let primaryNamespace=null;
  for(const token of lexXmlTokens(xml)){
    if(token.kind!=='tag')continue;const text=token.raw,name=token.qualifiedName,empty=token.empty;
    if(token.closing){const node=stack.pop();if(node?.qualifiedName!==name)throw Error('Malformed XML: unexpected closing tag '+name);if(node.keep)result.push({...node,end:token.end});continue;}
    const namespaces={...(stack.at(-1)?.namespaces??options.namespaces)},parsed=parseXml(empty?text:text.replace(/>$/,'/>'),{fragment:true,namespaces}),attributes=parsed.attributes,namespaceURI=parsed.namespaceURI??'';if(primaryNamespace===null)primaryNamespace=namespaceURI;
    const foreign=Boolean(stack.at(-1)?.foreign)||namespaceURI!==primaryNamespace,semanticName=foreign&&!name.includes(':')?'#foreign:'+name:name;
    for(const [key,value]of Object.entries(attributes))if(key==='xmlns'||key.startsWith('xmlns:'))namespaces[key==='xmlns'?'':key.slice(6)]=value;
    const node={name:semanticName,qualifiedName:name,namespaceURI,foreign,attributes,namespaces,start:token.start,path:[...stack.map(n=>n.name),semanticName],parents:stack};
    node.keep=predicate(node);delete node.parents;
    if(empty){if(node.keep)result.push({...node,end:token.end});}else stack.push(node);
  }
  if(stack.length)throw Error('Malformed XML: unclosed tag');return result;
}
function remove(xml,ranges){const merged=[];for(const r of ranges.sort((a,b)=>a.start-b.start||b.end-a.end)){if(merged.at(-1)?.end>=r.end)continue;merged.push(r);}for(const r of merged.reverse())xml=xml.slice(0,r.start)+xml.slice(r.end);return xml;}
const top=xml=>spans(xml,n=>n.path.length===2);
const definitionIds=(node,container,name)=>new Set(children(child(node,container),name).map(n=>n.attributes.id));

export function deleteViewerRoad(xml,id,{allowEmpty=false}={}) {
  const ids=new Set(Array.isArray(id)?id:[id]),elements=top(xml),roads=elements.filter(n=>n.name==='road'),targets=roads.filter(n=>ids.has(n.attributes.id));
  if(!ids.size||targets.length!==ids.size)throw new Error('草稿中找不到该道路，可能已被删除');
  if(roads.length<=ids.size&&!allowEmpty)throw new Error('不能删除最后一条道路');
  const targetSet=new Set(targets);
  const nodes=targets.map(t=>parseXml(xml.slice(t.start,t.end),{namespaces:t.namespaces})),signals=new Set(nodes.flatMap(n=>[...definitionIds(n,'signals','signal')])),objects=new Set(nodes.flatMap(n=>[...definitionIds(n,'objects','object')]));
  const emptyJunctions=new Set(),emptyControllers=new Set(),edits=[];
  // First clean junction/controller records so road links to newly empty junctions can be removed.
  for(const element of elements.filter(n=>['junction','controller'].includes(n.name))){
    const before=xml.slice(element.start,element.end);
    const ranges=spans(before,n=>{
      const a=n.attributes;
      if(n.path.join('/')==='junction/connection')return [a.incomingRoad,a.connectingRoad,a.linkedRoad].some(v=>ids.has(v));
      if(n.path.join('/')==='junction/priority')return ids.has(a.high)||ids.has(a.low);
      return n.path.join('/')==='controller/control'&&signals.has(a.signalId);
    });
    if(!ranges.length)continue;
    let after=remove(before,ranges),parsed=parseXml(after,{namespaces:element.namespaces});
    if(!children(parsed,element.name==='junction'?'connection':'control').length){(element.name==='junction'?emptyJunctions:emptyControllers).add(element.attributes.id);after='';}
    edits.push({...element,text:after});
  }
  const updates=[];
  for(const element of elements){
    if(targetSet.has(element)){edits.push({...element,text:''});continue;}
    let before=xml.slice(element.start,element.end),after=edits.find(e=>e.start===element.start)?.text??before;
    if(!after)continue;
    if(element.name==='road'){
      const sides=new Set();
      for(const n of spans(after,n=>n.path.length===3&&n.path[1]==='link')){
        if(n.attributes.elementType==='road'&&ids.has(n.attributes.elementId)||n.attributes.elementType==='junction'&&emptyJunctions.has(n.attributes.elementId))sides.add(n.name);
      }
      const sections=spans(after,n=>n.path.join('/')==='road/lanes/laneSection');
      const ranges=spans(after,n=>{
        const path=n.path.join('/'),a=n.attributes;
        if(n.path.length===3&&n.path[1]==='link')return sides.has(n.name);
        if(n.path.includes('lane')&&n.path.at(-2)==='link'&&sides.has(n.name)){
          const wanted=n.name==='predecessor'?sections[0]:sections.at(-1);return wanted&&n.start>wanted.start&&n.start<wanted.end;
        }
        return path==='road/signals/signalReference'&&signals.has(a.id)||path==='road/objects/objectReference'&&objects.has(a.id)||path==='road/signals/signal/dependency'&&signals.has(a.id);
      });
      after=remove(after,ranges);
      if(emptyJunctions.has(element.attributes.junction))after=after.replace(/^(<road\b[^>]*\bjunction\s*=\s*)["'][^"']*["']/, '$1"-1"');
      if(after!==before)updates.push(element.attributes.id);
    }
    if(element.name==='junction')after=remove(after,spans(after,n=>n.path.join('/')==='junction/controller'&&emptyControllers.has(n.attributes.id)));
    if(element.name==='junctionGroup'){
      after=remove(after,spans(after,n=>n.path.join('/')==='junctionGroup/junctionReference'&&emptyJunctions.has(n.attributes.junction)));
      if(after!==before&&!children(parseXml(after,{namespaces:element.namespaces}),'junctionReference').length)after='';
    }
    if(after!==before){const index=edits.findIndex(e=>e.start===element.start);if(index>=0)edits[index].text=after;else edits.push({...element,text:after});}
  }
  for(const e of edits.sort((a,b)=>b.start-a.start))xml=xml.slice(0,e.start)+e.text+xml.slice(e.end);
  return {xml,id:Array.isArray(id)?id[0]:id,removed:!Array.isArray(id),batchDeleted:Array.isArray(id),removedRoadIds:[...ids],cleanedRoads:updates.length};
}

/** Delete the junction's connecting roads, preserving external approach geometry. */
export function deleteViewerJunction(xml,id){
 const elements=top(xml),junction=elements.find(n=>n.name==='junction'&&n.attributes.id===id);
 if(!junction)throw Error('草稿中找不到该路口');
 const removedRoadIds=elements.filter(n=>n.name==='road'&&n.attributes.junction===id).map(n=>n.attributes.id);
 for(const roadId of removedRoadIds)xml=deleteViewerRoad(xml,roadId,{allowEmpty:true}).xml;
 const edits=[];
 for(const element of top(xml)){
  const before=xml.slice(element.start,element.end);let after=before;
  if(element.name==='junction'&&element.attributes.id===id)after='';
  else if(element.name==='road'){
   const sides=new Set(spans(before,n=>n.path.length===3&&n.path[1]==='link'&&n.attributes.elementType==='junction'&&n.attributes.elementId===id).map(n=>n.name));
   const sections=spans(before,n=>n.path.join('/')==='road/lanes/laneSection');
   after=remove(before,spans(before,n=>{
    if(n.path.length===3&&n.path[1]==='link')return sides.has(n.name);
    if(n.path.includes('lane')&&n.path.at(-2)==='link'&&sides.has(n.name)){const section=n.name==='predecessor'?sections[0]:sections.at(-1);return section&&n.start>section.start&&n.start<section.end;}
    return false;
   }));
  }else if(element.name==='junctionGroup'){
   after=remove(before,spans(before,n=>n.path.join('/')==='junctionGroup/junctionReference'&&n.attributes.junction===id));
   if(after!==before&&!children(parseXml(after,{namespaces:element.namespaces}),'junctionReference').length)after='';
  }
  if(after!==before)edits.push({...element,text:after});
 }
 for(const e of edits.sort((a,b)=>b.start-a.start))xml=xml.slice(0,e.start)+e.text+xml.slice(e.end);
 return {xml,id,junctionDeleted:true,removedRoadIds,report:[`删除路口 ${id} 及 ${removedRoadIds.length} 条连接道路，保留外部道路并清理连接引用。`]};
}

export function deleteViewerRoads(xml,ids){if(!Array.isArray(ids)||ids.some(id=>typeof id!=='string'))throw Error('无效道路选择');return deleteViewerRoad(xml,ids,{allowEmpty:true});}
