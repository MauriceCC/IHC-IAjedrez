"""Real calibration lifecycle + mocked display stream; reproduce Chrome bar resize."""
from pathlib import Path
from urllib.parse import urlsplit
import shutil
import sys
from playwright.sync_api import sync_playwright, expect

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from app import app
from fastapi.testclient import TestClient
from ui_eyetrack import MOCK
from ui_session_replay import MOCK as DISPLAY

def run():
    with TestClient(app) as client,sync_playwright() as p:
        browser=p.chromium.launch(executable_path=shutil.which('google-chrome'))
        page=browser.new_page(viewport={'width':1854,'height':927})
        errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        def route(route):
            req=route.request;url=urlsplit(req.url)
            if url.hostname!='localhost':route.abort();return
            if url.path=='/static/vendor/webgazer-3.5.3.js':
                route.fulfill(body=MOCK+"webgazer.pause=function(){};webgazer.resume=async function(){};"+DISPLAY,content_type='application/javascript');return
            headers={'Content-Type':req.headers['content-type']} if 'content-type' in req.headers else {}
            response=client.request(req.method,url.path+('?' + url.query if url.query else ''),content=req.post_data,headers=headers)
            route.fulfill(status=response.status_code,body=response.content,content_type=response.headers.get('content-type','text/plain'))
        page.route('**/*',route);page.clock.install()
        page.goto('http://localhost:8765/?game=entrevista&evaluation=1&eyetrack=1&record=1&pid=VIEWPORT')
        page.locator('[data-choice="yes"]').click()
        def calibrate():
            expect(page.locator('.et-cal')).to_be_visible()
            for _ in range(9):
                page.clock.run_for(1000)
                for i in range(5):
                    page.locator('.et-dot').click()
                    if i<4:page.clock.run_for(400)
            page.clock.run_for(16100)
            expect(page.locator('.et-cal')).to_have_count(0)
        calibrate()
        expect(page.locator('#recording-consent')).to_be_visible()
        page.locator('#recording-agree').check();page.locator('#recording-share').click()
        page.clock.run_for(1000)
        page.wait_for_function("IHCEvaluation.session.recording?.status==='grabando'")
        assert page.evaluate('EyeTracking.calibrationState.expected.height')==927
        page.set_viewport_size({'width':1854,'height':875})
        page.clock.run_for(800)
        expect(page.locator('#recording-recalibration')).to_be_visible()
        expect(page.locator('#recording-geometry')).to_contain_text('1854×927. Actual: 1854×875')
        assert page.evaluate("IHCEvaluation.session.recording.status==='pausada_calibracion'")
        assert page.evaluate("__gazeLog.some(s=>s.invalid_reason==='viewport_cambio_requiere_recalibrar')")
        page.keyboard.press('Control+Shift+K')
        expect(page.locator('.et-cal')).to_be_visible()
        calibration_start=page.evaluate('IHCEvaluation.now()')
        calibrate()
        page.wait_for_function("IHCEvaluation.session.recording.status==='grabando'")
        assert page.evaluate('EyeTracking.calibrationState.viewport_matches')
        assert page.evaluate('EyeTracking.calibrationState.expected.height')==875
        calibration_end=page.evaluate("__studyExport().eventos.filter(e=>e.event==='eyetrack_calibrated').at(-1).t")
        assert page.evaluate('([a,b])=>!__gazeLog.some(s=>s.t>=a&&s.t<b)',[calibration_start,calibration_end])
        page.clock.run_for(1600)
        assert page.evaluate('__gazeLog.some(s=>s.valid)')
        assert page.evaluate("__gazeLog.filter(s=>s.invalid_reason==='viewport_cambio_requiere_recalibrar').every(s=>!s.valid)")
        assert page.evaluate('GazeHeatmapCore.analyse(IHCEvaluation.exportData()).attention_ms')>0
        assert page.evaluate("IHCEvaluation.session.events.some(e=>e.event==='recording_requires_recalibration')")
        assert page.evaluate("document.documentElement.classList.contains('ihc-recording-safe')")
        page.evaluate('IHCEvaluation.close({present:false})')
        page.wait_for_function("IHCEvaluation.session.recording.status==='completa'")
        assert page.locator('#recording-recalibration,#et-viewport-alert').count()==0
        # Capture-bar animation immediately after permission: no invalid prefix,
        # no warning/calibration UI recorded before the definitive calibration.
        page.set_viewport_size({'width':1854,'height':927})
        page.goto('http://localhost:8765/?game=entrevista&evaluation=1&eyetrack=1&record=1&pid=INITIAL_RESIZE')
        page.locator('[data-choice="yes"]').click();calibrate()
        page.locator('#recording-agree').check();page.locator('#recording-share').click()
        page.set_viewport_size({'width':1854,'height':875});page.clock.run_for(1200)
        expect(page.locator('#recording-recalibration')).to_be_visible()
        assert page.evaluate('IHCEvaluation.session.recording.start_t===null && IHCEvaluation.session.recording.chunk_count===0')
        page.locator('#recording-recalibrate').click();calibrate();page.clock.run_for(1000)
        page.wait_for_function("IHCEvaluation.session.recording.status==='grabando'")
        assert page.evaluate('EyeTracking.calibrationState.expected.height')==875
        assert page.locator('#recording-recalibration,#et-viewport-alert,.et-cal').count()==0
        assert page.evaluate('IHCEvaluation.session.recording.segments[0].wall_start_t > __studyExport().eventos.filter(e=>e.event==="eyetrack_calibrated").at(-1).t')
        page.evaluate('IHCEvaluation.close({present:false})')
        page.wait_for_function("IHCEvaluation.session.recording.status==='completa'")
        assert not errors,errors
        browser.close()
        print('OK: resize 927→875 pausa vídeo, recalibración guiada, nuevo viewport, mirada válida posterior sin alterar filas inválidas')

if __name__=='__main__':run()
