/** Only explicit labels and the documented TAD Sim catalog determine arrow lenses. */
export function isCatalogTrafficLight(o){const country=String(o.country??'').toUpperCase();return ['CN','CHN','CHINA','OPENDRIVE'].includes(country)&&(['1000001','1000003','1000011','1000021'].includes(String(o.type))||country==='OPENDRIVE'&&['1000020','1000008','1000012','1000022','1000023'].includes(String(o.type)));}
export function resolveTrafficLight(o){
 if(['round','left','right','straight','uturn','countdown'].includes(o.atlasTrafficFace))return o.atlasTrafficFace;
 if(o.atlasCountdownDevice===true||/countdown[\s_-]*(?:timer|display)|倒计时/i.test(o.name??''))return 'countdown';
 if(String(o.country??'').toUpperCase()==='OPENDRIVE'&&String(o.type)==='1000023')return 'lane-cross';
 if(String(o.country??'').toUpperCase()==='OPENDRIVE'&&String(o.type)==='1000021')return 'lane-down';
 const label=[o.name,o.subtype,o.subType].filter(Boolean).join(' ').replace(/[_-]/g,' ').toLowerCase();
 if(/round|omnidirectional|圆灯|圆筒/.test(label))return 'round';
 if(/arrow|箭头/.test(label))return /left|左/.test(label)?'left':/right|右/.test(label)?'right':/u\s*turn|掉头/.test(label)?'uturn':'straight';
 if(isCatalogTrafficLight(o)&&['1000011','1000021'].includes(String(o.type)))return ({10:'left',20:'right',30:'straight',70:'uturn'})[o.subtype??o.subType]??'round';
 return 'round';
}
