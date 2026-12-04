import * as THREE from 'three';
import {countdownDisplay} from './viewer-traffic-light-state.js';

export function addCountdownDisplay(group,object,grounded){
  const width=Math.max(.25,Math.min(2,Number(object.width)||.7));
  const height=Math.max(.25,Math.min(2,Number(object.height)||.7));
  const base=grounded&&Number.isFinite(object.groundY)?object.groundY:object.p[1];
  const mount=new THREE.Group();
  mount.name='countdown-'+object.id;
  mount.position.set(object.p[0],base+Number(object.zOffset||0)+height/2,object.p[2]);
  mount.rotation.y=object.heading;
  mount.add(new THREE.Mesh(new THREE.BoxGeometry(.12,height,width),new THREE.MeshStandardMaterial({color:0x222b2e})));
  const canvas=document.createElement('canvas');canvas.width=128;canvas.height=96;
  const context=canvas.getContext('2d'),texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;texture.generateMipmaps=false;texture.minFilter=THREE.LinearFilter;
  const screen=new THREE.Mesh(new THREE.PlaneGeometry(width*.9,height*.87),new THREE.MeshBasicMaterial({map:texture}));
  screen.position.x=.061;screen.rotation.y=Math.PI/2;screen.userData.ownedTexture=true;
  let last='';
  screen.onBeforeRender=()=>{
    const {text,color}=countdownDisplay(object),revision=text+color;
    if(revision===last)return;
    last=revision;
    context.fillStyle='#0a1012';context.fillRect(0,0,128,96);
    context.font='bold 64px monospace';context.textAlign='center';context.textBaseline='middle';
    context.fillStyle=color;context.fillText(text,64,49,115);texture.needsUpdate=true;
  };
  mount.add(screen);group.add(mount);
}
