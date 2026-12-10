(function(root,factory){
 'use strict';const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.ExplanationCore=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const titles={material:'Valor de las piezas',evaluation:'Evaluación de la jugada',ranking:'Errores que conviene revisar',alternative:'Mejor alternativa',continuation:'Posible continuación',consequences:'Consecuencias en la posición',comparison:'Comparación de alternativas',criteria:'Qué revisar en la posición',clarification:'Precisar la consulta',limits:'Alcance de esta explicación',context:'Contexto de la partida'};
 const intentKinds={valor_piezas:'material',donde_error:'ranking',peor_error:'ranking',por_que_error:'evaluation',alternativa:'alternative',continuacion:'continuation',evaluacion:'evaluation',que_mirar:'criteria'};
 const normalize=t=>String(t||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim();
 function kind(text,intent){
  const t=normalize(text);
  if(/^(no (?:he validado|puedo interpretar|identifique)|indica una jugada|¿?(?:que|en que|despues de que) jugada)/.test(t))return 'clarification';
  if(/^(?:linea (?:del motor|candidata)|(?:la )?continuacion candidata|despues de)/.test(t))return 'continuation';
  if(/^(?:respuesta anterior|tu observacion|correccion de la conversacion)/.test(t))return 'comparison';
  if(/^revision didactica/.test(t))return 'consequences';
  if(/^(?:el pgn|la partida|los relojes)/.test(t))return 'context';
  if(/^(?:no puedo determinar la intencion|no tengo|tengo identificada|todavia no hay)/.test(t))return 'limits';
  if(intentKinds[intent])return intentKinds[intent];
  if(/(?:mayores caidas|mayor caida|primera caida)/.test(t))return 'ranking';
  if(/^(?:en .*candidata|.*alternativa mejor puntuada|la candidata principal)/.test(t))return 'alternative';
  if(/(?:pierde aproximadamente|evaluacion|evidencia stockfish)/.test(t))return 'evaluation';
  if(/(?:jaque mate|permite|captura|enrocar|amenaza)/.test(t))return 'consequences';
  return 'context';
 }
 // Paragraphs are evidence-bearing units: never split at punctuation or invent text.
 function sections(answer){
  if(Array.isArray(answer.sections)&&answer.sections.length)return answer.sections;
  const result=[],seen=new Map();let topic=null;
  (answer.paragraphs||[]).forEach((raw,index)=>{
   const text=String(raw).trim();if(!text)return;
   if(index<(answer.paragraphs||[]).length-1&&!answer.contributions?.length&&text.length<120&&/^\d+(?:[.–…]|–)/.test(text)&&text.includes(' · ')&&!/[.!?]$/.test(text)){topic={title:text,index};return;}
   const stage=answer.contributions?.find(c=>c.indices.includes(index));
   const type=kind(text,stage?.intent),key=text.toLocaleLowerCase().replace(/\s+/g,' '),group=type+(topic?'-'+signature(topic.title):'');
   let section=result.find(s=>s.id===group);
   if(!section){section={id:group,title:titles[type]+(topic?' · '+topic.title:''),kind:type,paragraphs:[],provenance:{paragraph_indices:topic?[topic.index]:[],intents:[]}};result.push(section);}
   if(!seen.has(key)){section.paragraphs.push(text);seen.set(key,section.id);}
   else if(seen.get(key)!==section.id){result.splice(result.indexOf(section),section.paragraphs.length?0:1);section=result.find(s=>s.id===seen.get(key));}
   section.provenance.paragraph_indices.push(index);
   if(stage?.intent&&!section.provenance.intents.includes(stage.intent))section.provenance.intents.push(stage.intent);
  });
  if(topic&&!result.length)result.push({id:'context',title:titles.context,kind:'context',paragraphs:[topic.title],provenance:{paragraph_indices:[topic.index],intents:[]}});
  return result.filter(s=>s.paragraphs.length);
 }
 function attach(answer){return {...answer,sections:sections(answer)};}
 function signature(text){let hash=2166136261;for(const c of String(text)){hash^=c.charCodeAt(0);hash=Math.imul(hash,16777619);}return (hash>>>0).toString(16);}
 return {titles,kind,sections,attach,signature};
});
