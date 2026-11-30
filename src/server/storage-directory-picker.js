import {spawn} from 'node:child_process';
import path from 'node:path';
import {assertScenarioOrigin} from './scenario-origin.js';

const local=new Set(['127.0.0.1','::1','::ffff:127.0.0.1']);
export function assertLocalDirectoryRequest(req,options){
 if(!local.has(req.socket?.remoteAddress)||!req.headers.origin)throw Object.assign(Error('仅允许从本机 Atlas 页面选择存储目录'),{statusCode:403});
 assertScenarioOrigin(req,options);
 if(!new Set(['localhost','127.0.0.1','[::1]']).has(new URL(req.headers.origin).hostname))throw Object.assign(Error('目录窗口仅允许从本机回环地址打开'),{statusCode:403});
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']??''))throw Object.assign(Error('目录选择请求需要 JSON'),{statusCode:415});
}
const script=String.raw`
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
Add-Type -AssemblyName System.Windows.Forms
$dialog = New-Object System.Windows.Forms.FolderBrowserDialog
$owner = New-Object System.Windows.Forms.Form
try {
 $dialog.Description = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('6K+36YCJ5oup5pys5Zyw5pWw5o2u5bqT5ZKM5Zy65pmv5paH5Lu255qE5a2Y5YKo55uu5b2V'))
 $dialog.ShowNewFolderButton = $true
 if ([IO.Directory]::Exists($env:ATLAS_DIRECTORY_INITIAL)) { $dialog.SelectedPath = $env:ATLAS_DIRECTORY_INITIAL }
 $owner.ShowInTaskbar = $false
 $owner.TopMost = $true
 $owner.Opacity = 0
 $owner.Show()
 if ($dialog.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) {
  @{directory=$dialog.SelectedPath;cancelled=$false} | ConvertTo-Json -Compress
 } else { @{directory=$null;cancelled=$true} | ConvertTo-Json -Compress }
} finally { $dialog.Dispose(); $owner.Dispose() }
`;
export async function selectStorageDirectory({initialPath='',signal,timeoutMs=300000,spawnChild=spawn,platform=process.platform}={}){
 if(platform!=='win32')throw Object.assign(Error('当前系统不支持本机目录窗口，请直接填写绝对路径'),{statusCode:501});
 if(typeof initialPath!=='string'||initialPath.length>4096||initialPath.includes('\0'))throw Error('初始目录无效');
 signal?.throwIfAborted();
 return new Promise((resolve,reject)=>{
  let child,settled=false,output='',bytes=0,timer;
  const finish=(error,value)=>{if(settled)return;settled=true;clearTimeout(timer);signal?.removeEventListener('abort',cancel);if(error)child?.kill();error?reject(error):resolve(value);};
  const cancel=()=>finish(signal.reason??new DOMException('目录选择已取消','AbortError'));
  try{child=spawnChild('powershell.exe',['-NoProfile','-NonInteractive','-STA','-Command',script],{windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,ATLAS_DIRECTORY_INITIAL:initialPath}});}catch(error){finish(error);return;}
  child.stdout.setEncoding('utf8');child.stdout.on('data',chunk=>{bytes+=Buffer.byteLength(chunk);if(bytes>65536){finish(Error('目录窗口返回的数据过大'));return;}output+=chunk;});
  // Drain errors without disclosing process environment or arbitrary native output.
  child.stderr.on('data',()=>{});child.once('error',()=>finish(Error('无法打开本机目录窗口，请直接输入路径')));
  child.once('close',code=>{
   if(settled)return;
   if(code!==0){finish(Error('目录窗口未能完成，请重试或直接输入路径'));return;}
   try{const value=JSON.parse(output.replace(/^\uFEFF/,'').trim());if(value.cancelled===true){finish(null,{directory:null,cancelled:true});return;}if(value.cancelled!==false||typeof value.directory!=='string'||!path.win32.isAbsolute(value.directory)||value.directory.includes('\0'))throw Error();finish(null,{directory:value.directory,cancelled:false});}
   catch{finish(Error('目录窗口未返回有效的本机路径'));}
  });
  timer=setTimeout(()=>finish(Object.assign(Error('目录选择已超时，请重新选择或直接输入路径'),{statusCode:408})),timeoutMs);
  signal?.addEventListener('abort',cancel,{once:true});if(signal?.aborted)cancel();
 });
}
