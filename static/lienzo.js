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
  {ply:87, badge:['good', 'Mejor jugada'], text:'Ganas un peón, pero el caballo queda a una casilla del rey negro: tras <b>…Rf5</b> tendrá que huir.', tags:[['motif','Pieza expuesta']], next:'g6f5'},
  {ply:89, badge:['danger', 'Error grave · −8,76'], text:'Con el caballo atacado eliges <b>c7</b>, casilla que controla el caballo de d5. <b>…Cxc7</b> lo captura gratis.', tags:[['motif','Casilla controlada'],['piece','♘ Caballo']], threat:'d5c7', danger:['c7']},
];
const SUMMARY_ROWS = [
  {ply:83, type:'Leve', why:'Deja la casilla central e5'},
  {ply:85, type:'Imprecisión', why:'El caballo se aleja de su bando'},
  {ply:87, type:'Mejor jugada', why:'Gana un peón, pero el caballo queda expuesto'},
  {ply:89, type:'Error grave', why:'Huye a c7, controlada por el Cd5', hl:true},
];
const ALT_INFO = {
  alt1: {title:'45.Cg7+', kind:'Alternativa 1', tags:[['move','Jaque'],['motif','Gana tiempo']], notes:[
    'Posición tras 44…Rf5: el rey negro ataca tu caballo de e6. La flecha a rayas muestra la jugada propuesta.',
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
    'Posición tras 44…Rf5: el rey negro ataca tu caballo de e6. La flecha a rayas muestra la jugada propuesta.',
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
  4: () => '¿Qué otros errores cometí?',
  5: ply => `Explícame mi error aquí: ${otherLabel(ply)}`,
  6: ply => `Dame dos alternativas para ${otherLabel(ply)}`,
};
const THINK = {
  1: ['Leyendo la partida de Timmy-t (blancas)…', 'Buscando cuándo se capturó tu caballo…', 'Reconstruyendo el desenlace…'],
  2: ['Retrocediendo desde 45…Cxc7…', 'Revisando las jugadas del caballo…', 'Preparando el resumen…'],
  3: ['Volviendo a la posición tras 44…Rf5…', 'Consultando las candidatas de Stockfish…', 'Comparando alternativas…'],
  4: ['Recorriendo las 54 jugadas de blancas…', 'Comparando cada jugada con Stockfish…', 'Agrupando los errores…'],
  5: ply => [`Volviendo a la posición antes de ${otherLabel(ply)}…`, 'Calculando la respuesta del rival…', 'Preparando el resumen…'],
  6: ply => [`Volviendo a la posición antes de ${otherLabel(ply)}…`, 'Consultando las candidatas de Stockfish…', 'Comparando alternativas…'],
};
const DONE = {
  1: 'Encontré <b>1</b> momento en que perdiste el caballo: <b>45.Cc7</b>, capturado por <b>45…Cxc7</b>. Usa <kbd>←</kbd> en el desenlace para retroceder.',
  2: 'Revisé las 4 jugadas del caballo antes de perderlo. El error decisivo fue <b>45.Cc7??</b> (de +3,43 posible a −5,82). Haz clic en una jugada para acercarla.',
  3: 'Desde la posición tras 44…Rf5 te propongo 2 alternativas: <b>45.Cg7+</b> (+3,43) y <b>45.Cc5</b> (+0,96). Selecciona un tablero y usa <kbd>←</kbd> <kbd>→</kbd>.',
  4: 'Además del caballo encontré <b>3</b> errores importantes: <b>16.e4</b>, <b>26.De3</b> y <b>33.Dd3</b>, y algunos momentos menores. Elige uno (📍) y pregunta «Explícame mi error aquí».',
  5: ply => `Expliqué <b>${OTHER[ply].short}</b>: ${OTHER[ply].summary[1][1]}. Usa <kbd>←</kbd> <kbd>→</kbd> en el tablero para ver la secuencia.`,
  6: ply => `Te propongo 2 alternativas a <b>${OTHER[ply].short}</b>: <b>${OTHER[ply].alts[0].title}</b> (${fmt(OD[ply].alternatives[0].eval)}) y <b>${OTHER[ply].alts[1].title}</b> (${fmt(OD[ply].alternatives[1].eval)}).`,
};

const EVAL_HELP = `Ventaja en peones según Stockfish (profundidad ${D.depth}): positiva a tu favor, negativa a favor del rival.`;

/* ---------- Estado ---------- */
const state = {step:0, piece:'caballo', queries:{}, selected:null, lastNav:null, busy:false, listed:false, explained:[], alts:[], here:31, flow:'knight', log:[]};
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
function arrowShape(uci, kind) {
  const [x1, y1] = sqXY(uci.slice(0, 2)), [x2, y2] = sqXY(uci.slice(2, 4));
  const dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, px = -uy, py = ux;
  const tx = x2 - ux * .1, ty = y2 - uy * .1, bx = tx - ux * .42, by = ty - uy * .42, hw = .25;
  const sx = x1 + ux * .22, sy = y1 + uy * .22;
  const dash = kind === 'next' ? ' stroke-dasharray=".2 .13"' : kind === 'chance' ? ' stroke-dasharray=".01 .23"' : '';
  return `<g class="a-${kind}" opacity="${kind === 'move' ? .8 : .95}"><line x1="${sx}" y1="${sy}" x2="${bx}" y2="${by}" stroke-width="${kind === 'threat' ? .22 : .15}" stroke-linecap="round"${dash}/><polygon points="${tx},${ty} ${bx + px * hw},${by + py * hw} ${bx - px * hw},${by - py * hw}"/></g>`;
}
// Con «Texto grande», las tarjetas y sus tableros crecen un poco para que quepa la letra mayor.
const grow = () => document.documentElement.classList.contains('big') ? 1.16 : 1;
function boardHTML(pos, {size = 200, fixed = false, arrows = [], danger = []} = {}) {
  if (!fixed) size = Math.round(size * grow());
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
  return `<div class="board" style="width:${size}px;height:${size}px;--bs:${size}px" role="img" aria-label="${esc(pos.san ? 'Tablero tras ' + pos.san : 'Tablero')}">${html}${svg}</div>`;
}
const LEGEND_TEXT = {move:'jugada', next:'siguiente', threat:'amenaza', chance:'oportunidad'};
const legend = (...kinds) => `<div class="legend">${kinds.map(k => `<span><i class="l-${k}"></i>${LEGEND_TEXT[k]}</span>`).join('')}</div>`;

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
function addFrame(id, title, from) {
  const el = document.createElement('section');
  el.className = 'frame';
  el.innerHTML = `<h2 class="frame-title" title="${esc(from.text)}">${title}<small>«${esc(trunc(from.text, 72))}»</small></h2>`;
  world.insertBefore(el, world.firstChild);
  frames.set(id, {id, el, members:[], rect:{x:0, y:0, w:0, h:0}});
}
function addNode(id, o) {
  const el = document.createElement('article');
  el.className = 'node' + (o.instant ? ' instant' : '');
  el.dataset.id = id;
  const g = grow();
  el.style.cssText = `left:${o.x * g}px;top:${o.y}px;width:${o.w * g}px;animation-delay:${o.instant ? 0 : o.delay || 0}ms`;
  if (o.navigable) { el.tabIndex = 0; el.setAttribute('aria-label', `${o.kind}: ${o.title}. Flechas izquierda y derecha para recorrer las jugadas.`); }
  el.innerHTML = `<header class="node-head"><span class="node-kind">${o.kind}</span><h3>${o.title}</h3><span class="node-tools"><button type="button" data-act="collapse" title="Contraer o expandir" aria-label="Contraer o expandir nodo" aria-expanded="true">–</button></span></header><div class="node-body">${o.body}</div>`;
  world.appendChild(el);
  nodes.set(id, {id, el, mm:o.mm || '', navigable:!!o.navigable, ply:o.ply, flow:o.flow});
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
    svg += `<path class="edge ${e.cls}" d="${g.d}"/>`;
    if (!e.cls.includes('dashed')) svg += `<polygon class="edge-tip ${e.cls}" points="${ex},${ey} ${ex - dx * 10 + px * 6},${ey - dy * 10 + py * 6} ${ex - dx * 10 - px * 6},${ey - dy * 10 - py * 6}"/>`;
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
  addFrame('f1', 'Consulta 1 · Perdí el caballo', origin(1));
  addNode('n-start', {x:80, y:80, w:250, kind:'Inicio', title:'1.d4 · con blancas', frame:'f1', instant,
    body:`${boardHTML(P[1], {size:226, arrows:[[P[1].uci, 'move']]})}<p class="note">${esc(D.white)} (${D.whiteElo}) contra ${esc(D.black)} (${D.blackElo}). Blitz 3+0, resultado ${D.result} por tiempo.</p>`});
  addNode('n-end', {x:660, y:80, w:320, kind:'Desenlace', title:'Perdiste el caballo', frame:'f1', instant, delay:180, mm:'danger', navigable:true,
    body:`<div class="navhost">${NAV_HTML}${legend('move', 'threat')}<div class="step-text" aria-live="polite"></div></div><div class="tags"><span class="tag piece">♘ Caballo</span><span class="tag move">45…Cxc7</span><span class="tag motif">Sin compensación</span></div>`});
  const line = P.slice(82, 91);
  makeNav('n-end', nodes.get('n-end').el.querySelector('.navhost'), {line, idx:line.length - 1, size:296,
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
  addFrame('f2', 'Consulta 2 · En qué me equivoqué', origin(2));
  ERRORS.forEach((e, i) => {
    const pos = P[e.ply], arrows = [[pos.uci, 'move']];
    if (e.next) arrows.push([e.next, 'next']); if (e.threat) arrows.push([e.threat, 'threat']);
    addNode('e' + e.ply, {x:80 + i * 286, y, w:266, kind:e.ply === 89 ? 'Tu error' : 'Tu jugada', title:moveLabel(e.ply, pos.san) + (e.ply === 89 ? '??' : ''),
      frame:'f2', instant, delay:i * 140, mm:e.ply === 89 ? 'danger' : '',
      body:`<div class="move-title"><span class="badge ${e.badge[0]}">${e.badge[1]}</span><span class="evalline" title="${EVAL_HELP}">Ventaja ${fmt(pos.eval)}</span></div>${boardHTML(pos, {size:242, arrows, danger:e.danger || []})}${legend('move', ...(e.next ? ['next'] : []), ...(e.threat ? ['threat'] : []))}<p class="note">${e.text}</p><div class="tags">${e.tags.map(t => `<span class="tag ${t[0]}">${t[1]}</span>`).join('')}<button type="button" class="tag" data-open-ply="${e.ply}" title="Abrir en la lista de jugadas">Ver en la lista ↗</button></div>`});
  });
  const rows = SUMMARY_ROWS.map(r => `<tr class="${r.hl ? 'hl' : ''}"><td><button type="button" class="linkish" data-focus="e${r.ply}">${moveLabel(r.ply, P[r.ply].san)}${r.hl ? '??' : ''}</button></td><td>${r.type}</td><td class="num">${fmt(P[r.ply].eval)}</td><td>${r.why}</td></tr>`).join('');
  addNode('n-sum', {x:80 + 4 * 286, y, w:430, kind:'Resumen', title:'Jugadas analizadas', frame:'f2', instant, delay:600,
    body:`<table class="summary"><thead><tr><th>Jugada</th><th>Tipo</th><th title="${EVAL_HELP}">Ventaja</th><th>Qué pasó</th></tr></thead><tbody>${rows}</tbody></table>
    <p class="note"><strong>Material:</strong> antes de 45.Cc7 tenías 9 contra 8; después de 45…Cxc7, 6 contra 8.</p>
    <div class="lesson"><b>Señal de riesgo</b>Tu pieza atacada tenía que huir. Antes de moverla, revisa qué piezas rivales controlan la casilla de destino: aquí el caballo de d5 controlaba c7.</div>`});
  edges.push({from:'n-end', to:'e89', cls:'bad', label:'una jugada antes'});
  edges.push({from:'e83', to:'e85', cls:''}, {from:'e85', to:'e87', cls:''}, {from:'e87', to:'e89', cls:''}, {from:'e89', to:'n-sum', cls:'dashed'});
}
function buildT3(instant) {
  updateFrames();
  const y = frames.get('f2').rect.y + frames.get('f2').rect.h + 110;
  addFrame('f3', 'Consulta 3 · Alternativas a 45.Cc7', origin(3));
  D.alternatives.forEach((alt, i) => {
    const info = ALT_INFO[alt.id], id = alt.id;
    addNode(id, {x:80 + i * 370, y, w:336, kind:info.kind, title:`${info.title} (${fmt(alt.eval)})`, frame:'f3', instant, delay:i * 160, mm:'alt', navigable:true,
      body:`<div class="navhost">${NAV_HTML}${legend('move', 'next', 'threat')}<div class="step-text" aria-live="polite"></div></div><div class="tags">${info.tags.map(t => `<span class="tag ${t[0]}">${t[1]}</span>`).join('')}</div>`});
    makeNav(id, nodes.get(id).el.querySelector('.navhost'), {line:alt.line, idx:0, size:312,
      count: k => k ? moveLabel(88 + k, alt.line[k].san) : 'Antes',
      caption: k => info.notes[k] || '',
      arrows: k => { const a = []; if (k > 0) a.push([alt.line[k].uci, 'move']); else a.push(['f5e6', 'threat']); if (k < alt.line.length - 1) a.push([alt.line[k + 1].uci, 'next']); return a; },
      danger: k => k === 0 ? ['e6'] : []});
  });
  const col = (t, ok) => `<span class="${ok ? 'ok' : 'ko'}">${ok ? '✓' : '✗'}</span> ${t}`;
  addNode('n-cmp', {x:80 + 2 * 370, y, w:480, kind:'Comparar', title:'Tu jugada contra las alternativas', frame:'f3', instant, delay:380,
    body:`<table class="summary compare"><thead><tr><th>Criterio</th><th><button type="button" class="linkish" data-focus="e89">45.Cc7??</button></th><th class="best-col"><button type="button" class="linkish" data-focus="alt1">45.Cg7+</button></th><th><button type="button" class="linkish" data-focus="alt2">45.Cc5</button></th></tr></thead><tbody>
      <tr><td>Amenazas: ¿el caballo queda a salvo?</td><td>${col('lo captura el Cd5', false)}</td><td>${col('escapa con jaque', true)}</td><td>${col('c5 no está atacada', true)}</td></tr>
      <tr><td>Material (tú − rival)</td><td class="num">−2</td><td class="num">+1</td><td class="num">+1</td></tr>
      <tr><td>Rey rival</td><td>—</td><td>En jaque: pierde un tiempo</td><td>—</td></tr>
      <tr><td title="${EVAL_HELP}">Ventaja</td><td class="num ko">${fmt(D.blunder.eval)}</td><td class="num ok">${fmt(D.alternatives[0].eval)}</td><td class="num">${fmt(D.alternatives[1].eval)}</td></tr>
      <tr class="best"><td>Veredicto</td><td>Pierdes el caballo</td><td><b>Mejor opción</b></td><td>Segura, menos ambiciosa</td></tr>
    </tbody></table>
    <div class="lesson"><b>Recomendada: 45.Cg7+</b>Salva el caballo dando jaque y conserva el peón de ventaja. Si no ves el jaque, 45.Cc5 también salva la pieza.</div>`});
  edges.push({from:'e89', to:'alt1', cls:'branch', label:'alternativa 1'}, {from:'e89', to:'alt2', cls:'branch', label:'alternativa 2'});
  edges.push({from:'alt2', to:'n-cmp', cls:'dashed'});
  state.lastNav = 'alt1';
}
const BUILD = {1:buildT1, 2:buildT2, 3:buildT3};
const FOCUS = {1:'frame:f1', 2:'frame:f2', 3:'frame:f3'};

/* ---------- Otros errores (consultas 4–6) ---------- */
const OTHER_PLIES = [31, 51, 65];
const OD = Object.fromEntries(D.others.map(o => [o.ply, o]));
const OTHER = {
  31: {short:'16.e4', mark:'??', badge:['danger', 'Error grave · −4,68'],
    list:'Abres el centro y permites <b>16…Txc3!</b> y <b>…dxe4</b>, con horquilla sobre el alfil de d3 y el caballo de f3. Las negras no lo vieron.',
    listArrows:[['c8c3', 'threat']], listDanger:['c3'], tags:[['motif', 'Horquilla'], ['move', 'Centro abierto']],
    lineArrows:{1:[['c8c3', 'threat']], 4:[['e4d3', 'threat'], ['e4f3', 'threat']]}, lineDanger:{1:['c3'], 4:['d3', 'f3']},
    notes:[
      'Posición antes de tu jugada. El caballo de c3 sostiene el centro y la torre negra de c8 lo apunta.',
      '<b>16.e4</b> Abres el centro. El peón de e4 lo atacan d5 y el caballo de f6, y lo defienden el caballo de c3 y el alfil de d3.',
      '<b>16…Txc3!</b> La torre elimina uno de los defensores de e4.',
      '<b>17.Dxc3</b> Recuperas la torre, pero e4 se queda con un solo defensor.',
      '<b>17…dxe4</b> <b>Horquilla:</b> el peón ataca a la vez el alfil de d3 y el caballo de f3. Una de las dos piezas se pierde.',
      '<b>18.Dc7</b> Stockfish busca contrajuego ofreciendo cambiar damas.',
      '<b>18…Dxc7</b> Tras el cambio la horquilla sigue en pie: las negras quedan con ventaja (−4,55).'],
    summary:[['Tu jugada', '16.e4: abrir el centro'], ['Lo que permitía', '16…Txc3! 17.Dxc3 dxe4, horquilla sobre d3 y f3'], ['En la partida', 'Las negras jugaron 16…dxe4 y no aprovecharon el error'], ['Evaluación', '+0,13 con 16.Te2 → −4,55 tras 16.e4']],
    lesson:'Antes de abrir el centro, cuenta atacantes y defensores de la casilla que cambias y pregúntate qué captura del rival elimina a un defensor.',
    alts:[
      {title:'16.Te2', tags:[['move', 'Sin abrir el centro']], notes:[
        'Posición antes de 16.e4. La flecha a rayas muestra la jugada propuesta.',
        '<b>16.Te2</b> Mejoras la torre sin abrir el centro: el peón de e3 sigue defendiendo d4.',
        '<b>16…Ce4</b> El caballo negro salta al centro y ataca tu dama y el caballo de c3.',
        '<b>17.De1</b> La dama se aparta y sigue defendiendo c3 en diagonal.',
        '<b>17…Cxc3</b> Cambio de caballos.',
        '<b>18.Txc3</b> Recapturas con la torre.',
        '<b>18…Txc3</b> Cambio de torres; tras 19.Dxc3 la posición está igualada (+0,13).']},
      {title:'16.Dd1', tags:[['move', 'Dama a salvo']], notes:[
        'Posición antes de 16.e4. La flecha a rayas muestra la jugada propuesta.',
        '<b>16.Dd1</b> La dama sale de d2 antes de que …Ce4 la ataque, sin tocar el centro.',
        '<b>16…Ce4</b> El caballo negro se centraliza y presiona c3 y f2.',
        '<b>17.Db3</b> La dama se activa: defiende c3 y apunta al peón de b5.',
        '<b>17…Cxc3</b> Cambio de caballos.',
        '<b>18.Txc3</b> Recapturas con la torre.',
        '<b>18…Txc3</b> Cambio de torres; tras 19.Dxc3 la posición está igualada (+0,07).']}],
    compare:[['¿Qué pasa con el centro?', 'Lo abres y e4 cae', 'Sigue cerrado', 'Sigue cerrado'], ['Riesgo', 'Horquilla en d3 y f3', 'Ninguno inmediato', 'Ninguno inmediato'], ['Veredicto', 'Pierdes material', '<b>Mejor opción</b>', 'Igual de sólida']],
    pick:'<b>Recomendada: 16.Te2</b>Mejora una pieza sin crear debilidades. 16.Dd1 es casi igual de buena.'},
  51: {short:'26.De3', mark:'?', badge:['warning', 'Oportunidad · −2,21'],
    list:'El peón de a6 estaba sin defensa y tu torre de c6 lo atacaba. Con <b>26.Txa6</b> ganabas un peón.',
    listArrows:[['c6a6', 'chance']], listDanger:[], tags:[['motif', 'Peón sin defensa'], ['move', 'Oportunidad']],
    lineArrows:{0:[['c6a6', 'chance']], 1:[['c6a6', 'chance']]}, lineDanger:{},
    notes:[
      'Posición antes de tu jugada. El peón de a6 no tiene defensores y tu torre de c6 lo ataca (flecha de puntos).',
      '<b>26.De3</b> Mueves la dama y dejas pasar la captura en a6.',
      '<b>26…Da7</b> La dama negra defiende a6 a tiempo.',
      '<b>27.Tc5</b> La torre presiona el peón de b5.',
      '<b>27…Db6</b> La dama negra se activa.',
      '<b>28.Cc6</b> El caballo ataca la torre de d8.',
      '<b>28…Td7</b> La torre se aparta. Tu ventaja se redujo a +0,14.'],
    summary:[['Tu jugada', '26.De3: mover la dama sin objetivo concreto'], ['Lo que dejaste pasar', '26.Txa6: el peón de a6 no tenía defensa'], ['En la partida', '26…Db7 defendió el peón y la ocasión se perdió'], ['Evaluación', '+2,35 con 26.Txa6 → +0,14 tras 26.De3']],
    lesson:'En cada jugada revisa primero qué piezas o peones del rival están sin defensa. Ya en 25.g3 podías capturar en a6.',
    alts:[
      {title:'26.Txa6', tags:[['move', 'Gana un peón']], notes:[
        'Posición antes de 26.De3. La flecha a rayas muestra la jugada propuesta.',
        '<b>26.Txa6</b> Capturas el peón de a6, que no tenía defensa. Ganas material.',
        '<b>26…Ce4</b> El caballo negro se centraliza.',
        '<b>27.Dc6</b> Tu dama ocupa c6 y presiona el peón de b5.',
        '<b>27…Dc8</b> Las negras ofrecen cambiar damas.',
        '<b>28.Rg2</b> Pones el rey a salvo antes de decidir el cambio.',
        '<b>28…f6</b> El peón echa al caballo de e5. Sigues con un peón de más (+2,35).']},
      {title:'26.Tc7', tags:[['move', 'Torre en séptima']], notes:[
        'Posición antes de 26.De3. La flecha a rayas muestra la jugada propuesta.',
        '<b>26.Tc7</b> La torre entra en la séptima fila y ataca f7.',
        '<b>26…Db6</b> La dama negra se activa y ataca d4.',
        '<b>27.Dc5</b> Defiendes d4 y ofreces cambiar damas.',
        '<b>27…Dxc5</b> Cambio de damas.',
        '<b>28.dxc5</b> Tu peón pasa a c5 y queda más cerca de coronar.',
        '<b>28…Td2</b> La torre negra entra en tu segunda fila, pero tu torre de c7 y el peón de c5 son más activos (+1,40).']}],
    compare:[['Peón de a6', 'Sigue vivo', 'Lo capturas', 'Sigue vivo'], ['Material', '=', '+1 peón', '='], ['Veredicto', 'Oportunidad perdida', '<b>Mejor opción</b>', 'Buena: torre en séptima']],
    pick:'<b>Recomendada: 26.Txa6</b>Gana un peón limpio. 26.Tc7 también mantiene la ventaja.'},
  65: {short:'33.Dd3', mark:'??', badge:['danger', 'Error grave · −3,29'],
    list:'La dama negra de c1 atacaba b2. Tras <b>33.Dd3</b> el peón quedó sin defensa y <b>…Dxb2</b> lo ganaba. Las negras no lo tomaron.',
    listArrows:[['c1b2', 'threat']], listDanger:['b2'], tags:[['motif', 'Peón sin defensa'], ['piece', '♙ Peón b2']],
    lineArrows:{0:[['c1b2', 'threat']], 1:[['c1b2', 'threat']]}, lineDanger:{1:['b2']},
    notes:[
      'Posición antes de tu jugada. La dama negra de c1 ataca tu peón de b2.',
      '<b>33.Dd3</b> La dama se aleja: b2 queda sin defensa y no creas ninguna amenaza.',
      '<b>33…Dxb2</b> Las negras ganan el peón de b2.',
      '<b>34.Df3</b> Atacas f7 con la dama y el caballo.',
      '<b>34…f6</b> El peón corta el ataque sobre f7 y amenaza tu caballo de e5.',
      '<b>35.Cc6</b> El caballo se pone a salvo en c6.',
      '<b>35…Dc3</b> La dama negra ofrece cambiar y ataca d4. Las negras van un peón arriba (−3,29).'],
    summary:[['Tu jugada', '33.Dd3: retirar la dama'], ['Lo que permitía', '33…Dxb2: el peón de b2 quedaba sin defensa'], ['En la partida', 'Las negras jugaron 33…g5 y no tomaron el peón'], ['Evaluación', '0,00 con 33.Df3 → −3,29 tras 33.Dd3']],
    lesson:'Cuando muevas la dama, revisa qué dejaba protegido. Si no puedes defenderlo, crea una amenaza mayor.',
    alts:[
      {title:'33.Df3', tags:[['move', 'Defensa indirecta']], notes:[
        'Posición antes de 33.Dd3. La flecha a rayas muestra la jugada propuesta.',
        '<b>33.Df3</b> Defensa indirecta: si 33…Dxb2, 34.Dxf7+ es muy fuerte para ti.',
        '<b>33…Dc7</b> La dama negra se retira.',
        '<b>34.b4</b> Avanzas el peón: ahora lo defiende a3.',
        '<b>34…Da7</b> La dama negra presiona d4.',
        '<b>35.h4</b> Ganas espacio en el flanco de rey.',
        '<b>35…Dc7</b> Posición igualada (0,00).']},
      {title:'33.De2', tags:[['move', 'Defensa directa']], notes:[
        'Posición antes de 33.Dd3. La flecha a rayas muestra la jugada propuesta.',
        '<b>33.De2</b> Defensa directa: la dama protege b2 por la segunda fila.',
        '<b>33…Dc7</b> La dama negra se retira.',
        '<b>34.h4</b> Ganas espacio en el flanco de rey.',
        '<b>34…Db6</b> La dama negra ataca d4.',
        '<b>35.Dd3</b> Defiendes d4 con la dama.',
        '<b>35…Da7</b> Posición igualada (0,00).']}],
    compare:[['Peón de b2', 'Sin defensa', 'Defensa indirecta (Dxf7+)', 'Defensa directa'], ['Material', '−1 peón', '=', '='], ['Veredicto', 'Pierdes un peón', '<b>Mejor opción</b>: más activa', 'Igual de sólida, más simple']],
    pick:'<b>Recomendada: 33.Df3</b>Defiende b2 con una amenaza sobre f7. 33.De2 es la defensa más sencilla.'},
};
const MINOR = [
  {ply:9, label:'5.Ag5 · 6.Dd2 · 8.e3', text:'Imprecisiones de apertura (−0,5 a −0,6).'},
  {ply:29, label:'15.Tfe1', text:'Imprecisión (−0,63): 15.Tfd1 era más precisa.'},
  {ply:49, label:'25.g3', text:'Error (−1,33): ya podías ganar el peón de a6.'},
  {ply:57, label:'29.Rf1', text:'Imprecisión (−0,73): permitía …Dh1+.'},
  {ply:69, label:'35.Dd3', text:'Error (−1,98): 35.Dh5, presionando h6, era mejor.'},
  {ply:93, label:'47.f3 … 54.Rd3', text:'La posición ya estaba perdida (−6,7 o peor): esos errores no cambian el resultado.'},
];
const OX = 1760, OSTEP = 306;
const otherLabel = ply => ply === 89 ? '45.Cc7' : OTHER[ply].short;
const othersBottom = () => Math.max(60, ...[...frames.values()].filter(f => f.id.startsWith('o')).map(f => f.rect.y + f.rect.h + 110));
const oOrigin = (kind, ply) => ({n:kind, text:state.queries[ply ? `${kind}:${ply}` : kind] || PROMPTS[kind](ply)});
function buildOthersList(instant) {
  addFrame('olist', 'Consulta 4 · Otros errores', oOrigin(4));
  [...OTHER_PLIES, 89].forEach((ply, i) => {
    const pos = P[ply];
    if (ply === 89) {
      addNode('o89', {x:OX + i * OSTEP, y:110, w:284, kind:'Error 4', title:'45.Cc7??', frame:'olist', instant, delay:i * 140, mm:'danger', ply:89, flow:'knight',
        body:`${boardHTML(pos, {size:260, arrows:[[pos.uci, 'move'], ['d5c7', 'threat']], danger:['c7']})}${legend('move', 'threat')}<p class="note">Perdiste el caballo sin compensación. Tiene su propio análisis.</p><div class="tags"><button type="button" class="tag move" data-goto-knight="1">Ir al análisis del caballo ↗</button></div>`});
      return;
    }
    const o = OTHER[ply], od = OD[ply];
    addNode('o' + ply, {x:OX + i * OSTEP, y:110, w:284, kind:'Error ' + (i + 1), title:moveLabel(ply, pos.san) + o.mark, frame:'olist', instant, delay:i * 140, mm:o.badge[0] === 'danger' ? 'danger' : '', ply, flow:'others',
      body:`<div class="move-title"><span class="badge ${o.badge[0]}">${o.badge[1]}</span><span class="evalline" title="${EVAL_HELP}">${fmt(od.alternatives[0].eval)} → ${fmt(od.played.eval)}</span></div>${boardHTML(pos, {size:260, arrows:[[pos.uci, 'move'], ...o.listArrows], danger:o.listDanger})}${legend('move', ply === 51 ? 'chance' : 'threat')}<p class="note">${o.list}</p><div class="tags">${o.tags.map(t => `<span class="tag ${t[0]}">${t[1]}</span>`).join('')}<button type="button" class="tag" data-here="${ply}" title="Elegir este error para «Explícame mi error aquí»">📍 Elegir aquí</button></div>`});
  });
  const rows = MINOR.map(m => `<tr><td><button type="button" class="linkish" data-open-ply="${m.ply}">${m.label}</button></td><td>${m.text}</td></tr>`).join('');
  addNode('ominor', {x:OX + 4 * OSTEP, y:110, w:380, kind:'Otros momentos', title:'Errores menores', frame:'olist', instant, delay:600,
    body:`<table class="summary"><thead><tr><th>Jugada</th><th>Qué pasó</th></tr></thead><tbody>${rows}</tbody></table><p class="note">Pulsa una jugada para verla en la lista.</p>`});
  edges.push({from:'o31', to:'o51', cls:''}, {from:'o51', to:'o65', cls:''}, {from:'o65', to:'o89', cls:''}, {from:'o89', to:'ominor', cls:'dashed'});
}
function buildExplain(ply, instant) {
  updateFrames();
  const o = OTHER[ply], od = OD[ply], y = othersBottom(), id = 'x' + ply;
  addFrame('ox' + ply, `Consulta 5 · Explicación de ${o.short}`, oOrigin(5, ply));
  addNode(id, {x:OX, y, w:336, kind:'Explicación', title:`${moveLabel(ply, P[ply].san)}${o.mark} · ${ply === 51 ? 'lo que dejaste pasar' : 'lo que permitía'}`, frame:'ox' + ply, instant, mm:'danger', navigable:true, ply, flow:'others',
    body:`<div class="navhost">${NAV_HTML}${ply === 51 ? legend('move', 'next', 'chance') : legend('move', 'next', 'threat')}<div class="step-text" aria-live="polite"></div></div><div class="tags">${o.tags.map(t => `<span class="tag ${t[0]}">${t[1]}</span>`).join('')}</div>`});
  const line = od.played.line;
  makeNav(id, nodes.get(id).el.querySelector('.navhost'), {line, idx:1, size:312,
    count: k => k ? moveLabel(ply - 1 + k, line[k].san) : 'Antes',
    caption: k => o.notes[k] || '',
    arrows: k => [...(k ? [[line[k].uci, 'move']] : []), ...(o.lineArrows[k] || []), ...(k < line.length - 1 ? [[line[k + 1].uci, 'next']] : [])],
    danger: k => o.lineDanger[k] || []});
  addNode('xs' + ply, {x:OX + 370, y, w:430, kind:'Resumen', title:`Qué pasó en ${o.short}`, frame:'ox' + ply, instant, delay:200, ply, flow:'others',
    body:`<table class="summary"><tbody>${o.summary.map(r => `<tr><td><b>${r[0]}</b></td><td>${r[1]}</td></tr>`).join('')}</tbody></table><div class="lesson"><b>Señal de riesgo</b>${o.lesson}</div><div class="tags"><button type="button" class="tag" data-open-ply="${ply}">Ver en la lista ↗</button></div>`});
  edges.push({from:'o' + ply, to:id, cls:'bad', label:'explicación'}, {from:id, to:'xs' + ply, cls:'dashed'});
  state.lastNav = id;
}
function buildOtherAlts(ply, instant) {
  updateFrames();
  const o = OTHER[ply], od = OD[ply], y = othersBottom();
  addFrame('oa' + ply, `Consulta 6 · Alternativas a ${o.short}`, oOrigin(6, ply));
  od.alternatives.forEach((alt, i) => {
    const info = o.alts[i], id = `a${i + 1}_${ply}`;
    addNode(id, {x:OX + i * 370, y, w:336, kind:`Alternativa ${i + 1}`, title:`${info.title} (${fmt(alt.eval)})`, frame:'oa' + ply, instant, delay:i * 160, mm:'alt', navigable:true, ply, flow:'others',
      body:`<div class="navhost">${NAV_HTML}${legend('move', 'next')}<div class="step-text" aria-live="polite"></div></div><div class="tags">${info.tags.map(t => `<span class="tag ${t[0]}">${t[1]}</span>`).join('')}</div>`});
    makeNav(id, nodes.get(id).el.querySelector('.navhost'), {line:alt.line, idx:0, size:312,
      count: k => k ? moveLabel(ply - 1 + k, alt.line[k].san) : 'Antes',
      caption: k => info.notes[k] || '',
      arrows: k => [...(k ? [[alt.line[k].uci, 'move']] : []), ...(k < alt.line.length - 1 ? [[alt.line[k + 1].uci, 'next']] : [])]});
  });
  const evals = [od.played.eval, od.alternatives[0].eval, od.alternatives[1].eval];
  addNode('c_' + ply, {x:OX + 740, y, w:470, kind:'Comparar', title:`${o.short} contra las alternativas`, frame:'oa' + ply, instant, delay:380, ply, flow:'others',
    body:`<table class="summary compare"><thead><tr><th>Criterio</th><th><button type="button" class="linkish" data-focus="x${ply}">${o.short}${o.mark}</button></th><th class="best-col"><button type="button" class="linkish" data-focus="a1_${ply}">${o.alts[0].title}</button></th><th><button type="button" class="linkish" data-focus="a2_${ply}">${o.alts[1].title}</button></th></tr></thead><tbody>
      ${o.compare.slice(0, -1).map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td><td>${r[3]}</td></tr>`).join('')}
      <tr><td title="${EVAL_HELP}">Ventaja</td>${evals.map((e, i) => `<td class="num ${i === 0 ? 'ko' : i === 1 ? 'ok' : ''}">${fmt(e)}</td>`).join('')}</tr>
      <tr class="best">${o.compare.at(-1).map(c => `<td>${c}</td>`).join('')}</tr></tbody></table>
      <div class="lesson">${o.pick}</div>`});
  edges.push({from:'x' + ply, to:'a1_' + ply, cls:'branch', label:'alternativa 1'}, {from:'x' + ply, to:'a2_' + ply, cls:'branch', label:'alternativa 2'}, {from:'a2_' + ply, to:'c_' + ply, cls:'dashed'});
  state.lastNav = 'a1_' + ply;
}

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
  stopPan(); cancelAnimationFrame(anim);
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
/* Desplazar con el teclado: W A S D o Mayús + flechas. Las flechas solas siguen siendo del tablero. */
const PAN = {w:[0, 1], a:[1, 0], s:[0, -1], d:[-1, 0]}, PAN_ARROWS = {ArrowUp:PAN.w, ArrowLeft:PAN.a, ArrowDown:PAN.s, ArrowRight:PAN.d};
const PAN_SPEED = 900, PAN_STEP = 90;  // px/s mientras se mantiene la tecla; px por pulsación con movimiento reducido
const held = new Map();
let panFrame = 0;
function panKey(e) { return e.shiftKey && PAN_ARROWS[e.key] || PAN[e.key.toLowerCase()]; }
function stopPan() { held.clear(); cancelAnimationFrame(panFrame); panFrame = 0; }
// Al desplazar siempre queda a la vista un borde del contenido: un gesto con impulso no lo pierde.
const KEEP = 90;
function panBy(dx, dy) {
  const b = contentBounds(), k = view.k;
  const limit = (to, from, lo, hi) => Math.min(Math.max(to, Math.min(lo, from)), Math.max(hi, from));
  view.x = b ? limit(view.x + dx, view.x, KEEP - (b.x + b.w) * k, viewport.clientWidth - KEEP - b.x * k) : view.x + dx;
  view.y = b ? limit(view.y + dy, view.y, KEEP - (b.y + b.h) * k, viewport.clientHeight - KEEP - b.y * k) : view.y + dy;
  applyView();
}
function startPan(code, dir, repeat) {
  if (reduced) { cancelAnimationFrame(anim); return panBy(dir[0] * PAN_STEP, dir[1] * PAN_STEP); }
  if (repeat) return;
  cancelAnimationFrame(anim); held.set(code, dir);
  if (panFrame) return;
  let last = performance.now();
  const step = t => {
    const d = Math.min(50, Math.max(0, t - last)) / 1000 * PAN_SPEED; last = t;
    let x = 0, y = 0; held.forEach(v => { x += v[0]; y += v[1]; });
    const n = Math.hypot(x, y) || 1;  // en diagonal, la misma velocidad
    panBy(x / n * d, y / n * d);
    panFrame = requestAnimationFrame(step);
  };
  panFrame = requestAnimationFrame(step);
}
document.addEventListener('keyup', e => { if (held.delete(e.code) && !held.size) stopPan(); });
addEventListener('blur', stopPan);

/* Panel táctil: deslizar dos dedos desplaza; separarlos acerca y juntarlos aleja, hacia el puntero.
 * El navegador entrega el pellizco como «Ctrl + rueda», y deslizar es indistinguible de la rueda del ratón:
 * por eso la rueda también desplaza y se acerca con Ctrl + rueda. */
function onWheel(e) {
  e.preventDefault(); cancelAnimationFrame(anim);
  const unit = e.deltaMode ? 33 : 1, dx = e.deltaX * unit, dy = e.deltaY * unit;
  if (e.ctrlKey) {
    const r = viewport.getBoundingClientRect(), f = Math.max(-.25, Math.min(.25, -dy * .015));  // el límite evita saltos con una rueda
    return zoomAt(view.k * Math.exp(f), e.clientX - r.left, e.clientY - r.top);
  }
  e.shiftKey && !dx ? panBy(-dy, 0) : panBy(-dx, -dy);
}
// Pellizcar fuera del lienzo ampliaría la página y obligaría a recalibrar la mirada. Con la tecla Ctrl de verdad
// pulsada se respeta el zoom del navegador.
let ctrlDown = false;
addEventListener('keydown', e => { ctrlDown = e.ctrlKey; }, true);
addEventListener('keyup', e => { ctrlDown = e.ctrlKey; }, true);
addEventListener('blur', () => { ctrlDown = false; });
addEventListener('wheel', e => { if (e.ctrlKey && !ctrlDown) e.preventDefault(); }, {passive:false});
const READABLE = .62;  // por debajo de este zoom el texto de los nodos no se lee
function viewFor(r, maxK = 1, minK = .25) {
  const W = viewport.clientWidth, H = viewport.clientHeight, pad = H < 520 ? 22 : 36, low = H < 520 ? 52 : 70;  // low: franja del mensaje de la IA
  const fit = w => {
    const raw = Math.min(maxK, (w - pad * 2) / r.w, (H - pad * 2 - low) / r.h), k = Math.max(minK, raw);
    // Si no cabe entero a un tamaño legible, muestra el comienzo (arriba a la izquierda).
    const x = r.w * k > w - pad ? pad - r.x * k : w / 2 - (r.x + r.w / 2) * k;
    const y = r.h * k > H - pad - low ? pad - r.y * k : (H - low) / 2 - (r.y + r.h / 2) * k;
    return {raw, view:{k, x, y}};
  };
  const v = fit(W).view, map = $('minimap');
  // Si la vista general taparía algún nodo de los que se van a mostrar, encuadra a su izquierda.
  const covered = [...nodes.values()].map(n => rectOf(n.el)).some(n => n.x >= r.x && n.x + n.w <= r.x + r.w && n.y >= r.y && n.y + n.h <= r.y + r.h
    && (n.x + n.w) * v.k + v.x > map.offsetLeft && (n.y + n.h) * v.k + v.y > map.offsetTop);
  const beside = covered && fit(map.offsetLeft);
  return beside && beside.raw >= minK ? beside.view : v;
}
function targetRect(t) {
  if (t.startsWith('frame:')) return frames.get(t.slice(6))?.rect;
  const n = nodes.get(t); return n ? rectOf(n.el) : null;
}
function focusTarget(t, {flash = true} = {}) {
  updateFrames();
  const r = targetRect(t); if (!r) return;
  selectIndexGroup(indexGroupForTarget(t));
  const big = document.documentElement.classList.contains('big');
  animateTo(viewFor(r, t.startsWith('frame:') ? 1 : big ? 1.35 : 1.1, big ? .85 : READABLE));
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
let indexGroup;
function indexGroupForTarget(target) {
  const node = nodes.get(target);
  if (node?.flow === 'others' && node.ply) return 'error-' + node.ply;
  if (node?.flow === 'knight' || /^(n-end|e\d+|alt\d|n-sum|n-cmp|frame:f[123])$/.test(target)) return 'knight';
  const frame = target.match(/^frame:o[xa](\d+)$/);
  return frame ? 'error-' + frame[1] : null;
}
function selectIndexGroup(group) {
  indexGroup = group;
  document.querySelectorAll('#indexNav .idx-group').forEach(el => {
    const title = el.querySelector('.idx-title'), items = el.querySelector('.idx-items');
    if (!items) return;
    const expanded = el.dataset.group === group;
    items.hidden = !expanded;
    title.setAttribute('aria-expanded', String(expanded));
  });
}
const IDX_ITEMS = [
  {label:'En qué te equivocaste', target:'frame:f2', step:2},
  {label:'Resumen', target:'n-sum', step:2},
  {label:'Alternativa 1 · Cg7+', target:'alt1', step:3},
  {label:'Alternativa 2 · Cc5', target:'alt2', step:3},
  {label:'Comparar alternativas', target:'n-cmp', step:3},
];
function idxItems(items) {
  return items.map(it => `<li><button type="button" class="idx-item${it.done ? '' : ' pending'}${it.child ? ' child' : ''}" ${it.done ? `data-target="${it.target}"` : `data-prompt="${it.n}"${it.ply ? ` data-ply="${it.ply}"` : ''} title="Prepara la consulta ${it.n} para añadir esta sección"`}><span class="dot"></span>${it.label}${it.done ? '' : `<span class="hint">consulta ${it.n}</span>`}</button></li>`).join('');
}
function buildIndex() {
  const nav = $('indexNav');
  let html = '';
  if (!state.step && !state.listed) html += '<p class="index-empty">Aquí verás cada pieza perdida o error que consultes.</p>';
  if (state.step) {
    html += `<div class="idx-group" data-group="knight"><button type="button" class="idx-title" data-target="frame:f1" aria-expanded="false" aria-controls="idx-knight"><span class="idx-piece" aria-hidden="true">♘</span><span>Perdiste el caballo</span><span class="idx-badge neutral">45…Cxc7</span></button><ul class="idx-items" id="idx-knight" hidden>`;
    html += idxItems([{label:'Desenlace', target:'n-end', done:true}, ...IDX_ITEMS.map(it => ({...it, n:it.step, done:state.step >= it.step}))]);
    html += '</ul></div>';
  }
  if (state.listed) {
    OTHER_PLIES.forEach(ply => {
      const o = OTHER[ply], ex = state.explained.includes(ply), al = state.alts.includes(ply);
      html += `<div class="idx-group${state.here === ply ? ' here' : ''}" data-group="error-${ply}"><button type="button" class="idx-title" data-target="o${ply}" aria-expanded="false" aria-controls="idx-error-${ply}"><span>Error</span><span class="idx-move">${o.short}${o.mark}</span><span class="idx-badge ${o.badge[0]}" title="${o.badge[1]}">${o.badge[1].split(' · ')[1]}</span></button><ul class="idx-items" id="idx-error-${ply}" hidden>`;
      html += idxItems([
        {label:'Explicación', target:'x' + ply, n:5, ply, done:ex},
        {label:'Resumen', target:'xs' + ply, n:5, ply, done:ex},
        {label:`Alternativa 1 · ${o.alts[0].title.replace(/^\d+\./, '')}`, target:'a1_' + ply, n:6, ply, done:al},
        {label:`Alternativa 2 · ${o.alts[1].title.replace(/^\d+\./, '')}`, target:'a2_' + ply, n:6, ply, done:al},
        {label:'Comparar alternativas', target:'c_' + ply, n:6, ply, done:al}]);
      html += '</ul></div>';
    });
    html += `<div class="idx-group"><button type="button" class="idx-title" data-target="ominor"><span>Errores menores</span><span class="idx-badge neutral">${MINOR.length}</span></button></div>`;
  }
  nav.innerHTML = html;
  selectIndexGroup(indexGroup === undefined ? (state.flow === 'others' && state.listed ? 'error-' + state.here : state.step ? 'knight' : null) : indexGroup);
  $('indexCount').textContent = state.log.length ? `${state.log.length} ${state.log.length === 1 ? 'consulta' : 'consultas'}` : 'sin consultas';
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
  if (b.getAttribute('aria-expanded') === 'true') return selectIndexGroup(null);
  selectIndexGroup(b.closest('.idx-group')?.dataset.group || null);
  if (b.dataset.target) focusTarget(b.dataset.target);
  else if (b.dataset.prompt) { if (b.dataset.ply) setHere(+b.dataset.ply); usePrompt(+b.dataset.prompt); toast('Esta sección aparecerá al enviar la consulta sugerida. La dejé en tu cuadro de consulta.'); }
});

/* ---------- Selección y teclado ---------- */
function select(id) {
  if (state.selected === id) return;
  if (state.selected && nodes.get(state.selected)) nodes.get(state.selected).el.classList.remove('selected');
  state.selected = id;
  if (id && nodes.get(id)) {
    const n = nodes.get(id);
    selectIndexGroup(indexGroupForTarget(id));
    n.el.classList.add('selected'); if (navs.has(id)) state.lastNav = id;
    if (n.flow === 'others' && n.ply) setHere(n.ply);
    else if (n.flow === 'knight' || /^(n-end|e\d+|alt\d|n-sum|n-cmp)$/.test(id)) { state.flow = 'knight'; if (state.here !== 89) { state.here = 89; renderPrompts(); } }
  }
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
    if (slotMenu) return closeSlotMenu();
    if (!$('helpModal').hidden) return closeHelp();
    if (typing) { hideAc(); e.target.blur(); return; }
    if (!$('movesDrawer').hidden) return closeMoves();
    return select(null);
  }
  if (typing || e.ctrlKey || e.metaKey || e.altKey || $('resetDialog').open || !$('helpModal').hidden) return;
  const pan = panKey(e);
  if (pan) { e.preventDefault(); return startPan(e.code, pan, e.repeat); }
  if (held.has(e.code)) return;  // se soltó Mayús antes que la flecha: no cambia de jugada
  const navKey = {ArrowLeft:'prev', ArrowRight:'next', Home:'first', End:'last'}[e.key];
  if (navKey) { const n = activeNav(); if (n) { e.preventDefault(); n.act(navKey); } return; }
  if (e.key === '/') { e.preventDefault(); $('queryInput').focus(); }
  else if (e.key === 'l' || e.key === 'L') toggleMoves();
  else if (e.key === 'f' || e.key === 'F') fitAll();
  else if (e.key === '+' || e.key === '=') zoomAt(view.k * 1.2, viewport.clientWidth / 2, viewport.clientHeight / 2);
  else if (e.key === '-') zoomAt(view.k / 1.2, viewport.clientWidth / 2, viewport.clientHeight / 2);
  else if (e.key === 'o' || e.key === 'O') tidy();
  else if (e.key === '?') openHelp();
  // En teclados en español es la tecla de «?» sin Mayús: en Firefox abriría su búsqueda rápida abajo.
  else if (e.key === "'") e.preventDefault();
});

/* ---------- Interacción con el lienzo ---------- */
viewport.addEventListener('scroll', () => { viewport.scrollTop = 0; viewport.scrollLeft = 0; });
// En toda la zona del lienzo, también sobre la vista general: ahí pellizcar ampliaría la página entera.
viewport.parentElement.addEventListener('wheel', onWheel, {passive:false});
let draggedNode = null, press = {x:0, y:0};
viewport.addEventListener('pointerdown', e => {
  if (e.button !== 0) return;
  draggedNode = null; press = {x:e.clientX, y:e.clientY};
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
  cancelAnimationFrame(anim);
  select(el.dataset.id);
  const ox = el.offsetLeft, oy = el.offsetTop, sx = e.clientX, sy = e.clientY;
  const move = ev => {
    if (!draggedNode && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 4) return;
    draggedNode = el; el.dataset.moved = '1';
    el.style.left = ox + (ev.clientX - sx) / view.k + 'px'; el.style.top = oy + (ev.clientY - sy) / view.k + 'px'; refresh();
  };
  const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
  addEventListener('pointermove', move); addEventListener('pointerup', up);
}
world.addEventListener('click', e => {
  const nav = e.target.closest('[data-nav]');
  const node = e.target.closest('.node');
  if (node) select(node.dataset.id);
  if (node && node === draggedNode) { draggedNode = null; return; }
  if (nav && node) return navs.get(node.dataset.id)?.act(nav.dataset.nav);
  const act = e.target.closest('[data-act=collapse]');
  if (act) { const c = node.classList.toggle('collapsed'); act.textContent = c ? '+' : '–'; act.setAttribute('aria-expanded', String(!c)); refresh(); return; }
  const f = e.target.closest('[data-focus]'); if (f) return focusTarget(f.dataset.focus);
  const o = e.target.closest('[data-open-ply]'); if (o) return openMoves(+o.dataset.openPly);
  const h = e.target.closest('[data-here]'); if (h) { setHere(+h.dataset.here); return toast(`Elegiste ${otherLabel(+h.dataset.here)}: «Explícame mi error aquí» se referirá a esta jugada.`); }
  if (e.target.closest('[data-goto-knight]')) return state.step ? focusTarget(state.step >= 2 ? 'e89' : 'n-end') : submit(PROMPTS[1]('caballo'), {intent:1});
  const ed = e.target.closest('[data-edge]'); if (ed) edges[+ed.dataset.edge].action();
  if (Math.hypot(e.clientX - press.x, e.clientY - press.y) >= 4) return; // arrastre para seleccionar texto, no clic
  if (node && !e.target.closest('button,a,input,textarea,select,[role="button"]')) focusTarget(node.dataset.id, {flash:false});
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
function setHere(ply) {
  if (state.here === ply && state.flow === 'others') return;
  state.here = ply; state.flow = ply === 89 ? 'knight' : 'others'; save(); renderPrompts(); buildIndex();
}
const PROMPT_GROUPS = [['Pieza perdida', [1, 2, 3]], ['Otros errores', [4, 5, 6]]];
function explainedHere() { return state.here === 89 ? state.step >= 2 : state.explained.includes(state.here); }
function promptStatus(n) {
  if (n <= 3) return state.step >= n ? 'done' : state.step === n - 1 ? 'open' : 'locked';
  if (n === 4) return state.listed ? 'done' : 'open';
  if (n === 5) return !state.listed ? 'locked' : explainedHere() ? 'done' : 'open';
  return !state.listed || !explainedHere() ? 'locked' : (state.here === 89 ? state.step >= 3 : state.alts.includes(state.here)) ? 'done' : 'open';
}
function promptText(n) { return n <= 3 ? PROMPTS[n](state.piece) : PROMPTS[n](state.here); }
function promptHTML(n, next) {
  const st = promptStatus(n), slot = (txt, kind, title) => `<span class="slot" data-slot="${kind}" title="${title}">${txt} ▾</span>`;
  const here = slot(`📍 ${otherLabel(state.here)}`, 'here', 'Jugada a la que se refiere «aquí». Pulsa para cambiarla o selecciona un error en el lienzo.');
  const text = n === 1 ? `Hola IAjedrez, estaba jugando ajedrez y en determinado momento perdí mi ${slot(esc(state.piece), 'piece', 'Pieza sugerida por IAjedrez según tu partida. Pulsa para cambiarla.')}, ¿me ayudas?`
    : n === 5 ? `Explícame mi error aquí ${here}` : n === 6 ? `Dame dos alternativas ${here}` : esc(PROMPTS[n]());
  const need = n === 5 ? 'Primero pregunta qué otros errores cometiste' : n === 6 ? `Primero pide que te explique ${otherLabel(state.here)}` : `Primero completa la consulta ${n - 1}`;
  const cls = st === 'open' && n === next ? 'next' : st;
  const slotTool = n === 1 ? `<button type="button" data-slot="piece" title="Cambiar la pieza" aria-label="Cambiar la pieza de la consulta 1">${(LOSSES.find(l => l.key === state.piece) || LOSSES[0]).glyph}▾</button>`
    : n >= 5 ? `<button type="button" data-slot="here" title="Cambiar la jugada" aria-label="Cambiar la jugada de la consulta ${n}">📍▾</button>` : '';
  return `<div class="prompt ${cls}"><button type="button" class="prompt-run" data-run="${n}" ${st === 'locked' ? `title="${need}"` : ''}${cls === 'next' ? ' aria-current="step"' : ''}><span class="step-num">${st === 'done' ? '✓' : n}</span><span>${text}${st === 'locked' ? `<span class="sr-only"> (${need})</span>` : ''}</span></button><span class="prompt-tools">${slotTool}<button type="button" data-copy="${n}" title="Copiar consulta" aria-label="Copiar consulta ${n}">⧉</button><button type="button" data-paste="${n}" title="Pegar en el cuadro para editarla" aria-label="Pegar consulta ${n} en el cuadro">✎</button></span></div>`;
}
function renderPrompts() {
  const next = [1, 2, 3, 4, 5, 6].find(n => promptStatus(n) === 'open');
  $('promptList').innerHTML = PROMPT_GROUPS.map(([label, ns]) => `<div class="prompt-group"><span class="group-label">${label}</span><div class="group-items">${ns.map(n => promptHTML(n, next)).join('')}</div></div>`).join('');
  syncFooter();
}
function usePrompt(n) { const i = $('queryInput'); i.value = promptText(n); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
$('promptList').addEventListener('click', e => {
  const slot = e.target.closest('[data-slot]');
  if (slot) { e.stopPropagation(); return openSlotMenu(slot); }
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.run) submit(promptText(+b.dataset.run), {intent:+b.dataset.run, ply:state.here});
  else if (b.dataset.copy) copyText(promptText(+b.dataset.copy));
  else if (b.dataset.paste) { usePrompt(+b.dataset.paste); toast('Consulta pegada: puedes editarla antes de enviarla.'); }
});
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); toast('Consulta copiada al portapapeles.'); }
  catch { $('queryInput').value = t; $('queryInput').select(); toast('No pude copiar automáticamente: la dejé seleccionada en el cuadro.'); }
}
let slotMenu = null;
function hereItems() {
  return `<li class="ac-head">¿A qué jugada te refieres con «aquí»?</li>` + [...OTHER_PLIES, 89].map(ply => `<li role="option" data-here-pick="${ply}" aria-selected="${ply === state.here}"><span class="ac-piece">📍</span><b>${otherLabel(ply)}</b><span class="ac-note">${ply === 89 ? 'el caballo (ya analizado)' : OTHER[ply].badge[1]}</span></li>`).join('');
}
function lossItems() {
  return `<li class="ac-head">Sugeridas por IAjedrez según tu partida</li>` + LOSSES.map((l, i) => `<li role="option" data-piece="${l.key}" aria-selected="${i === 0}"><span class="ac-piece">${l.glyph}</span><b>${l.key}</b><span class="ac-note">${l.note}</span></li>`).join('');
}
function openSlotMenu(slot) {
  closeSlotMenu();
  slotMenu = document.createElement('ul');
  slotMenu.className = 'slot-menu'; slotMenu.setAttribute('role', 'listbox');
  slotMenu.innerHTML = slot.dataset.slot === 'here' ? hereItems() : lossItems();
  document.body.appendChild(slotMenu);
  const r = slot.getBoundingClientRect();
  slotMenu.style.left = Math.min(r.left, innerWidth - slotMenu.offsetWidth - 10) + 'px';
  slotMenu.style.top = r.top - slotMenu.offsetHeight - 6 + 'px';
  slotMenu.addEventListener('click', ev => {
    const hp = ev.target.closest('[data-here-pick]');
    if (hp) { setHere(+hp.dataset.herePick); return closeSlotMenu(); }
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
input.addEventListener('input', () => { input.removeAttribute('aria-invalid'); showAc(); });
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
function plyFromText(t) {
  const m = t.match(/\b(\d{1,2})\s*(?:\.|…|\.\.\.)?\s*([a-z]*\d?)/);
  if (!m) return null;
  return [...OTHER_PLIES, 89].find(ply => Math.ceil(ply / 2) === +m[1]) || null;
}
function detect(text) {
  const t = norm(text), ply = plyFromText(t);
  const piece = LOSSES.find(l => SYN[l.key].test(t));
  if (/otros errores|otro error|mas errores|demas errores|que errores|cuales errores|errores comet/.test(t)) return {intent:4};
  if (/perd/.test(t)) return {intent:1, piece};
  const others = ply ? ply !== 89 : state.flow === 'others' || /aqui/.test(t);
  if (/alternativ|pude haber|podria haber|pude hacer|candidat|otra jugada|otras jugadas|mejor jugada/.test(t)) return others ? {intent:6, ply} : {intent:3};
  if (/aqui|equivoq|error|que juge|que jugue|explica|falle|fallo|en que me/.test(t)) return others ? {intent:5, ply} : {intent:2};
  if (piece) return {intent:1, piece};
  return {intent:0};
}
let statusTimer = 0;
function showStatus(html, {spinner = false, persist = false, warn = false, actions = ''} = {}) {
  const s = $('aiStatus');
  clearTimeout(statusTimer);
  s.classList.toggle('warn', warn);
  s.innerHTML = `${warn ? '<span class="st-icon" aria-hidden="true">!</span>' : ''}${spinner ? '<span class="spinner" aria-hidden="true"></span>' : ''}<span class="who">IAjedrez</span><span>${html}${actions}</span>${spinner ? '' : '<button type="button" class="x" aria-label="Cerrar mensaje">×</button>'}`;
  s.hidden = false;
  if (!spinner && !persist && !warn) statusTimer = setTimeout(() => { s.hidden = true; }, 12000);
}
$('aiStatus').addEventListener('click', e => {
  if (e.target.closest('.x')) $('aiStatus').hidden = true;
  const r = e.target.closest('[data-run]'); if (!r) return;
  const n = +r.dataset.run, ply = r.dataset.ply ? +r.dataset.ply : state.here;
  submit(n <= 3 ? PROMPTS[n]('caballo') : PROMPTS[n](ply), {intent:n, ply, piece:n === 1 ? 'caballo' : undefined});
});
async function simulate(key, thinking, build, done, focus) {
  const requestId = window.crypto.randomUUID();
  window.IHCEvaluation?.record('consulta_enviada', {id_solicitud:requestId, consulta:key.k, ply:key.ply ?? 89});
  state.busy = true;
  input.value = '';
  for (const [i, m] of thinking.entries()) { showStatus(`${m} <span class="st-step">${i + 1} de ${thinking.length}</span>`, {spinner:true}); await wait(reduced ? 80 : 600); }
  build(false);
  state.log.push(key);
  save();
  $('empty').hidden = true;
  renderPrompts(); buildIndex(); updateFrames(); refresh();
  focusTarget(focus);
  window.IHCEvaluation?.record('respuesta_visible', {id_solicitud:requestId, consulta:key.k, ply:key.ply ?? 89});
  showStatus(done);
  state.busy = false;
  relayout();
}
async function submit(text, {piece, intent, ply} = {}) {
  if (state.busy) return;
  hideAc(); input.removeAttribute('aria-invalid'); $('toast').hidden = true;
  const d = intent ? {intent, ply, piece:LOSSES.find(l => SYN[l.key].test(norm(text)))} : detect(text);
  const n = d.intent;
  if (n >= 4) return submitOthers(text, n, d.ply);
  if (n === 1) {
    if (d.piece && !d.piece.lost) {
      return showStatus(`Revisé la partida. ${d.piece.msg} La pieza que perdiste sin compensación fue el <b>caballo</b> (45…Cxc7).`,
        {persist:true, warn:true, actions:' <button type="button" class="tag move" data-run="1">Analizar el caballo</button>'});
    }
    if (!d.piece) { input.value = text.replace(/\s*$/, ' '); input.focus(); showAc(); return showStatus('¿Qué pieza perdiste? Te sugiero las de tu partida en el cuadro de consulta.', {warn:true}); }
    state.piece = piece || d.piece.key;
  }
  if (!n) input.setAttribute('aria-invalid', 'true');
  if (!n) return showStatus('No reconocí tu consulta. Puedo decirte qué perdiste, en qué te equivocaste y qué alternativas tenías. Prueba con una consulta sugerida.', {warn:true});
  state.flow = 'knight';
  if (state.step >= n) { focusTarget(FOCUS[n]); return showStatus('Esa respuesta ya está en el lienzo; te llevé a ella.'); }
  if (n > state.step + 1) {
    const need = state.step + 1;
    renderPrompts();
    return showStatus(need === 1 ? 'Primero cuéntame qué pieza perdiste para ubicar el desenlace.' : 'Antes de buscar alternativas revisemos en qué te equivocaste.',
      {persist:true, warn:true, actions:` <button type="button" class="tag move" data-run="${need}">Hacer la consulta ${need}</button>`});
  }
  state.queries[n] = text;
  await simulate({k:n}, THINK[n], inst => { BUILD[n](inst); state.step = n; }, DONE[n], FOCUS[n]);
}
async function submitOthers(text, n, ply) {
  ply = ply || state.here;
  if (n === 4) {
    if (state.listed) { focusTarget('frame:olist'); return showStatus('Esa respuesta ya está en el lienzo; te llevé a ella.'); }
    state.queries[4] = text;
    return simulate({k:4}, THINK[4], inst => { buildOthersList(inst); state.listed = true; }, DONE[4], 'frame:olist');
  }
  if (!state.listed) return showStatus('Primero busquemos qué otros errores cometiste.', {persist:true, warn:true, actions:' <button type="button" class="tag move" data-run="4">¿Qué otros errores cometí?</button>'});
  setHere(ply);
  if (ply === 89) {  // «aquí» es el caballo: ya tiene su propio flujo (consultas 2 y 3)
    const k = n === 5 ? 2 : 3;
    return submit(PROMPTS[k](), {intent:k});
  }
  const short = OTHER[ply].short;
  if (n === 5) {
    if (state.explained.includes(ply)) { focusTarget('x' + ply); return showStatus(`La explicación de ${short} ya está en el lienzo; te llevé a ella.`); }
    state.queries[`5:${ply}`] = text;
    return simulate({k:5, ply}, THINK[5](ply), inst => { buildExplain(ply, inst); state.explained.push(ply); }, DONE[5](ply), 'frame:ox' + ply);
  }
  if (!state.explained.includes(ply)) return showStatus(`Antes de buscar alternativas veamos qué pasó en ${short}.`, {persist:true, warn:true, actions:` <button type="button" class="tag move" data-run="5" data-ply="${ply}">Explícame ${short}</button>`});
  if (state.alts.includes(ply)) { focusTarget('a1_' + ply); return showStatus(`Las alternativas a ${short} ya están en el lienzo; te llevé a ellas.`); }
  state.queries[`6:${ply}`] = text;
  return simulate({k:6, ply}, THINK[6](ply), inst => { buildOtherAlts(ply, inst); state.alts.push(ply); }, DONE[6](ply), 'frame:oa' + ply);
}
const REPLAY = {1:() => { BUILD[1](true); state.step = 1; }, 2:() => { BUILD[2](true); state.step = 2; }, 3:() => { BUILD[3](true); state.step = 3; },
  4:() => { buildOthersList(true); state.listed = true; }, 5:ply => { buildExplain(ply, true); state.explained.push(ply); }, 6:ply => { buildOtherAlts(ply, true); state.alts.push(ply); }};

/* ---------- Lista de jugadas (exploración libre) ---------- */
function buildMoves() {
  // Solo tablero y lista: sin evaluación del motor ni marcas de error (eso lo aporta el usuario en sus consultas).
  const host = document.querySelector('.drawer-board');
  let rows = '';
  for (let n = 1; n <= Math.ceil((P.length - 1) / 2); n++) {
    const cell = (ply, side) => P[ply] ? `<button type="button" class="mv ${side}" data-ply="${ply}" aria-label="${plyLabel(ply)}">${P[ply].san}</button>` : '<span></span>';
    rows += `<li><span class="n">${n}.</span>${cell(2 * n - 1, 'w')}${cell(2 * n, 'b')}</li>`;
  }
  $('moveTable').innerHTML = rows;
  const ex = {idx:0, max:P.length - 1};
  ex.render = () => {
    host.innerHTML = boardHTML(P[ex.idx], {size:330, fixed:true, arrows:ex.idx ? [[P[ex.idx].uci, 'move']] : []});
    document.querySelectorAll('#moveTable .mv').forEach(b => { const on = +b.dataset.ply === ex.idx; b.classList.toggle('cur', on); b.setAttribute('aria-current', String(on)); });
    const cur = document.querySelector(`#moveTable .mv[data-ply="${ex.idx}"]`); if (cur) cur.scrollIntoView({block:'nearest'});
  };
  ex.go = i => { ex.idx = Math.max(0, Math.min(ex.max, i)); ex.render(); };
  ex.act = a => ex.go(a === 'first' ? 0 : a === 'last' ? ex.max : ex.idx + (a === 'next' ? 1 : -1));
  navs.set('explorer', ex);
  ex.render();
  $('moveTable').addEventListener('click', e => { const b = e.target.closest('[data-ply]'); if (b) ex.go(+b.dataset.ply); });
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
function openHelp() { $('helpModal').hidden = false; $('helpClose').focus(); }
function closeHelp() { $('helpModal').hidden = true; }
$('helpBtn').onclick = openHelp; $('helpClose').onclick = closeHelp;
$('helpModal').addEventListener('click', e => { if (e.target === $('helpModal')) closeHelp(); });

/* ---------- Varios ---------- */
let toastTimer = 0;
function toast(msg, action = null) {
  const t = $('toast'); t.textContent = msg; t.hidden = false;
  if (action) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = action.label;
    b.onclick = () => { t.hidden = true; action.run(); }; t.append(b);
  }
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, action ? 12000 : 7000);
}
const snapshotState = () => ({v:2, piece:state.piece, queries:state.queries, here:state.here, flow:state.flow, log:state.log});
function save() { try { localStorage.setItem(STORE, JSON.stringify(snapshotState())); } catch {} }
function clearCanvas() {
  nodes.forEach(n => n.el.remove()); frames.forEach(f => f.el.remove());
  nodes.clear(); frames.clear(); edges = [];
  [...navs.keys()].forEach(k => { if (k !== 'explorer') navs.delete(k); });
  Object.assign(state, {step:0, queries:{}, selected:null, lastNav:null, listed:false, explained:[], alts:[], here:31, flow:'knight', log:[]});
  indexGroup = undefined;
  $('empty').hidden = false; $('aiStatus').hidden = true;
  renderPrompts(); buildIndex(); refresh();
  Object.assign(view, {x:40, y:40, k:1}); applyView();
}
function resetSimulation() {
  if (state.busy) return false;
  cancelAnimationFrame(anim);
  closeMoves(); closeHelp(); window.LienzoDisplay.close(); closeSlotMenu(); hideAc(); $('toast').hidden = true;
  input.value = ''; state.piece = 'caballo'; navs.get('explorer').go(0);
  clearCanvas(); localStorage.removeItem(STORE);
  return true;
}
// Reiniciar lienzo (con confirmación): Mayús+Supr, igual que en el análisis anterior. Ctrl+Alt+R sigue valiendo donde
// ningún programa la reserve (NVIDIA Overlay lo hace y la tecla no llega al navegador).
document.addEventListener('keydown', e => {
  const shiftDel = e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey && e.code === 'Delete';
  const ctrlAltR = e.ctrlKey && e.altKey && !e.shiftKey && !e.metaKey && e.code === 'KeyR';
  if (!shiftDel && !ctrlAltR) return;
  if (shiftDel && e.target.matches?.('input,textarea') && e.target.value) return;  // ahí es «cortar»
  e.preventDefault();
  if (e.repeat) return;
  if ($('resetDialog').open) return;
  if (state.busy) return toast('Espera a que termine la respuesta para reiniciar.');
  if (!state.log.length) { resetSimulation(); return toast('El lienzo ya está vacío.'); }
  $('resetDialog').showModal();
});
$('resetCancel').onclick = () => $('resetDialog').close();
$('resetConfirm').onclick = () => {
  $('resetDialog').close();
  const before = JSON.stringify(snapshotState());
  if (!resetSimulation()) return;
  window.IHCEvaluation?.record('simulacion_reiniciada', {});
  toast('Lienzo reiniciado.', {label:'Deshacer', run:() => { resetSimulation(); restore(JSON.parse(before)); save(); window.IHCEvaluation?.record('reinicio_deshecho', {}); }});
};
// Vuelve a colocar todos los nodos en su sitio original y conserva jugada, selección y nodos contraídos.
// Devuelve cómo estaban antes.
function rebuild() {
  cancelAnimationFrame(anim);
  const old = [...nodes.values()].map(n => ({id:n.id, moved:n.el.dataset.moved, ...rectOf(n.el), collapsed:n.el.classList.contains('collapsed'), idx:navs.get(n.id)?.idx}));
  const saved = JSON.parse(JSON.stringify(snapshotState())), {selected, lastNav} = state, group = indexGroup, status = $('aiStatus').hidden;
  clearCanvas(); restore(saved);
  old.forEach(o => {
    if (o.collapsed) nodes.get(o.id).el.querySelector('[data-act=collapse]').click();
    if (o.idx != null) navs.get(o.id).go(o.idx);
  });
  select(selected); state.lastNav = lastNav; selectIndexGroup(group); $('aiStatus').hidden = status;
  return old;
}
function placeAt(o, ratio = 1) {
  const el = nodes.get(o.id)?.el; if (!el) return;
  if (o.moved) el.dataset.moved = '1';
  el.style.left = o.x * ratio + 'px'; el.style.top = o.y + 'px';
}
// Ordenar: deshace los movimientos a mano y muestra todo el lienzo.
function tidy() {
  if (state.busy) return toast('Espera a que termine la respuesta para ordenar.');
  if (!state.log.length) return toast('Todavía no hay nodos que ordenar.');
  const before = {...view}, g = grow(), old = rebuild();
  if (old.every(o => { const r = rectOf(nodes.get(o.id).el); return Math.abs(r.x - o.x) < 2 && Math.abs(r.y - o.y) < 2; })) {
    Object.assign(view, before); applyView();
    return toast('Los nodos ya están ordenados.');
  }
  fitAll(false); refresh();
  window.IHCEvaluation?.record('lienzo_ordenado', {});
  toast('Nodos ordenados.', {label:'Deshacer', run:() => {
    if (state.busy) return toast('Espera a que termine la respuesta para deshacer.');
    cancelAnimationFrame(anim);
    old.forEach(o => placeAt(o, grow() / g));
    Object.assign(view, before); updateFrames(); applyView(); refresh();
    window.IHCEvaluation?.record('orden_deshecho', {});
  }});
}
$('tidyBtn').onclick = tidy;
// Al cambiar «Texto grande» se rehacen los nodos sin perder lo que se estaba mirando ni lo movido a mano.
let laidOut = grow();
function relayout() {
  const g = grow();
  if (g === laidOut || state.busy) return;  // con una respuesta en curso se rehace al terminar
  const ratio = g / laidOut;
  laidOut = g;
  if (!state.log.length) return;
  const cx = viewport.clientWidth / 2, cy = viewport.clientHeight / 2, {x, y, k} = view;
  const old = rebuild(), far = r => Math.hypot((r.x + r.w / 2) * k + x - cx, (r.y + r.h / 2) * k + y - cy);
  old.filter(o => o.moved).forEach(o => placeAt(o, ratio));
  const near = old.reduce((a, b) => far(b) < far(a) ? b : a).id;
  const r = rectOf(nodes.get(near).el), zoom = g > 1 ? Math.max(k, .85) : k;
  Object.assign(view, {k:zoom, x:cx - (r.x + r.w / 2) * zoom, y:cy - (r.y + r.h / 2) * zoom});
  updateFrames(); applyView();
}
function restore(saved) {
  state.piece = saved.piece || 'caballo'; state.queries = saved.queries || {};
  const log = saved.log || Array.from({length:saved.step || 0}, (_, i) => ({k:i + 1}));  // formato anterior
  log.forEach(e => { REPLAY[e.k](e.ply); updateFrames(); state.log.push(e); });
  if (saved.here) state.here = saved.here; if (saved.flow) state.flow = saved.flow;
  if (state.log.length) $('empty').hidden = true;
  renderPrompts(); buildIndex(); updateFrames(); renderEdges(); applyView(); renderMinimap();
  if (state.log.length) fitAll(false);
}

/* ---------- Inicio ---------- */
window.IAjedrezLienzo = {
  ready: () => !state.busy,
  reset() { if (!resetSimulation()) throw Error('Espera a que termine la respuesta.'); },
};
window.IAjedrezViewState = () => ({interface:'lienzo', view:{...view}, selected:state.selected, step:state.step, here:state.here, flow:state.flow});
$('gameChip').textContent = `${D.white} (${D.whiteElo}) vs ${D.black} (${D.blackElo}) · ${D.result} · analizas blancas`;
buildMoves();
let savedState = null;
try { savedState = JSON.parse(localStorage.getItem(STORE) || 'null'); } catch (err) { console.warn('No se pudo leer el lienzo guardado', err); }
try { restore(savedState || {}); }
catch (err) { console.warn('No se pudo restaurar el lienzo', err); clearCanvas(); }
// Cambiar el tamaño del texto o el contraste altera las medidas del pie y de los nodos.
addEventListener('lienzo:display', () => { relayout(); syncFooter(); refresh(); });
})();
