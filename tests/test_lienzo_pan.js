'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(require.resolve('../static/lienzo.js'), 'utf8');
function setup(reduced = false) {
  const on = {}, frames = [];
  const context = vm.createContext({
    reduced, anim:0, view:{x:0, y:0, k:1}, performance:{now:() => 0},
    viewport:{getBoundingClientRect:() => ({left:0, top:0})},
    document:{addEventListener:(n, f) => { on[n] = f; }}, addEventListener:(n, f) => { on[n] = f; },
    requestAnimationFrame:f => frames.push(f), cancelAnimationFrame(id) { if (id) frames.length = 0; },
    applyView() {}, zoomAt(k) { context.view.k = k; },
  });
  vm.runInContext(source.slice(source.indexOf('/* Desplazar con el teclado'), source.indexOf('const READABLE')), context);
  const tick = t => frames.splice(0).forEach(f => f(t));
  const wheel = (o, t = 0) => context.onWheel({preventDefault() {}, timeStamp:t, deltaMode:0, deltaX:0, deltaY:0, clientX:0, clientY:0, wheelDeltaY:-(o.deltaY || 0) * 3, ...o});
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

test('dos dedos desplazan en ambas direcciones sin cambiar el zoom, aunque el gesto se acelere', () => {
  const {wheel, view} = setup();
  wheel({deltaX:3, deltaY:5}); wheel({deltaY:120, wheelDeltaY:-120}, 16);
  assert.deepEqual({...view}, {x:-3, y:-125, k:1});
});

test('la rueda del ratón acerca y con Mayús desplaza en horizontal', () => {
  const {wheel, view} = setup();
  wheel({deltaY:-120, wheelDeltaY:120}); assert.ok(view.k > 1);
  const k = view.k;
  wheel({deltaY:120, wheelDeltaY:-120, shiftKey:true}, 1000);
  assert.equal(view.x, -120); assert.equal(view.k, k);
  const lines = setup(); lines.wheel({deltaMode:1, deltaY:-3}); assert.ok(lines.view.k > 1.1);  // Firefox
});

test('pellizcar acerca y aleja, con un límite por evento', () => {
  const {wheel, view} = setup();
  wheel({ctrlKey:true, deltaY:-4}); assert.ok(view.k > 1.03 && view.k < 1.05);
  wheel({ctrlKey:true, deltaY:-500}); assert.ok(view.k < 1.4);
  assert.equal(view.x, 0);
});
