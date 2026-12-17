'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function setup({busy = false, log = [{k:1}]} = {}) {
  const calls = [], events = [], toasts = [];
  const els = {toast:{hidden:false}};
  let keydown;
  const call = name => (...args) => calls.push([name, ...args].join(':'));
  const state = {busy, piece:'dama', queries:{1:'mi consulta'}, log:[...log], here:31, flow:'knight'};
  const context = vm.createContext({
    state, input:{value:'texto a medias'}, anim:0, STORE:'clave', $:id => els[id],
    cancelAnimationFrame() {}, closeMoves:call('closeMoves'), closeHelp:call('closeHelp'), closeSlotMenu() {}, hideAc() {},
    navs:new Map([['explorer', {go:call('explorer')}]]), clearCanvas() { calls.push('clearCanvas'); state.log = []; state.queries = {}; },
    localStorage:{removeItem:call('removeItem')}, REPLAY:{1:() => calls.push('replay1')},
    snapshotState:() => ({piece:state.piece, queries:state.queries, here:state.here, flow:state.flow, log:state.log}),
    toast:(message, action) => toasts.push({message, action}), save:call('save'),
    updateFrames() {}, renderPrompts() {}, buildIndex() {}, renderEdges() {}, applyView() {}, renderMinimap() {}, fitAll() {},
    document:{addEventListener:(name, fn) => { keydown = fn; }},
    window:{IHCEvaluation:{record:event => events.push(event)}},
  });
  els.empty = {hidden:false};
  const source = fs.readFileSync(require.resolve('../static/lienzo.js'), 'utf8');
  vm.runInContext(source.slice(source.indexOf('function resetSimulation()'), source.indexOf('/* ---------- Inicio ---------- */')), context);
  const key = extra => keydown({code:'Delete', ctrlKey:false, altKey:false, shiftKey:true, metaKey:false, repeat:false, target:{matches:() => false}, preventDefault() {}, ...extra});
  return {context, state, calls, events, toasts, key};
}
const FULL = ['closeMoves', 'closeHelp', 'explorer:0', 'clearCanvas', 'removeItem:clave'];

test('Mayús+Supr y Ctrl+Alt+R devuelven la simulación al estado inicial', () => {
  for (const combo of [{}, {code:'KeyR', ctrlKey:true, altKey:true, shiftKey:false}]) {
    const {context, state, calls, events, toasts, key} = setup();
    key(combo);
    assert.deepEqual(calls, FULL);
    assert.equal(context.input.value, '');
    assert.equal(state.piece, 'caballo');
    assert.deepEqual(events, ['simulacion_reiniciada']);
    assert.equal(toasts[0].action.label, 'Deshacer');
  }
});

test('el reinicio se puede deshacer', () => {
  const {state, calls, events, toasts, key} = setup();
  key();
  toasts[0].action.run();
  assert.deepEqual(JSON.parse(JSON.stringify(state.log)), [{k:1}]);
  assert.equal(state.piece, 'dama');
  assert.equal(state.queries[1], 'mi consulta');
  assert.deepEqual(calls.slice(-2), ['replay1', 'save']);
  assert.deepEqual(events, ['simulacion_reiniciada', 'reinicio_deshecho']);
});

test('con el lienzo vacío o una respuesta en curso, el atajo lo explica', () => {
  const vacio = setup({log:[]}); vacio.key();
  assert.match(vacio.toasts[0].message, /ya está vacío/);
  assert.equal(vacio.toasts[0].action, null);
  const ocupado = setup({busy:true}); ocupado.key();
  assert.deepEqual(ocupado.calls, []);
  assert.match(ocupado.toasts[0].message, /Espera/);
});

test('otras combinaciones, la repetición y cortar texto no reinician', () => {
  const {calls, events, key} = setup();
  key({shiftKey:false}); key({code:'KeyS'}); key({repeat:true}); key({code:'KeyR'});
  key({target:{matches:() => true, value:'texto'}});
  assert.deepEqual([...calls, ...events], []);
});

test('el reinicio figura en Atajos, sin botón, y no hay acceso a la interfaz anterior', () => {
  const html = fs.readFileSync(require.resolve('../static/lienzo.html'), 'utf8');
  assert.doesNotMatch(html, /resetBtn|\/anterior/);
  assert.match(html.slice(html.indexOf('id="helpModal"')), /<kbd>Supr<\/kbd><\/dt><dd>Reiniciar el lienzo/);
});
