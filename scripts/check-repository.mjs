import {execFileSync,spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {gunzipSync} from 'node:zlib';
const root=fileURLToPath(new URL('../',import.meta.url));
const git=(...args)=>execFileSync('git',args,{cwd:root,maxBuffer:16*1024*1024});
const threshold=10*1024*1024,hardLimit=100*1024*1024;
const blocked=/(^|\/)(node_modules|\.?venv|virtualenv|\.virtualenv|env|dist|build|output|logs?|atlas-data|runtime-data|\.aws|\.azure|\.ssh|\.codex|\.claude)(\/|$)|(^|\/)(\.env(?:\..*)?|auth\.json|config\.toml|runtime-config\.json|credentials\.(json|ya?ml)|secrets\.(json|ya?ml)|\.npmrc|\.pypirc|\.netrc|\.git-credentials|MEMORY\.md)$|\.(pem|key|p12|pfx|keystore|jks|kdbx|log|sqlite3?|db|dmp)$/i;
const textFile=name=>/\.(?:js|mjs|cjs|py|json|html|css|md|txt|ya?ml|xml|xosc|xodr|svg|cmd|ps1|obj|mtl|gltf)$/.test(name)||/(?:^|\/)(?:LICENSE|COPYING|NOTICE|Dockerfile|\.gitignore|\.dockerignore|\.gitattributes|pre-commit)$/.test(name);
const rules=[['private-key',/-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/g],['github-token',/\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{50,})\b/g],['aws-key',/\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g],['slack-token',/\bxox[baprs]-[0-9A-Za-z-]{20,}\b/g],['credential-url',/https?:\/\/[^\s/<>"':@]+:[^\s/<>"'@]+@/g],['api-token',/\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{35,}\b/g]];
rules.push(['personal-profile-path',/[A-Za-z]:[\\/]+Users[\\/]+(?!Public\b|Default\b|user\b|yourname\b)[A-Za-z0-9_.-]+[\\/]/gi],['messaging-profile-path',/[\\/]xwechat_files[\\/]|\bwxid_[a-z0-9_]{6,}/gi],['bearer-token',/\bBearer\s+[A-Za-z0-9_.-]{32,}/g]);
export function forbiddenRepositoryPath(name){return blocked.test(name)||/(^|\/)(?:\.playwright-cli|deliverables)(\/|$)|(?:^|\/)[^/]+\.(?:tmp|bak|lock)$|^src\/web\/assets\/scenario-assessments\/|^src\/web\/assets\/scenario-labels\/(?!bundled\/|bundled-manifest\.json$)|^src\/web\/assets\/scenario-library\/\.[^/]+\//i.test(name);}
export function sensitiveMatches(name,text,exceptions=[]){const results=[];for(const [rule,pattern]of rules){pattern.lastIndex=0;for(const match of text.matchAll(pattern)){const line=text.slice(0,match.index).split('\n').length,digest=createHash('sha256').update(match[0]).digest('hex');if(!exceptions.some(e=>e.path===name&&e.rule===rule&&e.digest===digest))results.push({path:name,line,rule});}}return results;}
async function main(){
 const policy=JSON.parse(git('show',':repository-assets.json').toString('utf8'));
 const entries=git('ls-files','--stage','-z').toString('utf8').split('\0').filter(Boolean).map(row=>{const [meta,name]=row.split('\t'),[mode,hash,stage]=meta.split(' ');return {mode,hash,stage,name};});
 const failures=[];for(const e of entries){if(e.stage!=='0'||!['100644','100755'].includes(e.mode))failures.push({path:e.name,rule:'non-regular-file-or-conflict'});if(forbiddenRepositoryPath(e.name))failures.push({path:e.name,rule:'forbidden-path'});}
 // A forbidden credential/config filename is rejected without reading its contents.
 if(failures.length)throw Error(JSON.stringify(failures));
 const child=spawn('git',['cat-file','--batch'],{cwd:root,stdio:['pipe','pipe','pipe']});let stderr='';child.stderr.on('data',bytes=>stderr+=bytes.toString());child.stdin.on('error',()=>{});child.stdin.end(entries.map(e=>e.hash+'\n').join(''));
 const completion=new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',code=>code?reject(Error('Git blob read failed: '+stderr)):resolve());});
 let pending=Buffer.alloc(0),current=null,index=0,bytesTotal=0,largeCount=0;
 for await(const chunk of child.stdout){pending=pending.length?Buffer.concat([pending,chunk]):chunk;while(pending.length){if(!current){const end=pending.indexOf(10);if(end<0)break;const [hash,type,sizeText]=pending.subarray(0,end).toString().split(' ');pending=pending.subarray(end+1);const entry=entries[index],size=Number(sizeText);if(!entry||hash!==entry.hash||type!=='blob'||!Number.isSafeInteger(size)||size<0)throw Error('Invalid staged blob stream');current={...entry,size,left:size,hashing:createHash('sha256'),chunks:[],text:(textFile(entry.name)||entry.name.endsWith('.json.gz'))&&size<=32*1024*1024};bytesTotal+=size;}
   if(current.left){const n=Math.min(current.left,pending.length),part=pending.subarray(0,n);current.hashing.update(part);if(current.text)current.chunks.push(Buffer.from(part));current.left-=n;pending=pending.subarray(n);if(current.left)break;}
   if(!pending.length)break;if(pending[0]!==10)throw Error('Invalid staged blob separator');pending=pending.subarray(1);const digest=current.hashing.digest('hex');if(current.size>=hardLimit)failures.push({path:current.name,rule:'over-100-MiB'});else if(current.size>=threshold){largeCount++;const allowed=policy.assets[current.name];if(!allowed||allowed.bytes!==current.size||allowed.sha256!==digest)failures.push({path:current.name,rule:'unapproved-large-file'});}if(current.text){let bytes=Buffer.concat(current.chunks);if(current.name.endsWith('.json.gz'))bytes=gunzipSync(bytes,{maxOutputLength:32*1024*1024});failures.push(...sensitiveMatches(current.name,bytes.toString('utf8'),policy.syntheticExceptions));}current=null;index++;
  }}await completion;if(index!==entries.length||current)throw Error('Incomplete staged blob stream');if(failures.length)throw Error(JSON.stringify(failures));console.log(JSON.stringify({status:'passed',files:index,MiB:Math.round(bytesTotal/1024/1024*10)/10,approvedLargeAssets:largeCount,sensitiveFindings:0}));
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(error=>{console.error('Repository audit failed: '+error.message);process.exitCode=1;});
