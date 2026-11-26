'use strict';
const requestedStudy=new URLSearchParams(location.search).get('game');
const mockTask=new URLSearchParams(location.search).get('mock');
const taskMockEnabled=['task1','task2','task3','plan0'].includes(mockTask);
const mockStepCounts={task1:7,task2:8,task3:4,plan0:20};
const studyId=['mauricio','gemini'].includes(requestedStudy)?requestedStudy:'entrevista';
const isGemini=studyId==='gemini';
const isInterview=studyId==='entrevista';
const $=id=>document.getElementById(id);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const es=s=>String(s).replace(/[KQRBN]/g,c=>({K:'R',Q:'D',R:'T',B:'A',N:'C'}[c]));
const clone=x=>JSON.parse(JSON.stringify(x));
const questionTitle=q=>q.split(/\[(?:Event|Site|Date|White)\s|(?:^|\n)1\.\s*e4/)[0].trim()||'Consulta sobre la partida adjunta';
const symbols={K:'♔',Q:'♕',R:'♖',B:'♗',N:'♘',P:'♙',k:'♚',q:'♛',r:'♜',b:'♝',n:'♞',p:'♟'};
const names={k:'rey',q:'dama',r:'torre',b:'alfil',n:'caballo',p:'peón'};
const initialQuestion='Hola ChatGPT, eres experto en ajedrez, ¿podrías indicarme cuál fue mi error en esta partida, por favor?';
let game=null,report=null,busy=false,selected='',threads=[],nextThread=1,chainSeen={},pendingChat=null,stepChats=[],nextStepChat=1;
let state={cursor:0,view:'evaluate',filter:'all',step:0,secondary:null,line:null,practice:null};
let returnLine=null,returnLearn=null;
let taskMockStep=0;
const label=(ply,san=game?.sans[ply-1])=>ply===0?'Posición inicial':`${Math.ceil(ply/2)}${ply%2?'.':'…'} ${es(san)}`;
const focusPly=()=>state.practice?state.practice.base+1:state.line?state.line.focus:state.cursor;
const currentRow=()=>report?.rows.find(r=>r.ply===focusPly());
const score=s=>s.mate_white!==null?`Mate ${s.mate_white>0?'blancas':'negras'} · ${Math.abs(s.mate_white)}`:`${s.cp_white>=0?'+':''}${(s.cp_white/100).toFixed(2)}`;
const loss=r=>r.loss_cp===null?r.kind:`${(r.loss_cp/100).toFixed(2)} peones`;
const button=(title,attrs='')=>`<button type="button" class="small-button" ${attrs}>${title}</button>`;
/* Muestra respuestas preparadas progresivamente, como en un chat. No se
   presenta esta simulación como generación de un modelo de lenguaje. */
async function typeTutorReply(root){
 if(!root||root.dataset.typed==='true')return;
 root.dataset.typed='true';root.setAttribute('aria-busy','true');
 const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,{acceptNode:n=>n.parentElement?.closest('button,[aria-hidden="true"]')?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT});
 const nodes=[];while(walker.nextNode())if(walker.currentNode.textContent.trim())nodes.push(walker.currentNode);
 for(const node of nodes){const text=node.textContent,words=text.match(/\S+\s*/g)||[];node.textContent='';for(const word of words){node.textContent+=word;await new Promise(resolve=>setTimeout(resolve,18));}}
 root.removeAttribute('aria-busy');
}
function notice(text,error=false){$('notice').textContent=text;$('notice').classList.toggle('show',!!text);$('notice').classList.toggle('error',error);}
async function api(path,data){const r=await fetch('/api/'+path+(path.startsWith('review/')?'?game='+studyId:''),{...(data===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})});if(!r.ok){let body;try{body=await r.json();}catch{throw Error('No se pudo conectar con el servidor.');}throw Error(typeof body.detail==='string'?body.detail:'Revisa los datos de la consulta.');}return r.json();}
function controls(){const learning=!!state.practice;const inLine=state.line;$('first').disabled=busy||!game||(!inLine&&!learning&&state.cursor===0);$('last').disabled=busy||!game||(!inLine&&!learning&&state.cursor===game.moves.length);$('prev').disabled=busy||!game||learning||(inLine?inLine.offset===0:state.cursor===0);$('next').disabled=busy||!game||learning||(inLine?inLine.offset===inLine.moves.length:state.cursor===game.moves.length);$('question').disabled=busy||!game||learning;$('ask-form').querySelector('.send').disabled=busy||!game||learning;document.querySelectorAll('[data-view]').forEach(b=>b.disabled=busy||!game);document.querySelectorAll('.step-ask-input,.step-ask-send').forEach(el=>el.disabled=busy);$('results').setAttribute('aria-busy',String(busy));}
async function action(work,message='Consultando Stockfish…'){if(busy)return;const before=clone(state),oldLine=returnLine&&clone(returnLine),oldLearn=returnLearn&&clone(returnLearn);busy=true;notice(message);controls();try{await work();notice('');}catch(e){state=before;returnLine=oldLine;returnLearn=oldLearn;render();notice(e.message,true);}finally{busy=false;controls();}}
async function ensureReport(){if(!report)report=await api('review/analyze',{});}
const materialValue={p:1,n:3,b:3,r:5,q:9,k:0};
function materialAt(ply){const totals={blancas:0,negras:0};for(const piece of Object.values(game.positions[ply].pieces)){const side=piece===piece.toUpperCase()?'blancas':'negras';totals[side]+=materialValue[piece.toLowerCase()]||0;}return totals;}
function taskMockTurn(){
 const row=report.rows.find(r=>r.ply===report.ranking[0].ply),ply=row.ply;
 const start=Math.max(0,ply-4),end=Math.min(game.moves.length,ply+2);
  const before=materialAt(ply-1),after=materialAt(ply);
  const materialLeader=after.blancas===after.negras?'el material está igualado':after.blancas>after.negras?'blancas tienen más material':'negras tienen más material';
 const rangeStart=label(start+1),rangeEnd=label(end);
 const range={base:start,moves:game.moves.slice(start,end),name:`Tramo ${rangeStart}–${rangeEnd}`};
 const played={base:ply-1,moves:row.played.pv,name:`Jugada real y respuesta del rival`};
 const best={base:ply-1,moves:row.best.pv,name:`Alternativa de Stockfish`};
 const move=label(ply),response=row.played.san?.[1]?es(row.played.san[1]):'la respuesta calculada';
 const task1=[
  {ply:start,q:'Quiero revisar el tramo donde sospecho que cometí un error. ¿Qué jugadas tomamos como inicio y final?',view:'evaluate',a:`Para esta demostración fijamos el tramo entre ${rangeStart} y ${rangeEnd}, alrededor de ${move}. La jugada sospechosa queda señalada; Evaluar permite comparar la decisión con la candidata del motor.`},
  {ply:start,q:'Coloca el tablero al inicio y reproduce el tramo hasta la posición final.',view:'evaluate',a:`El tablero parte de ${rangeStart}. Reproduce las jugadas del tramo y compara la posición alcanzada con ${rangeEnd}. La lista de jugadas y la variante «${range.name}» están vinculadas al tablero.`,lines:[range]},
   {ply:ply-1,q:'¿Cuál fue la jugada incorrecta? Compara material, seguridad del rey y amenazas.',view:'evaluate',a:`La jugada que se revisa es ${move}. Antes: material aproximado en puntos, blancas ${before.blancas} y negras ${before.negras}; después: blancas ${after.blancas} y negras ${after.negras}; ${materialLeader}. ${game.positions[ply].check?'La posición resultante deja al rey que mueve en jaque.':'La posición no es jaque; la seguridad del rey debe revisarse junto con la variante.'} La comparación del motor registra ${loss(row)} de pérdida estimada frente a ${es(row.best.san[0])}. Usa Evaluar para consultar el resumen y sus valores.`,lines:[best,played]},
  {ply:ply,q:'¿Qué consecuencias produjo? Marca las piezas sin defensa, las amenazas y lee la respuesta rival.',view:'chain',a:`Compara el tablero antes y después de ${move}. La continuación calculada de la partida empieza con ${response}. Concatenar abre la revisión de amenazas y consecuencias; la variante «${played.name}» sincroniza el tablero. La demostración no atribuye ataques a piezas que la línea no confirme.`,lines:[played]},
  {ply:ply,q:'Clasifica el error y nombra el tipo de desventaja y el concepto táctico.',view:'chain',a:`La clasificación del análisis para ${move} es «${row.kind}»; la pérdida estimada es ${loss(row)}. Concatenar relaciona esta desventaja con la variante y la alternativa. La etiqueta no demuestra por sí sola un motivo táctico concreto: comprueba en el tablero si el perjuicio proviene de material, rey expuesto o una amenaza inmediata.`,lines:[played,best]},
  {ply:ply-1,q:'Vuelve a la posición previa, repite la secuencia crítica y comprueba si coincide con la explicación.',view:'learn',a:`Aprender vuelve a la posición previa a ${move}. Reproduce la respuesta ${response} desde la variante y compara el resultado con la explicación: la línea muestra una consecuencia calculada, no una continuación obligatoria del rival.`,lines:[played]},
  {ply:ply-1,q:'¿Qué señal de peligro, criterio de revisión y recomendación preventiva me llevo?',view:'chain',a:`Señal de peligro: antes de mover, comprueba qué piezas quedan atacadas o sin defensa. Criterio: revisa jaques, capturas y amenazas del rival en la posición posterior a tu jugada. Recomendación: compara la respuesta más fuerte del rival con tu candidata antes de confirmar el movimiento. Este cierre resume el recorrido de ${move}.`}
 ];
  const task2=[
   {ply:ply-1,q:'Carga la posición previa al error y muestra dónde están mis piezas y las del rival.',view:'evaluate',a:`Posición cargada antes de ${move}. El tablero y la lista de jugadas muestran la ubicación de las piezas de ambos bandos. El análisis se mantiene anclado a esta posición.`},
   {ply:ply-1,q:'¿Qué necesidad es más urgente? Revisa piezas sin defensa, ataques al rey, capturas y jaques.',view:'chain',a:`Concatenar organiza la búsqueda: primero revisa si hay jaques que responder, luego capturas y piezas amenazadas. Descarta candidatas que pierdan material de inmediato; la variante de la posición permite comprobar las jugadas legales.`,lines:[best,played]},
   {ply:ply-1,q:'Elige una jugada candidata no evaluada, representa su ventaja y la respuesta rival más amenazante.',view:'learn',candidate:'best',a:`Candidata A de la demostración: ${es(row.best.san[0])}. La variante principal incluye su respuesta más exigente: ${es(row.best.san[1]||'la continuación principal')}. Abre la línea en el tablero para reproducir ambas jugadas; Aprender permite probar una jugada propia desde esta posición.`,lines:[best]},
   {ply:ply-1,q:'Contrasta la candidata A con la jugada original: material, rey, actividad y amenazas.',view:'evaluate',candidate:'best',a:`Evaluar muestra el cuadro comparativo. La candidata A es ${es(row.best.san[0])} (${score(row.best)}); la jugada original ${es(row.san)} se conserva como referencia (${score(row.played)}). Diferencia estimada: ${loss(row)}.`,lines:[best,played]},
   {ply:ply-1,q:'Escoge otra jugada candidata que aún no hayamos explorado.',view:'chain',candidate:'played',a:`Para el mock se selecciona la jugada original ${es(row.san)} como candidata B de contraste en la misma posición. Ya existe su evaluación en la partida; aquí se reutiliza como referencia, no se presenta como una búsqueda nueva.`,lines:[played]},
   {ply:ply-1,q:'Representa la candidata B y lee la respuesta más amenazante del rival.',view:'learn',candidate:'played',a:`La variante de la candidata B ${es(row.san)} comienza con ${es(row.played.san[1]||'la respuesta calculada')}. Reprodúcela en el tablero y observa el resultado.`,lines:[played]},
   {ply:ply-1,q:'Compara la candidata B con la candidata A y registra ventajas y desventajas.',view:'evaluate',candidate:'played',a:`En Evaluar, compara la candidata B ${es(row.san)} (${score(row.played)}) con la A ${es(row.best.san[0])} (${score(row.best)}). La pérdida estimada de B respecto a la mejor línea es ${loss(row)}.`,lines:[played,best]},
   {ply:ply-1,q:'No quedan más candidatas del ejemplo; termina la exploración y compara las evaluadas.',view:'chain',a:`La exploración del mock cierra con dos referencias de la misma posición: candidata A ${es(row.best.san[0])} y candidata B ${es(row.san)}. Como hay dos jugadas evaluadas, se puede pasar a elegir la mejor alternativa.`}
  ];
 const task3=[
  {ply:ply-1,q:'Compara las jugadas alternativas que ya evaluamos.',view:'evaluate',a:`El cuadro Evaluar presenta dos referencias para esta posición: ${es(row.san)}, la jugada original (${score(row.played)}), y ${es(row.best.san[0])}, candidata principal (${score(row.best)}). La caída entre ambas es ${loss(row)}.`,lines:[played,best]},
  {ply:ply-1,q:'Compara ventajas, desventajas y cumplimiento del objetivo de cada alternativa.',view:'evaluate',a:`La jugada original ${es(row.san)} pierde ${loss(row)} frente a la candidata principal. El objetivo de la demostración es conservar la evaluación y evitar la consecuencia de la línea original. Las variantes permiten revisar las respuestas, sin asumir que el rival está obligado a elegir una línea.`,lines:[played,best]},
  {ply:ply-1,q:'Descarta la que no cumplió el objetivo y elige la alternativa con mejor balance.',view:'chain',a:`Para este ejemplo se descarta ${es(row.san)} porque produce la caída registrada. Se conserva ${es(row.best.san[0])} como mejor balance entre el objetivo y el resultado calculado.`,lines:[best,played]},
  {ply:ply-1,q:'Justifica la selección final.',view:'learn',a:`Selección simulada: ${es(row.best.san[0])}. La justificación es que obtiene una evaluación mejor que ${es(row.san)} desde la misma posición. En Aprender puedes reproducirla y probar una alternativa propia; vuelve a Evaluar para consultar el cuadro.`,lines:[best]}
 ];
  const transition={ply:ply-1,q:'Sí, quiero evaluar una alternativa desde la posición previa al error.',view:'evaluate',a:`La tarea 1 queda revisada. Continuamos con la tarea 2 desde la posición anterior a ${move}; la partida original se conserva.`};
  const plan0=[...task1,transition,...task2,...task3];
  const turns=mockTask==='task1'?task1:mockTask==='task2'?task2:mockTask==='task3'?task3:plan0;
 return {...turns[taskMockStep],row,step:taskMockStep};
}
async function askTaskMock(){
 if(busy)return;
 let added=null;
 await action(async()=>{
  await ensureReport();const turn=taskMockTurn(),row=turn.row;
  const answer={target_ply:turn.ply,paragraphs:[turn.a],lines:turn.lines||[],engine:'Recorrido simulado',source:`Consulta y respuesta predefinidas para la demostración de la tarea ${mockTask.slice(-1)}.`};
  const context=clone({...state,line:null,practice:null,secondary:null});
  added={id:nextThread++,question:turn.q,answer,context,ply:turn.ply,mockStep:turn.step};threads.push(added);remember();
  state={cursor:turn.view==='chain'?row.ply:turn.ply,view:turn.view,filter:state.filter,step:0,secondary:added,line:null,practice:null};returnLine=returnLearn=null;selected='';
   taskMockStep=(taskMockStep+1)%mockStepCounts[mockTask];
 },`Preparando el siguiente paso de la tarea ${mockTask.slice(-1)}…`);
 if(!added)return;$('question').value='';render();revealSelection();showMobilePanel('right-panel');const entry=document.getElementById('t-'+added.id);entry?.scrollIntoView({block:'nearest'});typeTutorReply(entry?.querySelector('.secondary-box'));
}
function hideMenu(){}
function showMobilePanel(name){const layout=document.querySelector('.layout');if(innerWidth<=660)layout.scrollTo({left:document.querySelector('.'+name).offsetLeft-10,behavior:'instant'});}
function currentPosition(){return state.practice?.position||state.line?.position||game.positions[state.cursor];}
function renderBoard(){if(!game)return;const pos=currentPosition(),practice=state.practice,line=state.line;
 let last=practice?.moves.at(-1)||(line?line.moves[line.offset-1]:game.moves[state.cursor-1]);
 let html='';for(let rank=8;rank>=1;rank--)for(const file of 'abcdefgh'){
  const square=file+rank,p=pos.pieces[square];const targets=selected&&pos.legal.some(m=>m.startsWith(selected+square));
  const classes=`square ${('abcdefgh'.indexOf(file)+rank)%2?'dark':'light'} ${last?.slice(0,2)===square?'from':''} ${last?.slice(2,4)===square?'to':''} ${selected===square?'learn-origin':''} ${targets?'target-hint':''} ${practice?'learn-square':''}`;
  const piece=p?`<span class="piece ${p===p.toUpperCase()?'white':'black'}" aria-hidden="true">${symbols[p]}</span>`:'';
  const description=esc(square+(p?' '+names[p.toLowerCase()]+' '+(p===p.toUpperCase()?'blanco':'negro'):' vacía'));
  html+=practice?`<button type="button" class="${classes}" data-square="${square}" aria-label="${description}">${piece}</button>`:`<div class="${classes}" data-square="${square}" aria-label="${description}" title="${description}">${piece}</div>`;
 }
 $('board').innerHTML=html+boardArrows();
 $('current-move').textContent=practice?(practice.moves.length?label(practice.base+practice.moves.length,practice.sans.at(-1)):'Antes de '+label(practice.base+1)):line?(line.offset?label(line.base+line.offset,line.sans.at(-1)):'Antes de la variante'):label(state.cursor);
 const moveRow=!practice&&!line&&report?.rows.find(r=>r.ply===state.cursor);
 $('move-subtitle').innerHTML=practice?'Aprender · variante propia':line?`Variante · ${line.offset}/${line.moves.length}`:moveRow?`${severityBadge(moveRow,true)}${moveRow.loss_cp!==null&&moveRow.loss_cp>=50?` · −${(moveRow.loss_cp/100).toFixed(2)}`:''}`:esc(state.cursor%2===0&&state.cursor?'Jugada de negras':'Partida de '+game.headers.White);
 $('side-to-move').textContent=(pos.checkmate?'Jaque mate':`Turno: ${pos.turn}${pos.check?' · jaque':''}`);
 $('board').setAttribute('aria-label','Tablero: '+$('current-move').textContent);
 const hint=$('board-mode-hint');hint.classList.remove('warn');hint.hidden=!practice&&!line;hint.textContent=practice?'Selecciona una pieza y un destino legal.':line?'Recorre la variante con ‹ ›. Esc vuelve a la partida.':'';
 document.querySelector('.sample-tag').textContent=practice||line?'Exploración: la partida original se conserva.':`Resultado PGN: ${game.headers.Result} · ${isInterview?'negras ganan por tiempo':'motivo no especificado'}`;
}
function revealSelection(){const scroller=document.querySelector('.tree-scroll'),entry=$('tree').querySelector('.tree-entry.selected');if(!entry)return;const rect=entry.getBoundingClientRect(),area=scroller.getBoundingClientRect();if(rect.top<area.top||rect.bottom>area.bottom)scroller.scrollTop+=rect.top-area.top-12;}
function queryLinks(ply){return threads.filter(t=>t.ply===ply).map(t=>`<button type="button" class="tree-move query-link" data-thread="${t.id}">↳ ${esc(questionTitle(t.question))}</button>`).join('');}
function renderTree(){if(!game)return;let html=`<div class="tree-entry ${state.cursor===0&&!state.line&&!state.practice?'selected':''}">${button('Posición inicial','data-ply="0"')}${queryLinks(0)}</div>`;
 for(let ply=1;ply<=game.moves.length;ply++){
  const row=report?.rows.find(r=>r.ply===ply),qs=threads.filter(t=>t.ply===ply);
  const sev=severityOf(row),sym=sev&&SEVERITY.find(s=>s.id===sev).symbol;
  html+=`<div class="tree-entry ${ply%2?'white-move':'black-move'} ${focusPly()===ply?'selected':''}"><div class="tree-move-row"><button type="button" class="tree-move" data-ply="${ply}" ${focusPly()===ply?'aria-current="step"':''}><span>${esc(label(ply))}${sev&&reviewed.has(ply)?' <span class="rev-mark" title="Revisado" aria-label="revisado">✓</span>':''}</span>${qs.length?`<span class="query-count" title="Consultas vinculadas a esta jugada">${qs.length} ${qs.length===1?'consulta':'consultas'}</span>`:''}</button>${sev?`<button type="button" class="flag tree-error-link sev-${sev}" data-error-ply="${ply}" title="Ver ${esc(label(ply))} en Evaluar" aria-label="Ver ${esc(row.kind)} en ${esc(label(ply))} en Evaluar">${sym}</button>`:''}</div>${qs.length?`<div class="branch-wrap">${qs.map(t=>`<button type="button" class="tree-move query-link" data-thread="${t.id}">↳ ${esc(questionTitle(t.question))}</button>`).join('')}</div>`:''}</div>`;
 }
 if(state.line)html+=`<div class="branch-wrap"><div class="branch-label">Variante en el tablero</div><span>${esc(state.line.name)}</span>${button('Volver al análisis','data-back-line')}</div>`;
 $('tree').innerHTML=html;
}
function contextBar(){const row=currentRow(),n=threads.filter(t=>t.ply===focusPly()).length;return `<div class="context-line"><span>Contexto: <strong>${esc(label(focusPly()))}</strong>${row?` ${severityBadge(row)}${row.loss_cp>=50?` <span class="ctx-loss">−${(row.loss_cp/100).toFixed(2)} peones</span>`:''}${row.best.pv[0]!==row.move?` · sugerida <strong class="san">${esc(es(row.best.san[0]))}</strong>`:''}`:''}</span><span class="chip">${n} ${n===1?'consulta':'consultas'}</span></div>`;}
function evidenceNote(){return `<details class="method-note"><summary>Cómo se calculó este análisis</summary><p>${report.preloaded?'Análisis guardado de '+esc(report.engine)+' · '+esc(new Date(report.generated_at).toLocaleString())+'. ':''}Evaluación desde blancas: un valor positivo favorece a blancas. ${esc(report.method)} Objetivo: profundidad ${report.settings.depth_target}, hasta ${report.settings.seconds_per_search} s por búsqueda. Las explicaciones son plantillas didácticas revisadas.</p></details>`;}
function rowEvidence(row){return `<p><strong class="san">${esc(row.label)}</strong>: ${esc(score(row.best))} con <strong class="san">${esc(es(row.best.san[0]))}</strong>, frente a ${esc(score(row.played))} al jugar <strong class="san">${esc(es(row.san))}</strong>. Caída estimada: <strong>${esc(loss(row))}</strong>.</p><p class="table-foot">Profundidad alcanzada: ${row.best.depth} / ${row.played.depth}. Las dos búsquedas parten de la misma posición.</p>`;}
function taskCards(){if(isGemini)return GeminiUI.cards();if(isInterview)return InterviewUI.cards();return `<div class="demo-intro"><strong>Explora tu partida</strong><small>Con evidencia del motor</small></div><div class="demo-grid"><button class="demo-card" data-task="summary"><span class="task-no">CONSULTAR</span><strong>¿Cuál fue mi error?</strong><small>Repetir tu pregunta original.</small></button><button class="demo-card" data-task="nine"><span class="task-no">CONTRASTAR</span><strong>Revisar 9. Cd2</strong><small>Comprobar la conclusión de ChatGPT.</small></button><button class="demo-card" data-task="final"><span class="task-no">EXPLORAR</span><strong>¿El final era mate?</strong><small>Recorrer la variante citada.</small></button></div>`;}
function loadingEvaluation(){if(isGemini)return GeminiUI.loading();if(isInterview)return InterviewUI.loading();return `<div class="lesson-hero"><span class="eyebrow">Mauricio0120 — santoshglklklk · 26 oct. 2026</span><h3>¿Cuál fue mi error en esta partida?</h3><p>Tu partida de 5 minutos ya está cargada. Compara las jugadas de blancas con Stockfish y contrasta la respuesta anterior de ChatGPT.</p></div><p class="lesson-prompt">Escribe tu consulta o pulsa «Analizar mi partida». El primer análisis compara 19 decisiones y puede tardar unos minutos; después se reutiliza en esta sesión del servidor.</p>${button('Analizar mi partida','data-task="summary"')}${taskCards()}`;
}
function evaluate(){return report?evaluationTable():loadingEvaluation();}
function references(){if(isGemini)return GeminiUI.references();if(isInterview)return InterviewUI.references();return contextBar()+`<div class="view-intro"><h3>Conversación y evidencia</h3><span class="hint">Qué se confirmó y qué requiere matices</span></div><div class="table-wrap"><table class="results-table"><thead><tr><th>Afirmación previa</th><th>Comprobación</th></tr></thead><tbody><tr><td>9. Cd2 fue el primer error importante.</td><td>${report?'Revisar también 7. Ag3 y el orden de caídas calculado.':'Pendiente de análisis.'} ${button('Contrastar','data-question="¿Fue 9. Nd2 el primer error importante?"')}</td></tr><tr><td>9. Df3 defendía g3.</td><td>Comparar la línea legal citada con la mejor respuesta del rival. ${button('Comprobar Df3','data-question="¿Era mejor 9. Qf3?"')}</td></tr><tr><td>19…Td2+ no era mate.</td><td>Comprobar respuestas legales y recorrer Dxd2. ${button('Revisar el final','data-question="¿Era mate después de 19...Rd2+?"')}</td></tr></tbody></table></div><div class="resource-row"><a class="link-resource" href="/static/partida-mauricio.pgn" download>Descargar tu partida PGN</a></div><div class="resource-row"><a class="link-resource" href="/static/conversacion-mauricio.md" target="_blank" rel="noopener">Contexto de la conversación aportada</a></div><div class="resource-row"><a class="link-resource" href="https://stockfishchess.org/" target="_blank" rel="noopener">Stockfish · proyecto oficial ↗</a></div><p class="table-foot">Stockfish evalúa posiciones y variantes. Este tutor reconoce las preguntas del recorrido; no certifica cualquier texto ni utiliza una IA generativa.</p>`;}
/* Jugada que explica la cadena: la seleccionada, la de blancas previa o el siguiente error pendiente. */
function chainRow(){if(!report)return null;return currentRow()||report.rows.find(r=>r.ply===focusPly()-1)||nextPending()||report.ranking[0];}
function chain(){if(!report)return loadingEvaluation();const row=chainRow();
 const topic=isInterview?InterviewUI.topic(row.ply):'';
 const steps=[['Observar la posición',`Antes de ${row.label}`,`<p>Revisa la posición anterior y la pieza que moviste.</p><div class="lesson-actions">${button('Ver posición anterior',`data-position="${row.ply-1}"`)}${button('Ver jugada real',`data-position="${row.ply}"`)}</div>${topic?`<details class="step-topic"><summary>Lo que se dijo en tu conversación</summary>${topic}</details>`:''}`],['Contrastar la jugada','¿Qué indica Stockfish?',rowEvidence(row)],['Comparar alternativas','¿Qué puede responder el rival?',`<p>Las variantes muestran la continuación encontrada con el límite de búsqueda configurado.</p><div class="lesson-actions">${button('Ver candidata del motor','data-row-line="best"')}${button('Ver respuesta a mi jugada','data-row-line="played"')}</div>`],['Probar y aprender','Comprueba una alternativa en el tablero',`<p>Prueba una jugada legal desde esta posición y compárala con la candidata calculada.</p><div class="lesson-actions">${button('Practicar una alternativa','data-learn')}</div>`]];
 const seen=chainSeen[row.ply]=Math.max(chainSeen[row.ply]??0,state.step);

 return chainOrigin(row)+`<div class="chain-summary"><h3>Comprende <span class="san">${esc(row.label)}</span> ${severityOf(row)?severityBadge(row):''}</h3><span class="chain-status">Paso ${state.step+1} de 4</span></div><ol class="steps">${steps.map(([title,subtitle,body],i)=>{const n=stepThreads(row.ply,i).length;return `<li class="step ${state.step===i?'active':''} ${i<=seen&&state.step!==i?'is-done':''}"><button type="button" class="step-main" data-step="${i}" aria-expanded="${state.step===i}"><span class="step-no">${i<=seen&&state.step!==i?'✓':i+1}</span><span><span class="step-heading">${title}</span><span class="step-description">${esc(subtitle)}${n?` · <span class="step-chat-count">${n} ${n===1?'consulta':'consultas'}</span>`:''}</span></span><span class="step-expand" aria-hidden="true">${state.step===i?'⌃':'⌄'}</span></button>${state.step===i?`<div class="step-details">${body}${stepChat(row,i)}</div>`:''}</li>`;}).join('')}</ol>`;
}
/* Concatenar (cadena de prompts, cf. PromptChainer, Wu et al., CHI EA 2022): la respuesta del chat general
   se desglosa en 4 pasos; cada paso admite consultas propias, limitadas a la jugada que se desglosa. */
