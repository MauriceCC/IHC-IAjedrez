"""End-to-end checks for chat intents, context chips and ghost suggestions."""
import os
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
    expect(page.locator('.response-tabs [data-view]')).to_have_text(['Concatenar', 'Aprender'])
    expect(page.locator('#results')).to_be_empty()
    expect(page.locator('.step, .step-ask-form, .evaluation-table')).to_have_count(0)
    page.locator('body').click(position={'x': 5, 'y': 5})
    page.keyboard.press('/')
    expect(page.locator('#question')).to_be_focused()

    grave = page.locator('.tree-error-link.sev-grave').first
    if grave.count() == 0:
        grave = page.locator('.tree-error-link').first
    ply = grave.get_attribute('data-error-ply')
    page.locator(f'.tree-move[data-ply="{ply}"]').click()
    expect(page.locator('#query-context-chip')).to_be_visible()
    expect(page.locator('#question')).to_have_attribute('placeholder', 'Pregunta sobre esta jugada…')
    page.wait_for_timeout(4100)
    expect(page.locator('#autocomplete-ghost')).to_contain_text('¿Por qué')
    page.locator('#question').press('Tab')
    assert '¿Por qué' in page.locator('#question').input_value()
    page.locator('#question').fill('')

    page.locator('#question').fill('Por qué')
    expect(page.locator('#autocomplete-ghost')).to_contain_text('19.') if '19.' in page.locator('#query-context-text').inner_text() else expect(page.locator('#autocomplete-ghost')).to_contain_text(page.locator('#query-context-text').inner_text().replace('♟', '').strip())
    page.locator('#question').press('Escape')
    expect(page.locator('#autocomplete-ghost')).to_be_empty()
    page.locator('#question').fill('')

    start = int(ply)
    end = start + 2
    page.locator(f'.tree-move[data-ply="{start}"]').click()
    page.locator(f'.tree-move[data-ply="{end}"]').click(modifiers=['Shift'])
    expect(page.locator('#query-context-text')).to_contain_text('–')
    page.locator('#remove-query-context').click()
    expect(page.locator('#query-context-chip')).to_be_hidden()
    expect(page.locator('#composer-context')).to_contain_text('Chat general')
    expect(page.locator('#question')).to_have_attribute('placeholder', 'Pregunta sobre la partida…')

    page.locator(f'.tree-move[data-ply="{ply}"]').click()
    page.locator('#question').fill('cual fue el peor error cometido?')
    page.locator('#ask-form .send').click()
    expect(page.locator('#ask-form .send')).to_be_enabled(timeout=30000)
    expect(page.locator('.conv-item.selected .secondary-box')).to_contain_text('La mayor caída estimada fue')
    expect(page.locator('.conv-item.selected .secondary-box')).to_contain_text('la mejor candidata era')
    assert page.locator('.tree-entry.ghost-highlight').count() == 1
    expect(page.locator('.conv-item.selected .step')).to_have_count(1)
    expect(page.locator('.conv-item.selected .step-ask-form')).to_have_count(1)
    assert page.locator('.conv-item.selected .secondary-box a, .conv-item.selected .secondary-box summary, .conv-item.selected .secondary-box select').count() == 0
    page.wait_for_timeout(4100)
    expect(page.locator('#autocomplete-ghost')).to_contain_text('¿Por qué 19. Tf3 fue la mayor caída?')
    dynamic_suggestion = page.locator('#autocomplete-ghost').inner_text()
    page.locator('#question').press('Tab')
    expect(page.locator('#question')).to_have_value(dynamic_suggestion)

    page.locator('#question').fill('¿Qué valor tiene cada pieza? y qué debo mirar primero?')
    page.locator('#ask-form .send').click()
    expect(page.locator('#ask-form .send')).to_be_enabled(timeout=30000)
    reply = page.locator('.conv-item.selected .secondary-box').inner_text()
    assert 'peón 1, caballo 3, alfil 3, torre 5 y dama 9' in reply
    assert 'comprueba jaques, capturas y amenazas' in reply
    assert 'tramo' not in reply.lower() and 'estudio' not in reply.lower()
    assert page.locator('.conv-item.selected .secondary-box a, .conv-item.selected .secondary-box summary, .conv-item.selected .secondary-box select').count() == 0
    expect(page.locator('.conv-item.selected .step')).to_have_count(3)
    step_form = page.locator('.conv-item.selected .step-ask-form').first
    step_form.locator('input').fill('¿Qué valor tiene cada pieza?')
    step_form.locator('button[type="submit"]').click()
    expect(page.locator('.conv-item.selected .step-chat')).to_contain_text('peón 1, caballo 3, alfil 3, torre 5 y dama 9')

    linked_before = page.locator('#tree .query-link').count()
    page.locator('#remove-query-context').click()
    page.locator('#question').fill('hola')
    page.locator('#ask-form .send').click()
    expect(page.locator('#ask-form .send')).to_be_enabled(timeout=30000)
    expect(page.locator('.conv-item.selected .secondary-box')).to_contain_text('No identifiqué qué aspecto de la partida preguntas.')
    assert page.locator('#tree .query-link').count() == linked_before
    assert 'Simulación local' not in page.locator('.conv-item.selected .secondary-box').inner_text()
    assert page.locator('.conv-item.selected .secondary-box a, .conv-item.selected .secondary-box summary, .conv-item.selected .secondary-box select').count() == 0
    expect(page.locator('.conv-item.selected .step-ask-form')).not_to_have_count(0)

    log = page.evaluate('JSON.parse(window.__ghostLog.export())')
    kinds = {entry['event'] for entry in log}
    assert {'suggestion_shown', 'suggestion_accepted', 'suggestion_dismissed', 'prompt_sent', 'context_chip_removed', 'range_selected'} <= kinds
    assert not errors, errors
    browser.close()
    print('PASS: intent answers are concise; context and ghost suggestions remain functional.')
