'use strict';
// Apoyos de interfaz derivados del checklist IHC (docs/IHC-Checklist.pdf):
// progreso de revisión, ruta de navegación, modos visibles, atajos y ajustes de visualización.

/* ---------- Clasificación y progreso de revisión ---------- */
const SEVERITY=[
 {id:'grave',name:'Errores graves',short:'Graves',symbol:'??'},
 {id:'error',name:'Errores',short:'Errores',symbol:'?'},
 {id:'inacc',name:'Imprecisiones',short:'Imprecisiones',symbol:'?!'}
];
function severityOf(row){
 if(!row||row.priority<50)return null;
 if(row.kind==='Imprecisión')return 'inacc';
 if(row.kind==='Error')return 'error';
 return 'grave';
}
const storeKey=name=>`iajedrez:${name}:${typeof evaluationScope!=='undefined'&&evaluationScope?evaluationScope+':':''}${studyId}`;
function readStore(name,fallback){try{const v=localStorage.getItem(storeKey(name));return v?JSON.parse(v):fallback;}catch{return fallback;}}
function writeStore(name,value){try{localStorage.setItem(storeKey(name),JSON.stringify(value));}catch{}}
const reviewed=new Set();// se carga en initDisplaySettings, cuando studyId ya existe
let lastReviewed=null,progressTotals=null;
const reviewedKey=()=>`reviewed-v2:${ExplanationCore.signature(game.pgn)}`;
function saveReviewed(){writeStore(reviewedKey(),[...reviewed]);}
function answerReviewsMove(answer){return answer?.supported!==false&&Number.isInteger(answer?.target_ply)&&answer.target_ply>0&&ExplanationCore.sections(answer).some(s=>['evaluation','alternative','consequences','continuation','comparison'].includes(s.kind));}
function markAnswerReviewed(answer){if(answerReviewsMove(answer))markReviewed(answer.target_ply);}
function restoreReviewed(){const saved=readStore(reviewedKey(),null);reviewed.clear();if(Array.isArray(saved))saved.filter(Number.isInteger).forEach(p=>reviewed.add(p));else{for(const t of [...threads,...stepChats])markAnswerReviewed(t.answer);saveReviewed();}lastReviewed=null;}
function errorRows(){return report?sideRows().filter(r=>r.priority>=50).sort((a,b)=>b.priority-a.priority):[];}
function markReviewed(ply){
 const row=report?.rows.find(r=>r.ply===ply);
 if(!severityOf(row)||reviewed.has(ply))return;
 reviewed.add(ply);lastReviewed=ply;saveReviewed();
}
function toggleReviewed(ply){if(reviewed.has(ply)){reviewed.delete(ply);saveReviewed();}else ask(`¿Por qué ${label(ply)} merece revisión?`);}
/* Siguiente error pendiente: primero los graves, luego los errores y al final las imprecisiones;
   dentro de cada tipo, en el orden de la partida. */
function nextPending(category){
 const pending=errorRows().filter(r=>!reviewed.has(r.ply)).sort((a,b)=>a.ply-b.ply);
 for(const s of SEVERITY){if(category&&s.id!==category)continue;const row=pending.find(r=>severityOf(r)===s.id);if(row)return row;}
 return null;
}
function progressCounts(){
 const rows=errorRows();
 return SEVERITY.map(s=>{const list=rows.filter(r=>severityOf(r)===s.id);return {...s,total:list.length,done:list.filter(r=>reviewed.has(r.ply)).length};}).filter(s=>s.total);
}
function renderProgress(){
 renderPlayerContext();
 if(!report)return;
 const box=$('progress');
 const counts=progressCounts(),total=counts.reduce((a,c)=>a+c.total,0),done=counts.reduce((a,c)=>a+c.done,0);
 const pulse=lastReviewed;lastReviewed=null;
 const pulsing=pulse&&severityOf(report.rows.find(r=>r.ply===pulse));
 box.hidden=!counts.length;
 box.innerHTML=`<div class="progress-chips">${counts.map(c=>`<button type="button" class="progress-chip sev-${c.id} ${c.done===c.total?'complete':''} ${pulsing===c.id?'pulse':''}" data-next-cat="${c.id}" title="${c.done===c.total?'Ir a un error revisado':'Ir al siguiente error pendiente'}" aria-label="${c.name}: ${c.done} de ${c.total} revisados. Seleccionar jugada"><span class="sev-symbol" aria-hidden="true">${c.symbol}</span>${c.short} <b>${c.done}/${c.total}</b>${c.done===c.total?' <span aria-hidden="true">✓</span>':''}</button>`).join('')}</div><div class="progress-total" aria-label="Revisados ${done} de ${total} errores">Revisados <b>${done}/${total}</b><span class="mini-bar" aria-hidden="true"><span style="width:${total?done/total*100:100}%"></span></span></div>`;
 const totalLabel=box.querySelector('.progress-total');totalLabel.title='Una jugada cuenta como revisada solo cuando consultas sobre ella o abres su explicación. Navegar por el tablero no cuenta.';totalLabel.tabIndex=0;totalLabel.setAttribute('aria-label',`Revisados ${done} de ${total}. ${totalLabel.title}`);
 progressTotals={done,total};
}

