(function(root){
 'use strict';
 const defaults=Object.freeze({K:.28,B:.20,P:1.10,H:.40,M:1.35,R:0});
 const distance=(a,b)=>Math.hypot(b.x-a.x,b.y-a.y);
 // Chord through the centre of an axis-aligned rectangle, along the approach.
 // This is geometric directional width, NOT empirical We=4.133*SD(endpoints).
 function fittsGeometry(start,rect){
  if(!start||!rect||![start.x,start.y,rect.left,rect.top,rect.width,rect.height].every(Number.isFinite))return {D:null,W:null,ID:null,centre:null};
  const centre={x:rect.left+rect.width/2,y:rect.top+rect.height/2},D=distance(start,centre);
  if(!(rect.width>0&&rect.height>0&&D>0))return {D,W:null,ID:null,centre};
  const ux=Math.abs((centre.x-start.x)/D),uy=Math.abs((centre.y-start.y)/D);
  const W=Math.min(ux>1e-12?rect.width/ux:Infinity,uy>1e-12?rect.height/uy:Infinity);
  return {D,W,ID:Math.log2(1+D/W),centre};
 }
 function regression(samples){
  const rows=samples.filter(s=>s.quality!=='invalida'&&Number.isFinite(s.ID)&&Number.isFinite(s.mt_ms)&&s.mt_ms>0);
  const n=rows.length,ids=rows.map(s=>s.ID),span=n?Math.max(...ids)-Math.min(...ids):0;
  const distinct=new Set(ids.map(x=>Math.round(x*10))).size;
  const result={n,span,distinct,reliable:false,a:null,b:null,r2:null,reason:'Se requieren ≥12 muestras, ≥4 ID distintos (a 0,1 bits) y un rango ≥1 bit.'};
  if(n<12||distinct<4||span<1)return result;
  const mx=ids.reduce((a,b)=>a+b,0)/n,my=rows.reduce((a,s)=>a+s.mt_ms/1000,0)/n;
  let xx=0,xy=0,yy=0;
  for(const s of rows){const x=s.ID-mx,y=s.mt_ms/1000-my;xx+=x*x;xy+=x*y;yy+=y*y;}
  if(xx<1e-12||yy<1e-12)return {...result,reason:'Variación insuficiente para estimar R².'};
  const b=xy/xx,a=my-b*mx,r2=Math.max(0,Math.min(1,xy*xy/(xx*yy)));
  const reliable=a>=0&&b>0&&r2>=.5;
  return {...result,a,b,r2,reliable,minID:Math.min(...ids),maxID:Math.max(...ids),reason:reliable?'Ajuste exploratorio suficiente según los criterios operacionales; no equivale a validación externa.':'Se requiere a ≥0, b >0 y R² ≥0,50. No se habilita KLM-Fitts.'};
 }
 function predict(model,ID){return model?.reliable&&Number.isFinite(ID)&&ID>=model.minID&&ID<=model.maxID?model.a+model.b*ID:null;}
 function fittsAnalysis(samples){
  const valid=samples.filter(s=>s.quality!=='invalida'&&s.success&&Number.isFinite(s.ID)&&s.mt_ms>0);
  // Natural observations remain descriptive; only predefined goals train KLM-Fitts.
  const controlled=valid.filter(s=>s.quality==='operacional');
  const contexts=[...new Set(controlled.map(s=>s.context))];
  const models=contexts.map(context=>({...regression(controlled.filter(s=>s.context===context)),context}));
  const descriptive=regression(valid);
  const rows=samples.map(s=>{const model=models.find(m=>m.context===s.context),predicted=s.quality==='invalida'||!s.success?null:predict(model,s.ID);return {...s,predicted_ms:predicted===null?null:predicted*1000,residual_ms:predicted===null?null:s.mt_ms-predicted*1000,throughput_bps:s.quality==='invalida'||!s.success||!(s.mt_ms>0)?null:s.ID/(s.mt_ms/1000)};});
  const groups=new Map();
  for(const s of rows){const key=s.element_id;const g=groups.get(key)||{element_id:key,name:s.element_name,n:0,total:0,invalid:0,failed_clicks:0,ms:0,id:0,tp:0};g.total++;if(s.quality==='invalida')g.invalid++;if(s.defined_goal&&!s.success)g.failed_clicks++;if(s.quality!=='invalida'&&s.success){g.n++;g.ms+=s.mt_ms;g.id+=s.ID;g.tp+=s.throughput_bps;}groups.set(key,g);}
  return {descriptive,models,rows,invalid:samples.filter(s=>s.quality==='invalida').length,estimated:valid.filter(s=>s.quality==='estimada').length,elements:[...groups.values()].map(g=>({element_id:g.element_id,name:g.name,n:g.n,total:g.total,invalid:g.invalid,failed_clicks:g.failed_clicks,mean_ms:g.n?g.ms/g.n:null,mean_ID:g.n?g.id/g.n:null,throughput_bps:g.n?g.tp/g.n:null})).sort((a,b)=>(b.mean_ID??-1)-(a.mean_ID??-1))};
 }
 function parseSequence(text){
  const compact=String(text).toUpperCase().replace(/\s/g,'');
  if(!compact||!/^[KBPHMR](\+[KBPHMR])*$/.test(compact))throw Error('Usa operadores K, B, P, H, M y R separados por +.');
  return compact.split('+');
 }
 function klmEstimate(method,times=defaults,model=null,context=null){
  const ops=Array.isArray(method.sequence)?method.sequence:parseSequence(method.sequence);
  const costs={...defaults,...times,...method.times};
  for(const op of Object.keys(defaults))if(!Number.isFinite(costs[op])||costs[op]<0)throw Error(`Tiempo inválido para ${op}`);
  const breakdown=Object.fromEntries(Object.keys(defaults).map(k=>[k,0]));let p=0;
  for(const op of ops){
   if(!Object.hasOwn(breakdown,op))throw Error('Operador desconocido');
   let cost=costs[op];
   if(op==='P'&&model){
    const goal=method.pointing?.[p++];
    if(!model.reliable||model.context!==context||!goal||goal.context!==context)return {available:false,reason:'Modelo y geometrías P deben corresponder al mismo participante, dispositivo y viewport.'};
    const geometry=fittsGeometry(goal.start,goal.rect);cost=predict(model,geometry.ID);
    if(cost===null)return {available:false,reason:'Geometría P ausente, inválida o fuera del rango de ID ajustado.'};
   }
   breakdown[op]+=cost;
  }
  return {available:true,total_s:Object.values(breakdown).reduce((a,b)=>a+b,0),breakdown,operators:ops.length,observable_actions:ops.filter(o=>'KBP'.includes(o)).length};
 }
 // Edit-distance alignment of observable operators. M/H are never inferred.
 function align(expected,observed){
  const a=expected.filter(o=>'KBP'.includes(o)),b=observed.filter(o=>'KBP'.includes(o));
  const dp=Array.from({length:a.length+1},()=>Array(b.length+1).fill(0));
  for(let i=0;i<=a.length;i++)dp[i][0]=i;for(let j=0;j<=b.length;j++)dp[0][j]=j;
  for(let i=1;i<=a.length;i++)for(let j=1;j<=b.length;j++)dp[i][j]=a[i-1]===b[j-1]?dp[i-1][j-1]:Math.min(dp[i-1][j]+1,dp[i][j-1]+1);
  let i=a.length,j=b.length,extra=0,missing=0;
  while(i||j){if(i&&j&&a[i-1]===b[j-1]&&dp[i][j]===dp[i-1][j-1]){i--;j--;}else if(j&&(!i||dp[i][j]===dp[i][j-1]+1)){extra++;j--;}else{missing++;i--;}}
  return {expected:a.length,observed:b.length,extra,missing};
 }
 function taskResult(run,task,models=[]){
  const method=task?.methods.find(m=>m.id===run.method_id);if(!method)return null;
  const classic=run.planned_classic||klmEstimate(method,task.times),model=models.find(m=>m.context===run.context&&m.reliable);
  let hybrid=run.planned_hybrid||(model?klmEstimate(method,task.times,model,run.context):{available:false,reason:'No existe un ajuste Fitts operacional suficiente en estas condiciones.'});
  if(run.interruptions?.some(i=>['resize','zoom','scroll'].includes(i.reason)))hybrid={available:false,reason:'Cambió la geometría de pantalla durante la tarea (scroll, zoom o resolución).'};
  const real_s=run.end_t===null?null:(run.end_t-run.start_t)/1000;
  const difference=estimate=>real_s===null?null:{signed_s:real_s-estimate,absolute_s:Math.abs(real_s-estimate),percent:estimate>0?(real_s-estimate)/estimate*100:null};
  return {
   run_id:run.id,task_id:task.id,task:task.name,method_id:method.id,method:method.name,pid:run.pid,context:run.context,status:run.status,
   interruptions:run.interruptions||[],usable_for_comparison:run.status==='completada'&&!run.interruptions?.some(i=>i.reason!=='scroll'),
   real_s,efficiency_ratio:real_s>0?classic.total_s/real_s:null,classic,hybrid,difference:difference(classic.total_s),hybrid_difference:hybrid.available?difference(hybrid.total_s):null,
   actions:align(method.sequence,run.actions.map(a=>a.op)),expected_sequence:method.sequence.join(' + '),observed_sequence:run.actions.map(a=>a.op).join(' + '),
   blocking_s:run.actions.filter(a=>a.op==='R').reduce((s,a)=>s+(a.duration_ms||0)/1000,0)
  };
 }
 function aggregateTasks(results){
  const groups=new Map();for(const r of results.filter(r=>r&&r.status==='completada'&&r.real_s!==null&&r.usable_for_comparison!==false)){const key=JSON.stringify([r.task_id,r.method_id,r.pid,r.context]);const g=groups.get(key)||{task:r.task,method:r.method,pid:r.pid,context:r.context,n:0,real_s:0,estimated_s:0};g.n++;g.real_s+=r.real_s;g.estimated_s+=r.classic.total_s;groups.set(key,g);}
  return [...groups.values()].map(g=>({...g,real_s:g.real_s/g.n,estimated_s:g.estimated_s/g.n}));
 }
 function csv(rows){
  const columns=[...new Set(rows.flatMap(r=>Object.keys(r)))];
  const cell=value=>{let s=value===null||value===undefined?'':typeof value==='object'?JSON.stringify(value):String(value);if((/^\s*[=+@-]/.test(s)||/^[\t\r\n]/.test(s))&&typeof value!=='number')s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
  return '\uFEFF'+[columns.map(cell).join(','),...rows.map(r=>columns.map(k=>cell(r[k])).join(','))].join('\r\n');
 }
 const api={defaults,distance,fittsGeometry,regression,predict,fittsAnalysis,parseSequence,klmEstimate,align,taskResult,aggregateTasks,csv};
 root.EvaluationCore=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
