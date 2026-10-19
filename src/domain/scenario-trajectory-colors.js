import {editableScenarioActors} from './scenario-trajectory-edit.js';

const PALETTE=['#ff7393','#aa9cff','#ffad67','#72afff','#92d770','#e894dc','#8cd9c5','#dfaa83','#c2c7ff','#d3d878','#f59eac','#92c5df'];
function compareNames(a,b){
 const left=Array.from(a,c=>c.codePointAt(0)),right=Array.from(b,c=>c.codePointAt(0));
 for(let i=0;i<Math.min(left.length,right.length);i++)if(left[i]!==right[i])return left[i]-right[i];
 return left.length-right.length;
}
function extraColor(index){
 const hue=(index*137.507764+337)%360,saturation=.68,lightness=.7;
 const chroma=(1-Math.abs(2*lightness-1))*saturation,x=chroma*(1-Math.abs(hue/60%2-1)),m=lightness-chroma/2;
 const components=hue<60?[chroma,x,0]:hue<120?[x,chroma,0]:hue<180?[0,chroma,x]:hue<240?[0,x,chroma]:hue<300?[x,0,chroma]:[chroma,0,x];
 return '#'+components.map(value=>Math.round((value+m)*255).toString(16).padStart(2,'0')).join('');
}

/** Name ordering gives every editable actor a stable colour throughout the same adapted run. */
export function scenarioTrajectoryColor(run,name){
 const names=[...new Set(editableScenarioActors(run).map(actor=>actor.name).filter(value=>typeof value==='string'))].sort(compareNames);
 const index=names.indexOf(name);return index<0?'#c5d2db':PALETTE[index]??extraColor(index);
}
