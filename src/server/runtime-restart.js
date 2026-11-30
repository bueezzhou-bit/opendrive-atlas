import {assertScenarioOrigin} from './scenario-origin.js';

const fail=(message,statusCode)=>Object.assign(Error(message),{statusCode});
const local=new Set(['127.0.0.1','::1','::ffff:127.0.0.1']);

/** Only the local, same-origin page may restart its own supervised service. */
export async function validateRestartRequest(req,runtime){
 if(!local.has(req.socket.remoteAddress)||!req.headers.origin)throw fail('仅允许从本机 Atlas 页面重启后台',403);
 assertScenarioOrigin(req);
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']??''))throw fail('重启请求需要 JSON',415);
 let bytes=0;const chunks=[];
 for await(const chunk of req){bytes+=chunk.length;if(bytes>4096)throw fail('重启请求过大',413);chunks.push(chunk);}
 let input;try{input=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw fail('重启请求格式无效',400);}
 if(input?.saved!==true)throw fail('请先确认已保存或导出当前工作',400);
 if(input.processId!==runtime.processId||input.buildId!==runtime.buildId)throw fail('后台进程已变化，请重新检测后再操作',409);
}
