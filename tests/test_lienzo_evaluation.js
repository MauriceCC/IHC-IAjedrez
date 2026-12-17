'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {webcrypto} = require('node:crypto');

function setup() {
  const keyboard = [], elements = [], saved = [], events = [], reviewed = [], videos = [], captureRequests = [];
  const storage = {saveError:'', readError:'', emptyRead:false};
  let clock = 1000, resets = 0;
  function element(tag) {
    return {tag, dataset:{}, handlers:{}, open:false, innerHTML:'',
      addEventListener(name, fn) { this.handlers[name] = fn; },
      showModal() { this.open = true; }, close() { this.open = false; }};
  }
  const ui = {overlay:null};
  const document = {createElement:element, head:{append() {}},
    body:{append(el) { elements.push(el); }}, querySelector:() => ui.overlay,
    addEventListener(name, fn) { if (name === 'keydown') keyboard.push(fn); }};
  const E = {session:{id:'initial', status:'activa', methods:{eye:false}}, now:() => clock,
    record:(event, data) => events.push({event, ...data}), refreshCapture() {},
    save() { if (storage.saveError) return {ok:false,error:storage.saveError}; if (this.session.usability) { const i = saved.findIndex(s => s.id === this.session.id); const copy = structuredClone(this.session); if (i < 0) saved.push(copy); else saved[i] = copy; } return {ok:true}; },
    async newParticipant(pid) { this.session = {id:webcrypto.randomUUID(), pid, inicio_t:clock, status:'activa', methods:{eye:false}}; },
    close() { this.session.status = 'finalizada'; this.save(); return this.recorder?.stop?.(); },
  };
  const root = {IHCEvaluation:E, EvaluationStore:{loadAll:() => { if (storage.readError) throw Error(storage.readError); return {sessions:storage.emptyRead?[]:saved}; }},
    GazeHeatmap:{open:session => reviewed.push(session)},
    SessionReplay:{open:(session,options) => { videos.push({session,options}); }},
    IAjedrezLienzo:{ready:() => true, reset() { resets++; }}, IAjedrezViewState:() => ({interface:'lienzo'})};
  const context = vm.createContext({window:root, document, crypto:webcrypto,
    FormData:class { constructor(form) { this.values = form.values; } get(key) { return this.values[key] || ''; } },
    confirm:() => true, setTimeout, URL, Blob});
  vm.runInContext(fs.readFileSync(require.resolve('../static/usability-protocol-core.js'), 'utf8'), context);
  vm.runInContext(fs.readFileSync(require.resolve('../static/lienzo-evaluation.js'), 'utf8'), context);
  const panel = elements[0];
  const key = (key, repeat = false) => keyboard[0]({key, ctrlKey:true, altKey:true, shiftKey:false, metaKey:false, repeat, preventDefault() {}, stopImmediatePropagation() {}});
  async function begin(pid = 'P01') {
    root.LienzoEvaluation.open();
    panel.handlers.submit({preventDefault() {}, target:{values:{pid}}});
    await new Promise(resolve => setImmediate(resolve));
  }
  const review = id => panel.handlers.click({target:{closest:() => ({dataset:{review:id}})}});
  const action = value => panel.handlers.click({target:{closest:() => ({dataset:{action:value}})}});
  const video = (id,mode) => panel.handlers.click({target:{closest:() => ({dataset:{video:id,mode}})}});
  E.recorder = {isPreparing:false,isRecording:false,request() { captureRequests.push('request'); this.isPreparing = true; },async calibrated() { captureRequests.push('calibrated'); }};
  return {root, E, panel, key, begin, events, saved, reviewed, review, storage, ui, action, video, videos, captureRequests, advance:ms => { clock += ms; }, get resets() { return resets; }};
}

test('el panel nace cerrado y registra participantes con un lienzo limpio', async () => {
  const app = setup();
  assert.equal(app.panel.open, false);
  await app.begin();
  assert.equal(app.E.session.pid, 'P01');
  assert.equal(app.E.session.usability.interface, 'lienzo');
  assert.equal(app.E.session.usability.automatic, false);
  assert.equal(app.resets, 1);
  assert.equal(app.E.protocol.isPaused, true);
});

