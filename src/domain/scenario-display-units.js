const numeric=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
export const isSpeedDimension=d=>d?.unit==='m/s'&&!['mixed','partial','unknown'].includes(d.sourceEvidence?.unitStatus??d.unitStatus);
export const displayUnit=d=>isSpeedDimension(d)?'km/h':d?.unit??'';
export function displayValue(value,d){return isSpeedDimension(d)&&typeof value==='number'&&Number.isFinite(value)?value*3.6:value;}
export function nativeValue(value,d){return isSpeedDimension(d)&&typeof value==='number'&&Number.isFinite(value)?value/3.6:value;}
export function unitText(value,d,{native=false}={}){if(!isSpeedDimension(d)||!numeric.test(String(value).trim()))return String(value??'');const number=Number(value),result=native?number/3.6:number*3.6;return Number.isFinite(result)?String(Number(result.toPrecision(15))):String(value);}
export function empiricalText(value,d,{native=false}={}){return String(value).split(/([,，;；\n])/).map(token=>/^[,，;；\n]$/.test(token)?token:token.replace(/^(\s*)([^:：]+)([:：]|$)/,(_,space,value,separator)=>space+unitText(value,d,{native})+separator)).join('');}

/** Dynamic relative-speed modes are resolved from the actual action, never its name. */
export function actionDisplayDimension(field,fields,values={},parameters={}){
 if(field.unit==='delta：m/s；factor：倍数'){const mode=fields.find(f=>f.attribute==='speedTargetValueType');let value=values[mode?.key]??mode?.value;const seen=new Set();while(/^\$\w+$/.test(value)&&!seen.has(value)){seen.add(value);value=parameters[value.slice(1)];}return {unit:value==='delta'?'m/s':value==='factor'?'倍数':field.unit};}
 return {unit:field.unit??''};
}
