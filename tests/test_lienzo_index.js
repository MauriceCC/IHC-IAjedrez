'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function setup() {
  const groups = ['knight', 'error-31', 'error-51', 'error-63'].map(group => {
    const title = {attrs:{}, setAttribute(key, value) { this.attrs[key] = value; }};
    const items = {hidden:false};
    return {dataset:{group}, title, items, querySelector:selector => selector === '.idx-title' ? title : items};
  });
  const nodes = new Map([
    ['x31', {flow:'others', ply:31}],
    ['a1_51', {flow:'others', ply:51}],
    ['o89', {flow:'knight', ply:89}],
  ]);
  const handlers = {}, focused = [];
  const nav = {innerHTML:'', addEventListener:(name, fn) => { handlers[name] = fn; }}, count = {};
  const context = vm.createContext({
    nodes, document:{querySelectorAll:() => groups},
    $:id => id === 'indexNav' ? nav : count,
    state:{step:3, listed:false, log:[], flow:'knight'},
    updateActive() {}, focusTarget:target => focused.push(target),
  });
  const source = fs.readFileSync(require.resolve('../static/lienzo.js'), 'utf8');
  vm.runInContext(source.slice(source.indexOf('let indexGroup;'), source.indexOf('let activeQueued = false;')), context);
  const clickHandler = source.indexOf("$('indexNav').addEventListener('click'");
  vm.runInContext(source.slice(clickHandler, source.indexOf('/* ---------- Selección y teclado')), context);
  const clickTitle = (group, target) => {
    const title = {dataset:{target}, getAttribute:key => group.title.attrs[key] ?? null, closest:() => group};
    handlers.click({target:{closest:() => title}});
  };
  return {context, groups, nav, focused, clickTitle, run:code => vm.runInContext(code, context)};
}

test('solo el grupo seleccionado muestra sus partes y cambia aria-expanded', () => {
  const {groups, run} = setup();
  run("selectIndexGroup('knight')");
  assert.deepEqual(groups.map(g => g.items.hidden), [false, true, true, true]);
  run("selectIndexGroup('error-31')");
  assert.deepEqual(groups.map(g => g.items.hidden), [true, false, true, true]);
  assert.deepEqual(groups.map(g => g.title.attrs['aria-expanded']), ['false', 'true', 'false', 'false']);
  run('selectIndexGroup(null)');
  assert.ok(groups.every(g => g.items.hidden));
});

test('nodos y marcos del lienzo identifican el grupo correspondiente', () => {
  const {run} = setup();
  for (const target of ['n-end', 'e89', 'alt1', 'n-sum', 'n-cmp', 'o89', 'frame:f2']) {
    assert.equal(run(`indexGroupForTarget('${target}')`), 'knight');
  }
  for (const target of ['x31', 'frame:ox31', 'frame:oa31']) {
    assert.equal(run(`indexGroupForTarget('${target}')`), 'error-31');
  }
  assert.equal(run("indexGroupForTarget('a1_51')"), 'error-51');
  assert.equal(run("indexGroupForTarget('ominor')"), null);
});

test('reconstruir el índice conserva el grupo seleccionado y no incluye ejemplos', () => {
  const {groups, nav, run} = setup();
  run('buildIndex()');
  assert.equal(groups[0].items.hidden, false);
  assert.equal(groups[3].items.hidden, true);
  assert.match(nav.innerHTML, /aria-controls="idx-knight"/);
  assert.doesNotMatch(nav.innerHTML, /example|dama/);
  run("selectIndexGroup('error-51'); buildIndex()");
  assert.deepEqual(groups.map(g => g.items.hidden), [true, true, false, true]);
});

test('pulsar el título de un grupo abierto lo contrae sin mover el lienzo', () => {
  const {groups, focused, clickTitle} = setup();
  clickTitle(groups[1], 'o31');
  assert.equal(groups[1].items.hidden, false);
  clickTitle(groups[1], 'o31');
  assert.ok(groups.every(g => g.items.hidden));
  assert.deepEqual(focused, ['o31']);
  clickTitle(groups[1], 'o31');
  assert.equal(groups[1].items.hidden, false);
});

test('el índice solo lista lo que ya se consultó', () => {
  const {context, nav, run} = setup();
  const labels = () => [...nav.innerHTML.matchAll(/<span class="dot"><\/span>([^<]+)/g)].map(m => m[1]);
  context.state.step = 1; run('buildIndex()');
  assert.deepEqual(labels(), ['Desenlace']);
  context.state.step = 2; run('buildIndex()');
  assert.deepEqual(labels(), ['Desenlace', 'En qué te equivocaste', 'Resumen']);
  context.state.step = 3; run('buildIndex()');
  assert.equal(labels().length, 6);
  assert.doesNotMatch(nav.innerHTML, /pending|consulta \d/);
});
