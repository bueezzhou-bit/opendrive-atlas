import {readMapStream} from '/domain/viewer-map.js';
const blank='<?xml version="1.0" encoding="UTF-8"?><OpenDRIVE><header revMajor="1" revMinor="6" name="Blank map" version="1.0" north="250" south="-250" east="250" west="-250"/></OpenDRIVE>';
export function setupDefaultMap(){
 const section=document.createElement('details');section.className='example-settings';section.innerHTML='<summary>示例设置</summary><p class="note" id="defaultMapStatus">未配置：500 × 500 m 空白地面，Z=0。</p><button id="chooseDefaultMap" type="button">选择默认 XODR</button><button id="resetDefaultMap" type="button">恢复空白地图</button><input id="defaultMapFile" type="file" accept=".xodr" hidden>';
 document.querySelector('.map-open-actions').after(section);
 const input=section.querySelector('input'),note=section.querySelector('p');
 const db=new Promise((resolve,reject)=>{const r=indexedDB.open('atlas-default-map',1);r.onupgradeneeded=()=>r.result.createObjectStore('settings');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
 async function access(mode,op){const database=await db;return new Promise((resolve,reject)=>{const tx=database.transaction('settings',mode),r=op(tx.objectStore('settings'));tx.oncomplete=()=>resolve(r.result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});}
 const get=()=>access('readonly',s=>s.get('file'));
 get().then(file=>{if(file)note.textContent='默认示例：'+file.name;}).catch(()=>note.textContent='本地存储不可用，示例将打开空白地图。');
 section.querySelector('#chooseDefaultMap').onclick=()=>{input.value='';input.click();};
 input.onchange=async()=>{const file=input.files[0];if(!file)return;try{if(file.size>512*1024*1024)throw Error('文件超过 512 MiB');note.textContent='正在检查 XODR…';await readMapStream(file.stream().pipeThrough(new TextDecoderStream()),()=>{});await access('readwrite',s=>s.put(file,'file'));note.textContent='默认示例：'+file.name+'；点击“示例”载入。';}catch(error){note.textContent='未保存：'+error.message;}};
 section.querySelector('#resetDefaultMap').onclick=async()=>{try{await access('readwrite',s=>s.delete('file'));note.textContent='未配置：500 × 500 m 空白地面，Z=0。';}catch(error){note.textContent='重置失败：'+error.message;}};
 return {async read(){let file;try{file=await get();}catch{}return file||new File([blank],'空白地图.xodr',{type:'application/xml'});}};
}
