/* IAjedrez · Lienzo de análisis (rediseño).
 * Prototipo de interfaz: las consultas se simulan con el informe real de Stockfish
 * guardado (static/lienzo-data.js). Ideas adaptadas de DesignTrace (CHI '26):
 *  - Nodos como unidades interactivas con historia local (← → en cada tablero).
 *  - Rastro de exploración: nodos enlazados como lista/línea de tiempo y ramas de alternativas.
 *  - Trazabilidad: cada nodo indica la consulta que lo generó y lleva etiquetas semánticas.
 *  - Plantillas de consulta con huecos variables (la pieza) sugeridos por la IA.
 *  - Varias escalas: índice (cronológico), vista general (espacial) y nodos contraíbles.
 */
(() => {
'use strict';
const D = window.LIENZO_DATA;
const P = D.plies;
const $ = id => document.getElementById(id);
const GLYPH = {K:'♔',Q:'♕',R:'♖',B:'♗',N:'♘',P:'♙',k:'♚',q:'♛',r:'♜',b:'♝',n:'♞',p:'♟'};
const FILES = 'abcdefgh';
const STORE = 'iajedrez:lienzo:v1';
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const fmt = cp => cp == null ? '—' : (cp > 0 ? '+' : cp < 0 ? '−' : '') + (Math.abs(cp) / 100).toFixed(2).replace('.', ',');
const moveLabel = (ply, san) => { const n = Math.ceil(ply / 2); return ply % 2 ? `${n}.${san}` : `${n}…${san}`; };
const plyLabel = p => p ? moveLabel(p, P[p].san) : 'Posición inicial';
const trunc = (s, n) => s.length > n ? s.slice(0, n - 1) + '…' : s;
const norm = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const wait = ms => new Promise(r => setTimeout(r, ms));
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- Contenido del análisis (partida de Timmy-t, blancas) ---------- */
const LOSSES = [
  {key:'caballo', glyph:'♘', note:'perdido sin compensación en 45…Cxc7', lost:true},
  {key:'dama', glyph:'♕', note:'cambiada en 38…Dxf3+ 39.Rxf3', msg:'Tu dama no se perdió: se cambió por la dama rival en 38…Dxf3+ 39.Rxf3.'},
  {key:'torre', glyph:'♖', note:'cambiadas en 18…Txc1 y 31.Txc8+', msg:'Tus torres no se perdieron: se cambiaron en 18…Txc1 19.Dxc1 y 31.Txc8+ Dxc8.'},
  {key:'alfil', glyph:'♗', note:'cambiados en 7.Axe7 y 19…Axe4', msg:'Tus alfiles se cambiaron por piezas equivalentes (7.Axe7 Dxe7 y 19…Axe4 20.Txe4).'},
  {key:'peón', glyph:'♙', note:'perdidos al final (53…Cxd4)', msg:'Los peones se perdieron al final (53…Cxd4, 54…Cxb3), cuando ya ibas sin el caballo y casi sin tiempo.'},
];
const SYN = {caballo:/caball|knight/, dama:/dama|reina|queen/, torre:/torre|rook/, alfil:/alfil|bishop/, 'peón':/peon|pawn/};

const PLY_NOTES = {
  82: '41…f4: el peón negro avanza. Tu caballo todavía está bien situado en e5.',
  83: '42.Cd7: el caballo deja la casilla central e5 y se adentra en el campo rival.',
  84: '42…Rg6: el rey negro se acerca al centro.',
  85: '43.Cc5: el caballo sigue lejos de tu rey y de tus peones.',
  86: '43…a5: negras avanzan en el flanco de dama.',
  87: '44.Cxe6: ganas un peón, pero el caballo queda junto al rey negro.',
  88: '44…Rf5: <b>el rey ataca tu caballo de e6</b>. Tienes que moverlo.',
  89: '45.Cc7??: la casilla c7 está controlada por el caballo de d5.',
  90: '<b>Desenlace · 45…Cxc7:</b> el caballo negro captura el tuyo. Material: 6 contra 8.',
};
const ERRORS = [
  {ply:83, badge:['neutral', 'Leve · −0,41'], text:'El caballo abandona e5, su mejor casilla central, y se mete en campo rival. Stockfish prefería <b>42.g4</b> (+0,64).', tags:[['move','Sale de e5']]},
  {ply:85, badge:['warning', 'Imprecisión · −0,66'], text:'El caballo sigue de excursión, lejos de tu rey. Era mejor activar el rey con <b>43.Re4</b> (+0,98).', tags:[['move','Lejos del rey']]},
  {ply:87, badge:['good', 'Correcta · mejor jugada'], text:'Ganas un peón, pero el caballo queda a una casilla del rey negro: tras <b>…Rf5</b> tendrá que huir.', tags:[['motif','Pieza expuesta']], next:'g6f5'},
  {ply:89, badge:['danger', 'Error grave · −8,76'], text:'Con el caballo atacado eliges <b>c7</b>, casilla que controla el caballo de d5. <b>…Cxc7</b> lo captura gratis.', tags:[['motif','Casilla controlada'],['piece','♘ Caballo']], threat:'d5c7', danger:['c7']},
];
const SUMMARY_ROWS = [
  {ply:83, type:'Leve', why:'Deja la casilla central e5'},
  {ply:85, type:'Imprecisión', why:'El caballo se aleja de su bando'},
  {ply:87, type:'Correcta', why:'Gana un peón, pero el caballo queda expuesto'},
  {ply:89, type:'Error grave', why:'Huye a c7, controlada por el Cd5', hl:true},
];
const ALT_INFO = {
  alt1: {title:'45.Cg7+', kind:'Alternativa 1', tags:[['move','Jaque'],['motif','Gana tiempo']], notes:[
    'Posición tras 44…Rf5: el rey negro ataca tu caballo de e6. La flecha naranja muestra la jugada propuesta.',
    '<b>45.Cg7+</b> Jaque: el caballo escapa ganando tiempo. Ninguna pieza negra controla g7.',
    '<b>45…Rg6</b> El rey sale del jaque y ataca ahora el caballo de g7.',
    '<b>46.Ce8</b> El caballo se retira a e8, lejos del rey y del caballo de d5. Conservas el peón de ventaja.',
    '<b>46…b4</b> Negras buscan contrajuego en el flanco de dama.',
    '<b>47.g4</b> Fijas el peón de g5 y cierras el flanco de rey.',
    '<b>47…f3</b> El peón negro avanza, pero tu peón de f2 lo bloquea.',
    '<b>48.Cd6</b> El caballo vuelve al centro: controla b5, c4, e4 y f5.',
    '<b>48…bxa3</b> Cambio de peones en a3. Stockfish valora la posición en <b>+3,43</b> para blancas.',
  ]},
  alt2: {title:'45.Cc5', kind:'Alternativa 2', tags:[['move','Retirada segura']], notes:[
    'Posición tras 44…Rf5: el rey negro ataca tu caballo de e6. La flecha naranja muestra la jugada propuesta.',
    '<b>45.Cc5</b> Retirada segura: ninguna pieza negra ataca c5.',
    '<b>45…fxg3</b> Negras cambian el peón de f4 por el de g3.',
    '<b>46.fxg3</b> Recapturas con el peón de f2.',
    '<b>46…h5</b> Negras avanzan el peón h.',
    '<b>47.Ce4</b> El caballo se centraliza y presiona el peón de g5.',
    '<b>47…h4</b> El peón ataca g3; tu caballo lo defiende.',
    '<b>48.Cc3</b> El caballo ataca el caballo de d5 y el peón de b5.',
    '<b>48…Cc7</b> El caballo negro se retira y defiende b5. Ventaja menor: <b>+0,96</b>.',
  ]},
};
const PROMPTS = {
  1: piece => `Hola IAjedrez, estaba jugando ajedrez y en determinado momento perdí mi ${piece}, ¿me ayudas?`,
  2: () => 'No recuerdo muy bien qué jugué, ¿puedes explicarme en qué me equivoqué?',
  3: () => '¿Qué pude haber hecho? Dame 2 jugadas alternativas.',
};
const THINK = {
  1: ['Leyendo la partida de Timmy-t (blancas)…', 'Buscando cuándo se capturó tu caballo…', 'Reconstruyendo el desenlace…'],
  2: ['Retrocediendo desde 45…Cxc7…', 'Revisando las jugadas del caballo…', 'Preparando el resumen…'],
  3: ['Volviendo a la posición tras 44…Rf5…', 'Consultando las candidatas de Stockfish…', 'Comparando alternativas…'],
};
const DONE = {
  1: 'Encontré <b>1</b> momento en que perdiste el caballo: <b>45.Cc7</b>, capturado por <b>45…Cxc7</b>. Lo añadí al lienzo; selecciona el desenlace y usa <kbd>←</kbd> para retroceder.',
  2: 'Revisé las 4 jugadas del caballo antes de perderlo. El error decisivo fue <b>45.Cc7??</b> (de +3,43 posible a −5,82). Al final hay un resumen.',
  3: 'Desde la posición tras 44…Rf5 te propongo 2 alternativas: <b>45.Cg7+</b> (+3,43) y <b>45.Cc5</b> (+0,96). Selecciona un tablero y usa <kbd>←</kbd> <kbd>→</kbd>.',
};

/* ---------- Estado ---------- */
const state = {step:0, piece:'caballo', queries:{}, selected:null, lastNav:null, busy:false};
const view = {x:40, y:40, k:1};
const nodes = new Map();
const frames = new Map();
const navs = new Map();
let edges = [];

const viewport = $('viewport'), world = $('world'), edgesSvg = $('edges');
const labelsLayer = document.createElement('div');
world.appendChild(labelsLayer);

/* ---------- Tablero ---------- */
const sqXY = sq => [FILES.indexOf(sq[0]) + .5, 8 - (+sq[1]) + .5];
const ARROW = {move:'#1d62d8', next:'#e0811f', threat:'#c0392b'};
function arrowShape(uci, kind) {
  const [x1, y1] = sqXY(uci.slice(0, 2)), [x2, y2] = sqXY(uci.slice(2, 4));
  const dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, px = -uy, py = ux;
  const tx = x2 - ux * .1, ty = y2 - uy * .1, bx = tx - ux * .42, by = ty - uy * .42, hw = .25;
  const sx = x1 + ux * .22, sy = y1 + uy * .22, c = ARROW[kind];
  const dash = kind === 'next' ? ' stroke-dasharray=".2 .13"' : '';
  return `<g opacity="${kind === 'move' ? .75 : .92}"><line x1="${sx}" y1="${sy}" x2="${bx}" y2="${by}" stroke="${c}" stroke-width=".15" stroke-linecap="round"${dash}/><polygon points="${tx},${ty} ${bx + px * hw},${by + py * hw} ${bx - px * hw},${by - py * hw}" fill="${c}"/></g>`;
}
function boardHTML(pos, {size = 200, arrows = [], danger = []} = {}) {
  const from = pos.uci ? pos.uci.slice(0, 2) : null, to = pos.uci ? pos.uci.slice(2, 4) : null;
  let checkSq = null;
  if (pos.check) checkSq = Object.keys(pos.pieces).find(s => pos.pieces[s] === (pos.turn === 'w' ? 'K' : 'k'));
  let html = '';
  for (let r = 8; r >= 1; r--) for (let f = 0; f < 8; f++) {
    const sq = FILES[f] + r, p = pos.pieces[sq];
    const cls = ['sq', (f + r) % 2 ? 'd' : 'l'];
    if (sq === from) cls.push('from'); if (sq === to) cls.push('to');
    if (danger.includes(sq)) cls.push('danger'); if (sq === checkSq) cls.push('check');
    html += `<div class="${cls.join(' ')}">${p ? `<span class="pc ${p === p.toUpperCase() ? 'w' : 'b'}">${GLYPH[p]}</span>` : ''}${r === 1 ? `<span class="coord file">${FILES[f]}</span>` : ''}${f === 0 ? `<span class="coord rank">${r}</span>` : ''}</div>`;
  }
  const svg = arrows.length ? `<svg class="arrows" viewBox="0 0 8 8">${arrows.map(a => arrowShape(a[0], a[1])).join('')}</svg>` : '';
  return `<div class="board" style="width:${size}px;--bs:${size}px" role="img" aria-label="${esc(pos.san ? 'Tablero tras ' + pos.san : 'Tablero')}">${html}${svg}</div>`;
}
const LEGEND = '<div class="legend"><span><i class="l-move"></i>jugada mostrada</span><span><i class="l-next"></i>jugada esperada</span><span><i class="l-threat"></i>amenaza</span></div>';

/* ---------- Tableros navegables (historia local del nodo) ---------- */
const NAV_HTML = `<div class="bwrap"></div><div class="nav"><button type="button" data-nav="first" title="Primera (Inicio)" aria-label="Primera jugada">|◀</button><button type="button" data-nav="prev" title="Anterior (←)" aria-label="Jugada anterior">◀</button><span class="count"></span><button type="button" data-nav="next" title="Siguiente (→)" aria-label="Jugada siguiente">▶</button><button type="button" data-nav="last" title="Última (Fin)" aria-label="Última jugada">▶|</button></div>`;
function makeNav(id, host, opts) {
  const nav = Object.assign({id, host, idx:0, count: i => `${i}/${opts.line.length - 1}`}, opts);
  nav.max = nav.line.length - 1;
  nav.render = () => {
    const pos = nav.line[nav.idx];
    host.querySelector('.bwrap').innerHTML = boardHTML(pos, {size:nav.size, arrows:nav.arrows(nav.idx), danger:nav.danger ? nav.danger(nav.idx) : []});
    host.querySelector('.count').textContent = nav.count(nav.idx);
    const t = host.querySelector('.step-text'); if (t) t.innerHTML = nav.caption(nav.idx);
    host.querySelector('[data-nav=first]').disabled = host.querySelector('[data-nav=prev]').disabled = nav.idx === 0;
    host.querySelector('[data-nav=last]').disabled = host.querySelector('[data-nav=next]').disabled = nav.idx === nav.max;
    if (nav.onRender) nav.onRender(nav.idx);
  };
  nav.go = i => { i = Math.max(0, Math.min(nav.max, i)); if (i !== nav.idx) { nav.idx = i; nav.render(); } };
  nav.act = a => nav.go(a === 'first' ? 0 : a === 'last' ? nav.max : nav.idx + (a === 'next' ? 1 : -1));
  navs.set(id, nav);
  nav.render();
  return nav;
}

/* ---------- Nodos, marcos y aristas ---------- */
function addFrame(id, title, sub) {
  const el = document.createElement('section');
  el.className = 'frame';
  el.innerHTML = `<div class="frame-title">${title}${sub ? `<small>${sub}</small>` : ''}</div>`;
  world.insertBefore(el, world.firstChild);
  frames.set(id, {id, el, members:[], rect:{x:0, y:0, w:0, h:0}});
}
function addNode(id, o) {
  const el = document.createElement('article');
  el.className = 'node' + (o.instant ? ' instant' : '');
  el.dataset.id = id;
  el.style.cssText = `left:${o.x}px;top:${o.y}px;width:${o.w}px;animation-delay:${o.instant ? 0 : o.delay || 0}ms`;
  if (o.navigable) { el.tabIndex = 0; el.setAttribute('aria-label', `${o.kind}: ${o.title}. Flechas izquierda y derecha para recorrer las jugadas.`); }
  const origin = o.origin ? `<footer class="node-origin" title="${esc(o.origin.text)}">↳ Consulta ${o.origin.n}: «${esc(trunc(o.origin.text, 46))}»</footer>` : '';
  el.innerHTML = `<header class="node-head"><span class="node-kind">${o.kind}</span><b>${o.title}</b><span class="node-tools"><button type="button" data-act="collapse" title="Contraer o expandir" aria-label="Contraer o expandir nodo" aria-expanded="true">–</button></span></header><div class="node-body">${o.body}</div>${origin}`;
  world.appendChild(el);
  nodes.set(id, {id, el, mm:o.mm || '', navigable:!!o.navigable});
  if (o.frame) frames.get(o.frame).members.push(id);
  return el;
}
const rectOf = el => ({x:el.offsetLeft, y:el.offsetTop, w:el.offsetWidth, h:el.offsetHeight});
function updateFrames() {
  frames.forEach(f => {
    const rs = f.members.map(id => rectOf(nodes.get(id).el));
    if (!rs.length) return;
    const x = Math.min(...rs.map(r => r.x)) - 26, y = Math.min(...rs.map(r => r.y)) - 38;
    const w = Math.max(...rs.map(r => r.x + r.w)) + 26 - x, h = Math.max(...rs.map(r => r.y + r.h)) + 26 - y;
    f.rect = {x, y, w, h};
    Object.assign(f.el.style, {left:x + 'px', top:y + 'px', width:w + 'px', height:h + 'px'});
  });
}
function edgeGeom(a, b) {
  let x1, y1, x2, y2, v;
  if (b.y >= a.y + a.h - 4) { x1 = a.x + a.w / 2; y1 = a.y + a.h; x2 = b.x + b.w / 2; y2 = b.y; v = true; }
  else if (b.x >= a.x + a.w - 4) { x1 = a.x + a.w; y1 = a.y + Math.min(a.h / 2, 140); x2 = b.x; y2 = b.y + Math.min(b.h / 2, 140); v = false; }
  else if (a.y >= b.y + b.h) { x1 = a.x + a.w / 2; y1 = a.y; x2 = b.x + b.w / 2; y2 = b.y + b.h; v = true; }
  else { x1 = a.x; y1 = a.y + a.h / 2; x2 = b.x + b.w; y2 = b.y + b.h / 2; v = false; }
  const s = v ? Math.sign(y2 - y1) || 1 : Math.sign(x2 - x1) || 1;
  const d = Math.max(40, Math.abs(v ? y2 - y1 : x2 - x1) / 2);
  const c1 = v ? [x1, y1 + s * d] : [x1 + s * d, y1], c2 = v ? [x2, y2 - s * d] : [x2 - s * d, y2];
  return {d:`M${x1},${y1} C${c1} ${c2} ${x2},${y2}`, end:[x2, y2], dir:v ? [0, s] : [s, 0], mid:[(x1 + x2) / 2, (y1 + y2) / 2]};
}
function renderEdges() {
  let svg = '', labels = '';
  edges.forEach((e, i) => {
    const A = nodes.get(e.from), B = nodes.get(e.to);
    if (!A || !B) return;
    const g = edgeGeom(rectOf(A.el), rectOf(B.el));
    const [ex, ey] = g.end, [dx, dy] = g.dir, px = -dy, py = dx;
    const color = e.cls.includes('bad') ? '#d0857e' : e.cls.includes('branch') ? '#5f8fda' : '#8fa3bd';
    svg += `<path class="edge ${e.cls}" d="${g.d}"/>`;
    if (!e.cls.includes('dashed')) svg += `<polygon fill="${color}" points="${ex},${ey} ${ex - dx * 10 + px * 6},${ey - dy * 10 + py * 6} ${ex - dx * 10 - px * 6},${ey - dy * 10 - py * 6}"/>`;
    if (e.label) {
      const tag = e.action ? 'button' : 'span';
      labels += `<${tag} class="edge-label" ${e.action ? `type="button" data-edge="${i}"` : ''} style="left:${g.mid[0]}px;top:${g.mid[1]}px">${e.label}</${tag}>`;
    }
  });
  edgesSvg.innerHTML = svg;
  labelsLayer.innerHTML = labels;
}
let refreshQueued = false;
function refresh() {
  if (refreshQueued) return;
  refreshQueued = true;
  requestAnimationFrame(() => { refreshQueued = false; updateFrames(); renderEdges(); renderMinimap(); updateActive(); });
}

/* ---------- Construcción de cada consulta ---------- */
const origin = n => ({n, text:state.queries[n] || PROMPTS[n](state.piece)});
function buildT1(instant) {
  addFrame('f1', 'Consulta 1 · Perdí el caballo', 'línea de tiempo de la partida');
  addNode('n-start', {x:80, y:80, w:250, kind:'Inicio', title:'1.d4 · Timmy-t con blancas', frame:'f1', instant, origin:origin(1),
    body:`${boardHTML(P[1], {size:226, arrows:[[P[1].uci, 'move']]})}<p class="note">${esc(D.white)} (${D.whiteElo}) contra ${esc(D.black)} (${D.blackElo}). Blitz 3+0, resultado ${D.result} por tiempo.</p>`});
  addNode('n-end', {x:660, y:80, w:300, kind:'Desenlace', title:'45…Cxc7 · perdiste el caballo', frame:'f1', instant, delay:180, mm:'danger', navigable:true, origin:origin(1),
    body:`<div class="navhost">${NAV_HTML}<div class="step-text" aria-live="polite"></div></div><div class="tags"><span class="tag piece">♘ Caballo</span><span class="tag move">45…Cxc7</span><span class="tag motif">Sin compensación</span></div>`});
  const line = P.slice(82, 91);
  makeNav('n-end', nodes.get('n-end').el.querySelector('.navhost'), {line, idx:line.length - 1, size:276,
    count: i => plyLabel(82 + i),
    caption: i => PLY_NOTES[82 + i] + (i === line.length - 1 ? ' <span class="subtle">Pulsa ← para retroceder.</span>' : ''),
    arrows: i => { const p = 82 + i, a = [[P[p].uci, 'move']]; if (p === 88) a.push(['f5e6', 'threat']); if (p === 89) a.push(['d5c7', 'threat']); return a; },
    danger: i => ({88:['e6'], 89:['c7'], 90:['c7']})[82 + i] || []});
  edges.push({from:'n-start', to:'n-end', cls:'dashed', label:'··· 88 jugadas intermedias · ver lista', action:() => openMoves(1)});
  state.lastNav = 'n-end';
}
function buildT2(instant) {
  updateFrames();
  const y = frames.get('f1').rect.y + frames.get('f1').rect.h + 110;
  addFrame('f2', 'Consulta 2 · Antes: en qué me equivoqué', 'el camino del caballo hasta c7');
  ERRORS.forEach((e, i) => {
    const pos = P[e.ply], arrows = [[pos.uci, 'move']];
    if (e.next) arrows.push([e.next, 'next']); if (e.threat) arrows.push([e.threat, 'threat']);
    addNode('e' + e.ply, {x:80 + i * 260, y, w:232, kind:e.ply === 89 ? 'Jugada sospechosa' : 'Tu jugada', title:moveLabel(e.ply, pos.san) + (e.ply === 89 ? '??' : ''),
      frame:'f2', instant, delay:i * 140, mm:e.ply === 89 ? 'danger' : '', origin:origin(2),
      body:`<div class="move-title"><span class="badge ${e.badge[0]}">${e.badge[1]}</span><span class="evalline">Stockfish ${fmt(pos.eval)}</span></div>${boardHTML(pos, {size:208, arrows, danger:e.danger || []})}<p class="note">${e.text}</p><div class="tags">${e.tags.map(t => `<span class="tag ${t[0]}">${t[1]}</span>`).join('')}<button type="button" class="tag" data-open-ply="${e.ply}" title="Abrir en la lista de jugadas">Ver en la lista ↗</button></div>`});
  });
  const rows = SUMMARY_ROWS.map(r => `<tr class="${r.hl ? 'hl' : ''}"><td><button type="button" class="linkish" data-focus="e${r.ply}">${moveLabel(r.ply, P[r.ply].san)}${r.hl ? '??' : ''}</button></td><td>${r.type}</td><td class="num">${fmt(P[r.ply].eval)}</td><td>${r.why}</td></tr>`).join('');
  addNode('n-sum', {x:80 + 4 * 260, y, w:400, kind:'Resumen', title:'Jugadas analizadas', frame:'f2', instant, delay:600, origin:origin(2),
    body:`<table class="summary"><thead><tr><th>Jugada</th><th>Tipo</th><th>Eval.</th><th>Qué pasó</th></tr></thead><tbody>${rows}</tbody></table>
    <p class="note"><strong>Material:</strong> antes de 45.Cc7 tenías 9 contra 8; después de 45…Cxc7, 6 contra 8.</p>
    <div class="lesson"><b>Señal de riesgo</b>Tu pieza atacada tenía que huir. Antes de moverla, revisa qué piezas rivales controlan la casilla de destino: aquí el caballo de d5 controlaba c7.</div>`});
  edges.push({from:'n-end', to:'e89', cls:'bad', label:'← retroceder'});
  edges.push({from:'e83', to:'e85', cls:''}, {from:'e85', to:'e87', cls:''}, {from:'e87', to:'e89', cls:''}, {from:'e89', to:'n-sum', cls:'dashed'});
}
function buildT3(instant) {
  updateFrames();
  const y = frames.get('f2').rect.y + frames.get('f2').rect.h + 110;
  addFrame('f3', 'Consulta 3 · Alternativas', 'desde la posición tras 44…Rf5');
  D.alternatives.forEach((alt, i) => {
    const info = ALT_INFO[alt.id], id = alt.id;
    addNode(id, {x:80 + i * 370, y, w:336, kind:info.kind, title:`${info.title} (${fmt(alt.eval)})`, frame:'f3', instant, delay:i * 160, mm:'alt', navigable:true, origin:origin(3),
      body:`<div class="navhost">${NAV_HTML}${LEGEND}<div class="step-text" aria-live="polite"></div></div><div class="tags">${info.tags.map(t => `<span class="tag ${t[0]}">${t[1]}</span>`).join('')}</div>`});
    makeNav(id, nodes.get(id).el.querySelector('.navhost'), {line:alt.line, idx:0, size:312,
      caption: k => info.notes[k] || '',
      arrows: k => { const a = []; if (k > 0) a.push([alt.line[k].uci, 'move']); else a.push(['f5e6', 'threat']); if (k < alt.line.length - 1) a.push([alt.line[k + 1].uci, 'next']); return a; },
      danger: k => k === 0 ? ['e6'] : []});
  });
  const col = (t, ok) => `<span class="${ok ? 'ok' : 'ko'}">${ok ? '✓' : '✗'}</span> ${t}`;
  addNode('n-cmp', {x:80 + 2 * 370, y, w:480, kind:'Comparar', title:'Tu jugada contra las alternativas', frame:'f3', instant, delay:380, origin:origin(3),
    body:`<table class="summary compare"><thead><tr><th>Criterio</th><th><button type="button" class="linkish" data-focus="e89">45.Cc7??</button></th><th class="best-col"><button type="button" class="linkish" data-focus="alt1">45.Cg7+</button></th><th><button type="button" class="linkish" data-focus="alt2">45.Cc5</button></th></tr></thead><tbody>
      <tr><td>Amenazas: ¿el caballo queda a salvo?</td><td>${col('lo captura el Cd5', false)}</td><td>${col('escapa con jaque', true)}</td><td>${col('c5 no está atacada', true)}</td></tr>
      <tr><td>Material (tú − rival)</td><td class="num">−2</td><td class="num">+1</td><td class="num">+1</td></tr>
      <tr><td>Rey rival</td><td>—</td><td>En jaque: pierde un tiempo</td><td>—</td></tr>
      <tr><td>Stockfish (prof. ${D.depth})</td><td class="num ko">${fmt(D.blunder.eval)}</td><td class="num ok">${fmt(D.alternatives[0].eval)}</td><td class="num">${fmt(D.alternatives[1].eval)}</td></tr>
      <tr class="best"><td>Veredicto</td><td>Pierdes el caballo</td><td><b>Mejor opción</b></td><td>Segura, menos ambiciosa</td></tr>
    </tbody></table>
    <div class="lesson"><b>Elegida: 45.Cg7+</b>Salva el caballo dando jaque y conserva el peón de ventaja. Si no ves el jaque, 45.Cc5 también salva la pieza.</div>`});
  edges.push({from:'e89', to:'alt1', cls:'branch', label:'alternativa 1'}, {from:'e89', to:'alt2', cls:'branch', label:'alternativa 2'});
  edges.push({from:'alt2', to:'n-cmp', cls:'dashed'});
  state.lastNav = 'alt1';
}
const BUILD = {1:buildT1, 2:buildT2, 3:buildT3};
const FOCUS = {1:'frame:f1', 2:'frame:f2', 3:'frame:f3'};

/* ---------- Vista: desplazar, acercar, encuadrar ---------- */
function applyView() {
  world.style.transform = `translate(${view.x}px,${view.y}px) scale(${view.k})`;
  $('zoomLabel').textContent = Math.round(view.k * 100) + '%';
  renderMinimapView();
  updateActive();
}
function zoomAt(k, cx, cy) {
  k = Math.max(.25, Math.min(1.8, k));
  view.x = cx - (cx - view.x) * (k / view.k); view.y = cy - (cy - view.y) * (k / view.k); view.k = k;
  applyView();
}
let anim = 0;
function animateTo(target) {
  cancelAnimationFrame(anim);
  if (reduced) { Object.assign(view, target); applyView(); return; }
  const from = {...view}, t0 = performance.now(), dur = 420;
  const step = t => {
    const p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3);
    view.x = from.x + (target.x - from.x) * e; view.y = from.y + (target.y - from.y) * e; view.k = from.k + (target.k - from.k) * e;
    applyView();
    if (p < 1) anim = requestAnimationFrame(step);
  };
  anim = requestAnimationFrame(step);
}
function viewFor(r, maxK = 1) {
  const W = viewport.clientWidth, H = viewport.clientHeight, pad = 60;
  const k = Math.max(.25, Math.min(maxK, (W - pad * 2) / r.w, (H - pad * 2 - 40) / r.h));
  return {k, x:W / 2 - (r.x + r.w / 2) * k, y:(H - 40) / 2 - (r.y + r.h / 2) * k};
}
function targetRect(t) {
  if (t.startsWith('frame:')) return frames.get(t.slice(6))?.rect;
  const n = nodes.get(t); return n ? rectOf(n.el) : null;
}
function focusTarget(t, {flash = true} = {}) {
  updateFrames();
  const r = targetRect(t); if (!r) return;
  animateTo(viewFor(r, t.startsWith('frame:') ? 1 : 1.1));
  if (flash && !t.startsWith('frame:')) { const el = nodes.get(t).el; el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); select(t); }
}
function contentBounds() {
  const rs = [...frames.values()].map(f => f.rect).filter(r => r.w).concat([...nodes.values()].map(n => rectOf(n.el)));
  if (!rs.length) return null;
  const x = Math.min(...rs.map(r => r.x)), y = Math.min(...rs.map(r => r.y));
  return {x, y, w:Math.max(...rs.map(r => r.x + r.w)) - x, h:Math.max(...rs.map(r => r.y + r.h)) - y};
}
function fitAll(animated = true) {
  updateFrames();
  const b = contentBounds(); if (!b) return;
  const v = viewFor(b, 1); animated ? animateTo(v) : (Object.assign(view, v), applyView());
}

