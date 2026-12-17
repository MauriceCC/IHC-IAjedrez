'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const read = name => fs.readFileSync(require.resolve('../static/' + name), 'utf8');
const html = read('home.html'), css = read('home.css'), lienzo = read('lienzo.css');

test('el inicio comparte estilos y modos de visualización con el lienzo', () => {
  const canvas = read('lienzo.html');
  for (const file of [/lienzo\.css\?v=\w+/, /lienzo-display\.js\?v=\w+/]) assert.equal(html.match(file)?.[0], canvas.match(file)[0]);
  assert.ok(html.indexOf('lienzo.css') < html.indexOf('home.css'));
  const panel = page => page.match(/<section class="display-panel"[\s\S]*?<\/section>/)[0];
  assert.equal(panel(html), panel(canvas));
});

test('los colores del inicio salen de variables que el lienzo define', () => {
  const used = new Set([...css.matchAll(/var\(--([a-z0-9-]+)/g)].map(m => m[1]));
  for (const name of used) assert.ok(lienzo.includes(`--${name}:`), `--${name}`);
});

test('ningún texto del inicio baja de 12 px ni usa mayúsculas sostenidas', () => {
  // Las piezas de la miniatura son dibujo, no texto.
  const text = css.split('\n').filter(l => !l.startsWith('.thumb .pc')).join('\n');
  const sizes = [...text.matchAll(/font(?:-size)?:[^;}]*?(\d+(?:\.\d+)?)px/g)].map(m => +m[1]);
  assert.ok(sizes.length > 15);
  assert.ok(Math.min(...sizes) >= 12, `mínimo encontrado: ${Math.min(...sizes)}`);
  assert.doesNotMatch(css, /text-transform:uppercase/);
});
