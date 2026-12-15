"""End-to-end checks for chat intents, context chips and ghost suggestions."""
import os
import re
from shutil import which
from playwright.sync_api import sync_playwright, expect

BASE_URL = os.getenv('IAJEDREZ_TEST_URL', 'http://127.0.0.1:8765')

with sync_playwright() as p:
    executable = os.getenv('CHROME_PATH') or which('chromium') or which('google-chrome')
    browser = p.chromium.launch(headless=True, executable_path=executable)
    page = browser.new_page(viewport={'width': 1440, 'height': 900})
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(BASE_URL + '/?game=mauricio&mock=task1')
    expect(page.locator('#board .square')).to_have_count(64)
    expect(page.locator('[data-view]')).to_have_count(0)
    expect(page.locator('.initial-overview')).to_be_visible()
    expect(page.locator('.conv-item')).to_have_count(0)
    expect(page.locator('.step, .step-ask-form, .evaluation-table')).to_have_count(0)
    page.locator('body').click(position={'x': 5, 'y': 5})
    page.keyboard.press('/')
    expect(page.locator('#question')).to_be_focused()

    assert page.locator('#tree .annotated-move').count() == 0
    page.evaluate('setErrorsMarked(true);renderTree()')
    grave = page.locator('#tree .mark-grave [data-error-ply]').first
    if grave.count() == 0:
        grave = page.locator('#tree [data-error-ply]').first
    ply = grave.get_attribute('data-error-ply')
    page.evaluate('setErrorsMarked(false);renderTree()')
    page.locator(f'.tree-move[data-ply="{ply}"]').click()
    expect(page.locator('#composer-context')).to_have_attribute('aria-pressed', 'true')
    expect(page.locator('#question')).to_have_attribute('placeholder', re.compile('Pregunta sobre esta jugada'))
    page.wait_for_timeout(4100)
    expect(page.locator('#autocomplete-ghost')).to_contain_text('¿Por qué')
    page.locator('#question').press('Tab')
    assert '¿Por qué' in page.locator('#question').input_value()
    page.locator('#question').fill('')

    page.locator('#question').fill('Y si')
    expect(page.locator('#autocomplete-ghost')).to_contain_text(page.evaluate('contextLabel()'))
    page.locator('#question').press('Escape')
    expect(page.locator('#autocomplete-ghost')).to_be_empty()
    page.locator('#question').fill('')

    start = int(ply)
    end = start + 2
    page.locator(f'.tree-move[data-ply="{start}"]').click()
    page.locator(f'.tree-move[data-ply="{end}"]').click(modifiers=['Shift'])
    assert page.evaluate('queryContext.start < queryContext.end')
    page.locator('#composer-context').click()
    expect(page.locator('#composer-context')).to_have_attribute('aria-pressed', 'false')
    expect(page.locator('#composer-context')).to_contain_text('Chat general')
    expect(page.locator('#question')).to_have_attribute('placeholder', re.compile('Pregunta sobre la partida'))

    page.locator(f'.tree-move[data-ply="{ply}"]').click()
    page.locator('#question').fill('cual fue el peor error cometido?')
    page.locator('#ask-form .send').click()
    expect(page.locator('#ask-form .send')).to_be_enabled(timeout=30000)
    expect(page.locator('.conv-item.selected .explanation-body')).to_contain_text('La mayor caída estimada fue')
    expect(page.locator('.conv-item.selected .explanation-body')).to_contain_text('la mejor candidata era')
    assert page.locator('.tree-entry.ghost-highlight').count() == 1
    expect(page.locator('.conv-item.selected .step')).to_have_count(1)
    expect(page.locator('.conv-item.selected .step-ask-form')).to_have_count(1)
    expect(page.locator('.conv-item.selected .explanation-source summary')).to_have_count(1)
    expect(page.locator('.conv-item.selected .step-ask-input')).to_be_hidden()
    page.wait_for_timeout(4100)
    expect(page.locator('#autocomplete-ghost')).to_contain_text(page.evaluate('contextMove().label'))
    dynamic_suggestion = page.locator('#autocomplete-ghost').inner_text()
    page.locator('#question').press('Tab')
    expect(page.locator('#question')).to_have_value(dynamic_suggestion)

    page.locator('#question').fill('¿Qué valor tiene cada pieza? y qué debo mirar primero?')
    page.locator('#ask-form .send').click()
    expect(page.locator('#ask-form .send')).to_be_enabled(timeout=30000)
    reply = page.locator('.conv-item.selected .explanation-body').inner_text()
    assert 'peón 1, caballo 3, alfil 3, torre 5 y dama 9' in reply
    assert 'comprueba jaques, capturas y amenazas' in reply
    assert 'tramo' not in reply.lower() and 'estudio' not in reply.lower()
    expect(page.locator('.conv-item.selected .explanation-source summary')).to_have_count(1)
    expect(page.locator('.conv-item.selected .step')).to_have_count(2)
    page.locator('.conv-item.selected [data-deepen]').first.click()
    step_form = page.locator('.conv-item.selected .step-ask-form').first
    step_form.locator('input').fill('¿Qué valor tiene cada pieza?')
    step_form.locator('button[type="submit"]').click()
    expect(page.locator('.conv-item.selected .step-chat .explanation-branch')).to_be_visible()
    assert page.evaluate('stepChats.at(-1).answer.novelty_checked')
    assert 'peón 1, caballo 3, alfil 3, torre 5 y dama 9' not in page.locator('.conv-item.selected .step-chat').inner_text()

    linked_before = page.locator('#tree .query-link').count()
    page.locator('#composer-context').click()
    page.locator('#question').fill('hola')
    page.locator('#ask-form .send').click()
    expect(page.locator('#ask-form .send')).to_be_enabled(timeout=30000)
    expect(page.locator('.conv-item.selected .explanation-body')).to_contain_text('No identifiqué qué aspecto de la partida preguntas.')
    assert page.locator('#tree .query-link').count() == linked_before + 1
    assert 'Simulación local' not in page.locator('.conv-item.selected .explanation-body').inner_text()
    expect(page.locator('.conv-item.selected .explanation-source summary')).to_have_count(1)
    expect(page.locator('.conv-item.selected .step-ask-form')).not_to_have_count(0)

    log = page.evaluate('JSON.parse(window.__ghostLog.export())')
    kinds = {entry['event'] for entry in log}
    assert {'ghost_shown', 'ghost_accepted', 'ghost_dismissed', 'prompt_sent', 'context_chip_removed', 'range_selected'} <= kinds
    assert not errors, errors
    browser.close()
    print('PASS: intent answers are concise; context and ghost suggestions remain functional.')
