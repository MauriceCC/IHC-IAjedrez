(function(root){
 'use strict';
 const C=root.EvaluationCore;
 const interactive='button,a[href],input:not([type=hidden]),textarea,select,summary,[role=button],[role=link],[role=tab],[tabindex]:not([tabindex="-1"])';
 const excluded='[data-evaluation-ui],.et-overlay,.et-cal,.et-debug,.et-aoi-box,#webgazerVideoContainer';
 const point=e=>({x:e.clientX,y:e.clientY});
 function rect(el){const r=el.getBoundingClientRect();return {left:r.left,top:r.top,width:r.width,height:r.height};}
 function identify(el){
  let id=el.id?`#${CSS.escape(el.id)}`:null;
  if(!id)for(const attr of ['data-ply','data-error-ply','data-thread','data-step-chat','data-square','data-task','data-next-cat','data-jump','data-preview']){if(!el.hasAttribute(attr))continue;const selector=`${el.tagName.toLowerCase()}[${attr}="${CSS.escape(el.getAttribute(attr))}"]`;if(document.querySelectorAll(selector).length===1){id=selector;break;}}
  if(!id){const parts=[];let node=el;while(node&&node!==document.body){const parent=node.parentElement;if(!parent)break;const siblings=[...parent.children].filter(n=>n.tagName===node.tagName);parts.unshift(`${node.tagName.toLowerCase()}:nth-of-type(${siblings.indexOf(node)+1})`);node=parent;}id='body>'+parts.join('>');}
  const userContent=el.matches('[data-thread], [data-step-chat], .query-link, [data-sensitive]')||el.closest('[data-sensitive]');
  const name=userContent?'Consulta o control de contenido privado':el.getAttribute('aria-label')||el.getAttribute('title')||el.getAttribute('data-square')||(['INPUT','TEXTAREA','SELECT'].includes(el.tagName)||el.isContentEditable?el.tagName:el.textContent)||el.tagName;
  return {id,name:name.trim().replace(/\s+/g,' ').slice(0,100)};
 }
 function conditions(pid){return JSON.stringify({pid,device_profile:root.IHCEvaluation?.session.device_profile||'',pointer:'mouse',width:innerWidth,height:innerHeight,dpr:devicePixelRatio,scale:root.visualViewport?.scale||1,screenWidth:screen.width,screenHeight:screen.height});}
 class Capture{
   constructor({pid,now,onSelection,onAction,onChange,onActivation,onPointer}){Object.assign(this,{pid,now,onSelection,onAction,onChange,onActivation,onPointer});this.controller=null;this.goal=null;this.reset();}
  reset(){this.last=null;this.segment=null;this.down=null;}
  start(){
   if(this.controller)return;
   this.controller=new AbortController();const options={capture:true,passive:true,signal:this.controller.signal};
   for(const [type,fn] of Object.entries({pointermove:e=>this.move(e),pointerdown:e=>{if(e.button===0&&!this.ignore(e))this.down={t:this.now(),rect:e.target.closest?.(interactive)?rect(e.target.closest(interactive)):null};},click:e=>this.click(e),keydown:e=>this.key(e),scroll:()=>this.environment('scroll'),resize:()=>this.environment('resize'),blur:()=>this.environment('blur')})){
    (['resize','blur'].includes(type)?window:document).addEventListener(type,fn,options);
   }
   document.addEventListener('visibilitychange',()=>{if(document.hidden)this.environment('hidden');},options);
   document.addEventListener('pointerout',e=>{if(e.relatedTarget===null)this.environment('pointer_left_viewport');},options);
   document.addEventListener('pointercancel',()=>this.environment('pointer_cancel'),options);
   root.visualViewport?.addEventListener('resize',()=>this.environment('zoom'),options);
  }
  stop(){this.controller?.abort();this.controller=null;this.reset();}
  environment(reason){this.reset();this.onChange?.(reason);}
  ignore(e){return !e.isTrusted||e.target.closest?.(excluded)||document.querySelector('.et-cal,.et-overlay')||document.querySelector('[data-evaluation-ui][open]');}
  setGoal(selector){if(selector){const el=document.querySelector(selector);if(!el)throw Error('El selector del objetivo no coincide con un elemento.');if(el.closest(excluded))throw Error('El objetivo no puede pertenecer al módulo del evaluador.');}this.goal=selector||null;this.reset();}
  move(e){
   if(this.ignore(e)||e.pointerType!=='mouse')return;
    const t=this.now(),p=point(e),prev=this.last;
    this.onPointer?.({...p,t});
   this.last={...p,t};if(!prev)return;
   const step=C.distance(prev,p);
   if(!this.segment||t-prev.t>=180){this.segment={start:{x:prev.x,y:prev.y},start_t:t-prev.t>=180?t:prev.t,path:step,last:p,last_t:t,context:conditions(this.pid),goal:this.goal,goalRect:this.goal&&document.querySelector(this.goal)?rect(document.querySelector(this.goal)):null};}
   else{this.segment.path+=step;this.segment.last=p;this.segment.last_t=t;}
  }
  click(e){
   if(this.ignore(e)||e.button!==0)return;
   const target=e.target.closest?.(interactive);if(e.detail===0){this.onAction?.({op:'activation',t:this.now(),element:target?identify(target):null,source:'keyboard_or_assistive'});return;}
   const t=this.now(),actual=target?identify(target):null,goal=this.goal?document.querySelector(this.goal):null,el=goal||target;
   this.onActivation?.(target,t);
   const clicked=this.goal?!!goal&&(goal===e.target||goal.contains(e.target)):!!target;
   const s=this.segment,box=el?rect(el):null,identity=el?identify(el):{id:'none',name:'Sin objetivo interactivo'};
   const reasons=[];
   if(!el)reasons.push('sin_objetivo');if(this.goal&&!goal)reasons.push('objetivo_eliminado');
   if(e.pointerType&&e.pointerType!=='mouse')reasons.push('dispositivo_no_mouse');
   if(!s||s.path<3)reasons.push('inicio_no_identificable');
   if(s&&t-s.last_t>350)reasons.push('pausa_antes_del_clic');
   if(s&&s.context!==conditions(this.pid))reasons.push('condiciones_cambiadas');
   if(s?.goalRect&&JSON.stringify(s.goalRect)!==JSON.stringify(box))reasons.push('objetivo_movido');
   if(this.down?.rect&&box&&!goal&&JSON.stringify(this.down.rect)!==JSON.stringify(box))reasons.push('objetivo_movido_durante_clic');
   if(this.goal&&!clicked)reasons.push('clic_fallido');
   const mt=s?t-s.start_t:null;
   if(mt!==null&&(mt<60||mt>5000))reasons.push('duracion_fuera_de_rango');
   const geometry=s&&box?C.fittsGeometry(s.start,box):{D:null,W:null,ID:null};
   if(!Number.isFinite(geometry.ID))reasons.push('geometria_invalida');
   const sample={t,element_id:identity.id,element_name:identity.name,actual_element:actual,start:s?.start||null,end:point(e),rect:box,D:geometry.D,W:geometry.W,ID:geometry.ID,path_px:s?s.path+C.distance(s.last,point(e)):null,mt_ms:mt,start_t:s?.start_t||null,quality:reasons.length?'invalida':this.goal?'operacional':'estimada',reasons,success:clicked,defined_goal:!!this.goal,goal_selector:this.goal,context:conditions(this.pid),viewport:{width:innerWidth,height:innerHeight,dpr:devicePixelRatio,scale:root.visualViewport?.scale||1},screen:{width:screen.width,height:screen.height},scroll:{x:scrollX,y:scrollY}};
   this.onSelection?.(sample);
   if(s&&s.path>=3)this.onAction?.({op:'P',t,element:actual,duration_ms:mt,quality:sample.quality,fitts_t:t});
    this.onAction?.({op:'B',t,...point(e),element:actual,success:clicked,duration_ms:this.down?Math.max(0,t-this.down.t):null});
   this.reset();
  }
  key(e){
    if(root.LienzoEvaluation&&e.ctrlKey&&e.altKey)return;
    if(this.ignore(e)||e.isComposing)return;
   if(['Shift','Control','Alt','Meta'].includes(e.key))return;
   if(e.altKey&&e.shiftKey&&e.code==='KeyT')return;
    if(e.ctrlKey&&e.shiftKey&&e.code==='KeyK')return;
    if(root.IHCEvaluation?.protocol&&e.ctrlKey&&e.altKey&&'12345uselhnaypmfg'.includes(e.key.toLowerCase()))return;
   const el=e.target;
   if(el.closest?.('input[type=password],[data-sensitive],[autocomplete=current-password],[autocomplete=new-password]')||/password|passwd|secret|token|credit|card|contrase/i.test(`${el.name||''} ${el.id||''}`))return;
   const category=e.ctrlKey||e.metaKey||e.altKey?'shortcut':e.key.length===1?'character':['Backspace','Delete'].includes(e.key)?'editing':'navigation_or_control';
   this.onAction?.({op:'K',t:this.now(),category,repeat:e.repeat,element:el.matches?.(interactive)?identify(el):null});
  }
 }
 root.EvaluationCapture={Capture,identify,conditions,rect};
})(window);
