import {exclusiveAutomaticKind} from '../domain/automatic-generalization.js';
import {automationLevel,validateAutomationLevel} from '../domain/driving-automation.js';
const kinds=['nominal','danger','edge'];
export function initializeFunctionalIndex(db){db.exec(`CREATE TABLE IF NOT EXISTS functional_asset_index(asset_id TEXT PRIMARY KEY,primary_unit TEXT NOT NULL,associated TEXT NOT NULL,template_id TEXT NOT NULL,kinds TEXT NOT NULL,adapted INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS automatic_samples(plan_id TEXT NOT NULL,sample_key TEXT NOT NULL,asset_id TEXT NOT NULL UNIQUE,sample_values TEXT NOT NULL,kinds TEXT NOT NULL,PRIMARY KEY(plan_id,sample_key));`);if(!db.prepare('PRAGMA table_info(functional_asset_index)').all().some(c=>c.name==='automation_level'))db.exec("ALTER TABLE functional_asset_index ADD COLUMN automation_level TEXT NOT NULL DEFAULT ''");db.exec('CREATE INDEX IF NOT EXISTS functional_level_template ON functional_asset_index(automation_level,template_id)');}
export function updateFunctionalIndex(db,value){
 db.prepare('DELETE FROM functional_asset_index WHERE asset_id=?').run(value.id);
 if(!value.deletedAt)db.prepare('DELETE FROM automatic_samples WHERE asset_id=?').run(value.id);
 if(value.deletedAt||value.isSource||value.entry?.isSource||!kinds.includes(value.kind))return;
 const f=value.functional??value.entry?.functional??{},selected=exclusiveAutomaticKind(f.classifications??[value.kind]),labels=selected?[selected]:[];
 const entry=value.entry??{},adapted=(value.status??entry.status)==='adapted'&&!value.sourceStale&&!entry.sourceStale&&(value.adaptationStatus??entry.adaptationStatus)!=='stale';
 db.prepare('INSERT INTO functional_asset_index(asset_id,primary_unit,associated,template_id,kinds,adapted,automation_level) VALUES(?,?,?,?,?,?,?)').run(value.id,f.primaryUnitId??'',JSON.stringify(f.associatedUnitIds??[]),value.templateId??'',JSON.stringify(labels),Number(adapted),automationLevel(f.automationLevel));
 const current=adapted&&entry.admission?.accepted===true&&value.recovery?.qualified!==false;
 if(current&&f.planId&&f.sampleKey&&labels.length)db.prepare('INSERT INTO automatic_samples VALUES(?,?,?,?,?) ON CONFLICT(plan_id,sample_key) DO UPDATE SET asset_id=excluded.asset_id,sample_values=excluded.sample_values,kinds=excluded.kinds').run(f.planId,f.sampleKey,value.id,JSON.stringify(entry.values??{}),JSON.stringify(labels));
}
export function functionalStatistics(db,{associated=false,templateId='',level=''}={}){
 if(level!=='unspecified')validateAutomationLevel(level);const clauses=[],args=[];if(templateId){clauses.push('template_id=?');args.push(templateId);}const baseWhere=clauses.length?' WHERE '+clauses.join(' AND '):'',levelCounts=db.prepare('SELECT automation_level AS level,COUNT(*) AS total,SUM(adapted) AS adapted FROM functional_asset_index'+baseWhere+' GROUP BY automation_level').all(...args);
 if(level){clauses.push('automation_level=?');args.push(level==='unspecified'?'':level);}
 const groups=new Map();for(const row of db.prepare('SELECT * FROM functional_asset_index'+(clauses.length?' WHERE '+clauses.join(' AND '):'')).all(...args)){for(const id of new Set(associated?[row.primary_unit,...JSON.parse(row.associated)]:[row.primary_unit])){if(!groups.has(id))groups.set(id,{id,total:0,nominal:0,danger:0,edge:0,adapted:0,templates:new Set()});const group=groups.get(id);group.total++;group.adapted+=row.adapted;group.templates.add(row.template_id);const kind=exclusiveAutomaticKind(JSON.parse(row.kinds));if(kind)group[kind]++;}}
 return {associated,level,levelCounts,groups:[...groups.values()].map(g=>({...g,templates:g.templates.size}))};
}
