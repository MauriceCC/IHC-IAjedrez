"""Real MediaRecorder + Canvas display-stream mock; no camera/screen permission."""
from pathlib import Path
import os
import tempfile
import base64
import csv
import shutil
import sys
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from app import app
from fastapi.testclient import TestClient
OUT = Path(os.getenv('IAJEDREZ_TEST_OUT', Path(tempfile.gettempdir()) / 'iajedrez-tests'))
OUT.mkdir(parents=True, exist_ok=True)

MOCK = """(()=>{
window.captureCalls=[];
navigator.mediaDevices.getDisplayMedia=async options=>{
 captureCalls.push(options);
 if(window.denyCapture)throw new DOMException('Denied','NotAllowedError');
 const canvas=document.createElement('canvas');canvas.width=640;canvas.height=400;
 const ctx=canvas.getContext('2d');let i=0;
 const paint=()=>{ctx.fillStyle='#e6edf5';ctx.fillRect(0,0,640,400);ctx.fillStyle='#19314f';ctx.fillRect((i++%100)*4,100,70,70);ctx.font='24px sans-serif';ctx.fillText('IAjedrez prueba de grabación',20,50);};paint();
 const timer=setInterval(paint,33),stream=canvas.captureStream(30),track=stream.getVideoTracks()[0];
 track.getSettings=()=>({displaySurface:window.omitSurface?undefined:window.captureSurface||'browser',width:640,height:400,cursor:'never'});
 track.getCaptureHandle=window.noHandle?undefined:()=>({handle:window.wrongHandle?'other':IHCEvaluation.session.id,origin:location.origin});
 track.applyConstraints=async()=>{};
 track.addEventListener('ended',()=>clearInterval(timer));
 window.testDisplayTrack=track;window.testDisplayCanvas=canvas;return stream;
};})();"""


