(function(root){
 'use strict';
 const C=root.GazeHeatmapCore,esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 let active=null;
 const style=document.createElement('link');style.rel='stylesheet';style.href='/static/gaze-heatmap.css?v=final-1';document.head.append(style);
 function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);}
 async function frame(session,id){const live=root.IHCEvaluation;if(live?.session.id===session.id)return live.gazeContext.frame(id);return root.GazeViews.getFrame(session.id,id);}
 function xml(text){return String(text).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));}
 function wrap(ctx,text,width){const lines=[];let line='';for(const word of text.split(' ')){const next=line?line+' '+word:word;if(line&&ctx.measureText(next).width>width){lines.push(line);line=word;}else line=next;}if(line)lines.push(line);return lines;}
 function documentHTML(session,view,html){return `<!doctype html><html class="${esc(view.state.classes||'')}" style="${esc(view.state.root_style||'')}"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:"><style>${session.gaze_views.css.replace(/<\/style/gi,'<\\/style')}</style></head>${html}</html>`;}
 function paint(canvas,session,view,mode,analysis){
  canvas.width=view.viewport.width;canvas.height=view.viewport.height;
  const ctx=canvas.getContext('2d');ctx.clearRect(0,0,canvas.width,canvas.height);
  if(mode==='regions'){
   const max=Math.max(0,...Object.values(analysis.regions));
   for(const region of view.regions){const value=analysis.regions[region.name]||0;if(!value||!max)continue;const [r,g,b]=C.color(value/max),box=region.visible;ctx.fillStyle=`rgba(${r},${g},${b},.75)`;ctx.fillRect(box.left,box.top,Math.max(0,box.right-box.left),Math.max(0,box.bottom-box.top));ctx.font='bold 14px system-ui';ctx.strokeStyle='white';ctx.lineWidth=4;const text=`${region.name}: ${(value/1000).toFixed(2)} s`;ctx.strokeText(text,box.left+8,box.top+20);ctx.fillStyle='#142339';ctx.fillText(text,box.left+8,box.top+20);}
   return max;
  }
   const global=mode==='global',density=C.density(global?C.screenPoints(analysis.points,session.gaze_views?.views):analysis.points,global?C.screenSize:canvas.width,global?C.screenSize:canvas.height,{cell:global?8:4}),max=global?C.globalScaleMs:density.max_ms,small=document.createElement('canvas');small.width=density.width;small.height=density.height;
  const context=small.getContext('2d'),image=context.createImageData(small.width,small.height);
   for(let i=0;i<density.data.length;i++){if(global){image.data.set(C.globalHeatPixel(density.data[i]),i*4);continue;}const ratio=max?density.data[i]/max:0;if(ratio<.005)continue;const rgb=C.color(ratio);for(let j=0;j<3;j++)image.data[i*4+j]=rgb[j];image.data[i*4+3]=Math.round(235*Math.min(1,1.6*Math.sqrt(ratio)));}
   context.putImageData(image,0,0);ctx.imageSmoothingEnabled=true;ctx.drawImage(small,0,0,canvas.width,canvas.height);return max;
 }
 function open(initial){
  if(root.IHCEvaluation?.session.status==='activa'&&(!initial.server_archive||root.IHCEvaluation.session.usability))throw Error('Finaliza la evaluación actual antes de visualizar mapas de calor.');
  active?.close();
  const previousFilter=document.documentElement.style.filter;document.documentElement.style.filter='';
  let sessions=[];try{sessions=root.EvaluationStore.loadAll().sessions.filter(s=>s.status==='finalizada');}catch{}
  const byId=new Map(sessions.map(s=>[s.id,s]));byId.set(initial.id,initial);sessions=[...byId.values()];
   let session=initial,task='all',mode='global',viewId=null,view=null,analysis=null,html=null,max=0,revision=0,fixationSession=null,fixations=[],selectedFixations=[];
  const abort=new AbortController(),stage=document.createElement('div'),panel=document.createElement('aside');
  const taskFilter=()=>task==='all'||task==='none'?task:{id:task.slice(5)};
  stage.id='gaze-review-stage';stage.dataset.evaluationUi='';stage.innerHTML='<div class="gh-scene"><iframe sandbox title="Vista registrada de la interfaz real de IAjedrez"></iframe><canvas aria-label="Mapa de calor de mirada ponderado por tiempo"></canvas></div>';
  panel.id='gaze-review-controls';panel.dataset.evaluationUi='';panel.setAttribute('aria-label','Resultados finales de mirada');
  panel.innerHTML=`<details open><summary>Mapa final de mirada</summary><p>Vista registrada de IAjedrez. No es un mapa de clics.</p><label>Sesión<select id="gh-session">${sessions.map(s=>`<option value="${esc(s.id)}">${esc(s.pid)} · ${esc(s.id.slice(0,8))}</option>`).join('')}</select></label><label>Tarea<select id="gh-task"></select></label><label>Representación<select id="gh-mode"><option value="pixels">Mirada en una vista concreta</option><option value="regions">General por regiones</option></select></label><label>Vista / estado<select id="gh-view"></select></label><label><input type="checkbox" id="gh-visible" checked> Mostrar mapa</label><label>Opacidad <output id="gh-opacity-value">65 %</output><input type="range" id="gh-opacity" min="5" max="100" value="65"></label><div class="gh-gradient" aria-label="Escala de intensidad de azul (menor) a rojo (mayor)"></div><p id="gh-legend"></p><p id="gh-quality"></p><p id="gh-warning" role="status"></p><div id="gh-regions"></div><button id="gh-png">Descargar PNG: interfaz + mapa</button><button id="gh-csv">Descargar mirada original CSV</button><button id="gh-close">Cerrar visualización</button></details>`;
   document.body.append(stage,panel);const $=id=>panel.querySelector('#'+id),scene=stage.querySelector('.gh-scene'),iframe=stage.querySelector('iframe'),canvas=stage.querySelector('canvas');
   $('gh-mode').insertAdjacentHTML('afterbegin','<option value="global">Acumulado global · toda la sesión (pantalla relativa)</option>');$('gh-mode').value=mode;
   panel.querySelector('details>p').textContent='Mirada válida, no clics. El modo global combina posiciones relativas de pantalla; el modo por vista conserva el contenido registrado.';
  canvas.className='gh-heatmap';const scanCanvas=document.createElement('canvas');scanCanvas.className='gh-scanpath';scanCanvas.setAttribute('aria-label','Recorrido numerado de fijaciones estimadas');scene.append(scanCanvas);
  $('gh-visible').closest('label').insertAdjacentHTML('beforebegin','<label>Capas<select id="gh-layers"><option value="heat">Solo mapa de calor</option><option value="scan">Solo recorrido numerado</option><option value="both">Calor + recorrido numerado</option></select></label><p id="gh-scan-info"></p>');
  $('gh-csv').insertAdjacentHTML('afterend','<button id="gh-fixations-csv">Descargar fijaciones estimadas CSV</button>');
  $('gh-png').insertAdjacentHTML('afterend','<button id="gh-batch">Exportar mapas por tarea (PNG)</button>');
  $('gh-batch').onclick=async()=>{try{$('gh-batch').disabled=true;for(const t of C.sessionTasks(session))download(await exportTaskPNG(session,t.id),`heatmap_${t.id}.png`);}catch(error){$('gh-warning').textContent=error.message;}finally{$('gh-batch').disabled=false;}};
  function best(){const totals=new Map();for(const p of C.analyse(session,{task:taskFilter()}).points)totals.set(p.view_id,(totals.get(p.view_id)||0)+p.weight_ms);return [...totals].sort((a,b)=>b[1]-a[1])[0]?.[0]||session.gaze_views?.views?.[0]?.id||null;}
  function choices(){
   $('gh-session').value=session.id;
   $('gh-task').innerHTML='<option value="all">Todas las tareas</option><option value="none">Fuera de una tarea</option>'+C.sessionTasks(session).map(t=>`<option value="task:${esc(t.id)}">${esc(t.name)}</option>`).join('');$('gh-task').value=task;
   $('gh-view').innerHTML='<option value="all">Todas las vistas (solo regiones)</option>'+(session.gaze_views?.views||[]).map(v=>`<option value="${esc(v.id)}">${esc(v.id+' · '+v.label)} · scroll ${Math.round(v.scroll.containers.find(c=>c.selector==='#results')?.top||0)}</option>`).join('');
   if(!viewId)viewId=best();$('gh-view').value=viewId||'all';
  }
  function fit(){if(!view)return;const scale=Math.min(innerWidth/view.viewport.width,innerHeight/view.viewport.height);Object.assign(scene.style,{width:view.viewport.width+'px',height:view.viewport.height+'px',transform:`scale(${scale})`,left:(innerWidth-view.viewport.width*scale)/2+'px',top:(innerHeight-view.viewport.height*scale)/2+'px'});}
   function opacity(){const layers=mode!=='pixels'?'heat':$('gh-layers').value;canvas.style.opacity=Number($('gh-opacity').value)/100;$('gh-opacity-value').textContent=$('gh-opacity').value+' %';canvas.hidden=!$('gh-visible').checked||layers==='scan';scanCanvas.hidden=!$('gh-visible').checked||layers==='heat';}
  async function render(){
   const current=++revision;scene.hidden=true;$('gh-warning').textContent='Preparando mapa…';$('gh-png').disabled=true;
     analysis=C.analyse(session,{task:taskFilter(),view:mode==='global'?'all':mode==='regions'?(viewId||'all'):viewId});
    analysis.low_quality ||= root.EyeTrackCore.calibrationAssessment(analysis.calibration_error_px,session.gaze_views?.views?.find(v=>v.id===viewId)?.viewport).low_quality;
   if(fixationSession!==session){fixations=root.GazeScanpath.estimate(C.analyse(session).points);fixationSession=session;}
    selectedFixations=mode!=='pixels'?[]:root.GazeScanpath.select(fixations,{view:viewId,task:taskFilter()});
    $('gh-layers').disabled=mode!=='pixels';$('gh-view').disabled=mode==='global';iframe.title=mode==='global'?'Pantalla relativa acumulada de toda la evaluación':'Vista registrada de la interfaz real de IAjedrez';
    $('gh-scan-info').textContent=mode!=='pixels'?'El recorrido numerado requiere una vista concreta, no el resumen entre vistas.':`${selectedFixations.length} fijaciones estimadas · números = orden global de la sesión; tamaño = duración. Agrupación por dispersión ≤100 px y duración ≥150 ms. No son fijaciones medidas con precisión profesional.`;
   const views=session.gaze_views?.views||[];view=views.find(v=>v.id===viewId)||views.find(v=>v.id===best())||null;
   const error=analysis.calibration_error_px;
   $('gh-quality').textContent=`Calibración: ${error===null?'sin error válido registrado':error.toFixed(1)+' px'} · ${analysis.valid_samples} muestras válidas · ${analysis.excluded_samples} excluidas · Sesión: ${((analysis.session_duration_ms||0)/1000).toFixed(1)} s · Atención estimada: ${(analysis.attention_ms/1000).toFixed(2)} s.`;
   $('gh-regions').innerHTML=Object.entries(analysis.regions).map(([name,ms])=>`<div>${esc(name)}: <strong>${(ms/1000).toFixed(2)} s</strong></div>`).join('');
   const warnings=[];if(analysis.low_quality)warnings.push('Advertencia: calibración insuficiente o desconocida. Este mapa no garantiza precisión.');if(session.gaze_views?.storage_error)warnings.push(session.gaze_views.storage_error);if(session.gaze_views?.capture_error)warnings.push(session.gaze_views.capture_error);if(root.IHCEvaluation?.session.id===session.id&&root.IHCEvaluation.persistenceError)warnings.push(root.IHCEvaluation.persistenceError);if(!analysis.points.length)warnings.push('No hay intervalos de mirada válidos para este filtro.');
   if(!view){stage.hidden=true;$('gh-warning').textContent=warnings.concat('La sesión no contiene vistas registradas; no se superponen coordenadas antiguas sin contexto.').join(' ');return;}
    let nextHTML;if(mode==='global'){nextHTML='<body xmlns="http://www.w3.org/1999/xhtml" style="position:relative;display:block;margin:0;width:'+view.viewport.width+'px;height:'+view.viewport.height+'px;background:#f5f8fc"><p style="position:absolute;top:12px;left:16px;margin:0;color:#19314f;font:14px system-ui">Pantalla relativa · toda la evaluación · no representa una vista concreta</p></body>';}else{try{nextHTML=await frame(session,view.id);}catch{nextHTML=null;}}
   if(current!==revision)return;
   html=nextHTML;
   if(!html){stage.hidden=true;$('gh-warning').textContent=warnings.concat('No se encontró la instantánea local de esta vista. El CSV sigue disponible.').join(' ');return;}
   stage.hidden=false;iframe.onload=()=>{if(current===revision)scene.hidden=false;};iframe.srcdoc=documentHTML(session,view,html);Object.assign(iframe.style,{width:view.viewport.width+'px',height:view.viewport.height+'px'});max=paint(canvas,session,view,mode,analysis);scanCanvas.width=canvas.width;scanCanvas.height=canvas.height;root.GazeScanpath.draw(scanCanvas.getContext('2d'),selectedFixations);fit();opacity();
    $('gh-legend').textContent=`Azul → rojo: 0 → ${(max/1000).toFixed(2)} s ${mode==='global'?'de densidad; escala logarítmica fija (miradas breves visibles), rojo saturado desde 5 s. Posiciones relativas entre módulos y tamaños de viewport, no piezas ni textos.':mode==='regions'?'por región. Las regiones pueden sumar vistas distintas; no se mezclan posiciones.':'de densidad temporal máxima (kernel 40 px). Escala relativa a este filtro.'}`;
    $('gh-png').textContent=mode==='global'?'Descargar PNG: acumulado global':'Descargar PNG: interfaz + mapa';
    $('gh-warning').textContent=(mode==='global'?'Acumula toda la sesión sin separar módulos, vistas ni scroll. Fondo neutro: no atribuir este mapa a un tablero o texto concreto. ':'')+(warnings.join(' ')||'Solo coordenadas válidas de mirada; calibración, validación, paneles del evaluador y transiciones excluidos.');$('gh-png').disabled=false;
  }
   $('gh-session').onchange=()=>{session=byId.get($('gh-session').value);task='all';mode='global';viewId=null;$('gh-mode').value=mode;choices();render();};
  $('gh-task').onchange=()=>{task=$('gh-task').value;viewId=mode==='regions'?'all':best();choices();render();};
  $('gh-mode').onchange=()=>{mode=$('gh-mode').value;viewId=mode==='regions'?'all':best();choices();render();};
  $('gh-view').onchange=()=>{viewId=$('gh-view').value;if(viewId==='all'){mode='regions';$('gh-mode').value=mode;}render();};
  $('gh-opacity').oninput=opacity;$('gh-visible').onchange=opacity;
  $('gh-layers').onchange=opacity;
  $('gh-fixations-csv').onclick=()=>download(new Blob([root.EvaluationCore.csv(selectedFixations.map(f=>({...f,session_id:session.id,kind:'estimated_fixation',min_duration_ms:150,dispersion_px:100})))],{type:'text/csv;charset=utf-8'}),`fijaciones_estimadas_${session.id}_${viewId}.csv`);
  $('gh-csv').onclick=()=>download(new Blob([root.EvaluationCore.csv(C.csv(session))],{type:'text/csv;charset=utf-8'}),`mirada_original_${session.id}.csv`);
  $('gh-png').onclick=async()=>{
   try{
    $('gh-png').disabled=true;
    const exp={session,view,analysis,task,mode,max,html,visible:!canvas.hidden,scanVisible:!scanCanvas.hidden,opacity:Number($('gh-opacity').value)/100};
    const layer=document.createElement('canvas');layer.width=canvas.width;layer.height=canvas.height;layer.getContext('2d').drawImage(canvas,0,0);
    const scanLayer=document.createElement('canvas');scanLayer.width=scanCanvas.width;scanLayer.height=scanCanvas.height;scanLayer.getContext('2d').drawImage(scanCanvas,0,0);
    const w=exp.view.viewport.width,h=exp.view.viewport.height,classes=esc(exp.view.state.classes||'');
    const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><foreignObject width="100%" height="100%"><html xmlns="http://www.w3.org/1999/xhtml" class="${classes}" style="${esc(exp.view.state.root_style||'')}"><head><style>${xml(exp.session.gaze_views.css)}</style></head>${exp.html}</html></foreignObject></svg>`;
    const image=new Image();await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(Error('El navegador no pudo rasterizar esta vista.'));image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);});
    const output=document.createElement('canvas'),ctx=output.getContext('2d');ctx.font='13px system-ui';
     const lines=[...wrap(ctx,`Mirada · ${exp.session.pid} · ${exp.session.id} · ${exp.mode==='global'?'GLOBAL: pantalla relativa entre módulos, no piezas/textos':exp.view.id} · tarea: ${exp.task}`,w-24),...wrap(ctx,`Calibración: ${errorText(exp.analysis.calibration_error_px)} · ${exp.analysis.valid_samples} muestras · atención: ${(exp.analysis.attention_ms/1000).toFixed(2)} s${exp.analysis.low_quality?' · CALIDAD INSUFICIENTE':''}`,w-24)];
    if(exp.scanVisible)lines.push(...wrap(ctx,'Recorrido numerado: fijaciones ESTIMADAS · orden global · tamaño por duración · dispersión ≤100 px / mínimo 150 ms',w-24));
     const legend=wrap(ctx,`0 → ${(exp.max/1000).toFixed(2)} s · ${exp.mode==='global'?'global continuo; escala logarítmica fija, rojo saturado desde 5 s':exp.mode==='regions'?'general por regiones':'densidad temporal, vista registrada'} · opacidad ${Math.round(exp.opacity*100)}%${exp.visible?'':' · CALOR OCULTO'}`,w-24),footer=Math.max(100,18*(lines.length+legend.length)+44);
    output.width=w;output.height=h+footer;ctx.fillStyle='#fff';ctx.fillRect(0,0,w,output.height);ctx.drawImage(image,0,0);
    if(exp.visible){ctx.globalAlpha=exp.opacity;ctx.drawImage(layer,0,0);ctx.globalAlpha=1;}
    if(exp.scanVisible)ctx.drawImage(scanLayer,0,0);
    ctx.fillStyle='#142339';ctx.font='13px system-ui';let y=h+20;for(const line of lines){ctx.fillText(line,12,y);y+=18;}
    const gradient=ctx.createLinearGradient(12,0,212,0);for(let i=0;i<=4;i++){const c=C.color(i/4);gradient.addColorStop(i/4,`rgb(${c.join(',')})`);}ctx.fillStyle=gradient;ctx.fillRect(12,y,Math.min(200,w-24),14);ctx.fillStyle='#142339';y+=32;for(const line of legend){ctx.fillText(line,12,y);y+=18;}
    const blob=await new Promise(resolve=>output.toBlob(resolve,'image/png'));if(!blob)throw Error('No se pudo exportar el PNG.');download(blob,`mapa_mirada_${exp.session.id}_${exp.view.id}.png`);
   }catch(e){$('gh-warning').textContent='No se pudo exportar el PNG: '+e.message;}finally{$('gh-png').disabled=false;}
  };
  const close=()=>{revision++;abort.abort();stage.remove();panel.remove();document.documentElement.style.filter=previousFilter;if(active?.panel===panel)active=null;};$('gh-close').onclick=close;
  window.addEventListener('resize',fit,{signal:abort.signal});active={close,panel};choices();render();if(root.IHCEvaluation?.session.id===initial.id)root.IHCEvaluation.gazeContext?.flush().then(()=>{if(panel.isConnected&&initial.gaze_views.storage_error)render();});return active;
 }
 function errorText(value){return value===null?'desconocida':value.toFixed(1)+' px';}
 async function exportTaskPNG(session,taskId){
  const whole=C.analyse(session,{task:{id:taskId}}),totals=new Map();if(root.UsabilityArtifacts&&session.usability){whole.points=session.usability.runs.filter(r=>r.task_id===taskId).flatMap(r=>root.UsabilityArtifacts.pointsForRun(session,r,whole.points));whole.attention_ms=whole.points.reduce((n,p)=>n+p.weight_ms,0);}for(const p of whole.points)totals.set(p.view_id,(totals.get(p.view_id)||0)+p.weight_ms);
  const dominant=[...totals].sort((a,b)=>b[1]-a[1])[0]?.[0],view=(session.gaze_views?.views||[]).find(v=>v.id===dominant),w=view?.viewport.width||1000,h=view?.viewport.height||600,canvas=document.createElement('canvas');canvas.width=w;canvas.height=h+(w<600?400:180);const ctx=canvas.getContext('2d');ctx.fillStyle='#f5f8fc';ctx.fillRect(0,0,w,canvas.height);let background=false;
  if(view){const html=await frame(session,view.id);if(html){const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><foreignObject width="100%" height="100%"><html xmlns="http://www.w3.org/1999/xhtml" class="${esc(view.state.classes||'')}" style="${esc(view.state.root_style||'')}"><head><style>${xml(session.gaze_views.css)}</style></head>${html}</html></foreignObject></svg>`,image=new Image();await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(Error('No se pudo rasterizar la vista dominante de '+taskId));image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);});ctx.drawImage(image,0,0);background=true;}}
  if(view){const layer=document.createElement('canvas');paint(layer,session,view,'pixels',{...whole,points:whole.points.filter(p=>p.view_id===dominant)});ctx.globalAlpha=.65;ctx.drawImage(layer,0,0);ctx.globalAlpha=1;}
  ctx.fillStyle='#19314f';ctx.font='14px system-ui';const low=root.EyeTrackCore.calibrationAssessment(whole.calibration_error_px,view?.viewport).low_quality,text=[`${session.pid} · ${taskId} · atención válida de la tarea: ${(whole.attention_ms/1000).toFixed(2)} s`,`${totals.size} vistas; se muestra solo la dominante (${dominant||'ninguna'}). No se superponen contenidos incompatibles.`,background?'Fondo: instantánea registrada. Las demás vistas permanecen en CSV y en el global.':'Sin instantánea dominante disponible: fondo neutro. No se inventa atención.',`Calibración: ${errorText(whole.calibration_error_px)}${low?' · CALIDAD BAJA O DESCONOCIDA':''}. Webcam: no garantiza precisión por casilla.`];let y=h+24;for(const line of text)for(const row of wrap(ctx,line,w-24)){ctx.fillText(row,12,y);y+=22;}
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('No se pudo crear PNG.')),'image/png'));
 }
 root.GazeHeatmap={open,exportTaskPNG,close:()=>active?.close()};
})(window);
