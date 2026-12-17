'use strict';
// Uses the approved layout; original statements are never engine verdicts.
const InterviewUI={
 headers(){
  const h=game.headers;
  document.querySelectorAll('.player-name').forEach((el,i)=>el.textContent=h[i===0?'Black':'White']+(userConfirmed&&(i===0?'b':'w')===userColor?' · Tú':''));
  document.querySelectorAll('.player-meta').forEach((el,i)=>el.textContent='· '+h[i===0?'BlackElo':'WhiteElo']);
  document.querySelector('.board-info > .subtle').textContent=h.Date.replaceAll('.','/');
  document.querySelector('.tree-panel .panel-header .subtle').textContent=(isGemini?'10 min':isInterview?'3+0':'5 min')+' · '+h.Result;
 },
 cards(){return `<div class="demo-intro"><strong>Tu conversación, paso a paso</strong><small>Elige una duda y contrástala</small></div><div class="demo-grid">${[
  ['16.e4','¿Activo el alfil de b7 con 16.e4?','Apertura → ruptura central'],
  ['21.Te2','En 21.Te2 quería activar mi torre. ¿Fue correcto?','Tu intención y el reloj'],
  ['29.Rf1','¿29.Rf1 permite Dh1+ y ganar h3?','Amenaza y mejor defensa'],
  ['45.Cc7','¿Qué alternativas tenía en 45.Cc7?','Final y seguridad de piezas']
 ].map(([move,q,caption])=>`<button class="demo-card" data-question="${esc(q)}"><span class="task-no">${esc(move)}</span><strong>${esc(caption)}</strong><small>${esc(q)}</small></button>`).join('')}</div>`;},
 topic(ply){const t=report?.topics?.[ply];if(!t)return '';return `<div class="lesson-prompt"><strong>${esc(t.title)}</strong><p><b>ChatGPT antes:</b> ${esc(t.original)}</p><p><b>Tu observación:</b> ${esc(t.user)}</p><p><b>Revisión didáctica:</b> ${esc(t.explanation)}</p>${button('Contrastar esta conversación',`data-question="Revisar ${esc(label(ply))}"`)}</div>`;},
 loading(){
  const intro=`<div class="lesson-hero"><span class="eyebrow">Timmy-t (1578) — Kuanynsh (1594) · 1 nov. 2026</span><h3>De tu conversación al tablero</h3><p>Tu partida blitz 3+0, vista desde blancas. Revisa los comentarios de ChatGPT, tus objeciones y las variantes calculadas por Stockfish.</p></div>`;
  const switcher=`<p class="table-foot"><a href="/anterior?game=mauricio">Abrir el estudio anterior: Mauricio0120</a></p>`;
  return intro+`<p class="lesson-prompt">Partida completa: 54 jugadas. La conversación original no usó motor. Pulsa Analizar para calcular las 54 decisiones de blancas y contrastar tus dudas; la primera revisión puede tardar unos minutos.</p>${button('Analizar mi partida','data-task="summary"')}${this.cards()}${switcher}`;
 },
 references(){return contextBar()+`<div class="view-intro"><h3>Qué dijo cada fuente</h3></div><p class="lesson-prompt">La conversación se conserva como síntesis atribuida. Stockfish calcula jugadas y variantes; no valida automáticamente toda una explicación en lenguaje natural.</p>${[31,41,57,89].map(ply=>this.topic(ply)).join('')}<div class="resource-row"><a class="link-resource" href="/static/partida-entrevista.pgn" download>Partida completa con relojes (PGN)</a></div><div class="resource-row"><a class="link-resource" href="/static/conversacion-entrevista.md" target="_blank" rel="noopener">Síntesis de la conversación y correcciones</a></div><div class="resource-row"><a class="link-resource" href="https://stockfishchess.org/" target="_blank" rel="noopener">Stockfish · proyecto oficial</a></div>${report?evidenceNote():''}`;}
};
