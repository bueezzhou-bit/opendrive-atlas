const loopback=new Set(['localhost','127.0.0.1','[::1]']);

function parseOrigin(value){
 if(typeof value!=='string'||!/^https?:\/\/[^/?#]+$/i.test(value)||/[\u0000-\u0020\u007f\\@]/.test(value)||value.endsWith(':'))return null;
 try{
  const url=new URL(value);
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.pathname!=='/'||url.search||url.hash)return null;
  return {scheme:url.protocol,hostname:url.hostname,port:url.port||(url.protocol==='https:'?'443':'80')};
 }catch{return null;}
}
const equal=(a,b)=>Boolean(a&&b&&a.scheme===b.scheme&&a.hostname===b.hostname&&a.port===b.port);

/** A matching attacker-controlled Host and Origin is not proof of a local request. */
export function assertAtlasHost(req,{publicOrigin=''}={}){
 const scheme=req.socket?.encrypted?'https:':'http:',target=typeof req.headers.host==='string'?parseOrigin(`${scheme}//${req.headers.host}`):null,configured=publicOrigin?parseOrigin(publicOrigin):null;
 const address=req.socket?.localAddress?.replace(/^::ffff:/,'');
 if(target&&(loopback.has(target.hostname)||equal(target,configured)||configured&&equal(parseOrigin(req.headers.origin),configured)||address&&target.hostname.replace(/^\[|\]$/g,'')===address&&Number(target.port)===req.socket.localPort))return;
 throw Object.assign(new Error('请求 Host 不受信任；请使用 localhost、127.0.0.1 或显式配置的 PUBLIC_ORIGIN 访问本机服务'),{statusCode:403});
}

/** Forwarded headers are untrusted; a reverse proxy must declare its one public origin explicitly. */
export function assertScenarioOrigin(req,{publicOrigin=''}={}){
 const value=req.headers.origin;if(value===undefined)return;
 const source=parseOrigin(value),scheme=req.socket?.encrypted?'https:':'http:';
 const target=typeof req.headers.host==='string'?parseOrigin(`${scheme}//${req.headers.host}`):null,configured=publicOrigin?parseOrigin(publicOrigin):null;
 const local=source&&target&&source.scheme===target.scheme&&source.port===target.port&&loopback.has(source.hostname)&&loopback.has(target.hostname);
 if(!source||!(equal(source,target)||local||equal(source,configured)))throw Object.assign(new Error('动态场景接口的页面地址与服务地址不匹配；请使用相同协议和端口访问 Atlas，反向代理部署需配置 PUBLIC_ORIGIN'),{statusCode:403});
}