function stepPrompt(row,i){return [`¿Qué ocurrió en ${row.label}?`,`¿Por qué ${row.label} pierde valoración?`,`¿Qué alternativa era mejor que ${row.label}?`,`¿Qué debo practicar después de ${row.label}?`][i];}
function stepThreads(ply,step){return stepChats.filter(c=>c.ply===ply&&c.step===step);}
function chainOrigin(row){const t=threads.find(t=>t.id===state.from&&t.ply===row.ply)||threads.filter(t=>t.ply===row.ply).at(-1);
 return t?`<p class="chain-origin">Desglosando la respuesta a <q>${esc(questionTitle(t.question))}</q> · <button type="button" class="link-button" data-open-thread="${t.id}">Volver a la conversación</button></p>`:`<p class="chain-origin">Desglose en 4 pasos. Dentro de cada paso puedes preguntar solo sobre <strong class="san">${esc(row.label)}</strong>; para otras jugadas usa el chat general.</p>`;}
function stepAnswer(c){const a=c.answer;if(c.outOfScope)return `<div class="chat-msg user"><p>${esc(c.question)}</p></div><div class="chat-msg tutor scope"><p>Este paso solo responde sobre <strong class="san">${esc(label(c.ply))}</strong>. Tu pregunta trata sobre ${esc(label(a.target_ply))}.</p><p><button type="button" class="link-button" data-to-general="${c.id}">Preguntarlo en el chat general</button></p></div>`;
 return `<div class="chat-msg user"><p>${esc(c.question)}</p></div><div class="chat-msg tutor">${a.paragraphs.map(p=>`<p>${fmt(p)}</p>`).join('')}${a.lines.length?`<p class="chat-lines">Ver en el tablero: ${a.lines.map((l,j)=>`<button type="button" class="link-button" data-chat-line="${c.id}:${j}">${esc(l.name)}</button>`).join(' · ')}</p>`:''}</div>`;}
