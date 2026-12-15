(function(root){
 'use strict';
 if(new URLSearchParams(location.search).get('evaluation')!=='1')return;
 const E=root.IHCEvaluation,P=root.UsabilityProtocol,C=root.UsabilityProtocolCore,bridge=root.IAjedrezEvaluation;
 if(!E||!bridge)return;
 let selected='tarea1',noticeTimer;
 function flash(text){let el=document.getElementById('protocol-notice');if(!el){el=document.createElement('aside');el.id='protocol-notice';el.dataset.evaluationUi='';el.setAttribute('role','status');Object.assign(el.style,{position:'fixed',right:'12px',top:'12px',zIndex:100005,padding:'8px 12px',background:'#18314f',color:'white',borderRadius:'6px',font:'13px system-ui',pointerEvents:'none',maxWidth:'380px'});document.body.append(el);}el.textContent=text;el.hidden=false;clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>el.hidden=true,1400);}
 function save(){E.refreshCapture();E.save();}
 function begin(participant){if(E.session.usability)throw Error('Esta sesión ya tiene participante. Finaliza, guarda y recarga para el siguiente.');if(!bridge.ready())throw Error('Espera a que cargue la partida.');if(!/^[A-Za-z0-9_-]{1,16}$/.test(participant.pid))throw Error('PID: 1–16 letras, números, _ o -.');if(E.activeRun)throw Error('Finaliza primero la tarea KLM.');E.session.pid=participant.pid;E.capture.pid=participant.pid;
  E.session.usability={version:1,participant,game:new URLSearchParams(location.search).get('game')||'entrevista',tasks:P.tasks.map(t=>({...t})),runs:[]};
  try{const key='iajedrez:participant:'+participant.pid+':sessions',ids=JSON.parse(localStorage.getItem(key)||'[]');localStorage.setItem(key,JSON.stringify([...new Set([...ids,E.session.id])]));}catch{flash('No se pudo respaldar el índice local; exporta antes de cerrar.');}
  E.protocol=C.create({data:E.session.usability,tasks:P.tasks,now:E.now,emit:E.record,context:()=>bridge.expected()});
  bridge.beginParticipant(`${participant.pid}:${E.session.id}`,participant.bando);E.record('protocolo_participante',{participant});save();flash('Participante listo. Ctrl+Alt+S inicia tarea 1.');
 }
 async function setup(){if(document.getElementById('protocol-setup'))return;if(E.session.usability){flash('Finaliza y guarda esta sesión antes de recargar para otra.');return;}
  const local=root.EvaluationStore.loadAll().sessions.map(s=>s.pid),numbers=local.map(p=>/^P(\d+)$/.exec(p)?.[1]).filter(Boolean).map(Number);let pid='P'+String(Math.max(0,...numbers)+1).padStart(2,'0'),catalog=null;
  try{const r=await fetch('/api/eval/participants?evaluation=1');if(r.ok){catalog=await r.json();pid=catalog.next_pid;}}catch{}
  const dialog=document.createElement('dialog');dialog.id='protocol-setup';dialog.dataset.evaluationUi='';dialog.style.cssText='max-width:560px;padding:24px;font:15px/1.5 system-ui;border-radius:12px;border:1px solid #abc';
  dialog.innerHTML='<h2>Nueva sesión de usabilidad</h2><p>Se conservará la misma partida durante las cinco tareas. Los consentimientos de cámara y grabación se solicitan aparte.</p><p id="protocol-storage"></p><form><p><label>Participante <input name="pid" maxlength="16" pattern="[A-Za-z0-9_-]{1,16}" required></label></p><p><label>Edad <input name="edad" type="number" min="1" max="120"></label></p><p><label>Elo aproximado (vacío si no sabe) <input name="elo" type="number" min="0" max="4000"></label></p><p><label>Experiencia con ajedrez <input name="experiencia" maxlength="300" required></label></p><p><label>Bando para evaluar <select name="bando"><option value="w">Blancas</option><option value="b">Negras</option></select></label></p><p id="protocol-error" role="alert"></p><button>Iniciar sesión limpia</button><button type="button" id="protocol-cancel">Cancelar</button></form>';
  document.body.append(dialog);dialog.querySelector('[name=pid]').value=new URLSearchParams(location.search).get('pid')||pid;
  const estimate=await navigator.storage?.estimate?.();dialog.querySelector('#protocol-storage').textContent=estimate?`Almacenamiento aproximado: ${(estimate.usage/1048576).toFixed(1)} MB usados de ${(estimate.quota/1048576).toFixed(0)} MB.${estimate.quota-estimate.usage<100*1048576?' AVISO: queda poco espacio; exporta y limpia sesiones respaldadas.':''}`:'No se pudo consultar la cuota de almacenamiento.';
  dialog.querySelector('#protocol-cancel').onclick=()=>dialog.remove();dialog.querySelector('form').onsubmit=event=>{event.preventDefault();try{const f=new FormData(event.target),chosen=String(f.get('pid')),exists=catalog?.participants?.some(p=>p.pid===chosen)||local.includes(chosen);if(exists&&!confirm('Este participante ya existe. ¿Crear otra sesión independiente sin sobrescribir la anterior?'))return;begin({pid:chosen,edad:f.get('edad')?Number(f.get('edad')):null,elo_aproximado:f.get('elo')?Number(f.get('elo')):null,experiencia:String(f.get('experiencia')),bando:f.get('bando'),confirm_repeat:exists});dialog.remove();}catch(error){dialog.querySelector('#protocol-error').textContent=error.message;}};dialog.showModal();
 }
 function start(){if(!E.protocol)throw Error('Primero abre el formulario con Ctrl+Alt+U.');if(E.session.status!=='activa')throw Error('La evaluación finalizó.');if(E.activeRun||document.getElementById('results').getAttribute('aria-busy')==='true')throw Error('Espera a que termine la respuesta o la tarea KLM.');E.protocol.start(selected);save();flash('Iniciada '+selected);}
 function result(value){E.protocol.result(value);save();const index=P.tasks.findIndex(t=>t.id===selected);selected=P.tasks[Math.min(index+1,P.tasks.length-1)].id;flash('Resultado: '+value+'. Siguiente: '+selected);}
 const opener=document.createElement('button');opener.dataset.evaluationUi='';opener.className='toolbar-option';opener.id='protocol-open';opener.textContent='Protocolo de usabilidad';opener.onclick=()=>{document.getElementById('toolbar-menu')?.hidePopover?.();setup();};document.getElementById('toolbar-menu')?.append(opener);
 window.addEventListener('keydown',event=>{if(!event.ctrlKey||!event.altKey||event.shiftKey)return;const key=event.key.toLowerCase();if(!'12345use lhnaypm'.replaceAll(' ','').includes(key)||key.length!==1)return;event.preventDefault();try{
   if(key==='u'){setup();return;}if(!E.protocol)throw Error('Ctrl+Alt+U: registra el participante primero.');
   if('12345'.includes(key)){if(E.protocol.activeRun||E.protocol.pending)throw Error('Termina y califica el intento primero.');selected='tarea'+key;flash('Preparada '+selected);}
   else if(key==='s')start();else if(key==='e'){E.protocol.stop();save();flash('Finalizada. Ctrl+Alt+L/H/N/A: resultado.');}
   else if(key==='l')result('lograda');else if(key==='h')result('lograda_con_ayuda');else if(key==='n')result('no_lograda');else if(key==='a')result('abandonada');else if(key==='y'){E.protocol.help();save();flash('Ayuda registrada.');}
   else if(key==='p'){E.protocol.pause('manual',!E.protocol.paused);flash(E.protocol.paused?'Cronómetro pausado':'Cronómetro reanudado');save();}
   else if(key==='m'){E.protocol.pause('nota');try{const text=prompt('Nota del moderador (opcional)',E.protocol.lastRun?.nota||'');if(text!==null&&E.protocol.lastRun)E.protocol.lastRun.nota=text.slice(0,2000);}finally{E.protocol.pause('nota',false);}save();}
  }catch(error){flash(error.message);}});
 const panel=document.getElementById('evaluation-panel');if(panel)new MutationObserver(()=>E.protocol?.pause('evaluador',panel.open)).observe(panel,{attributes:true,attributeFilter:['open']});
 E.subscribe(()=>{if(E.session.status==='finalizada'&&E.protocol?.activeRun){E.protocol.stop();E.protocol.result('abandonada');E.save();}});
 root.UsabilityStudy={setup,begin,start,result,flash,get selected(){return selected;}};
 if(new URLSearchParams(location.search).get('protocol')==='1')setup();
})(window);
