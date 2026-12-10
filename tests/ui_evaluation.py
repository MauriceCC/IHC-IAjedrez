"""The response area is only Concatenar: no view tabs remain."""
import os
from shutil import which
from playwright.sync_api import sync_playwright, expect

BASE = os.getenv('IAJEDREZ_TEST_URL', 'http://127.0.0.1:8765')

with sync_playwright() as p:
    executable = os.getenv('CHROME_PATH') or which('chromium') or which('google-chrome')
    browser = p.chromium.launch(headless=True, executable_path=executable)
    page = browser.new_page(viewport={'width': 1440, 'height': 900})
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    for game in ['entrevista', 'mauricio', 'gemini']:
        page.goto(f'{BASE}/?game={game}')
        expect(page.locator('#board .square')).to_have_count(64)
        expect(page.locator('[data-view]')).to_have_count(0)
        expect(page.locator('[data-view="evaluate"]')).to_have_count(0)
        expect(page.locator('.initial-overview')).to_be_visible()
        expect(page.locator('.conv-item')).to_have_count(0)
        expect(page.locator('.step, .step-ask-form, .evaluation-table')).to_have_count(0)
        expect(page.locator('#progress-action, #crumbs')).to_have_count(0)

        page.keyboard.press('2')
        expect(page.locator('.initial-overview')).to_be_visible()
    assert not errors, errors
    browser.close()
    print('PASS: initial summary is visible, no automatic queries and no view tabs.')
