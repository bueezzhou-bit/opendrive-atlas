function finitePoint(value){if(!Array.isArray(value)||value.length!==3||!value.every(Number.isFinite))throw Error('坐标必须包含三个有限数值');return value;}

/** Viewer axes are [east, up, south], with a floating scene origin. */
export function scenePointToMap(point,origin){
 finitePoint(point);finitePoint(origin);return finitePoint([point[0]+origin[0],-point[2]-origin[2],point[1]+origin[1]]);
}
export function pointDisplacement(a,b,origin){
 const from=scenePointToMap(a,origin),to=scenePointToMap(b,origin);
 // Subtract local coordinates before adding a large origin to retain small displacements.
 const x=b[0]-a[0],y=a[2]-b[2],z=b[1]-a[1];
 finitePoint([x,y,z]);
 return {from,to,x,y,z,horizontal:Math.hypot(x,y),distance:Math.hypot(x,y,z)};
}
