import {productUnitEvidence} from '/domain/functional-framework.js';
const $=id=>document.getElementById(id),node=(tag,text)=>{const e=document.createElement(tag);e.textContent=text;return e;};
try{
 const response=await fetch('/assets/functional-framework.json',{cache:'no-cache'});if(!response.ok)throw Error('新版功能目录读取失败');const data=await response.json();
 for(const name of new Set(data.units.map(u=>u.category)))$('category').append(new Option(name,name));
 function products(){const previous=$('product').value;$('product').replaceChildren(new Option('全部产品',''),...data.products.filter(p=>p.defined&&(!$('level').value||p.level===$('level').value)).map(p=>new Option(p.level+' · '+p.name.replaceAll('\n',''),p.id)));if([...$('product').options].some(o=>o.value===previous))$('product').value=previous;render();}
 function render(){const term=$('search').value.trim(),product=$('product').value,scope=data.products.filter(p=>p.defined&&(!$('level').value||p.level===$('level').value)&&(!product||p.id===product));let count=0;$('units').replaceChildren();
  for(const unit of data.units){if($('category').value&&unit.category!==$('category').value||term&&![unit.name,unit.family,...unit.capabilities.map(c=>c.name)].some(x=>x.includes(term)))continue;
   const links=scope.map(p=>({product:p,evidence:productUnitEvidence(data,unit.id,p.id)}));if($('marked').checked&&!links.some(r=>r.evidence.sourceMark))continue;count++;
   const card=node('article','');card.append(node('h3',unit.name),node('small',unit.category+' / '+unit.family+' · 源表第'+unit.sourceRow+'行'));
   const details=node('details',''),summary=node('summary','建议能力 · '+unit.capabilities.length+'项（设计参考）'),list=node('ul','');for(const c of unit.capabilities)list.append(node('li',c.name));details.append(summary,list);card.append(details);
   const state=node('div',product?(links[0]?.evidence.sourceMark??'空白')+' · '+(links[0]?.product.name.replaceAll('\n','')??'未选择产品'):'所选产品范围：● '+links.filter(r=>r.evidence.sourceMark==='●').length+' / ○ '+links.filter(r=>r.evidence.sourceMark==='○').length+' / 未声明 '+links.filter(r=>!r.evidence.sourceMark).length);state.className='mapping';card.append(state);$('units').append(card);
  }$('count').textContent=count+' / '+data.units.length+'项最小功能单元 · 这里展示来源关系，不统计已执行覆盖';
 }
 for(const source of data.sources)$('sources').append(node('p',source.name+' · SHA-256 '+source.sha256));$('notes').textContent=data.sourceNotes;
 for(const diff of data.nameDifferences)$('differences').append(node('p','映射表第'+diff.row+'行：'+diff.original+' → 目录显示名：'+diff.canonical+'（保留原文；不改源文件）'));
 $('level').onchange=products;for(const id of ['category','product','marked'])$(id).onchange=render;$('search').oninput=render;products();$('status').textContent='已读取43项最小功能单元、15个具名产品及原表18个产品列；历史目录及归档保持原版本。';
}catch(error){$('status').textContent=error.message;}
