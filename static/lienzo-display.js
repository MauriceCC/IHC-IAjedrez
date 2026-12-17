/* Visualización del lienzo: tema, contraste, colores para daltonismo y texto grande.
 * Se carga en <head> para aplicar las preferencias antes de pintar. Usa clases en <html>
 * porque las capturas de mirada (gaze-views.js) guardan las clases de la página. */
(function (root) {
'use strict';
const KEY = 'iajedrez:lienzo:display', html = document.documentElement;
const THEMES = ['auto', 'light', 'dark'], FLAGS = {contrast:'hc', cvd:'cvd', big:'big'};
const dark = root.matchMedia('(prefers-color-scheme: dark)'), more = root.matchMedia('(prefers-contrast: more)');
let saved = {};
try { saved = JSON.parse(root.localStorage.getItem(KEY)) || {}; } catch { saved = {}; }
// Lo que el usuario no ha elegido sigue al sistema operativo.
const current = () => ({theme:THEMES.includes(saved.theme) ? saved.theme : 'auto', contrast:saved.contrast ?? more.matches, cvd:!!saved.cvd, big:!!saved.big});
function apply() {
  const s = current();
  html.classList.toggle('dark', s.theme === 'dark' || s.theme === 'auto' && dark.matches);
  for (const [name, cls] of Object.entries(FLAGS)) html.classList.toggle(cls, s[name]);
  root.dispatchEvent(new Event('lienzo:display'));
}
function set(name, value) {
  saved[name] = value;
  try { root.localStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* sin almacenamiento: vale para esta visita */ }
  apply();
  root.IHCEvaluation?.record('visualizacion_cambiada', current());
}
dark.addEventListener('change', apply); more.addEventListener('change', apply);
apply();
root.LienzoDisplay = {current, set, close() {}};

document.addEventListener('DOMContentLoaded', () => {
  const btn = document.getElementById('displayBtn'), panel = document.getElementById('displayPanel');
  const sync = () => {
    const s = current();
    panel.querySelectorAll('[name=theme]').forEach(r => { r.checked = r.value === s.theme; });
    panel.querySelectorAll('[data-flag]').forEach(c => { c.checked = s[c.dataset.flag]; });
  };
  const toggle = open => { panel.hidden = !open; btn.setAttribute('aria-expanded', String(open)); if (open) sync(); };
  root.LienzoDisplay.close = () => toggle(false);
  btn.addEventListener('click', () => toggle(panel.hidden));
  panel.addEventListener('change', e => e.target.name === 'theme' ? set('theme', e.target.value) : set(e.target.dataset.flag, e.target.checked));
  document.addEventListener('pointerdown', e => { if (!panel.hidden && !e.target.closest('#displayPanel,#displayBtn')) toggle(false); });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || panel.hidden) return;
    e.stopImmediatePropagation(); toggle(false); btn.focus();
  }, true);
});
})(window);
