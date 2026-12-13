'use strict';
(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.GhostSuggestions=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
 const SUPPORTED_INTENTS=Object.freeze({
  worst_error:'peor_error',error_explanation:'por_que_error',alternative:'alternativa',
  counterfactual:'alternativa',selected_plan:'plan_y_alternativa'
 });
  const normalize=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trimStart().replace(/^¿/,'');
  const questionKey=value=>normalize(value).replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  function questionKind(text){const q=questionKey(text);if(/amenaza|recurso/.test(q))return 'threat';if(/como sigue|despues|continuacion/.test(q))return 'continuation';if(/diferencia.*respuesta|motor.*partida|partida.*motor/.test(q))return 'pgn';if(/patron|recordar|leccion/.test(q))return 'pattern';return null;}
  function nextQuestions(selectedMove,engineReply,history){const seen=history.map(q=>typeof q==='string'?q:q.question||'');return [engineReply?`¿Qué amenaza plantea ${engineReply} tras ${selectedMove}?`:null,`¿Cómo sigue la partida después de ${selectedMove}?`,`¿Qué diferencia hay entre la respuesta del motor y la partida en ${selectedMove}?`,`¿Qué patrón puedo recordar de ${selectedMove}?`].filter(q=>q&&!seen.some(s=>questionKey(s)===questionKey(q)||questionKind(s)&&questionKind(s)===questionKind(q)));}
  function getGhostSuggestion({text='',selectedMove='',moveClass=null,tab='Concatenar',hasAlternative=false,history=[],engineReply=''}={}){
  const raw=String(text||''),normalized=normalize(raw),hasMove=!!String(selectedMove||'').trim();
   if(tab!=='Concatenar')return null;
   if(hasMove&&history.length){const options=nextQuestions(selectedMove,engineReply,history);if(!raw.trim())return options[0]||null;const body=raw.trimStart().replace(/^¿/,'');for(const option of options){const full=option.replace(/^¿/,'');if(normalize(full).startsWith(normalize(body))&&full.length>body.length)return full.slice(body.length);}if(!normalized.startsWith('y si')&&!normalized.startsWith('cual es el err'))return null;}
  if(!raw.trim()&&!hasMove)return '¿Cuál fue mi error más grave y qué debí jugar?';
  if(normalized.startsWith('cual es el err')){
   const prefix=raw.trimStart(),base=prefix.startsWith('¿')?prefix.slice(1):prefix;
   return '¿Cuál es el error más grave de la partida?'.slice(base.length+1);
  }
  const isError=['grave','error','inacc','??','?','?!'].includes(moveClass);
  if(hasMove&&isError&&hasAlternative&&!raw.trim())return `¿Por qué ${selectedMove} fue un error y qué alternativa era mejor?`;
  if(hasMove&&normalized.startsWith('y si')){
   const rawTrim=raw.trimStart(),start=rawTrim.startsWith('¿')?1:0;
   return ` juego otra jugada en lugar de ${selectedMove}?`;
  }
  if(hasMove&&!isError&&hasAlternative&&!raw.trim())return `¿Qué plan buscaba ${selectedMove} y había algo mejor?`;
  return null;
 }
  return {SUPPORTED_INTENTS,getGhostSuggestion,normalize,questionKey,questionKind,nextQuestions};
});
