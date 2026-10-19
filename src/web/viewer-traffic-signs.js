import * as THREE from 'three';
import {dimension} from '/domain/road-furniture.js';
import {resolveTrafficSign} from '/domain/traffic-signs.js';
import {speedKmh} from '/domain/route-speed.js';
function outline(shape){const path=new THREE.Shape();if(shape==='circle'){path.absarc(0,0,.5,0,Math.PI*2,false);return path;}const points=shape==='triangle'?[[-.5,-.5],[.5,-.5],[0,.5]]:shape==='yield'?[[-.5,.5],[0,-.5],[.5,.5]]:shape==='octagon'?Array.from({length:8},(_,i)=>{const a=Math.PI/8+i*Math.PI/4,r=.5/Math.cos(Math.PI/8);return [Math.cos(a)*r,Math.sin(a)*r];}):[[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]];points.forEach(([x,y],i)=>i?path.lineTo(x,y):path.moveTo(x,y));path.closePath();return path;}
function faceTexture(sign,o){const canvas=document.createElement('canvas');canvas.width=canvas.height=512;const ctx=canvas.getContext('2d'),kind=sign.kind;
 const kmh=speedKmh(sign.value,sign.unit||'km/h'),displaySpeed=kmh===null?'?':String(Number((['US','USA','UNITED STATES'].includes(sign.country)?kmh/1.609344:kmh).toFixed(2)));
 const speedText=(size,y,width)=>{ctx.font=`bold ${size}px sans-serif`;const measured=ctx.measureText(displaySpeed).width;if(measured>width)ctx.font=`bold ${Math.floor(size*width/measured)}px sans-serif`;ctx.fillText(displaySpeed,256,y);};
 ctx.fillStyle=kind==='stop'||kind==='no-entry'?'#bc1929':['minimum-speed','no-parking','no-stopping'].includes(kind)||['straight','turn-left','turn-right','parking','unknown'].includes(kind)?'#12589f':kind==='warning'?'#f5cd39':'#f9faf5';ctx.fillRect(0,0,512,512);
 ctx.lineWidth=38;ctx.strokeStyle=['speed-limit','prohibited','no-parking','no-stopping'].includes(kind)&&sign.shape==='circle'||kind==='yield'?'#c21b2b':kind==='warning'?'#171c20':'#f4f6ef';
 if(sign.shape==='circle'){ctx.beginPath();ctx.arc(256,256,229,0,Math.PI*2);ctx.stroke();}
 if(sign.shape==='yield'||sign.shape==='triangle'){ctx.beginPath();if(sign.shape==='yield'){ctx.moveTo(43,35);ctx.lineTo(256,467);ctx.lineTo(469,35);}else{ctx.moveTo(256,39);ctx.lineTo(465,470);ctx.lineTo(47,470);}ctx.closePath();ctx.stroke();}
 if(kind==='stop'){ctx.lineWidth=18;ctx.strokeStyle='#fff';ctx.beginPath();for(let i=0;i<8;i++){const a=Math.PI/8+i*Math.PI/4,x=256+236/Math.cos(Math.PI/8)*Math.cos(a),y=256+236/Math.cos(Math.PI/8)*Math.sin(a);i?ctx.lineTo(x,y):ctx.moveTo(x,y);}ctx.closePath();ctx.stroke();}
 ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle=['stop','minimum-speed','parking','straight','turn-left','turn-right'].includes(kind)?'#fff':'#151c20';
 if(kind==='speed-limit'||kind==='minimum-speed'){if(sign.shape==='rectangle'){ctx.font='bold 64px sans-serif';ctx.fillText('SPEED',256,97);ctx.fillText('LIMIT',256,171);speedText(196,348,400);}else{speedText(218,272,350);if(kind==='minimum-speed'){ctx.fillRect(130,370,252,14);}}}
 else if(kind==='stop'){ctx.font=sign.country==='CN'?'bold 250px "Microsoft YaHei",sans-serif':'bold 140px sans-serif';ctx.fillText(sign.country==='CN'?'停':'STOP',256,272);}
 else if(kind==='no-entry'){ctx.fillStyle='#fff';ctx.fillRect(87,211,338,90);}
 else if(kind==='no-parking'||kind==='no-stopping'){ctx.strokeStyle='#c21b2b';ctx.lineWidth=40;ctx.beginPath();ctx.moveTo(102,102);ctx.lineTo(410,410);if(kind==='no-stopping'){ctx.moveTo(410,102);ctx.lineTo(102,410);}ctx.stroke();}
 else if(kind==='parking'){ctx.font='bold 370px sans-serif';ctx.fillText('P',256,276);}
 else if(['straight','turn-left','turn-right'].includes(kind)){ctx.strokeStyle='#fff';ctx.lineWidth=39;ctx.lineJoin='round';ctx.beginPath();if(kind==='straight'){ctx.moveTo(256,401);ctx.lineTo(256,133);}else{const x=kind==='turn-left'?143:369;ctx.moveTo(256,397);ctx.lineTo(256,231);ctx.lineTo(x,231);}ctx.stroke();ctx.beginPath();if(kind==='straight'){ctx.moveTo(171,192);ctx.lineTo(256,98);ctx.lineTo(341,192);}else{const dir=kind==='turn-left'?-1:1,x=256+dir*142;ctx.moveTo(x-dir*74,155);ctx.lineTo(x,231);ctx.lineTo(x-dir*74,307);}ctx.stroke();}
 else if(kind==='warning'){ctx.font='bold 230px sans-serif';ctx.fillText('!',256,328);}
 else if(kind==='unknown'){ctx.strokeStyle=ctx.fillStyle='#fff';ctx.lineWidth=10;ctx.strokeRect(18,18,476,476);if(o.text){ctx.font='bold 72px "Microsoft YaHei",sans-serif';ctx.fillText(String(o.text).slice(0,16),256,256,430);}}
 const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=4;return texture;
}
export function drawTrafficSigns(group,sources,grounded=true){const batches=new Map();for(const o of sources){const sign=resolveTrafficSign(o),key=sign.key+(sign.kind==='unknown'?':'+(o.text??''):'');if(!batches.has(key))batches.set(key,{sign,source:o,items:[]});batches.get(key).items.push(o);}
 const dummy=new THREE.Object3D();for(const {sign,source,items} of batches.values()){
  const shape=outline(sign.shape),plateGeometry=new THREE.ExtrudeGeometry(shape,{depth:1,bevelEnabled:false,curveSegments:48});plateGeometry.translate(0,0,-.5);plateGeometry.rotateY(Math.PI/2);
  const faceGeometry=new THREE.ShapeGeometry(shape,48),positions=faceGeometry.getAttribute('position'),uv=faceGeometry.getAttribute('uv');for(let i=0;i<positions.count;i++)uv.setXY(i,positions.getX(i)+.5,positions.getY(i)+.5);faceGeometry.translate(0,0,.515);faceGeometry.rotateY(Math.PI/2);
  const plate=new THREE.InstancedMesh(plateGeometry,new THREE.MeshStandardMaterial({color:0x929da5,roughness:.43,metalness:.65}),items.length),face=new THREE.InstancedMesh(faceGeometry,new THREE.MeshStandardMaterial({map:faceTexture(sign,source),roughness:.42,metalness:.03}),items.length);
  plate.receiveShadow=face.receiveShadow=true;plate.userData.trafficSign=face.userData.trafficSign=sign;face.userData.ownedTexture=true;plate.userData.furniture=face.userData.furniture=true;
  items.forEach((o,i)=>{const h=dimension(o.height,1),w=dimension(o.width,.8),depth=dimension(o.length,.045),baseY=(grounded&&Number.isFinite(o.groundY)?o.groundY:o.p[1])+Number(o.zOffset??0);dummy.position.set(o.p[0],baseY+h/2,o.p[2]);dummy.rotation.set(Number(o.pitch??0),Number(o.heading)||0,Number(o.roll??0));dummy.scale.set(depth,h,w);dummy.updateMatrix();plate.setMatrixAt(i,dummy.matrix);face.setMatrixAt(i,dummy.matrix);});plate.computeBoundingSphere();face.computeBoundingSphere();group.add(plate,face);
 }return sources.length;
}