/* ---------- Vista general (minimapa) ---------- */
let mm = null;
function renderMinimap() {
  const body = $('minimapBody'), b = contentBounds();
  body.querySelectorAll('.mm-node,.mm-frame').forEach(e => e.remove());
  if (!b) { mm = null; renderMinimapView(); return; }
  const W = body.clientWidth, H = body.clientHeight, pad = 8;
  const s = Math.min((W - pad * 2) / b.w, (H - pad * 2) / b.h);
  mm = {s, ox:pad + (W - pad * 2 - b.w * s) / 2 - b.x * s, oy:pad + (H - pad * 2 - b.h * s) / 2 - b.y * s};
  let html = '';
  frames.forEach(f => { const r = f.rect; html += `<div class="mm-frame" style="left:${mm.ox + r.x * s}px;top:${mm.oy + r.y * s}px;width:${r.w * s}px;height:${r.h * s}px"></div>`; });
  nodes.forEach(n => { const r = rectOf(n.el); html += `<div class="mm-node ${n.mm}${state.selected === n.id ? ' sel' : ''}" style="left:${mm.ox + r.x * s}px;top:${mm.oy + r.y * s}px;width:${Math.max(3, r.w * s)}px;height:${Math.max(3, r.h * s)}px"></div>`; });
  body.insertAdjacentHTML('afterbegin', html);
  renderMinimapView();
}
function renderMinimapView() {
  const v = $('minimapView');
  if (!mm) { v.hidden = true; return; }
  v.hidden = false;
  const W = viewport.clientWidth, H = viewport.clientHeight;
  Object.assign(v.style, {left:mm.ox + (-view.x / view.k) * mm.s + 'px', top:mm.oy + (-view.y / view.k) * mm.s + 'px', width:W / view.k * mm.s + 'px', height:H / view.k * mm.s + 'px'});
}
function minimapPan(e) {
  if (!mm) return;
  const r = $('minimapBody').getBoundingClientRect();
  const wx = (e.clientX - r.left - mm.ox) / mm.s, wy = (e.clientY - r.top - mm.oy) / mm.s;
  view.x = viewport.clientWidth / 2 - wx * view.k; view.y = viewport.clientHeight / 2 - wy * view.k;
  applyView();
}
$('minimapBody').addEventListener('pointerdown', e => {
  cancelAnimationFrame(anim);
  minimapPan(e);
  const move = ev => minimapPan(ev), up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
  addEventListener('pointermove', move); addEventListener('pointerup', up);
});

