"""Quality in timeline nodes: geometry, both lanes, queries and keyboard actions."""
from pathlib import Path
from urllib.parse import urlsplit
import shutil
import sys
from playwright.sync_api import sync_playwright, expect

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app import app
from fastapi.testclient import TestClient


def run():
    with TestClient(app) as client, sync_playwright() as p:
        browser = p.chromium.launch(executable_path=shutil.which('google-chrome'))
        page = browser.new_page(viewport={'width': 1440, 'height': 1000})
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))

        def route(route):
            req = route.request
            url = urlsplit(req.url)
            if url.hostname != 'localhost':
                route.abort()
                return
            headers = {'Content-Type': req.headers['content-type']} if 'content-type' in req.headers else {}
            response = client.request(req.method, url.path + ('?' + url.query if url.query else ''), content=req.post_data, headers=headers)
            route.fulfill(status=response.status_code, body=response.content, content_type=response.headers.get('content-type', 'text/plain'))

        page.route('**/*', route)

        def black_annotations_fixture():
            # Saved interview evidence covers white. Exercise black rendering
            # with explicit presentation-only annotations, not engine claims.
            page.evaluate("""()=>{window.originalReportRows=report.rows.slice();for(const [ply,kind] of [[2,'Error grave'],[4,'Error'],[6,'Imprecisión']]){if(!report.rows.some(r=>r.ply===ply))report.rows.push({ply,kind,priority:100});}renderTree();}""")

        def geometry():
            return page.evaluate("""()=>[...document.querySelectorAll('#tree .annotated-move')].every(e=>{
              const b=e.querySelector('.tree-node-badge'),r=b.getBoundingClientRect(),s=e.querySelector('.move-san').getBoundingClientRect(),rail=document.querySelector('#tree').getBoundingClientRect(),rival=e.classList.contains('rival-move');
              return Math.abs(r.width-20)<.1&&Math.abs(r.height-20)<.1&&Math.abs(r.y+r.height/2-s.y-s.height/2)<1&&Math.abs(r.x+r.width/2-(rival?rail.right-1:rail.left+1))<1&&getComputedStyle(b).borderRadius==='50%'&&getComputedStyle(e,'::before').content==='none'&&(rival?r.left>s.right:r.right<s.left);
            })""")

        page.goto('http://localhost:8765/?game=entrevista&jugador=blancas')
        page.wait_for_function('window.IAjedrezViewState && document.querySelector(".tree-node-badge")')
        black_annotations_fixture()
        assert geometry()
        assert page.evaluate("""()=>{const h=document.querySelector('.tree-lanes').getBoundingClientRect(),r=document.querySelector('#tree').getBoundingClientRect();return h.left<=r.left-13&&h.right>=r.right+13;}""")
        for severity, symbol, name in [('grave', '??', 'Error grave'), ('error', '?', 'Error'), ('inacc', '?!', 'Imprecisión')]:
            badge = page.locator('.tree-node-badge.sev-' + severity).first
            expect(badge).to_have_text(symbol)
            expect(badge).to_have_attribute('title', name)
            assert badge.get_attribute('aria-label').startswith(name + ' de ')
            expected_color = {'grave': 'rgb(143, 29, 42)', 'error': 'rgb(240, 137, 44)', 'inacc': 'rgb(248, 224, 124)'}[severity]
            assert page.locator('.tree-node-badge.sev-' + severity).evaluate_all('(es,c)=>es.every(e=>getComputedStyle(e).backgroundColor===c)', expected_color)
        assert page.locator('.white-move.annotated-move').count() > 0
        assert page.locator('.black-move.annotated-move').count() > 0
        assert page.locator('#tree .flag:not(.tree-node-badge)').count() == 0
        for color, background in [('white-move', 'rgb(255, 255, 255)'), ('black-move', 'rgb(23, 28, 36)')]:
            dot = page.locator(f'#tree .{color}:not(.annotated-move)').first
            assert dot.evaluate("(e,bg)=>getComputedStyle(e,'::before').backgroundColor===bg&&parseFloat(getComputedStyle(e,'::before').width)<=10", background)
        page.evaluate('report.rows=originalReportRows;renderTree()')

        # The badge retains the existing selection action and works by keyboard.
        badge = page.locator('.tree-node-badge[data-error-ply="31"]')
        badge.focus()
        page.keyboard.press('Enter')
        expect(page.locator('#tree [data-ply="31"]')).to_have_attribute('aria-current', 'step')
        assert page.evaluate('focusPly()===31')
        assert page.locator('.selected .tree-node-badge').evaluate("e=>getComputedStyle(e).boxShadow!=='none'")
        page.locator('#question').fill('¿Por qué 16. e4 fue un error grave?')
        page.locator('#question').press('Enter')
        expect(page.locator('#t-1')).to_be_visible()
        expect(page.locator('#current-move')).to_have_text('Antes de 16. e4')
        assert page.evaluate('currentPosition().fen===game.positions[30].fen')
        entry = page.locator('#tree .tree-entry.selected')
        expect(entry.locator('.move-san')).to_contain_text('16. e4')
        expect(entry.locator('.rev-mark')).to_have_text('✓')
        expect(entry.locator('.query-count')).to_have_text('1 consulta')
        expect(entry.locator('[data-thread="1"]')).to_have_count(1)
        assert geometry()
        assert entry.locator('.move-san').evaluate("e=>getComputedStyle(e).whiteSpace==='nowrap'&&e.getBoundingClientRect().height<30")
        assert entry.locator('.query-count').bounding_box()['y'] >= entry.locator('.tree-move-row').bounding_box()['y'] + entry.locator('.tree-move-row').bounding_box()['height']
        assert entry.locator('.tree-move-row').bounding_box()['y'] >= page.locator('.tree-lanes').bounding_box()['y'] + page.locator('.tree-lanes').bounding_box()['height']
        page.screenshot(path='/tmp/opencode/iajedrez-iteracion3-desktop.png')
        page.locator('#question').fill('¿Qué amenaza plantea Txc3 tras 16. e4?')
        page.locator('#question').press('Enter')
        expect(page.locator('#t-2')).to_be_visible()
        expect(page.locator('#tree .query-count')).to_have_text('2 consultas')
        page.locator('#next').click()
        page.locator('#tree [data-thread="1"]').click()
        expect(page.locator('#current-move')).to_have_text('Antes de 16. e4')
        expect(page.locator('#tree .query-count')).to_have_text('2 consultas')

        page.set_viewport_size({'width': 390, 'height': 844})
        page.locator('[data-panel="tree-panel"]').click()
        page.evaluate('revealSelection()')
        assert geometry()
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
        page.screenshot(path='/tmp/opencode/iajedrez-iteracion3-mobile.png')
        # Choosing black mirrors the columns without changing annotation colors.
        page.set_viewport_size({'width': 1440, 'height': 1000})
        page.goto('http://localhost:8765/?game=entrevista&jugador=negras')
        page.wait_for_function('window.IAjedrezViewState && document.querySelector(".tree-node-badge")')
        black_annotations_fixture()
        page.wait_for_function('document.querySelector(".black-move.player-move .tree-node-badge")')
        assert geometry()
        assert not errors, errors
        browser.close()
        print('OK: badges circulares en ambos nodos, colores/símbolos, foco/selección, ✓, consultas, sticky, móvil y cambio de bando')


if __name__ == '__main__':
    run()
