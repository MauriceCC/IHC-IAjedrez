(function(root){
 'use strict';
 const AOIS=['lista','tablero','respuesta','entrada','contadores','barra','leyenda','chips'];
 function inside(p,r){return p.x>=r.left&&p.x<=r.right&&p.y>=r.top&&p.y<=r.bottom;}
 function classifyPoint(point,rects,margin=24){
  if(!point||!Number.isFinite(point.x)||!Number.isFinite(point.y))return 'otro';
  const exact=AOIS.filter(a=>rects[a]&&inside(point,rects[a]));if(exact.length===1)return exact[0];
   if(exact.length>1)return exact.sort((a,b)=>(rects[a].right-rects[a].left)*(rects[a].bottom-rects[a].top)-(rects[b].right-rects[b].left)*(rects[b].bottom-rects[b].top))[0];
  const expanded=AOIS.filter(a=>rects[a]&&inside(point,{left:rects[a].left-margin,right:rects[a].right+margin,top:rects[a].top-margin,bottom:rects[a].bottom+margin}));
  return expanded.sort((a,b)=>distance(point,rects[a])-distance(point,rects[b]))[0]||'otro';
 }
 function distance(p,r){const dx=Math.max(r.left-p.x,0,p.x-r.right),dy=Math.max(r.top-p.y,0,p.y-r.bottom);return Math.hypot(dx,dy);}
 function smooth(samples,p){const next=p&&Number.isFinite(p.x)&&Number.isFinite(p.y)?[...samples,{x:p.x,y:p.y}].slice(-5):samples.slice(-5);return {samples:next,point:next.length?{x:next.reduce((s,v)=>s+v.x,0)/next.length,y:next.reduce((s,v)=>s+v.y,0)/next.length}:null};}
  function makeVisitTracker(threshold=150){let candidate=null,candidateSince=0,active=null,entered=0;return {update(aoi,t){if(aoi==='otro')aoi=null;const out=[];if(aoi!==candidate){candidate=aoi;candidateSince=t;}if(candidate!==active&&t-candidateSince>=threshold){if(active)out.push({event:'aoi_leave',aoi:active,t,duracion_ms:Math.max(0,t-entered)});active=candidate;if(active){entered=t;out.push({event:'aoi_enter',aoi:active,t});}}return out;},flush(t){const e=active?{event:'aoi_leave',aoi:active,t,duracion_ms:Math.max(0,t-entered)}:null;active=null;candidate=null;candidateSince=0;return e;}};}
 function qualityWindows(samples,windowMs=5000,origin=0){const groups=new Map();for(const s of samples){const start=origin+Math.floor((s.t-origin)/windowMs)*windowMs,g=groups.get(start)||{inicio:start,total:0,con_rostro:0};g.total++;if(s.rostro)g.con_rostro++;groups.set(start,g);}return [...groups.values()].map(g=>({...g,porcentaje_rostro:g.total?g.con_rostro/g.total*100:0,no_fiable:g.total>0&&g.con_rostro/g.total<.7}));}
 function computeMetrics(events=[],gaze=[],calibration={},taskStart=calibration.inicio_t??0){
  const windows=qualityWindows(gaze,5000,taskStart),bad=new Set(windows.filter(w=>w.no_fiable).map(w=>w.inicio)),windowStart=t=>taskStart+Math.floor((t-taskStart)/5000)*5000,usable=gaze.filter(s=>s.rostro&&s.valid!==false&&!bad.has(windowStart(s.t))).sort((a,b)=>a.t-b.t);
  const times=Object.fromEntries(AOIS.map(a=>[a,{tiempo_total_ms:0,visitas:0,tiempo_primera_entrada_ms:null}]));
  for(let i=0;i<usable.length;i++){const s=usable[i],next=usable[i+1],dt=next&&windowStart(next.t)===windowStart(s.t)?Math.min(100,Math.max(0,next.t-s.t)):0;if(times[s.aoi])times[s.aoi].tiempo_total_ms+=dt;}
  const entries=events.filter(e=>e.event==='aoi_enter'&&!bad.has(windowStart(timeOf(e)))).sort((a,b)=>timeOf(a)-timeOf(b));for(const e of entries){const a=times[e.aoi];if(a){a.visitas++;if(a.tiempo_primera_entrada_ms===null)a.tiempo_primera_entrada_ms=Math.max(0,timeOf(e)-taskStart);}}
  const suggestions=[];let pending=[];for(const e of events.slice().sort((a,b)=>timeOf(a)-timeOf(b))){if(e.event==='suggestion_shown'){const previous=pending.at(-1);if(previous&&previous.end===undefined)previous.end=timeOf(e);pending.push({shown:timeOf(e),tuvo_mirada_entrada:false});}else if(e.event==='suggestion_accepted'||e.event==='suggestion_dismissed'){const p=pending.at(-1);if(p&&p.end===undefined)p.end=timeOf(e);}}
  for(const p of pending){let ms=0;for(let i=0;i<usable.length;i++){const s=usable[i],next=usable[i+1],end=p.end??Infinity;if(s.aoi==='entrada'&&s.t>=p.shown&&s.t<=end){p.tuvo_mirada_entrada=true;if(next&&windowStart(next.t)===windowStart(s.t))ms+=Math.min(100,Math.max(0,Math.min(next.t,end)-s.t));}}suggestions.push({inicio_t:p.shown,fin_t:p.end??null,mirada_entrada_ms:ms,mirada_antes_de_resolver:p.tuvo_mirada_entrada});}
  const respuestas=events.filter(e=>e.event==='assistant_response_shown').map(e=>{const t=timeOf(e);let ms=0;for(let i=0;i<usable.length;i++){const s=usable[i],next=usable[i+1];if(s.aoi==='respuesta'&&s.t>=t&&s.t<t+10000&&next&&windowStart(next.t)===windowStart(s.t))ms+=Math.min(100,Math.max(0,Math.min(next.t,t+10000)-s.t));}return {t,mirada_respuesta_10s_ms:ms};});
  const n=gaze.length,face=gaze.filter(s=>s.rostro).length;
  return {aoi:times,sugerencias:suggestions,respuestas,calidad:{error_calibracion_px:calibration.error_calibracion_px??null,porcentaje_muestras_con_rostro:n?face/n*100:0,ventanas_no_fiables:bad.size,ventanas:windows}};
 }
 function timeOf(e){return Number.isFinite(e.t)?e.t:(Number.isFinite(Date.parse(e.timestamp))?Date.parse(e.timestamp):0);}
  // Conservative display criterion, not a claim of clinical/element precision.
  function calibrationAssessment(error,viewport={}){const diagonal=Math.hypot(viewport.width||0,viewport.height||0),threshold=diagonal?Math.min(100,diagonal*.05):100;return {threshold_px:threshold,low_quality:!Number.isFinite(error)||error>threshold};}
  const api={AOIS,classifyPoint,smooth,makeVisitTracker,qualityWindows,computeMetrics,calibrationAssessment};root.EyeTrackCore=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