function stepChat(row,i){const list=stepThreads(row.ply,i),pending=pendingChat?.ply===row.ply&&pendingChat.step===i?pendingChat.question:null;
 return `${list.length||pending?`<div class="step-chat" role="log" aria-live="polite" aria-label="Consultas del paso ${i+1}">${list.map(stepAnswer).join('')}${pending?`<div class="chat-msg user"><p>${esc(pending)}</p></div><div class="chat-msg tutor pending"><p>Consultando…</p></div>`:''}</div>`:''}<form class="step-ask-form" data-ask-step="${i}"><label class="sr-only" for="step-ask">Consulta sobre ${esc(row.label)} en el paso ${i+1}</label><input id="step-ask" class="step-ask-input" maxlength="600" autocomplete="off" placeholder="${esc(stepPrompt(row,i))}"><button type="submit" class="step-ask-send">Consultar</button></form>`;}
/* Una consulta sobre una jugada de negras o una posición sin fila se asocia a la jugada de blancas que la explica. */
function threadPly(target,base){const has=p=>report.rows.some(r=>r.ply===p);return has(target)?target:has(target-1)?target-1:has(base)?base:report.ranking[0].ply;}
async function askStep(question,step){const row=chainRow();question=question.trim();if(!question||!row||busy)return;let added=null;state.step=step;pendingChat={ply:row.ply,step,question};renderResult();
 try{await action(async()=>{const answer=await api('review/query',{question,ply:row.ply,step});const outOfScope=threadPly(answer.target_ply,row.ply)!==row.ply;added={id:nextStepChat++,ply:row.ply,step,question,answer,outOfScope};stepChats.push(added);},'Consultando sobre este paso…');}
 finally{pendingChat=null;}
  renderResult();const f=$('step-ask');if(f){if(!added)f.value=question;f.focus({preventScroll:true});}const reply=$('results').querySelector('.step-chat')?.lastElementChild;if(added&&reply?.classList.contains('tutor'))typeTutorReply(reply);reply?.scrollIntoView({block:'nearest'});}
