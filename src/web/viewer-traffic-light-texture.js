import * as THREE from 'three';
export function trafficLightTexture(shape){const canvas=document.createElement('canvas');canvas.width=canvas.height=128;const c=canvas.getContext('2d');c.fillStyle='#000';c.fillRect(0,0,128,128);c.strokeStyle=c.fillStyle='#fff';c.lineWidth=13;c.lineCap='square';c.lineJoin='miter';
 if(shape==='round'){c.beginPath();c.arc(64,64,55,0,Math.PI*2);c.fill();}
 else{c.save();c.translate(64,64);if(shape==='left')c.rotate(-Math.PI/2);if(shape==='right')c.rotate(Math.PI/2);c.beginPath();if(shape==='uturn'){c.moveTo(25,39);c.lineTo(25,-15);c.bezierCurveTo(25,-44,-25,-44,-25,-15);c.lineTo(-25,25);c.stroke();c.beginPath();c.moveTo(-44,8);c.lineTo(-25,31);c.lineTo(-6,8);}else{c.moveTo(0,40);c.lineTo(0,-34);c.stroke();c.beginPath();c.moveTo(-24,-12);c.lineTo(0,-39);c.lineTo(24,-12);}c.stroke();c.restore();}
 const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;return texture;
}
