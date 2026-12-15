"""Integration on the real IAjedrez page with WebGazer simulated, no webcam.

venv/bin/python tests/ui_usability.py
"""
import json
from pathlib import Path
import shutil
import sys
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from fastapi.testclient import TestClient
from app import app
from ui_eyetrack import MOCK


def run():
    with TestClient(app) as client, sync_playwright() as p:
        browser = p.chromium.launch(executable_path=shutil.which("google-chrome"))
        page = browser.new_page(viewport={"width": 1440, "height": 1000})
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))

        def route(route):
            request = route.request
            url = urlsplit(request.url)
            if url.hostname != "localhost":
                route.abort()
                return
            if url.path == "/static/vendor/webgazer-3.5.3.js":
                route.fulfill(body=MOCK + "\nwebgazer.pause=function(){};webgazer.resume=async function(){};", content_type="application/javascript")
                return
            response = client.request(request.method, url.path + ("?" + url.query if url.query else ""), content=request.post_data)
            route.fulfill(status=response.status_code, body=response.content,
                          content_type=response.headers.get("content-type", "text/plain"))

        page.route("**/*", route)
        page.clock.install()
        base = "http://localhost:8765/?game=entrevista"
        page.goto(base)
        try:
            expect(page.locator("#next")).to_be_enabled(timeout=20000)
        except AssertionError:
            print("Errores de página:", errors)
            print("Resultados:", page.locator("#results").inner_text())
            raise
        assert page.evaluate("typeof window.IHCEvaluation") == "undefined"
        assert page.locator("#evaluation-panel").count() == 0

        page.goto(base + "&evaluation=1&fitts=1&klm=1&eyetrack=1&debug=1&pid=P_TEST")
        expect(page.locator('[data-choice="yes"]')).to_be_visible()
        page.locator('[data-choice="yes"]').click()
        expect(page.locator(".et-cal")).to_be_visible()
        for _ in range(9):
            page.clock.run_for(1000)
            for click in range(5):
                page.locator(".et-dot").click()
                if click < 4:
                    page.clock.run_for(400)
        page.clock.run_for(15100)
        expect(page.locator("#et-state")).to_contain_text("Seguimiento activo")
        assert page.evaluate("IHCEvaluation.session.fitts.length") == 0
        assert page.evaluate("IHCEvaluation.session.actions.length") == 0
        assert page.evaluate("IHCEvaluation.session.inicio_t===window.__gazeT0")

        # Configure through the same public service used by the evaluator form.
        page.evaluate("""()=>{
         IHCEvaluation.setDeviceProfile('test-mouse-fixed-speed',true);
         const task=IHCEvaluation.putTask({id:'navigation',name:'Navegar',description:'M antes de la unidad; H no se supone.',
          start:{type:'manual'},end:{type:'manual'},times:{R:.1},methods:[
           {id:'mouse',name:'Ratón',sequence:'M+P+B+R'},
           {id:'keyboard',name:'Teclado',sequence:'M+K'}]});
         IHCEvaluation.armTask(task.id,'mouse');
         IHCEvaluation.capture.setGoal('#next');
        }""")
        page.keyboard.press("Alt+Shift+T")
        assert page.evaluate("IHCEvaluation.activeRun!==null")

        # Measured motion does not include a 1 s stationary preparation period.
        box = page.locator("#next").bounding_box()
        x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
        page.mouse.move(x - 160, y - 80)
        page.clock.run_for(1000)
        for i in range(1, 11):
            page.mouse.move(x - 160 + 16 * i, y - 80 + 8 * i)
            page.clock.run_for(20)
        page.mouse.click(x, y)
        sample = page.evaluate("IHCEvaluation.session.fitts.at(-1)")
        assert sample["quality"] == "operacional", sample
        assert 60 <= sample["mt_ms"] < 600, sample
        assert sample["path_px"] >= sample["D"] - 1
        assert sample["task_id"] == "navigation"
        assert sample["session_id"] == page.evaluate("IHCEvaluation.session.id")

        # Dynamic aria-busy controls instrument actual blocking, not all fetches.
        page.evaluate("document.querySelector('#results').setAttribute('aria-busy','true')")
        page.clock.run_for(250)
        page.evaluate("document.querySelector('#results').setAttribute('aria-busy','false')")
        page.clock.run_for(50)
        assert page.evaluate("IHCEvaluation.activeRun.actions.some(a=>a.op==='R'&&a.duration_ms>=200)")
        page.keyboard.press("Alt+Shift+T")
        assert page.evaluate("IHCEvaluation.session.runs[0].status") == "completada"

        page.mouse.click(8, 85)
        assert page.evaluate("IHCEvaluation.session.fitts.at(-1).reasons.includes('clic_fallido')")
        page.evaluate("window.dispatchEvent(new Event('resize'))")
        page.locator('#next').click()
        assert page.evaluate("IHCEvaluation.session.fitts.at(-1).quality") == 'invalida'

        # Controlled goals with real mouse events and varied movement geometry.
        # These are TEST observations, never shipped as experimental results.
        # Isolate these fit trials from the deliberately faster initial sample.
        page.evaluate("IHCEvaluation.setDeviceProfile('test-fit-mouse-fixed-speed',true)")
        for trial in range(16):
            box = page.locator("#next").bounding_box()
            x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
            distance = 45 + trial * min(18, (x - 80) / 15)
            page.mouse.move(x - distance, y - 10)
            page.clock.run_for(250)
            import math
            step_ms = (.2 + .18 * math.log2(1 + distance / box["width"])) * 100
            for step in range(1, 11):
                page.mouse.move(x - distance + distance * step / 10, y - 10 + step)
                page.clock.run_for(step_ms)
            page.mouse.click(x, y)
        model = page.evaluate("IHCEvaluation.analyse().fitts.models.find(m=>m.reliable)")
        assert model and model["n"] >= 12, page.evaluate("IHCEvaluation.analyse().fitts.models")
        page.evaluate("""()=>{
         const last=IHCEvaluation.session.fitts.filter(r=>r.quality==='operacional').at(-1);
         IHCEvaluation.putTask({id:'fit-test',name:'Prueba de integración híbrida',start:{type:'manual'},end:{type:'manual'},methods:[{id:'fit',name:'Ratón',sequence:'M+P+B',pointing:[{start:last.start,rect:last.rect,context:last.context}]}]});
         IHCEvaluation.startTask('fit-test','fit');
         IHCEvaluation.finishTask('completada');
        }""")
        assert page.evaluate("IHCEvaluation.analyse().tasks.at(-1).hybrid.available")

        # Declarative click conditions include their clicks, not prior motion.
        page.evaluate("""()=>{
         IHCEvaluation.putTask({id:'automatic',name:'Inicio y final automáticos',start:{type:'click',selector:'#first'},end:{type:'click',selector:'#next'},methods:[{id:'auto',name:'Clics',sequence:'M+B+P+B'}]});
         IHCEvaluation.armTask('automatic','auto');
         IHCEvaluation.capture.setGoal(null);
        }""")
        page.locator('#first').click()
        assert page.evaluate("IHCEvaluation.activeRun.task_id") == 'automatic'
        page.locator('#next').click()
        assert page.evaluate("IHCEvaluation.activeRun") is None
        assert page.evaluate("IHCEvaluation.session.runs.at(-1).status") == 'completada'

        # Automatic completion on the end of an explicitly blocking response.
        page.evaluate("""()=>{
         IHCEvaluation.putTask({id:'response-end',name:'Esperar respuesta bloqueante',start:{type:'manual'},end:{type:'system_idle'},methods:[{id:'wait',name:'Esperar',sequence:'M+R'}]});
         IHCEvaluation.startTask('response-end','wait');
         document.querySelector('#results').setAttribute('aria-busy','true');
        }""")
        page.clock.run_for(250)
        page.evaluate("document.querySelector('#results').setAttribute('aria-busy','false')")
        page.clock.run_for(50)
        assert page.evaluate("IHCEvaluation.activeRun") is None
        assert page.evaluate("IHCEvaluation.analyse().tasks.at(-1).blocking_s") >= .2

        # Time spent with KLM disabled is not added to a later response interval.
        page.evaluate("async()=>{await IHCEvaluation.setMethod('klm',false);IHCEvaluation.blocking('test',true)}")
        page.clock.run_for(1000)
        page.evaluate("async()=>{await IHCEvaluation.setMethod('klm',true)}")
        page.clock.run_for(200)
        page.evaluate("IHCEvaluation.blocking('test',false)")
        assert page.evaluate("IHCEvaluation.session.actions.filter(a=>a.op==='R').at(-1).duration_ms") < 500

        # Sensitive content never enters the keyboard log; content is not read.
        before = page.evaluate("IHCEvaluation.session.actions.filter(a=>a.op==='K').length")
        page.evaluate("()=>{const p=document.createElement('input');p.type='password';p.id='test-password';document.body.append(p);p.focus();}")
        page.keyboard.type("Sensitive!123")
        assert page.evaluate("IHCEvaluation.session.actions.filter(a=>a.op==='K').length") == before
        assert "Sensitive!123" not in page.evaluate("JSON.stringify(IHCEvaluation.exportData())")
        page.evaluate("document.querySelector('#test-password').remove()")

        # Independent toggles: repeated enable does not duplicate listeners.
        page.evaluate("async()=>{await IHCEvaluation.setMethod('fitts',false);await IHCEvaluation.setMethod('fitts',true);await IHCEvaluation.setMethod('fitts',true);}")
        count = page.evaluate("IHCEvaluation.session.fitts.length")
        page.locator("#next").click()
        assert page.evaluate("IHCEvaluation.session.fitts.length") == count + 1
        page.evaluate("async()=>{await IHCEvaluation.setMethod('eye',false)}")
        expect(page.locator("#et-state")).to_contain_text("pausa")
        gaze_count = page.evaluate("window.__gazeLog.length")
        page.clock.run_for(250)
        assert page.evaluate("window.__gazeLog.length") == gaze_count
        assert page.evaluate("IHCEvaluation.session.methods.fitts&&IHCEvaluation.session.methods.klm")
        page.evaluate("async()=>{await IHCEvaluation.setMethod('eye',true)}")
        page.clock.run_for(200)

        # Open the real results UI; actions within it must not affect samples.
        page.locator('[popovertarget="toolbar-menu"]').click()
        page.locator("#evaluation-open").click()
        page.locator('#hub-advanced > summary').click()
        page.locator('#evaluation-legacy-open').click()
        expect(page.locator("#evaluation-panel")).to_be_visible()
        count = page.evaluate("IHCEvaluation.session.fitts.length")
        for tab in range(6):
            page.locator(f'[data-tab="{tab}"]').click()
        assert page.evaluate("IHCEvaluation.session.fitts.length") == count

        # Task editor and alternative methods work without using the API.
        page.locator('[data-tab="3"]').click()
        page.locator('#ev-editor summary').click()
        page.locator('#ev-task-form [name="name"]').fill('Tarea desde formulario')
        page.locator('#ev-task-form [name="description"]').fill('M antes de la unidad rutinaria.')
        page.locator('[data-act="add-method"]').click()
        page.locator('.ev-method-seq').nth(1).fill('M+K')
        page.get_by_role('button', name='Guardar tarea', exact=True).click()
        assert page.evaluate("IHCEvaluation.session.tasks.at(-1).methods.length") == 2
        page.locator('[data-tab="5"]').click()

        # Storage failures are explicit, not silently dropped or truncated.
        assert page.evaluate("""()=>{const original=Storage.prototype.setItem;try{
         Storage.prototype.setItem=()=>{throw new DOMException('Quota','QuotaExceededError')};
         return !IHCEvaluation.save().ok&&IHCEvaluation.persistenceError.includes('Exporta');
        }finally{Storage.prototype.setItem=original;IHCEvaluation.save();}}""")
        with page.expect_download() as download:
            page.locator('[data-export="json"]').click()
        data = json.loads(Path(download.value.path()).read_text())
        assert data["eye"]["gaze"]
        assert data["fitts"]
        assert data["runs"]
        assert data["analysis"]["tasks"][0]["hybrid"]["available"] is False
        assert any(r["hybrid"]["available"] for r in data["analysis"]["tasks"])
        assert data["pid"] == "P_TEST"
        with page.expect_download() as download:
            page.locator('[data-export="fitts"]').click()
        assert "session_id" in Path(download.value.path()).read_text()

        # Close and assert that all capture listeners really stop.
        page.evaluate("IHCEvaluation.startTask('navigation','keyboard')")
        page.locator('[data-tab="0"]').click()
        page.locator('[data-act="finish-session"]').click()
        expect(page.locator('#evaluation-panel')).not_to_be_visible()
        expect(page.locator('#gaze-review-controls')).to_be_visible()
        page.locator('#gh-close').click()
        count = page.evaluate("IHCEvaluation.session.fitts.length")
        page.locator("#next").click()
        page.clock.run_for(300)
        assert page.evaluate("IHCEvaluation.session.fitts.length") == count
        assert page.evaluate("IHCEvaluation.capture.controller===null")
        assert page.evaluate("IHCEvaluation.session.status") == "finalizada"
        assert page.evaluate("IHCEvaluation.session.runs.at(-1).status") == 'incompleta'
        assert page.evaluate("JSON.parse(localStorage.getItem('iajedrez:evaluation:'+IHCEvaluation.session.id)).status") == 'finalizada'
        assert not errors, errors
        browser.close()
        print("OK: página real, captura simultánea, reloj, Fitts, KLM, R, privacidad, toggles, paneles, exportación y limpieza")


if __name__ == "__main__":
    run()
