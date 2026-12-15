(function(root){
 'use strict';
 const semantic=new Set(['bando_elegido','jugada_navegada','jugada_consultada','navegacion','consulta_enviada','respuesta_recibida','respuesta_visible','profundizar','ver_alternativa','comparar_motor','siguiente_error','variante_abierta']);
 const outcomes=['lograda','lograda_con_ayuda','no_lograda','abandonada'];
 function union(intervals,a,b){let end=a,total=0;for(const [x,y] of intervals.map(i=>[Math.max(a,i.start_t),Math.min(b,i.end_t??b)]).filter(([x,y])=>y>x).sort((x,y)=>x[0]-y[0])){total+=Math.max(0,y-Math.max(x,end));end=Math.max(end,y);}return total;}
 function metrics(run,t=run.end_t){if(t===null)return {};const pauses=run.pausas,waits=run.esperas,total=t-run.start_t-union(pauses,run.start_t,t),net=t-run.start_t-union([...pauses,...waits],run.start_t,t);return {tiempo_bruto_s:(t-run.start_t)/1000,tiempo_total_s:Math.max(0,total)/1000,tiempo_neto_s:Math.max(0,net)/1000,tiempo_hasta_primera_accion_s:run.first_action_t===null?null:(run.first_action_t-run.start_t-union(pauses,run.start_t,run.first_action_t))/1000,latencia_media_s:run.latencias.length?run.latencias.reduce((a,b)=>a+b,0)/run.latencias.length/1000:null};}
  function create({data,tasks,now,emit,context,onComplete=()=>{}}){
  let active=null,pending=null;const pauseReasons=new Set();
  function pause(reason,on=true){if(on===pauseReasons.has(reason))return;if(on)pauseReasons.add(reason);else pauseReasons.delete(reason);if(active){if(on)active.pausas.push({reason,start_t:now(),end_t:null});else{const p=active.pausas.findLast(p=>p.reason===reason&&p.end_t===null);if(p)p.end_t=now();}emit(on?'protocolo_pausa':'protocolo_reanuda',{reason});}}
  function start(task_id){if(active||pending)throw Error('Termina y califica el intento anterior.');const task=tasks.find(t=>t.id===task_id);if(!task)throw Error('Tarea inválida.');const ctx=context();active={id:crypto.randomUUID(),run_id:null,task_id,start_t:now(),end_t:null,resultado:null,ayudas:0,nota:'',first_action_t:null,hitos_esperados:task.hitos.slice(),hitos_alcanzados:[],acciones_extra:0,clics:0,consultas_enviadas:0,pausas:[...pauseReasons].map(reason=>({reason,start_t:now(),end_t:null})),esperas:[],latencias:[],respuestas_esperadas:ctx};active.run_id=active.id;data.runs.push(active);emit('protocolo_tarea_inicio',{task_id,run_id:active.id});return active;}
  function stop(t=now()){if(!active)return;active.end_t=t;active.inicio=active.start_t;active.fin=t;for(const p of [...active.pausas,...active.esperas])if(p.end_t===null)p.end_t=active.end_t;Object.assign(active,metrics(active));pending=active;emit('protocolo_tarea_fin',{task_id:active.task_id,run_id:active.id});active=null;return pending;}
  function result(value){if(!outcomes.includes(value))throw Error('Resultado inválido.');if(active)stop();if(!pending)throw Error('No hay un intento pendiente de calificar.');pending.resultado=value;if(data.automatic&&pending.task_id==='tarea2'&&value==='lograda')pending.hitos_alcanzados.push({id:'terminada_moderador',t:now(),confirmado_moderador:true});if(!data.automatic&&['lograda','lograda_con_ayuda'].includes(value)){for(const id of pending.hitos_esperados.filter(id=>['identifica_jugadas','explica_error','explica_diferencia'].includes(id)))pending.hitos_alcanzados.push({id,t:now(),confirmado_moderador:true});}emit('protocolo_resultado',{task_id:pending.task_id,run_id:pending.id,resultado:value});pending=null;}
  function help(){if(!active)throw Error('Inicia una tarea antes de registrar ayuda.');active.ayudas++;emit('protocolo_ayuda',{ayudas:active.ayudas});}
  function hit(name,t=now()){if(active&&!active.hitos_alcanzados.some(h=>h.id===name))active.hitos_alcanzados.push({id:name,t});}
  function observe(e){if(!active||e.run_id&&e.run_id!==active.id)return;const waiting=active.esperas.find(w=>w.id_solicitud===e.id_solicitud&&w.end_t===null);
   if(['respuesta_visible','consulta_fallida'].includes(e.event)&&waiting){waiting.end_t=e.t;waiting.status=e.event;if(e.event==='respuesta_visible')active.latencias.push(e.t-waiting.start_t);}
   if(pauseReasons.size)return;
   if(e.event==='clic')active.clics++;
   if(['clic','tecla'].includes(e.event))active.first_action_t??=e.t;
   if(!semantic.has(e.event))return;
   if(!['respuesta_recibida','respuesta_visible'].includes(e.event))active.first_action_t??=e.t;
   if(e.event==='consulta_enviada'){active.consultas_enviadas++;active.esperas.push({id_solicitud:e.id_solicitud,start_t:e.t,end_t:null});}
   if(data.automatic&&active.task_id==='tarea1'){
    if(['jugada_navegada','jugada_consultada'].includes(e.event))active.opened_error_ply=e.ply;
    if(e.event==='bando_elegido'){active.respuestas_esperadas=context();active.hitos_alcanzados=active.hitos_alcanzados.filter(h=>!['bando','primer_error'].includes(h.id));if(active.opened_error_ply===active.respuestas_esperadas.primer_error_ply)hit('primer_error',e.t);}
   }
   const expected=active.respuestas_esperadas,target=expected.error_ply;let matched=false;
   const mark=name=>{hit(name,e.t);matched=true;};
   if(active.task_id==='tarea1'){if(e.event==='bando_elegido'&&e.color===expected.bando)mark('bando');if(['jugada_navegada','jugada_consultada'].includes(e.event)&&e.ply===expected.primer_error_ply)mark('primer_error');}
   if(active.task_id==='tarea3'&&e.ply===target){if(e.event==='consulta_enviada')mark('consulta');if(e.event==='respuesta_visible'&&(!data.automatic||waiting))mark('respuesta');}
   if(active.task_id==='tarea4'){if(['ver_alternativa','comparar_motor'].includes(e.event)&&e.ply===target)mark('chip');if(e.event==='variante_abierta'&&e.ply===target&&e.es_alternativa)mark('variante');}
   if(active.task_id==='tarea5'&&['jugada_consultada','jugada_navegada'].includes(e.event)&&e.ply!==null&&e.ply===expected.siguiente_error_ply)mark('siguiente_error');
   if(data.automatic){
    if(active.task_id==='tarea4'&&e.ply===target){if(e.event==='consulta_enviada'&&active.hitos_alcanzados.some(h=>h.id==='chip'))active.chip_request_id=e.id_solicitud;if(e.event==='respuesta_visible'&&waiting&&e.id_solicitud===active.chip_request_id)mark('respuesta');}
    // Both actual opening paths exist: consultMove sets explaining; the next
    // chip/counter calls showErrorInConcatenar -> jump and renders the error.
    // The earlier siguiente_error click alone is deliberately insufficient.
    if(active.task_id==='tarea5'&&['jugada_consultada','jugada_navegada'].includes(e.event)&&expected.pending_error_plies?.includes(e.ply))mark('siguiente_error');
    const has=id=>active.hitos_alcanzados.some(h=>h.id===id),done=active.task_id==='tarea1'?has('bando')&&has('primer_error'):active.task_id==='tarea3'?has('consulta')&&has('respuesta'):active.task_id==='tarea4'?has('variante')||has('chip')&&has('respuesta'):active.task_id==='tarea5'?has('siguiente_error'):false;
    // Automatic success means INTERFACE ACTION completed, never comprehension.
    if(done){if(active.task_id==='tarea4')mark('alternativa');const completed=stop(e.t);completed.resultado_origen='automatico_accion_interfaz';result('lograda');queueMicrotask(()=>onComplete(completed));return;}
   }
   if(!matched&&!['respuesta_recibida','respuesta_visible'].includes(e.event))active.acciones_extra++;
  }
  return {start,stop,result,help,hit,pause,observe,get activeRun(){return active;},get pending(){return pending;},get paused(){return pauseReasons.has('manual');},get isPaused(){return pauseReasons.size>0;},get lastRun(){return pending||data.runs.at(-1);}};
 }
 root.UsabilityProtocolCore={create,metrics,union,outcomes};if(typeof module!=='undefined')module.exports=root.UsabilityProtocolCore;
})(typeof window!=='undefined'?window:globalThis);
