(function(root){
 'use strict';
 const prefix='iajedrez:evaluation:';
 function loadAll(){const sessions=[],errors=[];for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i);if(!key.startsWith(prefix))continue;try{const data=JSON.parse(localStorage.getItem(key));if(data.version===1&&Array.isArray(data.fitts)&&Array.isArray(data.runs))sessions.push(data);}catch{errors.push(key);}}return {sessions,errors};}
 function save(session){try{localStorage.setItem(prefix+session.id,JSON.stringify(session));return {ok:true};}catch(e){return {ok:false,error:'No se pudo respaldar la sesión (cuota o almacenamiento bloqueado). Exporta JSON antes de cerrar.'};}}
 function create(pid){const start=Date.now();return {version:1,id:crypto.randomUUID(),pid:pid||'anon',inicio_t:start,fin_t:null,status:'activa',time_origin:performance.timeOrigin,device_profile:'',conditions_confirmed:false,methods:{fitts:false,klm:false,eye:false},fitts:[],actions:[],runs:[],tasks:[],events:[],eye:null};}
 root.EvaluationStore={loadAll,save,create};
})(window);
