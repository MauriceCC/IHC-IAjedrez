"""Pure prompt-autocomplete rules; runs without a browser or external packages."""
import json
import subprocess
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


def suggest(text, state):
    script = """
const api=require('./static/prompt-suggestions.js');
const input=JSON.parse(process.argv[1]);
process.stdout.write(JSON.stringify(api.suggest(input.text,input.state)));
"""
    result = subprocess.run(
        ['node', '-e', script, json.dumps({'text': text, 'state': state}, ensure_ascii=False)],
        cwd=ROOT, capture_output=True, text=True, check=True,
    )
    return json.loads(result.stdout)


def test_prefix_and_complete_draft_cases():
    move = {'move': '19. Tf3', 'severity': 'grave'}
    assert suggest('Por qué', move) == ' 19. Tf3 es un error grave?'
    assert suggest('por que 19. Tf3 es un error grave?', move) is None
    assert suggest('hola', move) is None
    assert suggest('Qué debí', {
        'move': '19. Tf3', 'severity': 'grave',
        'range': '14. Rd2 – 19. Tf3', 'rangeMove': '19. Tf3',
    }) == ' jugar en lugar de 19. Tf3?'
    assert suggest('Por qué', {'move': '19. Tf3'}) is None
    assert suggest('por que 19. Tf3 es un error grave', move) is None
    assert suggest('No sé dónde me', {
        'move': '14. Rd2', 'rangeMove': '19. Tf3', 'range': '14. Rd2 – 19. Tf3', 'severity': 'grave',
    }) == ' equivoqué en 14. Rd2 – 19. Tf3'


def test_initial_suggestion_waits_for_idle_badge_and_specific_prompt_limit():
    state = {'move': '19. Tf3', 'severity': 'grave', 'idleMs': 4000}
    assert suggest('', state) == '¿Por qué 19. Tf3 es un error grave?'
    assert suggest('', {'move': '19. Tf3', 'severity': 'inacc', 'idleMs': 4000}) == '¿Por qué 19. Tf3 es una imprecisión?'
    assert suggest('', {'idleMs': 4000}) is None
    assert suggest('', {**state, 'initialEnabled': False}) is None
    assert suggest('', {'idleMs': 4000, 'initialSuggestion': '¿Qué amenaza dejó 19. Tf3?'}) == '¿Qué amenaza dejó 19. Tf3?'
