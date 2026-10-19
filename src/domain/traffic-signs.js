/** Explicit semantic labels and documented country/catalog codes, never bare numeric guesses. */
const label=o=>[o.name,o.type,o.subtype,o.subType,o.text].filter(Boolean).join(' ').replace(/[_-]/g,' ').toLowerCase();
const positive=v=>Number.isFinite(Number(v))&&Number(v)>0&&Number(v)<=300?Number(v):null;
export const configuredTrafficSignKinds=Object.freeze(['speed-limit','minimum-speed','no-entry','prohibited','no-parking','no-stopping','stop','yield','parking','turn-left','turn-right','straight','warning','unknown']);
export function resolveTrafficSign(o){
 const text=label(o),country=String(o.country??'').toUpperCase(),type=String(o.type??''),subtype=String(o.subtype??o.subType??''),cn=['CN','CHN','CHINA'].includes(country),de=['DE','DEU','GERMANY','OPENDRIVE'].includes(country),us=['US','USA','UNITED STATES'].includes(country);
 if(o.atlasTrafficKind==='light')return {kind:'unknown',shape:'rectangle',value:null,unit:'',country,origin:'Atlas configuration',key:['unknown','light',country,type,subtype].join(':')};
 let kind=null,shape='rectangle',value=null,origin='semantic';
 const configured=configuredTrafficSignKinds.includes(o.atlasTrafficSign);
 if(configured){kind=o.atlasTrafficSign;origin='Atlas configuration';}
 if(!configured&&/stop\s*line|停止线|(?:no|end|解除|禁止).*?(?:turn|speed|转|限速)/.test(text))return {kind:'unknown',shape:'rectangle',value:null,unit:o.unit??'',country,origin:'unresolved',key:['unknown',country,type,subtype].join(':')};
 if(!kind&&/minimum\s*speed|min\s*speed|最低限速/.test(text))kind='minimum-speed';
 else if(!kind&&/speed\s*limit|maximum\s*speed|max\s*speed|限速|最高速度/.test(text))kind='speed-limit';
 else if(!kind&&/no\s*stop(?:ping)?|禁止(?:(?:一切|所有)?车辆)?(?:(?:临时(?:或|和)长时|长时(?:或|和)临时))?停(?:车|放)|禁止(?:(?:一切|所有)?车辆)?临时停|禁停/.test(text))kind='no-stopping';
 else if(!kind&&/no\s*parking|禁止(?:(?:一切|所有)?车辆)?长(?:时|时间)停/.test(text))kind='no-parking';
 else if(!kind&&/\bstop\b|stopsign|停车让行|停止标志/.test(text))kind='stop';
 else if(!kind&&/give\s*way|\byield\b|减速让行/.test(text))kind='yield';
 else if(!kind&&/no\s*entry|禁止驶入/.test(text))kind='no-entry';
 else if(!kind&&/prohibited|no\s*traffic|road\s*closed|禁止通行|禁行/.test(text))kind='prohibited';
 else if(!kind&&/turn\s*left|左转/.test(text))kind='turn-left';
 else if(!kind&&/turn\s*right|右转/.test(text))kind='turn-right';
 else if(!kind&&/go\s*straight|straight\s*only|直行/.test(text))kind='straight';
 else if(!kind&&/parking|停车场/.test(text))kind='parking';
 else if(!kind&&/warning|danger|警告|急弯|注意/.test(text))kind='warning';
 if(!kind&&de){kind=({'274':'speed-limit','275':'minimum-speed','206':'stop','205':'yield','267':'no-entry','314':'parking'})[type]??null;origin='DE catalog';}
 if(!kind&&us){kind=({'R2-1':'speed-limit','R1-1':'stop','R1-2':'yield','R5-1':'no-entry'})[type.toUpperCase()]??null;origin='US MUTCD';}
 if(!kind&&cn){kind=({'1010203800001413':'speed-limit','1010301500002413':'minimum-speed','1010200100001914':'stop','1010200200002012':'yield','1010200500001513':'no-entry','1010300100002413':'straight','1010300200002413':'turn-left','1010300300002413':'turn-right','1010302111002416':'parking'})[type]??null;origin='TAD Sim catalog';}
 if(kind==='speed-limit'||kind==='minimum-speed'){
  const named=text.match(/(?:speed\s*limit|maximum\s*speed|minimum\s*speed|max\s*speed|min\s*speed|限速|最高速度)\s*[:：]?\s*(\d+(?:\.\d+)?)/);
  value=positive(o.value)??(!configured?positive(named?.[1]):null);if(value===null&&!configured&&cn&&['1010203800001413','1010301500002413'].includes(type))value=positive(subtype);
 }
 if(['speed-limit','minimum-speed','no-entry','prohibited','no-parking','no-stopping','turn-left','turn-right','straight'].includes(kind))shape=us&&kind==='speed-limit'?'rectangle':'circle';
 if(kind==='stop')shape='octagon';if(kind==='yield')shape='yield';if(kind==='warning')shape='triangle';if(kind==='parking')shape='square';
 return {kind:kind??'unknown',shape,value,unit:o.unit??(us?'mph':cn||de?'km/h':''),country,origin:kind?origin:'unresolved',key:[kind??'unknown',shape,value,o.unit??'',country,kind?null:type,kind?null:subtype].join(':')};
}
