"""Check the scripted task-1 chat flow. Start the local server first.

Run: venv/bin/python tests/ui_task1_mock.py
"""
import os
from shutil import which
from playwright.sync_api import sync_playwright, expect

BASE_URL = os.getenv('IAJEDREZ_TEST_URL', 'http://127.0.0.1:8765')
EXPECTED = [
    'Quiero revisar el tramo donde sospecho que cometí un error.',
    'Coloca el tablero al inicio y reproduce el tramo',
    '¿Cuál fue la jugada incorrecta?',
    '¿Qué consecuencias produjo?',
    'Clasifica el error',
    'Vuelve a la posición previa',
    '¿Qué señal de peligro',
]
VIEWS = ['evaluate', 'evaluate', 'evaluate', 'chain', 'chain', 'learn', 'chain']

with sync_playwright() as p:
    executable = os.getenv('CHROME_PATH') or which('chromium') or which('google-chrome')
    browser = p.chromium.launch(headless=True, executable_path=executable)
    page = browser.new_page(viewport={'width': 1440, 'height': 900})
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(BASE_URL + '/?game=mauricio&mock=task1')
    expect(page.locator('#board .square')).to_have_count(64)

    for index, expected in enumerate(EXPECTED):
        # Arbitrary input must not become the displayed question or drive the response.
        page.locator('#question').fill(f'texto aleatorio {index}')
        page.locator('#ask-form .send').click()
        expect(page.locator('#ask-form .send')).to_be_enabled(timeout=30000)
        expect(page.locator('.conv-item.selected .chat-msg.user')).to_contain_text(expected)
        expect(page.locator('.conv-item.selected .chat-msg.user')).not_to_contain_text('texto aleatorio')
        expect(page.locator('.secondary-box')).to_contain_text('Recorrido simulado')
        expect(page.locator(f'[data-view="{VIEWS[index]}"]')).to_have_attribute('aria-pressed', 'true')
        if index == 1:
            expect(page.locator('.secondary-box [data-answer-line]')).to_have_count(1)
        if index == 2:
            expect(page.locator('.secondary-box')).to_contain_text('blancas')
            expect(page.locator('.secondary-box')).to_contain_text('negras')
        if index == 5:
            expect(page.locator('.secondary-box [data-answer-line]')).to_have_count(1)

    expect(page.locator('.conv-item')).to_have_count(7)
    assert not errors, errors
    browser.close()
    print('PASS: siete pasos predefinidos, entrada arbitraria ignorada, respuestas y líneas del tablero.')
