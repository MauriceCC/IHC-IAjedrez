import base64
import uuid
from pathlib import Path
import pytest
from fastapi.testclient import TestClient
from app import app
import evaluation_storage as store

PNG=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==')

@pytest.fixture
def client(tmp_path,monkeypatch):
    monkeypatch.setenv('IAJEDREZ_EVALUATION','1');monkeypatch.setattr(store,'ROOT',tmp_path/'evaluaciones')
    with TestClient(app,base_url='http://127.0.0.1',client=('127.0.0.1',1234)) as c:yield c

def send(c,pid,sid,name,data,repeat=False):
    return c.post('/api/eval/save?evaluation=1',headers={'X-IAjedrez-Evaluation':'1'},json={'pid':pid,'session_id':sid,'filename':name,'data':data,'confirm_repeat':repeat})

def session(pid,sid):return {'id':sid,'pid':pid,'status':'finalizada','usability':{'participant':{'pid':pid},'runs':[]},'eye':None}

def test_disabled_remote_csrf_paths_and_limits(client,monkeypatch):
    sid=str(uuid.uuid4());s=session('P01',sid)
    assert client.post('/api/eval/save?evaluation=1',json={}).status_code==403
    assert client.get('/api/eval/participants').status_code==404
    assert client.get('/api/eval/participants?evaluation=1',headers={'Origin':'https://evil.test'}).status_code==403
    assert send(client,'../P01',sid,'sesion.json',s).status_code==422
    assert send(client,'P01',sid,'../app.py','bad').status_code==422
    assert send(client,'P01','../bad','sesion.json',s).status_code==422
    with TestClient(app,base_url='http://127.0.0.1',client=('192.168.1.2',99)) as remote:assert remote.get('/api/eval/participants?evaluation=1').status_code==403
    monkeypatch.setattr(store,'MAX_ARTIFACT',16)
    assert send(client,'P01',sid,'sesion.json',s).status_code==413
    monkeypatch.setenv('IAJEDREZ_EVALUATION','0')
    assert client.get('/api/eval/participants?evaluation=1').status_code==404

def test_n_participants_repeat_and_immutable_artifacts(client):
    for i in range(1,13):
        pid='P'+str(i).zfill(2);sid=str(uuid.uuid4())
        assert client.get('/api/eval/participants?evaluation=1').json()['next_pid']==pid
        assert send(client,pid,sid,'sesion.json',session(pid,sid)).status_code==200
    original=(store.ROOT/'P01'/'sesion.json').read_bytes();sid=str(uuid.uuid4())
    assert send(client,'P01',sid,'sesion.json',session('P01',sid)).status_code==409
    assert send(client,'P01',sid,'sesion.json',session('P01',sid),True).status_code==200
    assert (store.ROOT/'P01'/'sesiones'/sid/'sesion.json').exists()
    assert (store.ROOT/'P01'/'sesion.json').read_bytes()==original
    assert send(client,'P01',sid,'sesion.json',session('P01',sid),True).status_code==200
    changed={**session('P01',sid),'changed':True}
    assert send(client,'P01',sid,'sesion.json',changed,True).status_code==409
    # Cross the two-digit boundary without assuming P01–P05 or lexical order.
    for i in range(13,100):(store.ROOT/('P'+str(i))).mkdir()
    assert client.get('/api/eval/participants?evaluation=1').json()['next_pid']=='P100'

def test_complete_manifest_and_video_reassembly(client):
    sid=str(uuid.uuid4());pid='USER_12';s=session(pid,sid);s['recording']={'chunk_count':1,'mime':'video/webm'};s['eye']={'gaze':[{'valid':True}]}
    assert send(client,pid,sid,'sesion.json',s).status_code==200
    for name in ['tareas.csv','eventos.csv','mirada.csv','aoi.csv','informe.html']:assert send(client,pid,sid,name,'fixture').status_code==200
    for kind in ['heatmap','evolucion']:
        for i in range(1,6):assert send(client,pid,sid,f'{kind}_tarea{i}.png',base64.b64encode(PNG).decode()).status_code==200
    video=b'\x1aE\xdf\xa3synthetic-video';headers={'X-IAjedrez-Evaluation':'1'}
    for kind in ['pantalla','heatmap']:
        q=f'/api/eval/video?evaluation=1&pid={pid}&session_id={sid}&kind={kind}&ext=webm&total=2'
        assert client.post(q+'&finalize=true',headers=headers).status_code==409
        for index,part in enumerate([video[:8],video[8:]]):assert client.post(q+f'&index={index}',headers=headers,content=part).status_code==200
        result=client.post(q+'&finalize=true',headers=headers);assert result.status_code==200
        assert (store.ROOT/pid/f'video_{kind}.webm').read_bytes()==video
        assert not list((store.ROOT/pid).glob(f'.video_{kind}.webm.2.*'))
        # Receipts permit identical retries after temporary parts are removed.
        for index,part in enumerate([video[:8],video[8:]]):assert client.post(q+f'&index={index}',headers=headers,content=part).status_code==200
        assert client.post(q+'&finalize=true',headers=headers).json()['sha256']==result.json()['sha256']
        assert client.post(q+'&index=0',headers=headers,content=b'changed').status_code==409
        assert client.post(q.replace('total=2','total=1')+'&finalize=true',headers=headers).status_code==409
        assert (store.ROOT/pid/f'video_{kind}.webm').read_bytes()==video
    assert result.json()['complete'] is True

def test_symlink_escape_refused(client,tmp_path):
    outside=tmp_path/'outside';outside.mkdir();store.ROOT.mkdir();(store.ROOT/'P01').symlink_to(outside,target_is_directory=True)
    sid=str(uuid.uuid4())
    assert send(client,'P01',sid,'sesion.json',session('P01',sid)).status_code==403
    assert list(outside.iterdir())==[]

def test_video_manifest_discloses_missing_recording_and_unusable_gaze(client):
    sid=str(uuid.uuid4());pid='NO_VIDEO';s=session(pid,sid)
    assert send(client,pid,sid,'sesion.json',s).status_code==200
    status=store.manifest(store.ROOT/pid)
    assert status['unavailable'] and not any(name.startswith('video_') for name in status['missing'])
    sid=str(uuid.uuid4());pid='NO_GAZE';s=session(pid,sid)
    s['recording']={'chunk_count':1,'mime':'video/webm'}
    # Raw validity alone does not imply usable gaze synchronized with video.
    s['eye']={'gaze':[{'valid':True}]};s['usability']['video_heatmap_disponible']=False
    assert send(client,pid,sid,'sesion.json',s).status_code==200
    status=store.manifest(store.ROOT/pid)
    assert 'video_pantalla.webm' in status['missing'] and 'video_heatmap.webm' not in status['missing']
    assert any('video_heatmap' in reason for reason in status['unavailable'])
