/** Coalesce refreshes while preserving the newest scope and commit intent. */
export function createLatestRefresh({load,apply,onError=()=>{}}){
 let version=0,scope,queued=false,running=null,disposed=false;
 async function drain(){
  // Defer even a synchronously failing loader until request has stored running.
  await Promise.resolve();
  try{
   while(queued&&!disposed){
    queued=false;const ownVersion=version,ownScope=scope;
    try{const value=await load(ownScope);if(!disposed&&ownVersion===version)apply(value,ownScope);}
    catch(error){if(!disposed&&ownVersion===version)onError(error,ownScope);}
   }
  }finally{running=null;}
 }
 return {request(nextScope){if(disposed)return Promise.resolve();scope=nextScope;version++;queued=true;running??=drain();return running;},dispose(){disposed=true;version++;queued=false;}};
}
