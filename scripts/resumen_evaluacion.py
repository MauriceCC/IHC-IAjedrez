"""Summarize any number of local participant/session archives. Standard library only."""
import argparse
import csv
import json
import math
from pathlib import Path
import random
import statistics

ROOT=Path(__file__).resolve().parents[1]/'data'/'evaluaciones'
OUTCOMES=['lograda','lograda_con_ayuda','no_lograda','abandonada']

def percentile(values,p):
    values=sorted(values)
    if not values:return None
    x=(len(values)-1)*p;i=int(x);j=min(i+1,len(values)-1)
    return values[i]+(values[j]-values[i])*(x-i)

def finite(value):
    try:return math.isfinite(float(value))
    except (ValueError,TypeError):return False

def calibration(s):
    eye=s.get('eye') or {};cal=eye.get('calibracion') or {};state=eye.get('sesion') or {};error=cal.get('error_calibracion_px');vp=state.get('calibrated_viewport') or cal.get('viewport') or {}
    diagonal=math.hypot(vp.get('width',vp.get('innerWidth',0)),vp.get('height',vp.get('innerHeight',0)))
    threshold=min(100,diagonal*.05) if diagonal else 100
    ok=finite(error) and float(error)<=threshold and state.get('calidad')!='baja'
    return ok,error,'aceptable' if ok else 'baja_o_desconocida'

def read_csv(path):
    with path.open(encoding='utf-8-sig',newline='') as f:return list(csv.DictReader(f))

def corrected_runs(folder,rows):
    """Apply append-only moderator corrections without changing raw artifacts."""
    corrections={}
    if (folder/'.resultados').is_symlink():return rows
    for p in sorted((folder/'.resultados').glob('*.json')):
        if p.is_symlink():continue
        value=json.loads(p.read_text());corrections[value['run_id']]=value
    return [{**row,**({'resultado':corrections[row.get('id',row.get('run_id'))]['resultado'],'resultado_origen':'correccion_moderador'} if row.get('id',row.get('run_id')) in corrections else {})} for row in rows]

def write_csv(path,rows,columns):
    def safe(value):
        if isinstance(value,str) and value.lstrip().startswith(('=','+','-','@')):return "'"+value
        return value
    with path.open('w',encoding='utf-8-sig',newline='') as f:
        writer=csv.DictWriter(f,fieldnames=columns,extrasaction='ignore');writer.writeheader()
        writer.writerows({k:safe(v) for k,v in row.items()} for row in rows)

def stats(values,prefix):
    n=len(values)
    if not n:return {prefix+'_n':0}
    rng=random.Random(20261214)
    means=[statistics.mean(rng.choices(values,k=n)) for _ in range(2000)]
    return {prefix+'_n':n,prefix+'_media':statistics.mean(values),prefix+'_desviacion':statistics.stdev(values) if n>1 else 0,prefix+'_min':min(values),prefix+'_max':max(values),prefix+'_mediana':statistics.median(values),prefix+'_iqr':percentile(values,.75)-percentile(values,.25),prefix+'_ic95_inferior':percentile(means,.025),prefix+'_ic95_superior':percentile(means,.975),prefix+'_ic95_poco_fiable':n<5}