/* ---------- Índice lateral ---------- */
const IDX_ITEMS = [
  {label:'Antes (el error)', target:'frame:f2', step:2},
  {label:'Resumen', target:'n-sum', step:2},
  {label:'Alternativa 1 · Cg7+', target:'alt1', step:3},
  {label:'Alternativa 2 · Cc5', target:'alt2', step:3},
  {label:'Comparar alternativas', target:'n-cmp', step:3},
];
function buildIndex() {
  const nav = $('indexNav');
  let html = '';
  if (!state.step) html += '<p class="index-empty">El índice se llenará con tus consultas. Cada pieza perdida será una sección con su error, resumen y alternativas.</p>';
  else {
    html += `<div class="idx-group"><button type="button" class="idx-title" data-target="frame:f1"><span>Perdió</span><span class="idx-piece" aria-label="caballo">♘</span><span class="idx-badge">45…Cxc7</span></button><ul class="idx-items">`;
    html += `<li><button type="button" class="idx-item" data-target="n-end"><span class="dot"></span>Desenlace</button></li>`;
    IDX_ITEMS.forEach(it => {
      const done = state.step >= it.step;
      html += `<li><button type="button" class="idx-item${done ? '' : ' pending'}" ${done ? `data-target="${it.target}"` : `data-prompt="${it.step}" title="Se genera con la consulta ${it.step}"`}><span class="dot"></span>${it.label}${done ? '' : `<span class="hint">consulta ${it.step}</span>`}</button></li>`;
    });
    html += '</ul></div>';
  }
  html += `<div class="idx-group example" title="Ejemplo de cómo se agruparía otra pieza perdida"><button type="button" class="idx-title" data-example="1"><span>Perdió</span><span class="idx-piece" aria-label="dama">♕</span><span class="idx-badge">ejemplo</span></button><ul class="idx-items">${['Antes (el error)', 'Resumen', 'Alternativa 1', 'Alternativa 2', 'Comparar alternativas'].map(l => `<li><button type="button" class="idx-item pending" data-example="1"><span class="dot"></span>${l}</button></li>`).join('')}</ul></div>`;
  nav.innerHTML = html;
  $('indexCount').textContent = state.step ? `${state.step} de 3 consultas` : 'sin consultas';
  updateActive();
}
let activeQueued = false;
function updateActive() {
  if (activeQueued) return;
  activeQueued = true;
  requestAnimationFrame(() => {
    activeQueued = false;
    const items = [...document.querySelectorAll('#indexNav [data-target]')];
    if (!items.length) return;
    const cx = (viewport.clientWidth / 2 - view.x) / view.k, cy = (viewport.clientHeight / 2 - view.y) / view.k;
    let best = null, bd = Infinity;
    items.forEach(it => {
      const t = it.dataset.target; if (t.startsWith('frame:')) return;
      const r = targetRect(t); if (!r) return;
      const d = Math.hypot(r.x + r.w / 2 - cx, r.y + r.h / 2 - cy);
      if (d < bd) { bd = d; best = it; }
    });
    items.forEach(it => it.classList.toggle('active', it === best));
  });
}
$('indexNav').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.target) focusTarget(b.dataset.target);
  else if (b.dataset.prompt) { usePrompt(+b.dataset.prompt); toast('Esta sección aparecerá al enviar la consulta sugerida. La dejé en tu cuadro de consulta.'); }
  else if (b.dataset.example) toast('Ejemplo: si hubieras perdido la dama, su análisis se agruparía aquí con la misma estructura. En esta partida la dama se cambió en 38…Dxf3+ 39.Rxf3.');
});

