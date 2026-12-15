"""Participant isolation (including repeat pid) and keyboard stopwatch without KLM."""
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
            headers={'Content-Type':req.headers['content-type']} if 'content-type' in req.headers else {}
            r=client.request(req.method,url.path+('?' + url.query if url.query else ''),content=req.post_data,headers=headers)
            route.fulfill(status=r.status_code,body=r.content,content_type=r.headers.get('content-type','text/plain'))
        page.route('**/*',route);page.clock.install();scopes=[]
        for pid in ['P01','P02','P03','P01']:
            page.goto('http://localhost:8765/?game=entrevista&evaluation=1')
            page.wait_for_function('window.UsabilityStudy && IAjedrezEvaluation.ready()')
            page.evaluate('(pid)=>UsabilityStudy.begin({pid,edad:25,elo_aproximado:1000,experiencia:"Fixture",bando:"w"})',pid)
            assert page.evaluate('threads.length===0&&stepChats.length===0&&reviewed.size===0&&state.cursor===0&&!userConfirmed&&reviewSide==="user"')
            scopes.append(page.evaluate('evaluationScope'))
            assert page.evaluate('!IHCEvaluation.session.methods.klm')
            page.keyboard.press('Control+Alt+s');page.clock.run_for(1000)
            page.keyboard.press('Control+Alt+p');page.clock.run_for(2000)
            page.keyboard.press('Control+Alt+p');page.clock.run_for(1000)
            page.keyboard.press('Control+Alt+y');page.keyboard.press('Control+Alt+e');page.keyboard.press('Control+Alt+h')
            r=page.evaluate('IHCEvaluation.session.usability.runs[0]')
            assert r['resultado']=='lograda_con_ayuda' and r['ayudas']==1
            assert 1.9<r['tiempo_total_s']<2.2 and r['tiempo_bruto_s']>=4
            page.evaluate("ask('¿Por qué 16. e4 fue un error grave?')")
            expect(page.locator('#t-1')).to_be_visible()
            assert page.evaluate('reviewed.size')==1
        assert len(set(scopes))==4
        assert page.evaluate('Object.keys(localStorage).filter(k=>k.startsWith("iajedrez:conversation:v2:P01:")).length')==2
        page.goto('http://localhost:8765/?game=entrevista')
        assert page.locator('#protocol-open,#protocol-setup').count()==0
        assert not errors,errors
        browser.close();print('OK: protocolo sin KLM, cronómetro/pausas/ayudas/resultados, P01/P02/P03/P01 aislados, sin flag intacto')
if __name__=='__main__':run()
