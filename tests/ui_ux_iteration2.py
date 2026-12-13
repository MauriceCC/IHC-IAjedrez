"""Second user-feedback iteration, real UI/API with saved Stockfish evidence."""
from pathlib import Path
from urllib.parse import urlsplit
import re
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
        errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        def route(route):
            req=route.request;url=urlsplit(req.url)
            if url.hostname!='localhost':route.abort();return
            headers={'Content-Type':req.headers['content-type']} if 'content-type' in req.headers else {}
            response=client.request(req.method,url.path+('?' + url.query if url.query else ''),content=req.post_data,headers=headers)
            route.fulfill(status=response.status_code,body=response.content,content_type=response.headers.get('content-type','text/plain'))
        page.route('**/*',route)
        page.goto('http://localhost:8765/?game=entrevista&jugador=blancas')
        page.locator('#tree [data-ply="31"]').click()
        page.locator('#question').fill('¿Por qué 16. e4 fue un error grave?')
        page.locator('#question').press('Enter')
        expect(page.locator('#t-1')).to_be_visible()
        expect(page.locator('#current-move')).to_have_text('Antes de 16. e4')
        expect(page.locator('#composer-context')).to_contain_text('16. e4')
        expect(page.locator('.player-name').last).to_contain_text('Timmy-t · Tú')
        assert page.evaluate('currentPosition().fen===game.positions[30].fen && focusPly()===31 && reviewed.size===1')
        causal=page.locator('#t-1 .explanation-copy').first
        expect(causal).to_contain_text('eliminar un defensor')
        expect(causal).to_contain_text('ataque doble')
        expect(causal).to_contain_text('En la partida tu rival jugó dxe4')
        expect(causal).to_contain_text('Txc3')
        assert not re.search('lleva tu|Compara ese recurso|ocupa e4',causal.inner_text())
        expect(page.locator('#t-1 .explanation-copy').nth(2)).to_contain_text('-1 punto con e4 y 0 puntos con Te2')
        expect(page.locator('#board [data-arrow]')).to_have_count(3)
        expect(page.locator('[data-arrow="reply-arrow"]')).to_have_attribute('stroke-dasharray','28 24')
        expect(page.locator('[data-arrow="reply-arrow"]')).to_have_attribute('stroke-linecap','butt')
        expect(page.locator('[data-arrow="opponent-arrow"]')).to_have_attribute('d','M350,350 L450,450')
        expect(page.locator('#board-mode-hint')).to_contain_text('Granate')
        expect(page.locator('#t-1 [data-deepen]')).to_have_count(1)
        expect(page.locator('#t-1 .followup-suggestions button')).to_have_count(3)
        row=page.locator('#tree .tree-entry.selected')
        expect(row.locator('.query-count')).to_have_text('1 consulta')
        assert row.locator('.query-count').bounding_box()['y']>=row.locator('.tree-error-link').bounding_box()['y']+row.locator('.tree-error-link').bounding_box()['height']
        assert row.locator('.move-san').evaluate("e=>getComputedStyle(e).whiteSpace==='nowrap'&&e.getBoundingClientRect().height<30")
        assert row.locator('.tree-move-row').bounding_box()['y']>=page.locator('.tree-lanes').bounding_box()['y']+page.locator('.tree-lanes').bounding_box()['height']
        assert page.locator('.tree-lanes').bounding_box()['y']<=page.locator('.tree-scroll').bounding_box()['y']+1
        assert not re.search('[♔♕♖♗♘♚♛♜♝♞]',' '.join(page.locator('#t-1 .explanation-copy').all_inner_texts()))
        page.screenshot(path='/tmp/opencode/iajedrez-iteracion2-desktop.png')
        expect(page.locator('#question')).to_have_attribute('placeholder',re.compile('amenaza plantea Txc3'))
        expect(page.locator('#autocomplete-ghost')).to_contain_text('amenaza plantea Txc3')
        page.locator('#question').press('Tab')
        expect(page.locator('#question')).to_have_value('¿Qué amenaza plantea Txc3 tras 16. e4?')
        page.locator('#question').press('Enter')
        expect(page.locator('#t-2')).to_be_visible()
        assert page.evaluate('threads[1].answer.novelty_checked && reviewed.size===1')
        expect(page.locator('#autocomplete-ghost')).to_contain_text('Cómo sigue la partida')
        page.locator('#ghost-accept').click()
        page.locator('#question').press('Enter')
        expect(page.locator('#t-3 .explanation-copy')).to_contain_text('El PGN continuó dxe4 Cxe4 Cxe4 Axe4')
        assert page.evaluate('reviewed.size')==1
        # Legacy branches from other sections remain accessible, without adding
        # another Profundizar control or discarding their stored content.
        page.evaluate("""()=>{stepChats.push({id:99,threadId:1,ply:31,step:1,sectionId:'alternative',question:'Detalle guardado anteriormente',answer:{target_ply:31,paragraphs:['Contenido anterior conservado.']}});sectionUI(threads[0],1).branches[99]=true;render();}""")
        expect(page.locator('#branch-99')).to_be_visible()
        expect(page.locator('#t-1 [data-deepen]')).to_have_count(1)
        page.reload()
        expect(page.locator('#branch-99')).to_be_visible()
        page.locator('#tree [data-thread="1"]').click()
        expect(page.locator('#current-move')).to_have_text('Antes de 16. e4')
        assert page.evaluate('reviewed.size')==1
        page.set_viewport_size({'width':390,'height':844})
        page.locator('[data-panel="right-panel"]').click()
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
        assert page.locator('#board').bounding_box()['width']>=140
        page.screenshot(path='/tmp/opencode/iajedrez-iteracion2-mobile.png')
        assert not errors,errors
        browser.close()
        print('OK: causalidad e4, motor/PGN, tres flechas, sugerencias nuevas, un Profundizar, historial y layout')

if __name__=='__main__':run()
