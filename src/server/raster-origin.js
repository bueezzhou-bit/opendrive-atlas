/** Local browser aliases may use different loopback names or relay ports. */
export function validateRasterOrigin(req,{publicOrigin=''}={}){
 const origin=req.headers.origin;if(!origin)return;
 const denied=()=>Object.assign(new Error('不允许跨域代理请求：请使用本地工具地址或配置 PUBLIC_ORIGIN'),{statusCode:403});
 let source,target;try{source=new URL(origin);target=new URL(`http://${req.headers.host}`);}catch{throw denied();}
 const loopback=new Set(['localhost','127.0.0.1','[::1]']);
 const web=['http:','https:'].includes(source.protocol)&&source.origin===origin;
 const local=loopback.has(source.hostname)&&loopback.has(target.hostname);
 if(!web||!(local||source.host===target.host||(publicOrigin&&origin===publicOrigin)))throw denied();
}
export function rasterCORS(req,res,options){validateRasterOrigin(req,options);if(req.headers.origin){res.setHeader('Access-Control-Allow-Origin',req.headers.origin);res.setHeader('Vary','Origin');res.setHeader('Access-Control-Expose-Headers','Content-Range, Content-Length, X-Atlas-Raster-Cache');}}
