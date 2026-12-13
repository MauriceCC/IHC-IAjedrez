"""Regression checks that all mock URLs use concise intent answers."""
import os
from shutil import which
from playwright.sync_api import sync_playwright, expect

BASE_URL = os.getenv('IAJEDREZ_TEST_URL', 'http://127.0.0.1:8765')
URLS = ['mock=task2', 'mock=plan0']

with sync_playwright() as p:
    executable = os.getenv('CHROME_PATH') or which('chromium') or which('google-chrome')
    browser = p.chromium.launch(headless=True, executable_path=executable)
    page = browser.new_page(viewport={'width': 1440, 'height': 900})
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    for mock in URLS:
        page.goto(f'{BASE_URL}/?game=mauricio&{mock}')
        for prompt in ['¿Qué valor tiene cada pieza?', 'hola']:
            page.locator('#question').fill(prompt)
            page.locator('#ask-form .send').click()
            expect(page.locator('#ask-form .send')).to_be_enabled(timeout=30000)
            expect(page.locator('.conv-item.selected .chat-msg.user')).to_contain_text(prompt)
            active = page.locator('.conv-item.selected .explanation-body')
            expect(active.locator('.step')).not_to_have_count(0)
            expect(active.locator('.step-ask-form')).to_have_count(1)
            expect(active.locator('[data-deepen]')).to_have_count(1)
            expect(active.locator('.explanation-source summary')).to_have_count(1)
            expect(active.locator('.step-ask-input').first).to_be_hidden()
        expect(page.locator('.conv-item.selected .explanation-body')).to_contain_text('No identifiqué qué aspecto de la partida preguntas.')
    assert not errors, errors
    browser.close()
    print('PASS: task2 and plan0 use semantic explanations with on-demand queries.')
