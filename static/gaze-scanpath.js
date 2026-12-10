(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.GazeScanpath=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const defaults={minDurationMs:150,dispersionPx:100};
 // Dispersion-threshold grouping of valid dwell intervals, not clicks or raw
 // sample counts. No final hold, interpolation, or bridging excluded intervals.
 function estimate(points,{minDurationMs=150,dispersionPx=100}={}){
  if(!(minDurationMs>0)||!(dispersionPx>0))throw Error('Umbrales de fijación inválidos.');
  const out=[];let cluster=null,previous=null,chain=0;
  function flush(){if(cluster&&cluster.duration_ms>=minDurationMs)out.push({id:out.length+1,chain,x:cluster.wx/cluster.duration_ms,y:cluster.wy/cluster.duration_ms,start_t:cluster.start_t,end_t:cluster.end_t,duration_ms:cluster.duration_ms,view_id:cluster.view_id,task_id:cluster.task_id,run_id:cluster.run_id,segment:cluster.segment});cluster=null;}
  for(const p of points){
   if(!(p.weight_ms>0)||!Number.isFinite(p.x)||!Number.isFinite(p.y)||!Number.isInteger(p.sample_index)){flush();previous=null;chain++;continue;}
   const adjacent=previous&&p.sample_index===previous.sample_index+1&&p.t===previous.t+previous.weight_ms&&['view_id','task_id','run_id','segment'].every(k=>p[k]===previous[k]);
   if(!adjacent){flush();chain++;}
   if(cluster){const dispersion=Math.max(cluster.right,p.x)-Math.min(cluster.left,p.x)+Math.max(cluster.bottom,p.y)-Math.min(cluster.top,p.y);if(dispersion>dispersionPx)flush();}
   if(!cluster)cluster={...p,start_t:p.t,duration_ms:0,wx:0,wy:0,left:p.x,right:p.x,top:p.y,bottom:p.y};
   cluster.left=Math.min(cluster.left,p.x);cluster.right=Math.max(cluster.right,p.x);cluster.top=Math.min(cluster.top,p.y);cluster.bottom=Math.max(cluster.bottom,p.y);cluster.duration_ms+=p.weight_ms;cluster.wx+=p.x*p.weight_ms;cluster.wy+=p.y*p.weight_ms;cluster.end_t=p.t+p.weight_ms;previous=p;
  }
  flush();return out;
 }
 function select(fixations,{view,task='all',until=Infinity,from=-Infinity}={}){return fixations.filter(f=>(!view||f.view_id===view)&&(task==='all'||(task==='none'?!f.task_id:f.task_id===(typeof task==='object'?task.id:task)))&&f.start_t>=from&&f.end_t<=until);}
 function connected(a,b){return !!a&&b.id===a.id+1&&a.chain===b.chain&&['view_id','task_id','run_id','segment'].every(k=>a[k]===b[k]);}
 function draw(ctx,fixations,{project=p=>p,scale=1}={}){
  ctx.save();ctx.lineWidth=2*scale;let previous=null;
  for(const f of fixations){const p=project(f),a=previous&&project(previous);if(p&&a&&connected(previous,f)){const distance=Math.hypot(p.x-a.x,p.y-a.y);if(distance>32*scale){const angle=Math.atan2(p.y-a.y,p.x-a.x),end={x:p.x-Math.cos(angle)*20*scale,y:p.y-Math.sin(angle)*20*scale};ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(end.x,end.y);ctx.strokeStyle='#ffffff';ctx.lineWidth=5*scale;ctx.stroke();ctx.strokeStyle='#163d66';ctx.lineWidth=2*scale;ctx.stroke();ctx.beginPath();ctx.moveTo(end.x,end.y);ctx.lineTo(end.x-10*scale*Math.cos(angle-.5),end.y-10*scale*Math.sin(angle-.5));ctx.lineTo(end.x-10*scale*Math.cos(angle+.5),end.y-10*scale*Math.sin(angle+.5));ctx.closePath();ctx.fillStyle='#163d66';ctx.fill();}}previous=f;}
  const markers=fixations.map(f=>({f,p:project(f)})).filter(m=>m.p),labels=[];
  for(const {f,p} of markers){const radius=Math.min(30,12+4*Math.sqrt(f.duration_ms/150))*scale;ctx.beginPath();ctx.arc(p.x,p.y,radius,0,Math.PI*2);ctx.fillStyle='#164e7ee6';ctx.fill();ctx.strokeStyle='white';ctx.lineWidth=2*scale;ctx.stroke();}
  // Keep dwell circles at the measured coordinates. Move only colliding number
  // labels, with a dotted leader, so revisits do not overwrite earlier numbers.
  ctx.font=`bold ${Math.max(11,13*scale)}px system-ui`;ctx.textAlign='center';ctx.textBaseline='middle';
  for(const {f,p} of markers){const text=String(f.id),width=ctx.measureText(text).width+10*scale,height=20*scale;let label={x:p.x,y:p.y,width,height};
   const fits=l=>l.x-width/2>=0&&l.y-height/2>=0&&l.x+width/2<=ctx.canvas.width&&l.y+height/2<=ctx.canvas.height&&!labels.some(a=>Math.abs(l.x-a.x)<(width+a.width)/2+3*scale&&Math.abs(l.y-a.y)<(height+a.height)/2+3*scale);
   if(!fits(label)){search:for(let radius=26;radius<=156;radius+=26)for(let angle=0;angle<8;angle++){const candidate={...label,x:p.x+Math.cos(angle*Math.PI/4)*radius*scale,y:p.y+Math.sin(angle*Math.PI/4)*radius*scale};if(fits(candidate)){label=candidate;break search;}}}
   labels.push(label);if(label.x!==p.x||label.y!==p.y){ctx.beginPath();ctx.setLineDash([3*scale,3*scale]);ctx.moveTo(p.x,p.y);ctx.lineTo(label.x,label.y);ctx.strokeStyle='#163d66';ctx.lineWidth=1.5*scale;ctx.stroke();ctx.setLineDash([]);}
   ctx.fillStyle='#164e7e';ctx.fillRect(label.x-width/2,label.y-height/2,width,height);ctx.fillStyle='white';ctx.fillText(text,label.x,label.y);
  }
  ctx.restore();
 }
 return {defaults,estimate,select,connected,draw};
});
