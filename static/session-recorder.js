(function(root){
 'use strict';
 function create(E){
   const session=E.session,R=root.SessionReplayCore;let wanted=new URLSearchParams(location.search).get('record')==='1',ready=false,stream=null,recorder=null,abort=null,chunks=[],pending=[],stopPromise=null,resolveStop=null,finishing=false,current=null,mediaEnd=0,lastMove=0,configured=false,calibrationPaused=false,guardTimer=null,guardHandling=false,guardKey='',guardResolve=null;
   const privacy=document.createElement('style');privacy.textContent='html.ihc-recording-safe [id^="webgazer"],html.ihc-recording-safe .et-video-preview,html.ihc-recording-safe .et-aoi-box,html.ihc-recording-safe .et-heat{visibility:hidden!important;pointer-events:none!important}';document.head.append(privacy);
  try{if(navigator.mediaDevices?.setCaptureHandleConfig){navigator.mediaDevices.setCaptureHandleConfig({handle:session.id,exposeOrigin:true,permittedOrigins:[location.origin]});configured=true;}}catch{}
  const sessionId=session.id,now=()=>E.now(),active=()=>!!recorder&&recorder.state!=='inactive'&&!finishing;
  let maskedStream=null,maskVideo=null,maskFrame=null;
  async function recordingStream(){
    if(!session.usability?.automatic&&session.usability?.interface!=='lienzo')return stream;
   // data-evaluation-ui excludes metrics/snapshots, but cannot hide pixels from
   // getDisplayMedia. Redact their actual screen rectangles BEFORE encoding.
   maskVideo=document.createElement('video');maskVideo.muted=true;maskVideo.playsInline=true;maskVideo.srcObject=stream;
   await maskVideo.play();const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
   const paint=()=>{canvas.width=maskVideo.videoWidth||innerWidth;canvas.height=maskVideo.videoHeight||innerHeight;ctx.drawImage(maskVideo,0,0,canvas.width,canvas.height);
    const sx=canvas.width/innerWidth,sy=canvas.height/innerHeight;ctx.fillStyle='#f5f8fc';
    for(const el of document.querySelectorAll('[data-evaluation-ui]')){if(el.parentElement?.closest('[data-evaluation-ui]')||!el.getClientRects().length||getComputedStyle(el).visibility==='hidden')continue;const r=el.getBoundingClientRect();ctx.fillRect(Math.floor(r.left*sx)-2,Math.floor(r.top*sy)-2,Math.ceil(r.width*sx)+4,Math.ceil(r.height*sy)+4);}
    maskFrame=requestAnimationFrame(paint);
   };paint();maskedStream=canvas.captureStream(30);info().evaluator_ui_masked=true;info().mask_policy='Evaluator UI rectangles replaced with neutral fill before encoding; underlying content is not reconstructed.';return maskedStream;
  }
  function info(){return session.recording;}
  function event(name,fields={}){E.record(name,fields);}
  function bounds(){return {width:innerWidth,height:innerHeight,dpr:devicePixelRatio,scale:root.visualViewport?.scale||1};}
  function scheduleCalibrationCheck(){clearTimeout(guardTimer);guardTimer=setTimeout(checkCalibration,350);}
  async function resumeRecording(allowInvalid=false){if(!active()||recorder.state!=='paused')return;await settleGeometry();if(!active()||recorder.state!=='paused')return;if(!allowInvalid&&root.EyeTracking?.calibrationState?.needs_recalibration){guardKey='';scheduleCalibrationCheck();return;}calibrationPaused=false;await new Promise(resolve=>{const done=()=>{recorder.removeEventListener('resume',done);recorder.removeEventListener('stop',done);resolve();};recorder.addEventListener('resume',done,{once:true});recorder.addEventListener('stop',done,{once:true});recorder.resume();});}
  // Chrome's capture bar animates through several sizes; also wait for the
  // capture track to catch up. Permission is already granted, encoding is not.
  async function settleGeometry(){let key='',since=performance.now();const start=since;while(stream?.active&&session.status==='activa'){const settings=stream.getVideoTracks()[0]?.getSettings()||{},next=JSON.stringify([bounds(),settings.width,settings.height]);if(next!==key){key=next;since=performance.now();}if(performance.now()-since>=600)return;if(performance.now()-start>8000)throw Error('La pantalla no se estabilizó. Mantén el tamaño y vuelve a solicitar la grabación.');await new Promise(resolve=>setTimeout(resolve,100));}}
  async function checkCalibration(beforeStart=false){
    if((session.usability?.automatic||session.usability?.interface==='lienzo')&&!session.methods.eye)return;
   const state=root.EyeTracking?.calibrationState;
   if((!active()&&!beforeStart)||session.status!=='activa'||!state?.needs_recalibration||state.calibrating||guardHandling||(state.stopped&&!beforeStart))return;
   const key=JSON.stringify([state.expected,state.current,state.has_validation]);if(key===guardKey)return;guardKey=key;guardHandling=true;
   try{
    await pauseForCalibration();if((!active()&&!beforeStart)||session.status!=='activa')return;
    info().gaze_warning='La pantalla cambió o la calibración no produjo validación. Sin recalibrar, las miradas no son válidas.';
    event('recording_requires_recalibration',{expected:state.expected,current:state.current,has_validation:state.has_validation});E.save();
    const dialog=document.createElement('dialog');dialog.id='recording-recalibration';dialog.dataset.evaluationUi='';dialog.className='sr-consent';
    dialog.innerHTML='<h2>Recalibrar antes de continuar</h2><p>Al compartir una pestaña, Chrome puede cambiar el tamaño disponible. '+(beforeStart?'El vídeo aún no ha empezado.':'La grabación está pausada.')+' Recalibra en el tamaño final antes de realizar tareas. No se ha guardado vídeo de tu cámara.</p><p id="recording-geometry"></p><button id="recording-recalibrate">Recalibrar y continuar</button><button id="recording-without-gaze">Continuar solo con vídeo, sin mirada válida</button><button id="recording-stop-video">Detener vídeo y seguir la evaluación</button>';
    dialog.querySelector('#recording-geometry').textContent=`Calibrado: ${state.expected?state.expected.width+'×'+state.expected.height:'sin viewport válido'}. Actual: ${state.current.width}×${state.current.height}.${!state.has_validation?' No hay un error de validación numérico válido.':''}${!state.can_recalibrate?' No quedan intentos de calibración; inicia una sesión nueva para obtener mirada válida.':''}`;
    dialog.querySelector('#recording-recalibrate').disabled=!state.can_recalibrate;
    document.body.append(dialog);dialog.showModal();dialog.addEventListener('cancel',e=>e.preventDefault());
    const remove=()=>{dialog.close();dialog.remove();};
    return await new Promise(resolve=>{
     const done=value=>{guardResolve=null;guardHandling=false;resolve(value);};guardResolve=done;
     dialog.querySelector('#recording-without-gaze').onclick=async()=>{remove();event('recording_without_valid_gaze',{reason:'participant_choice'});await resumeRecording(true);E.save();done(true);};
     dialog.querySelector('#recording-stop-video').onclick=()=>{remove();done(false);finish('interrumpida','participante decidió no continuar el vídeo sin mirada válida');};
     dialog.querySelector('#recording-recalibrate').onclick=async()=>{remove();const ok=await root.EyeTracking.recalibrate();if(session.status!=='activa'||(!active()&&!beforeStart)){done(false);return;}if(ok){info().gaze_warning=null;guardKey='';E.save();done(true);}else{guardKey='';done(false);if(!beforeStart)scheduleCalibrationCheck();}};
    });
   }catch(error){guardHandling=false;event('recording_recalibration_error',{message:error.message});}
  }
  function closeSegment(t){if(!current)return;current.wall_end_t=t;current.media_end_ms=current.media_start_ms+Math.max(0,t-current.wall_start_t);mediaEnd=current.media_end_ms;current=null;}
  function beginSegment(t){current={wall_start_t:t,wall_end_t:t,media_start_ms:mediaEnd,media_end_ms:mediaEnd,viewport:bounds()};info().segments.push(current);}
  function safety(on){document.documentElement.classList.toggle('ihc-recording-safe',on);root.webgazer?.showVideoPreview(false);const v=document.getElementById('webgazerVideoFeed');if(v)v.disablePictureInPicture=true;}
  function message(text){const el=document.querySelector('#recording-message');if(el)el.textContent=text;}
  function capturePointer(p){if(!active()||recorder.state!=='recording'||p.t-lastMove<33)return;lastMove=p.t;const run=E.protocol?.activeRun||E.activeRun;info().cursor.push({...p,viewport:bounds(),task_id:run?.task_id||null,run_id:run?.id||null});}
  function captureAction(a){if(!active()||recorder.state!=='recording')return;const run=E.protocol?.activeRun||E.activeRun;info().interactions.push({...a,viewport:bounds(),task_id:run?.task_id||null,run_id:run?.id||null});}
  function disposeStream(){abort?.abort();clearTimeout(guardTimer);cancelAnimationFrame(maskFrame);maskedStream?.getTracks().forEach(t=>t.stop());maskedStream=null;if(maskVideo){maskVideo.pause();maskVideo.srcObject=null;maskVideo=null;}if(session.id===sessionId)document.getElementById('recording-recalibration')?.remove();guardResolve?.(false);guardHandling=false;stream?.getTracks().forEach(t=>t.stop());stream=null;if(session.id===sessionId){safety(false);E.refreshCapture();}}
  async function finish(status,reason){
   wanted=false;const consent=document.getElementById('recording-consent');if(consent){consent.close();consent.remove();}
   clearTimeout(guardTimer);document.getElementById('recording-recalibration')?.remove();guardResolve?.(false);guardHandling=false;
   if(finishing)return stopPromise||Promise.resolve();if(!recorder){disposeStream();return Promise.resolve();}finishing=true;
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
   if(active()&&calibrationPaused&&recorder.state==='paused'){if(root.EyeTracking?.calibrationState?.needs_recalibration){scheduleCalibrationCheck();return;}info().gaze_warning=null;guardKey='';await resumeRecording();return;}
     if(wanted&&!recorder&&session.status==='activa')offer();
  }
  function offer(){
   if(document.querySelector('#recording-consent')||session.status!=='activa')return;
   if(!ready){message('La grabación se solicitará al terminar la calibración ocular.');return;}
   const dialog=document.createElement('dialog');dialog.id='recording-consent';dialog.dataset.evaluationUi='';dialog.className='sr-consent';
   dialog.innerHTML='<h2>Grabación opcional de esta pestaña</h2><p>Se grabarán la interfaz, sus textos y acciones, junto con tiempos de mirada y cursor. No se captura audio ni vídeo de la cámara. El archivo queda en este navegador y puedes descargarlo. El vídeo original no anonimiza el contenido: no introduzcas información privada.</p><p>En el selector del navegador elige únicamente <strong>esta pestaña de IAjedrez</strong>, nunca una ventana o pantalla. El navegador no permite elegirla silenciosamente por ti.</p><label><input id="recording-agree" type="checkbox"> Consiento la grabación y seleccionaré esta pestaña de IAjedrez.</label><p id="recording-message" role="status"></p><button id="recording-share">Autorizar y grabar pestaña</button><button id="recording-no">Continuar sin grabación</button>';
    document.body.append(dialog);dialog.showModal();
     if(session.usability?.automatic)dialog.querySelector('p').append(' Al finalizar se guarda automáticamente en el disco del servidor local. El área ocupada por controles del evaluador se sustituye por fondo neutro antes de codificar; no se reconstruye el contenido tapado. Tras confirmar el respaldo se liberan los fragmentos locales.');
     else if(session.usability?.interface==='lienzo')dialog.querySelector('p').append(' Los controles del moderador se sustituyen por fondo neutro en el vídeo antes de guardarlo; el contenido tapado no se reconstruye. La grabación se conserva localmente, sin subida automática al servidor.');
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
     if(session.id!==sessionId||session.status!=='activa'||!dialog.isConnected){disposeStream();dialog.close();dialog.remove();return;}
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
     const geometry=()=>{info().geometry.push({t:now(),viewport:bounds(),width:track.getSettings().width,height:track.getSettings().height});scheduleCalibrationCheck();};
     window.addEventListener('resize',geometry,options);root.visualViewport?.addEventListener('resize',geometry,options);geometry();
      const encoded=session.usability?.automatic||session.usability?.interface==='lienzo'?await recordingStream():new MediaStream([track]);
     if(session.id!==sessionId||session.status!=='activa'||!dialog.isConnected){disposeStream();return;}
     recorder=new MediaRecorder(encoded,{mimeType:mime,videoBitsPerSecond:2000000});
     recorder.onstart=()=>{info().start_t=now();info().status='grabando';beginSegment(info().start_t);event('recording_started');E.refreshCapture();E.save();scheduleCalibrationCheck();};
     recorder.onpause=()=>{closeSegment(now());info().status='pausada_calibracion';event('recording_paused');};
     recorder.onresume=()=>{beginSegment(now());info().status='grabando';event('recording_resumed');};
     recorder.ondataavailable=e=>{if(!e.data.size)return;const index=chunks.length;chunks.push(e.data);info().chunk_count=chunks.length;info().bytes+=e.data.size;info().last_chunk={index,timecode:e.timecode,event_t:now()};const write=root.GazeViews.putData(session.id,'recording-'+index,e.data).catch(()=>{info().storage_error='No se pudo respaldar todo el vídeo; descarga el original antes de cerrar esta página.';});pending.push(write);if(chunks.length%5===0)E.save();};
     recorder.onstop=()=>{if(!finishing){finishing=true;stopPromise=new Promise(resolve=>resolveStop=resolve);info().end_t=now();info().end_reason='MediaRecorder se detuvo inesperadamente';info().interrupted=true;}finalize(info().requested_final_status||'interrumpida');};
     recorder.onerror=e=>{event('recording_error',{name:e.error?.name||'MediaRecorderError'});finish('interrumpida','error del codificador');};
     dialog.close();dialog.remove();
     await settleGeometry();
      while(root.EyeTracking?.calibrationState?.needs_recalibration&&(!session.usability?.automatic&&session.usability?.interface!=='lienzo'||session.methods.eye)&&session.status==='activa'&&stream?.active&&!finishing){
      const proceed=await checkCalibration(true);if(proceed)break;if(finishing||session.status!=='activa'||!stream?.active)return;await settleGeometry();
     }
     await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
     if(session.status!=='activa'||finishing||!stream?.active){disposeStream();return;}
     info().settled_geometry={t:now(),viewport:bounds(),width:track.getSettings().width,height:track.getSettings().height};
     info().request_start_t=now();recorder.start(1000);
    }catch(error){disposeStream();recorder=null;if(session.id!==sessionId||session.status!=='activa')return;if(info())info().status='fallida';buttons.forEach(b=>b.disabled=false);if(!dialog.isConnected){document.body.append(dialog);dialog.showModal();}message(error.name==='NotAllowedError'?'Permiso cancelado o denegado. Puedes continuar sin grabar o elegir la pestaña desde la lista.':error.message);event('recording_permission_failed',{name:error.name,message:error.message});}
   }
   dialog.querySelector('#recording-share').onclick=()=>share(true);
   dialog.querySelector('#recording-picker').onclick=()=>share(false);
  }
  function request(){wanted=true;if(ready)offer();else message('Activa mirada y termina la calibración; después se solicitará compartir la pestaña.');}
   return {request,calibrated,pauseForCalibration,capturePointer,captureAction,release(){if(active())throw Error('Detén la grabación antes de liberarla.');chunks=[];pending=[];privacy.remove();},get isRecording(){return active();},get isPreparing(){return wanted&&!active()&&!finishing;},get ready(){return ready;},stop:()=>finish('completa','finalizar evaluación'),async blob(){await(stopPromise||Promise.resolve());if(chunks.length)return new Blob(chunks,{type:info().mime});return load(session);}};
 }
 async function load(session){if(session.server_archive){const ext=session.recording.mime.includes('mp4')?'mp4':'webm',response=await fetch(root.EvaluationArchive.url(session,'video_pantalla.'+ext));if(!response.ok)throw Error('El vídeo original no está disponible en el servidor.');return response.blob();}const parts=[];for(let i=0;i<(session.recording?.chunk_count||0);i++){const part=await root.GazeViews.getData(session.id,'recording-'+i);if(!part)throw Error('Faltan fragmentos de vídeo en este navegador. No se reconstruye un vídeo incompleto silenciosamente.');parts.push(part);}return new Blob(parts,{type:session.recording.mime});}
 root.SessionRecorder={create,load};
})(window);
