"""Modo comparación paso a paso (?comparison=1): tableros sincronizados, línea corta, interruptor,
cierre «¿Ya lo entiendes?», eventos de evaluación y ausencia total de cambios sin el flag."""
from pathlib import Path
from urllib.parse import urlsplit
import sys
from playwright.sync_api import sync_playwright, expect
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app import app
from fastapi.testclient import TestClient

QUESTION = '¿Por qué 16. e4 fue un error?'


def run():
    with TestClient(app) as client, sync_playwright() as p:
        browser = p.chromium.launch()
        errors = []

        def route(route):
            req = route.request
            url = urlsplit(req.url)
            if url.hostname != 'localhost':
                return route.abort()
            headers = {'Content-Type': req.headers['content-type']} if 'content-type' in req.headers else {}
            r = client.request(req.method, url.path + ('?' + url.query if url.query else ''), content=req.post_data, headers=headers)
            route.fulfill(status=r.status_code, body=r.content, content_type=r.headers.get('content-type', 'text/plain'))

        def open_page(query):
            page = browser.new_page(viewport={'width': 1440, 'height': 900})
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.route('**/*', route)
            page.goto('http://localhost:8765/?game=entrevista' + query)
            page.wait_for_function('window.IAjedrezViewState && document.querySelector(".move-pair")')
            return page

        def ask(page, question, thread):
            page.locator('#question').fill(question)
            page.locator('#question').press('Enter')
            expect(page.locator(f'#t-{thread}')).to_be_visible()
            page.wait_for_function('!busy')

        def indices(page):
            return page.evaluate("[...document.querySelectorAll('#t-1 .cmp-side')].map(e=>Number(e.dataset.index))")

        def square(page, side, sq):
            return page.locator(f'#t-1 .cmp-{side} [data-square="{sq}"]').inner_text()

        # ---------- Sin el flag: la interfaz es la de siempre ----------
        plain = open_page('')
        assert plain.evaluate('ComparisonUI.enabled') is False
        ask(plain, QUESTION, 1)
        expect(plain.locator('[class*="cmp-"]')).to_have_count(0)
        expect(plain.locator('#t-1 .explanation-title')).to_have_text(['Qué cambia en la posición', 'Mejor alternativa y por qué', 'Evaluación como referencia', 'Compruébalo en el tablero'])
        before = plain.evaluate('state.cursor')
        plain.locator('body').click(position={'x': 5, 'y': 5})
        plain.keyboard.press('ArrowRight')
        plain.wait_for_function('!busy')
        assert plain.evaluate('state.cursor') != before, 'sin el flag, → sigue moviendo la partida'
        plain.close()

        # ---------- Con el flag ----------
        page = open_page('&comparison=1')
        ask(page, QUESTION, 1)
        card = page.locator('#t-1 .cmp-card')
        expect(card).to_be_visible()
        expect(card.locator('.cmp-side')).to_have_count(2)
        expect(card.locator('.cmp-side figcaption b')).to_have_text(['Tu jugada', 'Alternativa'])
        assert card.evaluate('e=>!e.closest("[data-evaluation-ui]")')
        assert indices(page) == [1, 1]
        cursor = page.evaluate('state.cursor')

        # Sincronía: botones y teclas mueven los dos tableros a la vez; la partida no se mueve.
        card.focus()
        for expected in [2, 3, 4, 4]:
            page.keyboard.press('ArrowRight')
            assert indices(page) == [expected, expected]
        expect(card.locator('.cmp-count')).to_have_text('Paso 4 de 4')
        page.keyboard.press('ArrowLeft')
        assert indices(page) == [3, 3]
        page.locator('#t-1 [data-cmp-step="-1"]').click()
        assert indices(page) == [2, 2]
        assert page.evaluate('state.cursor') == cursor

        # Partida real por defecto: …dxe4 en e4; con el interruptor, el motor: …Txc3 en c3.
        assert square(page, 'played', 'e4') == '♟'
        expect(card.locator('[data-cmp-tag]')).to_contain_text('lo que pasó en la partida (…dxe4)')
        page.locator('#t-1 [data-cmp-rival]').check()
        assert indices(page) == [2, 2]
        assert square(page, 'played', 'c3') == '♜'
        expect(page.locator('#t-1 [data-cmp-tag]')).to_contain_text('prefiere el motor (…Txc3)')
        assert square(page, 'best', 'e4') == '♞'
        page.locator('#t-1 [data-cmp-rival]').uncheck()

        # Cada paso: una frase de 25 palabras como máximo y un número de material por tablero.
        def check_steps():
            for step in range(0, 5):
                page.evaluate(f'ComparisonUI.state(1).step={step};document.getElementById("cmp-1").outerHTML=ComparisonUI.card(threads[0])')
                sentences = page.locator('#t-1 .cmp-sentence').all_inner_texts()
                assert len(sentences) == 2 and all(0 < len(s.split()) <= 25 for s in sentences), sentences
                assert not any(page.evaluate('s=>ComparisonCore.hasNotationChain(s)', s) for s in sentences), sentences
                expect(page.locator('#t-1 .cmp-mat')).to_have_count(2)
                assert all(t.startswith('Material ') for t in page.locator('#t-1 .cmp-mat').all_inner_texts())
        check_steps()
        expect(page.locator('#t-1 .cmp-mat').first).to_have_text('Material −3')

        # Recorte del panel: evaluación plegada, «Qué cambia» en 2 frases y sin notación en cadena.
        expect(page.locator('#t-1 details.cmp-fold')).to_have_count(1)
        assert page.locator('#t-1 details.cmp-fold').evaluate('e=>!e.open')
        consequences = page.locator('#t-1 [data-section-id="consequences"] .explanation-copy').inner_text()
        assert len(page.evaluate('t=>ComparisonCore.sentencesOf(t)', consequences)) <= 2, consequences
        for text in page.locator('#t-1 .explanation-timeline .explanation-copy').all_inner_texts():
            assert not page.evaluate('t=>ComparisonCore.hasNotationChain(t)', text), text
        expect(page.locator('#t-1 .cmp-eval')).to_contain_text('Valores desde blancas')

        # Línea corta: la alternativa se queda en su última posición con «Fin de la línea».
        page.evaluate("""()=>{const row=report.rows.find(r=>r.ply===31);window.savedBest=row.best.pv;row.best.pv=row.best.pv.slice(0,2);ComparisonUI.state(1).step=1;render();}""")
        card = page.locator('#t-1 .cmp-card')
        card.focus()
        page.keyboard.press('ArrowRight')
        page.keyboard.press('ArrowRight')
        assert indices(page) == [3, 2]
        expect(page.locator('#t-1 .cmp-best .cmp-end')).to_have_text('Fin de la línea')
        expect(page.locator('#t-1 .cmp-played .cmp-end')).to_have_count(0)
        page.evaluate('report.rows.find(r=>r.ply===31).best.pv=window.savedBest;render()')

        # «¿Ya lo entiendes?»: más simple, sí y otro paso.
        normal = page.locator('#t-1 .cmp-sentence').all_inner_texts()
        page.locator('#t-1 [data-cmp-answer="mas_simple"]').click()
        simple = page.locator('#t-1 .cmp-sentence').all_inner_texts()
        assert simple != normal and all(len(s.split()) <= len(n.split()) for s, n in zip(simple, normal)), (normal, simple)
        page.locator('#t-1 [data-cmp-answer="si"]').click()
        expect(page.locator('#t-1 .cmp-close.done')).to_be_visible()
        assert not errors, errors
        page.close()

        # ---------- Eventos con evaluation=1 ----------
        page = open_page('&comparison=1&evaluation=1')
        page.wait_for_function('window.EvaluationSemantic && IAjedrezEvaluation.ready()')
        page.evaluate('UsabilityStudy.begin({pid:"CMP",bando:"w",experiencia:"Fixture"});choosePlayer("w");render()')
        ask(page, QUESTION, 1)
        page.locator('#t-1 .cmp-card').focus()
        page.keyboard.press('ArrowRight')
        page.locator('#t-1 [data-cmp-rival]').check()
        page.locator('#t-1 [data-cmp-answer="mas_simple"]').click()
        page.locator('#t-1 [data-cmp-answer="si"]').click()
        page.locator('#t-1 [data-cmp-answer]').count()
        events = page.evaluate("IHCEvaluation.session.events.filter(e=>/^(comparacion|entendi)_/.test(e.event)).map(e=>[e.event,e.ply])")
        names = [e[0] for e in events]
        for name in ['comparacion_abierta', 'comparacion_paso', 'comparacion_interruptor', 'entendi_mas_simple', 'entendi_si']:
            assert name in names, (name, names)
        assert names.count('comparacion_abierta') == 1 and all(ply == 31 for _, ply in events)
        # «Muéstrame otro paso» abre el siguiente error con su propia tarjeta.
        page.evaluate('ComparisonUI.state(1).understood=null;render()')
        page.locator('#t-1 [data-cmp-answer="otro_paso"]').click()
        expect(page.locator('#t-2 .cmp-card')).to_be_visible()
        assert 'entendi_otro_paso' in page.evaluate("IHCEvaluation.session.events.map(e=>e.event)")
        assert not errors, errors
        browser.close()
        print('OK: tarjeta con flag, sincronía ← → y botones, partida intacta, interruptor, frases ≤25 palabras, material, recorte, línea corta, cierre, eventos y sin cambios sin el flag')


if __name__ == '__main__':
    run()