/* ---------- Selección y teclado ---------- */
function select(id) {
  if (state.selected === id) return;
  if (state.selected && nodes.get(state.selected)) nodes.get(state.selected).el.classList.remove('selected');
  state.selected = id;
  if (id && nodes.get(id)) { nodes.get(id).el.classList.add('selected'); if (navs.has(id)) state.lastNav = id; }
  renderMinimap();
}
function activeNav() {
  if (!$('movesDrawer').hidden) return navs.get('explorer');
  if (state.selected && navs.has(state.selected)) return navs.get(state.selected);
  if (state.lastNav && navs.has(state.lastNav)) { select(state.lastNav); return navs.get(state.lastNav); }
  return null;
}
document.addEventListener('keydown', e => {
  const typing = e.target.matches('input,textarea');
  if (e.key === 'Escape') {
    if (!$('helpModal').hidden) return closeHelp();
    if (slotMenu) return closeSlotMenu();
    if (typing) { hideAc(); e.target.blur(); return; }
    if (!$('movesDrawer').hidden) return closeMoves();
    return select(null);
  }
  if (typing || e.ctrlKey || e.metaKey || e.altKey || !$('helpModal').hidden) return;
  const navKey = {ArrowLeft:'prev', ArrowRight:'next', Home:'first', End:'last'}[e.key];
  if (navKey) { const n = activeNav(); if (n) { e.preventDefault(); n.act(navKey); } return; }
  if (e.key === '/') { e.preventDefault(); $('queryInput').focus(); }
  else if (e.key === 'l' || e.key === 'L') toggleMoves();
  else if (e.key === 'f' || e.key === 'F') fitAll();
  else if (e.key === '+' || e.key === '=') zoomAt(view.k * 1.2, viewport.clientWidth / 2, viewport.clientHeight / 2);
  else if (e.key === '-') zoomAt(view.k / 1.2, viewport.clientWidth / 2, viewport.clientHeight / 2);
  else if (e.key === '?') openHelp();
});

