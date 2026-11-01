import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {dirname} from 'node:path';
import {buildRouteGraph} from '../src/domain/viewer-route.js';
import {parseViewerRoad} from '../src/domain/viewer-map.js';
import {parseXml,children} from '../src/domain/xml-lite.js';

const directory=process.argv[2]??'src/web/templates';
const destination=process.argv[3]??'output/template-review/connectivity-audit.json';
const catalog=JSON.parse(await readFile(directory+'/source-catalog.json','utf8'));
const selected=process.argv[4]==='all'?catalog.templates.map(t=>t.id):catalog.expansionAnalysis.addedTemplateIds;
const report=[];
for(const id of selected){
 const template=JSON.parse(await readFile(directory+'/'+id+'.json','utf8'));
 const root=parseXml(template.xml),roads=children(root,'road').map(parseViewerRoad),junctions=children(root,'junction');
 const graph=buildRouteGraph(roads,junctions);
 const codes={};for(const issue of graph.diagnostics.filter(d=>d.severity==='error'))codes[issue.code]=(codes[issue.code]??0)+1;
 const detail={id,issueCount:graph.issueCount,openCount:graph.openCount,codes,diagnostics:graph.diagnostics};
 report.push(detail);console.log(JSON.stringify({id,issueCount:detail.issueCount,openCount:detail.openCount,codes}));
}
await mkdir(dirname(destination),{recursive:true});
await writeFile(destination,JSON.stringify({templates:report},null,2));
