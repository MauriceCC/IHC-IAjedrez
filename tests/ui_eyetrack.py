"""Browser regression tests with a simulated WebGazer (no camera/server needed).

Run: venv/bin/python tests/ui_eyetrack.py
Uses installed Google Chrome, or Playwright Chromium when Chrome is unavailable.
"""
from pathlib import Path
import shutil

from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
HTML = """<!doctype html><html><head><meta charset="utf-8"></head><body>
<div id="results" data-aoi="respuesta"></div><div id="tree" data-aoi="lista"></div>
<script src="/static/eyetrack-core.js"></script><script src="/static/eyetrack.js"></script>
</body></html>"""
MOCK = """
window.training=[];window.cameraStops=0;window.cameraRequests=0;
const originalMedia=async()=>{
 window.cameraRequests++;
 if(window.denyCamera)throw new DOMException('Permission denied','NotAllowedError');
 const stream=new MediaStream();
 stream.getTracks=()=>[{stop:()=>window.cameraStops++}];
 return stream;
};
Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:originalMedia},configurable:true});
window.originalMedia=originalMedia;
window.webgazer={
 params:{videoElementId:'webgazerVideoFeed'},
 setGazeListener(fn){this.listener=fn;},
 async begin(){
  await Promise.resolve();
  const stream=await navigator.mediaDevices.getUserMedia({video:true});
  const container=document.createElement('div');container.id='webgazerVideoContainer';
  Object.assign(container.style,{position:'fixed',right:'18px',bottom:'18px',width:'320px',height:'240px',zIndex:'100002',background:'black'});
  const video=document.createElement('video');video.id=this.params.videoElementId;
  video.srcObject=stream;container.append(video);document.body.append(container);
  this.timer=setInterval(()=>{
   const dot=document.querySelector('.et-dot');
   const r=dot?.getBoundingClientRect();
   const key=r?`${r.left}:${r.top}`:'';
   if(key!==this.target){this.target=key;this.targetSince=Date.now();}
   // Simulate a large transient error while the eyes move to the new point.
   const bias=Date.now()-this.targetSince<900?600:(window.predictionBias||0);
   this.listener(window.noPredictions?null:r?{x:r.left+r.width/2+bias,y:r.top+r.height/2}:{x:100,y:100});
  },50);
 },
 removeMouseEventListeners(){},
 recordScreenPosition(x,y,type){window.training.push({x,y,type,t:Date.now()});},
 // Match WebGazer's Firefox behavior: transparent but still occupying its box.
 showVideoPreview(show){const el=document.getElementById('webgazerVideoContainer');if(el)el.style.opacity=show?'1':'0';},
 end(){clearInterval(this.timer);document.getElementById('webgazerVideoContainer')?.remove();}
};
"""


