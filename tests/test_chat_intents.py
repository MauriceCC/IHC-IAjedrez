"""Pure intent detection and answer composition tests."""
import json
import subprocess
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


def compose(text, data=None):
    script = """
const api=require('./static/chat-intents.js');
const input=JSON.parse(process.argv[1]);
process.stdout.write(JSON.stringify(api.compose(input.text,input.data)));
"""
    result = subprocess.run(
        ['node', '-e', script, json.dumps({'text': text, 'data': data or {}}, ensure_ascii=False)],
        cwd=ROOT, capture_output=True, text=True, check=True,
    )
    return json.loads(result.stdout)


def test_worst_error_uses_real_row_and_requests_automatic_highlight():
    row = {
        'ply': 37, 'label': '19. Tf3', 'evaluation': '-3.20', 'severity': 'error grave',
        'bestMove': 'Rd2+', 'bestEvaluation': '-0.40', 'lossText': '2.80 peones',
    }
    answer = compose('cual fue el peor error cometido?', {'worstRow': row})
    assert answer['paragraphs'] == ['El peor fue 19. Tf3 (evaluación -3.20, error grave).', 'Lo resalté en la lista.']
    assert answer['highlightPlys'] == [37]
    assert answer['suggestion'] == '¿Qué amenaza dejó 19. Tf3?'


def test_multiple_intents_keep_question_order_and_plain_fallback():
    answer = compose('¿Qué valor tiene cada pieza? y qué debo mirar primero?', {'selectedMove': '19. Tf3'})
    assert answer['paragraphs'] == [
        'Peón 1, caballo y alfil 3, torre 5, dama 9.',
        'Antes de mover, mira si pierdes material, si tu rey queda expuesto y si el rival amenaza alguna de tus piezas.',
    ]
    assert answer['suggestion'] == '¿Cómo aplico eso a 19. Tf3?'
    assert compose('hola')['paragraphs'] == [
        'Para eso no tengo una explicación preparada todavía. Puedo ayudarte con el peor error de la partida, el valor de las piezas o qué revisar en una jugada.'
    ]


def test_where_error_highlights_every_grave_row():
    rows = [{'ply': 19, 'label': '10. Ce5'}, {'ply': 37, 'label': '19. Tf3'}]
    answer = compose('No recuerdo dónde me equivoqué', {'graveRows': rows})
    assert answer['paragraphs'] == ['Stockfish marca como graves estas jugadas: 10. Ce5, 19. Tf3.', 'Las resalté en la lista.']
    assert answer['highlightPlys'] == [19, 37]


def test_error_and_alternative_intents_use_selected_move_evidence():
    selected = {
        'ply': 37, 'label': '19. Tf3', 'evaluation': '-3.20', 'severity': 'error grave',
        'bestMove': 'Rd2+', 'bestEvaluation': '-0.40', 'lossText': '2.80 peones',
    }
    why = compose('¿Por qué 19. Tf3 es un error grave?', {'selectedRow': selected})
    assert why['intents'] == ['por_que_error']
    assert '19. Tf3 fue error grave' in why['paragraphs'][0]
    alternative = compose('¿Qué debí jugar en lugar de 19. Tf3?', {'selectedRow': selected})
    assert alternative['intents'] == ['alternativa']
    assert alternative['paragraphs'] == ['En lugar de 19. Tf3, la alternativa principal era Rd2+ (evaluación -0.40).']
