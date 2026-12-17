'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function setup({busy = false} = {}) {
  const calls = [], events = [];
  const els = {toast:{hidden:false}};
  let keydown;
  const log = name => (...args) => calls.push([name, ...args].join(':'));
  const context = vm.createContext({
    state:{busy, piece:'dama'}, input:{value:'texto a medias'}, anim:0, STORE:'clave', $:id => els[id],
    cancelAnimationFrame() {}, closeMoves:log('closeMoves'), closeHelp:log('closeHelp'), closeSlotMenu() {}, hideAc() {},
    navs:new Map([['explorer', {go:log('explorer')}]]), clearCanvas:log('clearCanvas'),
    localStorage:{removeItem:log('removeItem')},
    document:{addEventListener:(name, fn) => { keydown = fn; }},
    window:{IHCEvaluation:{record:event => events.push(event)}},
  });
  const source = fs.readFileSync(require.resolve('../static/lienzo.js'), 'utf8');
  vm.runInContext(source.slice(source.indexOf('function resetSimulation()'), source.indexOf('/* ---------- Inicio ---------- */')), context);
  const key = extra => keydown({key:'r', ctrlKey:true, altKey:true, shiftKey:false, metaKey:false, repeat:false, preventDefault() {}, ...extra});
  return {context, calls, events, key};
}

test('Ctrl+Alt+R devuelve la simulación al estado inicial y lo registra', () => {
  const {context, calls, events, key} = setup();
  key();
  assert.deepEqual(calls, ['closeMoves', 'closeHelp', 'explorer:0', 'clearCanvas', 'removeItem:clave']);
  assert.equal(context.input.value, '');
  assert.equal(context.state.piece, 'caballo');
  assert.deepEqual(events, ['simulacion_reiniciada']);
});

test('otras combinaciones, la repetición y una respuesta en curso no reinician', () => {
  const {calls, events, key} = setup();
  key({altKey:false}); key({ctrlKey:false}); key({key:'s'}); key({repeat:true});
  const ocupado = setup({busy:true});
  ocupado.key();
  assert.deepEqual([...calls, ...events, ...ocupado.calls, ...ocupado.events], []);
});

test('el reinicio figura en Atajos, sin botón, y no hay acceso a la interfaz anterior', () => {
  const html = fs.readFileSync(require.resolve('../static/lienzo.html'), 'utf8');
  assert.doesNotMatch(html, /resetBtn|\/anterior/);
  assert.match(html.slice(html.indexOf('id="helpModal"')), /<kbd>R<\/kbd><\/dt><dd>Reiniciar el lienzo/);
});
