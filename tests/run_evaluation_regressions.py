"""Run the baseline evaluation suites; logs remain outside the repository."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import subprocess
import sys

ROOT=Path(__file__).resolve().parents[1]
PY=str(ROOT/'venv/bin/python')
FILES=['ui_usability.py','ui_eyetrack.py','ui_session_replay.py','ui_recording_viewport.py','ui_gaze_heatmap.py','ui_global_heatmap.py','ui_gaze_view_identity.py','ui_usability_protocol.py','ui_semantic_protocol.py','ui_evaluation_archive.py','ui_usability_artifacts.py','ui_protocol_complete.py','ui_evaluation_hub.py','ui_server_replay.py']
commands=[('pytest',[PY,'-m','pytest','-q']),('node',['node','--test',*map(str,sorted((ROOT/'tests').glob('test_*.js')))])]+[(f,[PY,str(ROOT/'tests'/f)]) for f in FILES]
def run(item):
    name,cmd=item;r=subprocess.run(cmd,cwd=ROOT,capture_output=True,text=True,timeout=240)
    log=Path('/tmp/opencode')/('evaluation-'+name+'.log');log.write_text(r.stdout+r.stderr)
    print(('PASS ' if r.returncode==0 else 'FAIL ')+name,flush=True)
    if r.returncode:print((r.stdout+r.stderr)[-6000:],flush=True)
    return r.returncode
if __name__=='__main__':
    with ThreadPoolExecutor(max_workers=4) as pool:codes=list(pool.map(run,commands))
    sys.exit(any(codes))
