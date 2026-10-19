/** Preserve markup, attributes and mixed content; only element-only indentation changes. */
function* xmlTokens(source,start=0){
 let i=start;
 while(i<source.length){
  if(source[i]!=='<'){const end=source.indexOf('<',i),to=end<0?source.length:end;yield {kind:'text',start:i,end:to};i=to;continue;}
  let end,kind='tag';
  if(source.startsWith('<!--',i)){end=source.indexOf('-->',i+4);if(end<0)throw Error('XML 注释未闭合');end+=3;kind='comment';}
  else if(source.startsWith('<![CDATA[',i)){end=source.indexOf(']]>',i+9);if(end<0)throw Error('XML CDATA 未闭合');end+=3;kind='cdata';}
  else if(source.startsWith('<?',i)){end=source.indexOf('?>',i+2);if(end<0)throw Error('XML 声明未闭合');end+=2;kind='processing';}
  else{
   let quote='',subset=0,j=i+1;
   for(;j<source.length;j++){const char=source[j];if(quote){if(char===quote)quote='';continue;}if(char==='"'||char==="'"){quote=char;continue;}if(source.startsWith('<!DOCTYPE',i)){if(char==='[')subset++;else if(char===']')subset--;}if(char==='>'&&subset===0)break;}
   if(j===source.length)throw Error('XML 标签未闭合');end=j+1;if(source[i+1]==='!')kind='declaration';
  }
  const token={kind,start:i,end};
  if(kind==='tag'){const raw=source.slice(i,end),match=raw.match(/^<\/?([A-Za-z_][\w:.-]*)(?=[\s/>])/);if(!match)throw Error('XML 标签名称无效');token.name=match[1];token.closing=raw.startsWith('</');token.empty=/\/\s*>$/.test(raw);}
  yield token;i=end;
 }
}
function preservedSpans(source){
 const stack=[],spans=[];let roots=0;
 for(const token of xmlTokens(source)){
  if(token.kind==='text'){
   if(source.slice(token.start,token.end).replace(/^\uFEFF/,'').trim()){if(!stack.length)throw Error('XML 根节点之外存在文本');stack.at(-1).preserve=true;}continue;
  }
  if(token.kind==='cdata'){if(!stack.length)throw Error('XML CDATA 必须位于元素内');stack.at(-1).preserve=true;continue;}
  if(token.kind!=='tag')continue;
  if(token.closing){const node=stack.pop();if(!node||node.name!==token.name)throw Error('XML 标签不匹配：'+token.name);if(node.preserve)spans.push({start:node.start,end:token.end});}
  else{if(!stack.length)roots++;if(!token.empty){if(stack.length>=512)throw Error('XML 嵌套超过 512 层');stack.push({name:token.name,start:token.start,preserve:/\bxml:space\s*=\s*(["'])preserve\1/.test(source.slice(token.start,token.end))});}}
 }
 if(stack.length||roots!==1)throw Error('XML 需要一个完整根节点');
 spans.sort((a,b)=>a.start-b.start||b.end-a.end);const outer=[];for(const span of spans)if(!outer.length||span.start>=outer.at(-1).end)outer.push(span);return outer;
}
export function* prettyXmlChunks(source,{indent='  ',newline='\n'}={}){
 if(typeof source!=='string'||!source.trim())throw Error('XML 内容为空');if(!/^ {1,8}$/.test(indent)||!['\n','\r\n'].includes(newline))throw Error('XML 排版参数无效');
 const spans=preservedSpans(source);let spanIndex=0,depth=0,buffer=source.startsWith('\uFEFF')?'\uFEFF':'',skipUntil=0;
 for(const token of xmlTokens(source)){
  if(token.start<skipUntil||token.kind==='text')continue;
  if(token.kind==='tag'&&token.closing)depth--;
  const span=spans[spanIndex];let raw;
  if(span&&span.start===token.start){raw=source.slice(span.start,span.end);skipUntil=span.end;spanIndex++;}
  else raw=source.slice(token.start,token.end);
  buffer+=indent.repeat(Math.max(0,depth))+raw+newline;
  if(token.kind==='tag'&&!token.closing&&!token.empty&&skipUntil!==token.end&&!(span&&span.start===token.start))depth++;
  if(buffer.length>=65536){yield buffer;buffer='';}
 }
 if(buffer)yield buffer;
}
export const formatXml=(source,options)=>[...prettyXmlChunks(source,options)].join('');
