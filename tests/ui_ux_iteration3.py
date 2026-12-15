"""Lista de jugadas: colores de bando, prompt «Señala mis errores e imprecisiones.», consultas y teclado."""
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

        SIDE = {'white-move': ('rgb(255, 255, 255)', 'rgb(30, 40, 52)'), 'black-move': ('rgb(23, 28, 36)', 'rgb(255, 255, 255)')}
        MARK = {'grave': ('rgb(143, 29, 42)', 'rgb(255, 255, 255)'), 'error': ('rgb(240, 137, 44)', 'rgb(30, 40, 52)'), 'inacc': ('rgb(248, 224, 124)', 'rgb(30, 40, 52)')}

        def cell_colors(selector):
            return page.locator(selector).first.evaluate("e=>{const s=getComputedStyle(e);return [s.backgroundColor,s.color]}")

        page.goto('http://localhost:8765/?game=entrevista&jugador=blancas')
        page.wait_for_function('window.IAjedrezViewState && document.querySelector(".move-pair")')
        page.evaluate('setErrorsMarked(false);renderTree()')
        # Por defecto: cada casilla con el color de su bando y sin icono de calificación.
        black_annotations_fixture()
        assert page.locator('#tree .annotated-move, #tree .tree-node-badge, #tree .mark-legend').count() == 0
        for color, colors in SIDE.items():
            assert cell_colors(f'#tree .move-pair .{color} .tree-move-row') == list(colors)
        expect(page.locator('#tree .move-pair').first.locator('.move-no')).to_have_text('1.')
        assert page.locator('#tree [data-ply="1"] .fig-pawn').count() == 1
        page.evaluate('report.rows=originalReportRows;renderTree()')

        # El prompt precalculado colorea solo las jugadas del usuario, sin icono, y responde en el panel.
        page.locator('#preset-errors').click()
        expect(page.locator('#t-1')).to_be_visible()
        expect(page.locator('#t-1')).to_contain_text('Errores graves (??): 16. e4')
        expect(page.locator('#tree .mark-legend')).to_be_visible()
        assert page.locator('#tree .black-move.annotated-move').count() == 0
        assert page.locator('#tree .tree-node-badge').count() == 0
        for sev, colors in MARK.items():
            assert page.locator(f'#tree .mark-{sev}').count() > 0
            assert cell_colors(f'#tree .move-pair .mark-{sev} .tree-move-row') == list(colors)
        expect(page.locator('#tree .mark-grave [data-ply="31"]')).to_have_attribute('title', 'Error grave')
        expect(page.locator('#tree [data-ply="31"] .sr-only').last).to_have_text(', error grave')

        # La casilla coloreada conserva la acción de selección y funciona con teclado.
        page.locator('#tree [data-ply="31"]').focus()
        page.keyboard.press('Enter')
        expect(page.locator('#tree [data-ply="31"]')).to_have_attribute('aria-current', 'step')
        assert page.evaluate('focusPly()===31')
        page.locator('#question').fill('¿Por qué 16. e4 fue un error grave?')
        page.locator('#question').press('Enter')
        expect(page.locator('#t-2')).to_be_visible()
        expect(page.locator('#current-move')).to_have_text('Antes de 16. e4')
        assert page.evaluate('currentPosition().fen===game.positions[30].fen')
        entry = page.locator('#tree .tree-entry.selected')
        expect(entry.locator('.move-san')).to_contain_text('e4')
        expect(entry.locator('.move-san .fig-pawn')).to_have_count(1)
        expect(entry.locator('.rev-mark')).to_have_text('✓')
        expect(entry.locator('.query-count')).to_have_text('1 consulta')
        expect(page.locator('#tree .pair-queries[data-for-ply="31"] [data-thread="2"]')).to_have_count(1)
        assert entry.locator('.move-san').evaluate("e=>getComputedStyle(e).whiteSpace==='nowrap'&&e.getBoundingClientRect().height<30")
        assert entry.locator('.query-count').bounding_box()['y'] >= entry.locator('.tree-move-row').bounding_box()['y'] + entry.locator('.tree-move-row').bounding_box()['height']
        assert entry.locator('.tree-move-row').bounding_box()['y'] >= page.locator('.tree-lanes').bounding_box()['y'] + page.locator('.tree-lanes').bounding_box()['height']
        page.screenshot(path='/tmp/opencode/iajedrez-iteracion3-desktop.png')
        page.locator('#question').fill('¿Qué amenaza plantea Txc3 tras 16. e4?')
        page.locator('#question').press('Enter')
        expect(page.locator('#t-3')).to_be_visible()
        expect(page.locator('#tree .move-pair .query-count')).to_have_text('2 consultas')
        page.locator('#next').click()
        page.locator('#tree [data-thread="2"]').click()
        expect(page.locator('#current-move')).to_have_text('Antes de 16. e4')

        # Los colores se conservan al recargar y se pueden quitar.
        page.reload()
        page.wait_for_function('window.IAjedrezViewState && document.querySelector(".move-pair")')
        assert page.locator('#tree .mark-grave').count() > 0
        page.locator('#tree [data-clear-marks]').click()
        assert page.locator('#tree .annotated-move').count() == 0

        page.set_viewport_size({'width': 390, 'height': 844})
        page.locator('[data-panel="tree-panel"]').click()
        page.evaluate('revealSelection()')
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
        page.screenshot(path='/tmp/opencode/iajedrez-iteracion3-mobile.png')
        # Con negras, el prompt marca las jugadas de negras.
        page.set_viewport_size({'width': 1440, 'height': 1000})
        page.goto('http://localhost:8765/?game=entrevista&jugador=negras')
        page.wait_for_function('window.IAjedrezViewState && document.querySelector(".move-pair")')
        black_annotations_fixture()
        page.evaluate('setErrorsMarked(true);renderTree()')
        assert page.locator('#tree .black-move.annotated-move').count() == 3
        assert page.locator('#tree .white-move.annotated-move').count() == 0
        assert not errors, errors
        browser.close()
        print('OK: lista N. blancas/negras sin iconos, prompt que colorea errores, colores, selección, ✓, consultas, persistencia, móvil y bando negro')


if __name__ == '__main__':
    run()
