'use strict';
let selection=0,current=null;
const byId=id=>document.getElementById(id);
const FILES='abcdefgh';
// Mismos símbolos que el tablero del lienzo.
const glyphs={K:'♔',Q:'♕',R:'♖',B:'♗',N:'♘',P:'♙',k:'♚',q:'♛',r:'♜',b:'♝',n:'♞',p:'♟'};
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const spanish=s=>String(s).replace(/[KQRBN]/g,c=>({K:'R',Q:'D',R:'T',B:'A',N:'C'}[c]));
const moveLabel=(ply,san)=>`${Math.ceil(ply/2)}${ply%2?'.':'…'}${spanish(san)}`;
const cache={};
const isCanvas=name=>name==='entrevista';
function stored(key,fallback){try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}}
// Posición clave: el error con mayor pérdida, con su casilla de origen y destino.
// En miniatura (sin coordenadas) las blancas usan la silueta rellena: el contorno no se distingue a ese tamaño.
function board(position,move,{coords=false,label=''}={}){
 let html='';
 for(let rank=8;rank>=1;rank--)for(const file of FILES){
  const sq=file+rank,p=position.pieces[sq],dark=(FILES.indexOf(file)+rank)%2;
  const mark=move.slice(0,2)===sq?' from':move.slice(2,4)===sq?' to':'';
  const coord=coords?(file==='a'?`<span class="coord rank">${rank}</span>`:'')+(rank===1?`<span class="coord file">${file}</span>`:''):'';
  html+=`<span class="sq ${dark?'d':'l'}${mark}">${p?`<span class="pc ${p===p.toUpperCase()?'w':'b'}">${glyphs[coords?p:p.toLowerCase()]}</span>`:''}${coord}</span>`;
 }
 return `<span class="board" ${label?`role="img" aria-label="${esc(label)}"`:'aria-hidden="true"'}>${html}</span>`;
}
async function loadGame(name){
 if(!cache[name]){
  const response=await fetch('/api/review/game?game='+name);
  if(!response.ok)throw Error('No se pudo cargar la partida. Inténtalo nuevamente.');
  cache[name]=await response.json();
 }
 return cache[name];
}
function keyError(game){
 const key=game.report?.ranking.find(r=>r.priority>=50);
 return key&&{ply:key.ply,label:moveLabel(key.ply,game.sans[key.ply-1]),position:game.positions[key.ply],move:game.moves[key.ply-1]};
}
// El lienzo guarda las consultas hechas; el análisis de tres columnas, los errores revisados.
function progress(name,game){
 if(isCanvas(name)){
  const log=stored('iajedrez:lienzo:v1',{})?.log,n=Array.isArray(log)?log.length:0;
  return n?{state:'started',text:`${n} ${n===1?'consulta':'consultas'} en el lienzo`,action:'Continuar en el lienzo de análisis →'}
          :{state:'',text:'Sin consultas en el lienzo',action:'Abrir el lienzo de análisis →'};
 }
 const errors=game.report?game.report.ranking.filter(r=>r.priority>=50):[],reviewed=stored(`iajedrez:reviewed:${name}`,[]);
 const done=errors.filter(r=>Array.isArray(reviewed)&&reviewed.includes(r.ply)).length,open='Abrir el análisis de la partida →';
 if(!errors.length)return {state:'',text:'',action:open};
 if(done===errors.length)return {state:'complete',text:'✓ Revisión completa',action:open};
 return {state:done?'started':'',text:`${done} de ${errors.length} errores revisados`,action:done?`Continuar la revisión (${done}/${errors.length}) →`:open};
}
async function decorate(button){
 try{
  const game=await loadGame(button.dataset.game),key=keyError(game),p=progress(button.dataset.game,game);
  button.querySelector('.thumb')?.remove();
  button.insertAdjacentHTML('beforeend',`<span class="thumb">${key?board(key.position,key.move):''}<span class="thumb-text">${key?`<span class="badge danger">Error principal</span><b>${esc(key.label)}</b>`:''}${p.text?`<span class="history-progress ${p.state}">${p.text}</span>`:''}</span></span>`);
 }catch{}
}
// Los avisos aparecen encima de la ficha, con icono solo cuando algo falló.
function status(message,failed=false){
 const el=byId('status');el.hidden=!message;
 el.innerHTML=(failed?'<span class="st-icon" aria-hidden="true">!</span>':'')+`<span>${esc(message)}</span>`;
}
function mark(current){document.querySelectorAll('.history').forEach(b=>b.setAttribute('aria-current',String(b===current)));}
function show(id){byId('welcome').hidden=id!=='welcome';byId('conversation').hidden=id!=='conversation';}
function queries(name,game){
 if(game.study_prompt)return [game.study_prompt.replace(game.pgn.trim(),'').trim(),...game.followups];
 return [name==='mauricio'?'Hola Chat gpt, eres experto en ajedrez, podrias indicarme cual fue mi error en esta partida por favor?'
  :'esta es la partida que jugue y necesito que me indiques los momentos en donde cometi errores clave. Paso a paso desde la apertura hasta el final del juego'];
}
function render(name,game){
 const h=game.headers,key=keyError(game),p=progress(name,game),player=(who,elo)=>who+(elo&&elo!=='?'?` (${elo})`:'');
 byId('chat-title').textContent=`${player(h.White,h.WhiteElo)} vs ${player(h.Black,h.BlackElo)}`;
 byId('chat-meta').textContent=`Resultado ${h.Result} · juegas con blancas`;
 byId('key-position').innerHTML=key?`${board(key.position,key.move,{coords:true,label:`Tablero después de ${key.label}, tu error principal`})}<figcaption><span class="badge danger">Error principal</span><strong>${esc(key.label)}</strong></figcaption>`:'';
 byId('prompt').innerHTML=queries(name,game).map(q=>`<p>${esc(q)}</p>`).join('');
 byId('pgn-text').textContent=game.pgn.trim();
 byId('chat-progress').textContent=p.text;
 byId('open-analysis').href=isCanvas(name)?'/lienzo':'/anterior?game='+name;
 byId('open-analysis').textContent=p.action;
}
document.querySelectorAll('[data-game]').forEach(button=>{decorate(button);button.onclick=async()=>{
 const request=++selection,name=button.dataset.game;
 mark(button);status('Cargando tu partida…');
 try{
  const game=await loadGame(name);if(request!==selection)return;
  current=name;render(name,game);show('conversation');status('');
  document.querySelector('.chat-pgn').open=false;
  document.querySelector('main').scrollTop=0;scrollTo(0,0);
 }catch(error){if(request===selection){current=null;mark(null);show('welcome');status(error.message,true);scrollTo(0,0);}}
};});
byId('new-chat').onclick=()=>{selection++;current=null;document.querySelector('[name="player-color"][value="white"]').checked=true;show('welcome');status('');mark(null);byId('pgn').focus();};
// Al volver con «Atrás» el navegador puede restaurar la página tal como estaba: se actualiza el progreso.
window.addEventListener('pageshow',e=>{
 if(!e.persisted)return;
 document.querySelectorAll('[data-game]').forEach(decorate);
 if(current&&cache[current])render(current,cache[current]);
});
