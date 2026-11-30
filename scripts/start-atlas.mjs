import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const server=fileURLToPath(new URL('../src/server.js',import.meta.url));
let child,assessmentChild,stopping=false;
function startAssessment(){
 assessmentChild=spawn(process.execPath,[fileURLToPath(new URL('./run-scenario-assessments.mjs',import.meta.url))],{stdio:['ignore','inherit','inherit'],windowsHide:true});
 assessmentChild.on('error',error=>console.error('场景评估启动失败：'+error.message));
 assessmentChild.on('exit',code=>{assessmentChild=null;if(!stopping&&code!==0)setTimeout(startAssessment,30000).unref();});
}

function start(){
 let restartReady=false;
 child=spawn(process.execPath,[server],{
  env:{...process.env,ATLAS_SUPERVISED:'1'},stdio:['inherit','inherit','inherit','ipc'],windowsHide:true
 });
 child.on('message',message=>{if(message?.type==='atlas-restart-ready')restartReady=true;});
 child.on('error',error=>{console.error('Atlas 启动失败：'+error.message);process.exitCode=1;});
 child.on('exit',(code,signal)=>{
  if(!stopping&&restartReady&&code===75){start();return;}
  process.exitCode=code??(signal?1:0);
  stopping=true;assessmentChild?.kill('SIGTERM');
 });
}

function stop(){
 if(stopping)return;
 stopping=true;
 assessmentChild?.kill('SIGTERM');
 if(child?.connected)child.send({type:'atlas-shutdown'});
}
process.on('SIGINT',stop);
process.on('SIGTERM',stop);
start();startAssessment();
