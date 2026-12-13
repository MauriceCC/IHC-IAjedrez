"""Real page/API integration, no Stockfish or running HTTP server required."""
from pathlib import Path
import os
import tempfile
from urllib.parse import urlsplit
import shutil
import sys
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from fastapi.testclient import TestClient
OUT = Path(os.getenv('IAJEDREZ_TEST_OUT', Path(tempfile.gettempdir()) / 'iajedrez-tests'))
OUT.mkdir(parents=True, exist_ok=True)
from app import app, ReviewQuestion


def run():
    assert ReviewQuestion(question='Consulta', step=12).step == 12
    with TestClient(app) as client, sync_playwright() as p:
        browser = p.chromium.launch(executable_path=shutil.which('google-chrome'))
        page = browser.new_page(viewport={'width': 1440, 'height': 1000})
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))

        def route(route):
            url = urlsplit(route.request.url)
            if url.hostname != 'localhost':
                route.abort()
                return
            headers = {'Content-Type': route.request.headers['content-type']} if 'content-type' in route.request.headers else {}
            response = client.request(route.request.method, url.path + ('?' + url.query if url.query else ''), content=route.request.post_data, headers=headers)
            if response.status_code >= 400:
                print(url.path, response.status_code, response.text[:600])
            route.fulfill(status=response.status_code, body=response.content, content_type=response.headers.get('content-type', 'text/plain'))

        page.route('**/*', route)
        page.goto('http://localhost:8765/?game=entrevista&suggestions=0')
        expect(page.locator('#next')).to_be_enabled()
        expect(page.locator('.initial-overview')).to_be_visible()
        expect(page.locator('.conv-item')).to_have_count(0)
        expect(page.locator('#board .square')).to_have_count(64)
        board = page.locator('#board').bounding_box()

        def ask(question):
            page.locator('#question').fill(question)
            page.locator('#question').press('Enter')

        ask('¿Cuánto valen las piezas?')
        expect(page.locator('.explanation-section')).to_have_count(1)
        expect(page.locator('.explanation-title')).to_have_text('Valor de las piezas')
        expect(page.locator('#step-ask-1-0')).to_be_hidden()
        expect(page.locator('.step-main, .secondary-box')).to_have_count(0)

        ask('¿Por qué 16. e4 fue un error y qué alternativa era mejor?')
        expect(page.locator('#t-2 .explanation-section')).to_have_count(4)
        expect(page.locator('#t-2 .explanation-title')).to_have_text(['Qué cambia en la posición','Mejor alternativa y por qué','Evaluación como referencia','Compruébalo en el tablero'])
        expect(page.locator('#t-2 [data-answer-line]')).to_have_count(2)
        after = page.locator('#board').bounding_box()
        assert abs(after['width'] - board['width']) < 1 and abs(after['height'] - board['height']) < 1, (board, after)
        ids = page.locator('#t-2 [id]').evaluate_all('(els)=>els.map(e=>e.id)')
        assert len(ids) == len(set(ids))
        page.locator('#deepen-2-0').focus()
        page.keyboard.press('Enter')
        expect(page.locator('#step-ask-2-0')).to_be_focused()
        page.locator('#step-ask-2-0').fill('¿Y por qué?')
        expect(page.locator('#t-2 [data-deepen]')).to_have_count(1)
        expect(page.locator('#t-2 .step-ask-form')).to_have_count(1)

        # Re-render preserves the single question draft; branches remain independent.
        page.locator('#last').click()
        expect(page.locator('#step-ask-2-0')).to_have_value('¿Y por qué?')
        page.locator('#step-send-2-0').click()
        expect(page.locator('#branch-1')).to_be_visible()
        assert page.evaluate('stepChats[0].answer.target_ply') == 31
        assert page.evaluate('stepChats[0].threadId') == 2
        assert page.evaluate('stepChats[0].sectionId') == 'consequences'
        expect(page.locator('#branch-1')).to_have_attribute('open', '')
        page.locator('#branch-1 > summary').click()
        expect(page.locator('#branch-1')).not_to_have_attribute('open', '')
        page.locator('#step-ask-2-0').fill('¿Qué alternativa era mejor?')
        page.locator('#step-send-2-0').click()
        expect(page.locator('#branch-2')).to_be_visible()
        expect(page.locator('.explanation-branch .explanation-branch')).to_have_count(0)
        expect(page.locator('#step-ask-2-0')).to_have_value('')

        page.reload()
        expect(page.locator('#t-2 .explanation-section')).to_have_count(4)
        expect(page.locator('#branch-1')).not_to_have_attribute('open', '')
        expect(page.locator('#branch-2')).to_have_attribute('open', '')
        assert page.locator('#t-2 [id]').evaluate_all('(els)=>els.map(e=>e.id)').__contains__('step-ask-2-0')
        expect(page.locator('#deepen-2-0')).to_have_attribute('aria-expanded', 'true')

        # A variant belongs to its own answer even when another thread is selected.
        page.locator('#tree [data-thread="1"]').click()
        page.locator('#answer-line-2-0').click()
        expect(page.locator('#mode-bar')).to_be_visible()
        assert page.evaluate('state.line.base') == 30
        page.keyboard.press('Escape')
        expect(page.locator('#branch-2')).to_be_visible()

        page.locator('#tree [data-thread="2"]').click()
        for index in (0,):
            if page.locator(f'#deepen-2-{index}').get_attribute('aria-expanded') == 'true':
                page.locator(f'#deepen-2-{index}').click()
        page.screenshot(path=str(OUT/'iajedrez-timeline-desktop.png'))

        page.set_viewport_size({'width': 390, 'height': 844})
        page.locator('[data-panel="right-panel"]').click()
        expect(page.locator('#deepen-2-0')).to_be_visible()
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
        assert page.locator('#board').bounding_box()['width']>=140
        screenshot = (OUT/'iajedrez-timeline-mobile.png')
        page.screenshot(path=str(screenshot))

        # Study-specific persistence must not leak into another game.
        page.goto('http://localhost:8765/?game=gemini&suggestions=0')
        expect(page.locator('.initial-overview')).to_be_visible()
        expect(page.locator('.conv-item')).to_have_count(0)
        assert not errors, errors
        browser.close()
        print('OK: semántica, disclosure, ramas independientes, contexto, persistencia, variantes, IDs y móvil')


if __name__ == '__main__':
    run()
