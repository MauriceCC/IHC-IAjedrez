"""Real replay/export pixels with two explicit synthetic views and gaze stops."""
from pathlib import Path
from urllib.parse import urlsplit
import base64
import shutil
import sys
from playwright.sync_api import sync_playwright, expect

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app import app
from fastapi.testclient import TestClient


def run():
    with TestClient(app) as client, sync_playwright() as p:
        browser = p.chromium.launch(executable_path=shutil.which('google-chrome'))
        page = browser.new_page(viewport={'width': 1440, 'height': 1000}, accept_downloads=True)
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
        page.goto('http://localhost:8765/?game=entrevista&evaluation=1&pid=GLOBAL_FIXTURE')
        page.wait_for_function('window.SessionReplay && window.IHCEvaluation')
        page.evaluate('IHCEvaluation.close({present:false})')
        page.evaluate("""async()=>{
          const c=document.createElement('canvas');c.width=640;c.height=400;
          const ctx=c.getContext('2d'),stream=c.captureStream(30),parts=[],rec=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8'});
          const paint=()=>{ctx.fillStyle='#fff';ctx.fillRect(0,0,640,400);};paint();const timer=setInterval(paint,33);
          rec.ondataavailable=e=>parts.push(e.data);const stopped=new Promise(resolve=>rec.onstop=resolve);rec.start(500);await new Promise(resolve=>setTimeout(resolve,4200));rec.stop();await stopped;clearInterval(timer);stream.getTracks().forEach(t=>t.stop());
          const blob=new Blob(parts,{type:rec.mimeType});SessionRecorder.load=async()=>blob;
          const views=[{id:'board',label:'Tablero',viewport:{width:1000,height:500}},{id:'chat',label:'Otro módulo',viewport:{width:2000,height:1000}}],gaze=[];
           for(const [base,view_id,x,y,count] of [[1000,'board',200,100,10],[1600,'board',500,100,3],[2000,'chat',1600,800,40]])for(let i=0;i<count;i++)gaze.push({session_id:'GLOBAL',t:base+i*50,x,y,valid:true,rostro:true,phase:'evaluation',segment:1,view_id,calibration_error_px:10});
           gaze.push({session_id:'GLOBAL',t:4300,valid:false,phase:'evaluation',invalid_reason:'sin_prediccion'});
          window.globalFixture={id:'GLOBAL',pid:'SYNTHETIC',inicio_t:1000,fin_t:5000,status:'finalizada',tasks:[],runs:[],events:[],gaze_views:{views},eye:{gaze,calibracion:{error_calibracion_px:10}},recording:{segments:[{wall_start_t:1000,wall_end_t:5000,media_start_ms:0,media_end_ms:4000}],media_duration_ms:4000,status:'completa',mime:rec.mimeType,cursor:[],interactions:[],identity:'capture_handle'}};
          await SessionReplay.open(globalFixture);
        }""")
        expect(page.locator('[data-layer="global"]')).to_be_checked()
        for layer in ['gaze', 'trail', 'cursor', 'clicks', 'events']:
            page.locator(f'[data-layer="{layer}"]').uncheck()

        def seek(t):
            page.locator('#sr-seek').evaluate('(e,t)=>{e.value=t;e.dispatchEvent(new Event("input"));}', t)
            page.wait_for_timeout(250)

        def alphas():
            return page.evaluate("""()=>{const x=document.querySelector('.sr-stage canvas').getContext('2d');return [x.getImageData(128,80,1,1).data[3],x.getImageData(512,320,1,1).data[3]];}""")

        def pixels():
            return page.evaluate("""()=>{const c=document.querySelector('.sr-stage canvas').getContext('2d');return [[128,80],[320,80],[512,320],[320,200]].map(([x,y])=>Array.from(c.getImageData(x,y,1,1).data));}""")

        seek(.3)
        assert alphas()[0] > 0 and alphas()[1] == 0
        # An accumulated short stop must be clearly visible, not merely leave
        # a nearly transparent blue pixel behind the moving gaze marker.
        assert alphas()[0] >= 100, alphas()
        seek(.8)
        earlier = pixels()
        assert earlier[0][1] > earlier[0][0] and earlier[0][3] >= 120, earlier
        assert earlier[1][3] >= 90, earlier  # just 100 ms, genuine samples only
        assert earlier[2][3] == 0 and earlier[3][3] == 0, earlier
        seek(3.5)
        both = alphas()
        assert both[0] > 0 and both[1] > 0, both
        assert pixels()[:2] == earlier[:2]  # no fading or recolouring by a new maximum
        assert pixels()[3][3] == 0  # no synthetic bridge through the missing gaze
        final_pixels = pixels()
        expect(page.locator('#sr-view-info')).to_contain_text('conserva lo acumulado entre módulos')
        # Seeking backwards recomputes a prefix, not a permanently painted canvas.
        seek(.3)
        assert alphas()[1] == 0
        seek(3.5)
        assert alphas() == both
        seek(4)
        assert alphas() == both
        page.locator('[data-layer="global"]').uncheck()
        page.locator('[data-layer="cumulative"]').check()
        page.wait_for_timeout(250)
        assert alphas()[0] == 0 and alphas()[1] > 0
        page.locator('[data-layer="cumulative"]').uncheck()
        page.locator('[data-layer="global"]').check()
        with page.expect_download(timeout=20000) as event:
            page.locator('#sr-heat-export').click()
            page.wait_for_function("document.querySelector('#sr-export-preview') && document.querySelector('#sr-time').textContent.startsWith('Exportación:') && Number(document.querySelector('#sr-seek').value)>3")
            exported = page.evaluate("""()=>{const c=document.querySelector('#sr-export-preview').getContext('2d');return [[128,80],[320,80],[512,320]].map(([x,y])=>Array.from(c.getImageData(x,y,1,1).data));}""")
            for overlay, output in zip(final_pixels, exported):
                assert max(output[:3])-min(output[:3]) >= 40, exported
                expected = [round(rgb*overlay[3]/255+255-overlay[3]) for rgb in overlay[:3]]
                assert all(abs(a-b)<=5 for a,b in zip(expected,output[:3])), (expected,output)
        assert Path(event.value.path()).stat().st_size > 1000
        # Decode the actual downloaded file, not only its export preview. Both
        # old stops must still be visible after a long gaze in the new module.
        encoded = base64.b64encode(Path(event.value.path()).read_bytes()).decode()
        decoded = page.evaluate("""async data=>{
          const blob=new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],{type:'video/webm'}),url=URL.createObjectURL(blob),v=document.createElement('video');v.muted=true;
          try{await new Promise((resolve,reject)=>{v.onloadedmetadata=resolve;v.onerror=reject;v.src=url;});
            await new Promise((resolve,reject)=>{v.onseeked=resolve;v.onerror=reject;v.currentTime=3.3;});
            const c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;const ctx=c.getContext('2d');ctx.drawImage(v,0,0);
            return [[128,80],[320,80],[512,320],[320,200]].map(([x,y])=>Array.from(ctx.getImageData(x,y,1,1).data));
          }finally{v.removeAttribute('src');v.load();URL.revokeObjectURL(url);}
        }""", encoded)
        for pixel in decoded[:3]:
            assert max(pixel[:3])-min(pixel[:3]) >= 35, decoded
        assert all(v>=245 for v in decoded[3][:3]), decoded  # unobserved gap stays white
        page.locator('#sr-close').click()
        assert not errors, errors
        browser.close()
        print('OK: calor continuo visible (también 100 ms), sin atenuar focos antiguos, sin unir pérdidas; vídeo descargado decodificado con los tres focos')


if __name__ == '__main__':
    run()