test('detener y calificar son acciones separadas y la calificación no altera el tiempo', async () => {
  const app = setup(); await app.begin();
  app.key('s');
  assert.equal(app.panel.open, false);
  assert.equal(app.E.protocol.isPaused, false);
  app.advance(5000);
  app.key('l'); // No puede calificar mientras corre el reloj.
  assert.ok(app.E.protocol.activeRun);
  assert.equal(app.panel.open, false);
  app.key('e');
  const end = app.E.protocol.pending.end_t;
  app.advance(10000); app.key('h');
  const run = app.E.session.usability.runs[0];
  assert.equal(run.end_t, end);
  assert.equal(run.tiempo_total_s, 5);
  assert.equal(run.resultado, 'lograda_con_ayuda');
  assert.equal(app.root.LienzoEvaluation.selected, 'tarea2');
  assert.equal(app.E.protocol.activeRun, null);
});

test('abrir el panel pausa la medición y los atajos repetidos no duplican acciones', async () => {
  const app = setup(); await app.begin(); app.key('s');
  app.advance(2000); app.key('u');
  assert.equal(app.E.protocol.isPaused, true);
  app.advance(8000); app.key('u'); app.advance(3000);
  app.key('y', true);
  assert.equal(app.E.protocol.activeRun.ayudas, 0);
  app.key('y'); app.key('e'); app.key('n');
  const run = app.E.session.usability.runs[0];
  assert.equal(run.tiempo_total_s, 5);
  assert.equal(run.ayudas, 1);
  assert.equal(run.resultado, 'no_lograda');
});

test('finalizar exige calificación y un nuevo participante conserva los resultados anteriores', async () => {
  const app = setup(); await app.begin(); app.key('s');
  assert.throws(() => app.root.LienzoEvaluation.finish(), /Detén y califica/);
  app.key('e'); app.key('a'); await app.root.LienzoEvaluation.finish();
  assert.equal(app.E.session.status, 'finalizada');
  await app.begin('P02');
  assert.equal(app.E.session.pid, 'P02');
  assert.ok(app.saved.some(s => s.pid === 'P01' && s.usability.runs[0].resultado === 'abandonada'));
});

test('la sesión finalizada permite revisar el mapa aunque el historial guardado esté vacío', async () => {
  const app = setup(); app.storage.emptyRead = true;
  await app.begin(); await app.root.LienzoEvaluation.finish();
  assert.match(app.panel.innerHTML, /Ver mapa \/ recorrido de puntos de esta sesión/);
  assert.match(app.panel.innerHTML, /P01 · sesión actual/);
  assert.match(app.panel.innerHTML, /no se encontró una copia guardada/);
  await app.review(app.E.session.id);
  assert.equal(app.reviewed.length, 1);
  assert.equal(app.reviewed[0], app.E.session);
});

test('un fallo de cuota se muestra por separado del mensaje de finalización', async () => {
  const app = setup(); app.storage.saveError = 'Cuota local agotada';
  await app.begin(); await app.root.LienzoEvaluation.finish();
  assert.match(app.panel.innerHTML, /role="alert"/);
  assert.match(app.panel.innerHTML, /Cuota local agotada/);
  assert.match(app.panel.innerHTML, /sin respaldo local confirmado/);
  assert.doesNotMatch(app.panel.innerHTML, /Sesión finalizada y guardada localmente/);
  assert.match(app.panel.innerHTML, /Exporta el JSON antes de recargar/);
  await app.review(app.E.session.id);
  assert.equal(app.reviewed[0], app.E.session);
});

test('el almacenamiento bloqueado no impide mostrar ni revisar la sesión en memoria', async () => {
  const app = setup(); app.storage.readError = 'Acceso bloqueado';
  await app.begin(); await app.root.LienzoEvaluation.finish();
  assert.equal(app.E.session.pid, 'P01');
  assert.match(app.panel.innerHTML, /No se pudo leer el almacenamiento local: Acceso bloqueado/);
  await app.review(app.E.session.id);
  assert.equal(app.reviewed[0], app.E.session);
});