def run():
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=shutil.which("google-chrome"))
        page = browser.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))

        def route(request):
            path = request.request.url.split("?", 1)[0].replace("http://localhost:8765", "")
            if path == "/static/vendor/webgazer-3.5.3.js":
                request.fulfill(body=MOCK, content_type="application/javascript")
            elif path in ("/static/eyetrack.js", "/static/eyetrack-core.js"):
                request.fulfill(body=(ROOT / path.lstrip("/")).read_text(), content_type="application/javascript")
            else:
                request.fulfill(body=HTML, content_type="text/html")

        page.route("**/*", route)
        url = "http://localhost:8765/?game=entrevista&eyetrack=1&debug=1"
        page.clock.install()
        page.goto(url)
        # Rejecting consent must not even load WebGazer or request a camera.
        page.locator('[data-choice="no"]').click()
        assert page.evaluate("typeof window.webgazer") == "undefined"
        expect(page.locator("#et-state")).to_contain_text("Sin consentimiento")
        assert page.evaluate("window.__studyExport().eventos[0].acepta") is False

        page.goto(url)
        page.locator('[data-choice="yes"]').click()
        expect(page.locator(".et-cal")).to_be_visible()
        assert page.evaluate("navigator.mediaDevices.getUserMedia===window.originalMedia")
        assert page.evaluate("window.cameraRequests") == 1
        # Clicking outside the target must not train the model.
        page.locator(".et-cal").click(position={"x": 10, "y": 10})
        assert page.evaluate("window.training.length") == 0

        def calibrate(low_quality=False):
            expect(page.locator("#webgazerVideoContainer")).to_have_css("opacity", "0")
            expect(page.locator("#webgazerVideoContainer")).to_have_css("pointer-events", "none")
            # Real pointer clicks catch overlays that would obstruct the target.
            for _ in range(9):
                count = page.evaluate("window.training.length")
                page.evaluate("document.querySelector('.et-dot').click()")
                assert page.evaluate("window.training.length") == count
                page.clock.run_for(1000)
                for click in range(5):
                    page.locator(".et-dot").click()
                    # Multiple clicks in the same instant must not add samples.
                    page.evaluate("document.querySelector('.et-dot')?.click()")
                    assert page.evaluate("window.training.length") == count + click + 1
                    if click < 4:
                        page.clock.run_for(400)
            expect(page.locator(".et-instructions")).to_contain_text("Validación")
            expect(page.locator("#webgazerVideoContainer")).to_have_css("opacity", "0")
            page.clock.run_for(15100)
            if low_quality:
                expect(page.locator(".et-card")).to_contain_text("La calibración no fue buena")
                expect(page.locator(".et-point-errors li")).to_have_count(5)
                return
            expect(page.locator("#et-state")).to_contain_text("Seguimiento activo")
            expect(page.locator("#webgazerVideoContainer")).to_have_css("opacity", "1")

        calibrate()
        assert page.evaluate("window.training.length") == 45
        points = page.evaluate("window.__studyExport().calibracion.puntos")
        assert len(points) == 5
        assert all(point["muestras"] > 0 and point["error_px"] < 1 for point in points)
        assert page.evaluate("window.__studyExport().calibracion.tiempos.adaptacion_ms") == 1000
        assert page.evaluate("window.training.every((p,i,a)=>!i||p.t-a[i-1].t>=400)")
        page.locator(".et-calibration-report").click()
        expect(page.locator(".et-point-errors li")).to_have_count(5)
        page.get_by_role("button", name="Cerrar", exact=True).click()
        page.keyboard.press("Control+Shift+K")
        expect(page.locator(".et-cal")).to_be_visible()
        # A second shortcut must not create concurrent calibrations.
        page.keyboard.press("Control+Shift+K")
        assert page.locator(".et-cal").count() == 1
        calibrate()
        assert page.evaluate("window.training.length") == 90
        assert page.evaluate("window.__studyExport().calibracion.intentos") == 2
        page.clock.run_for(200)
        assert page.evaluate("window.__gazeLog.length") > 0
        page.locator('[data-action="stop"]').click()
        expect(page.locator("#et-state")).to_contain_text("detenido")
        assert page.evaluate("window.cameraStops") == 1
        count = page.evaluate("window.__gazeLog.length")
        page.clock.run_for(11000)
        assert page.evaluate("window.__gazeLog.length") == count
        assert page.locator("#webgazerVideoContainer").count() == 0

        # Failed validation keeps the warning and exposes per-point diagnostics.
        page.goto(url)
        page.evaluate("window.predictionBias=206")
        page.locator('[data-choice="yes"]').click()
        expect(page.locator(".et-cal")).to_be_visible()
        calibrate(low_quality=True)
        assert 200 < page.evaluate("window.__studyExport().calibracion.error_calibracion_px") < 210
        assert all(abs(point['bias_x_px']-206)<1 and abs(point['bias_y_px'])<1 for point in page.evaluate('window.__studyExport().calibracion.puntos'))
        page.locator('[data-action="continue"]').click()
        expect(page.locator("#et-state")).to_contain_text("calidad baja")
        page.locator('[data-action="stop"]').click()

        page.goto(url)
        page.evaluate("window.noPredictions=true")
        page.locator('[data-choice="yes"]').click()
        expect(page.locator(".et-cal")).to_be_visible()
        calibrate(low_quality=True)
        assert all(point["error_px"] is None and point["muestras"] == 0
                   for point in page.evaluate("window.__studyExport().calibracion.puntos"))
        expect(page.locator(".et-point-errors")).to_contain_text("sin predicciones")

        # Failed camera permission: readable error, restored API, no calibration.
        page.goto(url)
        page.evaluate("window.denyCamera=true")
        page.locator('[data-choice="yes"]').click()
        expect(page.locator(".et-card")).to_contain_text("Permiso de cámara denegado")
        assert page.evaluate("navigator.mediaDevices.getUserMedia===window.originalMedia")
        assert page.locator(".et-cal").count() == 0
        assert not errors, errors
        browser.close()
        print("OK: consentimiento, inicio, tiempos de calibración, diagnósticos, baja calidad, sin predicciones, recalibración, detención y permiso denegado")


if __name__ == "__main__":
    run()
