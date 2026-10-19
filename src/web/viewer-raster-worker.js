importScripts('/vendor/geotiff.js','/vendor/proj4.js');
const rawFetch=self.fetch.bind(self);let transferred=0,lastFailure=null;
// Retry bounded public COG chunks, not the entire compressed tile transfer.
async function rangePart(input,options,start,end){
 let failure;for(let attempt=0;attempt<3;attempt++)try{
  const headers=new Headers(options.headers);headers.set('Range',`bytes=${start}-${end}`);
  const response=await rawFetch(input,{...options,headers,credentials:'omit',signal:AbortSignal.timeout(60000)});
  if(response.status!==206){const detail=await response.text();let message='';try{message=JSON.parse(detail).error??'';}catch{}throw Error(`GeoTIFF 分块 HTTP ${response.status}${message?'：'+message:''}`);}
  const match=/^bytes (\d+)-(\d+)\/(\d+)$/.exec(response.headers.get('content-range')??'');
  if(!match||Number(match[1])!==start||Number(match[2])>end){await response.body?.cancel();throw Error('无效 GeoTIFF Range 响应');}
  const bytes=new Uint8Array(await response.arrayBuffer());if(bytes.length!==Number(match[2])-start+1)throw Error('GeoTIFF 分块不完整');
  transferred+=bytes.length;if(transferred>256*1024*1024)throw Error('在线分块超过 256 MiB');
  self.postMessage({progress:`正在读取像元分块 · ${(transferred/1048576).toFixed(2)} MiB`});return {bytes,total:Number(match[3])};
 }catch(e){failure=e;if(transferred>256*1024*1024)throw e;if(attempt<2)self.postMessage({progress:`分块请求重试 ${attempt+1}/2…`});}
 lastFailure=`字节 ${start}–${end}，重试 3 次后仍失败：${['TimeoutError','AbortError'].includes(failure.name)?'连接或接收超时（60 秒）':failure.message}`;throw Error(lastFailure);
}
self.fetch=async(input,options={})=>{
 const range=new Headers(options.headers).get('Range'),match=/^bytes=(\d+)-(\d+)$/.exec(range??'');
 if(String(input).includes('/api/open-raster?')&&match){
  const start=Number(match[1]),requestedEnd=Number(match[2]),step=128*1024;if(requestedEnd-start+1>256*1024*1024)throw Error('合并请求超过 256 MiB');
  const first=await rangePart(input,options,start,Math.min(requestedEnd,start+step-1)),end=Math.min(requestedEnd,first.total-1),output=new Uint8Array(end-start+1);output.set(first.bytes);let cursor=start+first.bytes.length;
  await Promise.all(Array.from({length:3},async()=>{while(cursor<=end){const at=cursor;cursor+=step;const part=await rangePart(input,options,at,Math.min(end,at+step-1));output.set(part.bytes,at-start);}}));
  return new Response(output,{status:206,headers:{'content-type':'image/tiff','content-length':String(output.length),'content-range':`bytes ${start}-${end}/${first.total}`}});
 }
 const response=await rawFetch(input,{...options,credentials:'omit',signal:AbortSignal.timeout(60000)});if(range&&response.status!==206){await response.body?.cancel();throw Error('在线文件不支持 HTTP Range，请下载裁剪后导入');}const length=Number(response.headers.get('content-length')??0);transferred+=length;if(transferred>256*1024*1024){await response.body?.cancel();throw Error('在线分块超过 256 MiB');}return response;
};
self.onmessage=async({data:{file,elevation,url,bbox,sourceCRS}})=>{try{
 if(file?.size>256*1024*1024)throw Error('栅格超过 256 MiB，请裁剪后导入');
 self.postMessage({progress:'读取 GeoTIFF 元数据…'});
 const tiff=url?await GeoTIFF.fromUrl(url,{allowFullFile:false}):await GeoTIFF.fromBlob(file),image=await tiff.getImage(),keys=image.getGeoKeys(),fd=image.getFileDirectory();
 if(fd.ModelTransformation)throw Error('旋转栅格请先重投影为北向上 GeoTIFF');
 const origin=image.getOrigin(),resolution=image.getResolution();
 if(!(resolution[0]>0&&resolution[1]<0))throw Error('需要北向上栅格');
 let window=[0,0,image.getWidth(),image.getHeight()];if(url&&bbox){let crs=sourceCRS,code=keys.ProjectedCSTypeGeoKey??keys.GeographicTypeGeoKey;if(!crs&&code){if((code>=32601&&code<=32660)||(code>=32701&&code<=32760))crs=`+proj=utm +zone=${code%100} ${code>=32700?'+south':''} +datum=WGS84 +units=m`;else crs='EPSG:'+code;}if(!crs)throw Error('无法识别源 CRS');const convert=proj4('EPSG:4326',crs),points=[];for(let i=0;i<=8;i++){const t=i/8;for(const p of [[bbox[0]+(bbox[2]-bbox[0])*t,bbox[1]],[bbox[0]+(bbox[2]-bbox[0])*t,bbox[3]],[bbox[0],bbox[1]+(bbox[3]-bbox[1])*t],[bbox[2],bbox[1]+(bbox[3]-bbox[1])*t]])points.push(convert.forward(p));}const xs=points.map(p=>(p[0]-origin[0])/resolution[0]),ys=points.map(p=>(p[1]-origin[1])/resolution[1]);window=[Math.max(0,Math.floor(Math.min(...xs))),Math.max(0,Math.floor(Math.min(...ys))),Math.min(image.getWidth(),Math.ceil(Math.max(...xs))),Math.min(image.getHeight(),Math.ceil(Math.max(...ys)))];if(window[2]<=window[0]||window[3]<=window[1])throw Error('当前区域与数据不相交');}
 if((window[2]-window[0])*(window[3]-window[1])>64000000)throw Error('栅格超过 6400 万像素，请裁剪或降采样');
 const limit=elevation?192:1536,scale=Math.min(1,limit/Math.max(window[2]-window[0],window[3]-window[1])),width=Math.max(2,Math.round((window[2]-window[0])*scale)),height=Math.max(2,Math.round((window[3]-window[1])*scale));
 self.postMessage({progress:'按区域读取像元分块…'});
 const pixels=elevation?await image.readRasters({window,width,height,samples:[0],interleave:true}):await image.readRGB({window,width,height,interleave:true});
 self.postMessage({transferred,width,height,pixels,keys,bbox:[origin[0]+window[0]*resolution[0],origin[1]+window[3]*resolution[1],origin[0]+window[2]*resolution[0],origin[1]+window[1]*resolution[1]],nodata:image.getGDALNoData(),elevation},[pixels.buffer]);
 }catch(e){self.postMessage({error:lastFailure??e.message,transferred});}};