function openThread(t){remember();state={cursor:t.answer.target_ply,view:state.view==='learn'?'evaluate':state.view,filter:state.filter,step:t.context.step||0,secondary:t,line:null,practice:null};returnLine=returnLearn=null;selected='';render();revealSelection();showMobilePanel('right-panel');document.getElementById('t-'+t.id)?.scrollIntoView({block:'nearest'});}
const clip=t=>t.length>170?t.slice(0,t.lastIndexOf(' ',165))+'…':t;
/* Conversación principal: todas las consultas del chat general, en orden; la seleccionada muestra sus acciones. */
function secondary(){const sel=state.secondary;
 return `<div class="view-intro"><h3>Conversación principal</h3><span class="hint">${threads.length} ${threads.length===1?'consulta':'consultas'} · cualquier jugada</span></div><ol class="conversation">${threads.map(t=>{const a=t.answer,on=t===sel;return `<li id="t-${t.id}" class="conv-item ${on?'selected':''}"><div class="chat-msg user"><p>${esc(questionTitle(t.question))}</p></div>${on?`<div class="secondary-box"><span class="secondary-label">Respuesta · ${esc(label(a.target_ply))} · ${esc(a.engine)}</span>${questionTitle(t.question)!==t.question.trim()?`<details class="attached-pgn"><summary>Ver PGN adjunto a la consulta</summary><pre>${esc(t.question.slice(questionTitle(t.question).length))}</pre></details>`:''}${a.paragraphs.map(p=>`<p>${fmt(p)}</p>`).join('')}<div class="lesson-actions"><button type="button" class="primary-action" data-chain-from="${t.id}">Entender paso a paso →</button>${a.lines.map((l,i)=>button(esc(l.name),`data-answer-line="${i}"`)).join('')}${button('Volver al análisis original','data-return-analysis')}</div><p class="table-foot">${esc(a.source)}</p></div>`:`<div class="chat-msg tutor"><p>${fmt(clip(a.paragraphs[0]||''))}</p><p><button type="button" class="link-button" data-open-thread="${t.id}">Ver respuesta completa</button> · <button type="button" class="link-button" data-chain-from="${t.id}">Entender paso a paso</button></p></div>`}</li>`;}).join('')}</ol>`;}
