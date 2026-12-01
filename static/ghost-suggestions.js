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
 function getGhostSuggestion({text='',selectedMove='',moveClass=null,tab='Concatenar',hasAlternative=false}={}){
  const raw=String(text||''),normalized=normalize(raw),hasMove=!!String(selectedMove||'').trim();
  if(tab!=='Concatenar')return null;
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
 return {SUPPORTED_INTENTS,getGhostSuggestion,normalize};
});