/* ---------- Interacción con el lienzo ---------- */
viewport.addEventListener('scroll', () => { viewport.scrollTop = 0; viewport.scrollLeft = 0; });
viewport.addEventListener('wheel', e => {
  e.preventDefault(); cancelAnimationFrame(anim);
  const r = viewport.getBoundingClientRect();
  if (e.ctrlKey || Math.abs(e.deltaY) >= Math.abs(e.deltaX) && !e.shiftKey) zoomAt(view.k * Math.exp(-e.deltaY * .0015), e.clientX - r.left, e.clientY - r.top);
  else { view.x -= e.deltaX || e.deltaY; applyView(); }
}, {passive:false});
viewport.addEventListener('pointerdown', e => {
  if (e.button !== 0) return;
  const head = e.target.closest('.node-head');
  if (head && !e.target.closest('button')) return dragNode(e, head.parentElement);
  if (e.target.closest('.node,.edge-label,button')) return;
  cancelAnimationFrame(anim);
  select(null);
  const sx = e.clientX - view.x, sy = e.clientY - view.y;
  viewport.classList.add('panning');
  const move = ev => { view.x = ev.clientX - sx; view.y = ev.clientY - sy; applyView(); };
  const up = () => { viewport.classList.remove('panning'); removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
  addEventListener('pointermove', move); addEventListener('pointerup', up);
});
function dragNode(e, el) {
  e.preventDefault();
  select(el.dataset.id);
  const ox = el.offsetLeft, oy = el.offsetTop, sx = e.clientX, sy = e.clientY;
  const move = ev => { el.style.left = ox + (ev.clientX - sx) / view.k + 'px'; el.style.top = oy + (ev.clientY - sy) / view.k + 'px'; refresh(); };
  const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
  addEventListener('pointermove', move); addEventListener('pointerup', up);
}
world.addEventListener('click', e => {
  const nav = e.target.closest('[data-nav]');
  const node = e.target.closest('.node');
  if (node) select(node.dataset.id);
  if (nav && node) return navs.get(node.dataset.id)?.act(nav.dataset.nav);
  const act = e.target.closest('[data-act=collapse]');
  if (act) { const c = node.classList.toggle('collapsed'); act.textContent = c ? '+' : '–'; act.setAttribute('aria-expanded', String(!c)); refresh(); return; }
  const f = e.target.closest('[data-focus]'); if (f) return focusTarget(f.dataset.focus);
  const o = e.target.closest('[data-open-ply]'); if (o) return openMoves(+o.dataset.openPly);
  const ed = e.target.closest('[data-edge]'); if (ed) edges[+ed.dataset.edge].action();
});
world.addEventListener('focusin', e => {
  const node = e.target.closest('.node');
  if (node && e.target === node) { select(node.dataset.id); if (node.matches(':focus-visible')) focusTarget(node.dataset.id, {flash:false}); }
});
$('zoomIn').onclick = () => zoomAt(view.k * 1.2, viewport.clientWidth / 2, viewport.clientHeight / 2);
$('zoomOut').onclick = () => zoomAt(view.k / 1.2, viewport.clientWidth / 2, viewport.clientHeight / 2);
$('fitBtn').onclick = () => fitAll();
const syncFooter = () => document.documentElement.style.setProperty('--qh', document.querySelector('.query').offsetHeight + 'px');
addEventListener('resize', () => { syncFooter(); renderMinimap(); });
syncFooter();

/* ---------- Consultas sugeridas ---------- */
function promptHTML(n) {
  const text = n === 1
    ? `Hola IAjedrez, estaba jugando ajedrez y en determinado momento perdí mi <span class="slot" data-slot="1" title="Pieza sugerida por IAjedrez según tu partida. Pulsa para cambiarla.">${esc(state.piece)} ▾</span>, ¿me ayudas?`
    : esc(PROMPTS[n]());
  const cls = state.step >= n ? 'done' : state.step === n - 1 ? 'next' : 'locked';
  const locked = cls === 'locked';
  return `<div class="prompt ${cls}"><button type="button" class="prompt-run" data-run="${n}" ${locked ? `disabled title="Primero completa la consulta ${n - 1}"` : ''}><span class="step-num">${state.step >= n ? '✓' : n}</span><span>${text}</span></button><span class="prompt-tools">${n === 1 ? `<button type="button" data-slot="1" title="Cambiar la pieza" aria-label="Cambiar la pieza de la consulta 1">${(LOSSES.find(l => l.key === state.piece) || LOSSES[0]).glyph}▾</button>` : ''}<button type="button" data-copy="${n}" title="Copiar consulta" aria-label="Copiar consulta ${n}">⧉</button><button type="button" data-paste="${n}" title="Pegar en el cuadro para editarla" aria-label="Pegar consulta ${n} en el cuadro">✎</button></span></div>`;
}
function renderPrompts() { $('promptList').innerHTML = [1, 2, 3].map(promptHTML).join(''); }
function usePrompt(n) { const i = $('queryInput'); i.value = PROMPTS[n](state.piece); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
$('promptList').addEventListener('click', e => {
  const slot = e.target.closest('[data-slot]');
  if (slot) { e.stopPropagation(); return openSlotMenu(slot); }
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.run) submit(PROMPTS[b.dataset.run](state.piece));
  else if (b.dataset.copy) copyText(PROMPTS[b.dataset.copy](state.piece));
  else if (b.dataset.paste) { usePrompt(+b.dataset.paste); toast('Consulta pegada: puedes editarla antes de enviarla.'); }
});
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); toast('Consulta copiada al portapapeles.'); }
  catch { $('queryInput').value = t; $('queryInput').select(); toast('No pude copiar automáticamente: la dejé seleccionada en el cuadro.'); }
}
let slotMenu = null;
function lossItems() {
  return `<li class="ac-head">Sugeridas por IAjedrez según tu partida</li>` + LOSSES.map((l, i) => `<li role="option" data-piece="${l.key}" aria-selected="${i === 0}"><span class="ac-piece">${l.glyph}</span><b>${l.key}</b><span class="ac-note">${l.note}</span></li>`).join('');
}
function openSlotMenu(slot) {
  closeSlotMenu();
  slotMenu = document.createElement('ul');
  slotMenu.className = 'slot-menu'; slotMenu.setAttribute('role', 'listbox');
  slotMenu.innerHTML = lossItems();
  document.body.appendChild(slotMenu);
  const r = slot.getBoundingClientRect();
  slotMenu.style.left = Math.min(r.left, innerWidth - slotMenu.offsetWidth - 10) + 'px';
  slotMenu.style.top = r.top - slotMenu.offsetHeight - 6 + 'px';
  slotMenu.addEventListener('click', ev => {
    const li = ev.target.closest('[data-piece]'); if (!li) return;
    state.piece = li.dataset.piece; save(); renderPrompts(); closeSlotMenu();
  });
  setTimeout(() => addEventListener('click', closeSlotMenu, {once:true}));
}
function closeSlotMenu() { if (slotMenu) { slotMenu.remove(); slotMenu = null; } }

