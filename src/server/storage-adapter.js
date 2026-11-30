/**
 * Storage provider boundary. A future cloud adapter must implement this contract
 * and be explicitly selected; registering a provider must never start uploads.
 * @typedef {{provider:string, putBlob:Function, getRecord:Function,
 * index:Function, commit:Function}} StorageAdapter
 */
export function createStorageAdapter(store,{provider='local'}={}){
 if(provider!=='local')throw Error('云端存储尚未启用，当前仅支持本地数据库');
 return Object.freeze({provider:'local',putBlob:input=>store.putBlob(input),
  getRecord:(bucket,id)=>store.database.getRecord(bucket,id),
  index:options=>store.database.index(options),commit:records=>store.database.commit(records)});
}
