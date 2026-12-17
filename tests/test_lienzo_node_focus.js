'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function setup() {
  const handlers = {}, listeners = {}, focused = [], selected = [], actions = [];
  const node = {dataset:{id:'alt1'}, offsetLeft:100, offsetTop:200, style:{}};
  const context = vm.createContext({
    viewport:{addEventListener:(name, fn) => { handlers[name] = fn; }},
    world:{addEventListener:(name, fn) => { handlers[name] = fn; }},
    addEventListener:(name, fn) => { listeners[name] = fn; },
    removeEventListener:name => { delete listeners[name]; },
    cancelAnimationFrame() {}, anim:0, view:{k:1}, refresh() {},
    select:id => selected.push(id), focusTarget:(...args) => focused.push(args),
    navs:new Map([['alt1', {act:action => actions.push(action)}]]),
  });
  const source = fs.readFileSync(require.resolve('../static/lienzo.js'), 'utf8');
  vm.runInContext(source.slice(source.indexOf('let draggedNode = null'), source.indexOf("world.addEventListener('focusin'")), context);
  const click = (control = false, x = 10, y = 10) => handlers.click({clientX:x, clientY:y, target:{closest:selector => {
    if (selector === '.node') return node;
    if (control && selector === '[data-nav]') return {dataset:{nav:'next'}};
    if (control && selector.startsWith('button,')) return {};
    return null;
  }}});
  const press = (x = 10, y = 10) => handlers.pointerdown({button:0, clientX:x, clientY:y, target:{closest:selector => selector.startsWith('.node,') ? node : null}});
  press();
  const drag = (dx, dy) => {
    context.node = node;
    vm.runInContext('dragNode({preventDefault() {}, clientX:10, clientY:10}, node)', context);
    listeners.pointermove({clientX:10 + dx, clientY:10 + dy});
    listeners.pointerup();
  };
  return {click, press, drag, focused, selected, actions, node};
}

test('clic en un nodo lo selecciona y acerca sin destello', () => {
  const {click, focused, selected} = setup();
  click();
  assert.deepEqual(selected, ['alt1']);
  assert.equal(focused.length, 1);
  assert.equal(focused[0][0], 'alt1');
  assert.equal(focused[0][1].flash, false);
});

test('los botones de navegación no vuelven a acercar el lienzo', () => {
  const {click, focused, actions} = setup();
  click(true);
  assert.deepEqual(actions, ['next']);
  assert.equal(focused.length, 0);
});

test('arrastrar un nodo no activa el acercamiento al soltar', () => {
  const {drag, click, focused, node} = setup();
  drag(20, 30);
  click();
  assert.equal(node.style.left, '120px');
  assert.equal(node.style.top, '230px');
  assert.equal(focused.length, 0);
});

test('un movimiento mínimo al pulsar el encabezado se considera clic', () => {
  const {drag, click, focused, node} = setup();
  drag(1, 1);
  click();
  assert.equal(node.style.left, undefined);
  assert.equal(focused.length, 1);
});

test('arrastrar para seleccionar texto dentro de un nodo no acerca el lienzo', () => {
  const {press, click, focused} = setup();
  press(10, 10);
  click(false, 80, 12);
  assert.equal(focused.length, 0);
  press(80, 12);
  click(false, 81, 12);
  assert.equal(focused.length, 1);
});
