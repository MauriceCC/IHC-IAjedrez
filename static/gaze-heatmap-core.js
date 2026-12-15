(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.GazeHeatmapCore=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const maxGap=250;
 function eligible(s,session){return s.session_id===session.id&&s.phase==='evaluation'&&s.valid===true&&s.rostro===true&&Number.isFinite(s.x)&&Number.isFinite(s.y)&&Number.isFinite(s.t)&&s.t>=session.inicio_t&&(session.fin_t===null||s.t<=session.fin_t)&&!!s.view_id&&Number.isFinite(s.calibration_error_px);}
 // Forward integration over the ORIGINAL sequence. Never bridge invalid samples,
 // a task/view/segment transition, or a gap >250 ms; no invented final interval.
 function analyse(session,{task='all',view='all'}={}){
   const rows=session.eye?.gaze||[],points=[],regions={lista:0,tablero:0,respuesta:0,entrada:0,contadores:0,barra:0,leyenda:0,chips:0,otro:0};
  const views=new Map((session.gaze_views?.views||[]).map(v=>[v.id,v]));let valid=0,excluded=0,maxError=null,low=false;
  const windowKey=s=>`${s.segment}:${Math.floor((s.t-session.inicio_t)/5000)}`,windows=new Map();
  for(const s of rows){if(s.session_id!==session.id||s.phase!=='evaluation'||!views.has(s.view_id))continue;const key=windowKey(s),w=windows.get(key)||{total:0,face:0};w.total++;if(s.rostro)w.face++;windows.set(key,w);}
  const usable=s=>{const v=views.get(s.view_id),w=windows.get(windowKey(s));return eligible(s,session)&&!!v&&s.x>=0&&s.y>=0&&s.x<=v.viewport.width&&s.y<=v.viewport.height&&(!w||w.face/w.total>=.7);};
  for(let i=0;i<rows.length;i++){
   const s=rows[i],matches=task==='all'||(task==='none'?!s.task_id:s.task_id===(typeof task==='object'?task.id:task));
   if(!matches||view!=='all'&&s.view_id!==view)continue;
   if(!usable(s)){excluded++;continue;}
   valid++;
   maxError=maxError===null?s.calibration_error_px:Math.max(maxError,s.calibration_error_px);if(s.calibration_quality==='baja')low=true;
   const next=rows[i+1],gap=next?next.t-s.t:0;
   if(!next||!usable(next)||next.view_id!==s.view_id||next.task_id!==s.task_id||next.run_id!==s.run_id||next.segment!==s.segment||gap<=0||gap>maxGap)continue;
   const weight=gap;regions[s.aoi in regions?s.aoi:'otro']+=weight;
    points.push({x:s.x,y:s.y,weight_ms:weight,aoi:s.aoi,view_id:s.view_id,task_id:s.task_id,run_id:s.run_id,segment:s.segment,sample_index:i,t:s.t});
  }
  const calibrationError=session.eye?.calibracion?.error_calibracion_px??null;
  return {points,regions,valid_samples:valid,excluded_samples:excluded,attention_ms:Object.values(regions).reduce((a,b)=>a+b,0),session_duration_ms:session.fin_t===null?null:Math.max(0,session.fin_t-session.inicio_t),calibration_error_px:maxError??calibrationError,final_calibration_error_px:calibrationError,max_sample_calibration_error_px:maxError,low_quality:low||(maxError===null&&(session.eye?.sesion?.calidad==='baja'||calibrationError===null)),max_gap_ms:maxGap};
 }
 function color(value){
  const stops=[[0,[30,70,220]],[.25,[0,190,245]],[.5,[20,210,110]],[.75,[255,220,25]],[1,[235,35,30]]],v=Math.max(0,Math.min(1,value));
  const index=Math.min(3,Math.floor(v*4)),[a,c]=stops[index],[b,d]=stops[index+1],f=(v-a)/(b-a);
  return c.map((x,i)=>Math.round(x+(d[i]-x)*f));
 }
 // Time-weighted Gaussian kernel, unnormalised peak in milliseconds. This is
 // gaze density, not clicks or detected fixations. Work at CSS-pixel resolution.
 function density(points,width,height,{radius=40,cell=4}={}){
  const w=Math.max(1,Math.ceil(width/cell)),h=Math.max(1,Math.ceil(height/cell)),data=new Float32Array(w*h),r=radius/cell,sigma=r/3;
  for(const p of points){if(!(p.weight_ms>0))continue;const cx=p.x/cell,cy=p.y/cell;for(let y=Math.max(0,Math.floor(cy-r));y<=Math.min(h-1,Math.ceil(cy+r));y++)for(let x=Math.max(0,Math.floor(cx-r));x<=Math.min(w-1,Math.ceil(cx+r));x++){const dd=(x-cx)**2+(y-cy)**2;if(dd<=r*r)data[y*w+x]+=p.weight_ms*Math.exp(-dd/(2*sigma*sigma));}}
  let max=0;for(const v of data)max=Math.max(max,v);return {data,width:w,height:h,max_ms:max,cell,radius};
 }
 function csv(session){const views=new Map((session.gaze_views?.views||[]).map(v=>[v.id,v]));return (session.eye?.gaze||[]).map(s=>{const v=views.get(s.view_id),vp=v?.viewport||s.viewport,scroll=v?.scroll||s.scroll;return {...s,viewport_x:s.x,viewport_y:s.y,viewport_width:vp?.width,viewport_height:vp?.height,dpr:vp?.dpr,zoom:vp?.scale,viewport_details:vp,document_scroll_x:scroll?.document.x,document_scroll_y:scroll?.document.y,container:s.container,container_local_x:s.local_x,container_local_y:s.local_y,container_content_x:s.content_x,container_content_y:s.content_y,scroll_containers:scroll?.containers,interface_state:v?.state};});}
  // Relative screen space combines modules, not their pieces/text. Raw samples
  // and per-view coordinates are never changed by this derived representation.
   const screenSize=1000,globalScaleMs=5000;
   // Fixed perceptual scale: short observed stops must remain legible on video,
   // not just leave almost-transparent blue pixels. Never normalise to the
   // current frame's maximum: adding attention elsewhere cannot fade old heat.
   // Values are Gaussian-weighted density, NOT measured fixation duration.
   function globalHeatPixel(ms){
    if(!Number.isFinite(ms)||ms<=0)return [0,0,0,0];
    const value=Math.min(ms,globalScaleMs),strength=Math.log1p(value/50)/Math.log1p(globalScaleMs/50);
    return [...color(strength),Math.round(235*-Math.expm1(-value/50))];
   }
  function screenPoints(points,views){const byId=views instanceof Map?views:new Map((views||[]).map(v=>[v.id,v]));return points.flatMap(p=>{const vp=byId.get(p.view_id)?.viewport;if(!(vp?.width>0&&vp?.height>0&&p.weight_ms>0)||!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<0||p.y<0||p.x>vp.width||p.y>vp.height)return [];return [{...p,x:p.x/vp.width*screenSize,y:p.y/vp.height*screenSize}];});}
   function sessionTasks(session){return [...new Map([...(session.tasks||[]),...(session.usability?.tasks||[]).map(t=>({...t,name:t.nombre}))].map(t=>[t.id,t])).values()];}
    return {maxGap,eligible,analyse,color,density,csv,screenPoints,screenSize,globalScaleMs,globalHeatPixel,sessionTasks};
});
