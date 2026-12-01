import {execFileSync} from 'node:child_process';
import {copyFile,lstat,mkdir,readFile,readdir,realpath,stat,statfs,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {fileHash} from './deployment-library.mjs';
import {forbiddenRepositoryPath,sensitiveMatches} from './check-repository.mjs';

const project=fileURLToPath(new URL('../',import.meta.url));
const manifestName='atlas-baseline.json';
const roots=new Set(['src','scripts','tests','docs','vendor','.githooks']);
const rootFiles=new Set(['package.json','README.md','LICENSE','NOTICE.md','start.cmd','repository-assets.json','.gitignore','.gitattributes','.dockerignore','Dockerfile']);
const bridges=['src/domain/scenario-local','scripts/scenario-runtime','src/web/assets/scenario-actors'];
const textFile=name=>/\.(js|mjs|cjs|py|json|html|css|md|txt|xml|xosc|xodr|svg|cmd|ps1|ya?ml)$/.test(name)||rootFiles.has(name)||name.startsWith('.githooks/');
const inside=(root,file)=>{const rel=path.relative(root,file);return rel!==''&&rel!=='..'&&!rel.startsWith('..'+path.sep)&&!path.isAbsolute(rel);};
export function baselinePathAllowed(name){
 if(typeof name!=='string'||!name||/[\\\x00:]/.test(name)||path.posix.isAbsolute(name))return false;
 const parts=name.split('/');
 if(parts.some(p=>!p||p==='.'||p==='..')||forbiddenRepositoryPath(name)||parts.slice(1).some(p=>p.startsWith('.'))||name.includes('/__pycache__/'))return false;
 return rootFiles.has(name)||parts.length>1&&roots.has(parts[0]);
}
function identity(files){return createHash('sha256').update(JSON.stringify(files)).digest('hex');}
async function regularFiles(root,prefix=''){
 const files=[];
 for(const entry of await readdir(path.join(root,prefix),{withFileTypes:true})){
  const rel=prefix?prefix+'/'+entry.name:entry.name,info=await lstat(path.join(root,rel));
  if(info.isSymbolicLink()||!info.isFile()&&!info.isDirectory())throw Error('Baseline contains non-regular path: '+rel);
  if(info.isDirectory())files.push(...await regularFiles(root,rel));else files.push(rel);
 }
 return files.sort();
}
export async function verifyBaseline(root){
 root=path.resolve(root);
 if(!(await lstat(path.join(root,manifestName))).isFile())throw Error('Baseline manifest must be a regular file');
 const manifest=JSON.parse(await readFile(path.join(root,manifestName),'utf8'));
 if(manifest.schema!==1||!Array.isArray(manifest.files)||manifest.baselineId!==identity(manifest.files))throw Error('Invalid baseline identity');
 const expected=new Set([manifestName]);let previous='';
 for(const item of manifest.files){
  if(!baselinePathAllowed(item.path)||expected.has(item.path)||item.path<=previous||!Number.isSafeInteger(item.bytes)||item.bytes<0||!/^[a-f0-9]{64}$/.test(item.sha256??''))throw Error('Invalid baseline entry: '+item.path);
  expected.add(item.path);previous=item.path;
 }
 const actual=await regularFiles(root);
 const present=new Set(actual),missing=[...expected].filter(name=>!present.has(name)),extra=actual.filter(name=>!expected.has(name));
 if(missing.length||extra.length)throw Error('Baseline file set differs from manifest: '+JSON.stringify({missing:missing.slice(0,10),extra:extra.slice(0,10)}));
 for(const item of manifest.files){
  const file=path.join(root,item.path);
  if((await stat(file)).size!==item.bytes||await fileHash(file)!==item.sha256)throw Error('Baseline checksum mismatch: '+item.path);
 }
 return {status:'passed',baselineId:manifest.baselineId,files:manifest.files.length,bytes:manifest.files.reduce((n,f)=>n+f.bytes,0)};
}
export async function createBaseline(root,destination){
 root=path.resolve(root);destination=path.resolve(destination);
 if(destination===root||inside(destination,root))throw Error('Baseline destination must not contain the source project');
 if(inside(root,destination)&&!inside(path.join(root,'output'),destination))throw Error('Use an output subdirectory for an in-project baseline');
 const git=(...args)=>execFileSync('git',['-c','core.quotepath=false',...args],{cwd:root,maxBuffer:32*1024*1024}).toString('utf8');
 const candidates=[...new Set(git('ls-files','--cached','--others','--exclude-standard','-z').split('\0').filter(baselinePathAllowed))].sort();
 if(!candidates.includes('package.json'))throw Error('Source project is incomplete');
 const requiredBytes=(await Promise.all(candidates.map(name=>stat(path.join(root,name))))).reduce((total,info)=>total+info.size,0);
 const disk=await statfs(path.dirname(destination)),availableBytes=disk.bavail*disk.bsize;
 if(availableBytes<requiredBytes+512*1024*1024)throw Error('Insufficient baseline space: '+JSON.stringify({requiredBytes,reserveBytes:512*1024*1024,availableBytes}));
 const policy=JSON.parse(await readFile(path.join(root,'repository-assets.json'),'utf8'));
 const trustedRoots=[await realpath(root)];
 for(const bridge of bridges){try{trustedRoots.push(await realpath(path.join(root,bridge)));}catch(error){if(error.code!=='ENOENT')throw error;}}
 await mkdir(destination,{recursive:false});
 const files=[];
 for(const name of candidates){
  const source=path.join(root,name),actual=await realpath(source);
  if(!trustedRoots.some(base=>inside(base,actual)))throw Error('Unapproved external resource: '+name);
  const info=await stat(source);
  if(!info.isFile())throw Error('Non-file baseline input: '+name);
  if(info.size>=100*1024*1024)throw Error('Baseline resource exceeds 100 MiB: '+name);
  if(textFile(name)&&info.size<=32*1024*1024){const findings=sensitiveMatches(name,await readFile(source,'utf8'),policy.syntheticExceptions);if(findings.length)throw Error('Baseline sensitive findings: '+JSON.stringify(findings));}
  const target=path.join(destination,name);await mkdir(path.dirname(target),{recursive:true});await copyFile(source,target);
  const sha256=await fileHash(target);
  if(info.size>=10*1024*1024){const approved=policy.assets[name];if(!approved||approved.bytes!==info.size||approved.sha256!==sha256)throw Error('Unapproved large resource: '+name);}
  if((await stat(target)).size!==info.size)throw Error('Source changed while copying: '+name);
  files.push({path:name,bytes:info.size,sha256});
 }
 // Check the source again to reject a mixed snapshot taken during concurrent edits.
 for(const item of files)if(await fileHash(path.join(root,item.path))!==item.sha256)throw Error('Source changed during baseline creation: '+item.path);
 const current=[...new Set(git('ls-files','--cached','--others','--exclude-standard','-z').split('\0').filter(baselinePathAllowed))].sort();
 if(JSON.stringify(current)!==JSON.stringify(candidates))throw Error('Source file set changed during baseline creation');
 const manifest={schema:1,baselineId:identity(files),createdAt:new Date().toISOString(),sourceCommit:git('rev-parse','HEAD').trim(),sourceState:'working-tree-snapshot',scope:'Code, bundled resources, tests and nonignored docs; user data/configuration excluded',files};
 await writeFile(path.join(destination,manifestName),JSON.stringify(manifest,null,2)+'\n',{encoding:'utf8',flag:'wx'});
 return {...await verifyBaseline(destination),directory:destination,sourceCommit:manifest.sourceCommit};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const args=process.argv.slice(2),verify=args.indexOf('--verify'),output=args.indexOf('--output');
 try{
  if(verify<0&&output<0)throw Error('Use --output <new-directory> or --verify <baseline-directory>');
  const directory=args[(verify>=0?verify:output)+1];
  if(!directory||directory.startsWith('--'))throw Error('A directory is required');
  const result=verify>=0?await verifyBaseline(directory):await createBaseline(project,directory);
  console.log(JSON.stringify(result,null,2));
 }catch(error){console.error(error.message);process.exitCode=1;}
}
