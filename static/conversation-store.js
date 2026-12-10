(function(root){
 'use strict';
 function create(storage,key,signature,onError=()=>{}){
  let blocked=false,last='';
  function load(){
   try{
    const raw=storage.getItem(key);if(!raw)return null;
    const data=JSON.parse(raw);
    if(![1,2].includes(data.version)||data.game_pgn!==signature||!Array.isArray(data.threads)||!Array.isArray(data.stepChats))throw Error('Formato o partida de conversación incompatible.');
    const validAnswer=a=>a&&Array.isArray(a.paragraphs)&&a.paragraphs.every(p=>typeof p==='string')&&(!a.sections||(Array.isArray(a.sections)&&a.sections.every(s=>typeof s.id==='string'&&typeof s.title==='string'&&Array.isArray(s.paragraphs)&&s.paragraphs.every(p=>typeof p==='string'))));
    if(data.threads.some(t=>!Number.isInteger(t.id)||t.id<1||!validAnswer(t.answer)||!t.context)||data.stepChats.some(c=>!Number.isInteger(c.id)||c.id<1||!Number.isInteger(c.step)||c.step<0||!data.threads.some(t=>t.id===c.threadId)||!validAnswer(c.answer)))throw Error('Conversación incompleta o no reconocida.');
    last=raw;return data;
   }catch(e){blocked=true;onError('No se restauró la conversación guardada. Sus datos se conservan sin sobrescribir.');return null;}
  }
  function save(data){if(blocked)return false;try{const raw=JSON.stringify({...data,version:2,game_pgn:signature});if(raw!==last){storage.setItem(key,raw);last=raw;}return true;}catch(e){onError('No se pudo guardar la conversación local. La conversación actual continúa en memoria.');return false;}}
  return {load,save};
 }
 const api={create};root.ConversationStore=api;if(typeof module==='object'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
