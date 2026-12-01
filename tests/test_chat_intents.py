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
    assert answer['paragraphs'] == ['La mayor caída estimada fue 19. Tf3: 2.80 peones; la mejor candidata era Rd2+.']
    assert answer['highlightPlys'] == [37]
    assert answer['suggestion'] == '¿Por qué 19. Tf3 fue la mayor caída?'


def test_multiple_intents_keep_question_order_and_plain_fallback():
    answer = compose('¿Qué valor tiene cada pieza? y qué debo mirar primero?', {'selectedMove': '19. Tf3'})
    assert answer['paragraphs'] == [
        'Valor material orientativo: peón 1, caballo 3, alfil 3, torre 5 y dama 9. El rey no se valora en puntos porque su pérdida termina la partida.',
        'Antes de mover, comprueba jaques, capturas y amenazas de ambos lados; después revisa piezas indefensas, seguridad del rey y cambios de material.',
    ]
    assert answer['suggestion'] == '¿Cómo aplico eso a 19. Tf3?'
    assert compose('hola')['paragraphs'] == [
        'No identifiqué qué aspecto de la partida preguntas. ¿Te refieres a una jugada concreta, a una alternativa o a la evaluación?'
    ]


def test_where_error_highlights_every_grave_row():
    rows = [{'ply': 19, 'label': '10. Ce5'}, {'ply': 37, 'label': '19. Tf3'}]
    answer = compose('No recuerdo dónde me equivoqué', {'graveRows': rows})
    assert '10. Ce5' in answer['paragraphs'][0]
    assert '19. Tf3' in answer['paragraphs'][0]
    assert answer['highlightPlys'] == [19, 37]


def test_error_and_alternative_intents_use_selected_move_evidence():
    selected = {
        'ply': 37, 'label': '19. Tf3', 'evaluation': '-3.20', 'severity': 'error grave',
        'bestMove': 'Rd2+', 'bestEvaluation': '-0.40', 'lossText': '2.80 peones',
    }
    why = compose('¿Por qué 19. Tf3 es un error grave?', {'selectedRow': selected})
    assert why['intents'] == ['por_que_error']
    assert '19. Tf3' in why['paragraphs'][0]
    assert '2.80 peones' in why['paragraphs'][0]
    alternative = compose('¿Qué debí jugar en lugar de 19. Tf3?', {'selectedRow': selected})
    assert alternative['intents'] == ['alternativa']
    assert '19. Tf3' in alternative['paragraphs'][0]
    assert 'Rd2+' in alternative['paragraphs'][0]


def test_explicit_move_overrides_context_and_uses_variation_evidence():
    rows = [
        {'ply': 19, 'label': '10. Ce5', 'evaluation': '+0.20', 'severity': 'error',
         'bestMove': 'd4', 'bestEvaluation': '+0.80', 'lossText': '0.60 peones',
         'bestLine': 'd4 d5 Cxd5'},
        {'ply': 37, 'label': '19. Tf3', 'evaluation': '-3.20', 'severity': 'error grave',
         'bestMove': 'Td2+', 'bestEvaluation': '-0.40', 'lossText': '2.80 peones',
         'bestLine': 'Td2+ Dxd2 Dxf3'}]
    answer = compose('¿Por qué 10. Ce5 fue un error?', {'rows': rows, 'selectedRow': rows[1]})
    assert '10. Ce5' in answer['paragraphs'][0]
    assert '0.60 peones' in answer['paragraphs'][0]
    assert 'Td2+' not in answer['paragraphs'][0]
    assert 'd4 d5 Cxd5' in answer['paragraphs'][1]


def test_generic_followup_asks_for_a_move_instead_of_guessing():
    answer = compose('¿Qué pasó?', {})
    assert answer['paragraphs'] == [
        'No identifiqué qué aspecto de la partida preguntas. ¿Te refieres a una jugada concreta, a una alternativa o a la evaluación?'
    ]


def test_short_why_followup_uses_parent_step_evidence():
    row = {'ply': 37, 'label': '19. Tf3', 'evaluation': '-3.20', 'severity': 'error grave',
           'bestMove': 'Td2+', 'bestEvaluation': '-0.40', 'lossText': '2.80 peones'}
    answer = compose('¿Y por qué?', {'selectedRow': row})
    assert answer['intents'] == ['por_que_error']
    assert '19. Tf3' in answer['paragraphs'][0]
