import csv
import io
import uuid
from tests.test_evaluation_storage import client, send, session
import evaluation_storage as store

HEADERS={'X-IAjedrez-Evaluation':'1'}

def test_register_list_persistent_results_and_safe_reads(client):
    ids=[]
    for i in range(1,4):
        pid=f'P{i:02}';sid=str(uuid.uuid4());ids.append(sid)
        s=session(pid,sid);s['inicio_t']=1000*i
        assert client.post('/api/eval/register?evaluation=1',json=s,headers=HEADERS).status_code==200
    catalog=client.get('/api/eval/participants?evaluation=1').json()
    assert catalog['next_pid']=='P04' and len(catalog['participants'])==3
    assert all(not p['complete'] for p in catalog['participants'])
    assert catalog['participants'][0]['session_id']==ids[0]
    s=session('P01',ids[0]);s['inicio_t']=1000;s['usability']['runs']=[{'id':'R','task_id':'tarea1','resultado':'lograda','tiempo_total_s':2}]
    assert send(client,'P01',ids[0],'sesion.json',s).status_code==200
    catalog=client.get('/api/eval/participants?evaluation=1').json()
    assert catalog['participants'][0]['logradas']==1 and catalog['participants'][0]['tiempo_total_s']==2
    url=f'/api/eval/session?evaluation=1&pid=P01&session_id={ids[0]}'
    assert client.get(url).json()['session']['usability']['runs'][0]['resultado']=='lograda'
    original=(store.ROOT/'P01/sesion.json').read_bytes()
    assert client.post('/api/eval/result?evaluation=1',headers=HEADERS,json={'pid':'P01','session_id':ids[0],'run_id':'R','resultado':'no_lograda'}).status_code==200
    assert client.get(url).json()['session']['usability']['runs'][0]['resultado']=='no_lograda'
    assert (store.ROOT/'P01/sesion.json').read_bytes()==original
    assert client.get('/api/eval/participants?evaluation=1').json()['participants'][0]['logradas']==0
    q=f'/api/eval/artifact?evaluation=1&pid=P01&session_id={ids[0]}&filename='
    assert client.get(q+'../app.py').status_code==422
    assert client.get(q+'tareas.csv').status_code==404
    assert client.get(q+'sesion.json',headers={'Origin':'https://evil.test'}).status_code==403
    assert client.get(q+'sesion.json').status_code==200

def test_summary_export_includes_append_only_corrections(client):
    sid=str(uuid.uuid4());s=session('P01',sid);s['usability']['runs']=[{'id':'R','task_id':'tarea1','resultado':'lograda','tiempo_total_s':2}]
    assert send(client,'P01',sid,'sesion.json',s).status_code==200
    for name,data in {'tareas.csv':'task_id,run_id,resultado,tiempo_total_s,tiempo_neto_s\ntarea1,R,lograda,2,1\n','eventos.csv':'t\n','mirada.csv':'t\n','aoi.csv':'task_id,run_id,aoi,dwell_ms,fijaciones\n'}.items():assert send(client,'P01',sid,name,data).status_code==200
    assert client.post('/api/eval/result?evaluation=1',headers=HEADERS,json={'pid':'P01','session_id':sid,'run_id':'R','resultado':'no_lograda'}).status_code==200
    response=client.post('/api/eval/summary?evaluation=1',headers=HEADERS)
    assert response.status_code==200
    rows=list(csv.DictReader(io.StringIO(response.content.decode('utf-8-sig'))))
    assert rows[0]['tasa_logro']=='0.0' and rows[0]['n']=='1'
    assert client.post('/api/eval/summary?evaluation=1').status_code==403
