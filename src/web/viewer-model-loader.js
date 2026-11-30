import {LoadingManager} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {disposeImported} from './viewer-resource.js';

/** GLTFLoader can resolve a model after silently dropping failed textures. */
export async function loadBundledGLTF(url){
 const manager=new LoadingManager(),missing=new Set();
 manager.onError=resource=>{const value=String(resource);missing.add(value.startsWith('data:')||value.startsWith('blob:')?'[embedded resource]':value.split('?')[0].slice(0,256));};
 const model=await new GLTFLoader(manager).loadAsync(url);
 if(missing.size){disposeImported(model.scene);throw Object.assign(Error('模型依赖资源未完整加载：'+[...missing].join('、')),{code:'MODEL_DEPENDENCY_MISSING',resources:[...missing]});}
 return model;
}
