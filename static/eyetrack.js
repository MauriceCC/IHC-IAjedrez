(function(){
 'use strict';
 if(window.EyeTracking)return;
 const clock=window.IHCEvaluation?.now||Date.now;
 const params=new URLSearchParams(location.search),pid=params.get('pid')||'anon',debug=params.get('debug')==='1',showAOI=debug&&params.get('aoi')==='1';
 const core=window.EyeTrackCore,startedAt=window.IHCEvaluation?.session.inicio_t||clock(),margin=Number(params.get('aoiMargin'))||24,videoId='webgazerVideoContainer';
 const session={inicio_t:startedAt,inicio_tarea_t:null,viewport:{innerWidth,innerHeight,devicePixelRatio},userAgent:navigator.userAgent,calidad:'alta',error_calibracion_px:null,intentos:0};
 window.__gazeT0=startedAt;window.__gazeLog=[];window.__gazeQuality=[];
 let webgazer=null,stream=null,stopped=false,trackingActive=false,calibrating=false,lastSample=0,lastAoi='otro',lastVisit=0,prevT=startedAt,smoothed=[],rects={},face=false,calibrationErrors=[],activeValidation=null,persistenceStarted=false,status='Disponible',segment=0,lastView=null,viewportWarning='';
 const timers=new Set(),sessionEvents=[];
 const lifecycle=new AbortController();let resizeObserver=null;
 function listen(el,type,fn,options={}){el.addEventListener(type,fn,{...options,signal:lifecycle.signal});}
  function calibrationState(){const expected=session.calibrated_viewport,current={width:innerWidth,height:innerHeight,dpr:devicePixelRatio,scale:window.visualViewport?.scale||1},matches=!!expected&&Object.keys(current).every(k=>expected[k]===current[k]);return {expected:expected?{...expected}:null,current,viewport_matches:matches,has_validation:Number.isFinite(session.error_calibracion_px),needs_recalibration:!matches||!Number.isFinite(session.error_calibracion_px),can_recalibrate:!stopped&&!calibrating&&session.intentos<3,calibrating,stopped};}
  window.EyeTracking={stop,recalibrate,get calibrationState(){return calibrationState();},setEnabled:async enabled=>{
  if(stopped)throw Error('El seguimiento de mirada fue detenido definitivamente. Inicia otra sesión recargando.');
  if(!enabled&&calibrating)return false;
  if(enabled){if(!webgazer&&!document.querySelector('.et-overlay'))consent();stream?.getTracks().forEach(t=>t.enabled=true);await webgazer?.resume();trackingActive=!!session.inicio_tarea_t;setStatus(trackingActive?'Seguimiento activo':'Esperando consentimiento o calibración');}
   else{trackingActive=false;segment++;smoothed=[];closeVisit();webgazer?.pause();stream?.getTracks().forEach(t=>t.enabled=false);webgazer?.showVideoPreview(false);setStatus('Seguimiento en pausa');}
  window.IHCEvaluation?.eyeState(enabled);return true;
 }};
 const calibrationTiming={adaptacion_ms:1000,intervalo_clic_ms:400,medicion_ms:2000};
 const visitor=core.makeVisitTracker(150),aoiElements=[...document.querySelectorAll('[data-aoi]')];
 const style=document.createElement('style');style.textContent='.et-overlay{position:fixed;inset:0;z-index:100000;background:#10233beF;color:white;display:grid;place-items:center;font:16px system-ui}.et-card{width:min(760px,92vw);max-height:92vh;overflow:auto;background:#fff;color:#1c2c42;border-radius:18px;padding:28px;box-shadow:0 20px 80px #0008}.et-card h1{margin-top:0}.et-card p{line-height:1.6}.et-actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:20px}.et-actions button,.et-button{border:0;border-radius:9px;padding:11px 16px;background:#1d62d8;color:#fff;font-weight:700;cursor:pointer}.et-actions button.secondary{background:#e8eef7;color:#243c5b}.et-cal{position:fixed;inset:0;z-index:100001;background:#101722;color:white;display:grid;place-items:center;cursor:crosshair}.et-dot{position:absolute;width:22px;height:22px;border-radius:50%;background:#ed4848;border:4px solid white;box-shadow:0 0 0 3px #ed4848}.et-instructions{position:fixed;top:12px;left:50%;transform:translateX(-50%);padding:12px 18px;border-radius:10px;background:#172a43;color:white;z-index:2;text-align:center;cursor:default}.et-video-preview{position:fixed;right:18px;bottom:18px;width:180px;height:135px;z-index:100002;border:2px solid white;background:#111}.et-debug{position:fixed;right:8px;top:8px;z-index:99999;background:#fff;color:#182f51;border:1px solid #789;padding:10px;display:grid;gap:5px;font:12px system-ui}.et-debug button{padding:5px}.et-aoi-box{position:fixed;z-index:99998;pointer-events:none;border:2px solid #d23;background:#f003}.et-aoi-box::after{content:attr(data-label);background:#d23;color:white}.et-heat{position:fixed;inset:0;z-index:99997;pointer-events:none}';document.head.append(style);
    function event(name,fields={}){const e={event:name,...fields,t:fields.t??clock(),timestamp:new Date(fields.t??clock()).toISOString()};sessionEvents.push(e);if(window.__ghostLog?.events){window.__ghostLog.events.push(e);window.__ghostLog.persist?.();}return e;}
 function updateRects(){for(const el of aoiElements){const r=el.getBoundingClientRect();rects[el.dataset.aoi]={left:r.left,top:r.top,right:r.right,bottom:r.bottom};}if(showAOI)drawAOIs();}
 function drawAOIs(){document.querySelectorAll('.et-aoi-box').forEach(e=>e.remove());for(const [name,r] of Object.entries(rects)){const box=document.createElement('div');box.className='et-aoi-box';box.dataset.label=name;Object.assign(box.style,{left:`${r.left}px`,top:`${r.top}px`,width:`${r.right-r.left}px`,height:`${r.bottom-r.top}px`});document.body.append(box);}}
   updateRects();if('ResizeObserver'in window){resizeObserver=new ResizeObserver(updateRects);aoiElements.forEach(e=>resizeObserver.observe(e));}listen(window,'resize',updateRects);listen(window,'scroll',updateRects,{capture:true});const rectObserver=new MutationObserver(updateRects);for(const id of ['results','tree']){const el=document.getElementById(id);if(el)rectObserver.observe(el,{childList:true,subtree:true,attributes:true});}
  function overlay(content,className='et-overlay'){const el=document.createElement('div');el.className=className;el.innerHTML=content;const evaluationPanel=document.getElementById('evaluation-panel');(evaluationPanel?.open&&className==='et-overlay'?evaluationPanel:document.body).append(el);return el;}
  function setStatus(value){status=value;document.getElementById('et-state')?.replaceChildren(value);}
   function viewportAlert(message){if(window.LienzoEvaluation){window.LienzoEvaluation.gazeWarning=message;return;}let notice=document.getElementById('et-viewport-alert');if(!message){notice?.remove();return;}if(!notice){notice=document.createElement('aside');notice.id='et-viewport-alert';notice.dataset.evaluationUi='';notice.setAttribute('role','alert');Object.assign(notice.style,{position:'fixed',left:'12px',bottom:'12px',zIndex:'99999',maxWidth:'480px',padding:'12px',background:'#fff5df',color:'#713809',border:'2px solid #b66c00',borderRadius:'8px',font:'14px/1.4 system-ui'});notice.innerHTML='<strong>Mirada no válida: cambió la pantalla</strong><p></p><button type="button">Recalibrar mirada</button>';notice.querySelector('button').onclick=()=>recalibrate();document.body.append(notice);}notice.querySelector('p').textContent=message;notice.querySelector('button').disabled=!calibrationState().can_recalibrate;}
  lifecycle.signal.addEventListener('abort',()=>viewportAlert(''),{once:true});
  function unavailable(err){const reason=err?.message||err?.name||String(err),messages={NotAllowedError:'Permiso de cámara denegado. Permite la cámara en el navegador y recarga la página.',NotFoundError:'No se encontró una cámara. Conecta una y recarga la página.',NotReadableError:'No se pudo abrir la cámara. Cierra otras aplicaciones que la utilicen y recarga la página.'};event('eyetrack_unavailable',{motivo:reason});setStatus('Seguimiento no disponible');showDebug();const modal=overlay('<section class="et-card"><h1>No se pudo iniciar el seguimiento</h1><p></p><div class="et-actions"><button>Continuar sin cámara</button></div></section>');modal.querySelector('p').textContent=messages[err?.name]||`No se pudo iniciar WebGazer (${reason}). Usa localhost o HTTPS y comprueba los recursos locales y los permisos de cámara.`;modal.querySelector('button').onclick=()=>modal.remove();}
    function showDebug(){if(window.LienzoEvaluation||document.querySelector('.et-debug'))return;const panel=document.createElement('div');panel.className='et-debug';panel.innerHTML='<strong>Eye tracking</strong><span id="et-state"></span>'+(debug?'<button data-action="json">Descargar sesión (JSON)</button><button data-action="csv">Descargar mirada (CSV)</button>':'')+'<button data-action="stop">Detener cámara / seguimiento</button>';panel.querySelector('#et-state').textContent=status;panel.onclick=e=>{if(e.target.dataset.action==='json')download(JSON.stringify(exportSession(),null,2),`estudio_${safe(pid)}_${new Date().toISOString().slice(0,10)}.json`,'application/json');if(e.target.dataset.action==='csv')download('t,x,y,aoi,rostro\n'+window.__gazeLog.map(x=>[x.t,x.x,x.y,x.aoi,x.rostro].join(',')).join('\n'),`mirada_${safe(pid)}.csv`,'text/csv');if(e.target.dataset.action==='stop')stop();};(document.getElementById('ev-eye-tools')||document.body).append(panel);}
 function safe(s){return String(s).replace(/[^a-z0-9_-]/gi,'_');}function download(data,name,type){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1500);}
     function exportSession(){const events=[...new Set([...(window.__ghostLog?.events||[]),...sessionEvents])].filter(e=>(e.t??Date.parse(e.timestamp))>=startedAt).sort((a,b)=>(a.t??Date.parse(a.timestamp))-(b.t??Date.parse(b.timestamp)));return {pid:window.IHCEvaluation?.session.pid||pid,version:1,sesion:{...session,fin_t:session.fin_t??clock()},calibracion:{error_calibracion_px:session.error_calibracion_px,intentos:session.intentos,viewport:session.viewport,userAgent:session.userAgent,puntos:session.validacion_puntos||[],tiempos:{...calibrationTiming}},eventos:events.slice(),gaze:window.__gazeLog.slice(),metricas:core.computeMetrics(events,window.__gazeLog,session,session.inicio_tarea_t||startedAt)};}
 window.__studyExport=exportSession;
   function persist(){const key=`iajedrez:gaze:${safe(window.IHCEvaluation?.session.pid||pid)}:${startedAt}`;try{localStorage.setItem(key,JSON.stringify({session,gaze:window.__gazeLog,quality:window.__gazeQuality}));if(localStorage.getItem(key).length>4_500_000){document.getElementById('et-state')?.replaceChildren('Almacenamiento casi lleno; exporta la sesión.');}}catch{document.getElementById('et-state')?.replaceChildren('Cuota localStorage alcanzada; los datos siguen en memoria. Exporta la sesión.');}}
  function quality(){const now=clock();if(now-prevT>=5000){const start=prevT,group=window.__gazeLog.filter(s=>s.t>=start&&s.t<now),p=group.length?group.filter(s=>s.rostro).length/group.length*100:0;window.__gazeQuality.push({inicio:start,muestras:group.length,porcentaje_rostro:p,no_fiable:group.length>0&&p<70});prevT=now;}}
   function onPrediction(data){
    face=!!(data&&Number.isFinite(data.x)&&Number.isFinite(data.y));if(activeValidation&&face)activeValidation.push({x:data.x,y:data.y});
    if(!trackingActive||stopped||document.visibilityState!=='visible'||!document.hasFocus())return;
    const now=clock();if(now-lastSample<50)return;lastSample=now;
    const context=window.IHCEvaluation?.gazeContext?.context(face?data:null,now)||{};
    if(context.view_id!==lastView){smoothed=[];lastView=context.view_id;}
     const inside=face&&data.x>=0&&data.y>=0&&data.x<=innerWidth&&data.y<=innerHeight;
     const sm=inside?core.smooth(smoothed,data):{point:null,samples:[]};smoothed=sm.samples;
     if(context.context_valid&&sm.point)Object.assign(context,window.IHCEvaluation?.gazeContext?.context(sm.point,now)||{});
    const vp=session.calibrated_viewport,viewportValid=!vp||(vp.width===innerWidth&&vp.height===innerHeight&&vp.dpr===devicePixelRatio&&vp.scale===(window.visualViewport?.scale||1));
    const valid=inside&&context.context_valid!==false&&Number.isFinite(session.error_calibracion_px)&&viewportValid;
    const viewportNotice=context.context_reason==='viewport_visual_no_admitido'?'Restaura el zoom visual/pinch antes de continuar; usa zoom del navegador y recalibra.':!viewportValid?'Cambió el viewport/zoom: recalibra con Ctrl+Shift+K.':'';
    if(viewportNotice!==viewportWarning){viewportWarning=viewportNotice;setStatus(viewportNotice||`Seguimiento activo · calidad ${session.calidad}`);viewportAlert(viewportNotice);}
    const aoi=valid?(context.aoi||core.classifyPoint(sm.point,rects,margin)):null;
    const row={t:now,x:sm.point?.x??null,y:sm.point?.y??null,raw_x:face?data.x:null,raw_y:face?data.y:null,aoi,rostro:face,valid,invalid_reason:!face?'sin_prediccion':!inside?'fuera_del_viewport':context.context_valid===false?context.context_reason:!Number.isFinite(session.error_calibracion_px)?'calibracion_no_validada':!viewportValid?'viewport_cambio_requiere_recalibrar':null,phase:'evaluation',segment,calibration_error_px:session.error_calibracion_px,calibration_quality:session.calidad,...context};
    window.__gazeLog.push(row);const visits=visitor.update(valid?aoi:null,now);for(const v of visits)event(v.event,{aoi:v.aoi,t:v.t,...(v.duracion_ms===undefined?{}:{duracion_ms:v.duracion_ms})});lastAoi=aoi;quality();
   }
  function closeVisit(){const e=visitor.flush(clock());if(e)event(e.event,{aoi:e.aoi,t:e.t,duracion_ms:e.duracion_ms});}
    function consent(){
      const modal=overlay('<section class="et-card"><h1>Participación con seguimiento de mirada</h1><p>Se medirá hacia qué zonas de la pantalla miras. <strong>No se guardan ni se envían imágenes o vídeo de la cámara</strong>: el procesamiento se realiza en este navegador. Para interpretar el mapa final se guarda localmente la estructura y contenido de la interfaz de IAjedrez (incluidas las conversaciones), su estado y desplazamientos, sin vídeo de la persona. Los campos marcados como sensibles se ocultan en esas vistas. Los datos quedan en este navegador y puedes exportarlos. Puedes detener el seguimiento cuando quieras.</p><div class="et-actions"><button data-choice="yes">Acepto y continuar</button><button class="secondary" data-choice="no">No participar con la cámara</button></div></section>');
      if(window.IHCEvaluation?.session.usability?.automatic)modal.querySelector('p').append(' En esta evaluación, al finalizar se respaldan automáticamente los datos de mirada y los resultados en el disco del servidor local. Después se eliminan del navegador las instantáneas y fragmentos pesados confirmados como respaldados. No se envían a la nube.');
     modal.onclick=async e=>{if(!e.target.dataset.choice)return;const accept=e.target.dataset.choice==='yes';event('eyetrack_consent',{acepta:accept});window.IHCEvaluation?.eyeState(accept);modal.remove();if(!accept){setStatus('Sin consentimiento: cámara desactivada');showDebug();if(window.IHCEvaluation?.session.usability?.automatic)await window.IHCEvaluation.recorder.calibrated();return;}try{setStatus('Iniciando cámara…');await startCamera();if(!stopped)await calibrate();}catch(err){stop();unavailable(err);}};
    }
  function videoElement(){return document.getElementById(webgazer?.params.videoElementId||'webgazerVideoFeed');}
  async function startCamera(){
   if(!navigator.mediaDevices?.getUserMedia)throw Error('getUserMedia_unavailable');
   const tag=document.createElement('script');tag.src='/static/vendor/webgazer-3.5.3.js';
   await new Promise((resolve,reject)=>{tag.onload=resolve;tag.onerror=()=>reject(Error('webgazer_load_failed'));document.head.append(tag);});
   webgazer=window.webgazer;if(!webgazer)throw Error('webgazer_unavailable');
   Object.assign(webgazer.params,{saveDataAcrossSessions:false,faceMeshSolutionPath:'/static/vendor/mediapipe/face_mesh',showVideo:true,showFaceOverlay:true,showFaceFeedbackBox:true,showGazeDot:false});
   webgazer.setGazeListener(onPrediction);
   const alertFn=window.alert,rawGetMedia=navigator.mediaDevices.getUserMedia;
   if(location.protocol==='http:'&&location.hostname==='127.0.0.1')window.alert=()=>{};
   navigator.mediaDevices.getUserMedia=async constraints=>{stream=await rawGetMedia.call(navigator.mediaDevices,constraints);if(stopped){stream.getTracks().forEach(t=>t.stop());throw Error('tracking_stopped');}return stream;};
   try{await webgazer.begin();}finally{window.alert=alertFn;navigator.mediaDevices.getUserMedia=rawGetMedia;}
   stream=videoElement()?.srcObject||stream;
   if(!stream||!videoElement())throw Error('camera_stream_unavailable');
   // Keep the video inside WebGazer's container so its preview controls still work.
   // Firefox hides WebGazer using opacity, leaving its box in hit testing.
   // Keep the entire preview non-interactive and below calibration overlays.
   const preview=document.getElementById(videoId);if(preview){preview.style.zIndex='99998';preview.style.pointerEvents='none';preview.style.left='auto';preview.style.top='auto';preview.style.right='18px';preview.style.bottom='18px';for(const child of preview.querySelectorAll('*'))child.style.pointerEvents='none';}
   webgazer.removeMouseEventListeners();
  }
 function points(validation=false){return validation?[[.5,.5],[.2,.2],[.8,.2],[.2,.8],[.8,.8]]:[[.08,.08],[.5,.08],[.92,.08],[.08,.5],[.5,.5],[.92,.5],[.08,.92],[.5,.92],[.92,.92]];}
  async function pointRun(validation=false){
   const pts=points(validation),modal=overlay('<div class="et-instructions">'+(validation?'Validación: sigue mirando cada punto durante 3 segundos, sin hacer clic. El primer segundo es de adaptación.':'Calibración: mira cada punto, espera un segundo y haz 5 clics pausados sobre él. Mantén la cabeza estable.')+'<br><span id="et-progress" aria-live="polite"></span></div><div class="et-dot"></div>','et-cal');
   const dot=modal.querySelector('.et-dot'),progress=modal.querySelector('#et-progress'),instructions=modal.querySelector('.et-instructions');
   let index=0,clicks=0,errors=[],nextClickAt=0;
   if(validation)session.validacion_puntos=[];
   return new Promise(resolve=>{
    const place=()=>{
     const [x,y]=pts[index];
     dot.style.left=`${x*100}%`;dot.style.top=`${y*100}%`;dot.style.transform='translate(-50%,-50%)';
     // Put instructions at the opposite edge so they cannot cover top targets.
     instructions.style.top=y<.35?'auto':'12px';instructions.style.bottom=y<.35?'12px':'auto';
     const label=`Punto ${index+1} de ${pts.length}`;
     nextClickAt=Date.now()+calibrationTiming.adaptacion_ms;
     activeValidation=null;
     progress.textContent=`${label} · Mira el punto y espera…`;
     setTimeout(()=>{
      if(stopped){modal.remove();resolve([]);return;}
      if(!validation){progress.textContent=`${label} · Listo: clics ${clicks}/5`;return;}
      // Do not include the eye movement toward a newly displayed target.
      activeValidation=[];progress.textContent=`${label} · Midiendo: sigue mirando el punto`;
      setTimeout(()=>{
       if(stopped){modal.remove();resolve([]);return;}
       const values=activeValidation||[];
       const error=values.length?values.reduce((s,v)=>s+Math.hypot(v.x-x*innerWidth,v.y-y*innerHeight),0)/values.length:Infinity;
       errors.push(error);
       const mean_x=values.length?values.reduce((s,v)=>s+v.x,0)/values.length:null,mean_y=values.length?values.reduce((s,v)=>s+v.y,0)/values.length:null;
       session.validacion_puntos.push({punto:index+1,x:x*innerWidth,y:y*innerHeight,muestras:values.length,error_px:Number.isFinite(error)?error:null,mean_x,mean_y,bias_x_px:mean_x===null?null:mean_x-x*innerWidth,bias_y_px:mean_y===null?null:mean_y-y*innerHeight});
       activeValidation=null;index++;
       if(index===pts.length){modal.remove();resolve(errors);}else place();
      },calibrationTiming.medicion_ms);
     },calibrationTiming.adaptacion_ms);
    };
    dot.addEventListener('click',()=>{
     if(validation||stopped||Date.now()<nextClickAt)return;
     nextClickAt=Date.now()+calibrationTiming.intervalo_clic_ms;
     const [x,y]=pts[index];webgazer.recordScreenPosition(x*innerWidth,y*innerHeight,'click');clicks++;
     if(clicks>=5){clicks=0;index++;if(index>=pts.length){modal.remove();resolve(errors);}else place();}
     else progress.textContent=`Punto ${index+1} de ${pts.length} · clics ${clicks}/5 · Clics pausados (mínimo 0,4 s)`;
    });
    place();
   });
  }
  async function calibrate(){
   if(calibrating||stopped||session.intentos>=3)return;
   calibrating=true;trackingActive=false;segment++;closeVisit();smoothed=[];session.intentos++;
   const activeRun=window.IHCEvaluation?.activeRun;if(activeRun)activeRun.interruptions.push({reason:'eye_calibration',t:clock()});
   try{
      await window.IHCEvaluation?.recorder?.pauseForCalibration();if(stopped)return;viewportAlert('');
      window.IHCEvaluation?.protocol?.pause('calibracion');
     const calibrationViewport={width:innerWidth,height:innerHeight,dpr:devicePixelRatio,scale:window.visualViewport?.scale||1};
    // The fixed camera preview overlaps the lower-right target. Hide only the
    // preview during both point runs; the camera and predictions remain active.
    setStatus('Calibrando…');webgazer.removeMouseEventListeners();webgazer.showVideoPreview(false);
    await pointRun(false);if(stopped)return;
    const errors=await pointRun(true);if(stopped)return;
    calibrationErrors=errors;const mean=errors.length?errors.reduce((a,b)=>a+b,0)/errors.length:Infinity;
    session.error_calibracion_px=Number.isFinite(mean)?mean:null;
      event('eyetrack_calibrated',{error_px:session.error_calibracion_px,intento:session.intentos,viewport:calibrationViewport,errores_por_punto:errors.map(e=>Number.isFinite(e)?e:null),puntos:session.validacion_puntos,tiempos:{...calibrationTiming}});
     session.criterio_calibracion=core.calibrationAssessment(mean,{width:innerWidth,height:innerHeight});
     if(session.criterio_calibracion.low_quality){session.calidad='baja';webgazer.showVideoPreview(false);const again=await qualityPrompt();if(stopped)return;if(again&&session.intentos<3){calibrating=false;return calibrate();}}else session.calidad='alta';
      session.calibrated_viewport=calibrationViewport;
      session.viewport={innerWidth,innerHeight,devicePixelRatio};
      viewportWarning='';viewportAlert('');
     webgazer.showVideoPreview(debug&&!window.IHCEvaluation);session.inicio_tarea_t??=clock();prevT=clock();trackingActive=true;window.IHCEvaluation?.eyeState(true);setStatus(`Seguimiento activo · calidad ${session.calidad} · error ${Number.isFinite(mean)?Math.round(mean)+' px':'desconocido'}`);showDebug();
      if(debug&&!window.LienzoEvaluation&&!document.querySelector('.et-calibration-report')){const button=document.createElement('button');button.className='et-calibration-report';button.textContent='Ver calibración por punto';button.onclick=showCalibrationReport;document.querySelector('.et-debug').append(button);}
     if(!persistenceStarted){timers.add(setInterval(persist,10000));persistenceStarted=true;}
     await window.IHCEvaluation?.recorder?.calibrated();
   }finally{calibrating=false;window.IHCEvaluation?.protocol?.pause('calibracion',false);}
  }
  function calibrationDetails(){
   const names=['Centro','Superior izquierda','Superior derecha','Inferior izquierda','Inferior derecha'];
   const rows=(session.validacion_puntos||[]).map(p=>`<li>${names[p.punto-1]}: <strong>${p.error_px===null?'sin predicciones':Math.round(p.error_px)+' px'}</strong> (${p.muestras} muestras)</li>`).join('');
   return `<h2>Error por punto</h2><ul class="et-point-errors">${rows}</ul><p>Menor error es mejor. Si un punto no tiene predicciones, revisa la iluminación y la posición de la cámara. El umbral es orientativo: no garantiza precisión en elementos pequeños.</p>`;
  }
  function showCalibrationReport(){const modal=overlay(`<section class="et-card"><h1>Resultado de calibración</h1>${calibrationDetails()}<div class="et-actions"><button>Cerrar</button></div></section>`);modal.querySelector('button').onclick=()=>modal.remove();}
   function qualityPrompt(){return new Promise(resolve=>{const modal=overlay(`<section class="et-card"><h1>La calibración no fue buena</h1><p>Error medio: ${Number.isFinite(session.error_calibracion_px)?Math.round(session.error_calibracion_px)+' px':'sin predicciones'}; umbral orientativo ${Math.round(session.criterio_calibracion.threshold_px)} px (5 % de la diagonal, máximo 100 px). No permite afirmar qué casilla o línea de texto miraste. Ajusta iluminación y cámara y mantén la cabeza estable. Puedes recalibrar (máximo 3 intentos) o continuar explícitamente con calidad baja.</p>${calibrationDetails()}<div class="et-actions"><button data-action="again" ${session.intentos>=3?'disabled':''}>Recalibrar</button><button class="secondary" data-action="continue">Continuar</button></div></section>`);modal.onclick=e=>{if(e.target.dataset.action){if(e.target.dataset.action==='again')session.calidad='baja';modal.remove();resolve(e.target.dataset.action==='again'&&session.intentos<3);}};});}
  async function recalibrate(){const guard=document.querySelector('#recording-recalibration #recording-recalibrate:not(:disabled)');if(guard){guard.click();return false;}if(!webgazer||stopped||calibrating)return false;if(session.intentos>=3){setStatus('Se alcanzó el máximo de 3 calibraciones.');return false;}try{await calibrate();return !calibrationState().needs_recalibration&&!stopped;}catch(err){stop();unavailable(err);return false;}}
    function stop(){if(stopped)return;stopped=true;trackingActive=false;session.fin_t=clock();closeVisit();const current=stream||videoElement()?.srcObject;current?.getTracks?.().forEach(t=>t.stop());try{webgazer?.removeMouseEventListeners();webgazer?.end();}catch{}document.getElementById(videoId)?.remove();videoElement()?.remove();for(const timer of timers)clearInterval(timer);timers.clear();lifecycle.abort();resizeObserver?.disconnect();rectObserver.disconnect();document.querySelectorAll('.et-cal,.et-overlay,.et-aoi-box,.et-heat').forEach(el=>el.remove());event('eyetrack_stopped');window.IHCEvaluation?.eyeState(false);setStatus('Seguimiento detenido · cámara apagada');if(session.intentos||window.__gazeLog.length)persist();}
  listen(window,'beforeunload',stop);listen(window,'pagehide',stop);listen(document,'keydown',e=>{if(e.ctrlKey&&e.shiftKey&&e.key.toLowerCase()==='k'){e.preventDefault();recalibrate();}});listen(document,'visibilitychange',()=>{if(document.visibilityState!=='visible'){segment++;smoothed=[];closeVisit();}});listen(window,'blur',()=>{segment++;smoothed=[];closeVisit();});
 consent();
})();
