(function(root){
 'use strict';
 const E=root.IHCEvaluation;if(!E||document.getElementById('evaluation-panel'))return;
 const C=root.EvaluationCore,Store=root.EvaluationStore;
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const fmt=(x,n=2)=>Number.isFinite(x)?x.toFixed(n):'—';
 const css=document.createElement('link');css.rel='stylesheet';css.href='/static/evaluation.css?v=ihc-1';document.head.append(css);
 const opener=document.createElement('button');opener.textContent='Evaluación IHC';opener.className='toolbar-option';opener.dataset.evaluationUi='';opener.id='evaluation-open';
 (document.getElementById('toolbar-menu')||document.querySelector('.topbar')||document.body).append(opener);
 const panel=document.createElement('dialog');panel.id='evaluation-panel';panel.dataset.evaluationUi='';panel.className='ev-panel';
 panel.innerHTML=`<header><h1>Evaluación IHC</h1><button data-act="refresh">Actualizar resultados</button><button data-act="close">Cerrar y continuar tarea</button></header>
 <p class="ev-warning">Uso local y consentido. No se registran textos tecleados. No abras este panel durante una medición: sus acciones se excluyen, pero el tiempo de la tarea sigue corriendo.</p>
 <p id="ev-status" role="status"></p><p id="ev-error" role="alert"></p>
 <nav aria-label="Resultados de evaluación">${['Resumen general','Atención visual','Ley de Fitts','KLM','KLM-Fitts','Exportación de resultados'].map((n,i)=>`<button data-tab="${i}">${n}</button>`).join('')}</nav>
 <section id="ev-eye-tools" hidden aria-label="Controles originales de mirada"></section><section id="ev-content"></section>`;
 document.body.append(panel);
 let tab=0,refreshTimer=null;
 const content=panel.querySelector('#ev-content'),status=panel.querySelector('#ev-status'),error=panel.querySelector('#ev-error');
 function table(headers,rows){return `<div class="ev-table"><table><thead><tr>${headers.map(x=>`<th>${esc(x)}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map(x=>`<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;}
 function scatter(rows,model){
  const data=rows.filter(r=>r.quality!=='invalida'&&r.success&&Number.isFinite(r.ID)&&Number.isFinite(r.mt_ms));
  if(!data.length)return '<p>Sin muestras utilizables para el gráfico.</p>';
  const maxX=Math.max(1,...data.map(r=>r.ID))*1.1,maxY=Math.max(1,...data.map(r=>r.mt_ms/1000))*1.1;
  const x=v=>55+v/maxX*560,y=v=>280-v/maxY*240;
  const line=model?.a!==null&&model?.b!==null&&Number.isFinite(model?.a)?`<line x1="${x(model.minID||0)}" y1="${y(model.a+model.b*(model.minID||0))}" x2="${x(model.maxID||maxX)}" y2="${y(model.a+model.b*(model.maxID||maxX))}" stroke="#e07819" stroke-width="2"/>`:'';
  return `<svg viewBox="0 0 650 330" role="img" aria-label="Índice de dificultad frente al tiempo observado; recta naranja de regresión"><path d="M55 30V280H620" fill="none" stroke="currentColor"/>${[0,.25,.5,.75,1].map(f=>`<text x="${x(maxX*f)}" y="300" text-anchor="middle">${fmt(maxX*f,1)}</text><text x="48" y="${y(maxY*f)}" text-anchor="end">${fmt(maxY*f,1)}</text>`).join('')}${line}${data.map(r=>`<circle cx="${x(r.ID)}" cy="${y(r.mt_ms/1000)}" r="4" fill="${r.quality==='operacional'?'#1d62d8':'#687e96'}"><title>${esc(r.element_name)}: ${fmt(r.ID)} bits; ${fmt(r.mt_ms/1000)} s (${r.quality})</title></circle>`).join('')}<text x="285" y="325">ID (bits)</text><text x="4" y="18">MT (s)</text></svg>`;
 }
 function bars(items,title){
  if(!items.length)return '<p>Sin datos para el gráfico.</p>';
  const max=Math.max(1,...items.flatMap(i=>i.values.map(v=>v.value||0)));
  return `<div class="ev-bars" role="img" aria-label="${esc(title)}"><h3>${esc(title)}</h3>${items.map(item=>`<div><strong>${esc(item.label)}</strong>${item.values.map((v,i)=>`<div class="ev-bar-row"><span>${esc(v.name)}: ${fmt(v.value)}</span><div style="width:${Math.max(0,(v.value||0)/max*100)}%;background:${i?'#b9651b':'#2866b4'}"></div></div>`).join('')}</div>`).join('')}</div>`;
 }
 function methodsControls(){return `<fieldset><legend>Métodos independientes</legend>${[['eye','Eye tracking'],['fitts','Ley de Fitts'],['klm','KLM']].map(([id,name])=>`<label><input type="checkbox" data-method="${id}" ${E.session.methods[id]?'checked':''} ${E.session.status!=='activa'?'disabled':''}> ${name}</label>`).join('')}</fieldset>`;}
 function summary(){
  const s=E.session;
  return `${methodsControls()}<label>Perfil físico del dispositivo (ratón/touchpad, DPI y velocidad del sistema)<input id="ev-device" value="${esc(s.device_profile)}" placeholder="Identificador y configuración del ratón utilizado"></label><label><input type="checkbox" id="ev-conditions" ${s.conditions_confirmed?'checked':''}> Confirmo que los ensayos Fitts y la tarea KLM usan este mismo dispositivo y configuración</label><button data-act="device">Guardar condiciones antes de los ensayos</button><dl><dt>Participante</dt><dd>${esc(s.pid)}</dd><dt>Sesión</dt><dd>${esc(s.id)}</dd><dt>Estado</dt><dd>${esc(s.status)}</dd><dt>Inicio</dt><dd>${esc(new Date(s.inicio_t).toLocaleString())}</dd><dt>Fitts</dt><dd>${s.fitts.length} selecciones</dd><dt>Tareas</dt><dd>${s.runs.length} ejecuciones</dd></dl>
  <p>El reloj común es Unix en milisegundos, anclado a un reloj monotónico. El seguimiento de mirada requiere consentimiento y calibración independientes. Las acciones de calibración y de este panel no entran en Fitts/KLM.</p>
   <p>Vídeo de pestaña: ${esc(s.recording?.status||'opcional, no iniciado')}. Se solicita tras calibrar y sin audio ni webcam.</p><button data-act="record" ${s.status!=='activa'||s.recording?'disabled':''}>Solicitar grabación de pestaña</button><button data-act="replay" ${!s.recording?.chunk_count||s.status==='activa'?'disabled':''}>Reabrir reproducción de sesión</button>
   <button data-act="finish-session" ${s.status!=='activa'?'disabled':''}>Finalizar evaluación</button>
  <p>Los datos se respaldan cada 10 s en este navegador. Exporta antes de cerrar. No se envían al servidor.</p>`;
 }
  function attention(){
  const eye=E.session.eye||root.__studyExport?.();if(!eye)return '<p>No hay datos de mirada. Activa Eye tracking en Resumen general y completa el consentimiento y la calibración.</p>';
   const m=eye.metricas||{};
   const heat=E.session.gaze_views&&root.GazeHeatmapCore?root.GazeHeatmapCore.analyse({...E.session,eye}):null;
   return `<h2>Atención visual</h2><p>Se conserva la captura, calibración y exportación de mirada. Error de calibración: ${fmt(eye.calibracion?.error_calibracion_px)} px. Muestras: ${eye.gaze?.length||0}.</p><button data-act="heatmap" ${E.session.status==='activa'?'disabled':''}>Ver mapa final de mirada</button><p>El mapa aparece automáticamente al finalizar la evaluación, nunca durante las tareas. Usa vistas registradas, filtros por sesión/tarea, resumen por regiones y exportación PNG/CSV.</p>${table(['Zona','Atención estimada (s)','Visitas','Primera entrada (s)'],Object.entries(m.aoi||{}).map(([name,r])=>[name,fmt((heat?heat.regions[name]||0:r.tiempo_total_ms)/1000),r.visitas,fmt(r.tiempo_primera_entrada_ms===null?null:r.tiempo_primera_entrada_ms/1000)]))}<p>La atención utiliza los intervalos válidos del mapa final; visitas y primera entrada conservan el tracker original. Una estimación por webcam no equivale a fijaciones medidas con un eye tracker especializado. La sesión JSON completa incluye el registro original de mirada.</p>`;
 }
 function fitts(){
  const a=E.analyse().fitts,m=a.models.find(m=>m.reliable)||a.descriptive;
  return `<h2>Ley de Fitts</h2><p>ID = log₂(1 + D/W); MT = a + b·ID. W es la cuerda del rectángulo por su centro en la dirección de aproximación, no la anchura empírica We. MT se expresa en segundos.</p>
  <label>Objetivo conocido antes del movimiento (selector CSS)<input id="ev-goal" placeholder="#next" value="${esc(E.capture.goal||'')}"></label><button data-act="goal">Definir objetivo</button><button data-act="clear-goal">Volver a tareas naturales</button>
  <p>Las selecciones naturales se marcan «estimadas». Solo los objetivos previamente definidos y con captura válida alimentan KLM-Fitts. Cambia el objetivo antes de cada ensayo; no lo definas retrospectivamente.</p>
  <p>Total: ${a.rows.length}; inválidas: ${a.invalid}; naturales estimadas utilizables: ${a.estimated}. Ajuste descriptivo: n=${a.descriptive.n}, a=${fmt(a.descriptive.a)} s, b=${fmt(a.descriptive.b)} s/bit, R²=${fmt(a.descriptive.r2)}. ${esc(a.descriptive.reason)}</p>
  ${table(['Condiciones','n','a (s)','b (s/bit)','R²','Calidad'],a.models.map(m=>[m.context,m.n,fmt(m.a),fmt(m.b),fmt(m.r2),m.reason]))}
  ${scatter(a.rows,m)}
  ${bars(a.elements.map(g=>({label:g.name,values:[{name:'ID medio (bits)',value:g.mean_ID}]})),'Dificultad por elemento')}
  ${table(['Elemento','n válidas','Total','Inválidas','Clics fallidos con objetivo','ID medio','MT medio (s)','TP (bits/s)'],a.elements.map(g=>[g.name,g.n,g.total,g.invalid,g.failed_clicks,fmt(g.mean_ID),fmt(g.mean_ms===null?null:g.mean_ms/1000),fmt(g.throughput_bps)]))}
  ${bars(a.rows.filter(r=>r.predicted_ms!==null).slice(-30).map(r=>({label:r.element_name,values:[{name:'Observado (s)',value:r.mt_ms/1000},{name:'Predicho (s)',value:r.predicted_ms/1000}]})),'Últimas 30 selecciones: observado frente a predicho')}
  ${table(['Elemento','Calidad','Motivos','Observado (s)','Predicho (s)','Observado − predicho (s)'],a.rows.slice(-100).map(r=>[r.element_name,r.quality,r.reasons.join(', '),fmt(r.mt_ms===null?null:r.mt_ms/1000),fmt(r.predicted_ms===null?null:r.predicted_ms/1000),fmt(r.residual_ms===null?null:r.residual_ms/1000)]))}
  <h3>Posibles mejoras para contrastar</h3><ul>${a.elements.slice(0,3).map(g=>`<li>${esc(g.name)} tiene ID medio ${fmt(g.mean_ID)}: se podría probar aumentar su área de selección o acercarlo al punto de partida, y comparar en otro ensayo.</li>`).join('')}</ul>
  <p>Throughput descriptivo = media aritmética de ID/MT por selección válida y acertada; no es throughput ISO 9241-9 (no hay We ni tareas recíprocas). Las diferencias no demuestran causalidad. Inicio operacional: primera muestra de movimiento tras pausa ≥180 ms, sin sumar esa pausa; recorrido ≥3 px; clic a ≤350 ms del último movimiento y duración de 60–5000 ms. Las demás observaciones conservan su motivo de invalidez.</p>`;
 }
 function methodEditor(index=0){return `<fieldset class="ev-method"><legend>Método alternativo ${index+1}</legend><label>Nombre<input class="ev-method-name" required value="Método ${index+1}"></label><label>Secuencia esperada<input class="ev-method-seq" value="M + P + B" required></label><label>Geometrías de P para KLM-Fitts (JSON, orden de los P)<textarea class="ev-pointing" rows="3">[]</textarea></label><button type="button" data-act="copy-pointing">Usar últimas selecciones con objetivo definido</button></fieldset>`;}
 function taskEditor(){return `<details id="ev-editor"><summary>Crear o importar configuración de tarea</summary><form id="ev-task-form">
 <label>Nombre<input name="name" required></label><label>Descripción<textarea name="description"></textarea></label>
 <label>Inicio<select name="start_type"><option value="manual">Manual (Alt+Mayús+T)</option><option value="click">Clic en selector CSS</option></select><input name="start_selector" placeholder="#first"></label>
 <label>Finalización<select name="end_type"><option value="manual">Manual (Alt+Mayús+T)</option><option value="click">Clic en selector CSS</option><option value="system_idle">Termina el bloqueo de controles (R)</option></select><input name="end_selector" placeholder="#last"></label>
 <fieldset><legend>Tiempos por operador (segundos)</legend>${Object.entries(C.defaults).map(([op,time])=>`<label>${op}<input type="number" name="time_${op}" min="0" step="0.01" value="${time}"></label>`).join('')}</fieldset>
 <p>R debe configurarse con un tiempo bloqueante previsto o medido en un ensayo previo. El valor 0 significa sin espera prevista, no una medición experimental.</p>
 <div id="ev-methods">${methodEditor()}</div><button type="button" data-act="add-method">Añadir método alternativo</button><p id="ev-preview"></p><button>Guardar tarea</button>
 </form><label>Importar tarea JSON<input type="file" id="ev-import-task" accept="application/json,.json"></label></details>`;}
 function klm(){
  const a=E.analyse(),options=E.session.tasks.flatMap(t=>t.methods.map(m=>`<option value="${esc(t.id)}|${esc(m.id)}">${esc(t.name)} — ${esc(m.name)}</option>`)).join('');
  const estimates=E.session.tasks.flatMap(t=>t.methods.map(m=>({task:t.name,method:m.name,sequence:m.sequence.join(' + '),estimate:C.klmEstimate(m,t.times)})));
  return `<h2>Keystroke-Level Model</h2><p>Variante K+B (pulsación y clic completo separados). K=0,28; B=0,20; P=1,10; H=0,40; M=1,35 s. Tiempos configurables, no resultados experimentales.</p>
  <p>M se coloca explícitamente antes de una unidad cognitiva o decisión rutinaria; no delante de cada acción, ni dentro de una cadena ya preparada. H se declara cuando el método exige cambiar físicamente de dispositivo. El navegador no observa M ni H. Documenta la justificación en la descripción.</p>
  ${taskEditor()}<h3>Ejecutar tarea</h3><select id="ev-run-choice">${options}</select><button data-act="arm">Preparar tarea</button><button data-act="start-task">Iniciar y cerrar panel</button><button data-act="end-task">Marcar completada</button><button data-act="abort-task">Marcar abandonada</button>
  <p>Preparar habilita las condiciones de inicio. Alt+Mayús+T inicia o finaliza manualmente sin abrir paneles. En condiciones por clic, el clic de inicio pertenece a la tarea; la trayectoria anterior a ese inicio no se incluye. El estado armado aparece en Resumen.</p>
  ${table(['Tarea','Método','Secuencia','Estimación (s)'],estimates.map(r=>[r.task,r.method,r.sequence,fmt(r.estimate.total_s)]))}
  ${table(['Tarea/método','Estado','KLM (s)','Real (s)','|Diferencia| (s)','Diferencia (%)','Razón estimado/real','Acciones esperadas','Observadas','Adicionales','Omitidas'],a.tasks.map(r=>[r.task+' / '+r.method,r.status,fmt(r.classic.total_s),fmt(r.real_s),fmt(r.difference?.absolute_s),fmt(r.difference?.percent),fmt(r.efficiency_ratio),r.actions.expected,r.actions.observed,r.actions.extra,r.actions.missing]))}
  ${table(['Tarea','Esperada','Observada','R bloqueante observado (s)'],a.tasks.map(r=>[r.task,r.expected_sequence,r.observed_sequence,fmt(r.blocking_s)]))}
  ${bars(a.tasks.map(r=>({label:r.task+' / '+r.method,values:[{name:'Estimado (s)',value:r.classic.total_s},{name:'Real (s)',value:r.real_s}]})),'Estimación frente a ejecución real')}
  ${bars(estimates.map(r=>({label:r.task+' / '+r.method,values:Object.entries(r.estimate.breakdown).map(([name,value])=>({name:name+' (s)',value}))})),'Distribución del tiempo estimado por operador')}
  ${comparison()}
  <p>Las acciones adicionales se calculan por alineación de K/B/P, no restando ciegamente conteos. M/H no forman parte de esa comparación; R se presenta por separado. Diferencia porcentual = (real−estimado)/estimado×100. La razón estimado/real es descriptiva, no una puntuación de usabilidad. Una diferencia no demuestra un problema de usabilidad: KLM supone experiencia, rutina y ejecución sin errores. Interrupciones (salvo el scroll normal) y abandonos quedan en el JSON y no entran en promedios de tareas completadas.</p>`;
 }
 function allResults(){let sessions=[];try{sessions=Store.loadAll().sessions;}catch{}const byId=new Map(sessions.map(s=>[s.id,s]));byId.set(E.session.id,E.session);return [...byId.values()].flatMap(s=>{try{const a=C.fittsAnalysis(s.fitts);return s.runs.map(r=>C.taskResult(r,s.tasks.find(t=>t.id===r.task_id),a.models)).filter(Boolean);}catch{return [];}});}
 function comparison(){const rows=C.aggregateTasks(allResults());return `<h3>Comparación por participante y método (sesiones de este navegador)</h3>${table(['Tarea','Método','Participante','Condiciones','n completadas','Real medio (s)','KLM medio (s)'],rows.map(r=>[r.task,r.method,r.pid,r.context,r.n,fmt(r.real_s),fmt(r.estimated_s)]))}${bars(rows.map((r,i)=>({label:(i+1)+'. '+r.task+' / '+r.method+' / '+r.pid,values:[{name:'Real medio (s)',value:r.real_s},{name:'KLM medio (s)',value:r.estimated_s}]})),'Participantes y métodos alternativos (orden de la tabla)')}`;}
 function hybrid(){const a=E.analyse();return `<h2>KLM-Fitts</h2><p>Pᵢ = a + b·log₂(1 + Dᵢ/Wᵢ). No se usan coeficientes predeterminados. Se requieren al menos 12 selecciones operacionales acertadas, cuatro ID distintos, rango ≥1 bit, a ≥0, b >0 y R² ≥0,50, del mismo participante, dispositivo mouse y condiciones de pantalla. No se extrapola fuera del rango de ID.</p><p>Las geometrías de cada P se configuran antes de iniciar la tarea. Usar las mismas selecciones para ajustar y evaluar es una comparación exploratoria, no validación independiente. Reserva ensayos separados para validar.</p>${table(['Tarea / método','KLM clásico (s)','KLM-Fitts (s)','Real (s)','Δ absoluto híbrido (s)','Motivo si no disponible'],a.tasks.map(r=>[r.task+' / '+r.method,fmt(r.classic.total_s),fmt(r.hybrid.total_s),fmt(r.real_s),fmt(r.hybrid_difference?.absolute_s),r.hybrid.available?'Disponible (exploratorio)':r.hybrid.reason]))}${bars(a.tasks.filter(r=>r.hybrid.available).map(r=>({label:r.task+' / '+r.method,values:[{name:'KLM clásico (s)',value:r.classic.total_s},{name:'KLM-Fitts (s)',value:r.hybrid.total_s},{name:'Real (s)',value:r.real_s}]})),'Comparación de variantes con el tiempo real')}`;}
 function exports(){return `<h2>Exportación de resultados</h2><p>Los CSV conservan identificadores y tiempos Unix ms; posiciones y dimensiones en píxeles CSS. El JSON contiene datos originales y procesados, tareas, acciones, mirada y razones de invalidez. Las celdas de texto potencialmente ejecutables se neutralizan para hojas de cálculo.</p>${[['json','Sesión completa JSON'],['raw','Fitts original CSV'],['fitts','Fitts procesado CSV'],['elements','Fitts por elemento CSV'],['models','Modelos Fitts CSV'],['klm','Resultados KLM / KLM-Fitts CSV'],['actions','Acciones originales CSV'],['tasks','Configuración de tareas JSON'],['operators','Operadores por tarea CSV'],['participants','Promedios por participante CSV']].map(([id,name])=>`<button data-export="${id}">${name}</button>`).join('')}<h3>Sesiones guardadas (incluidas incompletas)</h3><div id="ev-saved"></div><p>Para usar la misma configuración con otro participante, exporta las tareas e impórtalas en su sesión. No compartas un ID de participante para personas diferentes.</p><label>Importar sesión JSON para comparación local<input type="file" id="ev-import-session" accept="application/json,.json"></label>`;}
 function render(){
  if(!panel.open)return;
  // Never replace an evaluator's form while they are configuring a task.
  const names=['Resumen general','Atención visual','Ley de Fitts','KLM','KLM-Fitts','Exportación de resultados'];
  panel.querySelector('#ev-eye-tools').hidden=tab!==1;
  root.webgazer?.showVideoPreview(tab===1&&E.session.methods.eye);
  panel.querySelectorAll('[data-tab]').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.tab)===tab)));
  status.textContent=`${E.session.pid} · ${E.session.status} · ${E.activeRun?'Tarea en curso':E.armed?'Tarea preparada':'Sin tarea activa'}${E.persistenceError?' · '+E.persistenceError:''}`;
  content.innerHTML=[summary,attention,fitts,klm,hybrid,exports][tab]();content.setAttribute('aria-label',names[tab]);
  if(tab===5){try{const all=Store.loadAll();content.querySelector('#ev-saved').innerHTML=table(['Sesión','Participante','Estado','Descarga'],all.sessions.map(s=>[s.id,s.pid,s.status,'Exportar mediante JSON local']));const list=document.createElement('div');for(const s of all.sessions){const b=document.createElement('button');b.textContent=`Descargar ${s.pid} (${s.id.slice(0,8)})`;b.onclick=()=>download(s,`sesion_${s.id}.json`);list.append(b);}content.querySelector('#ev-saved').append(list);}catch{error.textContent='Almacenamiento local no disponible.';}}
 }
 function download(data,name,csv=false){const text=csv?C.csv(data):JSON.stringify(data,null,2),a=document.createElement('a'),url=URL.createObjectURL(new Blob([text],{type:csv?'text/csv;charset=utf-8':'application/json'}));a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 function exportRows(type){
  const s=E.exportData(),a=s.analysis;
  if(type==='json')return download(s,`sesion_${s.id}.json`);
  if(type==='tasks')return download(s.tasks,`tareas_${s.id}.json`);
  const tasks=a.tasks.map(r=>({session_id:s.id,pid:s.pid,...r,estimated_s:r.classic.total_s,hybrid_s:r.hybrid.available?r.hybrid.total_s:null,absolute_difference_s:r.difference?.absolute_s,percent_difference:r.difference?.percent,expected_actions:r.actions.expected,observed_actions:r.actions.observed,extra_actions:r.actions.extra,missing_actions:r.actions.missing}));
  const operators=s.tasks.flatMap(t=>t.methods.flatMap(m=>m.sequence.map((op,index)=>({task_id:t.id,task:t.name,method_id:m.id,method:m.name,index:index+1,operator:op,reference_s:({...C.defaults,...t.times,...m.times})[op],observable:'KBP'.includes(op)}))));
  const flatten=rows=>rows.map(r=>({...r,start_x:r.start?.x,start_y:r.start?.y,end_x:r.end?.x,end_y:r.end?.y,target_left:r.rect?.left,target_top:r.rect?.top,target_width:r.rect?.width,target_height:r.rect?.height,viewport_width:r.viewport?.width,viewport_height:r.viewport?.height,screen_width:r.screen?.width,screen_height:r.screen?.height}));
  const map={raw:flatten(s.fitts),fitts:flatten(a.fitts.rows),elements:a.fitts.elements,models:a.fitts.models,klm:tasks,actions:s.actions,operators,participants:C.aggregateTasks(allResults())};
  download(map[type]||[],`${type}_${s.id}.csv`,true);
 }
 function editorTask(){const form=content.querySelector('#ev-task-form'),data=new FormData(form),times={};for(const op of Object.keys(C.defaults))times[op]=Number(data.get('time_'+op));return {name:data.get('name'),description:data.get('description'),start:{type:data.get('start_type'),selector:data.get('start_selector')},end:{type:data.get('end_type'),selector:data.get('end_selector')},times,methods:[...form.querySelectorAll('.ev-method')].map(m=>({name:m.querySelector('.ev-method-name').value,sequence:m.querySelector('.ev-method-seq').value,pointing:JSON.parse(m.querySelector('.ev-pointing').value||'[]')}))};}
 opener.onclick=()=>{document.getElementById('toolbar-menu')?.hidePopover?.();panel.showModal();E.capture.reset();if(E.activeRun)E.activeRun.interruptions.push({reason:'evaluator_panel',t:E.now()});E.save();render();};
 panel.addEventListener('close',()=>{E.capture.reset();root.webgazer?.showVideoPreview(false);});
 panel.addEventListener('click',async event=>{
  const b=event.target.closest('button');if(!b)return;
  error.textContent='';
  try{
   if(b.dataset.tab!==undefined){tab=Number(b.dataset.tab);E.save();render();return;}
   if(b.dataset.export){exportRows(b.dataset.export);return;}
   if(!b.dataset.act)return;
    if(E.session.status!=='activa'&&!['close','refresh','heatmap','replay'].includes(b.dataset.act))throw Error('La sesión finalizada es de solo lectura. Puedes consultar y exportar resultados.');
   switch(b.dataset.act){
    case 'device':E.setDeviceProfile(content.querySelector('#ev-device').value,content.querySelector('#ev-conditions').checked);break;
    case 'refresh':E.save();break;
    case 'close':panel.close();return;
    case 'finish-session':E.close();panel.close();return;
     case 'heatmap':panel.close();root.GazeHeatmap.open(E.exportData());return;
     case 'record':panel.close();E.recorder.request();return;
     case 'replay':panel.close();await root.SessionReplay.open(E.exportData());return;
    case 'goal':E.capture.setGoal(content.querySelector('#ev-goal').value);E.record('goal_defined',{selector:E.capture.goal});break;
    case 'clear-goal':E.capture.setGoal(null);break;
    case 'add-method':content.querySelector('#ev-methods').insertAdjacentHTML('beforeend',methodEditor(content.querySelectorAll('.ev-method').length));return;
    case 'copy-pointing':{const field=b.closest('.ev-method'),n=C.parseSequence(field.querySelector('.ev-method-seq').value).filter(x=>x==='P').length;const rows=E.session.fitts.filter(r=>r.quality==='operacional'&&r.success).slice(-n);if(!n||rows.length<n)throw Error('Faltan selecciones operacionales para los P de este método.');field.querySelector('.ev-pointing').value=JSON.stringify(rows.map(r=>({start:r.start,rect:r.rect,context:r.context})),null,2);return;}
    case 'arm':{const [task,method]=content.querySelector('#ev-run-choice').value.split('|');E.armTask(task,method);break;}
    case 'start-task':{const [task,method]=content.querySelector('#ev-run-choice').value.split('|');panel.close();E.startTask(task,method);return;}
    case 'end-task':E.finishTask('completada');break;
    case 'abort-task':E.finishTask('abandonada');break;
    default:return;
   }render();
  }catch(e){error.textContent=e.message;}
 });
 panel.addEventListener('change',async event=>{
  const el=event.target;
  try{
   if(el.dataset.method){if(el.dataset.method==='eye'&&el.checked)panel.close();await E.setMethod(el.dataset.method,el.checked);render();}
   if(el.id==='ev-import-task'){const value=JSON.parse(await el.files[0].text());for(const task of Array.isArray(value)?value:[value])E.putTask(task);render();}
   if(el.id==='ev-import-session'){
    const s=JSON.parse(await el.files[0].text());
    if(s.version!==1||typeof s.id!=='string'||s.id===E.session.id||!Array.isArray(s.tasks)||!Array.isArray(s.runs)||!Array.isArray(s.fitts))throw Error('Sesión inválida o con el mismo ID que la sesión activa.');
    if(localStorage.getItem('iajedrez:evaluation:'+s.id)!==null)throw Error('Ya existe una sesión con ese ID. La importación no sobrescribe resultados guardados.');
    for(const r of s.runs)if(!s.tasks.some(t=>t.id===r.task_id))throw Error('La sesión contiene tareas sin configuración.');
    if(!Store.save(s).ok)throw Error('No se pudo guardar la sesión importada.');render();
   }
  }catch(e){if(!panel.open){panel.showModal();render();}error.textContent=e.message;if(el.dataset.method)el.checked=E.session.methods[el.dataset.method];}
 });
 panel.addEventListener('submit',event=>{if(event.target.id!=='ev-task-form')return;event.preventDefault();try{E.putTask(editorTask());render();}catch(e){error.textContent=e.message;}});
 panel.addEventListener('input',event=>{if(!event.target.closest('#ev-task-form'))return;try{const task=editorTask();const text=task.methods.map(m=>`${m.name}: ${fmt(C.klmEstimate(m,task.times).total_s)} s`).join(' · ');content.querySelector('#ev-preview').textContent=text;}catch{content.querySelector('#ev-preview').textContent='Revisa la secuencia y los tiempos.';}});
 const shortcuts=new AbortController();
 window.addEventListener('keydown',event=>{if(event.altKey&&event.shiftKey&&event.code==='KeyT'&&!panel.open){event.preventDefault();try{if(E.activeRun)E.finishTask('completada');else E.startTask();}catch(e){alert(e.message);}}},{signal:shortcuts.signal});
 E.subscribe(()=>{if(E.session.status==='finalizada')shortcuts.abort();});
 E.subscribe(()=>{if(refreshTimer)return;refreshTimer=setTimeout(()=>{refreshTimer=null;if(panel.open&&tab!==3&&document.activeElement?.closest('#evaluation-panel')===null)render();},500);});
})(window);
