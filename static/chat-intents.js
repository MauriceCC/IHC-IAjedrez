'use strict';
(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.ChatIntents=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
 const normalize=text=>String(text||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[¿?¡!.,;:()[\]{}"']/g,' ').replace(/\s+/g,' ').trim();
 const rules=[
  {id:'peor_error',re:/\bpeor\b|\bcometid[oa]s?\b|\bcual fue el error\b/},
  {id:'valor_piezas',re:/\b(?:valor|valen|vale)\b[^?]*\b(?:pieza|piezas)\b|\b(?:pieza|piezas)\b[^?]*\b(?:valor|valen|vale)\b/},
  {id:'que_mirar',re:/\b(?:mirar primero|revisar primero|criterios)\b/},
  {id:'donde_error',re:/\b(?:donde me equivoque|no recuerdo|no se donde)\b/},
  {id:'por_que_error',re:/\bpor que\b[^.]*\b(?:error|grave|mala|incorrecta?)\b/},
  {id:'alternativa',re:/\b(?:que debi jugar|en lugar de|otra jugada|y si)\b/}
 ];
 function detect(text){
  const q=normalize(text),found=[];
  for(const rule of rules){const m=rule.re.exec(q);if(m)found.push({id:rule.id,index:m.index});}
  return found.sort((a,b)=>a.index-b.index||rules.findIndex(r=>r.id===a.id)-rules.findIndex(r=>r.id===b.id)).map(x=>x.id);
 }
 function compose(text,data={}){
  const intents=detect(text),out={intents,paragraphs:[],highlightPlys:[],suggestion:null};
  const worst=data.worstRow,selected=data.selectedRow||worst;
  const move=row=>row?.label||row?.move||'';
  const evaluation=row=>row?.evaluation||row?.eval||'no disponible';
  const severity=row=>row?.severity||row?.kind||'sin clasificar';
  const best=row=>row?.bestMove||row?.best?.san?.[0]||'';
  for(const id of intents){
   if(id==='peor_error'&&worst){
    out.paragraphs.push(`El peor fue ${move(worst)} (evaluación ${evaluation(worst)}, ${severity(worst)}).`,'Lo resalté en la lista.');
    out.highlightPlys.push(worst.ply);out.suggestion=`¿Qué amenaza dejó ${move(worst)}?`;
   }else if(id==='peor_error')out.paragraphs.push('No encuentro una jugada clasificada en esta partida para identificar el peor error.');
   else if(id==='valor_piezas')out.paragraphs.push('Peón 1, caballo y alfil 3, torre 5, dama 9.');
   else if(id==='que_mirar'){
    out.paragraphs.push('Antes de mover, mira si pierdes material, si tu rey queda expuesto y si el rival amenaza alguna de tus piezas.');
    if(data.selectedMove)out.suggestion=`¿Cómo aplico eso a ${data.selectedMove}?`;
   }else if(id==='donde_error'){
    const graveRows=data.graveRows||[];
    if(graveRows.length){out.paragraphs.push(`Stockfish marca como graves estas jugadas: ${graveRows.map(move).join(', ')}.`,'Las resalté en la lista.');out.highlightPlys.push(...graveRows.map(r=>r.ply));}
    else out.paragraphs.push('No hay jugadas marcadas como errores graves en el análisis de esta partida.');
   }else if(id==='por_que_error'&&selected){
    const candidate=best(selected);
    out.paragraphs.push(`${move(selected)} fue ${severity(selected)}: la evaluación cae ${selected.lossText||'respecto a la mejor continuación'}${candidate?`, y la alternativa principal era ${candidate}`:''}.`);
   }else if(id==='por_que_error')out.paragraphs.push('Selecciona una jugada con el chip de contexto para explicar por qué fue un error.');
   else if(id==='alternativa'&&selected){
    const candidate=best(selected);
    out.paragraphs.push(candidate?`En lugar de ${move(selected)}, la alternativa principal era ${candidate} (evaluación ${selected.bestEvaluation||'según el análisis'}).`:`La partida no incluye una alternativa calculada para ${move(selected)}.`);
   }else if(id==='alternativa')out.paragraphs.push('Selecciona una jugada con el chip de contexto para comparar una alternativa.');
  }
  if(!out.paragraphs.length)out.paragraphs.push('Para eso no tengo una explicación preparada todavía. Puedo ayudarte con el peor error de la partida, el valor de las piezas o qué revisar en una jugada.');
  out.highlightPlys=[...new Set(out.highlightPlys)];
  return out;
 }
 return {normalize,detect,compose};
});
