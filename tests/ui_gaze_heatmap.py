"""Final gaze heatmap on the real UI; WebGazer camera predictions simulated."""
from pathlib import Path
import os
import tempfile
import csv
import json
import shutil
import struct
import sys
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from app import app
from fastapi.testclient import TestClient
from ui_eyetrack import MOCK
OUT = Path(os.getenv('IAJEDREZ_TEST_OUT', Path(tempfile.gettempdir()) / 'iajedrez-tests'))
OUT.mkdir(parents=True, exist_ok=True)

EXTRA = """
const setListener=webgazer.setGazeListener;
webgazer.setGazeListener=function(fn){setListener.call(this,data=>fn(window.usePoint?window.testPoint:data));};
webgazer.pause=function(){};webgazer.resume=async function(){};
"""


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
            if url.path == '/static/vendor/webgazer-3.5.3.js':
                route.fulfill(body=MOCK + EXTRA, content_type='application/javascript')
                return
            headers = {'Content-Type': req.headers['content-type']} if 'content-type' in req.headers else {}
            response = client.request(req.method, url.path + ('?' + url.query if url.query else ''), content=req.post_data, headers=headers)
            route.fulfill(status=response.status_code, body=response.content, content_type=response.headers.get('content-type', 'text/plain'))

        page.route('**/*', route)
        page.clock.install()
        page.goto('http://localhost:8765/?game=entrevista&evaluation=1&eyetrack=1&fitts=1&klm=1&debug=1&heatmap=1&pid=HEAT_TEST')
        page.locator('[data-choice="yes"]').click()
        expect(page.locator('.et-cal')).to_be_visible()
        assert page.locator('.et-heat,#gaze-review-stage').count() == 0
        for _ in range(9):
            page.clock.run_for(1000)
            for click in range(5):
                page.locator('.et-dot').click()
                if click < 4:
                    page.clock.run_for(400)
        assert page.evaluate('window.__gazeLog.length') == 0
        page.clock.run_for(15100)
        expect(page.locator('#et-state')).to_contain_text('Seguimiento activo')

        def look(selector,ms=1600):
            box = page.locator(selector).bounding_box()
            page.evaluate('(p)=>{window.usePoint=true;window.testPoint=p}', {'x': box['x']+70, 'y': box['y']+70})
            page.clock.run_for(ms)

        look('#board')
        assert page.evaluate('window.__gazeLog.some(s=>s.valid&&s.aoi==="tablero")')
        assert page.locator('.et-heat,#gaze-review-stage').count() == 0
        assert page.evaluate("(()=>{try{GazeHeatmap.open(IHCEvaluation.session);return false}catch{return true}})()")
        page.evaluate("async()=>{for(let i=0;i<5;i++)await ask('¿Cuánto valen las piezas?');document.querySelector('#results').scrollTop=0}")
        look('#results')
        page.evaluate("()=>{IHCEvaluation.putTask({id:'reading',name:'Lectura (fixture)',start:{type:'manual'},end:{type:'manual'},methods:[{id:'read',name:'Lectura',sequence:'M'}]});IHCEvaluation.startTask('reading','read')}")
        look('#results')
        page.evaluate("IHCEvaluation.finishTask('completada')")
        first = page.evaluate('window.__gazeLog.filter(s=>s.valid).at(-1)')
        page.evaluate("document.querySelector('#results').scrollTop=180")
        look('#results')
        second = page.evaluate('window.__gazeLog.filter(s=>s.valid).at(-1)')
        assert first['view_id'] != second['view_id'], page.evaluate("({scroll:document.querySelector('#results').scrollTop,height:document.querySelector('#results').clientHeight,full:document.querySelector('#results').scrollHeight,views:IHCEvaluation.session.gaze_views.views.map(v=>({id:v.id,scroll:v.scroll}))})")
        # A nested chips AOI can own the gaze point; compare the saved parent
        # scroll rather than assuming every point in #results is respuesta.
        assert page.evaluate('([a,b])=>{const views=IHCEvaluation.session.gaze_views.views,top=id=>views.find(v=>v.id===id).scroll.containers.find(c=>c.selector==="#results").top;return top(b)>top(a);}',[first['view_id'],second['view_id']])
        # Multiple gaze stops on the same unchanged view produce numbers and
        # arrows, without using mouse clicks as fixation samples.
        look('#board',800)
        look('#results',800)
        page.locator('#next').click()
        look('#board')
        assert page.evaluate('IHCEvaluation.session.gaze_views.views.some(v=>v.state.cursor===1)')
        page.set_viewport_size({'width':1200,'height':900})
        page.clock.run_for(1000)
        assert page.evaluate("window.__gazeLog.some(s=>s.invalid_reason==='viewport_cambio_requiere_recalibrar')")
        page.set_viewport_size({'width':1440,'height':1000})
        look('#board')

        # UI snapshots must not contain webcam elements or sensitive input values.
        page.evaluate("()=>{const p=document.createElement('input');p.type='password';p.value='SECRET_NEVER_STORE';document.querySelector('#results').append(p)}")
        look('#board')
        assert page.evaluate("[...IHCEvaluation.gazeContext.frames.values()].every(html=>!html.includes('SECRET_NEVER_STORE')&&!html.includes('webgazerVideoFeed'))")
        assert page.evaluate("window.__gazeLog.every(s=>s.phase==='evaluation'&&s.session_id===IHCEvaluation.session.id)")
        assert page.evaluate('GazeHeatmapCore.analyse(IHCEvaluation.exportData(),{task:"reading"}).attention_ms') > 0

        # Archive fixture has no invented gaze samples; session filters cannot mix it.
        page.evaluate("EvaluationStore.save({version:1,id:'archive-empty',pid:'ARCHIVE',status:'finalizada',inicio_t:0,fin_t:1000,fitts:[],runs:[],tasks:[],eye:{gaze:[]}})")
        page.locator('[popovertarget="toolbar-menu"]').click()
        page.locator('#evaluation-open').click()
        page.locator('#hub-advanced > summary').click()
        page.locator('#evaluation-legacy-open').click()
        expect(page.locator('#gaze-review-controls')).to_have_count(0)
        page.get_by_role('button',name='Finalizar evaluación',exact=True).click()
        expect(page.locator('#gaze-review-controls')).to_be_visible()
        expect(page.locator('#gh-png')).to_be_enabled(timeout=15000)
        expect(page.locator('#gh-mode')).to_have_value('global')
        expect(page.locator('#gh-legend')).to_contain_text('escala logarítmica fija')
        expect(page.locator('#gh-warning')).to_contain_text('sin separar módulos')
        total_attention = page.evaluate('(GazeHeatmapCore.analyse(IHCEvaluation.exportData()).attention_ms/1000).toFixed(2)')
        expect(page.locator('#gh-quality')).to_contain_text('Atención estimada: ' + total_attention + ' s')
        expect(page.locator('#gh-view')).to_be_disabled()
        assert page.evaluate('window.cameraStops') == 1
        # Regresión: al abrir se ve el calor; recorrido/ambos son opcionales.
        expect(page.locator('#gh-layers')).to_have_value('heat')
        expect(page.locator('.gh-heatmap')).to_be_visible()
        expect(page.locator('.gh-scanpath')).to_be_hidden()
        assert page.evaluate("(()=>{const c=document.querySelector('.gh-heatmap');return c.getContext('2d').getImageData(0,0,c.width,c.height).data.some((v,i)=>i%4===3&&v>0)})()")
        count = page.evaluate('window.__gazeLog.length')
        page.clock.run_for(1000)
        assert page.evaluate('window.__gazeLog.length') == count
        assert page.evaluate('IHCEvaluation.capture.controller===null')
        assert page.evaluate('IHCEvaluation.session.gaze_views.views.length') >= 3
        page.locator('#gh-opacity').evaluate("el=>{el.value='35';el.dispatchEvent(new Event('input'))}")
        expect(page.locator('.gh-heatmap')).to_have_css('opacity','0.35')
        page.locator('#gh-visible').uncheck()
        expect(page.locator('.gh-heatmap')).to_be_hidden()
        page.locator('#gh-visible').check()

        with page.expect_download(timeout=20000) as event:
            page.locator('#gh-png').click()
        png = Path(event.value.path()).read_bytes()
        assert png[:8] == b'\x89PNG\r\n\x1a\n'
        width, height = struct.unpack('>II',png[16:24])
        assert width == 1440 and height >= 1100  # vista 1000 px + pie de leyendas
        (OUT/'iajedrez-final-gaze.png').write_bytes(png)
        scrolled_id = page.evaluate("IHCEvaluation.session.gaze_views.views.find(v=>v.scroll.containers.some(c=>c.selector==='#results'&&c.top>=180)).id")
        page.locator('#gh-mode').select_option('pixels')
        page.locator('#gh-view').select_option(scrolled_id)
        expect(page.locator('#gh-png')).to_be_enabled()
        with page.expect_download(timeout=20000) as event:
            page.locator('#gh-png').click()
        (OUT/'iajedrez-scrolled-gaze.png').write_bytes(Path(event.value.path()).read_bytes())
        page.locator('#gh-layers').select_option('scan')
        expect(page.locator('.gh-heatmap')).to_be_hidden()
        expect(page.locator('.gh-scanpath')).to_be_visible()
        expect(page.locator('#gh-scan-info')).not_to_contain_text('0 fijaciones')
        assert page.evaluate("document.querySelector('.gh-scanpath').getContext('2d').getImageData(0,0,1440,1000).data.some((v,i)=>i%4===3&&v>0)")
        with page.expect_download(timeout=20000) as event:
            page.locator('#gh-png').click()
        (OUT/'iajedrez-scanpath.png').write_bytes(Path(event.value.path()).read_bytes())
        with page.expect_download() as event:
            page.locator('#gh-fixations-csv').click()
        with Path(event.value.path()).open(encoding='utf-8-sig') as handle:
            fixation_rows=list(csv.DictReader(handle))
        assert fixation_rows and all(float(r['duration_ms'])>=150 for r in fixation_rows)
        assert all(r['view_id']==scrolled_id and r['kind']=='estimated_fixation' for r in fixation_rows)
        page.locator('#gh-layers').select_option('both')
        expect(page.locator('.gh-heatmap')).to_be_visible()
        with page.expect_download(timeout=20000) as event:
            page.locator('#gh-png').click()
        (OUT/'iajedrez-heatmap-scanpath.png').write_bytes(Path(event.value.path()).read_bytes())
        with page.expect_download() as event:
            page.locator('#gh-csv').click()
        with Path(event.value.path()).open(encoding='utf-8-sig') as handle:
            rows = list(csv.DictReader(handle))
        assert rows and 'raw_x' in rows[0] and 'container_content_y' in rows[0]
        assert all(row['phase'] == 'evaluation' for row in rows)
        assert {row['session_id'] for row in rows} == {page.evaluate('IHCEvaluation.session.id')}

        page.locator('#gh-task').select_option('task:reading')
        expect(page.locator('#gh-quality')).not_to_contain_text('· 0 muestras válidas')
        page.locator('#gh-mode').select_option('regions')
        expect(page.locator('#gh-legend')).to_contain_text('por región')
        expect(page.locator('#gh-layers')).to_be_disabled()
        expect(page.locator('.gh-scanpath')).to_be_hidden()
        session_id = page.evaluate('IHCEvaluation.session.id')
        page.locator('#gh-session').select_option('archive-empty')
        expect(page.locator('#gh-quality')).to_contain_text('· 0 muestras válidas')
        expect(page.locator('#gaze-review-stage')).to_be_hidden()
        page.locator('#gh-session').select_option(session_id)
        expect(page.locator('#gh-png')).to_be_enabled()
        # Recorded viewport coordinates scale as a unit, never get reprojected
        # onto the differently sized, live application underneath.
        page.set_viewport_size({'width':390,'height':844})
        expect(page.locator('.gh-heatmap')).to_have_attribute('width','1440')
        assert page.evaluate("document.querySelector('.gh-scene').getBoundingClientRect().width<=innerWidth+1")
        page.evaluate('async()=>{await IHCEvaluation.gazeContext.flush()}')
        page.goto('http://localhost:8765/?game=entrevista&evaluation=1&pid=REVIEW_ONLY')
        page.wait_for_function('window.IHCEvaluation && window.GazeHeatmap && document.querySelector("#evaluation-open")')
        page.evaluate('(id)=>{IHCEvaluation.close({present:false});GazeHeatmap.open(EvaluationStore.loadAll().sessions.find(s=>s.id===id));}',session_id)
        expect(page.locator('#gh-png')).to_be_enabled(timeout=15000)
        expect(page.locator('#gh-quality')).not_to_contain_text('· 0 muestras válidas')
        assert not errors, errors
        browser.close()
        print('OK: mapa solo al finalizar, dwell temporal, vistas/scroll/estado, PNG real, CSV, privacidad, filtros y coexistencia IHC')


if __name__ == '__main__':
    run()
