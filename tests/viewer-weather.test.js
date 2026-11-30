import test from 'node:test';
import assert from 'node:assert/strict';
import {scenarioWeatherTimeline,sampleScenarioWeather,sunDirection,windVector,weatherPreset,normalizeWeather,RENDER_PROFILES,precipitationSurface} from '../src/domain/viewer-weather.js';

const env=(body,time=0)=>({time,xml:'<EnvironmentAction><Environment name="weather">'+body+'</Environment></EnvironmentAction>'});
test('retained environment playback resolves parameters, radians, precipitation units and declared event times',()=>{
 const first=env('<TimeOfDay animation="false" dateTime="2026-11-28T23:30:00"/><Weather fractionalCloudCover="eightOktas"><Sun elevation="$height" azimuth="1.5707963267948966"/><Fog visualRange="$visibility"/><Precipitation precipitationType="rain" precipitationIntensity="15"/><Wind speed="4" direction="3.141592653589793"/></Weather>');
 const later=env('<Weather><Sun elevation="0.5" azimuth="2"/><Fog visualRange="900"/><Precipitation precipitationType="snow" intensity="0.8"/></Weather>',8),run={replayInputs:{parameters:[{name:'height',value:'-0.3'},{name:'visibility',value:'160'}],environmentInit:[first.xml],environmentEvents:[later]}},before=JSON.stringify(run),rows=scenarioWeatherTimeline(run);
 const rain=sampleScenarioWeather(rows,7.999).values;assert.equal(rain.weather,'rain');assert.equal(rain.period,'night');assert.equal(rain.precipitation,.5);assert.equal(rain.visibility,160);assert.equal(rain.sunAzimuth,90);assert.equal(rain.windDirection,180);assert.equal(rain.wetness,Math.sqrt(.5));assert.equal(rain.puddles,.25);
 const snow=sampleScenarioWeather(rows,8).values;assert.equal(snow.weather,'snow');assert.equal(snow.precipitation,.8);assert.equal(snow.snow,.8);assert.equal(snow.wetness,0);assert.equal(snow.visibility,900);assert.equal(sampleScenarioWeather(rows,0).values.weather,'rain');assert.equal(JSON.stringify(run),before);
 assert.equal(scenarioWeatherTimeline(run),rows);
});
test('missing and unresolved inputs remain defaults with warnings, not inferred rain from low friction',()=>{
 assert.equal(sampleScenarioWeather([],0).source,'display-default');const rows=scenarioWeatherTimeline({replayInputs:{environmentInit:[env('<RoadCondition frictionScaleFactor="0.2"/><Weather><Fog visualRange="$missing"/></Weather>').xml,'<EnvironmentAction><CatalogReference catalogName="Environments" entryName="night"/></EnvironmentAction>']}});
 const value=sampleScenarioWeather(rows).values;assert.equal(value.weather,'clear');assert.equal(value.visibility,30000);assert(sampleScenarioWeather(rows).warnings.length);assert.equal(value.wetness,0);
});
test('zero solar elevation, dry precipitation and explicit sun survive daylight animation',()=>{
 const row=env('<TimeOfDay animation="true" dateTime="2026-11-28T06:00:00"/><Weather><Sun elevation="0" azimuth="0"/><Precipitation precipitationType="dry" intensity="0"/></Weather>');const timeline=scenarioWeatherTimeline({replayInputs:{environmentInit:[row.xml]}});assert.equal(sampleScenarioWeather(timeline,7200).values.sunElevation,0);assert.equal(sampleScenarioWeather(timeline,0).values.precipitation,0);
 const animated=scenarioWeatherTimeline({replayInputs:{environmentInit:[env('<TimeOfDay animation="true" dateTime="2026-11-28T06:00:00"/>').xml]}});assert(sampleScenarioWeather(animated,3600).values.sunElevation>0);assert(sampleScenarioWeather(animated,3600).warnings.some(w=>w.includes('示意')));
});
test('north/east mapping, finite controls and explicit bounded rendering budgets',()=>{
 assert.equal(windVector(0)[0],1);assert(Math.abs(windVector(0)[1])<1e-12);assert(Math.abs(windVector(90)[1]+1)<1e-12);
 assert.deepEqual(sunDirection(0,0),[0,0,-1]);assert(Math.abs(sunDirection(0,90)[0]-1)<1e-12);assert(Math.abs(sunDirection(90,0)[1]-1)<1e-12);const value=normalizeWeather({visibility:0,clouds:5,exposure:Infinity,windSpeed:-10});assert.equal(value.visibility,1);assert.equal(value.clouds,1);assert.equal(value.exposure,.8);assert.equal(value.windSpeed,0);assert.equal(weatherPreset('night','rain').period,'night');assert.equal(weatherPreset('day','snow').snow,.6);
 assert.equal(RENDER_PROFILES.performance.particles,0);assert.equal(RENDER_PROFILES.engineering.reflections,false);assert(RENDER_PROFILES.quality.particles<=4000);assert(RENDER_PROFILES.quality.pixelRatio<=1.75);
});

test('precipitation coating scales monotonically, clears at zero and preserves render-only defaults',()=>{
 for(const weather of ['rain','snow']){const zero=precipitationSurface(weather,0),light=precipitationSurface(weather,.2),strong=precipitationSurface(weather,.9);assert.deepEqual(zero,{wetness:0,puddles:0,snow:0});for(const key of Object.keys(zero))assert(strong[key]>=light[key]);}
 assert.deepEqual(precipitationSurface('clear',1),{wetness:0,puddles:0,snow:0});assert.deepEqual(precipitationSurface('rain',Infinity),{wetness:0,puddles:0,snow:0});assert.equal(normalizeWeather({}).nightBrightness,1);assert.equal(normalizeWeather({nightBrightness:10}).nightBrightness,2);assert.equal(RENDER_PROFILES.quality.puddleReflectionSize,256);assert.equal(RENDER_PROFILES.balanced.puddleReflectionSize,0);
});