def run():
    with TestClient(app) as client, sync_playwright() as p:
        browser = p.chromium.launch(executable_path=shutil.which('google-chrome'))
        page = browser.new_page(viewport={'width':1200,'height':850}, accept_downloads=True)
        errors=[]
        page.on('pageerror',lambda e: errors.append(str(e)))

        def route(route):
            req=route.request
            url=urlsplit(req.url)
            if url.hostname!='localhost':
                route.abort()
                return
            headers={'Content-Type':req.headers['content-type']} if 'content-type' in req.headers else {}
            response=client.request(req.method,url.path+('?' + url.query if url.query else ''),content=req.post_data,headers=headers)
            route.fulfill(status=response.status_code,body=response.content,content_type=response.headers.get('content-type','text/plain'))

        page.route('**/*',route)
        page.add_init_script(MOCK)
        page.goto('http://localhost:8765/?game=entrevista&evaluation=1&record=1&pid=REPLAY_TEST')
        page.wait_for_function('window.IHCEvaluation?.recorder')
        assert page.locator('#recording-consent').count()==0
        page.evaluate('IHCEvaluation.recorder.calibrated()')
        expect(page.locator('#recording-consent')).to_be_visible()
        page.locator('#recording-share').click()
        assert page.evaluate('captureCalls.length')==0
        page.locator('#recording-agree').check()
        page.evaluate('window.denyCapture=true')
        page.locator('#recording-share').click()
        expect(page.locator('#recording-message')).to_contain_text('denegado')
        page.evaluate("window.denyCapture=false;window.captureSurface='monitor'")
        page.locator('#recording-share').click()
        expect(page.locator('#recording-message')).to_contain_text('Solo se admite una pestaña')
        assert page.evaluate("testDisplayTrack.readyState")=='ended'
        page.evaluate("window.captureSurface='browser';window.omitSurface=true;window.noHandle=true")
        page.locator('#recording-picker').click()
        expect(page.locator('#recording-message')).to_contain_text('no informa si la fuente es una pestaña')
        assert page.evaluate('testDisplayTrack.readyState')=='ended'
        page.evaluate('window.omitSurface=false;window.noHandle=false')
        page.evaluate("window.captureSurface='browser';window.wrongHandle=true")
        page.locator('#recording-share').click()
        expect(page.locator('#recording-message')).to_contain_text('no se pudo verificar')
        page.evaluate('window.wrongHandle=false;window.omitSurface=true')
        page.locator('#recording-picker').click()
        page.wait_for_function("IHCEvaluation.session.recording?.status==='grabando'")
        assert page.evaluate('captureCalls.every(o=>o.audio===false)')
        assert page.evaluate("!('preferCurrentTab' in captureCalls.at(-1)) && captureCalls.at(-1).selfBrowserSurface==='include'")
        assert page.evaluate("IHCEvaluation.session.recording.display_surface")=='browser_verified_handle'
        assert page.evaluate("document.documentElement.classList.contains('ihc-recording-safe')")
        assert page.evaluate('!!IHCEvaluation.capture.controller')
        assert page.locator('#session-replay').count()==0
        # Gaze fixture on the common clock and an actual recorded DOM view.
        page.evaluate("""()=>{
         IHCEvaluation.eyeState(true);
         IHCEvaluation.session.eye={gaze:[],calibracion:{error_calibracion_px:10},sesion:{calidad:'alta'}};
         window.gazeFixture=setInterval(()=>{const t=IHCEvaluation.now(),context=IHCEvaluation.gazeContext.context({x:300,y:200},t);IHCEvaluation.session.eye.gaze.push({...context,t,x:300,y:200,raw_x:300,raw_y:200,valid:context.context_valid,rostro:true,segment:1,calibration_error_px:10,calibration_quality:'alta'});},50);
        }""")
        page.mouse.move(300,200)
        page.mouse.move(450,350,steps=5)
        page.locator('#next').click()
        page.wait_for_timeout(1000)
        page.evaluate('IHCEvaluation.recorder.pauseForCalibration()')
        page.wait_for_function("IHCEvaluation.session.recording.status==='pausada_calibracion'")
        page.wait_for_timeout(300)
        page.evaluate('IHCEvaluation.recorder.calibrated()')
        page.wait_for_function("IHCEvaluation.session.recording.status==='grabando'")
        page.wait_for_timeout(700)
        assert page.evaluate('IHCEvaluation.session.recording.cursor.length')>0
        assert page.evaluate("IHCEvaluation.session.recording.interactions.some(a=>a.op==='B'&&Number.isFinite(a.x))")
        assert page.evaluate('IHCEvaluation.session.actions.length')==0  # KLM disabled
        page.evaluate('clearInterval(gazeFixture);IHCEvaluation.close()')
        expect(page.locator('#session-replay')).to_be_visible(timeout=15000)
        expect(page.locator('#sr-status')).to_contain_text('completa',timeout=15000)
        assert page.evaluate('IHCEvaluation.session.recording.segments.length')==2
        assert page.evaluate('IHCEvaluation.capture.controller===null')
        assert page.evaluate('testDisplayTrack.readyState')=='ended'
        assert page.evaluate("!document.documentElement.classList.contains('ihc-recording-safe')")
        expect(page.locator('.sr-stage canvas')).to_have_attribute('width','640')
        expect(page.locator('#sr-gaze-health')).to_have_attribute('data-usable','true')
        expect(page.locator('#sr-view-history option')).not_to_have_count(1)
        # Video and overlay share the intrinsic image rectangle at every size,
        # even after a resize. No extra CSS letterbox offsets or stretched heat.
        for width,height in [(1854,600),(700,1400),(1440,1000)]:
            page.set_viewport_size({'width':width,'height':height})
            assert page.evaluate("""()=>{const v=document.querySelector('.sr-stage video'),c=document.querySelector('.sr-stage canvas'),a=v.getBoundingClientRect(),b=c.getBoundingClientRect();return Math.abs(a.x-b.x)<1&&Math.abs(a.y-b.y)<1&&Math.abs(a.width-b.width)<1&&Math.abs(a.height-b.height)<1&&Math.abs(a.width/a.height-v.videoWidth/v.videoHeight)<.01;}""")
        page.locator('#sr-play').click()
        page.wait_for_timeout(300)
        page.locator('#sr-play').click()
        assert page.evaluate('document.querySelector("#session-replay video").currentTime')>0
        # Regresión: calor acumulado visible por defecto; recorrido numerado opcional.
        expect(page.locator('[data-layer="global"]')).to_be_checked()
        expect(page.locator('[data-layer="cumulative"]')).not_to_be_checked()
        expect(page.locator('[data-layer="scanpath"]')).not_to_be_checked()
        page.locator('[data-layer="dynamic"]').check()
        page.locator('[data-layer="cumulative"]').check()
        page.locator('[data-layer="scanpath"]').check()
        page.locator('#sr-rate').select_option('2')
        page.locator('#sr-forward').click()
        page.locator('#sr-back').click()
        page.locator('#sr-view-history').select_option('0')
        expect(page.locator('#sr-view-info')).to_contain_text('vistas anteriores siguen en el historial')
        for button in ['sr-original','sr-gaze-export','sr-heat-export','sr-scan-export']:
            with page.expect_download(timeout=30000) as event:
                page.locator('#'+button).click()
                if button!='sr-original':
                    expect(page.locator('#sr-export-preview')).to_be_visible()
            data=Path(event.value.path()).read_bytes()
            assert len(data)>1000,(button,len(data))
            assert data[:4]==b'\x1aE\xdf\xa3'  # WebM EBML
            (OUT/(button+'.webm')).write_bytes(data)
            # Decode the exported file, not just its header. Overlays must
            # actually be present in the decoded pixels.
            result=page.evaluate("""async encoded=>{
             const video=document.createElement('video');video.muted=true;
             video.src='data:video/webm;base64,'+encoded;
             await new Promise((ok,bad)=>{video.onloadedmetadata=ok;video.onerror=bad});
             await new Promise((ok,bad)=>{video.onseeked=ok;video.onerror=bad;video.currentTime=.85});
             const canvas=document.createElement('canvas');canvas.width=video.videoWidth;canvas.height=video.videoHeight;
             const ctx=canvas.getContext('2d');ctx.drawImage(video,0,0);const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;
             let cyan=0,red=0,blue=0;for(let i=0;i<pixels.length;i+=4){if(pixels[i]<80&&pixels[i+1]>160&&pixels[i+2]>160)cyan++;if(pixels[i]>170&&pixels[i+1]<150&&pixels[i+2]<150)red++;if(pixels[i]<65&&pixels[i+1]>50&&pixels[i+1]<120&&pixels[i+2]>95&&pixels[i+2]>pixels[i+1]+25)blue++;}
             video.removeAttribute('src');video.load();return {cyan,red,blue,width:canvas.width,height:canvas.height};
            }""",base64.b64encode(data).decode())
            assert result['width']==640 and result['height']==400
            if button=='sr-gaze-export':
                assert result['cyan']>20,result
            if button=='sr-heat-export':
                assert result['red']>20,result
            if button=='sr-scan-export':
                assert result['blue']>20,result
        with page.expect_download() as event:
            page.locator('#sr-csv').click()
        with Path(event.value.path()).open(encoding='utf-8-sig') as handle:
            rows=list(csv.DictReader(handle))
        assert {'gaze','cursor','interaction','event','estimated_fixation'} <= {r['kind'] for r in rows}
        assert any(r['media_ms'] for r in rows if r['kind']=='gaze')
        page.locator('#sr-gaze-export').click()
        page.locator('#sr-cancel-export').click()
        expect(page.locator('#sr-status')).to_contain_text('cancelada',timeout=15000)
        session_id=page.evaluate('IHCEvaluation.session.id')
        page.locator('#sr-close').click()
        page.goto('http://localhost:8765/?game=entrevista&evaluation=1&pid=ARCHIVE')
        page.wait_for_function('window.IHCEvaluation?.recorder')
        page.evaluate('(id)=>{IHCEvaluation.close({present:false});return SessionReplay.open(EvaluationStore.loadAll().sessions.find(s=>s.id===id))}',session_id)
        expect(page.locator('#sr-status')).to_contain_text('completa',timeout=15000)
        page.locator('#sr-close').click()
        # Participant stops sharing: preserve partial chunks and replay at finish.
        page.goto('http://localhost:8765/?game=entrevista&evaluation=1&record=1&pid=INTERRUPTED')
        page.wait_for_function('window.IHCEvaluation?.recorder')
        page.evaluate('IHCEvaluation.recorder.calibrated()')
        page.locator('#recording-agree').check()
        page.locator('#recording-share').click()
        page.wait_for_function("IHCEvaluation.session.recording?.status==='grabando'")
        page.wait_for_timeout(500)
        page.evaluate("testDisplayTrack.stop();testDisplayTrack.dispatchEvent(new Event('ended'))")
        page.wait_for_function("IHCEvaluation.session.recording.status==='interrumpida'")
        assert page.evaluate('IHCEvaluation.session.status')=='activa'
        page.evaluate('IHCEvaluation.close()')
        expect(page.locator('#sr-warning')).to_contain_text('interrumpida',timeout=15000)
        page.locator('#sr-close').click()
        # Same 52-CSS-pixel height change as the participant's CSV. The person
        # may explicitly keep video, but invalid gaze must never become heat.
        page.goto('http://localhost:8765/?game=entrevista&evaluation=1&record=1&pid=NO_VALID_GAZE')
        page.wait_for_function('window.IHCEvaluation?.recorder')
        page.evaluate("""()=>{window.EyeTracking={stop(){},get calibrationState(){return {expected:{width:innerWidth,height:innerHeight+52,dpr:1,scale:1},current:{width:innerWidth,height:innerHeight,dpr:1,scale:1},needs_recalibration:true,has_validation:true,can_recalibrate:true};}};IHCEvaluation.recorder.calibrated();}""")
        page.locator('#recording-agree').check()
        page.locator('#recording-share').click()
        expect(page.locator('#recording-recalibration')).to_be_visible()
        assert page.evaluate("IHCEvaluation.session.recording.start_t===null")
        page.locator('#recording-without-gaze').click()
        page.wait_for_function("IHCEvaluation.session.recording.status==='grabando'")
        page.wait_for_timeout(500)
        page.evaluate("""()=>{const start=IHCEvaluation.session.recording.start_t;IHCEvaluation.session.eye={gaze:Array.from({length:5},(_,i)=>({session_id:IHCEvaluation.session.id,t:start+50*i,x:100,y:100,valid:false,rostro:true,phase:'evaluation',view_id:null,invalid_reason:'viewport_cambio_requiere_recalibrar'}))};IHCEvaluation.close();}""")
        expect(page.locator('#sr-gaze-health')).to_contain_text('5 muestras, 0 marcadas válidas')
        expect(page.locator('#sr-gaze-health')).to_contain_text('era necesario recalibrar')
        expect(page.locator('#sr-heat-export')).to_be_disabled()
        expect(page.locator('#sr-gaze-export')).to_be_disabled()
        expect(page.locator('#sr-scan-export')).to_be_disabled()
        expect(page.locator('#sr-original')).to_be_enabled()
        expect(page.locator('#sr-csv')).to_be_enabled()
        assert page.evaluate('IHCEvaluation.session.eye.gaze.every(s=>s.valid===false)')
        page.locator('#sr-close').click()
        # No attempts left: never resume automatically or trap the participant
        # behind the dialog when the shared track is stopped externally.
        page.goto('http://localhost:8765/?game=entrevista&evaluation=1&record=1&pid=NO_ATTEMPTS')
        page.wait_for_function('window.IHCEvaluation?.recorder')
        page.evaluate("""()=>{window.EyeTracking={stop(){},get calibrationState(){return {expected:{width:innerWidth,height:innerHeight+52},current:{width:innerWidth,height:innerHeight},needs_recalibration:true,has_validation:true,can_recalibrate:false};}};IHCEvaluation.recorder.calibrated();}""")
        page.locator('#recording-agree').check()
        page.locator('#recording-share').click()
        expect(page.locator('#recording-recalibration')).to_be_visible()
        expect(page.locator('#recording-recalibrate')).to_be_disabled()
        expect(page.locator('#recording-geometry')).to_contain_text('No quedan intentos')
        page.evaluate('testDisplayTrack.stop();testDisplayTrack.dispatchEvent(new Event("ended"))')
        expect(page.locator('#recording-recalibration')).to_have_count(0)
        page.wait_for_function("IHCEvaluation.session.recording.status==='interrumpida'")
        assert not errors,errors
        browser.close()
        print('OK: consentimiento, rechazo, pestaña verificada, MediaRecorder real, pausa, captura compartida, reproducción, exportaciones y archivo/interrupción')


if __name__=='__main__':
    run()
