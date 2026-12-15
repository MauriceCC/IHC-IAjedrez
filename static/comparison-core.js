'use strict';
/* Núcleo del modo comparación paso a paso (?comparison=1). Sin DOM: se prueba con Node.
   Reutiliza las líneas que ya calculó el motor (row.played.pv, row.best.pv) y las jugadas de la
   partida; aquí solo se reproducen sobre el mapa de piezas, no se calcula nada nuevo. */
(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.ComparisonCore=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
 const MAX_STEPS=4;
 const VALUE={p:1,n:3,b:3,r:5,q:9,k:0};
 const NAME={p:'peón',n:'caballo',b:'alfil',r:'torre',q:'dama',k:'rey'};
 const FEMININE=new Set(['r','q']);
 const FILES='abcdefgh';
 const colorOf=p=>p===p.toUpperCase()?'w':'b';
 const other=c=>c==='w'?'b':'w';
 const coords=sq=>[FILES.indexOf(sq[0]),Number(sq[1])-1];
 const square=(f,r)=>f>=0&&f<8&&r>=0&&r<8?FILES[f]+(r+1):null;

 /* ---------- Reproducir una línea sobre el mapa {casilla: pieza} ---------- */
 function applyMove(pieces,uci){
  const next={...pieces},from=uci.slice(0,2),to=uci.slice(2,4),promo=uci[4],piece=pieces[from];
  if(!piece)throw new Error(`No hay pieza en ${from} para ${uci}.`);
  const type=piece.toLowerCase(),white=piece===piece.toUpperCase(),[ff,fr]=coords(from),[tf]=coords(to);
  let captured=pieces[to]||null,capturedOn=to;
  delete next[from];
  if(type==='k'&&Math.abs(tf-ff)===2){const rookFrom=square(tf>ff?7:0,fr),rookTo=square(tf>ff?5:3,fr);next[rookTo]=next[rookFrom];delete next[rookFrom];}
  if(type==='p'&&ff!==tf&&!captured){capturedOn=square(tf,fr);captured=pieces[capturedOn]||null;delete next[capturedOn];}
  next[to]=promo?(white?promo.toUpperCase():promo.toLowerCase()):piece;
  return {pieces:next,move:uci,from,to,piece,captured,capturedOn};
 }
 /* Posiciones de una línea: [0] es la posición de partida; [i] la posición tras i jugadas. */
 function buildLine(basePieces,moves){
  const positions=[{pieces:{...basePieces},move:null}];
  for(const uci of moves)positions.push(applyMove(positions.at(-1).pieces,uci));
  return positions;
 }

 /* ---------- Ataques, defensas y piezas sin protección ---------- */
 function attacks(pieces,from,target){
  const p=pieces[from];if(!p)return false;
  const type=p.toLowerCase(),[ff,fr]=coords(from),[tf,tr]=coords(target),df=tf-ff,dr=tr-fr;
  if(!df&&!dr)return false;
  if(type==='p')return Math.abs(df)===1&&dr===(colorOf(p)==='w'?1:-1);
  if(type==='n')return (Math.abs(df)===1&&Math.abs(dr)===2)||(Math.abs(df)===2&&Math.abs(dr)===1);
  if(type==='k')return Math.max(Math.abs(df),Math.abs(dr))===1;
  const straight=!df||!dr,diagonal=Math.abs(df)===Math.abs(dr);
  if(!((type==='r'&&straight)||(type==='b'&&diagonal)||(type==='q'&&(straight||diagonal))))return false;
  const sf=Math.sign(df),sr=Math.sign(dr);
  for(let f=ff+sf,r=fr+sr;f!==tf||r!==tr;f+=sf,r+=sr)if(pieces[square(f,r)])return false;
  return true;
 }
 const attackers=(pieces,target,by)=>Object.keys(pieces).filter(sq=>colorOf(pieces[sq])===by&&attacks(pieces,sq,target));
 function hanging(pieces,sq){const p=pieces[sq];if(!p||p.toLowerCase()==='k')return false;const c=colorOf(p);return attackers(pieces,sq,other(c)).length>0&&attackers(pieces,sq,c).length===0;}
 function inCheck(pieces,color){const king=Object.keys(pieces).find(sq=>pieces[sq]===(color==='w'?'K':'k'));return !!king&&attackers(pieces,king,other(color)).length>0;}
 function material(pieces,color){let total=0;for(const p of Object.values(pieces))total+=(colorOf(p)===color?1:-1)*VALUE[p.toLowerCase()];return total;}
 /* Material del bando del usuario respecto a la posición antes de su jugada: «−1», «0», «+3». */
 function materialDelta(base,pieces,color){return material(pieces,color)-material(base,color);}
 const signed=n=>n>0?`+${n}`:n<0?`−${Math.abs(n)}`:'0';

 /* ---------- Una frase por paso: el efecto de la jugada, no la jugada ---------- */
 const words=text=>String(text).trim().split(/\s+/).filter(Boolean).length;
 const cap=s=>s.charAt(0).toUpperCase()+s.slice(1);
 const art=(t,definite)=>definite?(FEMININE.has(t)?'la':'el'):(FEMININE.has(t)?'una':'un');
 const adj=(t,masc,fem)=>FEMININE.has(t)?fem:masc;
 function pieceRef(t,mine,definite=true){return mine?`tu ${NAME[t]}`:`${art(t,definite)} ${NAME[t]} rival`;}
 function bestBy(list,pieces){return list.sort((a,b)=>VALUE[pieces[b].toLowerCase()]-VALUE[pieces[a].toLowerCase()])[0]||null;}
 /* Hechos que cambian tras la jugada (comparados con la posición anterior). */
 function effects(before,step,userColor,previous=null){
  const after=step.pieces,mover=colorOf(step.piece),type=step.piece.toLowerCase(),mine=mover===userColor;
  const facts={mine,type,from:step.from,to:step.to,captured:step.captured?step.captured.toLowerCase():null,check:inCheck(after,other(mover))};
  /* Recuperar: el otro bando acaba de capturar y ahora se toma una pieza de igual o menor valor. */
  facts.recapture=!!(facts.captured&&previous?.captured&&colorOf(previous.piece)!==mover&&VALUE[facts.captured]<=VALUE[previous.captured.toLowerCase()]);
  const wasHanging=sq=>sq===step.to?hanging(before,step.from):before[sq]===after[sq]&&hanging(before,sq);
  const own=Object.keys(after).filter(sq=>colorOf(after[sq])===mover);
  facts.exposed=bestBy(own.filter(sq=>hanging(after,sq)&&!wasHanging(sq)),after);
  facts.threat=bestBy(Object.keys(after).filter(sq=>colorOf(after[sq])!==mover&&hanging(after,sq)&&!wasHanging(sq)),after);
  /* Piezas que defendía la pieza movida y ahora nadie protege. */
  facts.unprotected=bestBy(own.filter(sq=>sq!==step.to&&after[sq].toLowerCase()!=='k'&&(after[sq].toLowerCase()!=='p'||attackers(after,sq,other(mover)).length)&&before[sq]===after[sq]&&attackers(before,sq,mover).length&&!attackers(after,sq,mover).length&&attacks(before,step.from,sq)),after);
  return facts;
 }
 function clauses(f,after,simple){
  const out=[],subject=f.mine?`tu ${NAME[f.type]}`:`${art(f.type,true)} ${NAME[f.type]} rival`;
  const ref=(sq,mine)=>pieceRef(after[sq].toLowerCase(),mine);
  if(f.captured){
   const t=f.captured;
   if(f.recapture)out.push(simple?(f.mine?`recuperas ${art(t)} ${NAME[t]}`:`el rival recupera material`):(f.mine?`recuperas material al capturar ${art(t)} ${NAME[t]} rival`:`el rival recupera material al capturar tu ${NAME[t]}`));
   else out.push(simple?(f.mine?`ganas ${art(t)} ${NAME[t]}`:`pierdes ${art(t)} ${NAME[t]}`):(f.mine?`capturas ${art(t)} ${NAME[t]} rival y ganas material`:`el rival captura tu ${NAME[t]} y pierdes material`));
  }
  if(f.check)out.push(simple?'hay jaque':(f.mine?'das jaque al rey rival':'el rival da jaque a tu rey'));
  if(f.exposed){const t=after[f.exposed].toLowerCase();out.push(simple?`${f.mine?'tu':art(t,true)} ${NAME[t]}${f.mine?'':' rival'} se puede perder sin nada a cambio`:`${ref(f.exposed,f.mine)} queda ${adj(t,'atacado','atacada')} y sin defensa`);}
  if(f.threat){const t=after[f.threat].toLowerCase();out.push(simple?(f.mine?`atacas ${art(t)} ${NAME[t]} sin defensa`:`el rival ataca tu ${NAME[t]}`):(f.mine?`amenazas ${art(t,true)} ${NAME[t]} rival, que nadie protege`:`el rival amenaza tu ${NAME[t]}, que nadie protege`));}
  if(f.unprotected&&out.length<2&&!f.exposed&&!f.threat){const t=after[f.unprotected].toLowerCase();out.push(simple?`${f.mine?'tu':art(t,true)} ${NAME[t]}${f.mine?'':' rival'} queda ${adj(t,'solo','sola')} y sin ayuda`:`${ref(f.unprotected,f.mine)} queda sin protección`);}
  if(!out.length){
   const leaves=['r','q'].includes(f.type)&&f.from[0]!==f.to[0];
   if(simple)out.push(f.mine?'mueves una pieza y nadie gana material':'el rival mueve y nadie gana material');
   else if(leaves)out.push(`${subject} deja la columna ${f.from[0]}`,'nadie gana material');
   else if(f.type==='p')out.push(`${subject} avanza`,'nadie gana material');
   else out.push(`${subject} cambia de casilla`,'nadie gana material');
  }else if(!f.captured&&!f.check&&!f.exposed&&!f.threat&&f.unprotected&&!simple){
   const leaves=['r','q'].includes(f.type)&&f.from[0]!==f.to[0];
   out.unshift(leaves?`${subject} deja la columna ${f.from[0]}`:`${subject} se aleja`);
  }
  return out;
 }
 /* «A y B»; si alguna cláusula ya lleva «y», se separan con punto y coma para no encadenar «y … y». */
 function joinClauses(list){
  if(list.length===1)return cap(list[0])+'.';
  return cap(list[0])+(list.some(c=>/\by\b/.test(c))?'; ':' y ')+list[1]+'.';
 }
 function sentence(before,step,userColor,{simple=false,previous=null}={}){
  const f=effects(before,step,userColor,previous);
  /* Normal: hasta dos ideas. «Más simple»: una sola idea, sin casillas. */
  let list=clauses(f,step.pieces,simple).slice(0,simple?1:2),text=joinClauses(list);
  while(words(text)>25&&list.length>1){list=list.slice(0,-1);text=joinClauses(list);}
  return text;
 }

 /* ---------- Líneas de la tarjeta y sincronía ---------- */
 /* row: fila del análisis (played.pv empieza con la jugada del usuario; best.pv es la alternativa).
    gameMoves: jugadas reales de la partida (UCI). rivalBest: el tablero izquierdo sigue al motor. */
 function lines(row,gameMoves,{rivalBest=false}={}){
  const start=row.ply-1,real=gameMoves.slice(start,start+MAX_STEPS),engine=(row.played?.pv||[]).slice(0,MAX_STEPS);
  const played=rivalBest&&engine.length?engine:real,best=(row.best?.pv||[]).slice(0,MAX_STEPS);
  const realReply=real[1]||null,engineReply=engine[1]||null;
  return {played,best,differs:!!realReply&&!!engineReply&&realReply!==engineReply,realReply,engineReply};
 }
 const maxStep=(...lineMoves)=>Math.max(0,...lineMoves.map(m=>Math.min(m.length,MAX_STEPS)));
 const clampStep=(step,...lineMoves)=>Math.max(0,Math.min(maxStep(...lineMoves),step));
 /* Qué posición enseña un tablero en el paso global «step». */
 function view(moves,step){const length=Math.min(moves.length,MAX_STEPS),index=Math.min(step,length);return {index,ended:step>length,length};}

 /* ---------- Recorte del texto del panel con el modo comparación ---------- */
 const SAN=String.raw`(?:\d+\s*(?:\.{1,3}|…)\s*)?(?:…\s*)?(?:O-O(?:-O)?|[KQRBNDTAC]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBNDTAC])?)[+#]?`;
 const CHAIN=new RegExp(`(?:^|[\\s(:])${SAN}(?:[\\s,]+${SAN}){2,}(?=$|[\\s.,;:)])`);
 const hasNotationChain=text=>CHAIN.test(String(text));
 const sentencesOf=text=>String(text).match(/[^.!?]+(?:[.!?]+|$)/g)?.map(s=>s.trim()).filter(Boolean)||[];
 function trimSection(section){
  let paragraphs=(section.paragraphs||[]).map(p=>sentencesOf(p).filter(s=>!hasNotationChain(s)).join(' ')).filter(Boolean);
  if(section.kind==='consequences'){const kept=sentencesOf(paragraphs.join(' ')).slice(0,2);paragraphs=kept.length?[kept.join(' ')]:[];}
  return {...section,paragraphs,folded:section.kind==='evaluation'};
 }

 return {MAX_STEPS,VALUE,NAME,applyMove,buildLine,attacks,attackers,hanging,inCheck,material,materialDelta,signed,effects,sentence,words,lines,maxStep,clampStep,view,hasNotationChain,sentencesOf,trimSection};
});