test('la sesión viva prevalece sobre una copia guardada anterior sin duplicar filas', async () => {
  const app = setup(); await app.begin(); await app.root.LienzoEvaluation.finish();
  app.saved[0].status = 'activa';
  app.E.session.eye = {gaze:[{t:1000,x:20,y:30}]};
  app.root.LienzoEvaluation.open();
  assert.equal((app.panel.innerHTML.match(/P01 · sesión actual/g)||[]).length, 1);
  await app.review(app.E.session.id);
  assert.equal(app.reviewed[0].status, 'finalizada');
  assert.equal(app.reviewed[0].eye.gaze.length, 1);
});

test('un fallo reportado por el guardado automático aparece al abrir el panel', async () => {
  const app = setup(); await app.begin();
  app.E.persistenceError = 'Fallo del respaldo automático';
  app.root.LienzoEvaluation.open();
  assert.match(app.panel.innerHTML, /Fallo del respaldo automático/);
});

test('preparar vídeo pide consentimiento sin arrancar una tarea y funciona sin cámara', async () => {
  const app = setup(); await app.begin();
  await app.action('record');
  assert.deepEqual(app.captureRequests, ['request', 'calibrated']);
  assert.equal(app.panel.open, false);
  assert.equal(app.E.protocol.activeRun, null);
  assert.equal(app.E.session.methods.eye, false);
  app.key('s');
  assert.equal(app.E.protocol.activeRun, null);
  app.E.recorder.isPreparing = false; // El participante puede rechazar el vídeo.
  app.key('s');
  assert.ok(app.E.protocol.activeRun);
});

test('no se inicia una tarea mientras está abierto el consentimiento de grabación', async () => {
  const app = setup(); await app.begin();
  app.ui.overlay = {id:'recording-consent'};
  app.key('s');
  assert.equal(app.E.protocol.activeRun, null);
});

test('una sesión sin vídeo conserva el mapa e informa que no hay grabación retrospectiva', async () => {
  const app = setup(); await app.begin(); await app.root.LienzoEvaluation.finish();
  assert.match(app.panel.innerHTML, /Esta sesión no tiene vídeo grabado/);
  assert.match(app.panel.innerHTML, /data-mode="original" disabled/);
  await app.video(app.E.session.id, 'gaze');
  assert.equal(app.videos.length, 0);
  await app.review(app.E.session.id);
  assert.equal(app.reviewed.length, 1);
});

test('los cuatro modos abren el reproductor sobre la grabación de la sesión en memoria', async () => {
  const app = setup(); await app.begin();
  app.E.session.recording = {status:'completa',chunk_count:2};
  await app.root.LienzoEvaluation.finish();
  for (const mode of ['original', 'gaze', 'heat', 'combined']) {
    assert.match(app.panel.innerHTML, new RegExp(`data-mode="${mode}" >`));
    await app.video(app.E.session.id, mode);
    assert.equal(app.videos.at(-1).session, app.E.session);
    assert.equal(app.videos.at(-1).options.mode, mode);
  }
  app.videos.at(-1).options.onClose();
  assert.equal(app.panel.open, true);
});

test('finalizar espera los últimos fragmentos antes de habilitar vídeo o nuevo participante', async () => {
  const app = setup(); await app.begin();
  app.E.session.recording = {status:'grabando',chunk_count:0};
  let complete;
  app.E.recorder.stop = () => new Promise(resolve => { complete = () => { Object.assign(app.E.session.recording, {status:'completa',chunk_count:1}); resolve(); }; });
  const finishing = app.root.LienzoEvaluation.finish();
  assert.match(app.panel.innerHTML, /Terminando de guardar los fragmentos/);
  assert.match(app.panel.innerHTML, /data-mode="original" disabled/);
  await app.video(app.E.session.id, 'original');
  assert.equal(app.videos.length, 0);
  complete(); await finishing;
  assert.match(app.panel.innerHTML, /data-mode="original" >/);
  await app.video(app.E.session.id, 'original');
  assert.equal(app.videos.length, 1);
});
