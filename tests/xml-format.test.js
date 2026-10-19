import test from 'node:test';
import assert from 'node:assert/strict';
import {formatXml,prettyXmlChunks} from '../src/domain/xml-format.js';
import {parseXml} from '../src/domain/xml-lite.js';

test('XML export formatting preserves identifiers, attributes, namespaces and numeric lexemes',()=>{
 const xml='<?xml version="1.0" encoding="UTF-8"?><OpenDRIVE xmlns:a="urn:atlas"><road id="r_01" length="9.000000"><planView><geometry s="0.000" x="-1.2e+03" y="4" hdg="0" length="9"><line/></geometry></planView><a:userData code="a &gt; b"/></road></OpenDRIVE>',pretty=formatXml(xml);
 assert.deepEqual(parseXml(pretty),parseXml(xml));assert(pretty.includes('\n  <road'));assert(pretty.includes('\n      <geometry'));assert(pretty.includes('x="-1.2e+03"'));assert(pretty.includes('<a:userData code="a &gt; b"/>'));assert.equal(formatXml(pretty),pretty);
});

test('mixed text, CDATA, comments, processing instructions and xml:space remain intact',()=>{
 const mixed='<description> Left <b>bold</b> and right </description>',cdata='<geoReference><![CDATA[+proj=tmerc +label="a > b"\n+lon_0=106]]></geoReference>',preserved='<userData xml:space="preserve">\n    <item/>  \n</userData>',xml='<?xml version="1.0"?><root><!-- before > x --><?atlas display="x > y"?><group>'+mixed+cdata+preserved+'</group></root>',pretty=formatXml(xml);
 for(const raw of [mixed,cdata,preserved,'<!-- before > x -->','<?atlas display="x > y"?>'])assert(pretty.includes(raw));assert.deepEqual(parseXml(pretty),parseXml(xml));assert.equal(formatXml(pretty),pretty);
});

test('formatting is bounded into chunks and rejects malformed structure before yielding output',()=>{
 const xml='<root>'+Array.from({length:9000},(_,i)=>`<node id="${i}"><leaf/></node>`).join('')+'</root>',chunks=[...prettyXmlChunks(xml)];assert(chunks.length>1);assert.equal(chunks.join(''),formatXml(xml));assert.deepEqual(parseXml(chunks.join('')),parseXml(xml));
 for(const bad of ['<a><b></a>','<a/><b/>','<a><!--','<a x="abc>','garbage<a/>'])assert.throws(()=>formatXml(bad),/XML/);
});

test('doctype declarations and CRLF options are preserved without entity evaluation',()=>{
 const xml='<!DOCTYPE root [<!ENTITY name "external-looking > text">]><root><node/></root>',pretty=formatXml(xml,{newline:'\r\n'});assert(pretty.startsWith('<!DOCTYPE root [<!ENTITY name "external-looking > text">]>\r\n'));assert(pretty.includes('\r\n  <node/>\r\n'));
});
