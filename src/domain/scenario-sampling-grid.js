import {displayValue,nativeValue} from './scenario-display-units.js';

const cents=value=>Math.round(value*100);
const twoDecimals=value=>Number.isFinite(value)&&Math.abs(value*100-cents(value))<1e-6;

/** The editable grid is expressed in display units. SI conversion stays lossless. */
export function samplingGrid(dimension){
 if(dimension.step===undefined)return null;
 const min=displayValue(dimension.min,dimension),max=displayValue(dimension.max,dimension);
 const step=dimension.step;
 if(!twoDecimals(min)||!twoDecimals(max)||!twoDecimals(step)||step<.05)
  throw Error('泛化上下限与步长最多两位小数，步长不得小于 0.05');
 const span=cents(max)-cents(min),stride=cents(step);
 if(span%stride!==0)throw Error('泛化范围宽度须为步长的整数倍，请核对上下限');
 if(dimension.integer&&(!Number.isInteger(nativeValue(step,dimension))))
  throw Error('整数参数步长换算后须为整数');
 const count=span/stride+1;
 if(!Number.isSafeInteger(count)||count>1e9)throw Error('泛化步长网格超过资源上限');
 return {min:cents(min),stride,count};
}

export function samplingGridValue(dimension,index){
 const grid=samplingGrid(dimension);
 return nativeValue((grid.min+Math.max(0,Math.min(grid.count-1,index))*grid.stride)/100,dimension);
}

export function quantizeGeneralizationValue(value,dimension){
 const grid=samplingGrid(dimension);
 if(!grid||!Number.isFinite(value))return value;
 return samplingGridValue(dimension,Math.round((displayValue(value,dimension)*100-grid.min)/grid.stride));
}

export function onSamplingGrid(value,dimension){
 const grid=samplingGrid(dimension);
 return !grid||Math.abs(value-quantizeGeneralizationValue(value,dimension))<1e-9;
}
