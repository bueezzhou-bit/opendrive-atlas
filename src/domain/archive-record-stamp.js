/** Versioned records use their archive stamp; legacy metadata uses a content digest. */
export async function archiveRecordStamp(value){if(value?.archiveVersion)return value.archiveVersion;const bytes=new TextEncoder().encode(JSON.stringify(value)),hash=await crypto.subtle.digest('SHA-256',bytes);return [...new Uint8Array(hash)].map(v=>v.toString(16).padStart(2,'0')).join('');}
