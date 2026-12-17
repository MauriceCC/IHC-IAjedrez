(function(root){
 'use strict';
 const E=root.IHCEvaluation,C=root.UsabilityProtocolCore;
 if(!E||!root.IAjedrezLienzo)return;
 const tasks=[
  {id:'tarea1',nombre:'Encontrar la pieza perdida',enunciado:'Consulta qué ocurrió con tu caballo y encuentra el desenlace.',hitos:[]},
  {id:'tarea2',nombre:'Reconstruir el error',enunciado:'Revisa las jugadas anteriores y explica qué provocó la pérdida.',hitos:[]},
  {id:'tarea3',nombre:'Comparar alternativas',enunciado:'Busca dos alternativas y explica qué mejora una de ellas.',hitos:[]},
  {id:'tarea4',nombre:'Explorar otro error',enunciado:'Encuentra otro error y pide su explicación.',hitos:[]},
  {id:'tarea5',nombre:'Navegar por el análisis',enunciado:'Vuelve a una explicación anterior usando el índice y navega por su tablero.',hitos:[]},
 ];
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 let selected=tasks[0].id,message='',working=false,storageError='';
 const panel=document.createElement('dialog');panel.id='lienzo-moderator';panel.dataset.evaluationUi='';
 const style=document.createElement('style');style.textContent='#lienzo-moderator{margin:auto;max-width:760px;width:92vw;max-height:85vh;overflow:auto;border:1px solid #abc;border-radius:14px;padding:22px;color:#1c2c42;background:white;font:14px/1.5 system-ui}#lienzo-moderator::backdrop{background:#10233b99}#lienzo-moderator button,#lienzo-moderator input,#lienzo-moderator select{padding:7px;margin:4px}#lienzo-moderator label{display:block}#lienzo-moderator table{width:100%;border-collapse:collapse}#lienzo-moderator td{border-bottom:1px solid #ddd;padding:6px}';
 document.head.append(style);document.body.append(panel);
 function save(){
  try{
   E.refreshCapture();const result=E.save();
   storageError=result?.ok===false?(result.error||'No se pudo respaldar la sesión.'):E.persistenceError||'';
   return {ok:!storageError,error:storageError};
  }catch(error){storageError=error.message||'No se pudo respaldar la sesión.';return {ok:false,error:storageError};}
 }
 function storedSessions(){
  try{const result=root.EvaluationStore.loadAll();return {sessions:result.sessions,error:result.errors?.length?'Hay sesiones guardadas que no se pudieron leer. Exporta la sesión actual antes de cerrar.':''};}
  catch(error){return {sessions:[],error:'No se pudo leer el almacenamiento local: '+(error.message||String(error))};}
 }
 function sessions(stored=storedSessions().sessions){
  const byId=new Map(stored.filter(s=>s.usability?.interface==='lienzo').map(s=>[s.id,s]));
  if(E.session.usability?.interface==='lienzo')byId.set(E.session.id,E.session);
  return [...byId.values()];
 }
 function nextPid(stored){const nums=sessions(stored).map(s=>Number(/^P(\d+)$/.exec(s.pid)?.[1]||0));return 'P'+String(Math.max(0,...nums)+1).padStart(2,'0');}
 function hasVideo(session){return session.recording?.chunk_count>0&&!['iniciando','grabando','pausada_calibracion','deteniendo'].includes(session.recording.status);}
 function videoButtons(session){return [['original','Vídeo original'],['gaze','Punto de mirada'],['heat','Vídeo con calor'],['combined','Mirada + calor']].map(([mode,label])=>`<button data-video="${esc(session.id)}" data-mode="${mode}" ${working||!hasVideo(session)?'disabled':''}>${label}</button>`).join('');}
 function render(){
  const data=E.session.usability,run=E.protocol?.activeRun,pending=E.protocol?.pending;
  const stored=storedSessions(),available=sessions(stored.sessions);
  const missingBackup=data&&!stored.sessions.some(s=>s.id===E.session.id);
  const warning=storageError||E.persistenceError||stored.error||(missingBackup?'La sesión actual solo está disponible en memoria: no se encontró una copia guardada.':'');
  panel.innerHTML=`<h2>Moderador · lienzo</h2><p>Solo para preparar o revisar la prueba. Cierra este panel antes de entregar el equipo.</p><p role="status">${esc(message)}</p>
   ${warning?`<p role="alert"><strong>Problema de almacenamiento:</strong> ${esc(warning)} Exporta el JSON antes de recargar, cerrar o cambiar de participante.</p>`:''}
   ${!data||E.session.status==='finalizada'?`<form id="lm-new"><h3>Nuevo participante</h3><label>Código <input name="pid" value="${esc(nextPid(stored.sessions))}" maxlength="16" pattern="[A-Za-z0-9_\\-]{1,16}" required data-sensitive></label><label>Edad (opcional) <input name="edad" type="number" min="1" max="120" data-sensitive></label><label>Elo aproximado (opcional) <input name="elo" type="number" min="0" max="4000" data-sensitive></label><p>Inicia un lienzo vacío sin borrar las evaluaciones anteriores. Antes de cambiar de participante, exporta los resultados que necesites.</p><button ${working?'disabled':''}>Registrar participante</button></form>`:''}
   ${data?`<h3>${esc(E.session.pid)} · ${esc(E.session.status)}</h3><p>Seleccionada: ${esc(tasks.find(t=>t.id===selected)?.nombre)}. ${run?'Tarea en curso':pending?'Tiempo detenido; falta calificar':'Sin tarea en curso'}. ${E.protocol?.paused?'Pausa manual activa.':''}</p><ol>${tasks.map(t=>`<li>${esc(t.enunciado)} — ${esc(data.runs.findLast(r=>r.task_id===t.id)?.resultado||'pendiente')}</li>`).join('')}</ol>`:''}
   <p>Mirada: ${E.session.methods.eye?'activada':'desactivada'}${root.EyeTracking?.calibrationState?.needs_recalibration?' · requiere calibración':''}. ${esc(root.LienzoEvaluation?.gazeWarning||'')}</p>
    <p>Vídeo de la interfaz: ${esc(E.session.recording?.status||(E.recorder?.isPreparing?'esperando permiso':'no solicitado'))}. ${esc(E.session.recording?.storage_error||'')}</p>
    <div><button data-action="eye" ${E.session.status!=='activa'||!data?'disabled':''}>Consentimiento / calibrar mirada</button><button data-action="record" ${working||!data||E.session.status!=='activa'||run||pending||E.recorder?.isRecording?'disabled':''}>Autorizar grabación de la interfaz</button><button data-action="stop-eye">Detener cámara</button><button data-action="finish" ${working||!data||E.session.status!=='activa'?'disabled':''}>Finalizar sesión</button><button data-action="export" ${working||!data?'disabled':''}>Exportar sesión JSON</button></div>
    ${data&&E.session.status==='finalizada'?`<p><button data-review="${esc(E.session.id)}" ${working?'disabled':''}>Ver mapa / recorrido de puntos de esta sesión</button></p>`:''}
    ${data&&E.session.status==='finalizada'?`<h3>Vídeo de esta sesión</h3><div>${videoButtons(E.session)}</div><p>${working?'Terminando de guardar los fragmentos del vídeo…':hasVideo(E.session)?'Elige una vista; puedes cambiar las capas dentro del reproductor.':'Esta sesión no tiene vídeo grabado. La grabación debe autorizarse antes de las tareas; no se puede reconstruir el vídeo a partir del mapa.'}</p>`:''}
   <details><summary>Atajos del moderador</summary><p>Todos con <strong>Ctrl + Alt</strong>: 1–5 selecciona tarea; S inicia y cierra el panel; E detiene el tiempo; L lograda; H lograda con ayuda; N no lograda; A abandonada; Y registra ayuda; P pausa/reanuda; U abre/cierra este panel. <strong>Mayús + Supr</strong> reinicia el lienzo (pide confirmación).</p><p>Primero detén con E y después califica. Los atajos no muestran avisos en la pantalla del participante. No se inicia la siguiente tarea automáticamente.</p></details>
    <h3>Participantes y resultados disponibles</h3>${available.length?`<table>${available.map(s=>`<tr><td>${esc(s.pid)}${s.id===E.session.id?' · sesión actual':''}</td><td>${esc(new Date(s.inicio_t).toLocaleString())}</td><td>${esc(s.status)}</td><td><button data-review="${esc(s.id)}" ${working||data&&E.session.status==='activa'||s.status!=='finalizada'?'disabled':''}>Mapa / recorrido de puntos</button><button data-video="${esc(s.id)}" data-mode="combined" ${working||data&&E.session.status==='activa'||s.status!=='finalizada'||!hasVideo(s)?'disabled':''}>Ver vídeo y capas</button></td></tr>`).join('')}</table>`:'<p>No hay sesiones disponibles todavía.</p>'}
   <p>Los mapas se revisan al finalizar la sesión. Las coordenadas se agrupan por vista para no mezclar posiciones de distintos niveles de zoom.</p><button data-action="close">Cerrar panel</button>`;
 }
 function closePanel(){if(panel.open)panel.close();E.protocol?.pause('evaluador',false);save();}
 function openPanel(){message=message||'';E.protocol?.pause('evaluador',true);render();if(!panel.open)panel.showModal();}
 function fail(error){message=error.message||String(error);E.record('moderador_error',{message});if(panel.open)render();}
 async function begin(form){
  if(working)return;working=true;
  try{
   const f=new FormData(form),pid=String(f.get('pid')).trim();
   if(!/^[A-Za-z0-9_-]{1,16}$/.test(pid))throw Error('Código inválido.');
   if(!root.IAjedrezLienzo.ready())throw Error('Espera a que termine la respuesta.');
   if(E.session.usability&&E.session.status!=='finalizada')throw Error('Finaliza la sesión anterior.');
   if(sessions().some(s=>s.pid===pid)&&!confirm('Este código ya existe. ¿Crear otra sesión sin sobrescribir la anterior?'))return;
   await E.newParticipant(pid);root.IAjedrezLienzo.reset();
   selected=tasks[0].id;
   E.session.usability={version:1,interface:'lienzo',automatic:false,participant:{pid,edad:f.get('edad')?Number(f.get('edad')):null,elo_aproximado:f.get('elo')?Number(f.get('elo')):null},tasks:tasks.map(t=>({...t})),runs:[]};
   E.protocol=C.create({data:E.session.usability,tasks,now:E.now,emit:E.record,context:()=>root.IAjedrezViewState()});
   E.protocol.pause('evaluador',true);E.session.methods.fitts=true;
   E.record('protocolo_participante',{interface:'lienzo',pid});save();message='Participante listo. Activa la mirada si corresponde; después cierra el panel e inicia con Ctrl+Alt+S.';
  }finally{working=false;render();}
 }
 function start(){
  if(!E.protocol||E.session.status!=='activa')throw Error('Registra un participante activo.');
   if(!root.IAjedrezLienzo.ready()||document.querySelector('.et-overlay,.et-cal,.et-calibration-report,#recording-consent,#recording-recalibration')||E.recorder?.isPreparing)throw Error('Completa la respuesta, el consentimiento o la calibración. Autoriza o rechaza la grabación antes de iniciar.');
  if(E.session.methods.eye&&root.EyeTracking?.calibrationState?.needs_recalibration)throw Error('Recalibra la mirada antes de iniciar.');
  if(E.protocol.activeRun||E.protocol.pending)throw Error('Detén y califica el intento anterior.');
  closePanel();E.protocol.pause('manual',false);E.protocol.start(selected);save();
 }
 function stop(){if(!E.protocol?.activeRun)throw Error('No hay una tarea en curso.');E.protocol.stop();save();}
 function result(value){
  if(!E.protocol?.pending||E.protocol.activeRun)throw Error('Primero detén el tiempo con Ctrl+Alt+E.');
  const run=E.protocol.pending;run.resultado_origen='moderador_manual';E.protocol.result(value);
  selected=tasks[Math.min(tasks.findIndex(t=>t.id===run.task_id)+1,tasks.length-1)].id;save();
 }
 function finish(){
  if(working)throw Error('Espera a que termine el guardado del vídeo.');
  if(!E.session.usability)throw Error('No hay participante.');
  if(E.protocol.activeRun||E.protocol.pending)throw Error('Detén y califica la tarea antes de finalizar.');
  if(!root.IAjedrezLienzo.ready())throw Error('Espera a que termine la respuesta.');
  const stopped=E.close({present:false});working=true;message='Finalizando sesión y guardando los últimos fragmentos del vídeo…';render();
  return Promise.resolve(stopped).then(()=>{working=false;const result=save();message=result.ok?'Sesión finalizada y guardada localmente. Puedes revisar el vídeo, el mapa y exportar los datos.':'Sesión finalizada en memoria, sin respaldo local confirmado. Puedes revisar los resultados; exporta el JSON y descarga el vídeo antes de salir.';render();},error=>{working=false;fail(error);throw error;});
 }
 async function prepareVideo(){
  if(!E.session.usability||E.session.status!=='activa')throw Error('Registra un participante activo.');
  if(E.protocol?.activeRun||E.protocol?.pending)throw Error('Detén y califica la tarea antes de preparar la grabación.');
  if(!E.recorder)throw Error('El grabador de pantalla no está disponible.');
  if(E.session.methods.eye&&root.EyeTracking?.calibrationState?.needs_recalibration)throw Error('Completa la calibración ocular antes de autorizar la grabación.');
  closePanel();E.recorder.request();await E.recorder.calibrated();
 }
 async function exportSession(){
  save();await E.gazeContext?.flush();const data=E.exportData();
  const frames={};for(const v of data.gaze_views?.views||[])frames[v.id]=await E.gazeContext.frame(v.id);
  const blob=new Blob([JSON.stringify({...data,snapshot_frames:frames},null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download=`evaluacion_lienzo_${E.session.pid}_${E.session.id}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);
 }
 panel.addEventListener('submit',event=>{event.preventDefault();begin(event.target).catch(fail);});
 panel.addEventListener('cancel',event=>{event.preventDefault();closePanel();});
 panel.addEventListener('click',async event=>{
  const button=event.target.closest('button');if(!button)return;
   try{
    if(button.dataset.video){
     if(working)throw Error('Espera a que termine el guardado del vídeo.');
     if(E.session.usability&&E.session.status==='activa')throw Error('Finaliza la sesión antes de reproducir el vídeo.');
     if(E.session.status==='activa')await E.close({present:false});
     const session=sessions().find(s=>s.id===button.dataset.video);if(!session)throw Error('Sesión no encontrada.');
     if(!hasVideo(session))throw Error('Esta sesión no tiene vídeo grabado. Autoriza la grabación antes de las tareas de una nueva sesión.');
     closePanel();await root.SessionReplay.open(session,{mode:button.dataset.mode||'combined',onClose:openPanel});return;
    }
    if(button.dataset.review){
     if(working)throw Error('Espera a que termine el guardado del vídeo.');
    if(E.session.usability&&E.session.status==='activa')throw Error('Finaliza la sesión antes de revisar mapas.');
    if(E.session.status==='activa')E.close({present:false});
    const session=sessions().find(s=>s.id===button.dataset.review);if(!session)throw Error('Sesión no encontrada.');
    closePanel();root.GazeHeatmap.open(session);return;
   }
   switch(button.dataset.action){
    case 'close':closePanel();break;
    case 'eye':closePanel();await E.setMethod('eye',true);if(root.EyeTracking?.calibrationState?.needs_recalibration)await root.EyeTracking.recalibrate();break;
    case 'record':await prepareVideo();break;
    case 'stop-eye':await E.setMethod('eye',false);message='Seguimiento detenido.';render();break;
    case 'finish':await finish();break;
    case 'export':await exportSession();break;
   }
  }catch(error){fail(error);}
 });
 const keys=new Set('12345uselh nayp'.replaceAll(' ',''));
 document.addEventListener('keydown',event=>{
  if(!event.ctrlKey||!event.altKey||event.shiftKey||event.metaKey)return;
  const key=event.key.toLowerCase();if(!keys.has(key))return;
  event.preventDefault();event.stopImmediatePropagation();if(event.repeat)return;
  try{
   if(key==='u'){panel.open?closePanel():openPanel();return;}
   if(!E.protocol||E.session.status!=='activa')throw Error('Registra un participante activo desde el panel.');
   if('12345'.includes(key)){if(E.protocol.activeRun||E.protocol.pending)throw Error('Termina y califica el intento anterior.');selected='tarea'+key;}
   else if(key==='s')start();else if(key==='e')stop();
   else if(key==='l')result('lograda');else if(key==='h')result('lograda_con_ayuda');
   else if(key==='n')result('no_lograda');else if(key==='a')result('abandonada');
   else if(key==='y'){E.protocol.help();save();}else if(key==='p'){E.protocol.pause('manual',!E.protocol.paused);save();}
   if(panel.open)render();
  }catch(error){fail(error);}
 },true);
 root.LienzoEvaluation={open:openPanel,start,stop,result,finish,tasks,get selected(){return selected;}};
})(window);
