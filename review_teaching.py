"""Short, position-grounded teaching text; no invented tactical diagnoses."""
import chess
import review
import re
import unicodedata
import chess_evidence as evidence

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
    board=review.board_for(game['moves'][:row['ply']-1]);owner=board.turn
    actual=move_fact(board,row['move']);best_uci=row['best']['pv'][0] if row['best']['pv'] else row['move'];best=move_fact(board,best_uci)
    same=best_uci==row['move'];after=board.copy();after.push_uci(row['move']);candidate=board.copy();candidate.push_uci(best_uci)
    played=evidence.line_evidence(board,row['played']['pv']);alternative_line=evidence.line_evidence(board,row['best']['pv'])
    changes=evidence.position_changes(board,after,owner);removal=evidence.defender_removal(after,played)
    reply=move_fact(after,row['played']['pv'][1]) if len(row['played']['pv'])>1 else None
    def targets(items): return ' y '.join(evidence.describe(p) for p in items[:2])
    best_defences=[evidence.piece(candidate,s) for s in candidate.attacks(chess.Move.from_uci(best_uci).to_square) if candidate.piece_at(s) and candidate.piece_at(s).color==owner and candidate.piece_at(s).piece_type!=chess.KING]
    old_attacks=board.attacks(chess.Move.from_uci(best_uci).from_square)
    gained_defences=[p for p in best_defences if chess.parse_square(p['square']) not in old_attacks]
    if same:
        idea=f'{actual["san"]} no se considera un error en esta comparación: coincide con la primera candidata del motor.'
        if gained_defences: idea+=f' Su efecto útil es proteger {targets(gained_defences)}; por eso no se trata solo de una maniobra sin objetivo.'
        alternative='No hay una alternativa distinta mejor puntuada en esta búsqueda; atribuirle una pérdida táctica a esta jugada contradiría la evidencia disponible.'
    elif removal:
        idea=f'La ruptura permite eliminar un defensor: {removal["removal_san"]} suprime {evidence.describe(removal["defender"])}, que podía responder {removal["recapture_san"]} a …{removal["fork_san"]}. '
        idea+=f'En la línea {" ".join(removal["line_prefix"])}, el peón crea un ataque doble contra {targets(removal["fork_targets"])}; sin ese defensor, no existe la misma recaptura para resolverlo.'
        hypothetical=candidate.copy();fork_uci=next(e['uci'] for e in played['events'] if e['san']==removal['fork_san'])
        alternative=(f'{best["san"]} evita ofrecer esa misma ruptura: …{removal["fork_san"]} no es una captura legal inmediata en su posición y el defensor no se entrega mediante la misma secuencia.' if chess.Move.from_uci(fork_uci) not in hypothetical.legal_moves else f'{best["san"]} conserva una posición distinta para afrontar el ataque doble; la secuencia que elimina al defensor no puede trasladarse sin más a esta variante.')
    elif len(played['events'])>1 and len(played['events'][1]['fork_targets'])>=2:
        event=played['events'][1];idea=f'{event["san"]} crea un ataque doble contra {targets(event["fork_targets"])}. La jugada real obliga a atender dos amenazas a la vez, no solo una captura aislada.'
        alternative=f'{best["san"]} cambia esa exposición: el mismo ataque doble no está demostrado en la continuación alternativa, que tiene su propia respuesta del rival.'
    elif changes['newly_attacked_undefended']:
        exposed=changes['newly_attacked_undefended'];idea=f'Queda expuesto {evidence.describe(exposed[0])}, atacado y sin defensor en el mapa de la posición. Esa desprotección permite al rival buscar una captura sin una recaptura directa.'
        alternative=f'{best["san"]} evita esa misma desprotección inmediata.' if not evidence.position_changes(board,candidate,owner)['newly_attacked_undefended'] else f'{best["san"]} reduce el coste en la continuación calculada, aunque no elimina todas las amenazas.'
    else:
        # A concrete control difference is evidence, not a made-up unique cause.
        move=chess.Move.from_uci(best_uci);controlled=candidate.attacks(move.to_square);central=(controlled&~board.attacks(move.from_square))&chess.SquareSet([chess.D4,chess.E4,chess.D5,chess.E5])
        if central:
            squares=', '.join(chess.square_name(s) for s in central)
            idea=f'Una diferencia verificable está en la presión sobre el centro: la alternativa disputa {squares}, mientras que la jugada real no activa esa misma presión con la pieza candidata. Es una diferencia de posición comprobable; la búsqueda guardada no demuestra por sí sola una pérdida forzada de material.'
            alternative=f'{best["san"]} añade esa presión sobre el centro y obliga al rival a tenerla en cuenta; la línea real y la alternativa no plantean los mismos problemas al oponente.'
        elif len(played['events'])>1 and played['events'][1]['captured']:
            victim=played['events'][1]['captured'];idea=f'El recurso {played["events"][1]["san"]} permite al rival capturar {evidence.describe(victim)}. El coste de esa amenaza se comprueba en el balance de la línea, no se deduce solo de la puntuación.'
            alternative=f'{best["san"]} ofrece otra continuación frente a esa amenaza; los balances de ambas líneas se muestran por separado, sin atribuir una ganancia material que no esté demostrada.'
        else:
            idea='La comparación detecta una desventaja de posición, pero los datos guardados no bastan para atribuirla con rigor a una pieza perdida o a una debilidad concreta. No hay una causa táctica única demostrada que deba inventarse.'
            alternative=f'{best["san"]} es la opción mejor puntuada disponible; falta evidencia causal más profunda para afirmar qué debilidad concreta corrige.'
    sign=1 if owner else -1
    a=played['net_white_delta']*sign;b=alternative_line['net_white_delta']*sign
    def balance(value): return f'{value:+g} {"punto" if abs(value)==1 else "puntos"}' if value else '0 puntos'
    material_text=f'En los finales de las líneas guardadas, el cambio de balance material de tu bando es {balance(a)} con {actual["san"]} y {balance(b)} con {best["san"]}; no son evaluaciones en peones del motor ni ganancias forzadas.'
    if played['recaptures_at_cutoff'] or alternative_line['recaptures_at_cutoff']:
        material_text='Balance provisional: hay una recaptura legal al corte de al menos una línea; no es una pérdida consolidada. '+material_text
    evaluation=f'Dato del motor, desde blancas: {review.score_text(row["played"])} con {actual["san"]}; {review.score_text(row["best"])} con {best["san"]}.'
    actual_reply=None;reply_comparison=None
    if row['ply']<len(game['moves']):
        uci=game['moves'][row['ply']];event=evidence.line_evidence(after,[uci])['events'][0]
        effects=[]
        if event['captured']:effects.append('captura '+evidence.describe(event['captured']))
        if len(event['fork_targets'])>=2:effects.append('crea un ataque doble contra '+targets(event['fork_targets']))
        if event['check']:effects.append('obliga a responder a un jaque')
        effect=' y '.join(effects) if effects else 'no captura material ni da jaque de inmediato; no hay una ganancia material inmediata que atribuirle'
        actual_reply=dict(uci=uci,san=event['san'],effect=effect,captured=event['captured'],fork_targets=event['fork_targets'])
        differs=bool(reply and uci!=row['played']['pv'][1])
        if differs:
            reply_comparison=f'En la partida tu rival jugó {event["san"]}: {effect}. La respuesta preferida en esta búsqueda era {reply["san"]}, no la jugada de la partida.'
            if removal:
                reply_comparison+=f' Con la respuesta de la partida aún era legal {removal["recapture_san"]}.'
        else:
            reply_comparison=f'En la partida el rival también jugó {event["san"]}: {effect}.' if reply else f'En la partida el rival jugó {event["san"]}: {effect}.'
        actual_reply['differs_from_engine']=differs
    return dict(version=2,idea=idea,alternative=alternative,evaluation=evaluation,material_summary=material_text,classification=row['kind'],actual=actual,best=best,reply=reply,same=same,
                actual_reply=actual_reply,reply_comparison=reply_comparison,
                evidence=dict(played=played,alternative=alternative_line,changes=changes,defender_removal=removal,material_values=evidence.VALUES),
                limits='Las variantes son cortas y no prueban juego forzado. La evaluación usa la respuesta calculada, que puede diferir de la partida. El mapa de ataques es geométrico y puede incluir piezas clavadas; el balance de material no equivale a la evaluación del motor.')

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
    defenders=after.attackers(board.turn,actual.to_square)
    defence='el mapa registra defensores en '+', '.join(chess.square_name(s) for s in defenders) if defenders else 'el mapa no registra defensores'
    safety=(f'La seguridad de la pieza depende de las recapturas: el {piece} de {square} recibe ataques desde {where}, y {defence}. Los ataques registrados no prueban por sí solos una pérdida forzada: una clavada o una recaptura pueden cambiar el resultado.' if attackers else
            f'El {piece} de {square} no recibe un ataque directo en la posición inmediata. Por tanto, no está demostrado que se pierda por una captura inmediata; la diferencia debe buscarse en las consecuencias de la continuación calculada.')
    candidates=[('Seguridad de la pieza',safety)]
    if re.search(r'como sigue|despu[eé]s|continuaci[oó]n|partida',question,re.I) and row['ply']<len(game['moves']):
        actual_line=evidence.line_evidence(after,game['moves'][row['ply']:row['ply']+4]);sequence=' '.join(e['san'] for e in actual_line['events']);delta=actual_line['net_white_delta']*(1 if board.turn else -1)
        candidates.insert(0,('Continuación que sí se jugó',f'El PGN continuó {sequence}. El saldo del tramo varía {delta:+g} puntos materiales para tu bando; pertenece a lo ocurrido en el PGN, no a una respuesta hipotética.'))
    best=row['best']['pv']
    if len(best)>=3:
        replay=board.copy();first=[]
        for uci in best[:2]:
            first.append(review.spanish(replay.san(chess.Move.from_uci(uci))));replay.push_uci(uci)
        event=evidence.line_evidence(replay,best[2:3])['events'][0]
        effect=(f'captura {evidence.describe(event["captured"])}' if event['captured'] else
                'obliga al rival a resolver un jaque' if event['check'] else
                'crea un ataque doble sobre '+' y '.join(evidence.describe(p) for p in event['fork_targets'][:2]) if len(event['fork_targets'])>=2 else None)
        if effect:
            candidates.insert(0,('Un paso más en el plan',f'En la variante de ejemplo, tras {" y ".join(first)}, {event["san"]} {effect}. Esta consecuencia pertenece a la línea calculada; no implica que todas las respuestas sean obligatorias.'))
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