/* ---------- Historial de navegación (Atrás) ---------- */
const backStack=[];
function remember(){
 if(!game)return;
 backStack.push({state:clone(state),queryContext:clone(queryContext),scrollTop:$('results').scrollTop,returnLine:returnLine&&clone(returnLine),returnLearn:returnLearn&&clone(returnLearn)});
 if(backStack.length>40)backStack.shift();
}
function goBack(){
 const snap=backStack.pop();if(!snap)return;
 state=snap.state;queryContext=clone(snap.queryContext||null);contextAnchor=queryContext?.start??null;returnLine=snap.returnLine;returnLearn=snap.returnLearn;selected='';
 render();revealSelection();$('results').scrollTop=snap.scrollTop;
}

/* ---------- Modo especial visible en el tablero ---------- */
function renderMode(){
 const panel=document.querySelector('.board-panel'),bar=$('mode-bar'),title=$('board-title');if(!panel||!bar)return;
 const mode=state.practice?'practice':state.line?'line':'';
 panel.classList.toggle('mode-practice',mode==='practice');panel.classList.toggle('mode-line',mode==='line');
 bar.hidden=!mode;title.hidden=!!mode;
 if(mode)bar.innerHTML=`<span class="mode-pill">${mode==='practice'?'Modo práctica':`Modo variante · ${state.line.offset}/${state.line.moves.length}`}</span><button type="button" class="mode-exit" data-exit-mode>${mode==='practice'?'Salir de la práctica':'Salir de la variante'} <kbd>Esc</kbd></button>`;
}
function exitMode(){
 if(busy)return false;
 if(state.practice&&returnLearn){state=returnLearn.state;returnLine=returnLearn.lineReturn;returnLearn=null;selected='';render();return true;}
 if(state.line){restoreLine();return true;}
 return false;
}
function boardWarning(text){const hint=$('board-mode-hint');hint.hidden=false;hint.classList.add('warn');hint.textContent='⚠ '+text;}

