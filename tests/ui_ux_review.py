"""User-feedback regressions on the real page and API (saved engine evidence)."""
from pathlib import Path
from urllib.parse import urlsplit
import shutil
import sys
from playwright.sync_api import sync_playwright, expect

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from app import app
from fastapi.testclient import TestClient

def run():
    with TestClient(app) as client, sync_playwright() as p:
        browser=p.chromium.launch(executable_path=shutil.which('google-chrome'))
        page=browser.new_page(viewport={'width':1440,'height':1000})
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        def route(route):
            req=route.request;url=urlsplit(req.url)
            if url.hostname!='localhost':
                route.abort();return
            headers={'Content-Type':req.headers['content-type']} if 'content-type' in req.headers else {}
            response=client.request(req.method,url.path+('?' + url.query if url.query else ''),content=req.post_data,headers=headers)
            route.fulfill(status=response.status_code,body=response.content,content_type=response.headers.get('content-type','text/plain'))
        page.route('**/*',route)
        page.add_init_script("localStorage.setItem('iajedrez:reviewed:entrevista','[11,31]')")
        page.goto('http://localhost:8765/?game=entrevista')
        page.wait_for_function('window.IAjedrezViewState && game')
        page.locator('#tree [data-ply="31"]').click()
        assert page.evaluate('reviewed.size')==0
        page.locator('#question').fill('¿Por qué 5. Ag5 fue un error?')
        page.locator('#question').press('Enter')
        expect(page.locator('#current-move')).to_have_text('Antes de 5. Ag5')
        expect(page.locator('#composer-context')).to_contain_text('5. Ag5')
        assert page.evaluate('[...reviewed]')==[9]
        expect(page.locator('.progress-total')).to_have_attribute('title',__import__('re').compile('Navegar por el tablero no cuenta'))
        expect(page.locator('#tree [data-ply="9"]')).to_have_attribute('aria-current','step')
        assert page.evaluate('currentPosition().fen===game.positions[8].fen')
        expect(page.locator('#t-1 .explanation-title')).to_have_text(['Qué cambia en la posición','Mejor alternativa y por qué','Evaluación como referencia','Compruébalo en el tablero'])
        expect(page.locator('#t-1 .explanation-copy').first).to_contain_text('imprecisión, no un error grave')
        expect(page.locator('#board [data-arrow="played-arrow"]')).to_have_count(1)
        expect(page.locator('#board [data-arrow="reply-arrow"]')).to_have_count(1)
        page.locator('#last').click()
        page.evaluate('render();render();render()')
        assert page.evaluate('[...reviewed]')==[9]
        assert page.evaluate("localStorage.getItem('iajedrez:reviewed:entrevista')")=='[11,31]'
        page.locator('#tree [data-thread="1"]').click()
        expect(page.locator('#current-move')).to_have_text('Antes de 5. Ag5')
        page.locator('#last').click()
        page.locator('#t-1 .section-position').first.click()
        expect(page.locator('#current-move')).to_have_text('Antes de 5. Ag5')
        page.locator('#t-1 [data-answer-line]').first.click()
        assert page.evaluate('state.line.base===8 && state.line.offset===0')
        page.locator('#next').click()
        assert page.evaluate('state.line.offset===1')
        page.locator('#prev').click()
        assert page.evaluate('state.line.offset===0')
        page.keyboard.press('Escape')
        expect(page.locator('#composer-context')).to_contain_text('5. Ag5')
        page.locator('#deepen-1-0').click()
        page.locator('#step-ask-1-0').fill('¿Qué alternativa era mejor?')
        page.locator('#step-send-1-0').click()
        expect(page.locator('#branch-1')).to_be_visible()
        assert page.evaluate("stepChats[0].answer.novelty_checked && stepChats[0].answer.paragraphs.every(p=>!threads[0].answer.paragraphs.includes(p))")
        page.locator('[data-player="b"]').click()
        expect(page.locator('.player-name').first).to_contain_text('Kuanynsh · Tú')
        expect(page.locator('#player-context')).to_contain_text('sin análisis; no significa que no haya errores')
        expect(page.locator('#analyse-side')).to_be_visible()
        assert page.evaluate('errorRows().length')==0
        page.locator('#review-side').select_option('rival')
        assert page.evaluate('errorRows().every(r=>r.ply%2===1) && progressTotals.done===1')
        expect(page.locator('#move-subtitle')).to_contain_text('ventaja')
        page.reload()
        expect(page.locator('.player-name').first).to_contain_text('Kuanynsh · Tú')
        assert page.evaluate('userColor')=='b'
        assert not errors,errors
        browser.close()
        print('OK: consulta explícita, contexto, posición previa, hilos, secciones, flechas y variantes')

if __name__=='__main__':
    run()