/* ---------- Autocompletado de la consulta (IA) ---------- */
const input = $('queryInput'), ac = $('autocomplete');
let acSel = 0, acList = [];
function acMatch() {
  const m = input.value.slice(0, input.selectionStart).match(/perd[ií]\s+(?:mi|el|la|un|una|a mi)\s+([a-záéíóúñ]*)$/i);
  if (!m) return null;
  const typed = norm(m[1]);
  const list = LOSSES.filter(l => norm(l.key).startsWith(typed));
  return list.length ? {start:input.selectionStart - m[1].length, list} : null;
}
function showAc() {
  const m = acMatch();
  if (!m) return hideAc();
  acList = m.list; acSel = 0;
  ac.innerHTML = `<li class="ac-head">IAjedrez sugiere · Tab para completar</li>` + acList.map((l, i) => `<li role="option" data-i="${i}" aria-selected="${i === acSel}"><span class="ac-piece">${l.glyph}</span><b>${l.key}</b><span class="ac-note">${l.note}</span></li>`).join('');
  ac.hidden = false; ac.dataset.start = m.start;
}
function hideAc() { ac.hidden = true; acList = []; }
function acceptAc(i) {
  const l = acList[i]; if (!l) return;
  const start = +ac.dataset.start, end = input.selectionStart;
  const rest = input.value.slice(end);
  input.value = input.value.slice(0, start) + l.key + (rest || ', ¿me ayudas?');
  const pos = start + l.key.length; input.setSelectionRange(pos, pos);
  state.piece = l.key; save(); renderPrompts(); hideAc();
}
input.addEventListener('input', showAc);
input.addEventListener('blur', () => setTimeout(hideAc, 150));
input.addEventListener('keydown', e => {
  if (ac.hidden) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault(); acSel = (acSel + (e.key === 'ArrowDown' ? 1 : -1) + acList.length) % acList.length;
    ac.querySelectorAll('[data-i]').forEach(li => li.setAttribute('aria-selected', String(+li.dataset.i === acSel)));
  } else if (e.key === 'Tab' || e.key === 'Enter') { e.preventDefault(); acceptAc(acSel); }
});
ac.addEventListener('mousedown', e => { const li = e.target.closest('[data-i]'); if (li) { e.preventDefault(); acceptAc(+li.dataset.i); } });
$('queryForm').addEventListener('submit', e => { e.preventDefault(); if (input.value.trim()) submit(input.value.trim()); });

