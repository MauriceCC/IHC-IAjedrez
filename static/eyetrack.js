(function(){
 'use strict';
 const params=new URLSearchParams(location.search),pid=params.get('pid')||'anon',debug=params.get('debug')==='1',showAOI=debug&&params.get('aoi')==='1',heatmapEnabled=debug&&params.get('heatmap')==='1';
 const core=window.EyeTrackCore,startedAt=Date.now(),margin=Number(params.get('aoiMargin'))||24,videoId='webgazerVideoContainer';
 const session={inicio_t:startedAt,inicio_tarea_t:null,viewport:{innerWidth,innerHeight,devicePixelRatio},userAgent:navigator.userAgent,calidad:'alta',error_calibracion_px:null,intentos:0};
 window.__gazeT0=startedAt;window.__gazeLog=[];window.__gazeQuality=[];
 let webgazer=null,stream=null,stopped=false,trackingActive=false,calibrating=false,lastSample=0,lastAoi='otro',lastVisit=0,prevT=startedAt,smoothed=[],rects={},face=false,calibrationErrors=[],activeValidation=null,heatmap=null,persistenceStarted=false,status='Disponible';
 const timers=new Set(),sessionEvents=[];
 const visitor=core.makeVisitTracker(150),aoiElements=[...document.querySelectorAll('[data-aoi]')];
 const style=document.createElement('style');style.textContent='.et-overlay{position:fixed;inset:0;z-index:100000;background:#10233beF;color:white;display:grid;place-items:center;font:16px system-ui}.et-card{width:min(760px,92vw);max-height:92vh;overflow:auto;background:#fff;color:#1c2c42;border-radius:18px;padding:28px;box-shadow:0 20px 80px #0008}.et-card h1{margin-top:0}.et-card p{line-height:1.6}.et-actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:20px}.et-actions button,.et-button{border:0;border-radius:9px;padding:11px 16px;background:#1d62d8;color:#fff;font-weight:700;cursor:pointer}.et-actions button.secondary{background:#e8eef7;color:#243c5b}.et-cal{position:fixed;inset:0;z-index:100001;background:#101722;color:white;display:grid;place-items:center;cursor:crosshair}.et-dot{position:absolute;width:22px;height:22px;border-radius:50%;background:#ed4848;border:4px solid white;box-shadow:0 0 0 3px #ed4848}.et-instructions{position:fixed;top:12px;left:50%;transform:translateX(-50%);padding:12px 18px;border-radius:10px;background:#172a43;color:white;z-index:2;text-align:center;cursor:default}.et-video-preview{position:fixed;right:18px;bottom:18px;width:180px;height:135px;z-index:100002;border:2px solid white;background:#111}.et-debug{position:fixed;right:8px;top:8px;z-index:99999;background:#fff;color:#182f51;border:1px solid #789;padding:10px;display:grid;gap:5px;font:12px system-ui}.et-debug button{padding:5px}.et-aoi-box{position:fixed;z-index:99998;pointer-events:none;border:2px solid #d23;background:#f003}.et-aoi-box::after{content:attr(data-label);background:#d23;color:white}.et-heat{position:fixed;inset:0;z-index:99997;pointer-events:none}';document.head.append(style);
  function event(name,fields={}){const e={event:name,...fields,t:fields.t??Date.now(),timestamp:new Date(fields.t??Date.now()).toISOString()};sessionEvents.push(e);if(window.__ghostLog?.events){window.__ghostLog.events.push(e);try{localStorage.setItem(`iajedrez:ghostLog:${new URLSearchParams(location.search).get('game')||'entrevista'}`,JSON.stringify(window.__ghostLog.events));}catch{}}return e;}
 function updateRects(){for(const el of aoiElements){const r=el.getBoundingClientRect();rects[el.dataset.aoi]={left:r.left,top:r.top,right:r.right,bottom:r.bottom};}if(showAOI)drawAOIs();}
 function drawAOIs(){document.querySelectorAll('.et-aoi-box').forEach(e=>e.remove());for(const [name,r] of Object.entries(rects)){const box=document.createElement('div');box.className='et-aoi-box';box.dataset.label=name;Object.assign(box.style,{left:`${r.left}px`,top:`${r.top}px`,width:`${r.right-r.left}px`,height:`${r.bottom-r.top}px`});document.body.append(box);}}
  updateRects();if('ResizeObserver'in window){const ro=new ResizeObserver(updateRects);aoiElements.forEach(e=>ro.observe(e));}window.addEventListener('resize',updateRects);window.addEventListener('scroll',updateRects,true);const rectObserver=new MutationObserver(updateRects);for(const id of ['results','tree']){const el=document.getElementById(id);if(el)rectObserver.observe(el,{childList:true,subtree:true,attributes:true});}
 function overlay(content,className='et-overlay'){const el=document.createElement('div');el.className=className;el.innerHTML=content;document.body.append(el);return el;}
  function setStatus(value){status=value;document.getElementById('et-state')?.replaceChildren(value);}
  function unavailable(err){const reason=err?.message||err?.name||String(err),messages={NotAllowedError:'Permiso de cámara denegado. Permite la cámara en el navegador y recarga la página.',NotFoundError:'No se encontró una cámara. Conecta una y recarga la página.',NotReadableError:'No se pudo abrir la cámara. Cierra otras aplicaciones que la utilicen y recarga la página.'};event('eyetrack_unavailable',{motivo:reason});setStatus('Seguimiento no disponible');showDebug();const modal=overlay('<section class="et-card"><h1>No se pudo iniciar el seguimiento</h1><p></p><div class="et-actions"><button>Continuar sin cámara</button></div></section>');modal.querySelector('p').textContent=messages[err?.name]||`No se pudo iniciar WebGazer (${reason}). Usa localhost o HTTPS y comprueba los recursos locales y los permisos de cámara.`;modal.querySelector('button').onclick=()=>modal.remove();}
  function showDebug(){if(document.querySelector('.et-debug'))return;const panel=document.createElement('div');panel.className='et-debug';panel.innerHTML='<strong>Eye tracking</strong><span id="et-state"></span>'+(debug?'<button data-action="json">Descargar sesión (JSON)</button><button data-action="csv">Descargar mirada (CSV)</button>':'')+'<button data-action="stop">Detener cámara / seguimiento</button>';panel.querySelector('#et-state').textContent=status;panel.onclick=e=>{if(e.target.dataset.action==='json')download(JSON.stringify(exportSession(),null,2),`estudio_${safe(pid)}_${new Date().toISOString().slice(0,10)}.json`,'application/json');if(e.target.dataset.action==='csv')download('t,x,y,aoi,rostro\n'+window.__gazeLog.map(x=>[x.t,x.x,x.y,x.aoi,x.rostro].join(',')).join('\n'),`mirada_${safe(pid)}.csv`,'text/csv');if(e.target.dataset.action==='stop')stop();};document.body.append(panel);}
 function safe(s){return String(s).replace(/[^a-z0-9_-]/gi,'_');}function download(data,name,type){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1500);}
  function exportSession(){const events=[...new Set([...(window.__ghostLog?.events||[]),...sessionEvents])].filter(e=>(e.t??Date.parse(e.timestamp))>=startedAt).sort((a,b)=>(a.t??Date.parse(a.timestamp))-(b.t??Date.parse(b.timestamp)));return {pid,version:1,sesion:{...session,fin_t:Date.now()},calibracion:{error_calibracion_px:session.error_calibracion_px,intentos:session.intentos,viewport:session.viewport,userAgent:session.userAgent},eventos:events.slice(),gaze:window.__gazeLog.slice(),metricas:core.computeMetrics(events,window.__gazeLog,session,session.inicio_tarea_t||startedAt)};}
 window.__studyExport=exportSession;
 function persist(){const key=`iajedrez:gaze:${safe(pid)}:${startedAt}`;try{if(window.__gazeLog.length>40000)window.__gazeLog.splice(0,window.__gazeLog.length-40000);localStorage.setItem(key,JSON.stringify({session,gaze:window.__gazeLog,quality:window.__gazeQuality}));if(localStorage.getItem(key).length>4_500_000){document.getElementById('et-state')?.replaceChildren('Almacenamiento casi lleno; exporta la sesión.');}}catch{document.getElementById('et-state')?.replaceChildren('Cuota localStorage alcanzada; exporta la sesión.');}}
 function quality(){const now=Date.now();if(now-prevT>=5000){const start=prevT,group=window.__gazeLog.filter(s=>s.t>=start&&s.t<now),p=group.length?group.filter(s=>s.rostro).length/group.length*100:0;window.__gazeQuality.push({inicio:start,muestras:group.length,porcentaje_rostro:p,no_fiable:group.length>0&&p<70});prevT=now;}}
 function onPrediction(data){face=!!(data&&Number.isFinite(data.x)&&Number.isFinite(data.y));if(activeValidation&&face)activeValidation.push({x:data.x,y:data.y});if(!trackingActive||stopped||document.visibilityState!=='visible'||!document.hasFocus())return;const now=Date.now();if(now-lastSample<50)return;lastSample=now;if(!face){window.__gazeLog.push({t:now,x:null,y:null,aoi:null,rostro:false});visitor.update(null,now);quality();return;}if(data.x<0||data.y<0||data.x>innerWidth||data.y>innerHeight)return;const sm=core.smooth(smoothed,data);smoothed=sm.samples;const aoi=core.classifyPoint(sm.point,rects,margin);const row={t:now,x:sm.point.x,y:sm.point.y,aoi,rostro:true};window.__gazeLog.push(row);const visits=visitor.update(aoi,now);for(const v of visits)event(v.event,{aoi:v.aoi,t:v.t,...(v.duracion_ms===undefined?{}:{duracion_ms:v.duracion_ms})});lastAoi=aoi;quality();}
 function closeVisit(){const e=visitor.flush(Date.now());if(e)event(e.event,{aoi:e.aoi,t:e.t,duracion_ms:e.duracion_ms});}
  function consent(){const modal=overlay('<section class="et-card"><h1>Participación con seguimiento de mirada</h1><p>Se medirá únicamente hacia qué zonas grandes de la pantalla miras mientras usas la interfaz. <strong>No se guarda ni se envía video ni imágenes</strong>: el procesamiento se realiza en este navegador y los datos de mirada quedan en este equipo. Puedes detener el seguimiento cuando quieras.</p><div class="et-actions"><button data-choice="yes">Acepto y continuar</button><button class="secondary" data-choice="no">No participar con la cámara</button></div></section>');modal.onclick=async e=>{if(!e.target.dataset.choice)return;const accept=e.target.dataset.choice==='yes';event('eyetrack_consent',{acepta:accept});modal.remove();if(!accept){setStatus('Sin consentimiento: cámara desactivada');showDebug();return;}try{setStatus('Iniciando cámara…');await startCamera();if(!stopped)await calibrate();}catch(err){stop();unavailable(err);}};}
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
   const pts=points(validation),modal=overlay('<div class="et-instructions">'+(validation?'Validación: mira cada punto durante 2 segundos, sin hacer clic.':'Calibración: mira cada punto y haz clic 5 veces sobre él. Luz de frente, cabeza centrada y con poco movimiento.')+'<br><span id="et-progress"></span></div><div class="et-dot"></div>','et-cal');
   const dot=modal.querySelector('.et-dot'),progress=modal.querySelector('#et-progress'),instructions=modal.querySelector('.et-instructions');
   let index=0,clicks=0,errors=[];
   return new Promise(resolve=>{
    const place=()=>{
     const [x,y]=pts[index];
     dot.style.left=`${x*100}%`;dot.style.top=`${y*100}%`;dot.style.transform='translate(-50%,-50%)';
     // Put instructions at the opposite edge so they cannot cover top targets.
     instructions.style.top=y<.35?'auto':'12px';instructions.style.bottom=y<.35?'12px':'auto';
     progress.textContent=`Punto ${index+1} de ${pts.length}${validation?'':' · clics '+clicks+'/5'}`;
     if(validation){activeValidation=[];setTimeout(()=>{
      if(stopped){modal.remove();resolve([]);return;}
      const values=activeValidation||[];
      errors.push(values.length?values.reduce((s,v)=>s+Math.hypot(v.x-x*innerWidth,v.y-y*innerHeight),0)/values.length:Infinity);
      activeValidation=null;index++;
      if(index===pts.length){modal.remove();resolve(errors);}else place();
     },2000);}
    };
    dot.addEventListener('click',()=>{
     if(validation||stopped)return;
     const [x,y]=pts[index];webgazer.recordScreenPosition(x*innerWidth,y*innerHeight,'click');clicks++;
     if(clicks>=5){clicks=0;index++;if(index>=pts.length){modal.remove();resolve(errors);}else place();}
     else progress.textContent=`Punto ${index+1} de ${pts.length} · clics ${clicks}/5`;
    });
    place();
   });
  }
  async function calibrate(){
   if(calibrating||stopped||session.intentos>=3)return;
   calibrating=true;trackingActive=false;closeVisit();smoothed=[];session.intentos++;
   try{
    // The fixed camera preview overlaps the lower-right target. Hide only the
    // preview during both point runs; the camera and predictions remain active.
    setStatus('Calibrando…');webgazer.removeMouseEventListeners();webgazer.showVideoPreview(false);
    await pointRun(false);if(stopped)return;
    const errors=await pointRun(true);if(stopped)return;
    calibrationErrors=errors;const mean=errors.length?errors.reduce((a,b)=>a+b,0)/errors.length:Infinity;
    session.error_calibracion_px=Number.isFinite(mean)?mean:null;
    event('eyetrack_calibrated',{error_px:session.error_calibracion_px,intento:session.intentos,errores_por_punto:errors});
    if(mean>Math.hypot(innerWidth,innerHeight)*.15){session.calidad='baja';webgazer.showVideoPreview(false);const again=await qualityPrompt();if(stopped)return;if(again&&session.intentos<3){calibrating=false;return calibrate();}}else session.calidad='alta';
    webgazer.showVideoPreview(debug);session.inicio_tarea_t??=Date.now();prevT=Date.now();trackingActive=true;setStatus(`Seguimiento activo · calidad ${session.calidad}`);showDebug();
    if(heatmapEnabled&&!heatmap){initHeatmap();timers.add(setInterval(drawHeatmap,2000));}
    if(!persistenceStarted){timers.add(setInterval(persist,10000));persistenceStarted=true;}
   }finally{calibrating=false;}
  }
 function qualityPrompt(){return new Promise(resolve=>{const modal=overlay(`<section class="et-card"><h1>La calibración no fue buena</h1><p>Error medio: ${Number.isFinite(session.error_calibracion_px)?Math.round(session.error_calibracion_px)+' px':'sin predicciones'}; umbral ${Math.round(Math.hypot(innerWidth,innerHeight)*.15)} px. Puedes recalibrar (máximo 3 intentos) o continuar con calidad baja.</p><div class="et-actions"><button data-action="again" ${session.intentos>=3?'disabled':''}>Recalibrar</button><button class="secondary" data-action="continue">Continuar</button></div></section>`);modal.onclick=e=>{if(e.target.dataset.action){if(e.target.dataset.action==='again')session.calidad='baja';modal.remove();resolve(e.target.dataset.action==='again'&&session.intentos<3);}};});}
  async function recalibrate(){if(!webgazer||stopped||calibrating)return;if(session.intentos>=3){setStatus('Se alcanzó el máximo de 3 calibraciones.');return;}try{await calibrate();}catch(err){stop();unavailable(err);}}
  function stop(){if(stopped)return;stopped=true;trackingActive=false;closeVisit();const current=stream||videoElement()?.srcObject;current?.getTracks?.().forEach(t=>t.stop());try{webgazer?.removeMouseEventListeners();webgazer?.end();}catch{}document.getElementById(videoId)?.remove();videoElement()?.remove();for(const timer of timers)clearInterval(timer);timers.clear();document.querySelectorAll('.et-cal,.et-overlay').forEach(el=>el.remove());event('eyetrack_stopped');setStatus('Seguimiento detenido · cámara apagada');if(session.intentos||window.__gazeLog.length)persist();}
 window.addEventListener('beforeunload',stop);window.addEventListener('pagehide',stop);document.addEventListener('keydown',e=>{if(e.ctrlKey&&e.shiftKey&&e.key.toLowerCase()==='k'&&params.get('eyetrack')==='1'){e.preventDefault();recalibrate();}if(e.key.toLowerCase()==='h'&&heatmap){heatmap.hidden=!heatmap.hidden;}});document.addEventListener('visibilitychange',()=>{if(document.visibilityState!=='visible')closeVisit();});window.addEventListener('blur',closeVisit);
 function initHeatmap(){heatmap=document.createElement('canvas');heatmap.className='et-heat';heatmap.width=innerWidth;heatmap.height=innerHeight;heatmap.hidden=false;document.body.append(heatmap);drawHeatmap();}
 function drawHeatmap(){if(!heatmap)return;if(heatmap.width!==innerWidth||heatmap.height!==innerHeight){heatmap.width=innerWidth;heatmap.height=innerHeight;}const ctx=heatmap.getContext('2d'),quality=core.qualityWindows(window.__gazeLog,5000,startedAt),unreliable=new Set(quality.filter(w=>w.no_fiable).map(w=>w.inicio));ctx.clearRect(0,0,heatmap.width,heatmap.height);for(const s of window.__gazeLog.slice(-20000)){if(!s.rostro||unreliable.has(startedAt+Math.floor((s.t-startedAt)/5000)*5000))continue;ctx.beginPath();ctx.arc(s.x,s.y,30,0,Math.PI*2);ctx.fillStyle='rgba(255,30,0,.025)';ctx.fill();}}
 consent();
})();