def summarize(root,exclude=(),only_ok=False,task=None):
    root=Path(root);users=[];aoi=[];omitted=[]
    if not root.exists():raise ValueError('No existe '+str(root))
    for participant in sorted(p for p in root.iterdir() if p.is_dir() and not p.is_symlink()):
        if participant.name in exclude:continue
        folders=[participant]+sorted((participant/'sesiones').glob('*')) if (participant/'sesiones').exists() else [participant]
        for folder in folders:
            if not folder.is_dir() or folder.is_symlink():continue
            missing=[f for f in ['sesion.json','tareas.csv','eventos.csv','mirada.csv','aoi.csv'] if not (folder/f).is_file()]
            if missing:omitted.append((str(folder),'faltan '+', '.join(missing)));continue
            try:
                s=json.loads((folder/'sesion.json').read_text(encoding='utf-8'));meta=s['usability']['participant'];pid=s['pid']
                if pid in exclude:continue
                if s.get('status')!='finalizada':raise ValueError('sesión no finalizada')
                ok,error,quality=calibration(s)
                if only_ok and not ok:omitted.append((str(folder),'calibración baja/desconocida (--solo-calibracion-ok)'));continue
                runs=corrected_runs(folder,read_csv(folder/'tareas.csv'));valid_runs=set()
                for r in runs:
                    tid=r.get('task_id');number=str(task) if task else None
                    if number and tid!='tarea'+number:continue
                    if r.get('resultado') not in OUTCOMES or not finite(r.get('tiempo_total_s')) or not finite(r.get('tiempo_neto_s')):omitted.append((str(folder),'intento sin resultado/tiempo: '+str(r.get('run_id'))));continue
                    item={**r,'pid':pid,'session_id':s['id'],'edad':meta.get('edad'),'elo_aproximado':meta.get('elo_aproximado'),'experiencia':meta.get('experiencia'),'bando':meta.get('bando'),'calibracion_calidad':quality,'calibracion_error_px':error,'mirada_incluida':ok}
                    for col in ['tiempo_total_s','tiempo_neto_s','clics','acciones_extra','ayudas','consultas_enviadas']:item[col]=float(r[col]) if finite(r.get(col)) else 0
                    users.append(item);valid_runs.add(r.get('run_id'))
                if ok:
                    for r in read_csv(folder/'aoi.csv'):
                        if r.get('run_id') in valid_runs:aoi.append({**r,'pid':pid,'session_id':s['id']})
            except (ValueError,KeyError,TypeError,OSError) as e:omitted.append((str(folder),'datos inválidos: '+str(e)))
    summaries=[]
    for tid in sorted({u['task_id'] for u in users}):
        rows=[u for u in users if u['task_id']==tid];out={'task_id':tid,'n_intentos':len(rows),'n_participantes':len({u['pid'] for u in rows})}
        # Repeated attempts/sessions are preserved, but the CI resamples people,
        # not correlated attempts from the same person.
        for col in ['tiempo_total_s','tiempo_neto_s']:
            values=[r[col] for r in rows];q1=percentile(values,.25);q3=percentile(values,.75);iqr=q3-q1
            for r in rows:r[col+'_atipico']=r[col]<q1-1.5*iqr or r[col]>q3+1.5*iqr
            person_means=[statistics.mean(r[col] for r in rows if r['pid']==pid) for pid in sorted({r['pid'] for r in rows})]
            out.update(stats(person_means,col))
        out['n']=out['n_participantes'];out['ic95_metodo']='bootstrap percentil, 2000 remuestreos de medias por participante; semilla fija'
        for result in OUTCOMES:out['tasa_'+result]=sum(r['resultado']==result for r in rows)/len(rows)
        out['tasa_logro']=out['tasa_lograda']+out['tasa_lograda_con_ayuda']
        for col in ['clics','acciones_extra','ayudas','consultas_enviadas']:out[col+'_promedio']=statistics.mean(r[col] for r in rows)
        summaries.append(out)
    aoi_summary=[]
    for tid,name in sorted({(r['task_id'],r['aoi']) for r in aoi}):
        rows=[r for r in aoi if r['task_id']==tid and r['aoi']==name]
        vals=[statistics.mean(float(r['dwell_ms']) for r in rows if r['pid']==pid and finite(r.get('dwell_ms'))) for pid in sorted({r['pid'] for r in rows})]
        aoi_summary.append({'task_id':tid,'aoi':name,'n':len(vals),'dwell_promedio_ms':statistics.mean(vals),'fijaciones_estimadas_promedio':statistics.mean(float(r['fijaciones']) for r in rows if finite(r.get('fijaciones')))})
    columns=['pid','session_id','task_id','run_id','resultado','edad','elo_aproximado','experiencia','bando','calibracion_calidad','calibracion_error_px','mirada_incluida','tiempo_total_s','tiempo_neto_s','tiempo_total_s_atipico','tiempo_neto_s_atipico','clics','acciones_extra','ayudas','consultas_enviadas']
    write_csv(root/'resumen_usuarios.csv',users,columns)
    write_csv(root/'resumen_por_tarea.csv',summaries,list(dict.fromkeys(['task_id','n','n_intentos','n_participantes']+[k for r in summaries for k in r])))
    write_csv(root/'resumen_aoi.csv',aoi_summary,['task_id','aoi','n','dwell_promedio_ms','fijaciones_estimadas_promedio'])
    for folder,reason in omitted:print('OMITIDA:',folder,'—',reason)
    print(f'{len(users)} intentos, {len(summaries)} tareas; mirada excluida con calibración baja/desconocida.')
    return users,summaries,aoi_summary,omitted

def main():
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--root',type=Path,default=ROOT);parser.add_argument('--excluir',nargs='*',default=[]);parser.add_argument('--solo-calibracion-ok',action='store_true');parser.add_argument('--tarea',type=int,choices=range(1,6));args=parser.parse_args()
    summarize(args.root,args.excluir,args.solo_calibracion_ok,args.tarea)

if __name__=='__main__':main()
