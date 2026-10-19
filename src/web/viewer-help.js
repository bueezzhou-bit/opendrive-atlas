/** Only explicitly marked explanations become help; live feedback stays visible. */
export function setupHelpTips(){
 const popup=document.createElement('div');popup.id='viewerHelpTip';popup.className='help-tooltip';popup.role='tooltip';popup.hidden=true;document.body.append(popup);
 let active=null,activeNote=null,timer;
 function hide(){clearTimeout(timer);if(active)active.removeAttribute('aria-describedby');active=null;popup.hidden=true;}
 function show(button,note){
  clearTimeout(timer);if(active&&active!==button)active.removeAttribute('aria-describedby');active=button;activeNote=note;popup.textContent=note.textContent.trim();
  // Measure at a neutral position so a previous viewport cannot squeeze the text width.
  popup.style.left='8px';popup.style.top='8px';popup.style.maxHeight='';popup.hidden=false;button.setAttribute('aria-describedby',popup.id);
  const r=button.getBoundingClientRect(),natural=popup.getBoundingClientRect(),below=Math.max(0,innerHeight-r.bottom-14),above=Math.max(0,r.top-14),under=natural.height<=below||below>=above;
  popup.style.maxHeight=(under?below:above)+'px';const p=popup.getBoundingClientRect();
  popup.style.left=Math.max(8,Math.min(r.left,innerWidth-p.width-8))+'px';popup.style.top=Math.max(8,under?r.bottom+6:r.top-p.height-6)+'px';
 }
 const schedule=()=>{if(active===document.activeElement)return;timer=setTimeout(hide,120);};
 popup.addEventListener('pointerenter',()=>clearTimeout(timer));popup.addEventListener('pointerleave',schedule);
 const anchors=new WeakMap();
 function headingFor(note){
  const target=note.dataset.helpAnchor&&document.getElementById(note.dataset.helpAnchor);if(target)return target;
  let start=note.dataset.helpFor?document.getElementById(note.dataset.helpFor)?.closest('label'):note;
  for(let node=start||note;node&&node!==document.body;node=node.parentElement){
   for(let sibling=node.previousElementSibling;sibling;sibling=sibling.previousElementSibling){
    if(sibling.matches('h2,h3,h4,summary'))return sibling;
   }
   const title=node.parentElement?.querySelector(':scope > .floating-title > strong');if(title)return title;
   if(node.parentElement?.matches('.floating-panel,aside'))break;
  }
  return note.parentElement;
 }
 function attach(note){
  if(!note.isConnected||note.dataset.helpReady)return;
  const map=note.matches('#viewport .hint'),anchor=map?note.parentElement:headingFor(note);
  if(!anchor?.isConnected)return;note.dataset.helpReady='true';note.hidden=true;
  const existing=anchors.get(anchor);
  if(existing&&!map){existing.notes.push(note);return existing.button;}
  const button=document.createElement('button');button.type='button';button.className='help-trigger';button.textContent='ⓘ';
  const heading=anchor.matches('h2,h3,h4,summary,strong')?anchor.textContent.trim():'功能';
  button.setAttribute('aria-label',heading+'说明');
  const entry={button,notes:[note]},content={get textContent(){return entry.notes.filter(n=>n.isConnected).map(n=>n.textContent.trim()).join('\n\n');}};if(!map)anchors.set(anchor,entry);
  anchor.classList.add('help-anchor');anchor.append(button);
  if(map)button.classList.add('map-help-trigger');else if(!anchor.matches('h2,h3,h4,summary,strong'))button.classList.add('help-corner');
  button.addEventListener('pointerdown',event=>event.stopPropagation());
  button.addEventListener('pointerenter',()=>show(button,content));button.addEventListener('pointerleave',schedule);
  button.addEventListener('focus',()=>show(button,content));button.addEventListener('blur',hide);
  button.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();show(button,content);});
  return button;
 }
 const scan=root=>{if(root instanceof Element&&root.matches('[data-help]'))attach(root);root.querySelectorAll?.('[data-help]:not([data-help-ready])').forEach(attach);};
 scan(document);
 new MutationObserver(records=>{for(const record of records)for(const node of record.addedNodes)if(node.nodeType===1)scan(node);if(active&&(!active.isConnected||active.closest('[hidden],[inert],.dock-inactive')||!active.getClientRects().length))hide();}).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden','inert','class','open']});
 // Dismiss help before the application's Escape handler closes the editor.
 document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!popup.hidden){event.preventDefault();event.stopImmediatePropagation();hide();}},true);
 document.addEventListener('scroll',event=>{if(event.target===popup)return;if(active===document.activeElement&&activeNote)show(active,activeNote);else hide();},true);window.addEventListener('resize',hide);
 document.addEventListener('pointerdown',event=>{if(active&&!active.contains(event.target)&&!popup.contains(event.target))hide();});
}
