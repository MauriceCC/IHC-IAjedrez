"""Short, position-grounded teaching text; no invented tactical diagnoses."""
import chess
import review

PIECES = {chess.PAWN:'peón', chess.KNIGHT:'caballo', chess.BISHOP:'alfil', chess.ROOK:'torre', chess.QUEEN:'dama', chess.KING:'rey'}

def move_fact(board, uci):
    move = chess.Move.from_uci(uci)
    if move not in board.legal_moves:
        raise ValueError('La variante no es legal en la posición consultada.')
    piece = board.piece_at(move.from_square)
    san = review.spanish(board.san(move))
    origin, target = chess.square_name(move.from_square), chess.square_name(move.to_square)
    if board.is_castling(move):
        detail = 'pone el rey a resguardo mediante el enroque y conecta la torre con el juego'
    elif board.is_capture(move):
        captured = board.piece_at(move.to_square)
        detail = f'captura {"un peón al paso" if board.is_en_passant(move) else "la pieza de " + target} con tu {PIECES[piece.piece_type]}'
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
