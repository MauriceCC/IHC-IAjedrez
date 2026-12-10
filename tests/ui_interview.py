"""Interview-game regression for the two remaining response views."""
import os
import json
from urllib.request import urlopen
from shutil import which
from playwright.sync_api import sync_playwright, expect

BASE = os.getenv('IAJEDREZ_TEST_URL', 'http://127.0.0.1:8765')
with urlopen(BASE + '/api/health') as response:
    if not json.load(response).get('stockfish'):
        print('SKIP: Stockfish no está disponible para la prueba de respuestas reales.')
        raise SystemExit(0)

with sync_playwright() as p:
    executable = os.getenv('CHROME_PATH') or which('chromium') or which('google-chrome')
    browser = p.chromium.launch(headless=True, executable_path=executable)
    page = browser.new_page(viewport={'width': 1440, 'height': 900})
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(BASE + '/?game=entrevista')
    expect(page.locator('#board .square')).to_have_count(64)
    expect(page.locator('[data-view]')).to_have_count(0)
    expect(page.locator('.initial-overview')).to_be_visible()

    page.locator('#question').fill('¿Qué ocurrió en 45.Cc7?')
    page.locator('#ask-form .send').click()
    expect(page.locator('#ask-form .send')).to_be_enabled(timeout=300000)
    expect(page.locator('.conv-item.selected .explanation-body')).to_be_visible()
    expect(page.locator('.conv-item.selected .step-ask-form').first).to_be_hidden()
    page.locator('.conv-item.selected [data-deepen]').first.click()
    expect(page.locator('.conv-item.selected .step-ask-form').first).to_be_visible()
    expect(page.locator('#tree .query-link')).to_have_count(1)

    expect(page.locator('.conv-item.selected .step')).not_to_have_count(0)

    # Aprender ya no es una pestaña: «¿Qué podría hacer en la jugada 16…?» lo muestra en Concatenar.
    page.locator('#question').fill('¿Qué podría hacer en la jugada 16 para no perder material?')
    page.locator('#ask-form .send').click()
    expect(page.locator('#ask-form .send')).to_be_enabled(timeout=300000)
    card = page.locator('.conv-item.selected .learn-inline')
    expect(card).to_contain_text('Ataque doble con peón')
    expect(card).to_contain_text('16. e4')
    card.locator('[data-topic-practice]').click()
    expect(page.locator('.lesson-hero')).to_be_visible(timeout=180000)
    page.locator('[data-exit-learn]').click()
    expect(page.locator('.conv-item .learn-inline').first).to_be_visible()
    assert not errors, errors
    browser.close()
    print('PASS: interview responses use semantic sections; queries and Aprender remain available.')
