/** EPSG:3857 XYZ tiles. TMS only changes the request row number. */
export function tileCoordinate(lon,lat,z){
 if(!Number.isInteger(z)||z<0||z>20||!Number.isFinite(lon)||!Number.isFinite(lat)||Math.abs(lon)>180||Math.abs(lat)>85.05112878)throw Error('无效瓦片坐标或级别');
 const n=2**z,r=lat*Math.PI/180;return [(lon+180)/360*n,(1-Math.asinh(Math.tan(r))/Math.PI)/2*n];
}
export function tileLonLat(x,y,z){const n=2**z;return [x/n*360-180,Math.atan(Math.sinh(Math.PI*(1-2*y/n)))*180/Math.PI];}
export function tileCoverage(corners,z,max=64){const xy=corners.map(p=>tileCoordinate(p[0],p[1],z)),n=2**z,x0=Math.max(0,Math.floor(Math.min(...xy.map(p=>p[0])))),x1=Math.min(n-1,Math.floor(Math.max(...xy.map(p=>p[0])))),y0=Math.max(0,Math.floor(Math.min(...xy.map(p=>p[1])))),y1=Math.min(n-1,Math.floor(Math.max(...xy.map(p=>p[1]))));if((x1-x0+1)*(y1-y0+1)>max)throw Error('区域超过 '+max+' 张瓦片，请降低级别或缩小范围');const tiles=[];for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++)tiles.push({x,y,z});return tiles;}
export function tileURL(template,tile,tms=false){if(!['{z}','{x}','{y}'].every(s=>template.includes(s)))throw Error('地址必须包含 {z}、{x}、{y}');const url=new URL(template.replaceAll('{z}',tile.z).replaceAll('{x}',tile.x).replaceAll('{y}',tms?2**tile.z-1-tile.y:tile.y));if(!['http:','https:'].includes(url.protocol)||url.username||url.password)throw Error('请输入不含凭据的 HTTP(S) 瓦片地址');return url.href;}
