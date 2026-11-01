export const xmlEscape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'})[c]);
const XML_NS='http://www.w3.org/XML/1998/namespace',XMLNS_NS='http://www.w3.org/2000/xmlns/';
const NAME_START='A-Z_a-z\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u02FF\\u0370-\\u037D\\u037F-\\u1FFF\\u200C-\\u200D\\u2070-\\u218F\\u2C00-\\u2FEF\\u3001-\\uD7FF\\uF900-\\uFDCF\\uFDF0-\\uFFFD\\u{10000}-\\u{EFFFF}';
const ncName=new RegExp('^['+NAME_START+']['+NAME_START+'0-9.\\-\\u00B7\\u0300-\\u036F\\u203F-\\u2040]*$','u');
const xmlName=new RegExp('^[:'+NAME_START+'][:'+NAME_START+'0-9.\\-\\u00B7\\u0300-\\u036F\\u203F-\\u2040]*$','u');
const isSpace=c=>c===' '||c==='\t'||c==='\r'||c==='\n';
const own=(o,k)=>Object.hasOwn(o,k),set=(o,k,v)=>Object.defineProperty(o,k,{value:v,enumerable:true,writable:true,configurable:true});
const bad=message=>{throw Error('Malformed XML: '+message);};
const xmlChar=c=>c===9||c===10||c===13||c>=32&&c<=0xD7FF||c>=0xE000&&c<=0xFFFD||c>=0x10000&&c<=0x10FFFF;
function checkChars(value){for(const c of value)if(!xmlChar(c.codePointAt(0)))bad('invalid character');}
function nameParts(name){const parts=name.split(':');if(parts.length>2||parts.some(p=>!ncName.test(p)))bad('invalid qualified name '+name);return parts.length===2?parts:['',name];}
function decodeXml(value){
 let out='',start=0;for(let i=0;i<value.length;i++)if(value[i]==='&'){
  out+=value.slice(start,i);const end=value.indexOf(';',i+1);if(end<0)bad('unterminated entity reference');const entity=value.slice(i+1,end);let decoded;
  if(/^#(?:[0-9]+|x[0-9A-Fa-f]+)$/.test(entity)){const code=entity[1]==='x'?Number.parseInt(entity.slice(2),16):Number.parseInt(entity.slice(1),10);if(!xmlChar(code))bad('invalid character reference');decoded=String.fromCodePoint(code);}
  else{const entities={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"};if(!own(entities,entity))bad('unknown entity reference &'+entity+';');decoded=entities[entity];}
  out+=decoded;i=end;start=end+1;
 }return out+value.slice(start);
}
function readAttributes(source){
 const result=[],seen=new Set();let i=0;
 while(i<source.length){const before=i;while(isSpace(source[i]))i++;if(i===source.length)break;if(i===before)bad('attributes must be separated by whitespace');const match=/^[^\s=<>/"']+/.exec(source.slice(i));if(!match)bad('invalid attribute name');const name=match[0];nameParts(name);i+=name.length;while(isSpace(source[i]))i++;if(source[i++]!=='=')bad('attribute needs =');while(isSpace(source[i]))i++;const quote=source[i++];if(quote!=='"'&&quote!=="'")bad('attribute must be quoted');const end=source.indexOf(quote,i);if(end<0)bad('unterminated attribute');const raw=source.slice(i,end);if(raw.includes('<'))bad('< is not allowed in an attribute value');if(seen.has(name))bad('duplicate attribute '+name);seen.add(name);result.push([name,decodeXml(raw.replace(/\r\n?/g,'\n').replace(/[\t\n]/g,' '))]);i=end+1;
 }return result;
}
/** Shared lexical spans respect quoted delimiters; semantic consumers still validate the entire document. */
export function* lexXmlTokens(source){
 if(typeof source!=='string')bad('input is not text');let i=0;
 while(i<source.length){const start=i;if(source[i]!=='<'){const end=source.indexOf('<',i);i=end<0?source.length:end;yield {kind:'text',start,end:i,raw:source.slice(start,i)};continue;}
  let end,kind='tag';
  if(source.startsWith('<!--',i)){end=source.indexOf('-->',i+4);if(end<0)bad('unclosed comment');const content=source.slice(i+4,end);if(content.includes('--')||content.endsWith('-'))bad('invalid comment');end+=3;kind='comment';}
  else if(source.startsWith('<![CDATA[',i)){end=source.indexOf(']]>',i+9);if(end<0)bad('unclosed CDATA');end+=3;kind='cdata';}
  else if(source.startsWith('<?',i)){end=source.indexOf('?>',i+2);if(end<0)bad('unclosed processing instruction');end+=2;kind='processing';}
  else if(source.startsWith('<!',i))bad('DTD and markup declarations are not supported');
  else{let quote='',j=i+1;for(;j<source.length;j++){const c=source[j];if(quote){if(c===quote)quote='';else if(c==='<')bad('< is not allowed in an attribute value');continue;}if(c==='"'||c==="'")quote=c;else if(c==='>')break;else if(c==='<')bad('unclosed tag');}if(j===source.length)bad('unclosed tag');end=j+1;}
  const raw=source.slice(start,end),token={kind,start,end,raw};if(kind==='tag'){
   token.closing=raw.startsWith('</');token.empty=!token.closing&&raw.endsWith('/>');const match=/^<\/?([^\s/>]+)/.exec(raw);if(!match)bad('invalid tag');token.qualifiedName=match[1];nameParts(token.qualifiedName);token.nameEnd=match[0].length;
   if(token.closing&&!new RegExp('^</'+token.qualifiedName.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'[ \\t\\r\\n]*>$').test(raw))bad('invalid closing tag');
  }yield token;i=end;
 }
}
const childKey=(node,ordinal)=>JSON.stringify([node.namespaceURI??'',qualifiedNameOf(node),ordinal]);
export const qualifiedNameOf=node=>node?.qualifiedName??node?.name;
/** Retain local names for the document namespace. Foreign subtrees stay opaque to domain queries. */
export function parseXml(source,{fragment=false,namespaces={}}={}){
 if(typeof source!=='string'||!source.trim())throw Error('XML input is empty');checkChars(source);
 const document={children:[]},base=new Map([['xml',XML_NS],['xmlns',XMLNS_NS],...Object.entries(namespaces)]),stack=[{node:document,namespaces:base,content:[],ordinals:new Map(),foreign:false,preserve:false}],prolog=[],epilog=[];let primaryNamespace=null,declaration=false;
 const finish=frame=>{const node=frame.node,preserveText=frame.preserve||frame.content.some(p=>p.kind==='text'&&(p.value.trim()||!node.children.length&&!p.value.includes('\n'))),parts=frame.content.filter(p=>p.kind!=='text'||p.value.trim()||preserveText),hasSpecial=parts.some(p=>['comment','processing','cdata'].includes(p.kind)),mixed=node.children.length&&parts.some(p=>p.kind==='text'&&p.value.trim()),space=parts.some(p=>p.kind==='text'&&p.value!==p.value.trim());if(hasSpecial||mixed||space||frame.preserve)node.xmlContent={text:node.text,parts};};
 for(const token of lexXmlTokens(source)){
  const current=stack.at(-1);if(token.kind==='text'){
   const raw=token.raw.replace(/\r\n?/g,'\n'),value=decodeXml(raw);if(raw.includes(']]>'))bad(']]> outside CDATA');if(stack.length===1){if(!/^[ \t\n]*$/.test(token.start===0?raw.replace(/^\uFEFF/,''):raw))bad('text outside the root element');continue;}current.content.push({kind:'text',value});if(value.trim())current.node.text+=value.trim();continue;
  }
  if(token.kind==='processing'){
   const match=/^<\?([^\s?]+)(?:[ \t\r\n]([\s\S]*))?\?>$/.exec(token.raw);if(!match||!xmlName.test(match[1]))bad('invalid processing instruction');if(match[1].toLowerCase()==='xml'){
    if(match[1]!=='xml'||declaration||token.start!==(source.startsWith('\uFEFF')?1:0)||document.children.length||stack.length!==1)bad('misplaced XML declaration');// XML 1.0 VersionNum permits 1.x; parse those documents using XML 1.0 rules.
    const attributes=readAttributes(' '+(match[2]??'')),values=Object.fromEntries(attributes),keys=attributes.map(([k])=>k);if(keys[0]!=='version'||!/^1\.[0-9]+$/.test(values.version??'')||token.raw.includes('&')||keys.some((k,i)=>!['version','encoding','standalone'].includes(k)||i&&['version','encoding','standalone'].indexOf(k)<['version','encoding','standalone'].indexOf(keys[i-1]))||values.encoding&&!/^[A-Za-z][A-Za-z0-9._-]*$/.test(values.encoding)||values.standalone&&!['yes','no'].includes(values.standalone))bad('invalid XML declaration');declaration=true;continue;
   }
  }
  if(['comment','processing','cdata'].includes(token.kind)){
   if(token.kind==='cdata'){if(stack.length===1)bad('CDATA outside root');const value=token.raw.slice(9,-3).replace(/\r\n?/g,'\n');current.node.text+=value;current.content.push({kind:'cdata',value});}
   else if(stack.length===1)(document.children.length?epilog:prolog).push({kind:token.kind,value:token.raw});else current.content.push({kind:token.kind,value:token.raw});continue;
  }
  if(token.closing){if(stack.length===1||qualifiedNameOf(current.node)!==token.qualifiedName)bad('unexpected closing tag '+token.qualifiedName);finish(stack.pop());continue;}
  if(stack.length>512)bad('nesting exceeds 512 levels');if(stack.length===1&&document.children.length)bad('expected one root element');
  const attributes=readAttributes(token.raw.slice(token.nameEnd,token.raw.length-(token.empty?2:1))),scope=new Map(current.namespaces),values={};
  for(const [name,value]of attributes){set(values,name,value);if(name==='xmlns'||name.startsWith('xmlns:')){const prefix=name==='xmlns'?'':name.slice(6);if(prefix==='xmlns'||prefix==='xml'&&value!==XML_NS||value===XMLNS_NS||value===XML_NS&&prefix!=='xml'||prefix&&!value)bad('invalid namespace binding');scope.set(prefix,value);}}
  const [prefix,local]=nameParts(token.qualifiedName);if(prefix==='xmlns')bad('xmlns cannot qualify an element');const uri=prefix?scope.get(prefix):scope.get('')??'';if(prefix&&uri===undefined&&!fragment)bad('undeclared namespace prefix '+prefix);if(primaryNamespace===null)primaryNamespace=uri??'';
  const foreign=current.foreign||(uri??'')!==primaryNamespace,attributesNS={},expanded=new Set();
  for(const [name]of attributes){if(name==='xmlns'||name.startsWith('xmlns:'))continue;const [p,localName]=nameParts(name),attributeURI=p?scope.get(p):'';if(p&&attributeURI===undefined&&!fragment)bad('undeclared attribute namespace prefix '+p);const expandedName=JSON.stringify([attributeURI??p,localName]);if(expanded.has(expandedName))bad('duplicate expanded attribute '+name);expanded.add(expandedName);if(p)set(attributesNS,name,attributeURI??null);}
  const name=foreign?(prefix?token.qualifiedName:'#foreign:'+local):local,node={name,attributes:values,children:[],text:'',namespaceURI:uri??null};if(name!==token.qualifiedName)node.qualifiedName=token.qualifiedName;if(Object.keys(attributesNS).length)node.attributeNamespaces=attributesNS;
  const bindings=[...scope].filter(([p])=>p!=='xml'&&p!=='xmlns');if(bindings.length)node.namespaceBindings=Object.fromEntries(bindings);
  current.node.children.push(node);const identity=JSON.stringify([node.namespaceURI,token.qualifiedName]),ordinal=current.ordinals.get(identity)??0;current.ordinals.set(identity,ordinal+1);current.content.push({kind:'child',key:childKey(node,ordinal)});
  const space=values['xml:space'];if(space!==undefined&&!['default','preserve'].includes(space))bad('invalid xml:space');const frame={node,namespaces:scope,content:[],ordinals:new Map(),foreign,preserve:space==='preserve'||space!=='default'&&current.preserve};if(token.empty)finish(frame);else stack.push(frame);
 }
 if(stack.length!==1)bad('unclosed tag '+qualifiedNameOf(stack.at(-1).node));if(document.children.length!==1)bad('expected one root element');const root=document.children[0];if(prolog.length)root.xmlProlog=prolog;if(epilog.length)root.xmlEpilog=epilog;return root;
}
export const child=(node,name)=>node?.children?.find(item=>item.name===name)??null;
export const children=(node,name)=>node?.children?.filter(item=>item.name===name)??[];
export function descendants(node,name){const result=[];for(const item of node?.children??[]){if(item.name===name)result.push(item);result.push(...descendants(item,name));}return result;}

function contentXml(node,render){
 const textXml=value=>xmlEscape(value).replace(/\r/g,'&#13;'),parts=node.xmlContent&&node.xmlContent.text===node.text?node.xmlContent.parts:null;if(!parts)return textXml(node.text??'')+(node.children??[]).map(render).join('');
 const groups=new Map(),ordered=[],trailing=[];let pending=[];for(const part of parts){if(part.kind==='child'){groups.set(part.key,pending);ordered.push(part.key);pending=[];}else pending.push(part);}trailing.push(...pending);
 const ordinals=new Map(),keys=(node.children??[]).map(n=>{const identity=JSON.stringify([n.namespaceURI??'',qualifiedNameOf(n)]),ordinal=ordinals.get(identity)??0;ordinals.set(identity,ordinal+1);return childKey(n,ordinal);}),present=new Set(keys);let carry=[];for(const key of ordered){const group=[...carry,...groups.get(key)];if(present.has(key)){groups.set(key,group);carry=[];}else carry=group;}trailing.unshift(...carry);
 const tokens=items=>items.map(p=>p.kind==='text'?textXml(p.value):p.kind==='cdata'?'<![CDATA['+p.value+']]>':p.value).join('');return (node.children??[]).map((n,i)=>tokens(groups.get(keys[i])??[])+render(n)).join('')+tokens(trailing);
}
/** Serialize the retained qualified names and bind moved/generated nodes explicitly. */
export function serializeXml(node,{emptyElements=true,namespaceURI,prefix}={}){
 const rootURI=namespaceURI??node.namespaceURI??'',rootPrefix=prefix??(qualifiedNameOf(node)?.includes(':')?qualifiedNameOf(node).split(':')[0]:'');
 function render(n,parentScope){
  const scope=new Map(parentScope),attributes={...n.attributes},parsed=own(n,'namespaceURI');let qName=qualifiedNameOf(n),uri=parsed?n.namespaceURI:rootURI;
  if(!parsed&&!qName.includes(':')&&rootURI&&rootPrefix)qName=rootPrefix+':'+qName;nameParts(qName);
  for(const [key,value]of Object.entries(attributes))if(key==='xmlns'||key.startsWith('xmlns:'))scope.set(key==='xmlns'?'':key.slice(6),String(value));
  const bind=(p,value)=>{if(value===null||value===undefined)bad('cannot serialize an unresolved namespace');if((scope.get(p)??'')!==value){set(attributes,p?'xmlns:'+p:'xmlns',value);scope.set(p,value);}};
  // A moved catalog entry can use prefixes only in values (for example xsi:type).
  // Keep its original in-scope bindings as well as names used by tags/attributes.
  for(const [p,value]of Object.entries(n.namespaceBindings??{}))bind(p,value);
  const [p]=nameParts(qName);if(p){if(uri===null||uri===undefined)uri=scope.get(p);bind(p,uri);}else bind('',uri??'');
  for(const key of Object.keys(attributes)){const [p]=nameParts(key);if(!p||p==='xmlns')continue;const expected=n.attributeNamespaces?.[key]??scope.get(p);if(!expected)bad('undeclared attribute prefix '+p);bind(p,expected);}
  const opening='<'+qName+Object.entries(attributes).map(([k,v])=>' '+k+'="'+xmlEscape(v).replace(/[\t\n\r]/g,c=>'&#'+c.charCodeAt(0)+';')+'"').join(''),content=contentXml(n,c=>render(c,scope));return content||!emptyElements?opening+'>'+content+'</'+qName+'>':opening+'/>';
 }
 const prolog=(node.xmlProlog??[]).map(p=>p.value).join(''),epilog=(node.xmlEpilog??[]).map(p=>p.value).join('');return prolog+render(node,new Map([['xml',XML_NS],['xmlns',XMLNS_NS]]))+epilog;
}
