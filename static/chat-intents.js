'use strict';
(function(root,factory){
  const api=factory(typeof module==='object'&&module.exports?require('./explanation-core.js'):root.ExplanationCore);
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.ChatIntents=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(Explanation){
 const normalize=text=>String(text||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
  .replace(/[¿?¡!.,;:()[\]{}"']/g,' ').replace(/\s+/g,' ').trim();
 const rules=[
  {id:'valor_piezas',re:/\b(?:valor|valen|vale)\b[^?]*\b(?:pieza|piezas)\b|\b(?:pieza|piezas)\b[^?]*\b(?:valor|valen|vale)\b/},
  {id:'donde_error',re:/\b(?:donde me equivoque|no recuerdo|no se donde|en que jugada falle)\b/},
  {id:'peor_error',re:/\b(?:peor|mayor)\b[^?]*\b(?:error|jugada|falle|falla)\b|\b(?:cual fue|identifica|resume)\b[^?]*\berrores?\b|\bcometid[oa]s?\b/},
  {id:'por_que_error',re:/^(?:(?:y )?por que|porque|explica eso|que significa)\b|\b(?:por que|porque)\b[^?]*\b(?:error|grave|mala|incorrecta?|perdi|perdio|debil|blunder)\b|\b(?:que paso|que causa)\b[^?]*\b(?:error|jugada)\b|\b(?:que paso|que ocurrio|que sucedio) en\b/},
  {id:'alternativa',re:/\b(?:que (?:podria|pude|podia|puedo|debi|deberia)(?: haber)? (?:hacer|hecho)(?! el rival)|que debi jugar|que podia jugar|en lugar de|otra jugada|alternativa|mejor jugada|y si)\b/},
  {id:'continuacion',re:/\b(?:y despues|que paso despues|como sigue|continuacion|que respondio|que podia hacer el rival)\b/},
  {id:'evaluacion',re:/\b(?:evaluacion|ventaja|quien esta mejor|quien gana|como queda)\b/},
  {id:'que_mirar',re:/\b(?:mirar primero|revisar primero|criterios|en que me fijo|como analizar)\b/},
 ];
 function detect(text){
  const q=normalize(text),found=[];
  for(const rule of rules){const m=rule.re.exec(q);if(m)found.push({id:rule.id,index:m.index});}
  return found.sort((a,b)=>a.index-b.index||rules.findIndex(r=>r.id===a.id)-rules.findIndex(r=>r.id===b.id)).map(x=>x.id);
 }
 /* «¿Qué podría hacer en la jugada 16…?» o «¿Qué pasó en la jugada 16…?» abren el contenido de
    Aprender de esa jugada dentro de Concatenar. Devuelve {number, black} o null; number es null
    cuando se habla de «esta jugada» sin número (se usa entonces el contexto seleccionado). */
 function learnRequest(text){
  const q=normalize(text),raw=String(text||'');
  if(!/\bque (?:(?:podria|pude|podia|puedo|debi|deberia)(?: haber)? (?:hacer|hecho|jugar|jugado)|paso|ocurrio|sucedio)\b/.test(q))return null;
  const m=/\bjugada (?:n(?:umero|o)? )?(\d{1,3})\b/.exec(q)||/(?:^|\s)(\d{1,3})\s*(?:\.\.\.|…)/.exec(raw)||/\ben (?:el |la )?(\d{1,3})\b/.exec(q);
  if(!m&&!/\b(?:jugada|movimiento|esta posicion|aqui)\b/.test(q))return null;
  const black=/\b(?:negras?|negro|rival|oponente)\b/.test(q)||/\d\s*(?:\.\.\.|…)/.test(raw);
  return {number:m?Number(m[1]):null,black};
 }
 /* Jugada nombrada en la pregunta: «jugada 16», «movimiento 16», «16.», «16…», «45.Cc7». Devuelve
    {number, black} o null. «N…»/«N...» o mencionar negras/rival indica la jugada de negras. */
 function moveReference(text){
  const q=normalize(text),raw=String(text||''),black=/\b(?:negras?|negro|rival|oponente)\b/.test(q);
  let m=/\b(?:jugada|movimiento)\s+(?:n(?:umero|o)?\s+)?(\d{1,3})\b/.exec(q);
  if(m)return {number:Number(m[1]),black};
  m=/(?:^|[^\d.,])(\d{1,3})\s*(\.\.\.|…|\.)(?!\d)/.exec(raw);
  if(m)return {number:Number(m[1]),black:black||m[2]!=='.'};
  return null;
 }
 function findMove(text,data){
  const q=normalize(text),rows=data.rows||[];
  const candidates=rows.filter(row=>row.label).sort((a,b)=>String(b.label).length-String(a.label).length);
  return candidates.find(row=>q.includes(normalize(row.label)))||null;
 }
 function compose(text,data={}){
   const intents=detect(text),out={intents,paragraphs:[],highlightPlys:[],suggestion:null,contributions:[],source:'Tutor local de alcance limitado: plantillas con evidencia disponible; no es un LLM en vivo.'};
  const explicit=findMove(text,data),selected=explicit||data.selectedRow||null,worst=data.worstRow;
  const move=row=>row?.label||row?.move||'esta jugada';
  const evaluation=row=>row?.evaluation||row?.eval||'no disponible';
  const severity=row=>row?.severity||row?.kind||'sin clasificar';
  const best=row=>row?.bestMove||row?.best?.san?.[0]||'';
  const rows=data.graveRows||[];
  if(!intents.length){
   if(selected)out.paragraphs.push(`Identifiqué ${move(selected)}. ¿Quieres que revise la evaluación, la alternativa del motor o por qué cambia la posición?`);
   else out.paragraphs.push('No identifiqué qué aspecto de la partida preguntas. ¿Te refieres a una jugada concreta, a una alternativa o a la evaluación?');
    return Explanation.attach(out);
  }
   for(const id of intents){
    const first=out.paragraphs.length;
   if(id==='valor_piezas')out.paragraphs.push('Valor material orientativo: peón 1, caballo 3, alfil 3, torre 5 y dama 9. El rey no se valora en puntos porque su pérdida termina la partida.');
   else if(id==='donde_error'||id==='peor_error'){
    const list=id==='donde_error'?rows:(worst?[worst]:[]);
    if(list.length){out.paragraphs.push(id==='donde_error'?`Las mayores caídas clasificadas en este análisis son: ${list.slice(0,4).map(r=>`${move(r)} (${r.lossText||severity(r)})`).join('; ')}.`:`La mayor caída estimada fue ${move(worst)}: ${worst.lossText||'la evaluación cambió tras la jugada'}; la mejor candidata era ${best(worst)||'distinta a la jugada realizada'}.`);out.highlightPlys.push(...list.map(r=>r.ply).filter(Number.isInteger));if(id==='peor_error')out.suggestion=`¿Por qué ${move(worst)} fue la mayor caída?`;}
    else out.paragraphs.push('Todavía no hay análisis de motor disponible para ordenar los errores; no puedo señalar una jugada concreta sin esa evidencia.');
   }else if(id==='por_que_error'){
    if(!selected)out.paragraphs.push('¿Qué jugada quieres explicar? Indica su número (por ejemplo, 19. Tf3) o selecciónala con el chip de contexto.');
     else {const candidate=best(selected),detail=selected.lossText?`la evaluación empeoró aproximadamente ${selected.lossText}`:`el análisis la clasifica como ${severity(selected)}`;out.paragraphs.push(`${move(selected)}: ${detail}${candidate&&!intents.includes('alternativa')?`. La candidata principal era ${candidate}${selected.bestEvaluation?` (evaluación ${selected.bestEvaluation})`:''}`:''}.`);if(selected.bestLine&&!intents.includes('alternativa'))out.paragraphs.push(`La continuación candidata era ${selected.bestLine}. Es una línea de búsqueda, no una secuencia forzada.`);}
   }else if(id==='alternativa'){
    if(!selected)out.paragraphs.push('¿En qué jugada buscas una alternativa? Indica el número o selecciónala con el chip de contexto.');
    else {const candidate=best(selected);out.paragraphs.push(candidate?`En ${move(selected)}, la alternativa mejor puntuada fue ${candidate}${selected.bestEvaluation?` (${selected.bestEvaluation})`:''}.`:`No tengo una variante candidata guardada para ${move(selected)}.`);if(selected.bestLine)out.paragraphs.push(`Línea del motor: ${selected.bestLine}. La búsqueda es limitada; no demuestra que sea la única opción.`);}
   }else if(id==='continuacion'){
    if(!selected)out.paragraphs.push('¿Después de qué jugada? Indica el número o selecciónala con el chip de contexto para mostrar la continuación correspondiente.');
    else if(selected.playedLine)out.paragraphs.push(`Después de ${move(selected)}, la continuación de la partida/análisis que tengo es: ${selected.playedLine}. La línea no implica que cada respuesta sea forzada.`);
    else out.paragraphs.push(`Tengo identificada ${move(selected)}, pero no una continuación completa para esta respuesta. Puedo comparar su alternativa principal.`);
   }else if(id==='evaluacion'){
    if(!selected)out.paragraphs.push('Indica una jugada o selecciónala con el chip para consultar una evaluación concreta.');
    else out.paragraphs.push(`Tras ${move(selected)}, la evaluación registrada es ${evaluation(selected)} (${severity(selected)}). Las puntuaciones son orientativas y dependen de la profundidad de búsqueda.`);
   }else if(id==='que_mirar'){
    out.paragraphs.push('Antes de mover, comprueba jaques, capturas y amenazas de ambos lados; después revisa piezas indefensas, seguridad del rey y cambios de material.');
    if(selected)out.paragraphs.push(`En ${move(selected)} puedo contrastar la candidata del motor: ${best(selected)||'no hay candidata guardada'}.`);
    }
    out.contributions.push({intent:id,indices:Array.from({length:out.paragraphs.length-first},(_,i)=>first+i)});
  }
  out.highlightPlys=[...new Set(out.highlightPlys)];
  if(selected&&!out.suggestion)out.suggestion=`¿Quieres ver la línea de ${move(selected)}?`;
  else if(data.selectedMove&&!out.suggestion)out.suggestion=`¿Cómo aplico eso a ${data.selectedMove}?`;
   return Explanation.attach(out);
 }
 return {normalize,detect,compose,findMove,learnRequest,moveReference};
});
