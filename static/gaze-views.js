(function(root){
 'use strict';
 const excluded='script,iframe,video,audio,canvas,object,embed,[data-evaluation-ui],.et-overlay,.et-cal,.et-debug,.et-aoi-box,.et-heat,[id^="webgazer"]';
  const hash=text=>{let h=2166136261;for(let i=0;i<text.length;i++){h^=text.charCodeAt(i);h=Math.imul(h,16777619);}return (h>>>0).toString(16);};
  // The reviewed-counter pulse is decoration, not a new reading surface.
  // Keep selection, expanded sections, drafts and all meaningful classes.
  function stableClasses(value,progressChip=false){return String(value||'').split(/\s+/).filter(c=>c&&!(progressChip&&c==='pulse')).join(' ');}
 let database;
 function db(){return database??=new Promise((resolve,reject)=>{const request=indexedDB.open('iajedrez-evaluation-views',1);request.onupgradeneeded=()=>request.result.createObjectStore('frames');request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});}
 async function put(key,value){const base=await db();return new Promise((resolve,reject)=>{const tx=base.transaction('frames','readwrite');tx.objectStore('frames').put(value,key);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});}
 async function get(key){const base=await db();return new Promise((resolve,reject)=>{const req=base.transaction('frames').objectStore('frames').get(key);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});}
 function bounds(el){const r=el.getBoundingClientRect();return {left:r.left,top:r.top,width:r.width,height:r.height,right:r.right,bottom:r.bottom};}
 function viewport(){return {width:innerWidth,height:innerHeight,dpr:devicePixelRatio,scale:root.visualViewport?.scale||1,offsetLeft:root.visualViewport?.offsetLeft||0,offsetTop:root.visualViewport?.offsetTop||0,visualWidth:root.visualViewport?.width||innerWidth,visualHeight:root.visualViewport?.height||innerHeight};}
 function hiddenUI(){return !!document.querySelector('.et-cal,.et-overlay,[data-evaluation-ui][open]:not(#evaluation-hub)');}
 function css(){let result='';for(const sheet of document.styleSheets){try{result+=[...sheet.cssRules].filter(r=>![3,5].includes(r.type)).map(r=>r.cssText).join('\n');}catch{}}return result.replace(/url\(\s*(['"]?)(.*?)\1\s*\)/gi,(all,q,url)=>url.startsWith('#')||url.startsWith('data:')?all:'none');}
  function scrollState(){return {document:{x:scrollX,y:scrollY},containers:['.tree-scroll','#results','.layout','#indexNav','#movesDrawer .drawer-body'].map(selector=>{const el=document.querySelector(selector);return el?{selector,left:el.scrollLeft,top:el.scrollTop,width:el.clientWidth,height:el.clientHeight,scrollWidth:el.scrollWidth,scrollHeight:el.scrollHeight}:null;}).filter(Boolean)};}
 function regions(){
    return [['lista','.tree-scroll'],['tablero','#board'],['respuesta','#results'],['entrada','#ask-form'],['contadores','#progress'],['barra','.board-controls'],['leyenda','#board-mode-hint'],['chips','.followup-suggestions'],['lista','#indexNav'],['tablero','#world .board'],['respuesta','#world .node'],['entrada','#queryForm'],['barra','.zoom-bar'],['chips','#promptList']].flatMap(([name,selector])=>[...document.querySelectorAll(selector)].map(el=>{
    const box=bounds(el);
   let left=Math.max(0,box.left),top=Math.max(0,box.top),right=Math.min(innerWidth,box.right),bottom=Math.min(innerHeight,box.bottom);
   for(let parent=el.parentElement;parent;parent=parent.parentElement){const style=getComputedStyle(parent);if(/auto|scroll|hidden|clip/.test(style.overflow+style.overflowX+style.overflowY)){const r=bounds(parent);left=Math.max(left,r.left);top=Math.max(top,r.top);right=Math.min(right,r.right);bottom=Math.min(bottom,r.bottom);}}
   return {name,selector,rect:box,visible:{left,top,right,bottom},scrollLeft:el.scrollLeft,scrollTop:el.scrollTop};
   })).filter(r=>r.visible.right>r.visible.left&&r.visible.bottom>r.visible.top);
 }
 // Capture actual DOM, not webcam frames. Styles are shared once per session.
 // Fixed viewport positions and translated clipped scroll contents reproduce the
 // recorded view without executing application scripts in the review iframe.
 function snapshot(){
  const clone=document.body.cloneNode(true),live=[document.body,...document.body.querySelectorAll('*')],copies=[clone,...clone.querySelectorAll('*')];
  for(let i=0;i<live.length;i++){
    const el=live[i],copy=copies[i];if(!copy)continue;
    if(copy.hasAttribute('class'))copy.setAttribute('class',stableClasses(copy.getAttribute('class'),el.matches('.progress-chip')));
   for(const attr of [...copy.attributes])if(/^on/i.test(attr.name)||['srcdoc','autofocus'].includes(attr.name)||/^(?:javascript|vbscript):/i.test(attr.value))copy.removeAttribute(attr.name);
   if(el.matches('input,textarea,select')){
    const sensitive=el.matches('input[type=password],[data-sensitive]')||el.closest('[data-sensitive]')||/password|secret|token|credit|card|contrase/i.test(`${el.name||''} ${el.id||''}`);
    if(el.tagName==='TEXTAREA')copy.textContent=sensitive?'[privado]':el.value;
    if(el.tagName==='INPUT')copy.setAttribute('value',sensitive?'[privado]':el.value);
    if(el.tagName==='SELECT')[...copy.options].forEach((o,j)=>o.toggleAttribute('selected',el.options[j].selected));
   }
   if(el.matches('[data-sensitive]'))copy.textContent='[contenido privado]';
   if(el.parentElement===document.body&&!el.matches(excluded)&&!el.hidden){const r=bounds(el);if(r.width&&r.height){Object.assign(copy.style,{position:'absolute',left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px',margin:'0',boxSizing:'border-box'});}}
   if(el.matches('details'))copy.toggleAttribute('open',el.open);
   if(el.matches('details')&&!el.open)[...copy.children].filter(c=>c.tagName!=='SUMMARY').forEach(c=>c.remove());
   if(el.hasAttribute('popover')&&el.matches(':popover-open')){const r=bounds(el);copy.removeAttribute('popover');Object.assign(copy.style,{display:'block',position:'fixed',left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px',margin:'0'});}
   if(el.scrollLeft||el.scrollTop){
    const inner=document.createElement('div');while(copy.firstChild)inner.append(copy.firstChild);
    const parent=bounds(el),style=getComputedStyle(el),px=parseFloat(style.paddingLeft)+parseFloat(style.borderLeftWidth),py=parseFloat(style.paddingTop)+parseFloat(style.borderTopWidth);
    [...el.children].forEach((child,j)=>{const target=inner.children[j];if(!target)return;const r=bounds(child);Object.assign(target.style,{position:'absolute',left:r.left-parent.left+el.scrollLeft-px+'px',top:r.top-parent.top+el.scrollTop-py+'px',width:r.width+'px',height:r.height+'px',margin:'0',boxSizing:'border-box'});});
    Object.assign(inner.style,{position:'relative',display:'block',transform:`translate(${-el.scrollLeft}px,${-el.scrollTop}px)`,width:el.scrollWidth+'px',height:el.scrollHeight+'px',boxSizing:'border-box'});
    copy.append(inner);copy.style.overflow='hidden';copy.style.display='block';
   }
  }
  clone.querySelectorAll(excluded+',style,link,dialog:not([open]),[hidden],input[type=hidden]').forEach(el=>el.remove());
  for(const el of clone.querySelectorAll('img,image,use')){for(const attr of ['src','srcset','href','xlink:href']){const value=el.getAttribute(attr);if(value&&!value.startsWith('#')&&!value.startsWith('data:'))el.removeAttribute(attr);}}
  Object.assign(clone.style,{position:'relative',width:innerWidth+'px',height:innerHeight+'px',overflow:'hidden',margin:'0'});
  const style=getComputedStyle(document.documentElement);for(const name of [...style].filter(n=>n.startsWith('--')))clone.style.setProperty(name,style.getPropertyValue(name));
  const xml=new XMLSerializer().serializeToString(clone);
  return {html:xml,classes:document.documentElement.className,rootStyle:document.documentElement.getAttribute('style')||''};
 }
 function create(evaluation){
  const session=evaluation.session,meta=session.gaze_views={version:1,css:css(),views:[],storage_error:null};
  const frames=new Map(),pending=new Set(),controller=new AbortController();let dirty=true,current=null,timer=null,stopped=false,failed=false,changed=evaluation.now();
  const options={capture:true,passive:true,signal:controller.signal};
  function mark(event){if(stopped||event?.target?.closest?.(excluded))return;dirty=true;failed=false;changed=evaluation.now();}
   const observer=new MutationObserver(records=>{if(records.some(r=>{
    if(r.target.closest?.(excluded))return false;
    if(r.type==='attributes'&&r.attributeName==='class'){const chip=r.target.matches('.progress-chip');if(stableClasses(r.oldValue,chip)===stableClasses(r.target.getAttribute('class'),chip))return false;}
    return true;
   }))mark();});
    for(const selector of ['#results','#tree','#board','#progress','#mode-bar','#composer-context','#world','#indexNav','#promptList','#movesDrawer']){const el=document.querySelector(selector);if(el)observer.observe(el,{subtree:true,childList:true,characterData:true,attributes:true,attributeOldValue:true});}
  for(const type of ['scroll','input','change','toggle'])document.addEventListener(type,mark,options);
  for(const type of ['resize','blur'])window.addEventListener(type,mark,options);
  root.visualViewport?.addEventListener('resize',mark,options);
  root.visualViewport?.addEventListener('scroll',mark,options);
  function capture(){
   timer=null;if(stopped||hiddenUI()||!session.methods.eye)return;
   if(evaluation.now()-changed<120){timer=setTimeout(capture,120);return;}
   try{
   const vp=viewport(),scroll=scrollState(),region=regions(),frame=snapshot();
   const appState=JSON.parse(JSON.stringify(root.IAjedrezViewState?.()||{}));
   const state={...appState,game:new URLSearchParams(location.search).get('game')||'entrevista',move:document.getElementById('current-move')?.textContent||'',mode:document.getElementById('mode-bar')?.hidden?'partida':document.getElementById('mode-bar')?.textContent||'',content_hash:hash(frame.html),classes:frame.classes,root_style:frame.rootStyle};
   const key=hash(JSON.stringify({vp,scroll,state,html:frame.html}));
   const existing=meta.views.find(v=>v.key===key&&frames.get(v.id)===frame.html);
   current=existing||{id:'v'+(meta.views.length+1),key,viewport:vp,scroll,regions:region,state,t:evaluation.now(),label:`${state.move||'Interfaz'} · vista ${meta.views.length+1}`};
   if(!existing){meta.views.push(current);frames.set(current.id,frame.html);const write=put(session.id+':'+current.id,frame.html).catch(()=>{const first=!meta.storage_error;meta.storage_error='No se pudieron respaldar las vistas en IndexedDB. Exporta los PNG antes de cerrar.';if(first){evaluation.record('gaze_view_storage_error');evaluation.save();}}).finally(()=>pending.delete(write));pending.add(write);}
   dirty=false;
   meta.capture_error=null;
   }catch(error){failed=true;dirty=true;meta.capture_error='No se pudo registrar esta vista; sus coordenadas no se utilizarán para el mapa: '+error.message;}
  }
  function context(point,t){
    const run=evaluation.protocol?.isPaused?null:evaluation.protocol?.activeRun||evaluation.activeRun,identity={session_id:session.id,task_id:run?.task_id||null,run_id:run?.id||null,method_id:run?.method_id||null,phase:'evaluation'};
    if(stopped||hiddenUI())return {...identity,view_id:null,context_valid:false,context_reason:'evaluador_o_calibracion',viewport:viewport(),scroll:scrollState()};
    if(point&&document.elementFromPoint(point.x,point.y)?.closest('[data-evaluation-ui]'))return {...identity,view_id:null,context_valid:false,context_reason:'evaluador_o_calibracion',viewport:viewport(),scroll:scrollState()};
   const visual=viewport();if(visual.scale!==1||visual.offsetLeft!==0||visual.offsetTop!==0)return {...identity,view_id:null,context_valid:false,context_reason:'viewport_visual_no_admitido',viewport:visual,scroll:scrollState()};
   if(current&&!dirty){const liveScroll=scrollState();if(current.viewport.width!==innerWidth||current.viewport.height!==innerHeight||current.viewport.dpr!==devicePixelRatio||current.viewport.scale!==(root.visualViewport?.scale||1)||JSON.stringify(current.scroll)!==JSON.stringify(liveScroll))mark();}
   if(dirty&&!failed&&!timer)timer=setTimeout(capture,125);
   const base={...identity,view_id:dirty?null:current?.id||null,context_valid:!dirty&&!!current,context_reason:dirty?'vista_en_transicion':null};
   if(!base.context_valid)return {...base,viewport:viewport(),scroll:scrollState()};
   if(!point)return base;
   return {...base,...locate(point)};
  }
   function locate(point){if(!current||dirty||!point)return {};const region=current.regions.filter(r=>point.x>=r.visible.left&&point.x<=r.visible.right&&point.y>=r.visible.top&&point.y<=r.visible.bottom).sort((a,b)=>a.rect.width*a.rect.height-b.rect.width*b.rect.height)[0];return {aoi:region?.name||'otro',container:region?.selector||'viewport',local_x:region?point.x-region.rect.left:point.x,local_y:region?point.y-region.rect.top:point.y,content_x:region?point.x-region.rect.left+region.scrollLeft:point.x+scrollX,content_y:region?point.y-region.rect.top+region.scrollTop:point.y+scrollY};}
  function stop(){if(stopped)return;stopped=true;clearTimeout(timer);observer.disconnect();controller.abort();}
  return {context,locate,mark,stop,meta,frames,async frame(id){return frames.get(id)||await get(session.id+':'+id);},flush:()=>Promise.all([...pending])};
 }
  async function deleteSessions(ids){const base=await db();return new Promise((resolve,reject)=>{const tx=base.transaction('frames','readwrite'),store=tx.objectStore('frames'),cursor=store.openCursor();cursor.onsuccess=()=>{const c=cursor.result;if(!c)return;if(ids.some(id=>String(c.key).startsWith(id+':')))c.delete();c.continue();};tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});}
  async function keys(){const base=await db();return new Promise((resolve,reject)=>{const req=base.transaction('frames').objectStore('frames').getAllKeys();req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});}
  root.GazeViews={create,getFrame:(session,id)=>get(session+':'+id),putData:(session,key,value)=>put(session+':'+key,value),getData:(session,key)=>get(session+':'+key),viewport,deleteSessions,keys};
})(window);
