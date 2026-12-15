'use strict';
const requestedStudy=new URLSearchParams(location.search).get('game');
const mockTask=new URLSearchParams(location.search).get('mock');
const taskMockEnabled=['task1','task2','plan0'].includes(mockTask);
/* Lógica de consultas de Hellen (ChatIntents): responde localmente cuando reconoce la intención;
   las preguntas que no reconoce siguen yendo a las plantillas del servidor. Con ?mock= se usa siempre. */
const useIntents=question=>taskMockEnabled||ChatIntents.detect(question).length>0;
const studyId=['mauricio','gemini'].includes(requestedStudy)?requestedStudy:'entrevista';
const isGemini=studyId==='gemini';
const isInterview=studyId==='entrevista';
/* Color de quien consulta: blancas en las tres partidas del estudio; ?jugador=negras lo invierte.
   Sus jugadas van en el recorrido izquierdo y las del rival, alineadas a la derecha. */
let userColor=new URLSearchParams(location.search).get('jugador')==='negras'?'b':'w';
const $=id=>document.getElementById(id);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const es=s=>String(s).replace(/[KQRBN]/g,c=>({K:'R',Q:'D',R:'T',B:'A',N:'C'}[c]));
const clone=x=>JSON.parse(JSON.stringify(x));
const questionTitle=q=>q.split(/\[(?:Event|Site|Date|White)\s|(?:^|\n)1\.\s*e4/)[0].trim()||'Consulta sobre la partida adjunta';
const symbols={K:'♔',Q:'♕',R:'♖',B:'♗',N:'♘',P:'♙',k:'♚',q:'♛',r:'♜',b:'♝',n:'♞',p:'♟'};
const names={k:'rey',q:'dama',r:'torre',b:'alfil',n:'caballo',p:'peón'};
const PromptSuggest=window.PromptSuggestions;
const GhostSuggest=window.GhostSuggestions;
const ChatIntents=window.ChatIntents;
const debugMode=new URLSearchParams(location.search).get('debug')==='1';
const initialQuestion='Hola ChatGPT, eres experto en ajedrez, ¿podrías indicarme cuál fue mi error en esta partida, por favor?';
let game=null,report=null,busy=false,selected='',threads=[],nextThread=1,chainSeen={},pendingChat=null,stepChats=[],nextStepChat=1;
let state={cursor:0,view:'chain',filter:'all',step:0,secondary:null,line:null,practice:null};
let returnLine=null,returnLearn=null;
let queryContext=null,contextAnchor=null,ghostTimer=null,ghostActivityAt=Date.now(),currentGhost=null,ghostDismissed=false,composing=false,acceptedPromptText=null,editedAfterAcceptance=false,specificPromptsSent=0,nextGhostSuggestion=null,turnsSinceUseful=0;
let conversationStore=null,conversationErrorShown=false,evaluationScope=null;
function saveConversation(){conversationStore?.save({threads,stepChats,nextThread,nextStepChat,cursor:state.cursor,explaining:state.explaining||null,selected_id:state.secondary?.id||null,queryContext});}
function restoreConversation(){
 try{
   const key=`iajedrez:conversation:v2:${evaluationScope?evaluationScope+':':''}${studyId}:${ExplanationCore.signature(game.pgn)}`;
  conversationStore=ConversationStore.create(localStorage,key,game.pgn,message=>{if(!conversationErrorShown){conversationErrorShown=true;notice(message,true);}});
  const stored=conversationStore.load();if(!stored)return;
  threads=stored.threads;stepChats=stored.stepChats;
  nextThread=Math.max(1,...threads.map(t=>t.id+1));nextStepChat=Math.max(1,...stepChats.map(c=>c.id+1));
  queryContext=stored.queryContext||null;contextAnchor=queryContext?.start??null;
   state={...state,cursor:Math.max(0,Math.min(game.moves.length,stored.cursor||0)),secondary:threads.find(t=>t.id===stored.selected_id)||threads.at(-1)||null};
   const explaining=stored.explaining||(queryContext?.start===queryContext?.end?queryContext?.start:0);if(Number.isInteger(explaining)&&explaining>0&&explaining<=game.moves.length&&state.cursor===explaining-1)state.explaining=explaining;
 }catch{notice('La conversación continúa en memoria: almacenamiento local no disponible.',true);}
}
function sectionUI(thread,index){const section=threadSections(thread)[index];thread.sectionUI=Object.assign(Object.create(null),thread.sectionUI||{});return thread.sectionUI[section.id]??={open:false,draft:'',branches:{}};}
function threadSections(thread){thread.answer.sections=ExplanationCore.sections(thread.answer);return thread.answer.sections;}
function prepareAnswer(answer){
 const row=report?.rows.find(r=>r.ply===answer.target_ply),result=ExplanationCore.attach(ReviewTeaching.present(answer,row?.teaching,answer.question||''));
 if(!result.lines?.length&&result.intents?.length&&row&&result.sections.some(s=>['evaluation','alternative','continuation'].includes(s.kind)))result.lines=[{base:row.ply-1,moves:row.best.pv,name:'Alternativa principal de Stockfish'},{base:row.ply-1,moves:row.played.pv,name:'Jugada real y respuesta calculada'}].filter(l=>l.moves?.length);
 if(row&&result.sections.some(s=>['evaluation','alternative','continuation'].includes(s.kind))){result.engine??=report.engine;result.generated_at??=report.generated_at;result.evidence_refs=[{ply:row.ply,fields:['played','best'],engine:result.engine,generated_at:result.generated_at}];}
 return result;
}
const suggestionsEnabled=new URLSearchParams(location.search).get('suggestions')!=='0';
const clarificationLogged=new Set();
const ghostLogKey=()=>`iajedrez:ghostLog:${evaluationScope?evaluationScope+':':''}${studyId}`;
let ghostEvents=[];try{ghostEvents=JSON.parse(localStorage.getItem(ghostLogKey())||'[]');if(!Array.isArray(ghostEvents))ghostEvents=[];}catch{ghostEvents=[];}
function persistGhost(){try{localStorage.setItem(ghostLogKey(),JSON.stringify(ghostEvents));}catch{}}
function recordGhostEvent(event,fields={}){const t=window.IHCEvaluation?.now()??Date.now(),entry={event,...fields,...(window.IHCEvaluation||new URLSearchParams(location.search).get('eyetrack')==='1'?{t}:{}),timestamp:new Date(t).toISOString()};ghostEvents.push(entry);persistGhost();return entry;}
window.__ghostLog={export:()=>JSON.stringify(ghostEvents,null,2),persist:persistGhost,get events(){return ghostEvents;}};
const label=(ply,san=game?.sans[ply-1])=>ply===0?'Posición inicial':`${Math.ceil(ply/2)}${ply%2?'.':'…'} ${es(san)}`;
/* Notación figurativa para «Jugadas y variantes»: Dxd7 → ♕xd7, e4 → ♙e4. Se usa la silueta de contorno
   con el color del texto de la casilla: tinta oscura en la casilla blanca y blanca en la negra.
   El lector de pantalla sigue oyendo la inicial en español (D, T, A, C, R); el peón no lleva inicial. */
function figurine(letter,white){return `<span class="fig ${white?'fig-white':'fig-black'}${letter==='P'?' fig-pawn':''}" aria-hidden="true">${symbols[letter]}\uFE0E</span>${letter==='P'?'':`<span class="sr-only">${es(letter)}</span>`}`;}
const sanHTML=ply=>{const san=game.sans[ply-1],white=ply%2===1,promo=s=>s.replace(/=([QRBN])/,(m,l)=>'='+figurine(l,white));return /^[a-h]/.test(san)?figurine('P',white)+promo(esc(san)):promo(esc(san).replace(/^([KQRBN])/,(m,l)=>figurine(l,white)));};
const labelHTML=ply=>ply===0?'Posición inicial':`${Math.ceil(ply/2)}${ply%2===1?'.':'…'} `+sanHTML(ply);
const severityOrder={grave:0,error:1,inacc:2};
/* Prompt precalculado: «Señala mis errores e imprecisiones.» colorea en «Jugadas y variantes» las casillas
   de las jugadas del bando del usuario que Stockfish clasificó. Hasta pedirlo, las casillas solo llevan el color del bando. */
const MARK_ERRORS_PROMPT='Señala mis errores e imprecisiones.';
const isMarkErrorsQuestion=q=>/\b(?:senala|senalame|marca|marcame|muestra|muestrame|resalta|colorea)\b.*\berrores\b/.test(ChatIntents.normalize(q));
const markedKey=()=>`errors-marked:${ExplanationCore.signature(game.pgn)}`;
let errorsMarked=false;
function restoreErrorsMarked(){errorsMarked=readStore(markedKey(),false)===true;}
function setErrorsMarked(value){errorsMarked=value;writeStore(markedKey(),value);}
async function askMarkErrors(question){
 if(busy)return;let added=null;
 await action(async()=>{
  await ensureReport();
  const coverage=sideCoverage(userColor);if(coverage.analysed<coverage.total)await completeSideAnalysis(userColor);
  const rows=sideRows(userColor).filter(r=>severityOf(r)).sort((a,b)=>a.ply-b.ply),side=userColor==='w'?'blancas':'negras';
  setErrorsMarked(true);
  const groups=SEVERITY.map(s=>({...s,list:rows.filter(r=>severityOf(r)===s.id)})).filter(g=>g.list.length);
  const paragraphs=rows.length?[`Marqué ${rows.length} ${rows.length===1?'jugada tuya':'jugadas tuyas'} (${side}) en «Jugadas y variantes»: rojo oscuro para errores graves, naranja para errores y amarillo para imprecisiones.`,...groups.map(g=>`${g.name} (${g.symbol}): ${g.list.map(r=>label(r.ply)).join(', ')}.`),'Pulsa una casilla coloreada para ver esa posición y pregunta por qué fue un error.']:[`No encontré errores ni imprecisiones en tus jugadas (${side}) en este análisis.`];
  const first=groups[0]?.list.slice().sort((a,b)=>b.priority-a.priority)[0];
  const answer=ExplanationCore.attach({question,paragraphs,highlightPlys:[],intents:['marcar_errores'],contributions:[],target_ply:0,suggestion:first?`¿Por qué ${label(first.ply)} fue ${({grave:'un error grave',error:'un error',inacc:'una imprecisión'})[severityOf(first)]}?`:null,source:`Clasificación de ${report.engine||'Stockfish'} guardada para esta partida; el color indica la caída estimada de la evaluación.`});
  added={id:nextThread++,question,answer,context:{...clone({...state,line:null,practice:null,secondary:null}),queryContext:null},ply:0,learn:null};
  threads.push(added);remember();
  state={cursor:state.cursor,view:'chain',filter:state.filter,step:0,secondary:added,line:null,practice:null};returnLine=returnLearn=null;selected='';
 },'Buscando tus errores e imprecisiones…');
 if(!added)return;
 nextGhostSuggestion=added.answer.suggestion;recordUsefulTurn(added.answer);
 $('question').value='';resetGhostIdle();render();showMobilePanel('tree-panel');
 document.getElementById('t-'+added.id)?.scrollIntoView({block:'nearest'});
}
function contextWorstRow(context=queryContext){
 if(!report||!context)return null;
 return report.rows.filter(r=>r.ply>=context.start&&r.ply<=context.end&&severityOf(r))
  .sort((a,b)=>severityOrder[severityOf(a)]-severityOrder[severityOf(b)]||b.priority-a.priority)[0]||null;
}
function contextMove(context=queryContext){
 if(!context)return null;
 const worst=contextWorstRow(context),ply=worst?.ply??context.end;
 return {ply,label:label(ply),row:worst};
}
/* Preguntas como «¿Qué pasó en la jugada 16?» llevan el contenido de Aprender de esa jugada a Concatenar. */
/* Jugada nombrada en la pregunta («jugada 16», «16.», «16…», «45. Cc7»): el tablero y «Jugadas y variantes» la muestran. */
function questionPly(question){if(!game)return null;const r=ChatIntents.moveReference(question);if(r){const p=r.number*2-(r.black?0:1);if(p>=1&&p<=game.moves.length)return p;}return ChatIntents.findMove(question,{rows:game.sans.map((_,i)=>({ply:i+1,label:label(i+1)}))})?.ply||null;}
function learnPly(question,context){const req=ChatIntents.learnRequest(question);if(!req)return null;const ply=req.number?req.number*2-(req.black?0:1):contextTargetPly(context);return ply&&game&&ply<=game.moves.length?ply:null;}
/* Toda consulta se cuelga en «Jugadas y variantes»: de la jugada que trata o, si no nombra ninguna, de la mostrada. */
function treePly(target){return Number.isInteger(target)&&target>0&&target<=game.moves.length?target:state.cursor;}
function contextTargetPly(context){return context?(contextWorstRow(context)?.ply||context.end):0;}
function contextLabel(context=queryContext){
 if(!context)return '';
 return context.start===context.end?label(context.start):`${label(context.start)} – ${label(context.end)}`;
}
function historyForMove(ply){return [...threads,...stepChats].filter(t=>(t.answer.target_ply||t.ply)===ply).map(t=>t.question);}
function nextContextSuggestion(ply,text=''){const row=report?.rows.find(r=>r.ply===ply);return GhostSuggest.getGhostSuggestion({text,selectedMove:ply?label(ply):'',moveClass:row?severityOf(row):null,tab:'Concatenar',hasAlternative:!!row?.best?.san?.length,history:historyForMove(ply),engineReply:row?.teaching?.reply?.san||''});}
function renderQueryContext(){
  const meta=contextMove(),chip=$('composer-context');
   if(chip){chip.textContent=queryContext?`${meta?.label||contextLabel()} ×`:'Chat general · cualquier jugada';chip.setAttribute('aria-label',queryContext?`Contexto ${meta?.label||contextLabel()}. Pulsa para volver al chat general.`:'Chat general · cualquier jugada');chip.setAttribute('aria-pressed',String(!!queryContext));}
   $('question').placeholder=queryContext?(historyForMove(meta?.ply).length?nextContextSuggestion(meta.ply)||'Escribe otra pregunta sobre esta posición…':'Pregunta sobre esta jugada… p. ej. ¿Qué pasó en esta jugada?'):`Pregunta sobre la partida… p. ej. ¿Qué pasó en la jugada ${isGemini?12:isInterview?16:9}?`;
}
function selectQueryContext(ply,extend=false){
 if(!Number.isInteger(ply)||ply<0||ply>game.moves.length)return;
 if(ply===0){queryContext=null;contextAnchor=null;}
 else if(extend&&contextAnchor!==null){queryContext={start:Math.min(contextAnchor,ply),end:Math.max(contextAnchor,ply)};if(queryContext.start!==queryContext.end)recordGhostEvent('range_selected',{inicio:label(queryContext.start),fin:label(queryContext.end)});}
 else {contextAnchor=ply;queryContext={start:ply,end:ply};}
 ghostDismissed=false;renderQueryContext();renderTree();resetGhostIdle();refreshGhost();
}
function removeQueryContext(){if(!queryContext)return;const previous=$('composer-context').textContent;queryContext=null;contextAnchor=null;recordGhostEvent('context_chip_removed',{texto:previous});ghostDismissed=false;renderQueryContext();renderTree();resetGhostIdle();refreshGhost();$('question').focus();}
function promptState(idleMs=Date.now()-ghostActivityAt){
  const active=contextMove(),row=active?.row;
   return {move:active?.label||'',range:queryContext&&queryContext.start!==queryContext.end?contextLabel():'',rangeMove:active?.label||'',severity:row?severityOf(row):null,idleMs,initialEnabled:specificPromptsSent<3,initialSuggestion:nextGhostSuggestion};
}
function resetGhostIdle(){clearTimeout(ghostTimer);ghostActivityAt=Date.now();ghostTimer=setTimeout(()=>refreshGhost(),4000);}
function ghostType(text){return $('question').value.trim()?'prefijo':'inicial';}
function syncGhostLayer(){
 const input=$('question'),ghost=$('autocomplete-ghost');if(!input||!ghost)return;
 const style=getComputedStyle(input);
 for(const key of ['fontFamily','fontSize','fontWeight','fontStyle','letterSpacing','lineHeight','textAlign','textTransform','wordSpacing'])ghost.style[key]=style[key];
 ghost.style.paddingTop=`${parseFloat(style.paddingTop)-input.scrollTop}px`;ghost.style.paddingRight=style.paddingRight;
 ghost.style.paddingBottom=style.paddingBottom;ghost.style.paddingLeft=`${parseFloat(style.paddingLeft)-input.scrollLeft}px`;
 ghost.style.height=`${input.clientHeight}px`;ghost.style.width=`${input.clientWidth}px`;
}
function refreshGhost({userEdited=false}={}){
 const input=$('question'),ghost=$('autocomplete-ghost'),controlsBox=$('ghost-controls'),help=$('ghost-help');if(!input||!ghost)return;
 if(userEdited&&currentGhost){recordGhostEvent('suggestion_ignored',{tipo:currentGhost.type,texto:currentGhost.text});currentGhost=null;}
  if(userEdited){ghostDismissed=false;if(input.value.trim())nextGhostSuggestion=null;if(acceptedPromptText!==null&&input.value!==acceptedPromptText)editedAfterAcceptance=true;}
 const atEnd=input.selectionStart===input.value.length&&input.selectionEnd===input.value.length;
 const raw=input.value,completionAllowed=atEnd&&!composing&&!ghostDismissed;
  const active=contextMove(),row=active?.row;
   const suggestion=completionAllowed&&suggestionsEnabled?nextContextSuggestion(active?.ply||0,raw):null;
  const next=suggestion?{type:raw.trim()?'prefijo':'inicial',text:suggestion,base:raw}:null;
 const changed=next&&(!currentGhost||currentGhost.text!==next.text||currentGhost.type!==next.type);
  if(changed)recordGhostEvent('ghost_shown',{tipo:next.type,texto:next.text});
 currentGhost=next;
 if(next){
  if(next.type==='prefijo')ghost.innerHTML=`<span class="ghost-prefix">${esc(raw)}</span><span>${esc(next.text)}</span>`;
  else ghost.innerHTML=`<span>${esc(next.text)}</span>`;
  input.classList.add('has-ghost');controlsBox.classList.add('visible');help.textContent=`Sugerencia ${next.text}. Pulsa Tab o flecha derecha para aceptarla; Escape para descartarla. También puedes usar el botón Usar sugerencia.`;
 }else{ghost.innerHTML='';input.classList.remove('has-ghost');controlsBox.classList.remove('visible');help.textContent='';}
 syncGhostLayer();
}
/* Autocompletado también en las consultas de cada paso: sugerencias ligadas a la jugada del paso.
   Tab o → la aceptan (con el cursor al final), Esc la descarta; solo se muestra en el campo con foco. */
let stepGhost=null;
function stepGhostSuggestion(raw,ply){
  if(!suggestionsEnabled)return null;
  if(historyForMove(ply).length){const next=nextContextSuggestion(ply,raw);return next?{type:raw.trim()?'prefijo':'inicial',text:next}:null;}
 const row=report?.rows.find(r=>r.ply===ply),move=ply>0&&game?.sans[ply-1]?label(ply):'',isError=!!(row&&severityOf(row)),hasAlt=!!row?.best?.san?.length;
 const options=[];
 if(move&&isError&&hasAlt)options.push(`¿Por qué ${move} fue un error y qué alternativa era mejor?`);
 if(move&&isError)options.push(`¿Por qué ${move} fue un error?`);
 if(move&&hasAlt)options.push(`¿Qué alternativa era mejor en ${move}?`,`Compara ${move} con la alternativa del motor.`);
 if(move)options.push(`¿Qué pasó después de ${move}?`,`¿Cuál es la evaluación tras ${move}?`);
 options.push('¿Puedes explicarlo con más detalle?','¿Cuánto valen las piezas?');
 if(!raw.trim())return {type:'inicial',text:options[0]};
 const strip=s=>s.replace(/^\s*¿?/,''),body=strip(raw),key=GhostSuggest.normalize(body);
 if(key.length<2)return null;
 for(const o of options){const ob=strip(o);if(ob.length>body.length&&GhostSuggest.normalize(ob).startsWith(key))return {type:'prefijo',text:ob.slice(body.length)};}
 const g=GhostSuggest.getGhostSuggestion({text:raw,selectedMove:move,moveClass:row?severityOf(row):null,tab:'Concatenar',hasAlternative:hasAlt});
 return g?{type:'prefijo',text:g}:null;
}
function renderStepGhost(input){
 const form=input?.closest('.step-ask-form'),layer=form?.querySelector('.step-ghost'),hint=form?.nextElementSibling;if(!layer)return;
 const atEnd=input.selectionStart===input.value.length&&input.selectionEnd===input.value.length;
 const s=document.activeElement===input&&atEnd&&!busy&&input.dataset.ghostDismissed!=='1'?stepGhostSuggestion(input.value,Number(form.dataset.stepPly)):null;
 if(s&&(!stepGhost||stepGhost.input!==input||stepGhost.text!==s.text))recordGhostEvent('ghost_shown',{tipo:s.type,texto:s.text,paso:Number(form.dataset.askStep)+1});
 if(s)stepGhost={...s,input,base:input.value};else if(stepGhost?.input===input)stepGhost=null;
 layer.innerHTML=s?`${s.type==='prefijo'?`<span class="ghost-prefix">${esc(input.value)}</span>`:''}<span>${esc(s.text)}</span>`:'';
 input.classList.toggle('has-ghost',!!s);
 if(hint?.classList.contains('step-ghost-hint')){hint.hidden=!s;hint.innerHTML=s?`Completar sugerencia: <kbd>Tab</kbd><span class="sr-only"> Sugerencia: ${esc(s.text)}. Escape para descartarla.</span>`:'';}
 if(s){const st=getComputedStyle(input);for(const k of ['fontFamily','fontSize','fontWeight','letterSpacing','lineHeight','paddingTop','paddingBottom','paddingRight','borderTopWidth','borderRightWidth','borderBottomWidth','borderLeftWidth'])layer.style[k]=st[k];layer.style.paddingLeft=`${parseFloat(st.paddingLeft)-input.scrollLeft}px`;}
}
function acceptStepGhost(input){
 const g=stepGhost;if(!g||g.input!==input)return;
 input.value=(g.type==='inicial'?g.text:g.base+g.text).slice(0,input.maxLength);
 input.setSelectionRange(input.value.length,input.value.length);input.dataset.ghostDismissed='1';
 recordGhostEvent('ghost_accepted',{tipo:g.type,texto:g.text,paso:Number(input.closest('.step-ask-form').dataset.askStep)+1});
 stepGhost=null;renderStepGhost(input);
 const form=input.closest('.step-ask-form'),thread=threads.find(t=>t.id===Number(form.dataset.thread));if(thread){sectionUI(thread,Number(form.dataset.askStep)).draft=input.value;saveConversation();}
}
function bindStepGhost(){
 const box=$('results'),field=e=>e.target.closest?.('.step-ask-input');
  box.addEventListener('input',e=>{const input=field(e);if(!input)return;delete input.dataset.ghostDismissed;renderStepGhost(input);const form=input.closest('.step-ask-form'),thread=threads.find(t=>t.id===Number(form.dataset.thread));if(thread){sectionUI(thread,Number(form.dataset.askStep)).draft=input.value;saveConversation();}});
 for(const name of ['focusin','click','keyup','select'])box.addEventListener(name,e=>{const input=field(e);if(input&&!(name==='keyup'&&['Tab','Escape'].includes(e.key)))renderStepGhost(input);});
 box.addEventListener('focusout',e=>{const input=field(e);if(input)setTimeout(()=>renderStepGhost(input));});
 box.addEventListener('keydown',e=>{
  const input=field(e);if(!input||e.isComposing||!stepGhost||stepGhost.input!==input)return;
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();recordGhostEvent('ghost_dismissed',{tipo:stepGhost.type,texto:stepGhost.text});input.dataset.ghostDismissed='1';renderStepGhost(input);return;}
  if(!['Tab','ArrowRight'].includes(e.key)||e.shiftKey||input.selectionStart!==input.value.length||input.selectionEnd!==input.value.length)return;
  e.preventDefault();acceptStepGhost(input);
 });
}
function acceptGhost(){
 if(!currentGhost)return;
 const input=$('question'),g=currentGhost;
 input.value=(g.type==='inicial'?g.text:g.base+g.text).slice(0,input.maxLength);
 input.focus();input.setSelectionRange(input.value.length,input.value.length);
   recordGhostEvent('ghost_accepted',{tipo:g.type,texto:g.text});acceptedPromptText=input.value;editedAfterAcceptance=false;ghostDismissed=true;currentGhost=null;nextGhostSuggestion=null;
 document.querySelector('.send').classList.toggle('ready',!!input.value.trim());refreshGhost();
}
const focusPly=()=>state.practice?state.practice.base+1:state.line?state.line.focus:state.explaining||state.cursor;
// The move being discussed is not the board position: explain N from N-1.
function consultMove(ply){if(!Number.isInteger(ply)||ply<1||ply>game.moves.length)return;state={...state,cursor:ply-1,explaining:ply,line:null,practice:null};queryContext={start:ply,end:ply};contextAnchor=ply;returnLine=returnLearn=null;selected='';}
const currentRow=()=>report?.rows.find(r=>r.ply===focusPly());
const score=s=>s.mate_white!==null?`Mate ${s.mate_white>0?'blancas':'negras'} · ${Math.abs(s.mate_white)}`:`${s.cp_white>=0?'+':''}${(s.cp_white/100).toFixed(2)} · ${Math.abs(s.cp_white)<30?'posición equilibrada':`${Math.abs(s.cp_white)>=200?'ventaja clara':'ventaja'} de ${s.cp_white>0?'blancas':'negras'}`}`;
const loss=r=>r.loss_cp===null?r.kind:`${(r.loss_cp/100).toFixed(2)} peones`;
const button=(title,attrs='')=>`<button type="button" class="small-button" ${attrs}>${title}</button>`;
function notice(text,error=false){$('notice').textContent=text;$('notice').classList.toggle('show',!!text);$('notice').classList.toggle('error',error);}
async function api(path,data,extra={}){const query=new URLSearchParams({...path.startsWith('review/')?{game:studyId}:{},...extra});const r=await fetch('/api/'+path+(query.size?'?'+query:''),{...(data===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})});if(!r.ok){let body;try{body=await r.json();}catch{throw Error('No se pudo conectar con el servidor.');}throw Error(typeof body.detail==='string'?body.detail:'Revisa los datos de la consulta.');}return r.json();}
function controls(){const learning=!!state.practice;const inLine=state.line;$('first').disabled=busy||!game||(!inLine&&!learning&&state.cursor===0);$('last').disabled=busy||!game||(!inLine&&!learning&&state.cursor===game.moves.length);$('prev').disabled=busy||!game||learning||(inLine?inLine.offset===0:state.cursor===0);$('next').disabled=busy||!game||learning||(inLine?inLine.offset===inLine.moves.length:state.cursor===game.moves.length);$('question').disabled=busy||!game||learning;$('ask-form').querySelector('.send').disabled=busy||!game||learning;document.querySelectorAll('.step-ask-input,.step-ask-send').forEach(el=>el.disabled=busy);$('results').setAttribute('aria-busy',String(busy));}
async function action(work,message='Consultando Stockfish…'){if(busy)return;const before=clone(state),oldLine=returnLine&&clone(returnLine),oldLearn=returnLearn&&clone(returnLearn);busy=true;notice(message);controls();try{await work();notice('');}catch(e){state=before;returnLine=oldLine;returnLearn=oldLearn;render();notice(e.message,true);}finally{busy=false;controls();}}
async function ensureReport(){if(!report)report=await api('review/analyze',{});}
async function ensureTeaching(ply){const row=report?.rows.find(r=>r.ply===ply);if(row&&!row.teaching)row.teaching=await api('review/teaching',{question:'Explicación de la posición',ply});}
const materialValue={p:1,n:3,b:3,r:5,q:9,k:0};
function materialAt(ply){const totals={blancas:0,negras:0};for(const piece of Object.values(game.positions[ply].pieces)){const side=piece===piece.toUpperCase()?'blancas':'negras';totals[side]+=materialValue[piece.toLowerCase()]||0;}return totals;}
function normalizedText(text){return ChatIntents.normalize(text);}
function intentRow(row){
 if(!row)return null;
 const severity=severityOf(row);
 return {ply:row.ply,label:label(row.ply),evaluation:score(row.played),severity:severity==='grave'?'error grave':severity==='error'?'error':severity==='inacc'?'imprecisión':row.kind||'sin clasificar',bestMove:row.best?.san?.[0]?es(row.best.san[0]):'',bestEvaluation:row.best?score(row.best):'',bestLine:row.best?.san?.slice(0,5).map(es).join(' '),playedLine:row.played?.san?.slice(0,5).map(es).join(' '),lossText:loss(row)};
}
function intentData(context,targetPly=null){
 const rows=report?.rows||[];
 const mine=sideRows(userColor),worst=mine.filter(r=>Number.isFinite(r.loss_cp)).sort((a,b)=>b.loss_cp-a.loss_cp)[0]||null;
 const grave=mine.filter(r=>severityOf(r)).sort((a,b)=>b.priority-a.priority);
 const selected=context?(contextWorstRow(context)||rows.find(r=>r.ply===context.end)):targetPly?rows.find(r=>r.ply===targetPly):null;
 return {
  worstRow:intentRow(worst),
  graveRows:grave.map(intentRow),
  rows:rows.map(intentRow),
  selectedRow:intentRow(selected),
  selectedMove:context?contextMove(context)?.label:null
 };
}
async function askTaskMock(question,selectedContext=queryContext){
 question=question.trim();if(!question||busy)return;
 let added=null;
 nextGhostSuggestion=null;
 await action(async()=>{
  await ensureReport();
  const learnTarget=learnPly(question,selectedContext),refPly=questionPly(question);
  const data=refPly||(learnTarget&&!selectedContext)?intentData(null,refPly||learnTarget):intentData(selectedContext);
  const composed=ChatIntents.compose(question,data);
   const ranking=composed.intents.some(i=>['peor_error','donde_error'].includes(i));
   const targetPly=refPly||learnTarget||(composed.highlightPlys.length===1?composed.highlightPlys[0]:0)||(!ranking&&selectedContext?contextTargetPly(selectedContext):0)||ChatIntents.findMove(question,data)?.ply||0;
   if(targetPly)await ensureTeaching(targetPly);
   const answer=prepareAnswer({...composed,question,target_ply:targetPly});
  const context=clone({...state,line:null,practice:null,secondary:null});
  added={id:nextThread++,question,answer,context:{...context,queryContext:clone(selectedContext)},ply:treePly(targetPly),learn:learnTarget};
   threads.push(added);if(new URLSearchParams(location.search).get('eyetrack')==='1')recordGhostEvent('assistant_response_shown',{thread_id:added.id});remember();
   state={cursor:targetPly||state.cursor,view:'chain',filter:state.filter,step:0,secondary:added,line:null,practice:null};
   if(targetPly){consultMove(targetPly);added.context.queryContext=clone(queryContext);}
  returnLine=returnLearn=null;selected='';
 },'Preparando respuesta…');
  if(!added)return;
  recordUsefulTurn(added.answer);
  nextGhostSuggestion=added.answer.suggestion;markAnswerReviewed(added.answer);
 $('question').value='';resetGhostIdle();render();revealSelection();showMobilePanel('right-panel');
 const entry=document.getElementById('t-'+added.id);entry?.scrollIntoView({block:'nearest'});
 if(debugMode)recordGhostEvent('mock_reply',{texto:added.answer.source,intenciones:ChatIntents.detect(question)});
}
function hideMenu(){}
function showMobilePanel(name){const layout=document.querySelector('.layout');if(innerWidth<=660)layout.scrollTo({left:document.querySelector('.'+name).offsetLeft-10,behavior:'instant'});}
function currentPosition(){return state.practice?.position||state.line?.position||game.positions[state.cursor];}
// Read-only snapshot metadata for evaluation; never mutates navigation or play.
window.IAjedrezViewState=()=>({study:studyId,cursor:state.cursor,view:state.view,selected_thread:state.secondary?.id||null,query_context:queryContext&&{...queryContext},board_fen:game?currentPosition()?.fen||null:null,variant:state.line?{base:state.line.base,offset:state.line.offset,moves:state.line.moves}:null,practice:state.practice?{base:state.practice.base,moves:state.practice.moves}:null});
if(new URLSearchParams(location.search).get('evaluation')==='1')window.IAjedrezEvaluation={
 ready:()=>!!game,
 expected(){const color=window.IHCEvaluation?.session.usability?.participant.bando||userColor,rows=(report?.rows||[]).filter(r=>(r.ply%2?'w':'b')===color),first=rows.filter(r=>severityOf(r)==='grave').sort((a,b)=>a.ply-b.ply)[0],row=currentRow()||first,next=nextPending();return {game:studyId,bando:color,primer_error_ply:first?.ply??null,error_ply:row?.ply??null,jugada_real:row?label(row.ply):null,jugada_real_uci:row?.move??null,alternativa:row?.best?.san?.[0]??null,alternativa_uci:row?.best?.pv?.[0]??null,siguiente_error_ply:next?.ply??null,pending_error_plies:errorRows().filter(r=>!reviewed.has(r.ply)&&r.ply!==row?.ply).map(r=>r.ply),board_fen:game?currentPosition()?.fen:null};},
 beginParticipant(scope,color){evaluationScope=scope;conversationStore=null;conversationErrorShown=false;threads=[];stepChats=[];nextThread=nextStepChat=1;chainSeen={};pendingChat=null;queryContext=contextAnchor=null;returnLine=returnLearn=null;selected='';reviewed.clear();lastReviewed=null;errorsMarked=false;ComparisonUI.reset();backStack.length=0;userColor=color;userConfirmed=false;reviewSide='user';ghostEvents=[];clarificationLogged.clear();nextGhostSuggestion=null;state={cursor:0,view:'chain',filter:'all',step:0,secondary:null,line:null,practice:null};$('question').value='';restoreConversation();saveReviewed();resetGhostIdle();InterviewUI.headers();render();}
};
function renderBoard(){if(!game)return;const pos=currentPosition(),practice=state.practice,line=state.line;
  let last=practice?.moves.at(-1)||(line?line.moves[line.offset-1]:state.explaining?null:game.moves[state.cursor-1]);
 let html='';for(let rank=8;rank>=1;rank--)for(const file of 'abcdefgh'){
  const square=file+rank,p=pos.pieces[square];const targets=selected&&pos.legal.some(m=>m.startsWith(selected+square));
  const classes=`square ${('abcdefgh'.indexOf(file)+rank)%2?'dark':'light'} ${last?.slice(0,2)===square?'from':''} ${last?.slice(2,4)===square?'to':''} ${selected===square?'learn-origin':''} ${targets?'target-hint':''} ${practice?'learn-square':''}`;
  const piece=p?`<span class="piece ${p===p.toUpperCase()?'white':'black'}" aria-hidden="true">${symbols[p]}</span>`:'';
  const description=esc(square+(p?' '+names[p.toLowerCase()]+' '+(p===p.toUpperCase()?'blanco':'negro'):' vacía'));
  html+=practice?`<button type="button" class="${classes}" data-square="${square}" aria-label="${description}">${piece}</button>`:`<div class="${classes}" data-square="${square}" aria-label="${description}" title="${description}">${piece}</div>`;
 }
 $('board').innerHTML=html+boardArrows();
  $('current-move').textContent=practice?(practice.moves.length?label(practice.base+practice.moves.length,practice.sans.at(-1)):'Antes de '+label(practice.base+1)):line?(line.offset?label(line.base+line.offset,line.sans.at(-1)):'Antes de la variante'):state.explaining?'Antes de '+label(state.explaining):label(state.cursor);
  const moveRow=!practice&&!line&&report?.rows.find(r=>r.ply===focusPly());
  $('move-subtitle').innerHTML=practice?'Práctica · variante propia':line?`Variante · ${line.offset}/${line.moves.length}`:moveRow?`${severityBadge(moveRow,true)} · <span title="Evaluación de la posición después de la jugada, desde blancas">${esc(score(moveRow.played))}</span>${moveRow.loss_cp!==null&&moveRow.loss_cp>=50?` · pérdida estimada: ${(moveRow.loss_cp/100).toFixed(2)} peones`:''}`:esc(state.cursor%2===0&&state.cursor?'Jugada de negras':'Partida de '+game.headers.White);
  $('move-subtitle').title=$('move-subtitle').textContent;
 $('side-to-move').textContent=(pos.checkmate?'Jaque mate':`Turno: ${pos.turn}${pos.check?' · jaque':''}`);
 $('board').setAttribute('aria-label','Tablero: '+$('current-move').textContent);
  const hint=$('board-mode-hint');hint.classList.remove('warn');hint.hidden=!practice&&!line&&!state.explaining;hint.textContent=practice?'Selecciona una pieza y un destino legal.':line?'Recorre la variante con ‹ ›. Esc vuelve a la partida.':state.explaining?'Naranja: real · Verde a trazos: alternativa · Granate: rival en partida':'';hint.title='La flecha granate representa la respuesta real del rival DESPUÉS de la jugada consultada, no una respuesta a la alternativa verde. Si real y candidata coinciden, se muestra una sola flecha para ambas.';
 document.querySelector('.sample-tag').textContent=practice||line?'Exploración: la partida original se conserva.':`Resultado PGN: ${game.headers.Result} · ${isInterview?'negras ganan por tiempo':'motivo no especificado'}`;
}
function revealSelection(){const scroller=document.querySelector('.tree-scroll'),entry=$('tree').querySelector('.tree-entry.selected');if(!entry)return;const rect=(entry.querySelector('.tree-move-row')||entry).getBoundingClientRect(),area=scroller.getBoundingClientRect(),header=scroller.querySelector('.tree-lanes')?.getBoundingClientRect(),top=Math.max(area.top,header?.bottom||area.top)+8;if(rect.top<top)scroller.scrollTop+=rect.top-top;else if(rect.bottom>area.bottom-8)scroller.scrollTop+=rect.bottom-area.bottom+8;}
/* Consultas en «Jugadas y variantes»: cada pregunta principal y, debajo, las hechas dentro de sus pasos. */
function queryLinks(ply){return threads.filter(t=>t.ply!==null&&t.ply===ply).map(t=>`<button type="button" class="tree-move query-link" data-thread="${t.id}">↳ ${esc(questionTitle(t.question))}</button>`+stepChats.filter(c=>c.threadId===t.id).map(c=>`<button type="button" class="tree-move query-link step-query-link" data-step-chat="${c.id}" title="Consulta del paso ${c.step+1}">↳ <span class="step-query-no">Paso ${c.step+1}</span> ${esc(c.question)}</button>`).join('')).join('');}
function openStepChat(c){const t=threads.find(t=>t.id===c.threadId);if(!t)return;const index=c.sectionId?threadSections(t).findIndex(s=>s.id===c.sectionId):c.step;if(index<0)return;sectionUI(t,index).branches[c.id]=true;openThread(t);if(c.answer.target_ply){consultMove(c.answer.target_ply);renderBoard();renderTree();renderQueryContext();}const branch=document.getElementById('branch-'+c.id);branch?.querySelector('summary')?.focus({preventScroll:true});branch?.scrollIntoView({block:'nearest'});saveConversation();}
/* «Jugadas y variantes» en filas «N. blancas negras»: casilla blanca con tinta oscura y casilla negra con tinta blanca. */
function treeLanes(){const lane=c=>{const mine=c===userColor,side=c==='w'?'blancas':'negras',who=mine?(userConfirmed?'Tus jugadas':'Bando provisional'):(userConfirmed?'Jugadas del rival':'Otro bando');return `<span class="lane-${c==='w'?'white':'black'} ${mine?'lane-player':'lane-rival'}" title="${who} (${side})"><i class="lane-dot ${side}" aria-hidden="true"></i><span class="lane-text"><b>${c==='w'?'Blancas':'Negras'}${userConfirmed?(mine?' · Tú':' · Rival'):''}</b><small>${esc(game.headers[c==='w'?'White':'Black']||side)}</small></span></span>`;};return `<div class="tree-lanes move-head"><span class="move-no-head" aria-hidden="true">#</span>${lane('w')}${lane('b')}</div>${errorsMarked?`<div class="mark-legend" aria-label="Leyenda de errores marcados"><span class="mark-grave">Grave</span><span class="mark-error">Error</span><span class="mark-inacc">Imprecisión</span><button type="button" class="mark-clear" data-clear-marks title="Quitar los colores de errores">Quitar</button></div>`:''}`;}
function treeEntry(ply,highlighted){
 if(ply>game.moves.length)return '<div class="tree-entry empty-move" aria-hidden="true"></div>';
 const color=ply%2?'w':'b',row=report?.rows.find(r=>r.ply===ply),qs=threads.filter(t=>t.ply===ply);
 const sev=errorsMarked&&color===userColor?severityOf(row):null;
 const quality=sev&&({grave:'Error grave',error:'Error',inacc:'Imprecisión'})[sev];
 const selectedContext=queryContext&&ply>=queryContext.start&&ply<=queryContext.end;
 return `<div class="tree-entry ${color==='w'?'white-move':'black-move'} ${color===userColor?'player-move':'rival-move'} ${sev?`annotated-move mark-${sev}`:''} ${focusPly()===ply?'selected':''} ${selectedContext?'context-selected':''} ${highlighted.has(ply)?'ghost-highlight':''}"><div class="tree-move-row"><button type="button" class="tree-move" data-ply="${ply}" ${sev?`data-error-ply="${ply}" title="${quality}"`:''} ${focusPly()===ply?'aria-current="step"':''}><span class="move-san"><span class="sr-only">${Math.ceil(ply/2)}${ply%2?'.':'…'} </span>${sanHTML(ply)}${sev?`<span class="sr-only">, ${quality.toLowerCase()}</span>`:''}${sev&&reviewed.has(ply)?' <span class="rev-mark" title="Revisado" aria-label="revisado">✓</span>':''}</span></button></div>${qs.length?`<div class="query-count-row"><span class="query-count" title="Consultas vinculadas a esta jugada">${qs.length} ${qs.length===1?'consulta':'consultas'}</span></div>`:''}</div>`;
}
function renderTree(){if(!game)return;let html=treeLanes()+`<div class="tree-entry start-entry ${state.cursor===0&&!state.line&&!state.practice?'selected':''}">${button('Posición inicial','data-ply="0"')}${queryLinks(0)}</div>`;const highlighted=new Set([...threads,...stepChats].flatMap(t=>t.answer.highlightPlys||[]));
 for(let ply=1;ply<=game.moves.length;ply+=2){
  html+=`<div class="move-pair"><span class="move-no" aria-hidden="true">${Math.ceil(ply/2)}.</span>${treeEntry(ply,highlighted)}${treeEntry(ply+1,highlighted)}</div>`;
  for(const p of [ply,ply+1])if(p<=game.moves.length&&threads.some(t=>t.ply===p))html+=`<div class="branch-wrap pair-queries ${p%2?'white-queries':'black-queries'}" data-for-ply="${p}"><div class="branch-label">Consultas · ${esc(label(p))}</div>${queryLinks(p)}</div>`;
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
function chain(){return threads.length?secondary():'';}
function stepThreads(ply,step,threadId=null){const thread=threads.find(t=>t.id===threadId),section=thread&&threadSections(thread)[step];return stepChats.filter(c=>(c.sectionId?c.sectionId===section?.id:c.step===step)&&(threadId===null||c.threadId===threadId));}
function stepAnswer(c,open=false){
 const sections=ExplanationCore.sections(c.answer);
 const source=`${c.answer.source||'Tutor local de alcance limitado.'}${c.answer.engine?' · '+c.answer.engine:''}${c.answer.generated_at?' · '+c.answer.generated_at:''}`;
  return `<details id="branch-${c.id}" class="explanation-branch" data-branch="${c.id}" ${open?'open':''}><summary>${esc(c.question)}</summary><div class="branch-answer">${sections.map(s=>`${sections.length>1?`<h4>${esc(s.title)}</h4>`:''}${s.paragraphs.map(p=>`<p>${fmt(p)}</p>`).join('')}`).join('')}${!sections.length?'<p class="hint">No hay un detalle adicional respaldado sin repetir lo mostrado. Puedes elegir otra pregunta.</p>':''}${(c.answer.followups||[]).map(q=>`<button type="button" class="small-button" data-step-option="${esc(q)}" data-step="${c.step}" data-step-ply="${c.answer.target_ply||c.ply}" data-thread="${c.threadId}">${esc(q)}</button>`).join('')}${(c.answer.lines||[]).map((l,j)=>`<button type="button" id="chat-line-${c.id}-${j}" class="explanation-link" data-chat-line="${c.id}:${j}">${esc(l.name||'Ver variante')}</button>`).join('')}<details class="explanation-source branch-source"><summary>Sobre esta ampliación</summary><p>${esc(source)}</p></details></div></details>`;
}
function usefulAnswer(answer){return answer?.supported!==false&&(answer?.paragraphs||[]).length>0&&(answer?.paragraphs||[]).every(p=>!(/no identifiqué|no puedo interpretar|¿qué jugada quieres|indica una jugada/i.test(String(p))));}
function recordUsefulTurn(answer){turnsSinceUseful++;if(usefulAnswer(answer)){recordGhostEvent('turns_to_useful_answer',{turns:turnsSinceUseful});turnsSinceUseful=0;}}
function clarificationResolved(thread){const context=thread?.context?.queryContext,intents=ChatIntents.detect(thread?.question||''),q=ChatIntents.normalize(thread?.question||''),asksWorst=/\b(?:error|jugada)\s+mas\s+grave\b|\b(?:peor|mayor)\s+error\b/.test(q);return !!context||((intents.includes('peor_error')||intents.includes('donde_error')||asksWorst)&&!!errorRows().length);}
function stepOptions(thread,ply,step){
 if(!suggestionsEnabled)return '';
 const row=report?.rows.find(r=>r.ply===ply),move=label(ply),options=[];
 if(row&&severityOf(row))options.push({label:'Explicar este error',question:`¿Por qué ${move} fue un error?`});
 if(row?.best?.san?.length)options.push({label:'Ver una alternativa',question:`¿Qué alternativa era mejor en ${move}?`});
 if(row?.best?.san?.length&&options.length<3)options.push({label:'Comparar con el motor',question:`Compara ${move} con la alternativa del motor.`});
 return options.length?`<div class="question-suggestions" aria-label="Opciones para aclarar este paso">${options.slice(0,3).map(o=>`<button type="button" data-step-option="${esc(o.question)}" data-step="${step}" data-step-ply="${ply}" data-thread="${thread.id}">${esc(o.label)}</button>`).join('')}</div>`:'';
}
function clarificationStatus(thread,step){const key=`${thread.id}:${step}`;if(clarificationLogged.has(key))return;clarificationLogged.add(key);recordGhostEvent(clarificationResolved(thread)?'clarification_step_skipped':'clarification_step_shown',{thread_id:thread.id,paso:step+1});}
function stepChat(thread,i){
  const ply=thread.answer.target_ply||thread.answer.highlightPlys?.[0]||0,section=threadSections(thread)[i],ui=sectionUI(thread,i),list=stepThreads(ply,i,thread.id),pending=pendingChat?.threadId===thread.id&&pendingChat.step===i?pendingChat.question:null;
  const primary=Math.max(0,threadSections(thread).findIndex(s=>s.kind==='consequences'));
  if(i!==primary)return list.length?`<div class="step-chat explanation-branches" role="log" aria-label="Ampliaciones guardadas de ${esc(section.title)}">${list.map(c=>stepAnswer(c,!!ui.branches[c.id])).join('')}</div>`:'';
 return `<button type="button" id="deepen-${thread.id}-${i}" class="explanation-link deepen" data-deepen="${i}" data-thread="${thread.id}" aria-controls="section-query-${thread.id}-${i}" aria-expanded="${ui.open}">Profundizar<span class="sr-only">: ${esc(section.title)}</span></button>
 <div id="section-query-${thread.id}-${i}" class="section-query" ${ui.open?'':'hidden'}>
 <form class="step-ask-form" data-ask-step="${i}" data-section-id="${esc(section.id)}" data-step-ply="${ply}" data-thread="${thread.id}"><label class="sr-only" for="step-ask-${thread.id}-${i}">Pregunta sobre ${esc(section.title)}</label><span class="step-input-wrap"><span class="step-ghost" aria-hidden="true"></span><input id="step-ask-${thread.id}-${i}" class="step-ask-input" maxlength="600" autocomplete="off" value="${esc(ui.draft)}" aria-describedby="step-ghost-help-${thread.id}-${i}" placeholder="¿Qué quieres aclarar de esta explicación?"></span><button id="step-send-${thread.id}-${i}" type="submit" class="step-ask-send">Preguntar</button></form><p class="step-ghost-hint" id="step-ghost-help-${thread.id}-${i}" aria-live="polite" hidden></p>${stepOptions(thread,ply,i)}</div>
 ${list.length||pending?`<div class="step-chat explanation-branches" role="log" aria-live="polite" aria-label="Consultas sobre ${esc(section.title)}">${list.map(c=>stepAnswer(c,!!ui.branches[c.id])).join('')}${pending?'<p role="status">Respondiendo a la consulta…</p>':''}</div>`:''}`;
}
/* Una consulta de paso queda anidada en su respuesta; no crea una rama de jugada. */
function threadPly(target,base){const has=p=>report.rows.some(r=>r.ply===p);return has(target)?target:has(target-1)?target-1:has(base)?base:report.ranking[0].ply;}
async function askStep(question,step,ply=0,threadId=null){question=question.trim();if(!question||busy)return;const parentThread=threads.find(t=>t.id===threadId);if(!parentThread||!threadSections(parentThread)[step])return;const queryUI=sectionUI(parentThread,step);queryUI.open=true;queryUI.draft=question;let added=null;const refPly=questionPly(question);pendingChat={ply,step,question,threadId};renderResult();
 try{await action(async()=>{
   const ancestors=[parentThread,...stepChats.filter(c=>c.threadId===threadId)].flatMap(t=>ExplanationCore.sections(t.answer).flatMap(s=>s.paragraphs));
   const answer=prepareAnswer(ancestors.length>80||ancestors.some(p=>p.length>4000)?{target_ply:refPly||ply,paragraphs:[],novelty_checked:true,followups:['¿Qué otra jugada quieres revisar?']}:
    await api('review/followup',{question,ply:refPly||ply,step,ancestors}));
     const parent=threads.find(t=>t.id===threadId),section=threadSections(parent)[step],ui=sectionUI(parent,step);
     added={id:nextStepChat++,threadId,ply,step,sectionId:section.id,sectionTitle:section.title,question,answer,parent_question:parent.question};stepChats.push(added);ui.draft='';ui.branches[added.id]=true;recordUsefulTurn(answer);if(new URLSearchParams(location.search).get('eyetrack')==='1')recordGhostEvent('assistant_response_shown',{thread_id:added.id,seguimiento:true});renderTree();
 },'Respondiendo dentro del paso…');}
  finally{pendingChat=null;}
  if(added)markAnswerReviewed(added.answer);
  if(added&&(refPly||ply)){consultMove(refPly||ply);render();revealSelection();}else renderResult();const form=$('results').querySelector(`[data-ask-step="${step}"][data-thread="${threadId}"]`),input=form?.querySelector('input');if(input){if(!added)input.value=question;input.focus({preventScroll:true});}
}
function openThread(t){if(!t)return;markAnswerReviewed(t.answer);remember();queryContext=clone(t.context.queryContext||null);contextAnchor=queryContext?.start??null;state={cursor:t.answer.target_ply||state.cursor,view:'chain',filter:state.filter,step:t.context.step||0,secondary:t,line:null,practice:null};if(t.answer.target_ply)consultMove(t.answer.target_ply);returnLine=returnLearn=null;selected='';resetGhostIdle();render();revealSelection();showMobilePanel('right-panel');document.getElementById('t-'+t.id)?.scrollIntoView({block:'nearest'});}
function sectionLines(thread,index){
 const sections=threadSections(thread);
 return (thread.answer.lines||[]).map((line,j)=>{
   const preferred=/alternativ|candidata/i.test(line.name||'')?'alternative':'continuation';
  const section=sections.find(s=>s.kind===preferred)||sections.find(s=>s.kind==='continuation')||sections[0];
  return section?.id===sections[index].id?`<button type="button" id="answer-line-${thread.id}-${j}" class="explanation-link" data-answer-line="${j}" data-line-thread="${thread.id}">${esc(line.name||'Ver variante relacionada')}</button>`:'';
 }).join('');
}
/* Unidades semánticas visibles, no operaciones internas ni frases numeradas. */
function secondary(){
  const selectedThread=state.secondary||threads.at(-1)||null;
  return `<ol class="conversation">${threads.map(t=>{
   const a=t.answer,on=t.id===selectedThread?.id,sections=ComparisonUI.displaySections(threadSections(t));
   const steps=sections.map((section,i)=>section.folded?`<li id="section-${t.id}-${esc(section.id)}" class="step explanation-section cmp-folded" data-section-id="${esc(section.id)}"><span class="timeline-node" aria-hidden="true"></span><details class="cmp-fold"><summary class="explanation-title">${esc(section.title)}</summary><div class="step-details explanation-copy">${section.paragraphs.map(paragraph=>`<p>${fmt(paragraph)}</p>`).join('')}</div></details></li>`:!section.paragraphs.length&&ComparisonUI.enabled?'':`<li id="section-${t.id}-${esc(section.id)}" class="step explanation-section" data-section-id="${esc(section.id)}" data-consult-ply="${section.target_ply||a.target_ply||0}"><span class="timeline-node" aria-hidden="true"></span><h3 id="section-title-${t.id}-${i}" class="explanation-title"><button type="button" class="section-position" data-consult-position="${section.target_ply||a.target_ply||0}">${esc(section.title)}</button></h3><div class="step-details explanation-copy">${section.paragraphs.map(paragraph=>`<p>${fmt(paragraph)}</p>`).join('')}</div><div class="section-variants">${sectionLines(t,i)}</div>${stepChat(t,i)}</li>`).join('');
   const diagnostic=`<details class="explanation-source"><summary>Sobre esta explicación</summary><p>${esc(a.limits||'El motor ayuda a comparar opciones; sus resultados no son una garantía de juego perfecto.')}</p><p>${esc(a.source||'Explicación basada en la información disponible.')}${a.engine?' · '+esc(a.engine):''}${a.generated_at?' · '+esc(a.generated_at):''}</p></details>`;
   const row=report?.rows.find(r=>r.ply===a.target_ply),followups=[];
   if(suggestionsEnabled&&row?.best?.san?.length){followups.push({label:'Ver la alternativa',question:`¿Qué alternativa era mejor en ${label(row.ply)}?`},{label:'Comparar con el motor',question:`Compara ${label(row.ply)} con la alternativa del motor.`});}
   const next=suggestionsEnabled?nextPending():null;
   if(next)followups.push({label:`Siguiente error (${label(next.ply)})`,next:true});
    const followupHtml=followups.length?`<div class="question-suggestions followup-suggestions" data-aoi="chips" aria-label="Consultas de seguimiento">${followups.slice(0,3).map(f=>`<button type="button" ${f.next?`data-followup-next="${next.ply}"`:`data-followup="${esc(f.question)}" data-thread="${t.id}"`}>${esc(f.label)}</button>`).join('')}</div>`:'';
   return `<li id="t-${t.id}" class="conv-item ${on?'selected':''}"><div class="chat-msg user"><p>${esc(questionTitle(t.question))}</p></div><div class="explanation-body">${ComparisonUI.card(t)}<ol class="explanation-timeline">${steps}</ol>${t.learn?learnCard(t.learn):''}${diagnostic}</div>${followupHtml}</li>`;
 }).join('')}</ol>`;
}
const inChain=()=>state.view==='chain'&&!state.practice&&!state.line&&!!threads.length;
function learning(){const p=state.practice,result=p.result;return contextBar()+`<div class="lesson-hero"><span class="eyebrow">Práctica · antes de ${esc(label(p.base+1))}</span><h3>Prueba una alternativa</h3><p>1. Pulsa una pieza blanca. 2. Pulsa un destino marcado. La partida original no cambia.</p></div>${p.promotion?`<div class="lesson-prompt">Elige la promoción:<div class="lesson-actions">${p.promotion.map(m=>button(({q:'Dama',r:'Torre',b:'Alfil',n:'Caballo'})[m.at(-1)],`data-promotion="${m}"`)).join('')}</div></div>`:''}${result?`<div class="lesson-status ${result.priority<50?'success':'warning'}"><strong>${esc(es(result.san))}: ${esc(result.kind)}</strong><p>${esc(score(result.played))} frente a ${esc(score(result.best))} con ${esc(es(result.best.san[0]))}. Diferencia estimada: ${esc(loss(result))}.</p><p>Calculado por ${esc(result.engine)} · profundidades ${result.best.depth}/${result.played.depth}. ${p.moves.length>1?'El tablero muestra también la respuesta del rival.':''}</p></div>`:`<div class="lesson-status">${esc(selected?'Pieza seleccionada en '+selected+'. Elige un destino.':'Tu turno: blancas. Explora una candidata antes de pedir una pista.')}</div>`}<div class="lesson-actions">${button('Mostrar candidata del motor','data-hint')}${button('Probar otra jugada','data-retry')}${result&&result.played.pv.length>1&&p.moves.length===1?button('Ver respuesta del rival','data-reply'):''}${button('Salir de la práctica','data-exit-learn')}</div>${p.hint?`<p class="lesson-prompt">Candidata de Stockfish: <strong>${esc(es(report.rows.find(r=>r.ply===p.base+1).best.san[0]))}</strong>. Comprueba también la respuesta del rival.</p>`:''}<p class="table-foot">Movimientos legales validados en el servidor. El motor evalúa tu candidata; una búsqueda limitada no garantiza el juego perfecto.</p>`;}
function initialOverview(){
 const coverage=sideCoverage(userColor),rows=sideRows(userColor),grave=rows.filter(r=>severityOf(r)==='grave').sort((a,b)=>a.ply-b.ply),name=game.headers[userColor==='w'?'White':'Black'];
 const result={'1-0':'Victoria de blancas','0-1':'Victoria de negras','1/2-1/2':'Tablas'}[game.headers.Result]||'Resultado no registrado';
 const candidates=[...grave,...rows.filter(r=>severityOf(r)&&severityOf(r)!=='grave').sort((a,b)=>b.priority-a.priority)].slice(0,3);
 const questions=[MARK_ERRORS_PROMPT,...candidates.map(r=>`¿Por qué ${label(r.ply)} fue ${severityOf(r)==='grave'?'un error grave':severityOf(r)==='error'?'un error':'una imprecisión'}?`)];
 if(questions.length<4)questions.push('¿Qué conviene mirar primero al analizar una posición?');
 if(questions.length<4&&candidates[0])questions.push(`¿Qué alternativa era mejor en ${label(candidates[0].ply)}?`);
 if(questions.length<3)questions.push('¿Cuánto valen las piezas?');
 return `<section class="initial-overview" aria-label="Resumen inicial de la partida"><h3>Tu partida ya está cargada</h3><p>${esc(game.headers.White)} — ${esc(game.headers.Black)}<br><strong>${esc(result)} · ${esc(game.headers.Result)}</strong></p><p>${userConfirmed?`Estás revisando a ${esc(name)} (${userColor==='w'?'blancas':'negras'}).`:'Este resumen muestra las jugadas de blancas.'}</p><p>${coverage.analysed?`${grave.length} errores graves ${coverage.analysed===coverage.total?'en este bando':`entre las ${coverage.analysed} jugadas analizadas`}${grave.length?`: ${grave.map(r=>esc(label(r.ply))).join(', ')}`:'.'}`:`Este bando todavía no tiene análisis. Pulsa «${MARK_ERRORS_PROMPT}» para analizarlo y localizar sus errores.`}</p>${suggestionsEnabled?`<h4>¿Por dónde quieres empezar?</h4><div class="question-suggestions">${questions.slice(0,4).map(q=>button(esc(q),`data-question="${esc(q)}"`)).join('')}</div>`:''}<p class="hint">Puedes escribir tu propia pregunta. Tus consultas aparecerán como hilos bajo su jugada.</p></section>`;
}
function renderResult(){$('result-title').textContent=state.practice?'Práctica':'Concatenar';
  let html=state.practice?learning():threads.length?secondary():initialOverview();
  if(state.line?.illustrated)html='<p class="table-foot">Azul: movimiento mostrado. Naranja discontinua: siguiente movimiento de la variante calculada. Usa las flechas para recorrerla.</p>'+html;
   $('results').innerHTML=html;renderProgress();renderQueryContext();renderSuggestion();document.querySelector('.send').classList.toggle('ready',!!$('question').value.trim());saveConversation();}
function render(){if(!game)return;renderBoard();renderMode();renderTree();renderResult();controls();}
function renderSuggestion(){refreshGhost();}
function jump(ply,view=state.view,track=true,filter=state.filter){if(track)remember();state={cursor:ply,view,filter,step:0,secondary:null,line:null,practice:null};returnLine=returnLearn=null;selected='';render();revealSelection();$('results').scrollTop=0;}
/* Chat general: consulta sobre cualquier jugada; cada envío añade una respuesta nueva a la conversación principal. */
async function askContextDetail(question,ply){
 let added=null;
 await action(async()=>{
  const related=[...threads,...stepChats].filter(t=>(t.answer.target_ply||t.ply)===ply),ancestors=related.flatMap(t=>ExplanationCore.sections(t.answer).flatMap(s=>s.paragraphs));
  const answer=prepareAnswer(ancestors.length>80||ancestors.some(p=>p.length>4000)?{question,target_ply:ply,paragraphs:[],novelty_checked:true,followups:['¿Qué otra jugada quieres revisar?']}:await api('review/followup',{question,ply,ancestors}));
  const context={...clone(state),line:null,practice:null,secondary:null,queryContext:{start:ply,end:ply}};
  added={id:nextThread++,question,answer,context,ply};threads.push(added);remember();state={...state,secondary:added,view:'chain'};consultMove(ply);markAnswerReviewed(answer);recordUsefulTurn(answer);
  if(new URLSearchParams(location.search).get('eyetrack')==='1')recordGhostEvent('assistant_response_shown',{thread_id:added.id});
 },'Buscando un detalle nuevo sobre esta posición…');
 if(!added)return;$('question').value='';resetGhostIdle();render();revealSelection();showMobilePanel('right-panel');document.getElementById('t-'+added.id)?.scrollIntoView({block:'nearest'});
}
async function ask(question){question=question.trim();if(!question||busy)return;if(isMarkErrorsQuestion(question)){recordGhostEvent('prompt_sent',{texto:question,precalculado:question===MARK_ERRORS_PROMPT});await askMarkErrors(question);return;}const explicit=questionPly(question),selectedContext=explicit?{start:explicit,end:explicit}:clone(queryContext),hadObject=PromptSuggest.hasObject(question);recordGhostEvent('prompt_sent',{texto:question,tenia_contexto:!!selectedContext,tenia_objeto:hadObject,editado_tras_aceptar:!!acceptedPromptText&&editedAfterAcceptance});if(hadObject)specificPromptsSent++;acceptedPromptText=null;editedAfterAcceptance=false;ghostDismissed=false;currentGhost=null;clearTimeout(ghostTimer);const detailPly=explicit||contextTargetPly(selectedContext);if(detailPly&&historyForMove(detailPly).length&&GhostSuggest.questionKind(question)){await askContextDetail(question,detailPly);return;}if(useIntents(question)){await askTaskMock(question,selectedContext);return;}let added=null;
   await action(async()=>{const currentState=state.secondary?clone(state.secondary.context):clone({...state,line:null,practice:null,secondary:null});const contextLabelForRequest=selectedContext?contextLabel(selectedContext):null;const learnTarget=learnPly(question,selectedContext),refPly=questionPly(question);const contextPly=refPly||learnTarget||contextTargetPly(selectedContext);const answer=await api('review/query',{question,context:contextLabelForRequest,ply:contextPly,step:state.step});await ensureReport();await ensureTeaching(refPly||answer.target_ply);
    added={id:nextThread++,question,answer:prepareAnswer(answer),context:{...currentState,queryContext:clone(selectedContext)},ply:treePly(refPly||learnTarget||(selectedContext?threadPly(answer.target_ply,contextPly):answer.target_ply)),learn:learnTarget};threads.push(added);recordUsefulTurn(answer);if(new URLSearchParams(location.search).get('eyetrack')==='1')recordGhostEvent('assistant_response_shown',{thread_id:added.id});remember();
    state={cursor:refPly||learnTarget||(selectedContext?answer.target_ply:currentState.cursor),view:'chain',filter:state.filter,step:currentState.step||0,secondary:added,line:null,practice:null};returnLine=returnLearn=null;selected='';
    const target=refPly||learnTarget||answer.target_ply;if(target){consultMove(target);added.context.queryContext=clone(queryContext);}
 },'Stockfish contrasta tu consulta. La primera revisión de la partida puede tardar unos minutos…');
   if(!added)return;markAnswerReviewed(added.answer);$('question').value='';resetGhostIdle();render();revealSelection();showMobilePanel('right-panel');const entry=document.getElementById('t-'+added.id);entry?.scrollIntoView({block:'nearest'});}
async function beginLearn(){await ensureReport();if(state.practice)return;remember();const row=(state.view==='chain'&&chainRow())||currentRow()||report.ranking[0];returnLearn={state:clone(state),lineReturn:returnLine&&clone(returnLine)};returnLine=null;state={cursor:row.ply,view:'chain',filter:state.filter,step:state.step,secondary:null,line:null,practice:{base:row.ply-1,moves:[],sans:[],position:game.positions[row.ply-1],result:null,hint:false,promotion:null}};selected='';render();$('results').scrollTop=0;}
async function practiceMove(uci){const p=state.practice;const result=await api('review/compare',{moves:game.moves.slice(0,p.base),candidate:uci});p.moves=[uci];p.sans=[result.san];p.result=result;p.position=result.position;p.promotion=null;selected='';render();}
function square(sq){if(busy||!state.practice)return;const p=state.practice;if(p.moves.length){boardWarning('Pulsa «Probar otra jugada» para comparar otra candidata.');return;}const pos=p.position;if(selected===sq){selected='';renderBoard();renderResult();return;}
 const moves=selected?pos.legal.filter(m=>m.startsWith(selected+sq)):[];
 if(moves.length===1){action(()=>practiceMove(moves[0]));return;}if(moves.length>1){p.promotion=moves;renderResult();return;}
 const piece=pos.pieces[sq];if(piece&&(piece===piece.toUpperCase())===(pos.turn==='blancas')){selected=sq;p.promotion=null;renderBoard();renderResult();}else boardWarning('Esa casilla no es válida: elige una pieza blanca y luego un destino marcado.');}
async function openLine(line){if(!line.moves.length)return;remember();if(state.line&&returnLine)state=returnLine;const previous={...clone(state),queryContext:clone(queryContext)};consultMove(Math.min(game.moves.length,line.base+1));returnLine=previous;state.line={...clone(line),illustrated:true,offset:0,focus:Math.min(game.moves.length,line.base+1),position:game.positions[line.base],sans:[]};render();$('results').scrollTop=0;}
/* Reinicia la conversación y el progreso de revisión (Mayús + Supr, con confirmación). Conserva la jugada mostrada. */
function resetConversation(){
 if(busy||!game)return;
 if(!threads.length&&!stepChats.length&&!queryContext&&!$('question').value.trim()&&!reviewed.size)return;
 if(!confirm('¿Reiniciar la conversación? Se borrarán todas las consultas y respuestas, y el contador de revisados volverá a cero.'))return;
 threads=[];stepChats=[];nextThread=1;nextStepChat=1;chainSeen={};pendingChat=null;clarificationLogged.clear();
 queryContext=null;contextAnchor=null;nextGhostSuggestion=null;turnsSinceUseful=0;backStack.length=0;reviewed.clear();lastReviewed=null;saveReviewed();setErrorsMarked(false);ComparisonUI.reset();
 state={cursor:state.practice||state.line?focusPly():state.cursor,view:'chain',filter:state.filter,step:0,secondary:null,line:null,practice:null};
 returnLine=returnLearn=null;selected='';$('question').value='';resetGhostIdle();recordGhostEvent('conversation_reset',{});
 render();$('results').scrollTop=0;$('question').focus();
}
function restoreLine(){if(returnLine){state=returnLine;queryContext=clone(state.queryContext||null);contextAnchor=queryContext?.start??null;returnLine=null;render();}}
function bind(){
  for(const [id,end] of [['first',false],['last',true]])$(id).onclick=()=>{if(!busy&&game){const ply=end?game.moves.length:0;selectQueryContext(ply);jump(ply,state.view,false);}};


  $('move-subtitle').onclick=e=>{const b=e.target.closest('[data-error-ply]');if(b&&!busy){selectQueryContext(Number(b.dataset.errorPly));showErrorInConcatenar(Number(b.dataset.errorPly));}};
 $('mode-bar').onclick=e=>{if(e.target.closest('[data-exit-mode]'))exitMode();};
   $('composer-context').onclick=()=>{if(queryContext)removeQueryContext();};
  $('ghost-accept').onclick=acceptGhost;
  ComparisonUI.bind();
  $('preset-errors').onclick=()=>{if(!busy&&game)ask(MARK_ERRORS_PROMPT);};
  $('question').addEventListener('input',()=>{document.querySelector('.send').classList.toggle('ready',!!$('question').value.trim());resetGhostIdle();refreshGhost({userEdited:true});});
  $('question').addEventListener('compositionstart',()=>{composing=true;refreshGhost();});
  $('question').addEventListener('compositionend',()=>{composing=false;resetGhostIdle();refreshGhost({userEdited:true});});
  for(const eventName of ['keyup','click','select'])$('question').addEventListener(eventName,()=>refreshGhost());
  $('question').addEventListener('scroll',syncGhostLayer);
  $('question').addEventListener('keydown',e=>{
   if(e.isComposing||composing)return;
    if(e.key==='Escape'&&currentGhost){recordGhostEvent('ghost_dismissed',{tipo:currentGhost.type,texto:currentGhost.text});currentGhost=null;ghostDismissed=true;refreshGhost();return;}
   if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();$('ask-form').requestSubmit();return;}
   if(!['Tab','ArrowRight'].includes(e.key)||!currentGhost)return;
   const input=e.currentTarget;if(input.selectionStart!==input.value.length||input.selectionEnd!==input.value.length)return;
   e.preventDefault();acceptGhost();
  });
  if('ResizeObserver'in window)new ResizeObserver(syncGhostLayer).observe($('question'));
  bindStepGhost();
  $('results').addEventListener('click',e=>{if(busy)return;const section=e.target.closest('[data-consult-ply]');if(!section||e.target.closest('a,input,textarea,summary,button:not(.section-position)'))return;const ply=Number(section.dataset.consultPly);if(ply){consultMove(ply);markReviewed(ply);renderBoard();renderTree();renderProgress();renderQueryContext();revealSelection();saveConversation();}});
  $('results').addEventListener('click',event=>{
   const button=event.target.closest('[data-deepen]');if(!button)return;
   event.stopImmediatePropagation();if(busy)return;
   const thread=threads.find(t=>t.id===Number(button.dataset.thread)),index=Number(button.dataset.deepen),ui=sectionUI(thread,index);
    ui.open=!ui.open;button.setAttribute('aria-expanded',String(ui.open));
    window.EvaluationSemantic?.emit('profundizar',{thread_id:thread.id,section_id:threadSections(thread)[index].id,abierto:ui.open,origen:'profundizar'});
   const area=document.getElementById(button.getAttribute('aria-controls'));area.hidden=!ui.open;
   if(ui.open){clarificationStatus(thread,index);area.querySelector('input').focus({preventScroll:true});}else button.focus({preventScroll:true});
   saveConversation();
  },{capture:true});
  $('results').addEventListener('toggle',event=>{
   const details=event.target;if(!details.matches?.('[data-branch]'))return;
   const branch=stepChats.find(c=>c.id===Number(details.dataset.branch)),thread=threads.find(t=>t.id===branch?.threadId);if(!thread)return;
   const index=branch.sectionId?threadSections(thread).findIndex(s=>s.id===branch.sectionId):branch.step;if(index<0)return;
   sectionUI(thread,index).branches[branch.id]=details.open;saveConversation();
  },{capture:true});
  window.addEventListener('resize',syncGhostLayer);
 document.querySelector('.mobile-panel-switch').onclick=e=>{const b=e.target.closest('[data-panel]');if(b)showMobilePanel(b.dataset.panel);};
  $('tree').onclick=e=>{if(busy)return;const b=e.target.closest('button');if(!b)return;if(b.hasAttribute('data-clear-marks')){setErrorsMarked(false);renderTree();return;}if(b.dataset.errorPly){selectQueryContext(Number(b.dataset.errorPly),e.shiftKey);showErrorInConcatenar(Number(b.dataset.errorPly));}else if(b.dataset.ply!==undefined){const ply=Number(b.dataset.ply);selectQueryContext(ply,e.shiftKey);jump(ply);}else if(b.dataset.stepChat){const c=stepChats.find(c=>c.id===Number(b.dataset.stepChat));if(c)openStepChat(c);return;}else if(b.dataset.thread){const t=threads.find(t=>t.id===Number(b.dataset.thread));{openThread(t);return;}remember();state={cursor:t.answer.target_ply,view:'chain',filter:state.filter,step:t.context.step,secondary:t,line:null,practice:null};returnLine=returnLearn=null;render();revealSelection();showMobilePanel('right-panel');}else if(b.hasAttribute('data-back-line'))restoreLine();};
 $('board').onclick=e=>{const b=e.target.closest('[data-square]');if(b)square(b.dataset.square);};
    $('results').onclick=e=>{if(busy||e.target.closest('a,summary'))return;const option=e.target.closest('[data-step-option]');if(option){recordGhostEvent('option_clicked',{texto:option.textContent.trim(),paso:Number(option.dataset.step)+1});askStep(option.dataset.stepOption,Number(option.dataset.step),Number(option.dataset.stepPly),Number(option.dataset.thread));return;}const follow=e.target.closest('[data-followup]');if(follow){recordGhostEvent('followup_clicked',{texto:follow.textContent.trim()});const parent=threads.find(t=>t.id===Number(follow.dataset.thread));queryContext=clone(parent?.context.queryContext||{start:parent?.answer.target_ply||0,end:parent?.answer.target_ply||0});contextAnchor=queryContext.start;renderQueryContext();ask(follow.dataset.followup);return;}const nextFollow=e.target.closest('[data-followup-next]');if(nextFollow){recordGhostEvent('followup_clicked',{texto:nextFollow.textContent.trim()});const target=Number(nextFollow.dataset.followupNext),row=report?.rows.find(r=>r.ply===target);if(row){selectQueryContext(row.ply);showErrorInConcatenar(row.ply);}return;}const filter=e.target.closest('[data-filter]');if(filter){state.filter=filter.dataset.filter;renderResult();$('results').querySelector(`[data-filter="${state.filter}"]`).focus({preventScroll:true});return;}const toggle=e.target.closest('[data-toggle-reviewed]');if(toggle){toggleReviewed(Number(toggle.dataset.toggleReviewed));renderTree();renderResult();return;}const pending=e.target.closest('[data-next-pending]');if(pending){const row=nextPending();if(row)jump(row.ply,'chain');return;}const preview=e.target.closest('[data-preview]');if(preview){action(()=>previewSuggestion(Number(preview.dataset.preview)));return;}const row=e.target.closest('[data-jump]');if(row){jump(Number(row.dataset.jump),'chain');return;}const b=e.target.closest('button');if(!b)return;
   if(b.dataset.chatLine){const [id,j]=b.dataset.chatLine.split(':').map(Number);action(()=>openLine(stepChats.find(c=>c.id===id).answer.lines[j]));return;}
   if(b.dataset.answerLine!==undefined&&b.dataset.lineThread){const thread=threads.find(t=>t.id===Number(b.dataset.lineThread));action(()=>openLine(thread.answer.lines[Number(b.dataset.answerLine)]));return;}
  if(b.dataset.openThread){openThread(threads.find(t=>t.id===Number(b.dataset.openThread)));return;}
  if(b.dataset.chainFrom){const t=threads.find(t=>t.id===Number(b.dataset.chainFrom));remember();state={cursor:t.ply,view:'chain',filter:state.filter,step:0,secondary:null,line:null,practice:null,from:t.id};returnLine=returnLearn=null;selected='';render();revealSelection();$('results').scrollTop=0;return;}
  if(b.dataset.toGeneral){ask(stepChats.find(c=>c.id===Number(b.dataset.toGeneral)).question);return;}
  if(b.dataset.topicPosition){jump(Number(b.dataset.topicPosition),'chain');return;}
  if(b.dataset.topicPractice){jump(Number(b.dataset.topicPractice),'chain');action(()=>beginLearn());return;}
   if(b.dataset.question){ask(b.dataset.question);return;}if(b.dataset.task){if(b.dataset.task==='summary')ask(initialQuestion);else if(b.dataset.task==='nine')ask('¿Fue 9. Cd2 el primer error importante?');else ask('¿Era mate después de 19...Td2+?');return;}
  if(b.hasAttribute('data-ask')){state.step=Number(b.dataset.ask);$('question').focus();return;}
  action(async()=>{
   if(b.hasAttribute('data-step')){state.step=Number(b.dataset.step);renderResult();}
    else if(b.hasAttribute('data-return-analysis')){state=clone(state.secondary.context);queryContext=clone(state.queryContext||null);contextAnchor=queryContext?.start??null;returnLine=null;resetGhostIdle();render();}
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
  for(const [id,delta] of [['prev',-1],['next',1]])$(id).onclick=()=>action(async()=>{if(state.line){const l=state.line;l.offset=Math.max(0,Math.min(l.moves.length,l.offset+delta));l.position=await api('position',{moves:game.moves.slice(0,l.base).concat(l.moves.slice(0,l.offset))});l.sans=l.position.sans;render();}else{const ply=Math.max(0,Math.min(game.moves.length,state.cursor+delta));selectQueryContext(ply);jump(ply,state.view,false);}},'Actualizando la posición…');
   $('results').addEventListener('submit',e=>{const f=e.target.closest('[data-ask-step]');if(!f)return;e.preventDefault();const input=f.querySelector('input'),question=input.value.trim();if(!question)return;askStep(question,Number(f.dataset.askStep),Number(f.dataset.stepPly),Number(f.dataset.thread));});
 $('ask-form').onsubmit=e=>{e.preventDefault();ask($('question').value);};
}
async function start(){controls();initDisplaySettings();initShortcuts();try{game=await api('review/game');report=game.report||null;initPlayerContext();restoreConversation();restoreReviewed();restoreErrorsMarked();InterviewUI.headers();bind();resetGhostIdle();render();}catch(e){$('results').innerHTML=`<div class="lesson-prompt">${esc(e.message)} Inicia el servidor local y recarga la página.</div>`;notice('No se pudo cargar la partida.',true);}}
start();
