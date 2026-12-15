"""Three automatic sessions without reload; server results survive a new browser context."""
from pathlib import Path
from urllib.parse import urlsplit
from unittest.mock import patch
import base64
import json
import os
import tempfile
import shutil
import sys
from playwright.sync_api import sync_playwright, expect
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from app import app
import evaluation_storage
from fastapi.testclient import TestClient
from ui_session_replay import MOCK

def run():
    with tempfile.TemporaryDirectory(dir='/tmp/opencode') as tmp,patch.dict(os.environ,{'IAJEDREZ_EVALUATION':'1'}),patch.object(evaluation_storage,'ROOT',Path(tmp)/'evaluaciones'),TestClient(app,base_url='http://localhost:8765',client=('127.0.0.1',1234)) as client,sync_playwright() as p:
        browser=p.chromium.launch(executable_path=shutil.which('google-chrome'));context=browser.new_context(viewport={'width':1440,'height':1000},accept_downloads=True);page=context.new_page();errors=[];control={'fail_save':False};video_requests=[]
        def route(route):
            req=route.request;url=urlsplit(req.url)
            if url.hostname!='localhost':route.abort();return
            if url.path=='/api/eval/artifact' and 'video_pantalla' in url.query:
                video_requests.append(req.resource_type)
                # Regression: direct media works, but full-file JS fetch fails.
                # Loading/re-encoding an archived video must use native media
                # requests, including Range, without a fetch -> Blob detour.
                if req.resource_type in ('fetch','xhr'):route.abort('failed');return
            if url.path=='/api/eval/save' and control['fail_save'] and json.loads(req.post_data)['filename']=='tareas.csv':
                control['fail_save']=False;route.fulfill(status=503,json={'detail':'Fallo de guardado de prueba'});return
            headers={k:v for k,v in req.headers.items() if k in ('content-type','x-iajedrez-evaluation','origin','range')}
            r=client.request(req.method,url.path+('?' + url.query if url.query else ''),content=req.post_data_buffer,headers=headers)
            route.fulfill(status=r.status_code,body=r.content,headers=dict(r.headers))
        def prepare(page):
            page.on('pageerror',lambda e:errors.append(str(e)));page.route('**/*',route);page.add_init_script(MOCK)
            page.goto('http://localhost:8765/?game=entrevista&evaluation=1&protocol=1');page.wait_for_function('window.EvaluationHub && IAjedrezEvaluation.ready()')
        prepare(page);ids=[]
        assert page.locator('#toolbar-menu #evaluation-open').count()==1
        assert page.locator('#toolbar-menu #protocol-open,#toolbar-menu #protocol-save,#toolbar-menu #protocol-cleanup,#toolbar-menu #protocol-save-heat').count()==0
        expect(page.locator('#hub-advanced')).not_to_have_attribute('open','')
        for i in range(1,4):
            page.locator('[data-hub-tab=participants]').click();page.locator('#hub-new').click()
            assert page.locator('#hub-participant-form input').count()==2
            page.locator('#hub-participant-form button').click()
            expect(page.locator('.et-overlay [data-choice=no]')).to_be_visible()
            assert page.evaluate('threads.length===0&&stepChats.length===0&&reviewed.size===0&&state.cursor===0&&!userConfirmed')
            assert page.evaluate('IHCEvaluation.session.pid')==f'P{i:02}'
            ids.append(page.evaluate('IHCEvaluation.session.id'))
            page.locator('.et-overlay [data-choice=no]').click()
            expect(page.locator('#recording-consent')).to_be_visible()
            if i==1:
                page.evaluate("""()=>{const E=IHCEvaluation,stop=EyeTracking.stop;window.EyeTracking={stop(){clearInterval(window.hubSamples);stop()},get calibrationState(){return {needs_recalibration:false,has_validation:true,can_recalibrate:true,current:{width:innerWidth,height:innerHeight}}}};E.session.eye={gaze:[],calibracion:{error_calibracion_px:10,viewport:{width:innerWidth,height:innerHeight}},sesion:{calidad:'alta'}};window.__studyExport=()=>E.session.eye;E.eyeState(true);window.hubSamples=setInterval(()=>{const t=E.now(),c=E.gazeContext.context({x:300,y:250},t);E.session.eye.gaze.push({...c,t,x:300,y:250,valid:c.context_valid,rostro:true,segment:1,calibration_error_px:10,calibration_quality:'alta'});},50);}""")
                page.locator('#recording-agree').check();page.locator('#recording-share').click();page.wait_for_function("IHCEvaluation.session.recording?.status==='grabando'")
                assert page.evaluate('IHCEvaluation.session.recording.evaluator_ui_masked')
                # Looking at evaluator controls is invalid, but their presence
                # does not invalidate gaze elsewhere in the interface.
                page.wait_for_function('IHCEvaluation.gazeContext.context({x:300,y:250},IHCEvaluation.now()).context_valid')
                assert not page.evaluate('(()=>{const r=document.querySelector("#evaluation-hub").getBoundingClientRect();return IHCEvaluation.gazeContext.context({x:r.left+20,y:r.top+20},IHCEvaluation.now()).context_valid})()')
            else:page.locator('#recording-no').click()
            page.locator('#hub-start').click()
            expect(page.locator('#hub-instruction')).to_have_text('Abre el primer error grave de la partida.')
            page.locator('#tree [data-error-ply="31"]').click()
            page.wait_for_function('IHCEvaluation.session.usability.runs[0]?.resultado==="lograda"')
            assert page.evaluate('!userConfirmed && !IHCEvaluation.session.events.some(e=>e.event==="bando_elegido")')
            page.locator('#hub-start').click();expect(page.locator('#hub-start')).to_have_text('Terminar tarea 2');page.wait_for_timeout(150);page.locator('#hub-start').click()
            page.locator('#hub-start').click();page.locator('#question').fill('¿Por qué 16. e4 fue un error grave?');page.locator('#question').press('Enter')
            page.wait_for_function('IHCEvaluation.session.usability.runs[2]?.resultado==="lograda"')
            page.locator('#hub-start').click();page.locator('#t-1 [data-followup]').first.click()
            page.wait_for_function('IHCEvaluation.session.usability.runs[3]?.resultado==="lograda"')
            if i==1:control['fail_save']=True
            page.locator('#hub-start').click();page.locator('[data-followup-next]').first.click()
            if i==1:
                expect(page.locator('#hub-retry')).to_be_visible(timeout=30000)
                assert page.evaluate('!IHCEvaluation.localCleared && !IHCEvaluation.serverSaved')
                assert page.evaluate('(id)=>GazeViews.keys().then(keys=>keys.some(k=>String(k).startsWith(id+":recording-")))',ids[-1])
                page.locator('#hub-retry').click()
            expect(page.locator('#hub-status')).to_have_text('Guardado ✓',timeout=30000)
            assert page.locator('[data-correct]').count()==5
            assert page.evaluate('IHCEvaluation.localCleared && IHCEvaluation.serverSaved')
            assert page.evaluate('(id)=>GazeViews.keys().then(keys=>keys.filter(k=>String(k).startsWith(id+":")))',ids[-1])==[]
            folder=Path(tmp)/f'evaluaciones/P{i:02}'
            assert (folder/'sesion.json').exists() and (folder/'evolucion_tarea5.png').exists()
        assert len(set(ids))==3
        assert page.evaluate('IHCEvaluation.session.usability.runs.every(r=>r.resultado==="lograda")')
        # New context has NO localStorage/IndexedDB from the study. Server is truth.
        context.close();context=browser.new_context(viewport={'width':1440,'height':1000},accept_downloads=True);page=context.new_page();prepare(page)
        expect(page.locator('[data-participant]')).to_have_count(3)
        page.locator('[data-participant=P02]').click()
        expect(page.locator('#hub-video-layers')).to_be_disabled()
        page.locator('[data-hub-tab=participants]').click()
        page.locator('[data-participant=P01]').click();expect(page.locator('[data-correct]')).to_have_count(5)
        page.locator('[data-correct]').nth(2).click();expect(page.locator('[data-correct]').nth(2)).to_have_text('✗')
        page.locator('[data-hub-tab=participants]').click();page.locator('[data-participant=P01]').click();expect(page.locator('[data-correct]').nth(2)).to_have_text('✗')
        page.locator('[data-artifact="heatmap_tarea1.png"]').click();expect(page.locator('#hub-artifact img')).to_be_visible()
        assert page.locator('#hub-artifact a').get_attribute('href').startswith('/api/eval/artifact?')
        # Generate heat from SERVER video after all local fragments were removed.
        page.locator('#hub-heat-video').click();expect(page.locator('#hub-status')).to_have_text('Vídeo guardado ✓',timeout=30000)
        assert (Path(tmp)/'evaluaciones/P01/video_heatmap.webm').stat().st_size>1000
        assert 'media' in video_requests and not any(t in ('fetch','xhr') for t in video_requests),video_requests
        assert page.evaluate('GazeViews.keys()')==[]
        page.locator('#hub-advanced > summary').click();page.locator('#hub-global').click()
        expect(page.locator('#gh-mode')).to_have_value('global')
        page.locator('#gh-close').click();page.evaluate('EvaluationHub.open()')
        page.locator('[data-hub-tab=participants]').click()
        with page.expect_download() as event:page.locator('#hub-summary').click()
        text=Path(event.value.path()).read_text(encoding='utf-8-sig');assert 'tasa_logro' in text and 'mediana' in text
        # The original uploaded video has evaluator UI redacted BEFORE encoding.
        data=base64.b64encode((Path(tmp)/'evaluaciones/P01/video_pantalla.webm').read_bytes()).decode()
        pixel=page.evaluate("""async data=>{const u=URL.createObjectURL(new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],{type:'video/webm'})),v=document.createElement('video');try{await new Promise((r,j)=>{v.onloadedmetadata=r;v.onerror=j;v.src=u});await new Promise(r=>{v.onseeked=r;v.currentTime=.2});const c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;const x=c.getContext('2d');x.drawImage(v,0,0);return Array.from(x.getImageData(629,390,1,1).data)}finally{v.removeAttribute('src');v.load();URL.revokeObjectURL(u)}}""",data)
        assert pixel[0]>=240 and pixel[1]>=243,pixel
        # Explicitly abandoning an unfinished session also saves automatically.
        page.locator('#hub-new').click();page.locator('#hub-participant-form button').click()
        page.locator('.et-overlay [data-choice=no]').click();page.locator('#recording-no').click()
        page.locator('#hub-start').click();page.locator('#hub-abandon').click()
        page.locator('#hub-abandon-session').click()
        expect(page.locator('#hub-status')).to_have_text('Guardado ✓',timeout=30000)
        assert page.evaluate('IHCEvaluation.session.usability.runs.length===5 && IHCEvaluation.session.usability.runs.every(r=>r.resultado==="abandonada")')
        assert not errors,errors
        browser.close();print('OK: una entrada, tres participantes sin recargar, auto-fin, servidor persistente, correcciones, PNG/CSV, vídeo desde servidor y controles enmascarados')
if __name__=='__main__':run()
