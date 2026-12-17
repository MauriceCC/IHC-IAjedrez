'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(require.resolve('../static/lienzo.js'), 'utf8');
function setup(reduced = false, bounds = null) {
  const listeners = {}, frames = [];
  const add = (n, f) => (listeners[n] ||= []).push(f);
  const on = new Proxy({}, {get:(_, n) => e => listeners[n].forEach(f => f(e))});
  const context = vm.createContext({
    reduced, anim:0, view:{x:0, y:0, k:1}, performance:{now:() => 0},
    viewport:{clientWidth:1000, clientHeight:600, getBoundingClientRect:() => ({left:0, top:0})}, contentBounds:() => bounds,
    document:{addEventListener:add}, addEventListener:add,
    requestAnimationFrame:f => frames.push(f), cancelAnimationFrame(id) { if (id) frames.length = 0; },
    applyView() {}, zoomAt(k) { context.view.k = k; },
  });
  vm.runInContext(source.slice(source.indexOf('/* Desplazar con el teclado'), source.indexOf('const READABLE')), context);
  const tick = t => frames.splice(0).forEach(f => f(t));
  const wheel = (o, t = 0) => context.onWheel({preventDefault() {}, timeStamp:t, deltaMode:0, deltaX:0, deltaY:0, clientX:0, clientY:0, ...o});
  const key = (key, code, extra = {}) => { const dir = context.panKey({key, ...extra}); if (dir) context.startPan(code, dir, !!extra.repeat); return !!dir; };
  return {view:context.view, on, tick, wheel, key};
}

test('W A S D y Mayús + flechas desplazan; las flechas solas no', () => {
  const {key, view, tick, on} = setup();
  assert.equal(key('ArrowLeft', 'ArrowLeft'), false);
  assert.equal(key('D', 'KeyD'), true);
  tick(40); assert.ok(view.x < 0 && view.y === 0);
  on.keyup({code:'KeyD'});
  const x = view.x; tick(80); assert.equal(view.x, x);
  assert.equal(key('ArrowUp', 'ArrowUp', {shiftKey:true}), true);
  tick(40); assert.ok(view.y > 0);
});

test('cambiar de ventana detiene el desplazamiento', () => {
  const {key, view, tick, on} = setup();
  key('s', 'KeyS'); on.blur(); tick(40);
  assert.equal(view.y, 0);
});

test('con movimiento reducido cada pulsación avanza un paso, sin animación', () => {
  const {key, view} = setup(true);
  key('d', 'KeyD'); key('d', 'KeyD', {repeat:true});
  assert.equal(view.x, -180);
});

test('deslizar dos dedos desplaza en ambas direcciones y nunca cambia el zoom', () => {
  const {wheel, view} = setup();
  wheel({deltaX:3, deltaY:5}); wheel({deltaY:120}); wheel({deltaY:-40, deltaX:-200});
  assert.deepEqual({...view}, {x:197, y:-85, k:1});
});

test('separar los dedos acerca y juntarlos aleja, con un límite por evento', () => {
  const {wheel, view} = setup();
  wheel({ctrlKey:true, deltaY:-4}); assert.ok(view.k > 1.05 && view.k < 1.08);
  wheel({ctrlKey:true, deltaY:4}); assert.ok(Math.abs(view.k - 1) < 1e-9);
  wheel({ctrlKey:true, deltaY:-500}); assert.ok(view.k < 1.3);
  assert.equal(view.x, 0);
});

test('Mayús + rueda desplaza en horizontal; Firefox cuenta en líneas', () => {
  const {wheel, view} = setup();
  wheel({deltaY:120, shiftKey:true}); assert.equal(view.x, -120); assert.equal(view.y, 0);
  wheel({deltaMode:1, deltaY:3}); assert.equal(view.y, -99);
});

test('un gesto con impulso no pierde de vista el contenido, y siempre se puede volver', () => {
  const {wheel, view} = setup(false, {x:0, y:0, w:500, h:400});
  wheel({deltaX:5000, deltaY:5000}); assert.deepEqual({x:view.x, y:view.y}, {x:-410, y:-310});
  wheel({deltaX:-9000, deltaY:-9000}); assert.deepEqual({x:view.x, y:view.y}, {x:910, y:510});
  view.x = -2000; wheel({deltaX:-100}); assert.equal(view.x, -1900);  // vuelve con el gesto, sin saltos
});

test('pellizcar fuera del lienzo no amplía la página, pero Ctrl + rueda sí puede', () => {
  const {on} = setup();
  let prevented = 0;
  const e = {ctrlKey:true, preventDefault() { prevented++; }};
  on.wheel(e); assert.equal(prevented, 1);
  on.keydown({ctrlKey:true}); on.wheel(e); assert.equal(prevented, 1);
  on.keyup({ctrlKey:false, code:'ControlLeft'}); on.wheel(e); assert.equal(prevented, 2);
});