const inChain=()=>state.view==='chain'&&!state.secondary&&!state.practice&&!state.line&&!!report;
function learning(){const p=state.practice,result=p.result;return contextBar()+`<div class="lesson-hero"><span class="eyebrow">Aprender · antes de ${esc(label(p.base+1))}</span><h3>Prueba una alternativa</h3><p>1. Pulsa una pieza blanca. 2. Pulsa un destino marcado. La partida original no cambia.</p></div>${p.promotion?`<div class="lesson-prompt">Elige la promoción:<div class="lesson-actions">${p.promotion.map(m=>button(({q:'Dama',r:'Torre',b:'Alfil',n:'Caballo'})[m.at(-1)],`data-promotion="${m}"`)).join('')}</div></div>`:''}${result?`<div class="lesson-status ${result.priority<50?'success':'warning'}"><strong>${esc(es(result.san))}: ${esc(result.kind)}</strong><p>${esc(score(result.played))} frente a ${esc(score(result.best))} con ${esc(es(result.best.san[0]))}. Diferencia estimada: ${esc(loss(result))}.</p><p>Calculado por ${esc(result.engine)} · profundidades ${result.best.depth}/${result.played.depth}. ${p.moves.length>1?'El tablero muestra también la respuesta del rival.':''}</p></div>`:`<div class="lesson-status">${esc(selected?'Pieza seleccionada en '+selected+'. Elige un destino.':'Tu turno: blancas. Explora una candidata antes de pedir una pista.')}</div>`}<div class="lesson-actions">${button('Mostrar candidata del motor','data-hint')}${button('Probar otra jugada','data-retry')}${result&&result.played.pv.length>1&&p.moves.length===1?button('Ver respuesta del rival','data-reply'):''}${button('Salir de la práctica','data-exit-learn')}</div>${p.hint?`<p class="lesson-prompt">Candidata de Stockfish: <strong>${esc(es(report.rows.find(r=>r.ply===p.base+1).best.san[0]))}</strong>. Comprueba también la respuesta del rival.</p>`:''}<p class="table-foot">Movimientos legales validados en el servidor. El motor evalúa tu candidata; una búsqueda limitada no garantiza el juego perfecto.</p>`;}
function renderResult(){$('result-title').textContent=state.secondary&&!state.practice?'Conversación principal':VIEW_TITLES[state.view];
 let html=state.practice?learning():state.secondary?secondary():({evaluate,resources:references,chain,learn:studyLearning})[state.view]();
 if(state.line?.illustrated)html='<p class="table-foot">Azul: movimiento mostrado. Naranja discontinua: siguiente movimiento de la variante calculada. Usa las flechas para recorrerla.</p>'+html;
 $('results').innerHTML=html;renderProgress();renderCrumbs();renderSuggestion();$('composer-context').textContent=state.practice?'Práctica':'Chat general · cualquier jugada';$('question').placeholder=state.practice?'Vuelve al an\u00e1lisis para preguntar\u2026':(isGemini?'Consulta 12.Cxd5, 25.O-O o la notaci\u00f3n':isInterview?'Consulta 16.e4, 21.Te2, 29.Rf1 o 45.Cc7':'Consulta 9.Cd2 o 9.Df3');document.querySelector('.send').classList.toggle('ready',!!$('question').value.trim());document.querySelectorAll('.view-option').forEach(el=>{el.classList.toggle('chosen',el.dataset.view===state.view);el.setAttribute('aria-pressed',String(el.dataset.view===state.view));});}
