"""Short, position-grounded teaching text; no invented tactical diagnoses."""
import chess
import review
import re
import unicodedata

PIECES = {chess.PAWN:'peón', chess.KNIGHT:'caballo', chess.BISHOP:'alfil', chess.ROOK:'torre', chess.QUEEN:'dama', chess.KING:'rey'}

def move_fact(board, uci):
    move = chess.Move.from_uci(uci)
    if move not in board.legal_moves:
        raise ValueError('La variante no es legal en la posición consultada.')
    piece = board.piece_at(move.from_square)
    san = review.spanish(board.san(move))
    origin, target = chess.square_name(move.from_square), chess.square_name(move.to_square)
    if board.is_castling(move):
        detail = 'mueve el rey y la torre mediante el enroque'
    elif board.is_capture(move):
        captured = board.piece_at(move.to_square)
        victim = 'un peón al paso' if board.is_en_passant(move) else f'{"la" if captured.piece_type in (chess.QUEEN,chess.ROOK) else "el"} {PIECES[captured.piece_type]} de {target}'
        detail = f'captura {victim} con tu {PIECES[piece.piece_type]}'
    elif piece.piece_type == chess.PAWN and target in ('d4','e4','d5','e5'):
        detail = f'ocupa {target} con un peón y disputa el centro'
    else:
        detail = f'lleva tu {PIECES[piece.piece_type]} de {origin} a {target}'
    after = board.copy(); after.push(move)
    if after.is_check():
        detail += ' y da jaque al rey rival'
    return dict(san=san, detail=detail, origin=origin, target=target, piece=PIECES[piece.piece_type])

def explain(game, row):
    board = review.board_for(game['moves'][:row['ply']-1])
    actual = move_fact(board, row['move'])
    best_uci = row['best']['pv'][0] if row['best']['pv'] else row['move']
    best = move_fact(board, best_uci)
    same = best_uci == row['move']
    idea = f'{actual["san"]} {actual["detail"]}. '
    after = board.copy(); after.push_uci(row['move'])
    reply = None
    if len(row['played']['pv']) > 1:
        reply = move_fact(after, row['played']['pv'][1])
        # "tu" in move_fact is relative to the mover, not to the participant.
        reply['detail'] = reply['detail'].replace('tu ', 'su ').replace('rey rival','rey de quien hizo la jugada consultada')
    if same:
        idea += 'Coincide con la primera candidata del motor; este análisis no señala una alternativa superior.'
    elif reply:
        idea += f'La respuesta calculada del rival es {reply["san"]}: {reply["detail"]}. Compara ese recurso con lo que permite la alternativa.'
    else:
        idea += 'La comparación disponible favorece otra posición, pero no permite atribuir la diferencia a una táctica concreta.'
    alternative = ('No hay una alternativa distinta mejor puntuada en esta búsqueda.' if same else
                   f'{best["san"]} {best["detail"]}. Es la candidata preferida en la comparación desde esta misma posición; recorre su línea para comprobar la respuesta del rival.')
    evaluation = f'Dato del motor, desde blancas: {review.score_text(row["played"])} con {actual["san"]}; {review.score_text(row["best"])} con {best["san"]}.'
    return dict(idea=idea, alternative=alternative, evaluation=evaluation, classification=row['kind'],
                actual=actual, best=best, reply=reply, same=same,
                limits='El motor compara algunas continuaciones; puede haber otras buenas opciones. No todas las respuestas mostradas son obligatorias.')

def tokens(text):
    return re.findall(r'\w+', ''.join(c for c in unicodedata.normalize('NFD',text.lower()) if not unicodedata.combining(c)))

def repeats(text, shown):
    a=tokens(text)
    for previous in shown:
        b=tokens(previous)
        if len(a)>=5 and (' '.join(a) in ' '.join(b) or ' '.join(b) in ' '.join(a) and len(b)>=5):
            return True
        grams={tuple(b[i:i+7]) for i in range(max(0,len(b)-6))}
        if any(tuple(a[i:i+7]) in grams for i in range(max(0,len(a)-6))):
            return True
    return False

def followup(game, row, question, ancestors):
    board=review.board_for(game['moves'][:row['ply']-1]);actual=chess.Move.from_uci(row['move'])
    after=board.copy();after.push(actual);piece=PIECES[board.piece_at(actual.from_square).piece_type];square=chess.square_name(actual.to_square)
    attackers=after.attackers(after.turn,actual.to_square)
    where=', '.join(chess.square_name(s) for s in sorted(attackers))
    safety=(f'Comprueba la seguridad de la pieza: el {piece} situado en {square} recibe ataques desde {where}. Cuenta sus defensores antes de decidir si puede permanecer allí.' if attackers else
            f'El {piece} de {square} no recibe un ataque directo en la posición inmediata. Para explicar el resultado hay que comparar las respuestas y no suponer que la pieza se pierde en ese mismo momento.')
    candidates=[('Seguridad de la pieza',safety)]
    best=row['best']['pv']
    if len(best)>=3:
        replay=board.copy();first=[]
        for uci in best[:2]:
            first.append(review.spanish(replay.san(chess.Move.from_uci(uci))));replay.push_uci(uci)
        next_move=move_fact(replay,best[2])
        candidates.insert(0,('Un paso más en el plan',f'En la variante de ejemplo, tras {" y ".join(first)}, el siguiente paso de tu bando es {next_move["san"]}: {next_move["detail"]}. Prueba esa secuencia en el tablero; describe esta línea, no un plan obligatorio.'))
    captures=[review.spanish(after.san(m)) for m in after.legal_moves if after.is_capture(m)]
    if captures:
        candidates.append(('Recursos que puede explorar el rival',f'En la posición que dejas, el rival dispone de estas capturas legales: {", ".join(captures[:4])}. Ser legales no las convierte automáticamente en buenas: antes de hacer una jugada tranquila, comprueba qué cambiaría con cada captura.'))
    alternative=row['best']['pv'][0] if row['best']['pv'] else row['move']
    candidate_board=board.copy();candidate_board.push_uci(alternative)
    actual_check=after.is_check();alternative_check=candidate_board.is_check()
    if actual_check!=alternative_check:
        candidates.append(('Iniciativa y respuesta del rival',f'Hay una diferencia concreta de iniciativa: {review.spanish(board.san(chess.Move.from_uci(alternative if alternative_check else row["move"])))} da jaque y exige resolverlo; la otra opción deja al rival elegir una respuesta sin esa obligación.'))
    if re.search(r'rival|amenaza|captur',question,re.I):
        candidates.sort(key=lambda c:0 if 'rival' in c[0] else 1)
    shown=list(ancestors);sections=[]
    for title,text in candidates:
        if not repeats(text,shown):
            sections.append(dict(id='new-'+str(len(sections)),kind='consequences',title=title,paragraphs=[text]));shown.append(text)
            break
    return dict(question=question,target_ply=row['ply'],supported=True,sections=sections,
                paragraphs=[p for s in sections for p in s['paragraphs']],novelty_checked=True,
                followups=[] if sections else ['¿Qué casillas conviene vigilar?','¿Cómo puedo comprobar esta variante en el tablero?'],
                source='Detalle adicional basado en movimientos legales y la variante guardada; no repite el texto aportado como contexto.')
