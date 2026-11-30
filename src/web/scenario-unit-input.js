import {unitText} from '/domain/scenario-display-units.js';
/** Keep untouched source precision and parameter references across UI round trips. */
export function setUnitInput(input,value,dimension){input.value=unitText(value,dimension);input.dataset.unitNative=String(value??'');input.dataset.unitDisplay=input.value;input.unitDimension=dimension;}
export function readUnitInput(input){return input.value===input.dataset.unitDisplay?input.dataset.unitNative:unitText(input.value,input.unitDimension,{native:true});}
export function nativeInputNumber(input,label='数值'){if(!input.value.trim()||!Number.isFinite(Number(input.value)))throw Error(label+'必须为有效数值');return Number(readUnitInput(input));}
