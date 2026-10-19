importScripts('/vendor/proj4.js');
self.onmessage=async({data:{file}})=>{
  try{
    if(file.size>32*1024*1024)throw new Error('OSM XML 超过 32 MiB，请分区');
    const {convertOsmXml}=await import('/domain/osm-import.js');
    const result=convertOsmXml(await file.text(),self.proj4);
    const output=new File([result.xml],file.name.replace(/\.(osm|xml)$/i,'')+'_converted.xodr',{type:'application/xml'});
    self.postMessage({type:'done',file:output,report:{...result.report,sourceFile:file.name}});
  }catch(error){self.postMessage({type:'error',message:error.message});}
};