/* ---------- Simulación de la IA ---------- */
function detect(text) {
  const t = norm(text);
  const piece = LOSSES.find(l => SYN[l.key].test(t));
  if (/perd/.test(t)) return {intent:1, piece};
  if (/alternativ|pude haber|podria haber|pude hacer|candidat|otra jugada|otras jugadas|mejor jugada/.test(t)) return {intent:3};
  if (/equivoq|error|que juge|que jugue|explica|falle|fallo|en que me/.test(t)) return {intent:2};
  if (piece) return {intent:1, piece};
  return {intent:0};
}
let statusTimer = 0;
function showStatus(html, {spinner = false, persist = false, actions = ''} = {}) {
  const s = $('aiStatus');
  clearTimeout(statusTimer);
  s.innerHTML = `${spinner ? '<span class="spinner" aria-hidden="true"></span>' : ''}<span class="who">IAjedrez</span><span>${html}${actions}</span>${spinner ? '' : '<button type="button" class="x" aria-label="Cerrar mensaje">×</button>'}`;
  s.hidden = false;
  if (!spinner && !persist) statusTimer = setTimeout(() => { s.hidden = true; }, 12000);
}
$('aiStatus').addEventListener('click', e => {
  if (e.target.closest('.x')) $('aiStatus').hidden = true;
  const r = e.target.closest('[data-run]'); if (r) submit(PROMPTS[r.dataset.run]('caballo'), {piece:'caballo'});
});
async function submit(text, {piece} = {}) {
  if (state.busy) return;
  hideAc();
  const d = detect(text);
  if (d.intent === 1) {
    if (d.piece && !d.piece.lost) {
      return showStatus(`Revisé la partida. ${d.piece.msg} La pieza que perdiste sin compensación fue el <b>caballo</b> (45…Cxc7).`,
        {persist:true, actions:' <button type="button" class="tag move" data-run="1">Analizar el caballo</button>'});
    }
    if (!d.piece) { input.value = text.replace(/\s*$/, ' '); input.focus(); showAc(); return showStatus('¿Qué pieza perdiste? Te sugiero las de tu partida en el cuadro de consulta.'); }
    state.piece = piece || (d.piece ? d.piece.key : 'caballo');
  }
  const n = d.intent;
  if (!n) return showStatus('En este prototipo respondo a las consultas del análisis: qué perdiste, en qué te equivocaste y qué alternativas tenías. Prueba con una consulta sugerida.');
  if (state.step >= n) { focusTarget(FOCUS[n]); return showStatus('Esa respuesta ya está en el lienzo; te llevé a ella.'); }
  if (n > state.step + 1) {
    const need = state.step + 1;
    renderPrompts();
    return showStatus(need === 1 ? 'Primero cuéntame qué pieza perdiste para ubicar el desenlace.' : 'Antes de buscar alternativas revisemos en qué te equivocaste.',
      {persist:true, actions:` <button type="button" class="tag move" data-run="${need}">Hacer la consulta ${need}</button>`});
  }
  state.busy = true;
  input.value = '';
  state.queries[n] = text;
  for (const m of THINK[n]) { showStatus(m, {spinner:true}); await wait(reduced ? 80 : 520); }
  BUILD[n](false);
  state.step = n;
  save();
  $('empty').hidden = true;
  renderPrompts(); buildIndex(); updateFrames(); refresh();
  focusTarget(FOCUS[n]);
  showStatus(DONE[n]);
  state.busy = false;
}

