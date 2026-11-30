'use strict';
(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.PromptSuggestions=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
 const PHRASES=[
  '¿Por qué {jugada} es {severidad}?',
  '¿Qué debí jugar en lugar de {jugada}?',
  '¿Y si en lugar de {jugada} hubiera jugado … ',
  'No entiendo qué amenaza dejó {jugada}',
  'No sé dónde me equivoqué en {rango}',
  '¿Qué significa la notación {jugada}?',
  'Explícame por qué {jugada} es {severidad}',
  '¿Cómo evito errores como este en el futuro?',
  'Evalúa otras jugadas posibles en lugar de {jugada}'
 ];
 const normalize=value=>String(value||'').trimStart().replace(/^¿/,'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 function hasObject(text){
  const q=normalize(text);
  return /\b\d{1,2}\s*(?:\.{1,3}|…+)\s*(?:[kqrbn]|[tadcc])?[a-h]?[1-8](?:x[a-h][1-8])?/.test(q)||
   /\b(?:material|rey|amenaza|amenazas|captura|jaque|notacion|variante|tramo|pieza|dama|torre|alfil|caballo|peon|error|imprecision|candidata|alternativa)\b/.test(q);
 }
 function fill(phrase,state){
  const move=state.rangeMove||state.move||'';
  const severity=state.severityText||({grave:'un error grave',error:'un error',inacc:'una imprecisión'}[state.severity]||'');
  const range=state.range||'';
  if(phrase.includes('{severidad}')&&!severity)return null;
  if(phrase.includes('{rango}')&&!range)return null;
  if(phrase.includes('{jugada}')&&!move)return null;
  return phrase.replaceAll('{jugada}',move).replaceAll('{severidad}',severity).replaceAll('{rango}',range);
 }
 function suggest(text,state={}){
  const raw=String(text||''),typed=normalize(raw);
  if(!raw.trim()){
   if((state.idleMs||0)<4000)return null;
   if(state.initialSuggestion)return state.initialSuggestion;
   if(state.initialEnabled===false||!state.move||!state.severity)return null;
   return fill('¿Por qué {jugada} es {severidad}?',state);
  }
  if(typed.length<5||/[?؟]$/.test(raw.trim())||hasObject(raw))return null;
  for(const template of PHRASES){
   const phrase=fill(template,state);if(!phrase)continue;
   const normalizedPhrase=normalize(phrase);
   if(normalizedPhrase.startsWith(typed)&&normalizedPhrase.length>typed.length){
    const hasLeadingQuestion=phrase.startsWith('¿');
    const sourceOffset=(hasLeadingQuestion?1:0)+(raw.trimStart().startsWith('¿')?raw.trimStart().length-1:raw.trimStart().length);
    return phrase.slice(sourceOffset);
   }
  }
  return null;
 }
 return {PHRASES:Object.freeze(PHRASES.slice()),normalize,hasObject,suggest};
});
