import {prettyXmlChunks} from '/domain/xml-format.js';
self.onmessage=async({data:{file}})=>{try{const source=await file.text(),parts=[...prettyXmlChunks(source)];self.postMessage({file:new File(parts,file.name,{type:'application/xml'})});}catch(error){self.postMessage({error:error.message});}};
