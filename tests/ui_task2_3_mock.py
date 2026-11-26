"""Check that task-2 and task-3 scripts use the existing analysis modules.

Start the local server first, then run: venv/bin/python tests/ui_task2_3_mock.py
"""
import os
from shutil import which
from playwright.sync_api import sync_playwright, expect

BASE_URL = os.getenv('IAJEDREZ_TEST_URL', 'http://127.0.0.1:8765')
SCENARIOS = {
    'task2': [
        ('Carga la posición previa', 'evaluate', '.evaluation-table'),
        ('¿Qué necesidad es más urgente?', 'chain', '.steps'),
        ('Elige una jugada candidata', 'learn', '.topic-card'),
        ('Contrasta la candidata A', 'evaluate', '.evaluation-table'),
        ('Escoge otra jugada candidata', 'chain', '.steps'),
        ('Representa la candidata B', 'learn', '.topic-card'),
        ('Compara la candidata B', 'evaluate', '.evaluation-table'),
        ('No quedan más candidatas', 'chain', '.steps'),
    ],
    'task3': [
        ('Compara las jugadas alternativas', 'evaluate', '.evaluation-table'),
        ('Compara ventajas', 'evaluate', '.evaluation-table'),
        ('Descarta la que no cumplió', 'chain', '.steps'),
        ('Justifica la selección final', 'learn', '.topic-card'),
    ],
}
PLAN0 = [
    ('Quiero revisar el tramo', 'evaluate', '.evaluation-table'),
    ('Coloca el tablero', 'evaluate', '.evaluation-table'),
    ('¿Cuál fue la jugada incorrecta?', 'evaluate', '.evaluation-table'),
    ('¿Qué consecuencias produjo?', 'chain', '.steps'),
    ('Clasifica el error', 'chain', '.steps'),
    ('Vuelve a la posición previa', 'learn', '.topic-card'),
    ('¿Qué señal de peligro', 'chain', '.steps'),
    ('Sí, quiero evaluar una alternativa', 'evaluate', '.evaluation-table'),
    ('Carga la posición previa', 'evaluate', '.evaluation-table'),
    ('¿Qué necesidad es más urgente?', 'chain', '.steps'),
    ('Elige una jugada candidata', 'learn', '.topic-card'),
    ('Contrasta la candidata A', 'evaluate', '.evaluation-table'),
    ('Escoge otra jugada candidata', 'chain', '.steps'),
    ('Representa la candidata B', 'learn', '.topic-card'),
    ('Compara la candidata B', 'evaluate', '.evaluation-table'),
    ('No quedan más candidatas', 'chain', '.steps'),
    ('Compara las jugadas alternativas', 'evaluate', '.evaluation-table'),
    ('Compara ventajas', 'evaluate', '.evaluation-table'),
    ('Descarta la que no cumplió', 'chain', '.steps'),
    ('Justifica la selección final', 'learn', '.topic-card'),
]

with sync_playwright() as p:
    executable = os.getenv('CHROME_PATH') or which('chromium') or which('google-chrome')
    browser = p.chromium.launch(headless=True, executable_path=executable)
    page = browser.new_page(viewport={'width': 1440, 'height': 900})
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))

    for scenario, turns in [*SCENARIOS.items(), ('plan0', PLAN0)]:
        page.goto(f'{BASE_URL}/?game=mauricio&mock={scenario}')
        expect(page.locator('#board .square')).to_have_count(64)
        for index, (expected, view, module_selector) in enumerate(turns):
            page.locator('#question').fill(f'entrada ignorada {scenario} {index}')
            page.locator('#ask-form .send').click()
            expect(page.locator('#ask-form .send')).to_be_enabled(timeout=30000)
            expect(page.locator('.conv-item.selected .chat-msg.user')).to_contain_text(expected)
            expect(page.locator('.conv-item.selected .chat-msg.user')).not_to_contain_text('entrada ignorada')
            expect(page.locator(f'[data-view="{view}"]')).to_have_attribute('aria-pressed', 'true')

            # Open the corresponding existing module (not a replacement form).
            page.locator(f'[data-view="{view}"]').click()
            expect(page.locator(module_selector).first).to_be_visible(timeout=30000)
            if index == 1:
                expect(page.locator('#current-move')).not_to_be_empty()
                expect(page.locator('#tree .tree-entry')).not_to_have_count(0)

    assert not errors, errors
    browser.close()
    print('PASS: tasks 2 and 3 route through Evaluate, Concatenar and Aprende with the board and move list available.')
