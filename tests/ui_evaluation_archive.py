"""Loopback archive + repeat participant + scoped cleanup with real IndexedDB."""
from pathlib import Path
from urllib.parse import urlsplit
from unittest.mock import patch
import os
import tempfile
import shutil
import sys
from playwright.sync_api import sync_playwright
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from app import app
import evaluation_storage
from fastapi.testclient import TestClient

def run():
    with tempfile.TemporaryDirectory(dir='/tmp/opencode') as tmp,patch.dict(os.environ,{'IAJEDREZ_EVALUATION':'1'}),patch.object(evaluation_storage,'ROOT',Path(tmp)/'evaluaciones'),TestClient(app,base_url='http://localhost:8765',client=('127.0.0.1',1234)) as client,sync_playwright() as p:
        browser=p.chromium.launch(executable_path=shutil.which('google-chrome'));page=browser.new_page(viewport={'width':1440,'height':1000});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept())
        def route(route):
            req=route.request;url=urlsplit(req.url)
            if url.hostname!='localhost':route.abort();return
            headers={k:v for k,v in req.headers.items() if k in ('content-type','x-iajedrez-evaluation','origin')}
            r=client.request(req.method,url.path+('?' + url.query if url.query else ''),content=req.post_data_buffer,headers=headers)
            route.fulfill(status=r.status_code,body=r.content,content_type=r.headers.get('content-type','text/plain'))
        page.route('**/*',route);ids=[]
        for pid in ['P01','P02','P03','P01']:
            page.goto('http://localhost:8765/?game=entrevista&evaluation=1')
            page.wait_for_function('window.UsabilityArtifacts && IAjedrezEvaluation.ready()')
            sid=page.evaluate("""async pid=>{UsabilityStudy.begin({pid,experiencia:'Fixture',bando:'w',confirm_repeat:pid==='P01'});IHCEvaluation.protocol.start('tarea1');IHCEvaluation.protocol.result('lograda');await GazeViews.putData(IHCEvaluation.session.id,'fixture','FRAME-'+pid);IHCEvaluation.close({present:false});return IHCEvaluation.session.id;}""",pid);ids.append(sid)
            assert page.evaluate('async()=>{try{await EvaluationArchive.cleanup();return false}catch{return true}}')
            # Phase-3 archive test uses explicit artifact fixtures. Actual PNG
            # rendering and the report are exercised by phase-4 integration.
            page.evaluate("""()=>{window.UsabilityArtifacts.generate=async()=>{const png=Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg=='),c=>c.charCodeAt(0)),files={'informe.html':'<h1>Fixture</h1>'};for(let i=1;i<=5;i++)for(const kind of ['heatmap','evolucion'])files[kind+'_tarea'+i+'.png']=new Blob([png]);return files;};}""")
            ack=page.evaluate('EvaluationArchive.save()');assert ack['complete'],ack
        assert (Path(tmp)/'evaluaciones/P01/sesion.json').exists()
        assert (Path(tmp)/'evaluaciones/P01/sesiones'/ids[-1]/'sesion.json').exists()
        # A complete metadata-only manifest cannot authorize deleting a stray
        # original recording chunk which has not actually been backed up.
        page.evaluate('GazeViews.putData(IHCEvaluation.session.id,"recording-0",new Blob(["unbacked"]))')
        assert page.evaluate('async()=>{try{await EvaluationArchive.cleanup();return false}catch{return true}}')
        page.evaluate('()=>new Promise((resolve,reject)=>{const r=indexedDB.open("iajedrez-evaluation-views",1);r.onsuccess=()=>{const db=r.result,tx=db.transaction("frames","readwrite");tx.objectStore("frames").delete(IHCEvaluation.session.id+":recording-0");tx.oncomplete=()=>{db.close();resolve()};tx.onerror=()=>reject(tx.error);};})')
        assert page.evaluate('EvaluationArchive.cleanup()') is True
        assert page.evaluate('(id)=>localStorage.getItem("iajedrez:evaluation:"+id)!==null',ids[1])
        assert page.evaluate('(ids)=>Promise.all(ids.map(id=>GazeViews.getData(id,"fixture")))',[ids[0],ids[-1]])==[None,None]
        assert page.evaluate('(id)=>GazeViews.getData(id,"fixture")',ids[1])=='FRAME-P02'
        page.evaluate('IHCEvaluation.exportData()')
        assert page.evaluate('(id)=>localStorage.getItem("iajedrez:evaluation:"+id)===null',ids[-1])
        assert (Path(tmp)/'evaluaciones/P01/sesion.json').exists()
        assert not errors,errors
        browser.close();print('OK: archivo inmutable, PID repetido sin sobrescritura, rechazo de limpieza parcial y limpieza P01 sin tocar P02/P03/servidor')
if __name__=='__main__':run()
