'use strict';
/* Modo comparación paso a paso (solo con ?comparison=1). Sin el flag no se pinta nada ni se recorta texto.
   Usa las globales de review.js (game, report, userColor, threads, ask, openLine…) en tiempo de ejecución. */
(function(root){
 const Core=root.ComparisonCore;
 const params=new URLSearchParams(location.search);
 const enabled=params.get('comparison')==='1';
 const evaluation=params.get('evaluation')==='1';
 const cards=new Map();// thread.id → {step, rivalBest, simple, understood, opened}
 const QUALIFYING=new Set(['por_que_error','alternativa']);

 function record(event,fields){if(evaluation)root.IHCEvaluation?.record?.(event,fields);}
 const rowFor=thread=>report?.rows.find(r=>r.ply===thread?.answer?.target_ply)||null;
 /* La tarjeta aparece cuando se pregunta por qué una jugada fue un error o se pide la alternativa. */
 function qualifies(thread){
  if(!enabled||!thread||!game)return false;
  const row=rowFor(thread);
  if(!row||!severityOf(row)||!row.best?.pv?.length||!row.played?.pv?.length)return false;
  const q=thread.question||'';
  return ChatIntents.detect(q).some(i=>QUALIFYING.has(i))||/^compara\b/i.test(ChatIntents.normalize(q));
 }
 function cardState(thread){let s=cards.get(thread.id);if(!s){s={step:1,rivalBest:false,simple:false,understood:null,opened:false};cards.set(thread.id,s);}return s;}

 /* ---------- Tableros ---------- */
 function board(position,previous,caption){
  const pieces=position.pieces,last=position.move,changed=new Set();
  if(previous)for(const sq of new Set([...Object.keys(previous.pieces),...Object.keys(pieces)]))if(previous.pieces[sq]!==pieces[sq])changed.add(sq);
  let html='';
  for(let rank=8;rank>=1;rank--)for(const file of 'abcdefgh'){
   const sq=file+rank,p=pieces[sq],cls=['cmp-sq',('abcdefgh'.indexOf(file)+rank)%2?'d':'l'];
   if(last?.slice(0,2)===sq)cls.push('from');if(last?.slice(2,4)===sq)cls.push('to');if(changed.has(sq))cls.push('changed');
   html+=`<span class="${cls.join(' ')}" data-square="${sq}">${p?`<span class="piece ${p===p.toUpperCase()?'white':'black'}" aria-hidden="true">${symbols[p]}</span>`:''}</span>`;
  }
  return `<div class="cmp-board" role="img" aria-label="${esc(caption)}">${html}</div>`;
 }
 function side(kind,moves,step,state,base){
  const positions=Core.buildLine(base,moves),v=Core.view(moves,step),position=positions[v.index],previous=v.index?positions[v.index-1]:null;
  const sentence=v.index===0?'Misma posición en los dos tableros: justo antes de tu jugada.':Core.sentence(previous.pieces,position,userColor,{simple:state.simple,previous:v.index>1?previous:null});
  const delta=Core.materialDelta(base,position.pieces,userColor);
  const title=kind==='played'?'Tu jugada':'Alternativa';
  return `<figure class="cmp-side cmp-${kind}" data-cmp-side="${kind}" data-index="${v.index}"><figcaption><b>${title}</b><span class="cmp-mat ${delta<0?'neg':delta>0?'pos':''}" title="Material de tu bando respecto a la posición antes de tu jugada (peón 1, caballo y alfil 3, torre 5, dama 9)">Material ${Core.signed(delta)}</span></figcaption>${board(position,previous,`${title}, paso ${v.index}`)}<p class="cmp-sentence">${esc(sentence)}</p>${v.ended?'<p class="cmp-end">Fin de la línea</p>':''}</figure>`;
 }
 const replyLabel=(row,uci,real)=>{if(!uci)return '';const san=real?game.sans[row.ply]:row.played.san[1];return `${row.ply%2?'…':''}${esc(es(san))}`;};
 function scoreText(r){if(Number.isInteger(r?.mate_white))return `mate en ${Math.abs(r.mate_white)} para ${r.mate_white>0?'blancas':'negras'}`;if(typeof r?.cp_white!=='number')return 'sin dato';const v=r.cp_white/100;return `${v>0?'+':v<0?'−':''}${Math.abs(v).toFixed(2).replace('.',',')}`;}

 function card(thread){
  if(!qualifies(thread))return '';
  const row=rowFor(thread),state=cardState(thread),base=game.positions[row.ply-1].pieces;
  const L=Core.lines(row,game.moves,{rivalBest:state.rivalBest}),max=Core.maxStep(L.played,L.best);
  state.step=Core.clampStep(state.step,L.played,L.best);
  if(!state.opened){state.opened=true;record('comparacion_abierta',{ply:row.ply,thread_id:thread.id});}
  const realReply=replyLabel(row,L.realReply,true),engineReply=replyLabel(row,L.engineReply,false);
  const tag=L.differs?`<p class="cmp-tag" data-cmp-tag>${state.rivalBest?`Tablero izquierdo: la respuesta que prefiere el motor (${engineReply}). En la partida se jugó ${realReply}.`:`Tablero izquierdo: lo que pasó en la partida (${realReply}). El motor prefería ${engineReply}.`}</p>`:'';
  const closing=state.understood==='si'?`<div class="cmp-close done" role="status">¡Bien! Puedes pasar a otro error o escribir otra pregunta.</div>`:`<div class="cmp-close"><span>¿Ya lo entiendes?</span><button type="button" data-cmp-answer="si">Sí</button><button type="button" data-cmp-answer="mas_simple" ${state.simple?'aria-pressed="true"':''}>Explícamelo más simple</button><button type="button" data-cmp-answer="otro_paso">Muéstrame otro paso</button></div>`;
  return `<section class="cmp-card" id="cmp-${thread.id}" data-cmp="${thread.id}" data-aoi="comparacion" tabindex="0" aria-label="Comparación paso a paso de ${esc(label(row.ply))}. Usa las flechas izquierda y derecha para avanzar los dos tableros.">
<header class="cmp-head"><h3>Paso a paso: ${esc(label(row.ply))} frente a la alternativa</h3><label class="cmp-switch"><input type="checkbox" data-cmp-rival ${state.rivalBest?'checked':''}> Ver la mejor respuesta del rival</label></header>${tag}
<div class="cmp-boards">${side('played',L.played,state.step,state,base)}${side('best',L.best,state.step,state,base)}</div>
<div class="cmp-nav"><button type="button" class="nav-arrow" data-cmp-step="-1" aria-label="Paso anterior en los dos tableros" ${state.step<=0?'disabled':''}>‹</button><span class="cmp-count" aria-live="polite">Paso ${state.step} de ${max}</span><button type="button" class="nav-arrow" data-cmp-step="1" aria-label="Paso siguiente en los dos tableros" ${state.step>=max?'disabled':''}>›</button><span class="cmp-big"><button type="button" data-cmp-open="played">Tu línea en el tablero grande</button><button type="button" data-cmp-open="best">Alternativa en el tablero grande</button></span></div>
<details class="cmp-eval"><summary>Evaluación del motor</summary><p>Tras ${esc(label(row.ply))}: ${scoreText(row.played)} · Con la alternativa ${esc(es(row.best.san[0]))}: ${scoreText(row.best)}. Valores desde blancas: positivo favorece a blancas. Es una referencia orientativa.</p></details>
${closing}</section>`;
 }

 /* ---------- Recorte del texto del panel (solo con el flag) ---------- */
 const displaySections=sections=>enabled?sections.map(Core.trimSection):sections;

 /* ---------- Interacción ---------- */
 function refresh(thread,focusSelector){
  const el=document.getElementById('cmp-'+thread.id);if(!el)return;
  el.outerHTML=card(thread);
  const next=document.getElementById('cmp-'+thread.id);
  (focusSelector&&next.querySelector(focusSelector)&&!next.querySelector(focusSelector).disabled?next.querySelector(focusSelector):next).focus({preventScroll:true});
 }
 function move(thread,delta,source){
  const row=rowFor(thread),state=cardState(thread),L=Core.lines(row,game.moves,{rivalBest:state.rivalBest});
  const next=Core.clampStep(state.step+delta,L.played,L.best);if(next===state.step)return;
  state.step=next;record('comparacion_paso',{ply:row.ply,thread_id:thread.id,paso:next,direccion:delta>0?'siguiente':'anterior',origen:source});
  refresh(thread,`[data-cmp-step="${delta}"]`);
 }
 function nextError(row){
  const rows=sideRows(userColor).filter(r=>severityOf(r)).sort((a,b)=>a.ply-b.ply);
  return rows.find(r=>r.ply>row.ply)||rows.find(r=>r.ply!==row.ply)||null;
 }
 function answer(thread,kind){
  const row=rowFor(thread),state=cardState(thread);
  if(kind==='si'){state.understood='si';record('entendi_si',{ply:row.ply,thread_id:thread.id});refresh(thread);return;}
  if(kind==='mas_simple'){state.simple=true;record('entendi_mas_simple',{ply:row.ply,thread_id:thread.id});refresh(thread,'[data-cmp-answer="mas_simple"]');return;}
  const target=nextError(row);record('entendi_otro_paso',{ply:row.ply,thread_id:thread.id,siguiente_ply:target?.ply??null});
  if(target){const sev=severityOf(target);ask(`¿Por qué ${label(target.ply)} fue ${sev==='grave'?'un error grave':sev==='error'?'un error':'una imprecisión'}?`);}
  else{$('notice').textContent='No quedan otros errores marcados en tus jugadas. Escribe tu siguiente pregunta.';$('question').focus();}
 }
 function bind(){
  if(!enabled)return;
  const results=$('results');
  results.addEventListener('click',e=>{
   const el=e.target.closest('.cmp-card');if(!el)return;
   /* La tarjeta gestiona sus propios clics: no deben llegar a los manejadores generales del panel. */
   e.stopPropagation();if(busy)return;
   const thread=threads.find(t=>t.id===Number(el.dataset.cmp));if(!thread)return;
   const b=e.target.closest('button');
   if(b?.dataset.cmpStep){move(thread,Number(b.dataset.cmpStep),'boton');}
   else if(b?.dataset.cmpAnswer){answer(thread,b.dataset.cmpAnswer);}
   else if(b?.dataset.cmpOpen){const row=rowFor(thread),L=Core.lines(row,game.moves,{rivalBest:cardState(thread).rivalBest});action(()=>openLine({base:row.ply-1,moves:b.dataset.cmpOpen==='best'?L.best:L.played,name:b.dataset.cmpOpen==='best'?'Alternativa del motor':'Tu jugada y su continuación'}));}
  },true);
  results.addEventListener('change',e=>{
   const input=e.target.closest('[data-cmp-rival]');if(!input)return;
   const thread=threads.find(t=>t.id===Number(input.closest('.cmp-card').dataset.cmp)),state=cardState(thread);
   state.rivalBest=input.checked;record('comparacion_interruptor',{ply:rowFor(thread).ply,thread_id:thread.id,activo:input.checked});
   refresh(thread,'[data-cmp-rival]');
  });
  /* ← → mueven los dos tableros cuando el foco está en la tarjeta; no llegan a la navegación de la partida. */
  results.addEventListener('keydown',e=>{
   if(!['ArrowLeft','ArrowRight'].includes(e.key)||e.altKey||e.ctrlKey||e.metaKey)return;
   const el=e.target.closest('.cmp-card');if(!el||e.target.closest('input[type=text],textarea'))return;
   e.preventDefault();e.stopPropagation();
   const thread=threads.find(t=>t.id===Number(el.dataset.cmp));if(thread&&!busy)move(thread,e.key==='ArrowRight'?1:-1,'teclado');
  });
 }
 function reset(){cards.clear();}
 root.ComparisonUI={enabled,qualifies,card,displaySections,bind,reset,state:id=>cards.get(id)};
})(typeof globalThis!=='undefined'?globalThis:this);
