'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {classifyPoint,makeVisitTracker,smooth,qualityWindows,computeMetrics}=require('../static/eyetrack-core.js');

test('clasifica puntos AOI con margen y resuelve solapes con punto interior/cercanía',()=>{
 const r={lista:{left:0,top:0,right:100,bottom:100},tablero:{left:120,top:0,right:220,bottom:100}};
 assert.equal(classifyPoint({x:110,y:50},r,24),'lista');
 assert.equal(classifyPoint({x:124,y:50},r,24),'tablero');
 assert.equal(classifyPoint({x:300,y:300},r,24),'otro');
});

test('emite entrada y salida solo después de 150 ms de permanencia',()=>{
 const tracker=makeVisitTracker(150);
 assert.deepEqual(tracker.update('lista',1000),[]);
 assert.deepEqual(tracker.update('lista',1149),[]);
 assert.deepEqual(tracker.update('lista',1150),[{event:'aoi_enter',aoi:'lista',t:1150}]);
 assert.deepEqual(tracker.update('otro',1200),[]);
 assert.deepEqual(tracker.update('otro',1350),[{event:'aoi_leave',aoi:'lista',t:1350,duracion_ms:200}]);
});

test('suaviza con una ventana móvil máxima de cinco muestras',()=>{
 let state={samples:[],point:null};for(let x=1;x<=6;x++)state=smooth(state.samples,{x,y:x*2});
 assert.equal(state.samples.length,5);assert.deepEqual(state.point,{x:4,y:8});
});

test('una pausa reinicia la permanencia antes de registrar otra visita',()=>{
 const tracker=makeVisitTracker(150);
 tracker.update('tablero',1000);tracker.update('tablero',1150);
 assert.equal(tracker.flush(1200).duracion_ms,50);
 assert.deepEqual(tracker.update('tablero',5000),[]);
 assert.deepEqual(tracker.update('tablero',5150),[{event:'aoi_enter',aoi:'tablero',t:5150}]);
});

test('marca como no fiable la ventana con menos de 70% de muestras con rostro',()=>{
 const gaze=Array.from({length:10},(_,i)=>({t:1000+i*50,rostro:i<6}));
 assert.equal(qualityWindows(gaze)[0].no_fiable,true);
 gaze[6].rostro=true;assert.equal(qualityWindows(gaze)[0].no_fiable,false);
});

test('mide mirada fiable dentro de entrada mientras suggestion_shown permanece visible',()=>{
 const events=[{event:'suggestion_shown',t:1000},{event:'suggestion_accepted',t:1200}];
 const gaze=[{t:1000,aoi:'entrada',rostro:true},{t:1050,aoi:'entrada',rostro:true},{t:1100,aoi:'otro',rostro:true},{t:1150,aoi:'entrada',rostro:true},{t:1200,aoi:'entrada',rostro:true}];
 const m=computeMetrics(events,gaze,{inicio_t:900},900);
 assert.deepEqual(m.sugerencias[0],{inicio_t:1000,fin_t:1200,mirada_entrada_ms:150,mirada_antes_de_resolver:true});
});

test('excluye de métricas las ventanas no fiables y calcula tiempos de AOI',()=>{
 const gaze=Array.from({length:15},(_,i)=>({t:i<10?1000+i*100:6100+(i-10)*100,aoi:'respuesta',rostro:i<6||i>=10}));
 const metrics=computeMetrics([{event:'aoi_enter',aoi:'respuesta',t:6100}],gaze,{inicio_t:1000},1000);
 assert.equal(metrics.calidad.ventanas_no_fiables,1);
 assert.equal(metrics.aoi.respuesta.visitas,1);
 assert.equal(metrics.aoi.respuesta.tiempo_primera_entrada_ms,5100);
 assert.equal(metrics.aoi.respuesta.tiempo_total_ms,400);
});
