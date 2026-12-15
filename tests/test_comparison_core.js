const test=require('node:test'),assert=require('node:assert/strict'),C=require('../static/comparison-core.js');

const START={a1:'R',b1:'N',c1:'B',d1:'Q',e1:'K',f1:'B',g1:'N',h1:'R',a8:'r',b8:'n',c8:'b',d8:'q',e8:'k',f8:'b',g8:'n',h8:'r'};
for(const f of 'abcdefgh'){START[f+'2']='P';START[f+'7']='p';}
// Fila del análisis con el mismo formato que data/history: played.pv empieza con la jugada del usuario.
const ROW={ply:1,best:{pv:['d2d4','d7d5','c2c4','e7e6','g1f3'],san:['d4','d5','c4','e6','Nf3'],cp_white:30},played:{pv:['f2f3','e7e5','g2g4','d8h4'],san:['f3','e5','g4','Qh4#'],cp_white:-2000}};
const GAME=['f2f3','e7e6','g2g4','d8h4'];

test('sincronía: los dos tableros usan el mismo paso global y el máximo es de 4 jugadas',()=>{
 const L=C.lines(ROW,GAME);
 assert.equal(L.best.length,4);assert.equal(C.maxStep(L.played,L.best),4);
 for(let step=0;step<=4;step++){const a=C.view(L.played,step),b=C.view(L.best,step);assert.equal(a.index,step);assert.equal(b.index,step);assert.equal(a.ended||b.ended,false);}
 assert.equal(C.clampStep(9,L.played,L.best),4);assert.equal(C.clampStep(-3,L.played,L.best),0);
});

test('línea corta: el tablero se queda en su última posición con «fin de la línea»',()=>{
 const short=['f2f3','e7e5'],long=ROW.best.pv.slice(0,4);
 assert.equal(C.maxStep(short,long),4);
 const v=C.view(short,3);assert.deepEqual([v.index,v.ended,v.length],[2,true,2]);
 assert.equal(C.view(short,2).ended,false);
 const positions=C.buildLine(START,short);assert.equal(positions.length,3);assert.equal(positions[v.index].pieces.e5,'p');
});

test('interruptor: el tablero izquierdo sigue la partida o la respuesta del motor y se avisa si difieren',()=>{
 const real=C.lines(ROW,GAME),engine=C.lines(ROW,GAME,{rivalBest:true});
 assert.deepEqual(real.played,GAME);assert.deepEqual(engine.played,ROW.played.pv);
 assert.deepEqual(real.best,engine.best);
 assert.equal(real.differs,true);assert.equal(real.realReply,'e7e6');assert.equal(real.engineReply,'e7e5');
 assert.equal(C.lines(ROW,['f2f3','e7e5']).differs,false);
});

test('reproducción local: enroque, captura al paso y coronación',()=>{
 let p=C.applyMove({e1:'K',h1:'R',e8:'k'},'e1g1').pieces;assert.deepEqual([p.g1,p.f1,p.h1,p.e1],['K','R',undefined,undefined]);
 const ep=C.applyMove({e5:'P',d5:'p',e1:'K',e8:'k'},'e5d6');assert.equal(ep.pieces.d5,undefined);assert.equal(ep.captured,'p');
 assert.equal(C.applyMove({b7:'P',e1:'K',e8:'k'},'b7b8q').pieces.b8,'Q');
 assert.equal(C.applyMove({b2:'p',e1:'K',e8:'k'},'b2b1n').pieces.b1,'n');
});

test('material: un número por tablero, relativo a la posición antes de la jugada',()=>{
 const line=C.buildLine(START,['e2e4','d7d5','e4d5']);
 assert.equal(C.signed(C.materialDelta(START,line[3].pieces,'w')),'+1');
 assert.equal(C.signed(C.materialDelta(START,line[3].pieces,'b')),'−1');
 assert.equal(C.signed(C.materialDelta(START,line[1].pieces,'w')),'0');
});

test('frases: máximo 25 palabras, efecto en vez de notación y versión más simple',()=>{
 const line=C.buildLine(START,['e2e4','d7d5','e4d5','d8d5']);
 for(let i=1;i<line.length;i++)for(const simple of [false,true]){
  const s=C.sentence(line[i-1].pieces,line[i],'w',{simple,previous:i>1?line[i-1]:null});
  assert.ok(C.words(s)<=25,s);assert.ok(!C.hasNotationChain(s),s);
  assert.doesNotMatch(s,/suprime|la búsqueda|líneas guardadas|\b[KQRBNDTAC]?[a-h]x?[a-h]?[1-8]\b.*\b[KQRBNDTAC]?[a-h]x?[1-8]\b/,s);
 }
 assert.equal(C.sentence(line[2].pieces,line[3],'w'),'Capturas un peón rival y ganas material.');
 // …Dxd5 recupera el peón y además la dama deja de defender el alfil de c8.
 assert.equal(C.sentence(line[3].pieces,line[4],'w',{previous:line[3]}),'El rival recupera material al capturar tu peón y el alfil rival queda sin protección.');
 assert.equal(C.sentence(line[3].pieces,line[4],'w',{simple:true,previous:line[3]}),'El rival recupera material.');
 // Una torre que se queda atacada y sin defensa se nombra con su género.
 const before={a1:'R',e1:'K',e8:'k',h5:'r'},hang=C.applyMove(before,'a1a5');
 assert.match(C.sentence(before,hang,'w'),/^Tu torre queda atacada y sin defensa/);
});

test('recorte del panel: sin notación en cadena, 2 frases en «Qué cambia» y evaluación plegada',()=>{
 const c=C.trimSection({kind:'consequences',paragraphs:['Primera idea. En la línea e4 Txc3 Dxc3 dxe4, el peón ataca. Segunda idea. Tercera idea.']});
 assert.deepEqual(c.paragraphs,['Primera idea. Segunda idea.']);assert.equal(c.folded,false);
 assert.equal(C.trimSection({kind:'evaluation',paragraphs:['−4,55 tras 16. e4.']}).folded,true);
 assert.equal(C.hasNotationChain('Variante citada: 20. Dxd2 Dxf3 21. gxf3 exd2'),true);
 assert.equal(C.hasNotationChain('Txc3 suprime el caballo de c3'),false);
});
