(function(root){
 'use strict';
 const params=new URLSearchParams(location.search);
 if(params.get('evaluation')!=='1'&&params.get('eyetrack')!=='1')return;
 if(root.IHCEvaluation)return;
 const C=root.EvaluationCore,S=root.EvaluationStore,session=S.create(params.get('pid'));
  let perfStart=performance.now();const now=()=>session.inicio_t+performance.now()-perfStart;
 let activeRun=null,armed=null,finishOnClick=false,ended=false,backupTimer=null,persistenceError='',eyeLoading=null;
 const observers=new Set();
 const lastEnvironment=new Map();
 const notify=()=>observers.forEach(fn=>fn());
  function record(event,fields={}){const run=api.protocol?.activeRun||activeRun,row={event,t:now(),session_id:session.id,pid:session.pid,task_id:run?.task_id||null,run_id:run?.id||null,...fields};session.events.push(row);api.protocol?.observe(row);return row;}
  function save(){if(api.localCleared)return {ok:true};if(root.__studyExport)session.eye=root.__studyExport();session.pending_response=blockStart===null?null:{start_t:blockStart,sources:[...blocks.keys()]};const result=S.save(session);persistenceError=result.error||'';return result;}
 function tag(row){return {...row,session_id:session.id,pid:session.pid,task_id:activeRun?.task_id||null,run_id:activeRun?.id||null,method_id:activeRun?.method_id||null};}
 function conditionMatch(el,condition){if(!el||condition?.type!=='click'||!condition.selector)return false;try{return !!el.closest(condition.selector);}catch{return false;}}
 function activation(el,t){
  if(!session.methods.klm)return;
  if(!activeRun&&armed){const task=session.tasks.find(x=>x.id===armed.task_id);if(conditionMatch(el,task?.start))startTask(task.id,armed.method_id,t);}
  if(activeRun){const task=session.tasks.find(x=>x.id===activeRun.task_id);if(conditionMatch(el,task?.end))finishOnClick=true;}
 }
 const capture=new root.EvaluationCapture.Capture({pid:session.pid,now,onActivation:activation,onSelection:sample=>{
  if(activeRun&&sample.start_t!==null&&sample.start_t<activeRun.start_t){sample.quality='invalida';sample.reasons.push('movimiento_previo_al_inicio_tarea');}
  if(session.methods.fitts){session.fitts.push(tag(sample));notify();}
  },onPointer:p=>api.recorder?.capturePointer(p),onAction:action=>{
   api.recorder?.captureAction(action);
   if(api.protocol?.activeRun&&action.op==='B')record('clic',{elemento:action.element?.id||null});
   if(api.protocol?.activeRun&&action.op==='K')record('tecla',{categoria:action.category});
  if(!session.methods.klm)return;
  const row=tag(action);session.actions.push(row);if(activeRun&&!(action.op==='P'&&action.t-action.duration_ms<activeRun.start_t))activeRun.actions.push(row);
  if(action.op==='B'&&finishOnClick){finishOnClick=false;finishTask('completada',action.t);}
 },onChange:reason=>{const t=now();if(t-(lastEnvironment.get(reason)||0)<250)return;lastEnvironment.set(reason,t);record('environment_change',{reason});if(activeRun&&['resize','zoom','hidden','blur','scroll'].includes(reason))activeRun.interruptions.push({reason,t});}});
   function refreshCapture(){if(!ended&&(session.methods.fitts||session.methods.klm||api.recorder?.isRecording||api.protocol?.activeRun))capture.start();else capture.stop();}
 async function setMethod(method,enabled){
  if(ended)throw Error('La sesión ya finalizó. Recarga para iniciar otra.');
  if(!['eye','fitts','klm'].includes(method))throw Error('Método desconocido');
  if(method==='eye'){
   if(enabled&&activeRun)activeRun.interruptions.push({reason:'eye_activation',t:now()});
   if(enabled&&!root.EyeTracking){
    eyeLoading??=new Promise((resolve,reject)=>{
      const script=document.createElement('script');script.src='/static/eyetrack.js?v=evaluation-hub-1';script.onload=resolve;script.onerror=()=>reject(Error('No se pudo cargar eye tracking.'));document.body.append(script);
    });await eyeLoading;
   }
   if(root.EyeTracking){const ok=await root.EyeTracking.setEnabled(enabled);if(ok===false)throw Error('Termina la calibración antes de desactivar eye tracking.');}
  }
  if(method==='klm'&&!enabled&&activeRun)finishTask('interrumpida');
  if(method==='klm'&&enabled!==session.methods.klm){
   if(!enabled&&blockStart!==null){const t=now();session.actions.push(tag({op:'R',t,start_t:blockStart,duration_ms:Math.max(0,t-blockStart),source:'review_controls',partial:true}));blockStart=null;}
   if(enabled&&blocks.size)blockStart=now();
  }
  session.methods[method]=enabled;record('method_changed',{method,enabled});refreshCapture();save();notify();
 }
 function validateTask(task){
  if(typeof task.name!=='string'||!task.name.trim()||!Array.isArray(task.methods)||!task.methods.length)throw Error('La tarea necesita nombre y al menos un método.');
  if(task.id!==undefined&&(typeof task.id!=='string'||!/^[\w.-]+$/.test(task.id)))throw Error('ID de tarea inválido: usa letras, números, guiones o puntos.');
  for(const [kind,condition] of [['start',task.start],['end',task.end]]){if(!(kind==='end'?['manual','click','system_idle']:['manual','click']).includes(condition?.type))throw Error('Condición inválida');if(condition.type==='click'){if(!condition.selector)throw Error('Falta selector de condición');document.querySelector(condition.selector);}}
  const ids=new Set();for(const method of task.methods){method.id||=crypto.randomUUID();if(typeof method.id!=='string'||!/^[\w.-]+$/.test(method.id))throw Error('ID de método inválido');if(ids.has(method.id))throw Error('Métodos duplicados');ids.add(method.id);if(typeof method.name!=='string'||!method.name.trim())throw Error('Método sin nombre');method.sequence=C.parseSequence(Array.isArray(method.sequence)?method.sequence.join('+'):method.sequence);if(method.pointing!==undefined&&!Array.isArray(method.pointing))throw Error('Las geometrías P deben ser una lista JSON.');for(const goal of method.pointing||[])if(!Number.isFinite(C.fittsGeometry(goal.start,goal.rect).ID)||typeof goal.context!=='string')throw Error('Geometría P inválida o sin condiciones asociadas.');C.klmEstimate(method,task.times);}
 }
 function putTask(task){
  if(ended)throw Error('La sesión finalizada es de solo lectura.');
  const copy=JSON.parse(JSON.stringify(task));validateTask(copy);copy.id||=crypto.randomUUID();
  if(session.runs.some(r=>r.task_id===copy.id))throw Error('No se modifica una tarea ya evaluada: crea otra versión con un ID nuevo.');
  const index=session.tasks.findIndex(t=>t.id===copy.id);if(index<0)session.tasks.push(copy);else session.tasks[index]=copy;
  save();notify();return copy;
 }
 function setDeviceProfile(profile,confirmed){if(ended)throw Error('La sesión finalizada es de solo lectura.');if(activeRun)throw Error('Finaliza la tarea antes de cambiar las condiciones.');session.device_profile=String(profile).trim().slice(0,200);session.conditions_confirmed=!!confirmed&&!!session.device_profile;capture.environment('device_profile');record('device_conditions',{profile:session.device_profile,confirmed:session.conditions_confirmed});save();notify();}
 function armTask(task_id,method_id){if(ended)throw Error('La sesión finalizada es de solo lectura.');if(!session.methods.klm)throw Error('Activa KLM primero.');if(activeRun)throw Error('Finaliza la tarea actual.');const task=session.tasks.find(t=>t.id===task_id);if(!task?.methods.some(m=>m.id===method_id))throw Error('Tarea o método inválido');armed={task_id,method_id};notify();}
  function startTask(task_id=armed?.task_id,method_id=armed?.method_id,t=now()){
   if(api.protocol?.activeRun)throw Error('Finaliza primero la tarea del protocolo de usabilidad.');
  if(ended||!session.methods.klm||activeRun)throw Error('No se puede iniciar una tarea ahora.');
  const task=session.tasks.find(x=>x.id===task_id),method=task?.methods.find(m=>m.id===method_id);if(!method)throw Error('Selecciona una tarea y un método.');
  if(blockStart!==null){session.actions.push(tag({op:'R',t,start_t:blockStart,duration_ms:Math.max(0,t-blockStart),source:'review_controls',partial:true}));blockStart=t;}
  activeRun={id:crypto.randomUUID(),pid:session.pid,session_id:session.id,task_id,method_id,start_t:t,end_t:null,status:'en_curso',context:root.EvaluationCapture.conditions(session.pid),actions:[],interruptions:[]};
  const model=session.conditions_confirmed&&session.device_profile?C.fittsAnalysis(session.fitts).models.find(m=>m.reliable&&m.context===activeRun.context):null;
  activeRun.planned_classic=C.klmEstimate(method,task.times);
  activeRun.planned_hybrid=model?C.klmEstimate(method,task.times,model,activeRun.context):{available:false,reason:'Al inicio faltaba un modelo Fitts suficiente o la confirmación del perfil físico del dispositivo.'};
  activeRun.fitts_model=model||null;
  session.runs.push(activeRun);record('task_start',{run_id:activeRun.id,task_id,method_id});save();notify();return activeRun;
 }
 const blocks=new Map();let blockStart=null;
 function blocking(source,active){
  if(ended)return;
  if(active){if(blocks.has(source))return;blocks.set(source,now());if(blockStart===null&&session.methods.klm)blockStart=now();}
  else{blocks.delete(source);if(!blocks.size&&blockStart!==null){const t=now(),begin=blockStart;blockStart=null;if(session.methods.klm){const row=tag({op:'R',t,start_t:begin,duration_ms:t-begin,source:'review_controls',interpreted:false});session.actions.push(row);if(activeRun)activeRun.actions.push({...row,start_t:Math.max(begin,activeRun.start_t),duration_ms:t-Math.max(begin,activeRun.start_t)});if(activeRun&&session.tasks.find(task=>task.id===activeRun.task_id)?.end.type==='system_idle')finishTask('completada',t);}notify();}}
 }
 function finishTask(status='completada',t=now()){
  if(!activeRun)return;
  // Clip ongoing blocking intervals at the task boundary (never double count).
  if(blockStart!==null&&session.methods.klm){const begin=Math.max(blockStart,activeRun.start_t),row=tag({op:'R',t,start_t:begin,duration_ms:Math.max(0,t-begin),source:'review_controls',partial:true});activeRun.actions.push(row);session.actions.push(row);blockStart=t;}
  activeRun.end_t=t;activeRun.status=status;record('task_end',{run_id:activeRun.id,status});activeRun=null;finishOnClick=false;armed=null;save();notify();
 }
 function analyse(){const fitts=C.fittsAnalysis(session.fitts);return {fitts,tasks:session.runs.map(run=>C.taskResult(run,session.tasks.find(t=>t.id===run.task_id),fitts.models)).filter(Boolean)};}
   function close({present=true}={}){
    if(ended)return;
    if(api.protocol?.activeRun){api.protocol.stop();api.protocol.result('abandonada');}
    const videoStop=api.recorder?.stop();if(activeRun)finishTask('incompleta');
    if(blockStart!==null&&session.methods.klm){const t=now();session.actions.push(tag({op:'R',t,start_t:blockStart,duration_ms:Math.max(0,t-blockStart),source:'review_controls',partial:true}));}
    blockStart=null;blocks.clear();root.EyeTracking?.stop();capture.stop();responseObserver.disconnect();api.gazeContext?.stop();ended=true;session.fin_t=now();session.status='finalizada';record('session_end');clearInterval(backupTimer);save();notify();
     if(present)Promise.resolve(videoStop).then(()=>{if(session.recording?.chunk_count)return root.SessionReplay.open(session);if(session.eye?.gaze?.length)root.GazeHeatmap?.open(session);}).catch(error=>{console.error('No se pudo abrir la reproducción',error);if(session.eye?.gaze?.length)root.GazeHeatmap?.open(session);});
     return videoStop;
   }
 function exportData(){save();return {...session,analysis:analyse(),clock:{unit:'unix_ms',source:'Date.now anchor + performance.now monotonic',inicio_t:session.inicio_t},protocol:{onset_idle_ms:180,min_path_px:3,max_release_pause_ms:350,min_mt_ms:60,max_mt_ms:5000,width:'central chord of rectangular target along approach',throughput:'arithmetic mean of ID / observed_MT_seconds; geometric ID; not ISO effective throughput',fit:{min_samples:12,min_distinct_ID_rounded_0_1:4,min_ID_span:1,min_R2:.5,requires_nonnegative_intercept:true,requires_positive_slope:true},klm_variant:'K+B; M/H declared, not inferred; P classic or frozen pre-task Fitts prediction'}};}
  function eyeState(enabled){session.methods.eye=enabled;record('eye_state',{enabled});notify();}
  async function newParticipant(pid){
   if(session.usability&&session.status==='activa')throw Error('Termina o abandona la sesión actual.');
    if(session.usability&&session.usability.interface!=='lienzo'&&!api.serverSaved)throw Error('Reintenta el guardado antes de cambiar de participante.');
   if(document.getElementById('results')?.getAttribute('aria-busy')==='true')throw Error('Espera a que termine la respuesta.');
   if(session.status==='activa')close({present:false});
   if(session.recording)await api.recorder.stop();
   api.recorder?.release();
   root.EyeTracking?.stop();root.SessionReplay?.close();root.GazeHeatmap?.close();api.gazeContext?.stop();capture.stop();
   document.querySelectorAll('.et-debug,.et-overlay,.et-cal,.et-calibration-report').forEach(el=>el.remove());
   root.EyeTracking=null;root.__studyExport=null;root.__gazeLog=[];root.__gazeQuality=[];eyeLoading=null;
   clearInterval(backupTimer);for(const key of Object.keys(session))delete session[key];Object.assign(session,S.create(pid));perfStart=performance.now();
   api.protocol=null;api.localCleared=false;api.serverSaved=false;activeRun=armed=null;finishOnClick=ended=false;blockStart=null;blocks.clear();lastEnvironment.clear();capture.pid=pid;capture.reset();capture.setGoal(null);
   api.recorder=root.SessionRecorder.create(api);api.gazeContext=root.GazeViews.create(api);
   if(results)responseObserver.observe(results,{attributes:true,attributeFilter:['aria-busy']});
   backupTimer=setInterval(save,10000);record('session_start');save();notify();return session;
  }
  const api={session,now,record,setMethod,putTask,setDeviceProfile,armTask,startTask,finishTask,blocking,analyse,close,save,exportData,capture,eyeState,newParticipant,get activeRun(){return activeRun;},get armed(){return armed;},get persistenceError(){return persistenceError;},subscribe(fn){observers.add(fn);return ()=>observers.delete(fn);}};
  root.IHCEvaluation=api;
  api.refreshCapture=refreshCapture;
  if(root.SessionRecorder)api.recorder=root.SessionRecorder.create(api);
 if(root.GazeViews)api.gazeContext=root.GazeViews.create(api);
  const results=document.getElementById('results'),responseObserver=new MutationObserver(()=>blocking('review',results?.getAttribute('aria-busy')==='true'));
 if(results){responseObserver.observe(results,{attributes:true,attributeFilter:['aria-busy']});blocking('review',results.getAttribute('aria-busy')==='true');}
 window.addEventListener('pagehide',()=>responseObserver.disconnect(),{once:true});
 session.methods.fitts=params.get('fitts')==='1';session.methods.klm=params.get('klm')==='1';
 if(session.methods.klm&&blocks.size)blockStart=now();
 refreshCapture();record('session_start');backupTimer=setInterval(save,10000);
 window.addEventListener('pagehide',()=>close({present:false}),{once:true});
})(window);
