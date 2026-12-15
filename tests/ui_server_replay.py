"""Real loopback HTTP/Range playback and heat export with JS video fetch blocked."""
from pathlib import Path
from threading import Event, Thread
from unittest.mock import patch
import os
import base64
import shutil
import socket
import sys
import tempfile
import uvicorn
from playwright.sync_api import sync_playwright, expect

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from app import app
import evaluation_storage


def run():
    with tempfile.TemporaryDirectory(dir='/tmp/opencode') as tmp,patch.dict(os.environ,{'IAJEDREZ_EVALUATION':'1'}),patch.object(evaluation_storage,'ROOT',Path(tmp)/'evaluaciones'):
        ready=Event()
        class Server(uvicorn.Server):
            async def startup(self,sockets=None):
                await super().startup(sockets=sockets)
                ready.set()
        listener=socket.socket();listener.bind(('127.0.0.1',0));port=listener.getsockname()[1]
        server=Server(uvicorn.Config(app,host='127.0.0.1',port=port,log_level='error',loop='asyncio'))
        thread=Thread(target=lambda:server.run(sockets=[listener]),daemon=True);thread.start()
        try:
            assert ready.wait(10),'Loopback test server did not start'
            with sync_playwright() as p:
                browser=p.chromium.launch(executable_path=shutil.which('google-chrome'))
                page=browser.new_page(viewport={'width':1440,'height':1000},accept_downloads=True);errors=[];requests=[];responses=[];downloads=[]
                page.on('pageerror',lambda e:errors.append(str(e)))
                page.on('download',lambda d:downloads.append(d.suggested_filename))
                def media_route(route):
                    req=route.request
                    if 'filename=video_pantalla' in req.url:
                        requests.append((req.resource_type,req.headers.get('range')))
                        if req.resource_type in ('fetch','xhr'):route.abort('failed');return
                    route.continue_()
                page.route('**/api/eval/artifact?**',media_route)
                page.on('response',lambda r:responses.append(r.status) if 'filename=video_pantalla' in r.url else None)
                page.goto(f'http://127.0.0.1:{port}/?game=entrevista&evaluation=1')
                page.wait_for_function('window.EvaluationHub && IAjedrezEvaluation.ready()')
                result=page.evaluate("""async()=>{
                  const c=document.createElement('canvas');c.width=640;c.height=400;const ctx=c.getContext('2d'),stream=c.captureStream(30),parts=[],rec=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8'});
                  const paint=()=>{ctx.fillStyle='white';ctx.fillRect(0,0,640,400);};paint();const timer=setInterval(paint,33);
                  rec.ondataavailable=e=>parts.push(e.data);const stopped=new Promise(resolve=>rec.onstop=resolve);rec.start(500);await new Promise(r=>setTimeout(r,4200));rec.stop();await stopped;clearInterval(timer);stream.getTracks().forEach(t=>t.stop());
                  const blob=new Blob(parts,{type:rec.mimeType}),id=crypto.randomUUID(),gaze=[],views=[{id:'board',label:'Tablero',viewport:{width:1000,height:500}},{id:'chat',label:'Otro módulo',viewport:{width:2000,height:1000}}];
                  for(const [base,view_id,x,y] of [[1000,'board',200,100],[2000,'chat',1600,800]])for(let i=0;i<10;i++)gaze.push({session_id:id,t:base+i*50,x,y,valid:true,rostro:true,phase:'evaluation',segment:1,view_id,calibration_error_px:10});
                  const s={id,pid:'NATIVE_STREAM',inicio_t:1000,fin_t:5000,status:'finalizada',tasks:[],runs:[],events:[],usability:{participant:{pid:'NATIVE_STREAM'},runs:[],video_heatmap_disponible:false},gaze_views:{views},eye:{gaze,calibracion:{error_calibracion_px:10}},recording:{bytes:blob.size,chunk_count:1,segments:[{wall_start_t:1000,wall_end_t:5000,media_start_ms:0,media_end_ms:4000}],media_duration_ms:4000,status:'completa',mime:rec.mimeType,cursor:[],interactions:[],identity:'capture_handle'}};
                  await EvaluationArchive.file(s,'sesion.json',s);await EvaluationArchive.video(s,blob,'pantalla');s.server_archive=true;window.nativeSession=s;
                  const heat=await SessionReplay.exportHeat(s);if(!heat?.size)throw Error('No heat video exported');
                  const url=URL.createObjectURL(heat),v=document.createElement('video');v.muted=true;
                  try{await new Promise((r,j)=>{v.onloadedmetadata=r;v.onerror=j;v.src=url});await new Promise((r,j)=>{v.onseeked=r;v.onerror=j;v.currentTime=3.3});
                    const out=document.createElement('canvas');out.width=v.videoWidth;out.height=v.videoHeight;const x=out.getContext('2d');x.drawImage(v,0,0);
                    return {bytes:heat.size,pixels:[[128,80],[512,320],[320,200]].map(([a,b])=>Array.from(x.getImageData(a,b,1,1).data))};
                  }finally{v.removeAttribute('src');v.load();URL.revokeObjectURL(url);}
                }""")
                assert result['bytes']>1000,result
                for pixel in result['pixels'][:2]:assert max(pixel[:3])-min(pixel[:3])>=35,result
                assert min(result['pixels'][2][:3])>=245,result
                assert requests and all(kind=='media' and range_ for kind,range_ in requests),requests
                assert 206 in responses,responses
                assert page.evaluate('GazeViews.keys()')==[]
                # Open from Results without automatic encoding/downloading, even
                # when the original lives only on the server, not IndexedDB.
                folder=Path(tmp)/'evaluaciones/NATIVE_STREAM'
                before={p.name:p.read_bytes() for p in folder.iterdir() if p.is_file()}
                page.evaluate('EvaluationHub.load(nativeSession.pid,nativeSession.id).then(()=>EvaluationHub.open())')
                page.locator('#hub-video-layers').click()
                expect(page.locator('#sr-status')).to_contain_text('completa')
                assert page.locator('#sr-export-preview').count()==0
                assert page.evaluate('document.querySelector(".sr-stage video").paused')
                assert not downloads,downloads
                for layer in ['global','trail','cursor','clicks','events']:page.locator(f'[data-layer="{layer}"]').uncheck()
                page.locator('#sr-play').click()
                page.wait_for_function('document.querySelector(".sr-stage video").currentTime>.15')
                page.locator('#sr-play').click()
                page.locator('#sr-seek').evaluate('(e)=>{e.value=.25;e.dispatchEvent(new Event("input"));}')
                page.wait_for_function('(()=>{const p=document.querySelector(".sr-stage canvas").getContext("2d").getImageData(128,80,1,1).data;return p[1]>200&&p[2]>200&&p[0]<30&&p[3]>200})()')
                page.locator('[data-layer="gaze"]').uncheck()
                page.evaluate('''()=>{window.numberLabels=[];const ctx=document.querySelector('.sr-stage canvas').getContext('2d'),draw=ctx.fillText;ctx.fillText=function(text,...args){if(/^\\d+$/.test(String(text)))numberLabels.push(String(text));return draw.call(this,text,...args)};}''')
                page.locator('[data-layer="scanpath"]').check()
                page.locator('#sr-seek').evaluate('(e)=>{e.value=.3;e.dispatchEvent(new Event("input"));}')
                page.wait_for_function('numberLabels.includes("1")')
                assert not downloads,downloads
                assert before=={p.name:p.read_bytes() for p in folder.iterdir() if p.is_file()}
                # Export remains optional. Decode both chosen exports to verify
                # a moving cyan point and a dark numbered-fixation marker.
                for button,prefix,position in [('sr-gaze-export','gaze_',[128,80]),('sr-scan-export','scan_',[135,80])]:
                    with page.expect_download(timeout=20000) as exported:page.locator('#'+button).click()
                    assert exported.value.suggested_filename.startswith(prefix)
                    data=Path(exported.value.path()).read_bytes();assert len(data)>1000
                    pixel=page.evaluate('''async ({data,position})=>{const u=URL.createObjectURL(new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],{type:'video/webm'})),v=document.createElement('video');v.muted=true;
                      try{await new Promise((r,j)=>{v.onloadedmetadata=r;v.onerror=j;v.src=u});await new Promise((r,j)=>{v.onseeked=r;v.onerror=j;v.currentTime=.3});const c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;const ctx=c.getContext('2d');ctx.drawImage(v,0,0);return Array.from(ctx.getImageData(...position,1,1).data)}
                      finally{v.removeAttribute('src');v.load();URL.revokeObjectURL(u)}}''',{'data':base64.b64encode(data).decode(),'position':position})
                    assert pixel[2]>pixel[0]+50,pixel
                    if prefix=='gaze_':assert pixel[1]>pixel[0]+80 and pixel[2]>200,pixel
                    else:assert pixel[0]<100 and pixel[2]<200,pixel
                page.locator('#sr-close').click()
                expect(page.locator('#evaluation-hub')).to_be_visible()
                expect(page.locator('[data-hub-tab="results"]')).to_have_attribute('aria-selected','true')
                assert before=={p.name:p.read_bytes() for p in folder.iterdir() if p.is_file()}
                # Original download is also native: never a fetch -> Blob copy.
                page.evaluate('SessionReplay.open(nativeSession)')
                assert page.locator('.sr-stage video').get_attribute('src').startswith('/api/eval/artifact?')
                with page.expect_download() as event:page.locator('#sr-original').click()
                original=Path(tmp)/'evaluaciones/NATIVE_STREAM/video_pantalla.webm'
                assert Path(event.value.path()).read_bytes()==original.read_bytes()
                page.locator('#sr-close').click()
                # Missing server files give a media error, not "Failed to fetch".
                page.evaluate('SessionReplay.open({...nativeSession,pid:"MISSING_VIDEO"})')
                expect(page.locator('#sr-status')).to_contain_text('archivo no disponible')
                expect(page.locator('#sr-original')).to_be_disabled()
                page.locator('#sr-close').click()
                assert not errors,errors
                assert not any(kind in ('fetch','xhr') for kind,_ in requests),requests
                browser.close()
        finally:
            server.should_exit=True;thread.join(10);listener.close()
        assert not thread.is_alive(),'Loopback test server did not stop'
    print('OK: HTTP/Range sin fetch; Ver con capas sin autoexportar, punto/números visibles y exportados, retorno a Resultados y originales intactos')


if __name__=='__main__':run()
