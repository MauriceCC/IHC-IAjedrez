(function(root){
 'use strict';
 function create(E){
   const session=E.session,R=root.SessionReplayCore;let wanted=new URLSearchParams(location.search).get('record')==='1',ready=false,stream=null,recorder=null,abort=null,chunks=[],pending=[],stopPromise=null,resolveStop=null,finishing=false,current=null,mediaEnd=0,lastMove=0,configured=false,calibrationPaused=false;
   const privacy=document.createElement('style');privacy.textContent='html.ihc-recording-safe [id^="webgazer"],html.ihc-recording-safe .et-video-preview,html.ihc-recording-safe .et-aoi-box,html.ihc-recording-safe .et-heat{visibility:hidden!important;pointer-events:none!important}';document.head.append(privacy);
  try{if(navigator.mediaDevices?.setCaptureHandleConfig){navigator.mediaDevices.setCaptureHandleConfig({handle:session.id,exposeOrigin:true,permittedOrigins:[location.origin]});configured=true;}}catch{}
  const now=()=>E.now(),active=()=>!!recorder&&recorder.state!=='inactive'&&!finishing;
  function info(){return session.recording;}
  function event(name,fields={}){E.record(name,fields);}
  function bounds(){return {width:innerWidth,height:innerHeight,dpr:devicePixelRatio,scale:root.visualViewport?.scale||1};}
  function closeSegment(t){if(!current)return;current.wall_end_t=t;current.media_end_ms=current.media_start_ms+Math.max(0,t-current.wall_start_t);mediaEnd=current.media_end_ms;current=null;}
  function beginSegment(t){current={wall_start_t:t,wall_end_t:t,media_start_ms:mediaEnd,media_end_ms:mediaEnd,viewport:bounds()};info().segments.push(current);}
  function safety(on){document.documentElement.classList.toggle('ihc-recording-safe',on);root.webgazer?.showVideoPreview(false);const v=document.getElementById('webgazerVideoFeed');if(v)v.disablePictureInPicture=true;}
  function message(text){const el=document.querySelector('#recording-message');if(el)el.textContent=text;}
  function capturePointer(p){if(!active()||recorder.state!=='recording'||p.t-lastMove<33)return;lastMove=p.t;info().cursor.push({...p,viewport:bounds(),task_id:E.activeRun?.task_id||null,run_id:E.activeRun?.id||null});}
  function captureAction(a){if(!active()||recorder.state!=='recording')return;info().interactions.push({...a,viewport:bounds(),task_id:E.activeRun?.task_id||null,run_id:E.activeRun?.id||null});}
  function disposeStream(){abort?.abort();stream?.getTracks().forEach(t=>t.stop());stream=null;safety(false);E.refreshCapture();}
  async function finish(status,reason){
   wanted=false;const consent=document.getElementById('recording-consent');if(consent){consent.close();consent.remove();}
   if(finishing||!recorder)return stopPromise||Promise.resolve();finishing=true;
   stopPromise=new Promise(resolve=>resolveStop=resolve);closeSegment(now());Object.assign(info(),{status:'deteniendo',end_t:now(),end_reason:reason,interrupted:status!=='completa'});
   E.refreshCapture();
   info().requested_final_status=status;
   if(recorder.state!=='inactive')recorder.stop();else finalize(status);
   stream?.getTracks().forEach(t=>t.stop());
   return stopPromise;
  }
  async function finalize(status){
   closeSegment(now());disposeStream();await Promise.all(pending);
   info().status=status||info().requested_final_status||'interrumpida';info().media_duration_ms=mediaEnd;info().chunk_count=chunks.length;event('recording_stopped',{status:info().status,reason:info().end_reason});E.save();resolveStop?.();
  }
  async function pauseForCalibration(){
   if(!active()||recorder.state!=='recording')return;
   calibrationPaused=true;await new Promise(resolve=>{const done=()=>{recorder.removeEventListener('pause',done);recorder.removeEventListener('stop',done);resolve();};recorder.addEventListener('pause',done,{once:true});recorder.addEventListener('stop',done,{once:true});recorder.pause();});
  }
  async function calibrated(){
   ready=true;
   if(active()&&calibrationPaused&&recorder.state==='paused'){calibrationPaused=false;await new Promise(resolve=>{recorder.addEventListener('resume',resolve,{once:true});recorder.resume();});return;}
   if(wanted&&!recorder&&session.status==='activa')offer();
  }
  function offer(){
   if(document.querySelector('#recording-consent')||session.status!=='activa')return;
   if(!ready){message('La grabación se solicitará al terminar la calibración ocular.');return;}
   const dialog=document.createElement('dialog');dialog.id='recording-consent';dialog.dataset.evaluationUi='';dialog.className='sr-consent';
   dialog.innerHTML='<h2>Grabación opcional de esta pestaña</h2><p>Se grabarán la interfaz, sus textos y acciones, junto con tiempos de mirada y cursor. No se captura audio ni vídeo de la cámara. El archivo queda en este navegador y puedes descargarlo. El vídeo original no anonimiza el contenido: no introduzcas información privada.</p><p>En el selector del navegador elige únicamente <strong>esta pestaña de IAjedrez</strong>, nunca una ventana o pantalla. El navegador no permite elegirla silenciosamente por ti.</p><label><input id="recording-agree" type="checkbox"> Consiento la grabación y seleccionaré esta pestaña de IAjedrez.</label><p id="recording-message" role="status"></p><button id="recording-share">Autorizar y grabar pestaña</button><button id="recording-no">Continuar sin grabación</button>';
    document.body.append(dialog);dialog.showModal();
    dialog.querySelector('#recording-agree').closest('label').insertAdjacentHTML('beforebegin','<p><strong>Cómo elegirla:</strong> en Chrome o Edge actualizado, abre «Pestaña de Chrome» / «Pestaña de Microsoft Edge», selecciona IAjedrez y pulsa Compartir. Si el selector solo ofrece ventanas o pantallas, cancela y abre esta evaluación en Chrome/Edge: la aplicación no puede convertir una captura de pantalla en captura de pestaña.</p>');
    dialog.querySelector('#recording-share').insertAdjacentHTML('afterend','<button id="recording-picker">Elegir desde la lista de pestañas</button>');
   dialog.querySelector('#recording-no').onclick=()=>{wanted=false;event('recording_declined');dialog.close();dialog.remove();};
   dialog.addEventListener('cancel',()=>{wanted=false;event('recording_declined');dialog.remove();});
   async function share(currentTab){
    if(!dialog.querySelector('#recording-agree').checked){message('Es necesario aceptar explícitamente antes de compartir.');return;}
    if(!navigator.mediaDevices?.getDisplayMedia||!root.MediaRecorder){message('Este navegador no admite captura de pestaña y MediaRecorder. La evaluación puede continuar sin vídeo.');return;}
    const buttons=[dialog.querySelector('#recording-share'),dialog.querySelector('#recording-picker')];buttons.forEach(b=>b.disabled=true);message('Selecciona IAjedrez en la sección de pestañas del navegador, no en ventanas/pantallas.');safety(true);event('recording_consent',{accepted:true});
    try{
     // getDisplayMedia is invoked directly from the consent click (activation).
     const request={video:{displaySurface:'browser',frameRate:{ideal:15,max:30},cursor:'never'},audio:false,selfBrowserSurface:'include',surfaceSwitching:'exclude'};
     // Some Chromium/platform combinations use a different picker for the
     // current-tab preference. A second explicit click offers the normal list.
     if(currentTab)request.preferCurrentTab=true;
     stream=await navigator.mediaDevices.getDisplayMedia(request);
     if(session.status!=='activa'||!dialog.isConnected){disposeStream();dialog.close();dialog.remove();return;}
     const track=stream.getVideoTracks()[0],settings=track?.getSettings()||{},handle=track?.getCaptureHandle?.();
     const verified=handle?.handle===session.id&&handle?.origin===location.origin;
     if(settings.displaySurface&&settings.displaySurface!=='browser')throw Error('Solo se admite una pestaña. El navegador informó «'+settings.displaySurface+'» (ventana/pantalla), no una pestaña. Cancela ese selector y prueba «Elegir desde la lista de pestañas». Si no aparece una sección de pestañas, usa Chrome o Edge actualizado.');
     if(!settings.displaySurface&&!verified)throw Error('Este navegador no informa si la fuente es una pestaña y tampoco permite verificar IAjedrez. Por privacidad no se grabó. Abre la evaluación en Chrome o Edge actualizado y selecciona la sección de pestañas.');
     if(configured&&typeof track.getCaptureHandle==='function'&&(!handle||handle.handle!==session.id||handle.origin!==location.origin))throw Error('La pestaña no se pudo verificar como esta instancia de IAjedrez. Selecciona la pestaña actual.');
     for(const audio of stream.getAudioTracks()){audio.stop();stream.removeTrack(audio);}
     try{await track.applyConstraints({cursor:'never'});}catch{}
     const mime=R.mime(root.MediaRecorder);if(!mime)throw Error('No hay un formato de vídeo compatible (WebM/MP4).');
     session.recording={version:1,status:'iniciando',mime,consent_t:now(),start_t:null,end_t:null,segments:[],cursor:[],interactions:[],geometry:[],chunk_count:0,bytes:0,display_surface:settings.displaySurface||(verified?'browser_verified_handle':'unknown'),identity:verified?'capture_handle':'participant_confirmed',cursor_baked:track.getSettings().cursor!=='never',sync_uncertainty:'MediaRecorder event dispatch + approximately one capture frame; not hardware synchronisation',storage_error:null};
     abort=new AbortController();const options={signal:abort.signal};
     track.addEventListener('ended',()=>finish('interrumpida','el participante detuvo la compartición'),options);
     track.addEventListener('capturehandlechange',()=>{const h=track.getCaptureHandle?.();if(configured&&(h?.handle!==session.id||h?.origin!==location.origin))finish('interrumpida','cambió la pestaña compartida');},options);
     track.addEventListener('mute',()=>event('recording_source_muted'),options);
     const geometry=()=>info().geometry.push({t:now(),viewport:bounds(),width:track.getSettings().width,height:track.getSettings().height});
     window.addEventListener('resize',geometry,options);root.visualViewport?.addEventListener('resize',geometry,options);geometry();
     recorder=new MediaRecorder(new MediaStream([track]),{mimeType:mime,videoBitsPerSecond:2000000});
     recorder.onstart=()=>{info().start_t=now();info().status='grabando';beginSegment(info().start_t);event('recording_started');E.refreshCapture();E.save();};
     recorder.onpause=()=>{closeSegment(now());info().status='pausada_calibracion';event('recording_paused');};
     recorder.onresume=()=>{beginSegment(now());info().status='grabando';event('recording_resumed');};
     recorder.ondataavailable=e=>{if(!e.data.size)return;const index=chunks.length;chunks.push(e.data);info().chunk_count=chunks.length;info().bytes+=e.data.size;info().last_chunk={index,timecode:e.timecode,event_t:now()};const write=root.GazeViews.putData(session.id,'recording-'+index,e.data).catch(()=>{info().storage_error='No se pudo respaldar todo el vídeo; descarga el original antes de cerrar esta página.';});pending.push(write);if(chunks.length%5===0)E.save();};
     recorder.onstop=()=>{if(!finishing){finishing=true;stopPromise=new Promise(resolve=>resolveStop=resolve);info().end_t=now();info().end_reason='MediaRecorder se detuvo inesperadamente';info().interrupted=true;}finalize(info().requested_final_status||'interrumpida');};
     recorder.onerror=e=>{event('recording_error',{name:e.error?.name||'MediaRecorderError'});finish('interrumpida','error del codificador');};
     dialog.close();dialog.remove();await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
     if(session.status!=='activa'){disposeStream();recorder=null;return;}
     info().request_start_t=now();recorder.start(1000);
    }catch(error){disposeStream();recorder=null;if(info())info().status='fallida';buttons.forEach(b=>b.disabled=false);if(!dialog.isConnected&&session.status==='activa'){document.body.append(dialog);dialog.showModal();}message(error.name==='NotAllowedError'?'Permiso cancelado o denegado. Puedes continuar sin grabar o elegir la pestaña desde la lista.':error.message);event('recording_permission_failed',{name:error.name,message:error.message});}
   }
   dialog.querySelector('#recording-share').onclick=()=>share(true);
   dialog.querySelector('#recording-picker').onclick=()=>share(false);
  }
  function request(){wanted=true;if(ready)offer();else message('Activa mirada y termina la calibración; después se solicitará compartir la pestaña.');}
  return {request,calibrated,pauseForCalibration,capturePointer,captureAction,get isRecording(){return active();},get ready(){return ready;},stop:()=>finish('completa','finalizar evaluación'),async blob(){await(stopPromise||Promise.resolve());if(chunks.length)return new Blob(chunks,{type:info().mime});return load(session);}};
 }
 async function load(session){const parts=[];for(let i=0;i<(session.recording?.chunk_count||0);i++){const part=await root.GazeViews.getData(session.id,'recording-'+i);if(!part)throw Error('Faltan fragmentos de vídeo en este navegador. No se reconstruye un vídeo incompleto silenciosamente.');parts.push(part);}return new Blob(parts,{type:session.recording.mime});}
 root.SessionRecorder={create,load};
})(window);
