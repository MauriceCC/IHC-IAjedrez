(async function(){
 'use strict';
 const p=new URLSearchParams(location.search);
 if(p.get('evaluation')!=='1'&&p.get('eyetrack')!=='1')return;
 try{
  for(const file of ['evaluation-core.js','eyetrack-core.js','gaze-heatmap-core.js','gaze-scanpath.js','gaze-views.js','gaze-heatmap-ui.js','session-replay-core.js','session-recorder.js','session-replay-ui.js','evaluation-store.js','evaluation-capture.js','evaluation-session.js','usability-ui.js']){
   await new Promise((resolve,reject)=>{const tag=document.createElement('script');tag.src='/static/'+file+'?v=evaluation-hub-1';tag.onload=resolve;tag.onerror=reject;document.body.append(tag);});
  }
  if(p.get('eyetrack')==='1'&&!(p.get('evaluation')==='1'&&p.get('protocol')==='1'))await window.IHCEvaluation.setMethod('eye',true);
  if(p.get('evaluation')==='1')for(const file of ['usability-protocol.js','usability-protocol-core.js','usability-protocol-ui.js','evaluation-semantic.js','evaluation-archive.js','usability-artifacts.js','usability-video-save.js','evaluation-hub.js'])await new Promise((resolve,reject)=>{const tag=document.createElement('script');tag.src='/static/'+file+'?v=evaluation-hub-1';tag.onload=resolve;tag.onerror=reject;document.body.append(tag);});
 }catch(error){console.error('No se pudo cargar la evaluación IHC',error);const alert=document.createElement('p');alert.textContent='No se pudo cargar la evaluación IHC. Recarga la página y comprueba los recursos locales.';alert.setAttribute('role','alert');document.body.append(alert);}
})();
