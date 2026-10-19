// Only reloads reuse this tab's token. New navigations never restore another task.
export function createSessionCache(){
  const reload=performance.getEntriesByType('navigation')[0]?.type==='reload';
  const previous=sessionStorage.getItem('atlas-session');
  const key=reload&&previous?previous:crypto.randomUUID();
  sessionStorage.setItem('atlas-session',key);
  let connection=null;
  function open(){return connection??=new Promise((resolve,reject)=>{
    const request=indexedDB.open('atlas-tab-cache',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('sessions');
    request.onsuccess=()=>{const database=request.result;database.onclose=()=>{connection=null;};database.onversionchange=()=>{database.close();connection=null;};resolve(database);};request.onerror=()=>{connection=null;reject(request.error);};
  });}
  async function transaction(mode,operation){
    for(let attempt=0;attempt<2;attempt++){
      const database=await open();let tx;
      try{tx=database.transaction('sessions',mode);}catch(error){if(attempt===0&&error.name==='InvalidStateError'){connection=null;continue;}throw error;}
      return new Promise((resolve,reject)=>{const request=operation(tx.objectStore('sessions'));tx.oncomplete=()=>resolve(request.result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error??new Error('Session save aborted'));});
    }
  }
  return {
    read:()=>transaction('readonly',store=>store.get(key)),
    write:value=>transaction('readwrite',store=>store.put(value,key)),
    view:()=>JSON.parse(sessionStorage.getItem('atlas-view-'+key)||'null'),
    saveView:value=>sessionStorage.setItem('atlas-view-'+key,JSON.stringify(value))
  };
}
