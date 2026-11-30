import {spawnSync} from 'node:child_process';
import {mkdir,access} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import os from 'node:os';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
function powershell(script,env={}){
 const result=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{encoding:'utf8',windowsHide:true,env:{...process.env,...env}});
 if(result.error)throw result.error;if(result.status!==0)throw Error(result.stderr.trim()||'桌面快捷方式创建失败。');return result.stdout.trim();
}
export async function installDesktopShortcut({desktopDirectory,stateDirectory=path.join(process.env.LOCALAPPDATA??os.homedir(),'OpenDRIVE-Atlas','launcher'),port=3100,browser=true}={}){
 if(process.platform!=='win32')throw Error('桌面快捷方式仅支持 Windows。');
 if(!Number.isInteger(port)||port<1||port>65535)throw Error('后台端口必须为 1–65535。');
 const icon=path.join(root,'src/web/assets/atlas-launcher.ico'),launcher=path.join(root,'scripts/launch-atlas.mjs');await access(icon);await access(launcher);
 if(!desktopDirectory)desktopDirectory=powershell('[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false); [Environment]::GetFolderPath("DesktopDirectory")');
 desktopDirectory=path.resolve(desktopDirectory);stateDirectory=path.resolve(stateDirectory);await mkdir(desktopDirectory,{recursive:true});await mkdir(stateDirectory,{recursive:true});
 const shortcut=path.join(desktopDirectory,'OpenDRIVE Atlas.lnk');
 const argumentsText='"'+launcher+'" --desktop --state-directory "'+stateDirectory+'" --port '+port+(browser?'':' --no-browser');
 const description=Buffer.from('启动或重启本机后台并打开主页。重启前请保存地图和场景；前台计算进行中时保留现有后台。').toString('base64');
 powershell("$ErrorActionPreference = 'Stop'\n"
  +"$shell = New-Object -ComObject WScript.Shell\n"
  +"$shortcut = $shell.CreateShortcut($env:ATLAS_SHORTCUT_FILE)\n"
  +"if ((Test-Path -LiteralPath $env:ATLAS_SHORTCUT_FILE) -and -not $shortcut.Arguments.StartsWith(('\"' + $env:ATLAS_SHORTCUT_ENTRY + '\" '), [StringComparison]::OrdinalIgnoreCase)) { throw 'A different shortcut already exists; it was not overwritten.' }\n"
  +"$shortcut.TargetPath = $env:ATLAS_SHORTCUT_NODE\n"
  +"$shortcut.Arguments = $env:ATLAS_SHORTCUT_ARGUMENTS\n"
  +"$shortcut.WorkingDirectory = $env:ATLAS_SHORTCUT_ROOT\n"
  +"$shortcut.IconLocation = $env:ATLAS_SHORTCUT_ICON + ',0'\n"
  +"$shortcut.Description = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('"+description+"'))\n"
  +"$shortcut.WindowStyle = 7\n"
  +"$shortcut.Save()",{
  ATLAS_SHORTCUT_FILE:shortcut,ATLAS_SHORTCUT_NODE:process.execPath,ATLAS_SHORTCUT_ENTRY:launcher,
  ATLAS_SHORTCUT_ARGUMENTS:argumentsText,ATLAS_SHORTCUT_ROOT:root,ATLAS_SHORTCUT_ICON:icon
 });
 return {shortcut,icon,launcher,port};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{const args=process.argv.slice(2),desktop=args.indexOf('--desktop'),state=args.indexOf('--state-directory'),port=args.indexOf('--port');const result=await installDesktopShortcut({desktopDirectory:desktop<0?undefined:args[desktop+1],stateDirectory:state<0?undefined:args[state+1],port:port<0?3100:Number(args[port+1]),browser:!args.includes('--no-browser')});console.log(JSON.stringify(result));}
 catch(error){console.error(error.message);process.exitCode=1;}
}
