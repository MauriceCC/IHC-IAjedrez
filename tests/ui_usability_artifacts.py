"""Real Canvas PNGs and report from two synthetic recorded views, archived to disk."""
from pathlib import Path
from urllib.parse import urlsplit
from unittest.mock import patch
import os
import tempfile
import shutil
import struct
import sys
from playwright.sync_api import sync_playwright
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from app import app
import evaluation_storage
from fastapi.testclient import TestClient

def run():
    with tempfile.TemporaryDirectory(dir='/tmp/opencode') as tmp,patch.dict(os.environ,{'IAJEDREZ_EVALUATION':'1'}),patch.object(evaluation_storage,'ROOT',Path(tmp)/'evaluaciones'),TestClient(app,base_url='http://localhost:8765',client=('127.0.0.1',1234)) as client,sync_playwright() as p:
        browser=p.chromium.launch(executable_path=shutil.which('google-chrome'));page=browser.new_page(viewport={'width':1440,'height':1000});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        def route(route):
            req=route.request;url=urlsplit(req.url)
            if url.hostname!='localhost':route.abort();return
            headers={k:v for k,v in req.headers.items() if k in ('content-type','x-iajedrez-evaluation','origin')}
            r=client.request(req.method,url.path+('?' + url.query if url.query else ''),content=req.post_data_buffer,headers=headers)
            route.fulfill(status=r.status_code,body=r.content,content_type=r.headers.get('content-type','text/plain'))
        page.route('**/*',route);page.clock.install()
        page.goto('http://localhost:8765/?game=entrevista&evaluation=1')
        page.wait_for_function('window.UsabilityArtifacts && IAjedrezEvaluation.ready()')
        page.evaluate("""()=>{UsabilityStudy.begin({pid:'ART',bando:'w',experiencia:'<script>no ejecutar</script>'});const E=IHCEvaluation,r=E.protocol.start('tarea3'),s=E.session;
          for(const id of ['v1','v2']){s.gaze_views.views.push({id,label:'Fixture '+id,viewport:{width:1000,height:600},state:{classes:'',root_style:''},regions:[],scroll:{document:{x:0,y:0},containers:[]}});E.gazeContext.frames.set(id,'<body xmlns="http://www.w3.org/1999/xhtml" style="background:white;width:1000px;height:600px"><h2>Vista '+id+'</h2></body>');}
          const gaze=[];for(const [offset,id,aoi] of [[0,'v1','tablero'],[350,'v2','chips']])for(let i=0;i<6;i++)gaze.push({session_id:s.id,task_id:r.task_id,run_id:r.id,t:r.start_t+offset+i*50,x:100,y:100,valid:true,rostro:true,phase:'evaluation',view_id:id,aoi,segment:1,calibration_error_px:10,calibration_quality:'alta'});
          s.eye={gaze,calibracion:{error_calibracion_px:10,viewport:{width:1000,height:600}}};E.record('consulta_enviada',{t:r.start_t+100,id_solicitud:'fixture',ply:31});E.record('respuesta_visible',{t:r.start_t+450,id_solicitud:'fixture',ply:31});
        }""")
        page.clock.run_for(1000)
        page.evaluate("IHCEvaluation.protocol.help();IHCEvaluation.protocol.result('lograda_con_ayuda');IHCEvaluation.close({present:false})")
        assert page.evaluate('EvaluationArchive.aoiRows(IHCEvaluation.session).reduce((n,r)=>n+r.dwell_ms,0)')==500
        svg=page.evaluate('UsabilityArtifacts.timelineSVG(IHCEvaluation.session,"tarea3")')
        assert '#f6bc74' in svg and 'fijación estimada' in svg and 'consulta_enviada' in svg
        ack=page.evaluate('EvaluationArchive.save()');assert ack['complete'],ack
        folder=Path(tmp)/'evaluaciones/ART'
        for task in range(1,6):
            for kind in ['heatmap','evolucion']:
                data=(folder/f'{kind}_tarea{task}.png').read_bytes();assert data.startswith(b'\x89PNG\r\n\x1a\n');w,h=struct.unpack('>II',data[16:24]);assert w>=1000 and h>=500
        report=(folder/'informe.html').read_text();assert '&lt;script&gt;' in report and '<script>' not in report and report.count('<img ')==10
        assert 'lograda_con_ayuda' in (folder/'tareas.csv').read_text(encoding='utf-8-sig')
        assert not errors,errors
        browser.close();print('OK: 10 PNG reales, vista dominante, AOI/fijaciones, esperas e hitos en gráfico y HTML escapado, guardado completo')
if __name__=='__main__':run()
