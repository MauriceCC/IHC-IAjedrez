"""Real UI clicks, synthetic gaze: decoration must not split cumulative heat."""
from pathlib import Path
from urllib.parse import urlsplit
import shutil
import sys
from playwright.sync_api import sync_playwright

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
        page.clock.install()
        page.goto('http://localhost:8765/?game=entrevista&evaluation=1&pid=VIEW_IDENTITY')
        page.wait_for_function('window.IHCEvaluation?.gazeContext')
        # No camera or invented participant measurements: samples are an explicit
        # fixture, generated through the real view-context API.
        page.evaluate("""()=>{
          const E=IHCEvaluation;E.session.methods.eye=true;E.session.eye={gaze:[]};
          window.sampleTimer=setInterval(()=>{const t=E.now(),c=E.gazeContext.context({x:350,y:300},t);E.session.eye.gaze.push({...c,t,x:350,y:300,valid:c.context_valid,rostro:true,segment:1,calibration_error_px:10,calibration_quality:'alta'});},50);
        }""")
        page.evaluate("ask('¿Por qué 16. e4 fue un error grave?')")
        page.clock.run_for(1000)

        def view():
            return page.evaluate('IHCEvaluation.session.eye.gaze.filter(s=>s.valid).at(-1).view_id')

        first = view()
        before = page.evaluate('GazeHeatmapCore.analyse(IHCEvaluation.session).attention_ms')
        count = page.evaluate('IHCEvaluation.session.gaze_views.views.length')
        # First click rerenders the reviewed counter, removing its pulse class.
        # Subsequent clicks alternate ordinary focus and reselect the same text.
        for selector in ['.explanation-copy', '#question', '.explanation-copy', '#question', '.explanation-copy']:
            page.locator(selector).first.click()
            page.clock.run_for(800)
            assert view() == first, (selector, first, view())
        assert page.evaluate('IHCEvaluation.session.gaze_views.views.length') == count
        assert page.evaluate('GazeHeatmapCore.analyse(IHCEvaluation.session).attention_ms') > before
        # Direct decoration changes do not even invalidate the context. The
        # saved DOM omits the pulse, while the live animation is left intact.
        page.evaluate("document.querySelector('.progress-chip').classList.add('pulse')")
        page.clock.run_for(60)
        assert page.evaluate('IHCEvaluation.gazeContext.context().context_valid')
        assert page.locator('.progress-chip.pulse').count() == 1
        assert page.evaluate("[...IHCEvaluation.gazeContext.frames.values()].every(html=>!html.includes(' pulse'))")
        page.evaluate("document.querySelector('.progress-chip').classList.remove('pulse')")
        page.clock.run_for(800)
        assert view() == first
        # Real content, scroll and board changes MUST still create separate views.
        page.locator('#question').fill('Una pregunta distinta')
        page.clock.run_for(800)
        typed = view()
        assert typed != first
        page.evaluate("document.querySelector('.explanation-copy p').textContent='Contenido nuevo visible; no debe recibir el mapa anterior.'")
        page.clock.run_for(800)
        content = view()
        assert content != typed
        page.evaluate("document.querySelector('.tree-scroll').scrollTop+=120")
        page.clock.run_for(800)
        scrolled = view()
        assert scrolled != content
        page.locator('#next').click()
        page.clock.run_for(800)
        assert view() != scrolled
        page.set_viewport_size({'width': 1200, 'height': 900})
        page.clock.run_for(800)
        resized = view()
        assert page.evaluate('(id)=>IHCEvaluation.session.gaze_views.views.find(v=>v.id===id).viewport.width', resized) == 1200
        # Cumulative heat still contains the first intervals; incompatible new
        # views never inherit those points. No raw samples are relabelled.
        assert page.evaluate("""id=>{const s=IHCEvaluation.session,a=GazeHeatmapCore.analyse(s),r={segments:[{wall_start_t:s.inicio_t,wall_end_t:IHCEvaluation.now(),media_start_ms:0,media_end_ms:IHCEvaluation.now()-s.inicio_t}]};return SessionReplayCore.heatPoints(a.points,r,IHCEvaluation.now(),id,'all',Infinity).length>0&&a.points.some(p=>p.view_id!==id);} """, first)
        page.evaluate('clearInterval(sampleTimer);IHCEvaluation.close({present:false})')
        assert not errors, errors
        browser.close()
        print('OK: clics y foco conservan calor; pulso decorativo ignorado; texto, scroll, tablero y viewport siguen separados')


if __name__ == '__main__':
    run()
