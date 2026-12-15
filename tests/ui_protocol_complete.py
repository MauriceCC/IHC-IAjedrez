"""Five keyboard tasks -> real tab/heat videos -> disk archive. Camera/display mocked."""
from pathlib import Path
from urllib.parse import urlsplit
from unittest.mock import patch
import csv
import os
import tempfile
import shutil
import sys
from playwright.sync_api import sync_playwright, expect
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from app import app
import evaluation_storage
from fastapi.testclient import TestClient
from ui_session_replay import MOCK as DISPLAY

def run():
    with tempfile.TemporaryDirectory(dir='/tmp/opencode') as tmp,patch.dict(os.environ,{'IAJEDREZ_EVALUATION':'1'}),patch.object(evaluation_storage,'ROOT',Path(tmp)/'evaluaciones'),TestClient(app,base_url='http://localhost:8765',client=('127.0.0.1',1234)) as client,sync_playwright() as p:
        browser=p.chromium.launch(executable_path=shutil.which('google-chrome'));page=browser.new_page(viewport={'width':1440,'height':1000});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept('Nota fixture') if d.type=='prompt' else d.accept());page.add_init_script(DISPLAY)
        def route(route):
            req=route.request;url=urlsplit(req.url)
            if url.hostname!='localhost':route.abort();return
            headers={k:v for k,v in req.headers.items() if k in ('content-type','x-iajedrez-evaluation','origin')}
            r=client.request(req.method,url.path+('?' + url.query if url.query else ''),content=req.post_data_buffer,headers=headers)
            route.fulfill(status=r.status_code,body=r.content,content_type=r.headers.get('content-type','text/plain'))
        page.route('**/*',route)
        page.goto('http://localhost:8765/?game=entrevista&evaluation=1&protocol=manual&record=1')
        expect(page.locator('#protocol-setup')).to_be_visible()
        expect(page.locator('#protocol-setup [name=pid]')).to_have_value('P01')
        page.locator('#protocol-setup [name=edad]').fill('25');page.locator('#protocol-setup [name=elo]').fill('1200');page.locator('#protocol-setup [name=experiencia]').fill('Fixture con experiencia básica')
        page.locator('#protocol-setup button').first.click()
        page.wait_for_function('window.UsabilityVideoSave && IAjedrezEvaluation.ready()')
        page.evaluate("""()=>{const E=IHCEvaluation;window.EyeTracking={stop(){clearInterval(window.sampleTimer)},get calibrationState(){return {needs_recalibration:false,has_validation:true,can_recalibrate:true,expected:{width:innerWidth,height:innerHeight},current:{width:innerWidth,height:innerHeight}}}};E.session.eye={gaze:[],calibracion:{error_calibracion_px:10,viewport:{width:innerWidth,height:innerHeight}},sesion:{calidad:'alta'}};E.recorder.calibrated();window.sampleTimer=setInterval(()=>{const t=E.now(),c=E.gazeContext.context({x:300,y:250},t);E.session.eye.gaze.push({...c,t,x:300,y:250,valid:c.context_valid,rostro:true,segment:1,calibration_error_px:10,calibration_quality:'alta'});},50);}""")
        page.evaluate('IHCEvaluation.eyeState(true)')
        page.locator('#recording-agree').check();page.locator('#recording-share').click()
        page.wait_for_function("IHCEvaluation.session.recording.status==='grabando'")
        page.keyboard.press('Control+Alt+s')
        page.locator('.player-context summary').click();page.locator('[data-player="w"]').click();page.locator('#tree [data-error-ply="31"]').click();page.wait_for_timeout(450);page.keyboard.press('Control+Alt+l')
        page.keyboard.press('Control+Alt+s');page.wait_for_timeout(200);page.keyboard.press('Control+Alt+p');page.wait_for_timeout(200);page.keyboard.press('Control+Alt+p');page.wait_for_timeout(200);page.keyboard.press('Control+Alt+l')
        page.keyboard.press('Control+Alt+s');page.locator('#question').fill('¿Por qué 16. e4 fue un error grave?');page.locator('#question').press('Enter');expect(page.locator('#t-1')).to_be_visible();page.wait_for_function('!busy');page.wait_for_timeout(350);page.keyboard.press('Control+Alt+y');page.keyboard.press('Control+Alt+h')
        page.keyboard.press('Control+Alt+s');page.locator('#t-1 [data-followup]').first.click();expect(page.locator('#t-2')).to_be_visible();page.wait_for_function('!busy');page.locator('[data-line-thread="2"][data-answer-line="0"]').click();page.wait_for_function('!!state.line');page.wait_for_timeout(350);page.keyboard.press('Escape');page.keyboard.press('Control+Alt+l')
        page.keyboard.press('Control+Alt+s');page.locator('[data-followup-next]').first.click();page.wait_for_timeout(350);page.keyboard.press('Control+Alt+l');page.keyboard.press('Control+Alt+m');page.keyboard.press('Control+Alt+f')
        assert page.evaluate('IHCEvaluation.session.usability.runs.length')==5
        rows=page.evaluate('IHCEvaluation.session.usability.runs')
        assert rows[0]['hitos_alcanzados'] and rows[2]['ayudas']==1
        assert rows[1]['tiempo_bruto_s']>rows[1]['tiempo_total_s']
        assert {'chip','variante','explica_diferencia'}<={h['id'] for h in rows[3]['hitos_alcanzados']}
        assert any(h['id']=='siguiente_error' for h in rows[4]['hitos_alcanzados'])
        # Cancelling heat export leaves an explicitly incomplete server archive;
        # local recordings must remain available for a retry, never be cleaned.
        page.evaluate('()=>{window.cancelledSave=null;EvaluationArchive.save().then(()=>window.cancelledSave="unexpected").catch(e=>window.cancelledSave=e.message);}')
        expect(page.locator('#sr-cancel-export')).to_be_enabled()
        page.locator('#sr-cancel-export').click()
        page.wait_for_function('window.cancelledSave!==null')
        assert 'cancelada' in page.evaluate('window.cancelledSave')
        assert page.evaluate('async()=>{try{await EvaluationArchive.cleanup();return false}catch{return true}}')
        assert page.evaluate('GazeViews.keys()')
        ack=page.evaluate('EvaluationArchive.save()');assert ack['complete'],ack
        folder=Path(tmp)/'evaluaciones/P01'
        for kind in ['pantalla','heatmap']:
            video=(folder/f'video_{kind}.webm').read_bytes();assert len(video)>1000 and video.startswith(b'\x1aE\xdf\xa3')
        with (folder/'tareas.csv').open(encoding='utf-8-sig') as f:tasks=list(csv.DictReader(f))
        assert len(tasks)==5 and all(float(r['tiempo_neto_s'])<=float(r['tiempo_total_s']) for r in tasks)
        assert len(ack['files'])==18
        # Saving again is idempotent: no second heat encoding/overwrite.
        before=(folder/'video_heatmap.webm').read_bytes();assert page.evaluate('EvaluationArchive.save()')['complete'];assert (folder/'video_heatmap.webm').read_bytes()==before
        assert page.evaluate('EvaluationArchive.cleanup()') is True
        assert page.evaluate('GazeViews.keys()')==[]
        assert (folder/'video_pantalla.webm').exists()
        assert not errors,errors
        browser.close();print('OK: formulario, cinco tareas con atajos, hitos/ayudas/pausa, 18 archivos, ambos vídeos reales, reintento y limpieza segura')
if __name__=='__main__':run()