function render(){if(!game)return;if(report&&(state.view==='chain'||state.secondary||state.practice))markReviewed(focusPly());renderBoard();renderMode();renderTree();renderResult();controls();}
function renderSuggestion(){const box=$('composer-suggestion'),row=!state.practice&&currentRow();box.hidden=!row;if(row){const q=`¿Qué ocurrió en ${row.label}?`;box.innerHTML=`Sugerencia: <button type="button" data-fill="${esc(q)}">${esc(q)}</button>`;}}
function jump(ply,view=state.view,track=true,filter=state.filter){if(track)remember();state={cursor:ply,view,filter,step:0,secondary:null,line:null,practice:null};returnLine=returnLearn=null;selected='';render();revealSelection();$('results').scrollTop=0;}
/* Chat general: consulta sobre cualquier jugada; cada envío añade una respuesta nueva a la conversación principal. */
async function ask(question){if(taskMockEnabled){await askTaskMock();return;}question=question.trim();if(!question||busy)return;let added=null;
 await action(async()=>{const context=state.secondary?clone(state.secondary.context):clone({...state,line:null,practice:null,secondary:null});const answer=await api('review/query',{question,ply:state.cursor,step:state.step});await ensureReport();
  added={id:nextThread++,question,answer,context,ply:threadPly(answer.target_ply,state.cursor)};threads.push(added);remember();
  state={cursor:answer.target_ply,view:context.view==='learn'?'evaluate':context.view,filter:state.filter,step:context.step||0,secondary:added,line:null,practice:null};returnLine=returnLearn=null;selected='';
 },'Stockfish contrasta tu consulta. La primera revisión de la partida puede tardar unos minutos…');
  if(!added)return;$('question').value='';render();revealSelection();showMobilePanel('right-panel');const entry=document.getElementById('t-'+added.id);entry?.scrollIntoView({block:'nearest'});typeTutorReply(entry?.querySelector('.secondary-box'));}
