import csv
import json
import shutil
import importlib.util
from pathlib import Path
import pytest

spec=importlib.util.spec_from_file_location('resumen',Path(__file__).resolve().parents[1]/'scripts/resumen_evaluacion.py');mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod)

def csvfile(path,rows):
    with path.open('w',newline='',encoding='utf-8') as f:
        w=csv.DictWriter(f,fieldnames=list(rows[0]));w.writeheader();w.writerows(rows)

def make(root,n):
    for i in range(1,n+1):
        pid=f'P{i:02}';p=root/pid;p.mkdir(parents=True)
        if i==12:continue
        s={'id':pid,'pid':pid,'status':'finalizada','usability':{'participant':{'edad':20+i,'elo_aproximado':1000,'experiencia':'Fixture','bando':'w'}},'eye':{'sesion':{'calidad':'baja' if i==11 else 'alta'},'calibracion':{'error_calibracion_px':206 if i==11 else 20,'viewport':{'width':1854,'height':875}}}}
        (p/'sesion.json').write_text(json.dumps(s))
        rows=[{'task_id':f'tarea{t}','run_id':f'{pid}-{t}','resultado':'lograda','tiempo_total_s':i*10,'tiempo_neto_s':i*8,'clics':2,'ayudas':0,'acciones_extra':1,'consultas_enviadas':1} for t in range(1,6)]
        csvfile(p/'tareas.csv',rows);csvfile(p/'eventos.csv',[{'t':1}]);csvfile(p/'mirada.csv',[{'valid':True}]);csvfile(p/'aoi.csv',[{'task_id':r['task_id'],'run_id':r['run_id'],'aoi':'tablero','dwell_ms':100,'fijaciones':1} for r in rows])

@pytest.mark.parametrize('n',[3,5,12])
def test_any_participant_count(tmp_path,capsys,n):
    make(tmp_path,n);users,tasks,aoi,omitted=mod.summarize(tmp_path)
    actual=n if n<12 else 11
    assert len(users)==actual*5 and len(tasks)==5
    assert tasks[0]['n']==actual and tasks[0]['tiempo_total_s_media']==pytest.approx((actual+1)*5)
    assert tasks[0]['tiempo_total_s_ic95_poco_fiable']==(actual<5)
    assert aoi[0]['n']==(actual if actual<11 else 10)
    assert all((tmp_path/f).exists() for f in ['resumen_usuarios.csv','resumen_por_tarea.csv','resumen_aoi.csv'])
    if n==12:assert omitted and 'P12' in capsys.readouterr().out

def test_exclusions_quality_task_outliers_and_repeated_session(tmp_path):
    make(tmp_path,12)
    users,tasks,aoi,_=mod.summarize(tmp_path,exclude=['P03','P07'],only_ok=True,task=2)
    assert len(users)==8 and len(tasks)==1 and tasks[0]['n']==8 and tasks[0]['task_id']=='tarea2'
    # Outlier is flagged, not deleted.
    rows=mod.read_csv(tmp_path/'P01'/'tareas.csv');rows[0]['tiempo_total_s']=10000;csvfile(tmp_path/'P01'/'tareas.csv',rows)
    users,tasks,_,_=mod.summarize(tmp_path)
    assert next(r for r in users if r['pid']=='P01' and r['task_id']=='tarea1')['tiempo_total_s_atipico']
    assert len(users)==55
    repeated=tmp_path/'P02'/'sesiones'/'repeat';repeated.mkdir(parents=True)
    for name in ['sesion.json','tareas.csv','eventos.csv','mirada.csv','aoi.csv']:shutil.copy2(tmp_path/'P02'/name,repeated/name)
    s=json.loads((repeated/'sesion.json').read_text());s['id']='P02-repeat';(repeated/'sesion.json').write_text(json.dumps(s))
    users,tasks,_,_=mod.summarize(tmp_path)
    assert len(users)==60 and tasks[0]['n']==11 and tasks[0]['n_intentos']==12
