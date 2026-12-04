import {parseXml,child,descendants} from './xml-lite.js';

export const RENDER_PROFILES=Object.freeze({
 performance:{pixelRatio:1,maxFps:30,cloudSteps:0,particles:0,shadowSize:0,reflections:false,puddleReflectionSize:0},
 balanced:{pixelRatio:1.25,maxFps:45,cloudSteps:1,particles:1100,shadowSize:1024,reflections:true,puddleReflectionSize:0},
 quality:{pixelRatio:1.75,maxFps:60,cloudSteps:8,particles:4000,shadowSize:2048,reflections:true,puddleReflectionSize:256},
 engineering:{pixelRatio:1,maxFps:30,cloudSteps:0,particles:0,shadowSize:0,reflections:false,puddleReflectionSize:0}
});
export const WEATHER_DEFAULTS=Object.freeze({period:'day',weather:'clear',sunElevation:45,sunAzimuth:135,clouds:.25,precipitation:0,visibility:30000,windSpeed:3,windDirection:0,turbidity:2.5,rayleigh:2,exposure:.8,nightBrightness:1,wetness:0,puddles:0,snow:0});
const clamp=(x,min,max)=>Math.max(min,Math.min(max,x));
const limits={sunElevation:[-90,90],sunAzimuth:[0,360],clouds:[0,1],precipitation:[0,1],visibility:[1,100000],windSpeed:[0,60],windDirection:[0,360],turbidity:[1,20],rayleigh:[.1,5],exposure:[.1,2.5],nightBrightness:[0,2],wetness:[0,1],puddles:[0,1],snow:[0,1]};
/** Instantaneous appearance coefficients, not water depth or accumulated snow mass. */
export function precipitationSurface(weather,intensity){const amount=Number.isFinite(Number(intensity))?clamp(Number(intensity),0,1):0;return {wetness:weather==='rain'?Math.sqrt(amount):0,puddles:weather==='rain'?amount*amount:0,snow:weather==='snow'?amount:0};}
export function normalizeWeather(input={}){const out={...WEATHER_DEFAULTS};for(const [key,[min,max]]of Object.entries(limits)){const value=Number(input[key]);if(input[key]!==null&&input[key]!==''&&Number.isFinite(value))out[key]=clamp(value,min,max);}out.period=['day','dawn','afternoon','sunset','night'].includes(input.period)?input.period:out.period;out.weather=['clear','cloudy','rain','snow','fog'].includes(input.weather)?input.weather:out.weather;return out;}
export function weatherPreset(period='day',weather='clear'){
 const sun={day:[45,135],dawn:[5,85],afternoon:[32,225],sunset:[4,265],night:[-24,330]}[period]??[45,135],w={clear:{},cloudy:{clouds:.86,turbidity:5},rain:{clouds:.98,precipitation:.65,visibility:2500,turbidity:8,wetness:1},snow:{clouds:.92,precipitation:.6,visibility:1200,turbidity:6,snow:.75},fog:{clouds:.65,visibility:180,turbidity:12}}[weather]??{};
 return normalizeWeather({...WEATHER_DEFAULTS,...w,...precipitationSurface(weather,w.precipitation??0),period,weather,sunElevation:sun[0],sunAzimuth:sun[1]});
}
export function weatherPeriod(elevation,azimuth=135){return elevation< -6?'night':elevation<12?(azimuth<180?'dawn':'sunset'):'day';}
/** Source azimuth is clockwise from north. Viewer coordinates: east +X, up +Y, north -Z. */
export function sunDirection(elevation,azimuth){const e=elevation*Math.PI/180,a=azimuth*Math.PI/180;return [Math.cos(e)*Math.sin(a),Math.sin(e),-Math.cos(e)*Math.cos(a)];}
/** OpenSCENARIO wind is the target world heading (east=0), unlike solar azimuth. */
export function windVector(degrees){const a=degrees*Math.PI/180;return [Math.cos(a),-Math.sin(a)];}
const cache=new WeakMap();
/** Only retained, executed EnvironmentAction timestamps are eligible. No trigger-time guessing. */
export function scenarioWeatherTimeline(run){
 const inputs=run?.replayInputs;if(!inputs)return [];if(cache.has(inputs))return cache.get(inputs);
 const parameters=new Map((inputs.parameters??[]).map(p=>[p.name,p.value]));
 const resolve=value=>{const visited=new Set();while(/^\$\w+$/.test(value??'')){const key=value.slice(1);if(visited.has(key)||!parameters.has(key))return null;visited.add(key);value=parameters.get(key);}return value;};
 const number=value=>{const text=resolve(value);return text!==undefined&&text!==null&&text!==''&&Number.isFinite(Number(text))?Number(text):null;},rows=[];
 for(const item of [...(inputs.environmentInit??[]).map(xml=>({time:0,xml})),...(inputs.environmentEvents??[])]){
  if(!Number.isFinite(item.time)||item.time<0)continue;
  try{const root=parseXml(item.xml),environment=child(root,'Environment');if(!environment){rows.push({time:item.time,values:{},warnings:['环境目录引用尚未解析，缺失项使用显示默认值']});continue;}
   const weather=child(environment,'Weather'),sun=child(weather,'Sun'),fog=child(weather,'Fog'),precip=child(weather,'Precipitation'),wind=child(weather,'Wind'),tod=child(environment,'TimeOfDay'),values={},warnings=[];
   const elevation=number(sun?.attributes.elevation),azimuth=number(sun?.attributes.azimuth),cloud=resolve(weather?.attributes.fractionalCloudCover??weather?.attributes.cloudState),cover={zeroOktas:0,oneOktas:.125,twoOktas:.25,threeOktas:.375,fourOktas:.5,fiveOktas:.625,sixOktas:.75,sevenOktas:.875,eightOktas:1,skyOff:1,free:0,cloudy:.5,overcast:1,rainy:1};
   let dateTime=resolve(tod?.attributes.dateTime),clock=null;if(typeof dateTime==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(dateTime)){const hour=Number(dateTime.slice(11,13)),minute=Number(dateTime.slice(14,16)),second=Number(dateTime.slice(17,19)||0);if(hour<24&&minute<60&&second<60)clock=hour+minute/60+second/3600;}
   if(elevation!==null)values.sunElevation=elevation*180/Math.PI;if(azimuth!==null)values.sunAzimuth=((azimuth*180/Math.PI)%360+360)%360;
   if(clock!==null){const theta=(clock-6)/12*Math.PI;if(elevation===null)values.sunElevation=55*Math.sin(theta);if(azimuth===null)values.sunAzimuth=((clock/24*360)%360+360)%360;if(elevation===null||azimuth===null)warnings.push('未声明完整太阳角度，按时刻示意；非地理位置太阳历算');}
   if(Object.hasOwn(cover,cloud)){values.clouds=cover[cloud];values.weather=values.clouds>.7?'cloudy':'clear';}
   const visibility=number(fog?.attributes.visualRange);if(visibility!==null&&visibility>0){values.visibility=visibility;if(visibility<1000)values.weather='fog';}
   const type=resolve(precip?.attributes.precipitationType),rate=number(precip?.attributes.precipitationIntensity),legacy=number(precip?.attributes.intensity);
   if(type==='dry'){values.precipitation=0;Object.assign(values,precipitationSurface('dry',0));}
   else if(['rain','snow'].includes(type)){values.weather=type;values.precipitation=rate!==null?clamp(rate/30,0,1):legacy!==null?clamp(legacy,0,1):.5;Object.assign(values,precipitationSurface(type,values.precipitation));}
   const speed=number(wind?.attributes.speed),direction=number(wind?.attributes.direction);if(speed!==null)values.windSpeed=speed;if(direction!==null)values.windDirection=((direction*180/Math.PI)%360+360)%360;
   if(elevation===null&&clock===null)warnings.push('未声明可解析的太阳高度或时刻，采用显示默认光照');
   rows.push({time:item.time,values,warnings,clock,animate:resolve(tod?.attributes.animation)==='true',explicitSun:elevation!==null,dateTime:dateTime??null,source:'retained-executed-environment'});
  }catch{rows.push({time:item.time,values:{},warnings:['环境定义无法解析，采用显示默认值']});}
 }
 rows.sort((a,b)=>a.time-b.time);cache.set(inputs,rows);return rows;
}
export function sampleScenarioWeather(rows,time=0){
 let selected=null,values={...WEATHER_DEFAULTS};for(const row of rows){if(row.time>time)break;values={...values,...row.values};selected=row;}
 if(!selected)return {values:WEATHER_DEFAULTS,source:'display-default',warnings:['场景未提供当前时刻的环境输入']};
 if(selected.animate&&selected.clock!==null&&!selected.explicitSun){const hour=(selected.clock+Math.max(0,time-selected.time)/3600)%24;values.sunElevation=55*Math.sin((hour-6)/12*Math.PI);values.sunAzimuth=hour/24*360;}
 values.period=weatherPeriod(values.sunElevation,values.sunAzimuth);Object.assign(values,precipitationSurface(values.weather,values.precipitation));return {values:normalizeWeather(values),source:selected.source,warnings:selected.warnings,dateTime:selected.dateTime};
}
