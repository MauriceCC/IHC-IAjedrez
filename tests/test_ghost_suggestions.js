'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {getGhostSuggestion}=require('../static/ghost-suggestions.js');

test('sugiere consulta general cuando no hay texto ni jugada',()=>{
 assert.equal(getGhostSuggestion({text:'',selectedMove:'',tab:'Concatenar'}),'¿Cuál fue mi error más grave y qué debí jugar?');
});
test('completa prefijo ignorando mayúsculas y tildes',()=>{
 assert.equal(getGhostSuggestion({text:'CUAL ES EL ERR',tab:'Concatenar'}),'or más grave de la partida?');
 assert.equal(getGhostSuggestion({text:'cual es el err',tab:'Concatenar'}),'or más grave de la partida?');
 assert.equal(getGhostSuggestion({text:'¿Cuál es el err',tab:'Concatenar'}),'or más grave de la partida?');
});
test('con jugada clasificada y alternativa calcula pregunta de error',()=>{
 assert.equal(getGhostSuggestion({text:'',selectedMove:'7. Ag3',moveClass:'grave',tab:'Concatenar',hasAlternative:true}),'¿Por qué 7. Ag3 fue un error y qué alternativa era mejor?');
});
test('completa prefijo y si con la jugada seleccionada',()=>{
 assert.equal(getGhostSuggestion({text:'y si',selectedMove:'14. Rd2',tab:'Concatenar'}),' juego otra jugada en lugar de 14. Rd2?');
});
test('jugada sin clasificación de error ofrece su sugerencia contextual',()=>{
 assert.equal(getGhostSuggestion({text:'',selectedMove:'7. Ag3',moveClass:null,tab:'Concatenar',hasAlternative:true}),'¿Qué plan buscaba 7. Ag3 y había algo mejor?');
});
test('no sugiere en otros casos, sin alternativa o fuera de Concatenar',()=>{
 assert.equal(getGhostSuggestion({text:'buenas',selectedMove:'7. Ag3',moveClass:'grave',hasAlternative:true,tab:'Concatenar'}),null);
 assert.equal(getGhostSuggestion({text:'',selectedMove:'7. Ag3',moveClass:'grave',hasAlternative:false,tab:'Concatenar'}),null);
 assert.equal(getGhostSuggestion({text:'',selectedMove:'',tab:'Aprender'}),null);
});
