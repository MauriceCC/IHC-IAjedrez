"""Semantic events cover local/server/detail/step responses without duplicate requests."""
from pathlib import Path
from urllib.parse import urlsplit
import shutil
import sys
from playwright.sync_api import sync_playwright, expect
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from app import app
from fastapi.testclient import TestClient

def run():
    with TestClient(app) as client,sync_playwright() as p:
        browser=p.chromium.launch(executable_path=shutil.which('google-chrome'))
        page=browser.new_page(viewport={'width':1440,'height':1000});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        def route(route):
            req=route.request;url=urlsplit(req.url)
            if url.hostname!='localhost':route.abort();return
            if url.path=='/api/review/query':
                # Deterministic server-response fixture; no installed Stockfish
                # process is needed to exercise the HTTP branch of ask().
                route.fulfill(json={'question':'Fixture HTTP','target_ply':31,'supported':True,'paragraphs':['La respuesta HTTP utiliza evidencia guardada de esta posición.'],'lines':[]});return
            headers={'Content-Type':req.headers['content-type']} if 'content-type' in req.headers else {}
            r=client.request(req.method,url.path+('?' + url.query if url.query else ''),content=req.post_data,headers=headers)
            route.fulfill(status=r.status_code,body=r.content,content_type=r.headers.get('content-type','text/plain'))
        page.route('**/*',route)
        page.goto('http://localhost:8765/?game=entrevista&evaluation=1')
        page.wait_for_function('window.EvaluationSemantic && IAjedrezEvaluation.ready()')
        page.evaluate('UsabilityStudy.begin({pid:"SEM",bando:"w",experiencia:"Fixture"});choosePlayer("w");consultMove(31);render()')
        page.keyboard.press('Control+Alt+3');page.keyboard.press('Control+Alt+s')
        for i,question in enumerate(['¿Por qué 16. e4 fue un error grave?','¿Cómo sigue la partida después de 16. e4?','Describe minuciosamente esta decisión particular sin repetir.'],1):
            page.locator('#question').fill(question);page.locator('#question').press('Enter')
            expect(page.locator('#t-'+str(i))).to_be_visible()
        page.locator('#deepen-3-0').click()
        assert page.evaluate('IHCEvaluation.session.events.filter(e=>e.event==="profundizar").length')==1
        page.locator('#step-ask-3-0').fill('¿Qué amenaza plantea el rival?');page.locator('#step-send-3-0').click()
        page.wait_for_function('stepChats.length===1 && !busy')
        events=page.evaluate('IHCEvaluation.session.events.filter(e=>["consulta_enviada","respuesta_recibida","respuesta_visible"].includes(e.event))')
        sent=[e for e in events if e['event']=='consulta_enviada'];assert len(sent)==4,events
        for e in sent:
            chain=[r for r in events if r['id_solicitud']==e['id_solicitud']]
            assert [r['event'] for r in chain]==['consulta_enviada','respuesta_recibida','respuesta_visible'],chain
            assert all(r['pid']=='SEM' and r['task_id']=='tarea3' and r['run_id'] and r['board_fen'] for r in chain)
            assert chain[0]['t']<=chain[1]['t']<=chain[2]['t']
        page.keyboard.press('Control+Alt+l')
        r=page.evaluate('IHCEvaluation.session.usability.runs[0]')
        assert r['consultas_enviadas']==4 and r['latencia_media_s'] is not None and r['tiempo_neto_s']<=r['tiempo_total_s']
        assert {h['id'] for h in r['hitos_alcanzados']}=={'consulta','respuesta','explica_error'}
        assert not errors,errors
        browser.close();print('OK: correlación única envío/recibida/visible en cuatro rutas, Profundizar, reloj y neto sin eye tracking')
if __name__=='__main__':run()