/* ---------- Formato de texto: jugadas destacadas y resumen ampliable ---------- */
const SAN_PATTERN=/(^|[\s(«"'→,;])((?:\d+\.(?:\.\.|…)?\s?)?(?:…|\.\.\.)?(?:O-O(?:-O)?|[RDTAC][a-h1-8]?x?[a-h][1-8]|[a-h]x[a-h][1-8]|[a-h][1-8])(?:=[DTAC])?[+#]?)(?=$|[\s.,;:)»"'!?→])/g;
function fmt(text){return esc(text).replace(SAN_PATTERN,(match,prefix,san,offset,whole)=>{
 const previous=whole[offset-1]||'',next=whole[offset+match.length]||'';
 const before=prefix||(/[\p{L}\p{N}]/u.test(previous)?' ':'');
 const after=/[\p{L}\p{N}]/u.test(next)?' ':'';
 return `${before}<strong class="san">${san}</strong>${after}`;
});}
function brief(text){
 const m=String(text).match(/^(.+?[.!?])\s+(\S.*)$/s);
 if(!m||m[1].length<40)return fmt(text);
 return `${fmt(m[1])} <details class="more"><summary>Ver más</summary>${fmt(m[2])}</details>`;
}
function severityBadge(row,link=false){
 const sev=severityOf(row);
 if(!row)return '';
 const sym=sev?SEVERITY.find(s=>s.id===sev).symbol:'✓';
 const classes=`sev-badge sev-${sev||'ok'}`;
 const content=`<span aria-hidden="true">${sym}</span> ${esc(teachingType(row))}`;
 if(link&&sev)return `<button type="button" class="${classes} board-error-link" data-error-ply="${row.ply}" aria-label="Seleccionar ${esc(row.kind)} de ${esc(row.label)}">${content}</button>`;
 return `<span class="${classes}">${content}</span>`;
}

/* ---------- Ajustes de visualización: contraste alto y simulación de color ---------- */
const VISION_FILTERS={
 protanopia:'0.567 0.433 0 0 0 0.558 0.442 0 0 0 0 0.242 0.758 0 0 0 0 0 1 0',
 deuteranopia:'0.625 0.375 0 0 0 0.7 0.3 0 0 0 0 0.3 0.7 0 0 0 0 0 1 0',
 tritanopia:'0.95 0.05 0 0 0 0 0.433 0.567 0 0 0 0.475 0.525 0 0 0 0 0 1 0'
};
function applyVision(kind){
 const root=document.documentElement;
 root.style.filter=kind==='grayscale'?'grayscale(1)':VISION_FILTERS[kind]?`url(#vision-${kind})`:'';
}
function initDisplaySettings(){
 // Progress is restored after loading the actual PGN and conversation.
 const svg=`<svg width="0" height="0" style="position:absolute" aria-hidden="true">${Object.entries(VISION_FILTERS).map(([k,m])=>`<filter id="vision-${k}"><feColorMatrix type="matrix" values="${m}"/></filter>`).join('')}</svg>`;
 document.body.insertAdjacentHTML('beforeend',svg);
 const hc=$('high-contrast'),vision=$('vision-sim');
 let pref=false;try{pref=localStorage.getItem('iajedrez:contrast')==='1';}catch{}
 hc.checked=pref;document.documentElement.classList.toggle('hc',pref);
 hc.onchange=()=>{document.documentElement.classList.toggle('hc',hc.checked);try{localStorage.setItem('iajedrez:contrast',hc.checked?'1':'0');}catch{}};
 const param=new URLSearchParams(location.search).get('vision');
 if(param&&[...vision.options].some(o=>o.value===param))vision.value=param;
 applyVision(vision.value);vision.onchange=()=>applyVision(vision.value);
}

/* ---------- Atajos de teclado ---------- */
function initShortcuts(){
 const dialog=$('shortcuts'),menu=$('toolbar-menu');
 const open=()=>{
  if(menu.matches(':popover-open')){
   menu.hidePopover();
   document.querySelector('[popovertarget="toolbar-menu"]').focus();
  }
  dialog.showModal();
 };
 $('open-shortcuts').onclick=open;
 document.addEventListener('keydown',e=>{
  if(e.ctrlKey||e.metaKey)return;
  if(dialog.open){
   if(e.key==='?'){e.preventDefault();dialog.close();}
   return;
  }
  const typing=e.target.closest('input,textarea,select,[contenteditable]');
  if(e.key==='Escape'){if(!typing&&!menu.matches(':popover-open')&&exitMode())e.preventDefault();return;}
  if(typing||!game)return;
  if(e.altKey){if(e.key==='ArrowLeft'){e.preventDefault();goBack();}return;}
  if(e.shiftKey&&e.key==='Delete'){e.preventDefault();resetConversation();return;}
  const click=id=>{const el=$(id);if(el&&!el.disabled){e.preventDefault();el.click();}};
  if(e.key==='ArrowLeft')click('prev');
  else if(e.key==='ArrowRight')click('next');
  else if(e.key==='Home')click('first');
  else if(e.key==='End')click('last');
  else if(e.key==='n'||e.key==='N'){const row=nextPending();if(row){e.preventDefault();selectQueryContext(row.ply);showErrorInConcatenar(row.ply);}}
  else if(e.key==='/'){e.preventDefault();$('question').focus();}
  else if(e.key==='?'){e.preventDefault();open();}
 });
}
