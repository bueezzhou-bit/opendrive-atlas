import {spawn} from 'node:child_process';
import {createConnection} from 'node:net';
import {mkdir,open,readFile,unlink,appendFile} from 'node:fs/promises';
import {openSync,closeSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import os from 'node:os';

const project=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const samePath=(a,b)=>process.platform==='win32'?path.resolve(a).toLowerCase()===path.resolve(b).toLowerCase():path.resolve(a)===path.resolve(b);
const fail=message=>Error(message);

function verifyHealth(value,root){
 const runtime=value?.runtime;
 if(value?.name!=='OpenDRIVE Atlas'||value.status!=='ok'||runtime?.protocolVersion!==1||typeof runtime.projectDirectory!=='string'||!samePath(runtime.projectDirectory,root)||!Number.isInteger(runtime.processId)||runtime.processId<1||!Number.isFinite(Date.parse(runtime.startedAt))||!/^[a-f0-9]{20}$/.test(runtime.buildId??''))throw fail('端口由其他服务或其他 Atlas 项目占用，未停止任何进程。');
 return value;
}
async function health(base,root){
 let response;
 try{response=await fetch(base+'/api/health',{signal:AbortSignal.timeout(2000),cache:'no-store'});}catch(error){if(error.cause?.message==='bad port')throw fail('该端口被浏览器限制访问，请使用 3100 等可访问端口。');return null;}
 if(!response.ok)throw fail('当前端口上的服务无法通过 Atlas 健康检查，未停止任何进程。');
 let value;try{value=await response.json();}catch{throw fail('当前端口返回了非 Atlas 状态，未停止任何进程。');}
 return verifyHealth(value,root);
}
async function occupied(port){return new Promise(resolve=>{
 const socket=createConnection({host:'127.0.0.1',port});let done=false;
 const finish=value=>{if(done)return;done=true;socket.destroy();resolve(value);};socket.setTimeout(1000,()=>finish(true));socket.once('connect',()=>finish(true));socket.once('error',()=>finish(false));
});}
async function acquire(file,timeoutMs){
 const until=Date.now()+timeoutMs;let waited=false;
 while(Date.now()<until){
  try{const handle=await open(file,'wx');await handle.writeFile(JSON.stringify({pid:process.pid,createdAt:new Date().toISOString()}));return {waited,release:async()=>{await handle.close();await unlink(file).catch(error=>{if(error.code!=='ENOENT')throw error;});}};}
  catch(error){
   if(error.code!=='EEXIST')throw error;
   waited=true;
   try{const owner=JSON.parse(await readFile(file,'utf8'));if(Number.isInteger(owner.pid)&&owner.pid>0){try{process.kill(owner.pid,0);}catch(error){if(error.code==='ESRCH'){await unlink(file).catch(()=>{});continue;}}}}
   catch{}
   await delay(250);
  }
 }
 throw fail('另一个启动器仍在工作，请稍后再试。');
}
async function startBackend(root,port,folder,env){
 const output=openSync(path.join(folder,'backend.log'),'a'),errors=openSync(path.join(folder,'backend-error.log'),'a');
 try{
  const runtimeEnvironment={...process.env,...env,HOST:'localhost',PORT:String(port)};
  runtimeEnvironment.ATLAS_STORAGE_LOCATION_FILE??=path.join(process.env.LOCALAPPDATA??os.homedir(),'OpenDRIVE-Atlas','storage-location.json');
  const child=spawn(process.execPath,[path.join(root,'scripts/start-atlas.mjs')],{cwd:root,env:runtimeEnvironment,detached:true,windowsHide:true,stdio:['ignore',output,errors]});
  await new Promise((resolve,reject)=>{child.once('spawn',resolve);child.once('error',reject);});child.unref();return child.pid;
 }finally{closeSync(output);closeSync(errors);}
}
async function openHomepage(url){
 if(process.platform!=='win32')throw fail('桌面网页启动仅支持 Windows。');
 const child=spawn('powershell.exe',['-NoProfile','-NonInteractive','-Command','Start-Process -FilePath $env:ATLAS_HOMEPAGE'],{windowsHide:true,stdio:'ignore',env:{...process.env,ATLAS_HOMEPAGE:url}});
 await new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',code=>code===0?resolve():reject(fail('无法打开默认浏览器，请手动访问：'+url)));});
}

/** The shortcut is an explicit restart action; tests always supply isolated data/port. */
export async function launchAtlas({port=3100,root=project,stateDirectory=path.join(process.env.LOCALAPPDATA??os.homedir(),'OpenDRIVE-Atlas','launcher'),restart=true,browser=true,timeoutMs=90000,env={},openURL=openHomepage}={}){
 if(!Number.isInteger(port)||port<1||port>65535)throw fail('后台端口必须为 1–65535。');
 if(Number(process.versions.node.split('.')[0])<24)throw fail('请先安装 Node.js 24 或更新版本。');
 root=path.resolve(root);stateDirectory=path.resolve(stateDirectory);await mkdir(stateDirectory,{recursive:true});
 const base='http://127.0.0.1:'+port,lock=await acquire(path.join(stateDirectory,'launch-'+port+'.lock'),timeoutMs);let supervisorPid;
 try{
  let current=await health(base,root),previous=null,action='opened';
  if(current){
   if(current.runtime.restarting){previous=current.runtime;action='reconnected';}
   else if(restart&&!lock.waited){
    if(current.capabilities?.foregroundActive>0)action='opened-busy';
    else{
     if(!current.capabilities?.restartSupported)throw fail('旧后台未由启动管理器运行，无法安全重启。请先关闭原后台，再点击快捷方式。');
     previous=current.runtime;
     let response;
     try{response=await fetch(base+'/api/runtime/restart',{method:'POST',headers:{origin:base,'content-type':'application/json'},body:JSON.stringify({saved:true,processId:previous.processId,buildId:previous.buildId}),signal:AbortSignal.timeout(5000)});}
     catch(error){if(!['TypeError','TimeoutError'].includes(error.name))throw error;}
     if(response&&!response.ok){const result=await response.json().catch(()=>({}));throw fail(result.error??'后台未接受重启请求。');}
     action='restarted';
    }
   }
  }else{
   if(await occupied(port))throw fail('端口已占用但后台没有响应，未重复启动或停止其他服务。');
   supervisorPid=await startBackend(root,port,stateDirectory,env);action='started';
  }
  if(!current||previous){
   const until=Date.now()+timeoutMs;let ready=false;
   while(Date.now()<until){
    if(supervisorPid){try{process.kill(supervisorPid,0);}catch(error){if(error.code==='ESRCH')throw fail('后台启动失败，请查看：'+path.join(stateDirectory,'backend-error.log'));throw error;}}
    const next=await health(base,root);
    if(next&&!next.runtime.restarting&&next.runtime.buildId===next.runtime.sourceBuildId&&(!previous||next.runtime.processId!==previous.processId||next.runtime.startedAt!==previous.startedAt)){current=next;ready=true;break;}
    await delay(300);
   }
   if(!ready)throw fail('后台就绪超时，请查看启动日志：'+path.join(stateDirectory,'backend-error.log'));
  }
  const result={action,url:base+'/',processId:current.runtime.processId,startedAt:current.runtime.startedAt,...(supervisorPid?{supervisorPid}:{})};
  if(browser)await openURL(result.url);
  await appendFile(path.join(stateDirectory,'launcher.log'),JSON.stringify({at:new Date().toISOString(),...result})+'\n');
  return result;
 }catch(error){if(supervisorPid)error.supervisorPid=supervisorPid;throw error;}
 finally{await lock.release();}
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const args=process.argv.slice(2),portIndex=args.indexOf('--port'),stateIndex=args.indexOf('--state-directory');
  const result=await launchAtlas({port:portIndex<0?3100:Number(args[portIndex+1]),stateDirectory:stateIndex<0?undefined:args[stateIndex+1],browser:!args.includes('--no-browser'),restart:!args.includes('--reuse')});console.log(JSON.stringify(result));
  }catch(error){
   const args=process.argv.slice(2),index=args.indexOf('--state-directory'),folder=path.resolve(index<0?path.join(process.env.LOCALAPPDATA??os.homedir(),'OpenDRIVE-Atlas','launcher'):args[index+1]);
   await mkdir(folder,{recursive:true}).then(()=>import('node:fs/promises').then(fs=>fs.writeFile(path.join(folder,'launcher-error.txt'),error.message,'utf8'))).catch(()=>{});
   console.error(error.message);
   if(args.includes('--desktop')&&process.platform==='win32'){
    const script="$message = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($env:ATLAS_LAUNCH_ERROR)); Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.MessageBox]::Show($message, 'OpenDRIVE Atlas', 'OK', 'Error') | Out-Null";
    const dialog=spawn('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{windowsHide:true,stdio:'ignore',env:{...process.env,ATLAS_LAUNCH_ERROR:Buffer.from(error.message).toString('base64')}});dialog.on('error',()=>{});
   }
   process.exitCode=1;
  }
}