async function beginLearn(){await ensureReport();if(state.practice)return;remember();const row=(state.view==='chain'&&chainRow())||currentRow()||report.ranking[0];returnLearn={state:clone(state),lineReturn:returnLine&&clone(returnLine)};returnLine=null;state={cursor:row.ply,view:'learn',filter:state.filter,step:state.step,secondary:null,line:null,practice:{base:row.ply-1,moves:[],sans:[],position:game.positions[row.ply-1],result:null,hint:false,promotion:null}};selected='';render();$('results').scrollTop=0;}
async function practiceMove(uci){const p=state.practice;const result=await api('review/compare',{moves:game.moves.slice(0,p.base),candidate:uci});p.moves=[uci];p.sans=[result.san];p.result=result;p.position=result.position;p.promotion=null;selected='';render();}
function square(sq){if(busy||!state.practice)return;const p=state.practice;if(p.moves.length){boardWarning('Pulsa «Probar otra jugada» para comparar otra candidata.');return;}const pos=p.position;if(selected===sq){selected='';renderBoard();renderResult();return;}
 const moves=selected?pos.legal.filter(m=>m.startsWith(selected+sq)):[];
 if(moves.length===1){action(()=>practiceMove(moves[0]));return;}if(moves.length>1){p.promotion=moves;renderResult();return;}
 const piece=pos.pieces[sq];if(piece&&(piece===piece.toUpperCase())===(pos.turn==='blancas')){selected=sq;p.promotion=null;renderBoard();renderResult();}else boardWarning('Esa casilla no es válida: elige una pieza blanca y luego un destino marcado.');}
