import test from 'node:test';
import assert from 'node:assert/strict';
import {parseXml,serializeXml,lexXmlTokens,child,descendants} from '../src/domain/xml-lite.js';

test('strict XML accepts quoted delimiters, Unicode names, numeric references and qualified attributes',()=>{
 const xml='<?xml version="1.0" encoding="UTF-8"?><道路 xmlns:m="urn:meta" text="a > b &amp; c" m:text="&#x1F697;" __proto__="kept"><点 a="&#9;&#10;&#13;"/></道路>',tree=parseXml(xml),tokens=[...lexXmlTokens(xml)];
 assert.equal(tree.name,'道路');assert.equal(tree.attributes.text,'a > b & c');assert.equal(tree.attributes['m:text'],'🚗');assert.equal(tree.attributes.__proto__,'kept');assert.equal(child(tree,'点').attributes.a,'\t\n\r');assert.equal(tokens.filter(t=>t.kind==='tag')[0].raw,'<道路 xmlns:m="urn:meta" text="a > b &amp; c" m:text="&#x1F697;" __proto__="kept">');
 assert.deepEqual(parseXml(serializeXml(tree)),tree);
});

test('malformed XML is rejected before domain consumers receive a partial tree',()=>{
 const invalid=[
  '<a v=unquoted/>','<a v="1" v="2"/>','<a v="1"next="2"/>','<a v="<"/>','<a v="&missing;"/>','<a v="&AMP;"/>','<a>&broken</a>','<a>&#0;</a>','<a>&#x110000;</a>',
  '<a/><b/>','outside<a/>','<a/>outside','<a/>\uFEFF','\u00A0<a/>','<a\u00A0v="1"/>','<a>]]></a>','<a>\u0001</a>','<a><b></a>','<a></a extra>','<a></a\u00A0>',
  '<a xmlns:x="urn:one" xmlns:y="urn:one" x:v="1" y:v="2"/>','<x:a/>','<a x:v="1"/>','<a xmlns:x="urn:n" xmlns:y="urn:n"><x:b></y:b></a>','<a xmlns:xml="urn:wrong"/>','<a xmlns:x="http://www.w3.org/XML/1998/namespace"/>','<a xmlns:xmlns="urn:no"/>','<a xmlns:x=""/>',
  '<!DOCTYPE a [<!ENTITY e SYSTEM "file:///no-read">]><a>&e;</a>','<!ENTITY e "value"><a/>','<a><!-- bad -- comment --></a>','<a><![CDATA[bad</a>','<a><?xml version="1.0"?></a>',' <?xml version="1.0"?><a/>','<?xml version="1.0" standalone="yes" encoding="UTF-8"?><a/>','<?xml version="2.0"?><a/>','<?xml version="&#49;.0"?><a/>'
 ];
 for(const xml of invalid)assert.throws(()=>parseXml(xml),/XML/,xml);
 assert.throws(()=>parseXml('<a>'.repeat(513)+'</a>'.repeat(513)),/512/);
});

test('namespace-aware local queries preserve standard fields and isolate foreign subtrees',()=>{
 const xml='<s:OpenSCENARIO xmlns:s="urn:scenario" xmlns:m="urn:meta"><s:ParameterDeclarations><s:ParameterDeclaration name="real"/><m:ParameterDeclaration name="foreign"/></s:ParameterDeclarations><Extension xmlns="urn:meta"><s:ParameterDeclaration name="inside-extension"/></Extension><s:Note m:keep="yes" keep="ordinary"/></s:OpenSCENARIO>',tree=parseXml(xml);
 assert.equal(tree.name,'OpenSCENARIO');assert.equal(tree.qualifiedName,'s:OpenSCENARIO');assert.deepEqual(descendants(tree,'ParameterDeclaration').map(n=>n.attributes.name),['real']);assert.equal(child(tree,'Note').attributes['m:keep'],'yes');assert.equal(child(tree,'Note').attributes.keep,'ordinary');assert.equal(tree.children[1].qualifiedName,'Extension');assert.deepEqual(parseXml(serializeXml(structuredClone(tree))),tree);
 const defaults=parseXml('<OpenSCENARIO xmlns="urn:scenario"><ParameterDeclarations><ParameterDeclaration name="real"/></ParameterDeclarations><Extension xmlns="urn:meta"><ParameterDeclaration name="foreign"/></Extension></OpenSCENARIO>');assert.deepEqual(descendants(defaults,'ParameterDeclaration').map(n=>n.attributes.name),['real']);
});

test('serialization retains mixed text, comments, CDATA, processing instructions and detached namespace context',()=>{
 const xml='<!--prolog--><?meta before?><root xmlns:m="urn:meta" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><m:Note xsi:type="m:Kind" m:keep="yes"> left <m:b/> <m:c/> right <![CDATA[a < b]]><?meta inside?><!--keep--></m:Note><space> </space></root><!--epilog-->',tree=parseXml(xml),copy=structuredClone(tree),serialized=serializeXml(copy);
 assert.deepEqual(copy,tree);assert.deepEqual(parseXml(serialized),tree);assert(serialized.includes(' left <m:b/> <m:c/> right <![CDATA[a < b]]><?meta inside?><!--keep-->'));assert(serialized.includes('<space> </space>'));
 const detached=serializeXml(tree.children[0]),note=parseXml(detached);assert.equal(note.namespaceURI,'urn:meta');assert.equal(note.attributes['xmlns:m'],'urn:meta');assert.equal(note.attributes['xmlns:xsi'],'http://www.w3.org/2001/XMLSchema-instance');assert.equal(note.attributes['xsi:type'],'m:Kind');assert.equal(note.attributes['m:keep'],'yes');
 for(const source of ['<root>left&#13;right</root>','<root>left <b/>&#13;right</root>']){const value=parseXml(source);assert.deepEqual(parseXml(serializeXml(value)),value);}
});

test('moved and generated nodes retain intended namespace and template paired-tag canonical form',()=>{
 const tree=parseXml('<s:root xmlns:s="urn:scenario"><s:keep/></s:root>');tree.children.push({name:'generated',attributes:{},children:[],text:''});tree.children.push(parseXml('<plain/>'));const output=serializeXml(tree,{emptyElements:false}),roundtrip=parseXml(output);
 assert.match(output,/<s:generated><\/s:generated>/);assert.equal(child(roundtrip,'generated').namespaceURI,'urn:scenario');assert.equal(roundtrip.children[2].namespaceURI,'');assert.equal(roundtrip.children[2].name,'#foreign:plain');
});

// XML declaration versions are not the OpenSCENARIO schema version.
test('XML 1.x declaration compatibility retains XML 1.0 character and structure rules',()=>{
 for(const version of ['1.0','1.1','1.3','1.99'])assert.equal(parseXml('<?xml version="'+version+'"?><root/>').name,'root');
 assert.throws(()=>parseXml('<?xml version="1.1"?><root>&#x1;</root>'),/character reference/);
});
