(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.ReviewTeaching=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 function present(answer,teaching,question=''){
  if(!teaching||answer.novelty_checked||answer.supported===false||answer.intents?.length&&!answer.intents.some(i=>['por_que_error','alternativa','continuacion','evaluacion'].includes(i)))return answer;
  const clarification=teaching.classification==='Imprecisión'&&/error/i.test(question)?'En realidad fue una imprecisión, no un error grave. ':'';
  const sections=[
   {id:'consequences',kind:'consequences',title:'Qué cambia en la posición',paragraphs:[clarification+teaching.idea,teaching.reply_comparison].filter(Boolean)},
   {id:'alternative',kind:'alternative',title:'Mejor alternativa y por qué',paragraphs:[teaching.alternative]},
   {id:'evaluation',kind:'evaluation',title:'Evaluación como referencia',paragraphs:[teaching.evaluation,teaching.material_summary].filter(Boolean)},
   {id:'continuation',kind:'continuation',title:'Compruébalo en el tablero',paragraphs:['Abre una línea y usa ‹ › para avanzar jugada por jugada; Esc vuelve a la explicación.']}
  ];
  return {...answer,original_paragraphs:answer.original_paragraphs||answer.paragraphs,paragraphs:sections.flatMap(s=>s.paragraphs),sections,limits:teaching.limits,teaching};
 }
 return {present};
});
