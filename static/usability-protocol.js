(function(root){
 'use strict';
 const tasks=[
  {id:'tarea1',nombre:'Revisar el resumen de la partida',enunciado:'Indica con qué color jugaste y abre el primer error grave de la partida.',hitos:['bando','primer_error'],senales_automaticas:['bando_elegido','jugada_navegada','jugada_consultada'],criterio_exito:'Abre el primer ?? de su bando; confirmación del moderador.'},
  {id:'tarea2',nombre:'Abrir un error en el tablero',enunciado:'Mirando el tablero, dime qué jugada hiciste y cuál era la alternativa.',hitos:['identifica_jugadas'],senales_automaticas:[],criterio_exito:'El moderador confirma que identifica la jugada real y la alternativa.'},
  {id:'tarea3',nombre:'Preguntar por qué fue un error',enunciado:'Pregunta a la IA por qué esa jugada fue un error y explícame con tus palabras qué pasó.',hitos:['consulta','respuesta','explica_error'],senales_automaticas:['consulta_enviada','respuesta_visible'],criterio_exito:'Consulta sobre el error y explica la consecuencia; confirmación del moderador.'},
  {id:'tarea4',nombre:'Comparar con la jugada alternativa',enunciado:'Mira la jugada alternativa y explícame qué logra que tu jugada no lograba.',hitos:['chip','variante','explica_diferencia'],senales_automaticas:['ver_alternativa','comparar_motor','variante_abierta'],criterio_exito:'Abre la alternativa y explica la diferencia; confirmación del moderador.'},
  {id:'tarea5',nombre:'Pasar al siguiente error',enunciado:'Pasa al siguiente error de la partida.',hitos:['siguiente_error'],senales_automaticas:['siguiente_error','jugada_consultada','jugada_navegada'],criterio_exito:'Abre el siguiente error pendiente del bando evaluado.'}
 ];
 const criteria=[['bando','primer_error'],['terminada_moderador'],['consulta','respuesta'],['alternativa'],['siguiente_error']],descriptions=['Bando elegido y primer ?? propio abierto.','El moderador pulsa Terminar después de la respuesta verbal.','Consulta del error enviada y respuesta visible correlacionada.','Consulta de alternativa/comparación con respuesta visible, o variante alternativa abierta.','Otro error pendiente abierto.'];
 // "Lograda" in automatic mode means an INTERFACE ACTION, not comprehension.
 const automaticTasks=tasks.map((t,i)=>({...t,hitos:criteria[i],criterio_exito:descriptions[i]+' No acredita comprensión de la explicación.'}));
 root.UsabilityProtocol={version:1,tasks,automaticTasks};if(typeof module!=='undefined')module.exports=root.UsabilityProtocol;
})(typeof window!=='undefined'?window:globalThis);
