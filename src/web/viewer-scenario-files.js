/** Directory access is granted by the browser; files are opened lazily only when matching XOSC dependencies. */
export async function scenarioFolderEntries(handle){
 const entries=[];let visited=0;
 async function walk(directory,prefix,depth){if(depth>20)throw Error('文件夹层级超过 20，请选择更小范围');for await(const [name,entry]of directory.entries()){if(++visited>20000)throw Error('场景文件夹条目过多，请选择更小范围');const path=prefix+'/'+name;if(entry.kind==='directory')await walk(entry,path,depth+1);else if(/\.(xosc|xodr)$/i.test(name))entries.push({path,getFile:()=>entry.getFile()});}}
 await walk(handle,handle.name,0);return entries;
}
export function scenarioUploadedEntries(files){return [...files].filter(file=>/\.(xosc|xodr)$/i.test(file.name)).map(file=>({path:file.webkitRelativePath,getFile:async()=>file}));}
