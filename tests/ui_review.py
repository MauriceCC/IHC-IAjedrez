"""Real API/browser smoke test for concatenated answers and the Learn view."""
import os
import json
from urllib.request import urlopen
from shutil import which
from playwright.sync_api import sync_playwright, expect

BASE_URL = os.getenv('IAJEDREZ_TEST_URL', 'http://127.0.0.1:8765')
with urlopen(BASE_URL + '/api/health') as response:
    if not json.load(response).get('stockfish'):
        print('SKIP: Stockfish no está disponible para la prueba de respuestas reales.')
        raise SystemExit(0)

with sync_playwright() as p:
    executable = os.getenv('CHROME_PATH') or which('chromium') or which('google-chrome')
    browser = p.chromium.launch(headless=True, executable_path=executable)
    page = browser.new_page(viewport={'width': 1440, 'height': 900})
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(BASE_URL + '/?game=mauricio')
    expect(page.locator('.response-tabs [data-view]')).to_have_text(['Concatenar', 'Aprender'])
    expect(page.locator('#results')).to_be_empty()

    page.locator('#question').fill('¿Era mate después de 19...Rd2+?')
    page.locator('#ask-form .send').click()
    expect(page.locator('#ask-form .send')).to_be_enabled(timeout=180000)
    expect(page.locator('.conv-item.selected .secondary-box')).to_contain_text('no es jaque mate')
    expect(page.locator('.conv-item.selected .step')).not_to_have_count(0)
    expect(page.locator('.conv-item.selected .step-ask-form')).to_have_count(
        page.locator('.conv-item.selected .step').count()
    )
    expect(page.locator('#tree .query-link')).to_have_count(0)

    page.locator('[data-view="learn"]').click()
    expect(page.locator('[data-view="learn"]')).to_have_attribute('aria-pressed', 'true')
    expect(page.locator('.lesson-hero')).to_be_visible(timeout=180000)
    page.locator('[data-view="chain"]').click()
    expect(page.locator('.conv-item.selected .step-ask-form').first).to_be_visible()
    assert not errors, errors
    browser.close()
    print('PASS: Stockfish answer is divided into promptable steps; Learn remains available.')
