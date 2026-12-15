(function(root){
 'use strict';
 if(new URLSearchParams(location.search).get('evaluation')!=='1')return;
 const E=root.IHCEvaluation,A=root.EvaluationArchive,P=root.UsabilityProtocol,Study=root.UsabilityStudy;
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const ok=r=>['lograda','lograda_con_ayuda'].includes(r?.resultado),fmt=n=>Number.isFinite(n)?n.toFixed(2)+' s':'—';
 let tab='participants',catalog={participants:[]},viewed=null,busy=false,finishing=false,saveState='',registered=false,limit=0,retry='';
 const old=document.getElementById('evaluation-open');old.id='evaluation-legacy-open';old.textContent='Herramientas IHC: Fitts, KLM, depuración y descargas';
 const panel=document.createElement('dialog');panel.id='evaluation-hub';panel.dataset.evaluationUi='';
 panel.innerHTML='<header><strong>Evaluación</strong><button type="button" id="hub-close" aria-label="Cerrar evaluación">×</button></header><nav aria-label="Evaluación"><button data-hub-tab="participants">Participantes</button><button data-hub-tab="session">Sesión</button><button data-hub-tab="results">Resultados</button></nav><p id="hub-status" role="status"></p><section id="hub-content"></section><details id="hub-advanced"><summary>Avanzado</summary><p>Lograda = acción completada en la interfaz; no acredita comprensión.</p><label>Límite por tarea (s; vacío = sin límite)<input id="hub-limit" type="number" min="1"></label><button id="hub-abandon-session">Abandonar sesión</button><div id="hub-legacy"></div></details>';
 document.body.append(panel);
 const style=document.createElement('style');style.textContent='#evaluation-hub{position:fixed;inset:auto 12px 12px auto;margin:0;width:min(450px,92vw);max-height:82vh;overflow:auto;border:1px solid #9bb1ca;border-radius:12px;padding:14px;background:#fff;color:#19314f;box-shadow:0 6px 30px #1235;z-index:99990;font:14px/1.45 system-ui}#evaluation-hub header,#evaluation-hub nav{display:flex;justify-content:space-between;gap:6px}#evaluation-hub button{padding:7px 9px;border:1px solid #a3b7cb;border-radius:6px;background:#eff5fc;color:#19314f;cursor:pointer}#evaluation-hub button:disabled{opacity:.5;cursor:default}#evaluation-hub button.primary{background:#1d62d8;color:white}#evaluation-hub table{width:100%;border-collapse:collapse}#evaluation-hub td,#evaluation-hub th{padding:6px;border-bottom:1px solid #dee6ef;text-align:left}#evaluation-hub #hub-clock{font-size:24px;display:block;font-variant-numeric:tabular-nums}#evaluation-hub img{max-width:100%}#evaluation-hub details{margin-top:14px}#evaluation-hub label{display:block;margin:10px 0}#evaluation-hub input{max-width:150px}#hub-legacy{display:grid;gap:6px}#evaluation-hub [aria-selected="true"]{background:#d1e4fc}';document.head.append(style);
 const content=panel.querySelector('#hub-content'),status=panel.querySelector('#hub-status');
 panel.querySelector('#hub-advanced').insertAdjacentHTML('beforeend','<button id="hub-global">Mapa de calor global (servidor)</button><button id="hub-json">Descargar sesión JSON (servidor)</button><button id="hub-original">Vídeo original (servidor)</button>');
 for(const id of ['evaluation-legacy-open','protocol-open','protocol-save','protocol-cleanup','protocol-save-heat']){const el=document.getElementById(id);if(el)panel.querySelector('#hub-legacy').append(el);}
 const opener=document.createElement('button');opener.id='evaluation-open';opener.dataset.evaluationUi='';opener.className='toolbar-option';opener.textContent='Evaluación';document.getElementById('toolbar-menu').append(opener);
 async function refresh(){catalog=await A.api('participants');return catalog;}
 function show(){document.getElementById('toolbar-menu')?.hidePopover?.();if(!panel.open)panel.show();render();}
 function render(){
  status.textContent=saveState;panel.querySelectorAll('[data-hub-tab]').forEach(b=>{b.setAttribute('role','tab');b.setAttribute('aria-selected',String(b.dataset.hubTab===tab));});
  if(tab==='participants'){
   const rows=catalog.participants.flatMap(p=>(p.sessions?.length?p.sessions:[{}]).map(s=>`<tr><td><button data-participant="${esc(p.pid)}" data-session="${esc(s.session_id||'')}" ${s.session_id?'':'disabled'}>${esc(p.pid)}</button></td><td>${s.inicio_t?esc(new Date(s.inicio_t).toLocaleString()):'—'}</td><td>${s.logradas||0}/5</td><td>${fmt(s.tiempo_total_s)}</td><td>${s.complete?'Guardado ✓':'Incompleto'}</td></tr>`)).join('');
   content.innerHTML='<button class="primary" id="hub-new" '+(busy?'disabled':'')+'>Nuevo participante</button><div id="hub-new-form"></div><table><thead><tr><th>PID</th><th>Fecha</th><th>✓</th><th>Tiempo</th><th>Estado</th></tr></thead><tbody>'+rows+'</tbody></table><button id="hub-summary">Exportar resumen (CSV)</button>';
  }else if(tab==='session'){
   if(!E.session.usability){content.innerHTML='<p>Registra un nuevo participante en Participantes.</p>';return;}
   const runs=E.session.usability.runs,active=E.protocol?.activeRun,next=P.tasks.find(t=>!runs.some(r=>r.task_id===t.id&&r.resultado)),task=P.tasks.find(t=>t.id===active?.task_id)||next;
   content.innerHTML=`<p>${esc(E.session.pid)}</p><ol>${P.tasks.map(t=>{const r=runs.findLast(r=>r.task_id===t.id);return `<li>${esc(t.nombre)}: <strong>${r?.end_t!==null&&r?.resultado?(ok(r)?'lograda':'no lograda'):r?'en curso':'pendiente'}</strong></li>`;}).join('')}</ol>${task?`<p id="hub-instruction">${esc(task.enunciado)}</p><output id="hub-clock">${fmt(active?root.UsabilityProtocolCore.metrics(active,E.now()).tiempo_total_s:0)}</output>`:''}${E.session.status==='activa'&&task?`<button class="primary" id="hub-start" ${busy||active&&active.task_id!=='tarea2'?'disabled':''}>${active?active.task_id==='tarea2'?'Terminar tarea 2':'Tarea en curso…':'Iniciar tarea '+task.id.slice(-1)}</button>${active?'<button id="hub-abandon">Abandonar tarea</button>':''}`:'<p>Sesión finalizada.</p>'}`;
  }else{
   if(!viewed){content.innerHTML='<p>Selecciona un participante guardado.</p>';return;}
   const s=viewed.session,runs=s.usability?.runs||[];
   content.innerHTML=`<h3>${esc(s.pid)}</h3><table><thead><tr><th>Tarea</th><th>Tiempo</th><th>Logró</th><th>Ver / PNG</th></tr></thead><tbody>${P.tasks.map(t=>{const r=runs.findLast(r=>r.task_id===t.id);return `<tr><td>${t.id.slice(-1)}</td><td>${fmt(r?.tiempo_total_s)}</td><td><button data-correct="${esc(r?.id||'')}" ${r&&s.status==='finalizada'?'':'disabled'} title="Corregir resultado de la acción">${ok(r)?'✓':'✗'}</button></td><td><button data-artifact="heatmap_${t.id}.png">Mapa de calor</button><button data-artifact="evolucion_${t.id}.png">Evolución temporal</button></td></tr>`;}).join('')}</tbody></table><p>✓ = completó la acción en la interfaz, no necesariamente la comprendió.</p><button id="hub-video-original" ${viewed.archive.files.some(f=>/^video_pantalla\./.test(f))?'':'disabled'}>Ver vídeo original</button><button id="hub-heat-video" ${!s.recording?.chunk_count||busy?'disabled':''}>${viewed.archive.files.some(f=>/^video_heatmap\./.test(f))?'Ver vídeo con mapa de calor':'Generar vídeo con mapa de calor'}</button><div id="hub-artifact"></div>`;
   content.querySelector('#hub-video-original').insertAdjacentHTML('afterend',`<button id="hub-video-layers" ${busy||!viewed.archive.files.some(f=>/^video_pantalla\./.test(f))?'disabled':''} title="Reproducir con punto de mirada, recorrido numerado o calor; exportar es opcional">Ver vídeo con capas</button>`);
   if(!viewed.archive.complete)content.insertAdjacentHTML('beforeend','<p>Incompleto: '+esc(viewed.archive.missing.join(', '))+'</p>');
  }
  if(saveState.startsWith('Error:')&&retry)content.insertAdjacentHTML('beforeend','<button id="hub-retry">Reintentar</button>');
 }
 async function open(){show();try{await refresh();render();}catch(e){fail(e);}}
 function fail(e){retry=saveState==='Guardando…'?'save':E.session.usability&&E.session.status==='activa'&&!registered?'register':'';saveState='Error: '+e.message;status.textContent=saveState;render();}
 async function load(pid,id){viewed=await A.api('session?'+new URLSearchParams({pid,session_id:id}));viewed.session.server_archive=true;tab='results';render();}
 async function register(){const s=E.session;await A.api('register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:s.id,pid:s.pid,inicio_t:s.inicio_t,usability:{participant:s.usability.participant}})});registered=true;}
 async function create(form){
  if(busy)return;busy=true;
  try{await refresh();const f=new FormData(form);await E.newParticipant(catalog.next_pid);registered=false;saveState='';
   Study.begin({pid:catalog.next_pid,edad:f.get('edad')?Number(f.get('edad')):null,elo_aproximado:f.get('elo')?Number(f.get('elo')):null,experiencia:'',automatic:true,confirm_repeat:true});
   await register();await refresh();tab='session';render();E.recorder.request();await E.setMethod('eye',true);
  }catch(e){fail(e);}finally{busy=false;render();}
 }
 function start(){
  if(busy||!registered)throw Error('Espera al registro del participante.');
  const active=E.protocol?.activeRun;
  if(active){if(active.task_id==='tarea2')Study.result('lograda');return;}
  const task=P.tasks.find(t=>!E.session.usability.runs.some(r=>r.task_id===t.id&&r.resultado));if(!task)return;
  if(document.querySelector('.et-overlay,.et-cal,#recording-consent'))throw Error('Completa o rechaza los consentimientos y la calibración antes de empezar.');
  E.session.usability.time_limit_s=limit||null;Study.select(task.id);Study.start();render();
 }
 function completed(run){if(run.task_id==='tarea5')finish().catch(fail);else render();}
 async function persist(){
  busy=true;saveState='Guardando…';render();
  try{if(!E.localCleared){const ack=await A.save({deferHeat:true});if(!ack.complete)throw Error('Archivo incompleto: '+ack.missing.join(', '));await A.releaseHeavy();}await refresh();await load(E.session.pid,E.session.id);saveState='Guardado ✓';retry='';}
  finally{busy=false;render();}
 }
 async function finish(){
  if(busy||finishing)return;finishing=true;
  try{
  if(E.session.status==='activa'){
   if(E.protocol?.activeRun)E.protocol.result('abandonada');
   for(const t of P.tasks)if(!E.session.usability.runs.some(r=>r.task_id===t.id&&r.resultado)){E.protocol.start(t.id);E.protocol.result('abandonada');}
   E.close({present:false});
  }
  // A semantic action may finish just before the existing answer handler exits.
  for(let i=0;i<100&&document.getElementById('results').getAttribute('aria-busy')==='true';i++)await new Promise(r=>setTimeout(r,100));
  await persist();
  }finally{finishing=false;}
 }
 async function video(){
  const s=viewed.session,existing=viewed.archive.files.find(f=>/^video_heatmap\./.test(f));
  if(existing){artifact(existing);return;}
  if(root.SessionReplayCore.gazeDiagnostics(s,root.GazeHeatmapCore.analyse(s).points).recorded_attention_ms<=0)throw Error('No hay mirada sincronizada utilizable para generar calor.');
  busy=true;render();panel.close();
  let saved=null;
  try{const blob=await root.SessionReplay.exportHeat(s);saved=(await A.video(s,blob,'heatmap')).saved;await load(s.pid,s.id);saveState='Vídeo guardado ✓';}
  finally{busy=false;show();}
  if(saved&&viewed?.session.id===s.id)artifact(saved);
 }
 async function layers(){
  // Preview the archived original plus recorded gaze, without encoding,
  // downloading, or saving a derivative just to inspect the layers.
  panel.close();
  try{await root.SessionReplay.open(viewed.session,{onClose:show});}
  catch(error){show();throw error;}
 }
 function artifact(name){
  if(!viewed.archive.files.includes(name))throw Error('Archivo todavía no disponible en el servidor.');
  const url=A.url(viewed.session,name),box=content.querySelector('#hub-artifact');
  box.innerHTML=name.endsWith('.png')?`<img alt="${esc(name)}" src="${esc(url)}"><a href="${esc(url)}" download="${esc(name)}">Exportar PNG</a>`:`<video controls playsinline preload="metadata" style="max-width:100%;display:block;background:#111"></video><a href="${esc(url)}" download="${esc(name)}">Descargar vídeo</a>`;
  const v=box.querySelector('video');if(v)playable(v,url,name);
  box.scrollIntoView({block:'nearest'});
 }
 // MediaRecorder WebM has no duration/cues: Chrome reports Infinity and the
 // seek bar stays inert. Seeking past the end once forces the real duration.
 function playable(v,url,name){
  v.addEventListener('loadedmetadata',()=>{if(v.duration!==Infinity)return;v.addEventListener('durationchange',function fix(){if(v.duration===Infinity)return;v.removeEventListener('durationchange',fix);v.currentTime=0;});v.currentTime=1e101;},{once:true});
  v.addEventListener('error',()=>{const codes={1:'carga cancelada',2:'error de red',3:'no se pudo decodificar',4:'formato no soportado o archivo no disponible'};status.textContent='Error: no se pudo reproducir '+name+' ('+(codes[v.error?.code]||'desconocido')+'). Usa «Descargar vídeo».';},{once:true});
  v.src=url;
 }
 panel.addEventListener('submit',e=>{if(e.target.id==='hub-participant-form'){e.preventDefault();create(e.target);}});
 panel.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;try{
  if(b.dataset.hubTab){tab=b.dataset.hubTab;if(tab==='participants')await refresh();render();}
  else if(b.id==='hub-close')panel.close();
  else if(b.id==='hub-new'){if(E.session.usability&&(E.session.status==='activa'||!E.serverSaved))throw Error('Termina o abandona la sesión y confirma su guardado primero.');content.querySelector('#hub-new-form').innerHTML='<form id="hub-participant-form"><p>Se asignará '+esc(catalog.next_pid)+'.</p><label>Edad (opcional)<input name="edad" type="number" min="1" max="120"></label><label>Elo aproximado (opcional)<input name="elo" type="number" min="0" max="4000"></label><button class="primary">Comenzar participante</button></form>';}
  else if(b.id==='hub-start')start();
  else if(b.id==='hub-abandon'){Study.result('abandonada');render();}
  else if(b.id==='hub-abandon-session')await finish();
  else if(b.dataset.participant)await load(b.dataset.participant,b.dataset.session);
  else if(b.dataset.artifact)artifact(b.dataset.artifact);
  else if(b.dataset.correct){const s=viewed.session,r=s.usability.runs.find(r=>r.id===b.dataset.correct);viewed=await A.api('result',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({pid:s.pid,session_id:s.id,run_id:r.id,resultado:ok(r)?'no_lograda':'lograda'})});viewed.session.server_archive=true;render();}
  else if(b.id==='hub-heat-video')await video();
  else if(b.id==='hub-video-layers')await layers();
  else if(b.id==='hub-video-original'){const name=viewed.archive.files.find(f=>/^video_pantalla\./.test(f));if(!name)throw Error('Esta sesión no tiene vídeo original.');artifact(name);}
  else if(b.id==='hub-global'){if(!viewed)throw Error('Selecciona un participante en Resultados.');panel.close();await root.GazeHeatmap.open(viewed.session);}
  else if(b.id==='hub-json'){if(!viewed)throw Error('Selecciona un participante en Resultados.');const url=A.url(viewed.session,'sesion.json'),a=document.createElement('a');a.href=url;a.download='sesion.json';a.click();}
  else if(b.id==='hub-original'){if(!viewed)throw Error('Selecciona un participante en Resultados.');tab='results';render();const name=viewed.archive.files.find(f=>/^video_pantalla\./.test(f));if(!name)throw Error('Esta sesión no tiene vídeo original.');artifact(name);}
  else if(b.id==='hub-summary'){const response=await fetch('/api/eval/summary?evaluation=1',{method:'POST',headers:{'X-IAjedrez-Evaluation':'1'}});if(!response.ok)throw Error('No se pudo exportar el resumen.');const url=URL.createObjectURL(await response.blob()),a=document.createElement('a');a.href=url;a.download='resumen_por_tarea.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);}
  else if(b.id==='hub-retry'){if(E.session.status==='activa'&&!registered){await register();saveState='';tab='session';render();E.recorder.request();await E.setMethod('eye',true);}else await persist();}
 }catch(error){fail(error);}});
 panel.querySelector('#hub-limit').onchange=e=>{limit=Math.max(0,Number(e.target.value)||0);};
 opener.onclick=open;
 panel.querySelector('#hub-legacy').addEventListener('click',e=>{if(e.target.closest('button'))panel.close();});
 setInterval(()=>{const run=E.protocol?.activeRun;if(!run||!E.session.usability?.automatic)return;const seconds=root.UsabilityProtocolCore.metrics(run,E.now()).tiempo_total_s;if(panel.open&&tab==='session'&&content.querySelector('#hub-clock'))content.querySelector('#hub-clock').textContent=fmt(seconds);if(limit&&seconds>=limit){run.resultado_origen='limite_configurado';Study.result('no_lograda');}},200);
 root.EvaluationHub={open,create,start,finish,completed,refresh,load,get panel(){return panel;},shortcut(key){try{if(key==='u')open();else if(key==='s')start();else if(key==='e'&&E.protocol?.activeRun?.task_id==='tarea2')Study.result('lograda');else if(key==='a'&&E.protocol.activeRun)Study.result('abandonada');}catch(e){fail(e);}}};
 if(new URLSearchParams(location.search).get('protocol')==='1')open();
})(window);