async function openLine(line){if(!line.moves.length)return;remember();if(state.line&&returnLine)state=returnLine;returnLine=clone(state);state.line={...clone(line),offset:1,focus:focusPly()};const pos=await api('position',{moves:game.moves.slice(0,line.base).concat(line.moves.slice(0,1))});state.line.position=pos;state.line.sans=pos.sans;render();$('results').scrollTop=0;}
function restoreLine(){if(returnLine){state=returnLine;returnLine=null;render();}}
function bind(){
 for(const [id,end] of [['first',false],['last',true]])$(id).onclick=()=>{if(!busy&&game)jump(end?game.moves.length:0,state.view,false);};
 document.querySelector('.right-head').addEventListener('click',e=>{if(busy||!game)return;const b=e.target.closest('button');if(!b)return;
  if(b.hasAttribute('data-go-back')){goBack();return;}
  if(b.dataset.crumbMove){jump(Number(b.dataset.crumbMove),'chain');return;}
  if(b.dataset.crumbView){document.querySelector(`[data-view="${b.dataset.crumbView}"]`).click();return;}
 });
 $('progress').onclick=e=>{
  const category=e.target.closest('[data-next-cat]')?.dataset.nextCat;
  if(!category||busy)return;
  const row=nextPending(category)||errorRows().find(r=>severityOf(r)===category);
  if(row)showErrorInEvaluation(row.ply);
 };
 $('progress-action').onclick=e=>{
  if(busy||!e.target.closest('[data-next-pending]'))return;
  const row=nextPending();
  if(row)showErrorInEvaluation(row.ply);
 };
 $('move-subtitle').onclick=e=>{const b=e.target.closest('[data-error-ply]');if(b&&!busy)showErrorInEvaluation(Number(b.dataset.errorPly));};
 $('mode-bar').onclick=e=>{if(e.target.closest('[data-exit-mode]'))exitMode();};
 $('composer-suggestion').onclick=e=>{const b=e.target.closest('[data-fill]');if(b){$('question').value=b.dataset.fill;$('question').focus();document.querySelector('.send').classList.add('ready');}};
 $('question').addEventListener('input',()=>document.querySelector('.send').classList.toggle('ready',!!$('question').value.trim()));
 document.querySelector('.mobile-panel-switch').onclick=e=>{const b=e.target.closest('[data-panel]');if(b)showMobilePanel(b.dataset.panel);};
 $('view-menu').onclick=e=>{const b=e.target.closest('[data-view]');if(!b)return;hideMenu();action(async()=>{remember();if(state.practice&&returnLearn){state=returnLearn.state;returnLine=returnLearn.lineReturn;returnLearn=null;}if(state.line)restoreLine();state.secondary=null;state.view=b.dataset.view;await ensureReport();if(state.view==='chain'&&!currentRow()){state.cursor=chainRow().ply;state.step=0;}render();revealSelection();$('results').scrollTop=0;},'Stockfish está revisando las decisiones de blancas…');};
 $('tree').onclick=e=>{if(busy)return;const b=e.target.closest('button');if(!b)return;if(b.dataset.errorPly)showErrorInEvaluation(Number(b.dataset.errorPly));else if(b.dataset.ply!==undefined)jump(Number(b.dataset.ply));else if(b.dataset.thread){const t=threads.find(t=>t.id===Number(b.dataset.thread));{openThread(t);return;}remember();state={cursor:t.answer.target_ply,view:'chain',filter:state.filter,step:t.context.step,secondary:t,line:null,practice:null};returnLine=returnLearn=null;render();revealSelection();showMobilePanel('right-panel');}else if(b.hasAttribute('data-back-line'))restoreLine();};
 $('board').onclick=e=>{const b=e.target.closest('[data-square]');if(b)square(b.dataset.square);};
 $('results').onclick=e=>{if(busy||e.target.closest('a,summary'))return;const filter=e.target.closest('[data-filter]');if(filter){state.filter=filter.dataset.filter;renderResult();$('results').querySelector(`[data-filter="${state.filter}"]`).focus({preventScroll:true});return;}const toggle=e.target.closest('[data-toggle-reviewed]');if(toggle){toggleReviewed(Number(toggle.dataset.toggleReviewed));renderTree();renderResult();return;}const pending=e.target.closest('[data-next-pending]');if(pending){const row=nextPending();if(row)jump(row.ply,'chain');return;}const preview=e.target.closest('[data-preview]');if(preview){action(()=>previewSuggestion(Number(preview.dataset.preview)));return;}const row=e.target.closest('[data-jump]');if(row){jump(Number(row.dataset.jump),'chain');return;}const b=e.target.closest('button');if(!b)return;
  if(b.dataset.chatLine){const [id,j]=b.dataset.chatLine.split(':').map(Number);action(()=>openLine(stepChats.find(c=>c.id===id).answer.lines[j]));return;}
  if(b.dataset.openThread){openThread(threads.find(t=>t.id===Number(b.dataset.openThread)));return;}
  if(b.dataset.chainFrom){const t=threads.find(t=>t.id===Number(b.dataset.chainFrom));remember();state={cursor:t.ply,view:'chain',filter:state.filter,step:0,secondary:null,line:null,practice:null,from:t.id};returnLine=returnLearn=null;selected='';render();revealSelection();$('results').scrollTop=0;return;}
  if(b.dataset.toGeneral){ask(stepChats.find(c=>c.id===Number(b.dataset.toGeneral)).question);return;}
  if(b.dataset.topicPosition){jump(Number(b.dataset.topicPosition),'learn');return;}
  if(b.dataset.topicPractice){jump(Number(b.dataset.topicPractice),'learn');action(()=>beginLearn());return;}
  if(b.dataset.question){ask(b.dataset.question);return;}if(b.dataset.task){if(b.dataset.task==='summary')ask(initialQuestion);else if(b.dataset.task==='nine')ask('¿Fue 9. Nd2 el primer error importante?');else ask('¿Era mate después de 19...Rd2+?');return;}
  if(b.hasAttribute('data-ask')){state.step=Number(b.dataset.ask);$('question').focus();return;}
  action(async()=>{
   if(b.hasAttribute('data-step')){state.step=Number(b.dataset.step);renderResult();}
   else if(b.hasAttribute('data-evaluate')){jump(focusPly(),'evaluate');}
   else if(b.hasAttribute('data-return-analysis')){state=clone(state.secondary.context);returnLine=null;render();}
   else if(b.hasAttribute('data-answer-line'))await openLine(state.secondary.answer.lines[Number(b.dataset.answerLine)]);
   else if(b.hasAttribute('data-row-line')){const row=chainRow();await openLine({base:row.ply-1,moves:row[b.dataset.rowLine].pv,name:b.dataset.rowLine==='best'?'Candidata de Stockfish':'Jugada real y respuesta'});}
   else if(b.hasAttribute('data-position')){const row=chainRow();const ply=Number(b.dataset.position);await openLine({base:row.ply-1,moves:[game.moves[row.ply-1]],name:'Antes y después de '+row.label});state.line.offset=ply===row.ply?1:0;state.line.position=game.positions[ply];state.line.sans=game.sans.slice(0,ply);render();}
   else if(b.hasAttribute('data-back-line'))restoreLine();
   else if(b.hasAttribute('data-learn'))await beginLearn();
   else if(b.hasAttribute('data-exit-learn')){state=returnLearn.state;returnLine=returnLearn.lineReturn;returnLearn=null;selected='';render();}
   else if(b.hasAttribute('data-hint')){state.practice.hint=true;renderResult();}
   else if(b.hasAttribute('data-retry')){const p=state.practice;p.moves=[];p.sans=[];p.position=game.positions[p.base];p.result=null;p.promotion=null;selected='';render();}
   else if(b.hasAttribute('data-reply')){const p=state.practice;p.moves=p.result.played.pv.slice(0,2);p.position=await api('position',{moves:game.moves.slice(0,p.base).concat(p.moves)});p.sans=p.position.sans;render();}
   else if(b.dataset.promotion)await practiceMove(b.dataset.promotion);
  },'Actualizando la posición…');
 };
 for(const [id,delta] of [['prev',-1],['next',1]])$(id).onclick=()=>action(async()=>{if(state.line){const l=state.line;l.offset=Math.max(0,Math.min(l.moves.length,l.offset+delta));l.position=await api('position',{moves:game.moves.slice(0,l.base).concat(l.moves.slice(0,l.offset))});l.sans=l.position.sans;render();}else jump(Math.max(0,Math.min(game.moves.length,state.cursor+delta)),state.view,false);},'Actualizando la posición…');
  $('results').addEventListener('submit',e=>{const f=e.target.closest('[data-ask-step]');if(!f)return;e.preventDefault();const input=f.querySelector('input');askStep(input.value.trim()||input.placeholder,Number(f.dataset.askStep));});
 $('ask-form').onsubmit=e=>{e.preventDefault();ask($('question').value);};
}
async function start(){controls();initDisplaySettings();initShortcuts();try{game=await api('review/game');report=game.report||null;InterviewUI.headers();bind();render();if(!report)await action(async()=>{await ensureReport();render();});}catch(e){$('results').innerHTML=`<div class="lesson-prompt">${esc(e.message)} Inicia el servidor local y recarga la página.</div>`;notice('No se pudo cargar la partida.',true);}}
start();
