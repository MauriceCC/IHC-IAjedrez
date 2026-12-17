'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const css = fs.readFileSync(require.resolve('../static/lienzo.css'), 'utf8');
const js = fs.readFileSync(require.resolve('../static/lienzo.js'), 'utf8');
// Variables resultantes para un conjunto de modos (clases de <html>), respetando la especificidad.
function palette(modes) {
  const blocks = [...css.matchAll(/^(:root|html(?:\.[a-z]+)+)\{([^}]*--[^}]*)\}/gm)]
    .map(m => ({classes:m[1] === ':root' ? [] : m[1].split('.').slice(1), body:m[2]}))
    .filter(b => b.classes.every(c => modes.includes(c)));
  blocks.sort((x, y) => x.classes.length - y.classes.length);  // sort es estable: a igual peso, gana la última
  return Object.assign({}, ...blocks.map(b => Object.fromEntries([...b.body.matchAll(/--([a-z0-9-]+):([^;]+)/g)].map(m => [m[1], m[2].trim()]))));
}
const MODES = [[], ['dark'], ['cvd'], ['hc']].concat([['cvd', 'dark'], ['hc', 'dark'], ['hc', 'cvd'], ['hc', 'cvd', 'dark']]);
function luminance(hex) {
  if (hex.length === 4) hex = '#' + [...hex.slice(1)].map(c => c + c).join('');
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
  return .2126 * r + .7152 * g + .0722 * b;
}
const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };

test('ningún texto baja de 12 px ni usa mayúsculas sostenidas', () => {
  const sizes = [...css.matchAll(/font(?:-size)?:[^;}]*?(\d+(?:\.\d+)?)px/g)].map(m => +m[1]);
  assert.ok(sizes.length > 40);
  assert.ok(Math.min(...sizes) >= 12, `mínimo encontrado: ${Math.min(...sizes)}`);
  assert.doesNotMatch(css, /text-transform:uppercase/);
});

test('el texto cumple 4,5:1 en todos los modos (7:1 el texto principal con contraste alto)', () => {
  const pairs = [['ink', 'card'], ['ink2', 'card'], ['ink2', 'chip'], ['muted', 'page'], ['muted', 'card'], ['muted', 'raise'], ['blue-dark', 'card'], ['blue-dark', 'blue-soft'],
    ['red', 'red-soft'], ['amber', 'amber-soft'], ['green', 'green-soft'], ['teal', 'teal-soft'], ['red', 'card'], ['green', 'card'], ['nav-ink', 'nav']];
  for (const modes of MODES) {
    const p = palette(modes);
    for (const [text, bg] of pairs) assert.ok(contrast(p[text], p[bg]) >= 4.5, `${modes.join('+') || 'claro'}: ${text} sobre ${bg}`);
    assert.ok(contrast('#ffffff', p.fill) >= 4.5, `${modes}: blanco sobre fill`);
    assert.ok(contrast(p['line-strong'], p.card) >= 3, `${modes}: borde de controles`);
    if (modes.includes('hc')) for (const t of ['ink', 'ink2', 'muted']) assert.ok(contrast(p[t], p.card) >= 7, `${modes}: ${t}`);
  }
});

test('las flechas se distinguen de las casillas por brillo, no solo por tono', () => {
  for (const modes of MODES) {
    const p = palette(modes);
    for (const arrow of ['a-move', 'a-threat', 'a-chance', 'a-next']) {
      assert.ok(contrast(p[arrow], p['sq-l']) >= 2.4, `${modes}: ${arrow} sobre casilla clara`);
    }
  }
});

test('las consultas bloqueadas se pueden pulsar para saber qué falta', () => {
  assert.doesNotMatch(js, /st === 'locked' \? `disabled/);
  assert.match(js, /st === 'locked' \? `title="\$\{need\}"`/);
});

test('los textos no dependen del color para señalar una flecha', () => {
  assert.doesNotMatch(js, /flecha (naranja|verde|roja|azul)/);
});

test('«Texto grande» alcanza a los textos del lienzo', () => {
  for (const rule of ['.note{', '.step-text{', '.node-head h3{', '.badge{', '.tag{', '.lesson{', '.legend{', 'table.summary{', '.edge-label{', '.frame-title{']) {
    const line = css.split('\n').find(l => l.startsWith(rule));
    assert.match(line, /font-size:calc\([\d.]+px\*var\(--fn\)\)/, rule);
  }
  assert.ok(+palette(['big']).fn >= 1.2);
});

test('«← Historial» va a la izquierda, separado de las herramientas del lienzo', () => {
  const html = fs.readFileSync(require.resolve('../static/lienzo.html'), 'utf8');
  assert.ok(html.indexOf('id="historyLink"') < html.indexOf('class="brand"'));
  const tools = html.slice(html.indexOf('class="top-actions"'), html.indexOf('</header>'));
  assert.doesNotMatch(tools, /href="\/"/);
});