/* ---------- Lista de jugadas (exploración libre) ---------- */
function buildMoves() {
  const host = document.querySelector('.drawer-board');
  host.innerHTML = NAV_HTML + '<p class="step-text explorer-caption" aria-live="polite"></p>';
  let rows = '';
  for (let n = 1; n <= Math.ceil((P.length - 1) / 2); n++) {
    const cell = ply => {
      if (!P[ply]) return '<span></span>';
      const g = P[ply].grade, mark = g === 'danger' ? '??' : g === 'warning' ? '?!' : '';
      return `<button type="button" data-ply="${ply}" class="${g === 'danger' || g === 'warning' ? 'mark-' + g : ''}">${P[ply].san}${mark}</button>`;
    };
    rows += `<li><span class="n">${n}.</span>${cell(2 * n - 1)}${cell(2 * n)}</li>`;
  }
  $('moveTable').innerHTML = rows;
  makeNav('explorer', host, {line:P, idx:0, size:330,
    count: i => i ? plyLabel(i) : 'Inicio',
    caption: i => i ? `<b>${plyLabel(i)}</b>${P[i].eval != null ? ` · Stockfish ${fmt(P[i].eval)}` : ''}${PLY_NOTES[i] ? `<br>${PLY_NOTES[i]}` : ''}` : 'Posición inicial. Usa ← → o pulsa una jugada.',
    arrows: i => i ? [[P[i].uci, 'move']] : [],
    onRender: i => {
      document.querySelectorAll('#moveTable button').forEach(b => b.classList.toggle('cur', +b.dataset.ply === i));
      const cur = document.querySelector(`#moveTable button[data-ply="${i}"]`); if (cur) cur.scrollIntoView({block:'nearest'});
    }});
  host.addEventListener('click', e => { const b = e.target.closest('[data-nav]'); if (b) navs.get('explorer').act(b.dataset.nav); });
  $('moveTable').addEventListener('click', e => { const b = e.target.closest('[data-ply]'); if (b) navs.get('explorer').go(+b.dataset.ply); });
}
function openMoves(ply) {
  $('movesDrawer').hidden = false; $('movesBtn').classList.add('open');
  if (ply != null) navs.get('explorer').go(ply);
  navs.get('explorer').render();
}
function closeMoves() { $('movesDrawer').hidden = true; $('movesBtn').classList.remove('open'); }
function toggleMoves() { $('movesDrawer').hidden ? openMoves() : closeMoves(); }
$('movesBtn').onclick = toggleMoves;
$('movesClose').onclick = closeMoves;

/* ---------- Varios ---------- */
function openHelp() { $('helpModal').hidden = false; $('helpClose').focus(); }
function closeHelp() { $('helpModal').hidden = true; }
$('helpBtn').onclick = openHelp; $('helpClose').onclick = closeHelp;
$('helpModal').addEventListener('click', e => { if (e.target === $('helpModal')) closeHelp(); });
let toastTimer = 0;
function toast(msg) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 4200); }
function save() { try { localStorage.setItem(STORE, JSON.stringify({step:state.step, piece:state.piece, queries:state.queries})); } catch {} }
function clearCanvas() {
  nodes.forEach(n => n.el.remove()); frames.forEach(f => f.el.remove());
  nodes.clear(); frames.clear(); edges = [];
  [...navs.keys()].forEach(k => { if (k !== 'explorer') navs.delete(k); });
  state.step = 0; state.queries = {}; state.selected = null; state.lastNav = null;
  $('empty').hidden = false; $('aiStatus').hidden = true;
  renderPrompts(); buildIndex(); refresh();
  Object.assign(view, {x:40, y:40, k:1}); applyView();
}
$('resetBtn').onclick = () => {
  if (state.step && !confirm('¿Reiniciar el lienzo? Se borrarán los nodos generados por tus consultas.')) return;
  clearCanvas(); localStorage.removeItem(STORE); toast('Lienzo reiniciado.');
};

/* ---------- Inicio ---------- */
$('gameChip').textContent = `${D.white} (${D.whiteElo}) vs ${D.black} (${D.blackElo}) · ${D.result} · analizas blancas`;
buildMoves();
try {
  const saved = JSON.parse(localStorage.getItem(STORE) || 'null');
  if (saved && saved.step) {
    state.piece = saved.piece || 'caballo'; state.queries = saved.queries || {};
    for (let n = 1; n <= saved.step; n++) { BUILD[n](true); updateFrames(); }
    state.step = saved.step; $('empty').hidden = true;
  }
} catch {}
renderPrompts(); buildIndex(); updateFrames(); renderEdges(); applyView(); renderMinimap();
if (state.step) fitAll(false);
})();
