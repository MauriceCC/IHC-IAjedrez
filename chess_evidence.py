"""Auditable board facts for explanations, not new engine evaluations."""
import chess
import review

VALUES={chess.PAWN:1,chess.KNIGHT:3,chess.BISHOP:3,chess.ROOK:5,chess.QUEEN:9,chess.KING:0}
NAMES={chess.PAWN:'peón',chess.KNIGHT:'caballo',chess.BISHOP:'alfil',chess.ROOK:'torre',chess.QUEEN:'dama',chess.KING:'rey'}

def piece(board,square):
    p=board.piece_at(square)
    return dict(piece=NAMES[p.piece_type],type=p.piece_type,color='white' if p.color else 'black',square=chess.square_name(square),value=VALUES[p.piece_type]) if p else None

def describe(p):
    return f'{"la" if p["type"] in (chess.QUEEN,chess.ROOK) else "el"} {p["piece"]} de {p["square"]}'

def material(board):
    result={name:dict(points=0,pieces={}) for name in ('white','black')}
    for p in board.piece_map().values():
        side=result['white' if p.color else 'black'];side['points']+=VALUES[p.piece_type]
        name=NAMES[p.piece_type];side['pieces'][name]=side['pieces'].get(name,0)+1
    return result

def threats(board):
    rows=[];captures={}
    for move in board.legal_moves:
        if board.is_capture(move):captures.setdefault(move.to_square,[]).append(move.uci())
    for square,p in board.piece_map().items():
        attackers=board.attackers(not p.color,square)
        if attackers:
            defenders=board.attackers(p.color,square)
            rows.append(dict(**piece(board,square),attackers=[piece(board,s) for s in attackers],
                             defenders=[piece(board,s) for s in defenders],undefended=not defenders,
                             immediate_legal_captures=captures.get(square,[])))
    return rows

def fork(board,square,actor):
    if board.is_pinned(actor,square):
        return []
    return [piece(board,s) for s in board.attacks(square) if board.piece_at(s) and
            board.piece_at(s).color!=actor and board.piece_at(s).piece_type in (chess.KNIGHT,chess.BISHOP,chess.ROOK,chess.QUEEN)]

def line_evidence(board,moves):
    replay=board.copy();before=material(board);events=[]
    for index,uci in enumerate(moves):
        move=chess.Move.from_uci(uci)
        if move not in replay.legal_moves:
            raise ValueError('La línea contiene una jugada ilegal; no se usará como evidencia.')
        actor=replay.turn;capture_square=move.to_square
        if replay.is_en_passant(move):
            capture_square+=-8 if actor else 8
        captured=piece(replay,capture_square) if replay.is_capture(move) else None
        event=dict(index=index,uci=uci,san=review.spanish(replay.san(move)),actor='white' if actor else 'black',captured=captured)
        replay.push(move)
        event.update(fork_targets=fork(replay,move.to_square,actor),attacked=threats(replay),check=replay.is_check())
        events.append(event)
    after=material(replay);delta={side:after[side]['points']-before[side]['points'] for side in before}
    recaptures=[]
    if events and events[-1]['captured']:
        target=chess.Move.from_uci(events[-1]['uci']).to_square
        recaptures=[review.spanish(replay.san(m)) for m in replay.legal_moves if m.to_square==target and replay.is_capture(m)]
    return dict(moves=list(moves),events=events,material_before=before,material_after=after,
                material_delta=delta,net_white_delta=delta['white']-delta['black'],
                endpoint_attacked=threats(replay),endpoint_fen=replay.fen(),
                plies=len(events),recaptures_at_cutoff=recaptures,
                horizon='finite engine line; not a forced material gain',attack_map='geometric; includes pinned defenders')

def position_changes(before,after,owner):
    old={(r['color'],r['square']):r for r in threats(before)}
    color='white' if owner else 'black'
    exposed=[r for r in threats(after) if r['color']==color and r['undefended'] and r['immediate_legal_captures'] and
             not old.get((color,r['square']),{}).get('undefended')]
    opened=[]
    for square,p in before.piece_map().items():
        if p.piece_type not in (chess.BISHOP,chess.ROOK,chess.QUEEN) or after.piece_at(square)!=p:
            continue
        newly=after.attacks(square)&~before.attacks(square)
        targets=[piece(after,s) for s in newly if after.piece_at(s) and after.piece_at(s).color!=p.color and VALUES[after.piece_at(s).piece_type]>=3]
        if targets:
            opened.append(dict(slider=piece(after,square),targets=targets))
    return dict(newly_attacked_undefended=exposed,opened_lines=opened)

def defender_removal(after_move,line):
    events=line['events']
    if len(events)<4 or not events[1]['captured']:
        return None
    victim=events[1]['captured'];origin=chess.parse_square(victim['square'])
    for event in events[3::2]:
        if len(event['fork_targets'])<2:
            continue
        attack=chess.Move.from_uci(event['uci'])
        if attack not in after_move.legal_moves or attack.to_square not in after_move.attacks(origin):
            continue
        hypothetical=after_move.copy();hypothetical.push(attack)
        recapture=chess.Move(origin,attack.to_square)
        if recapture in hypothetical.legal_moves:
            return dict(defender=victim,removal_san=events[1]['san'],recapture_san=review.spanish(hypothetical.san(recapture)),
                        fork_san=event['san'],fork_targets=event['fork_targets'],line_prefix=[e['san'] for e in events[:event['index']+1]])
    return None
