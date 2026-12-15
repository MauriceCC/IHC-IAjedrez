'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),H=require('../static/gaze-heatmap-core.js'),R=require('../static/session-replay-core.js');
const views=[{id:'board',viewport:{width:1000,height:500}},{id:'chat',viewport:{width:2000,height:1000}}];
const recording={segments:[{wall_start_t:1000,wall_end_t:2000,media_start_ms:0,media_end_ms:1000},{wall_start_t:5000,wall_end_t:6000,media_start_ms:1000,media_end_ms:2000}]};
const points=[{t:1100,x:250,y:125,weight_ms:200,view_id:'board',task_id:'A'},{t:3000,x:1000,y:500,weight_ms:500,view_id:'chat',task_id:'A'},{t:5100,x:1500,y:750,weight_ms:300,view_id:'chat',task_id:'B'},{t:5500,x:500,y:250,weight_ms:200,view_id:'chat',task_id:'B'}];
const sum=ps=>ps.reduce((n,p)=>n+p.weight_ms,0);
test('pantalla relativa conserva posición tras cambiar módulo y viewport; no muta originales',()=>{const original=JSON.stringify(points),ps=H.screenPoints(points,views);assert.equal(ps[0].x,250);assert.equal(ps[0].y,250);assert.equal(ps[3].x,250);assert.equal(ps[3].y,250);assert.equal(JSON.stringify(points),original);assert.deepEqual(H.screenPoints([{...points[0],view_id:'unknown'},{...points[0],x:-1},{...points[0],y:Infinity}],views),[]);});
test('global conserva lo anterior al cambiar vista y pausa; acumula hasta el final sin futuro',()=>{const ps=H.screenPoints(points,views);assert.equal(sum(R.heatPoints(ps,recording,1250,null)),150);assert.equal(sum(R.heatPoints(ps,recording,4000,null)),200);assert.equal(sum(R.heatPoints(ps,recording,5200,null)),300);assert.equal(sum(R.heatPoints(ps,recording,6000,null)),700);assert.equal(sum(R.heatPoints(ps,recording,5200,null,'A')),200);assert.equal(sum(R.heatPoints(ps,recording,6000,null,'B')),500);assert.equal(sum(R.heatPoints(ps,recording,6000,'chat')),500);assert.equal(sum(R.heatPoints(ps,recording,1250,null)),150);});
test('escala global fija no desvanece focos anteriores por nuevos focos más intensos',()=>{const ps=H.screenPoints(points,views),density=t=>H.density(R.heatPoints(ps,recording,t,null),H.screenSize,H.screenSize,{cell:8}).data,before=density(1400),after=density(6000);assert.equal(H.globalScaleMs,5000);assert.ok(before.some(n=>n>0));assert.ok(before.every((n,i)=>after[i]>=n));});
test('calor continuo hace visibles miradas breves con escala logarítmica fija, sin inventar señal',()=>{
 for(const value of [0,-1,NaN,Infinity])assert.deepEqual(H.globalHeatPixel(value),[0,0,0,0]);
 assert.ok(H.globalHeatPixel(100)[3]>=190,'100 ms de densidad no deben ser casi transparentes');
 assert.ok(H.globalHeatPixel(300)[1]>H.globalHeatPixel(300)[0],'el foco breve no queda solo azul oscuro');
 assert.deepEqual(H.globalHeatPixel(5000),[...H.color(1),235]);
 assert.deepEqual(H.globalHeatPixel(50000),H.globalHeatPixel(5000));
 let previous=0;for(let ms=0;ms<=6000;ms+=10){const pixel=H.globalHeatPixel(ms);assert.ok(pixel[3]>=previous);previous=pixel[3];}
 const at=t=>H.density(R.heatPoints(H.screenPoints(points,views),recording,t,null),H.screenSize,H.screenSize,{cell:8}).data;
 const a=at(1400),b=at(6000);
 for(let i=0;i<a.length;i++){assert.ok(H.globalHeatPixel(b[i])[3]>=H.globalHeatPixel(a[i])[3]);if(a[i]===b[i])assert.deepEqual(H.globalHeatPixel(a[i]),H.globalHeatPixel(b[i]));}
});
test('global solo deriva intervalos válidos: excluye fallos, calibración y huecos',()=>{const g=(t,extra={})=>({t,x:250,y:125,view_id:'board',session_id:'S',phase:'evaluation',valid:true,rostro:true,segment:1,calibration_error_px:10,...extra}),session={id:'S',inicio_t:1000,fin_t:6000,gaze_views:{views},eye:{gaze:[g(1100),g(1200),g(1300,{valid:false}),g(1400,{phase:'calibration'}),g(5100),g(5200),g(5300,{session_id:'other'})]}};const a=H.analyse(session);assert.equal(a.attention_ms,200);assert.equal(sum(R.heatPoints(H.screenPoints(a.points,views),recording,6000,null)),200);assert.equal(session.eye.gaze[2].valid,false);});
