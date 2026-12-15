"""Opt-in loopback-only evaluation archive. Immutable artifacts, idempotent retries."""
import base64
import hashlib
import json
import os
import re
import threading
import uuid
import time
import math
from pathlib import Path
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import FileResponse

router=APIRouter(prefix='/api/eval')
ROOT=Path(__file__).parent/'data'/'evaluaciones'
LOCK=threading.RLock()
MAX_ARTIFACT=64*1024*1024
MAX_CHUNK=8*1024*1024
MAX_VIDEO=2*1024*1024*1024
PID=re.compile(r'^[A-Za-z0-9_-]{1,16}$')
FILES=re.compile(r'^(sesion\.json|tareas\.csv|eventos\.csv|mirada\.csv|aoi\.csv|informe\.html|(?:heatmap|evolucion)_tarea[1-5]\.png)$')

def guard(request,write=False):
    if os.getenv('IAJEDREZ_EVALUATION')!='1' or request.query_params.get('evaluation')!='1':
        raise HTTPException(404,'Guardado de evaluación no habilitado.')
    if not request.client or request.client.host not in ('127.0.0.1','::1') or request.url.hostname not in ('127.0.0.1','localhost','::1'):
        raise HTTPException(403,'Solo se permite desde loopback. Ejecuta el servidor en 127.0.0.1.')
    origin=request.headers.get('origin')
    if origin and origin!=f'{request.url.scheme}://{request.url.netloc}':
        raise HTTPException(403,'Origen no permitido.')
    if write and request.headers.get('x-iajedrez-evaluation')!='1':
        raise HTTPException(403,'Falta la cabecera de evaluación.')

async def body(request,limit):
    try:
        if int(request.headers.get('content-length','0'))>limit:raise HTTPException(413,'Archivo demasiado grande.')
    except ValueError:raise HTTPException(400,'Content-Length inválido.')
    result=bytearray()
    async for part in request.stream():
        result.extend(part)
        if len(result)>limit:raise HTTPException(413,'Archivo demasiado grande.')
    return bytes(result)

def identity(pid,sid):
    if not isinstance(pid,str) or not PID.fullmatch(pid):raise HTTPException(422,'PID inválido.')
    try:
        if str(uuid.UUID(sid))!=sid:raise ValueError()
    except (ValueError,TypeError,AttributeError):raise HTTPException(422,'session_id debe ser un UUID canónico.')

def safe(path):
    if not path.resolve().is_relative_to(ROOT.resolve()) or any(p.is_symlink() for p in [path,*path.parents] if p!=ROOT.parent):
        raise HTTPException(403,'Ruta de archivo no permitida.')
    return path

def atomic(path,content):
    safe(path)
    if path.exists():
        if path.read_bytes()==content:return
        raise HTTPException(409,'El archivo ya existe con otros datos; crea una sesión nueva.')
    tmp=path.with_name('.'+path.name+'.'+uuid.uuid4().hex+'.tmp')
    try:
        tmp.write_bytes(content)
        tmp.replace(path)
    finally:
        tmp.unlink(missing_ok=True)

def directory(pid,sid,repeat=False,create=False):
    identity(pid,sid);base=safe(ROOT/pid);marker=base/'.session_id'
    if not base.exists():
        if not create:raise HTTPException(404,'Sesión no encontrada.')
        base.mkdir(parents=True);atomic(marker,sid.encode())
    if marker.exists() and marker.read_text()==sid:return base
    nested=safe(base/'sesiones'/sid)
    if not nested.exists():
        if not create:raise HTTPException(404,'Sesión no encontrada.')
        if not repeat:raise HTTPException(409,'PID existente. Confirma otra sesión del mismo participante.')
        nested.mkdir(parents=True);atomic(nested/'.session_id',sid.encode())
    return nested

def manifest(folder):
    path=folder/'sesion.json'
    if not path.exists():return {'complete':False,'missing':['sesion.json'],'files':[]}
    s=json.loads(path.read_text());required=['sesion.json','tareas.csv','eventos.csv','mirada.csv','aoi.csv','informe.html']+[f'{kind}_tarea{i}.png' for kind in ('heatmap','evolucion') for i in range(1,6)]
    recording=s.get('recording') or {};unavailable=[]
    if recording.get('chunk_count',0)>0:
        ext='mp4' if 'mp4' in recording.get('mime','') else 'webm';required.append('video_pantalla.'+ext)
        if s.get('usability',{}).get('video_heatmap_disponible',any(g.get('valid') is True for g in (s.get('eye') or {}).get('gaze',[]))):required.append('video_heatmap.'+s.get('usability',{}).get('video_heatmap_ext',ext))
        else:unavailable.append('video_heatmap: generación pendiente a petición del evaluador.' if s.get('usability',{}).get('video_heatmap_pendiente') else 'video_heatmap: no hay mirada sincronizada utilizable; no se fabrica vídeo con calor.')
    else:unavailable.append('vídeos: no se grabó pestaña o se denegó el consentimiento.')
    files=[p.name for p in folder.iterdir() if p.is_file() and not p.name.startswith('.')]
    missing=[name for name in required if name not in files]
    return {'pid':s['pid'],'session_id':s['id'],'complete':not missing,'missing':missing,'files':sorted(files),'unavailable':unavailable}

@router.get('/participants')
def participants(request:Request):
    guard(request);items=[]
    if ROOT.exists():
        for p in ROOT.iterdir():
            if not p.is_dir() or p.is_symlink() or not PID.fullmatch(p.name):continue
            sessions=[]
            with LOCK:
                for folder in [p,*sorted((p/'sesiones').glob('*'))]:
                    if not folder.is_dir() or folder.is_symlink():continue
                    try:
                        s=read_session(folder);runs=s.get('usability',{}).get('runs',[])
                        sessions.append({'session_id':s['id'],'inicio_t':s.get('inicio_t'),'logradas':len({r['task_id'] for r in runs if r.get('resultado') in ('lograda','lograda_con_ayuda')}),'tiempo_total_s':sum(r.get('tiempo_total_s',0) or 0 for r in runs),'complete':manifest(folder)['complete']})
                    except (OSError,ValueError,KeyError,TypeError,HTTPException):continue
            sessions.sort(key=lambda s:s.get('inicio_t') or 0)
            items.append({'pid':p.name,'sessions':sessions,**(sessions[-1] if sessions else {'complete':False})})
    numbers=[int(p['pid'][1:]) for p in items if re.fullmatch(r'P\d+',p['pid'])]
    candidate=1
    while candidate in numbers:candidate+=1
    next_pid='P'+str(candidate).zfill(2)
    return {'next_pid':next_pid,'participants':sorted(items,key=lambda p:(not bool(re.fullmatch(r'P\d+',p['pid'])),int(p['pid'][1:]) if re.fullmatch(r'P\d+',p['pid']) else p['pid']))}

def read_session(folder):
    path=safe(folder/'sesion.json')
    if not path.exists():path=safe(folder/'.registro.json')
    if not path.exists():raise HTTPException(404,'Todavía no hay resultados de esta sesión.')
    s=json.loads(path.read_text())
    if not isinstance(s,dict) or not isinstance(s.get('usability'),dict) or not isinstance(s['usability'].get('runs',[]),list):raise HTTPException(422,'Sesión de evaluación inválida.')
    safe(folder/'.resultados')
    from scripts.resumen_evaluacion import corrected_runs
    s['usability']['runs']=corrected_runs(folder,s.get('usability',{}).get('runs',[]))
    return s

@router.post('/register')
async def register(request:Request):
    guard(request,True)
    try:
        s=json.loads(await body(request,16384));pid=s['pid'];sid=s['id'];identity(pid,sid)
        participant=s['usability']['participant']
        if participant['pid']!=pid or not isinstance(s.get('inicio_t'),(int,float)) or not math.isfinite(s['inicio_t']):raise ValueError()
    except (ValueError,KeyError,TypeError):raise HTTPException(422,'Registro de participante inválido.')
    with LOCK:
        folder=directory(pid,sid,True,True)
        atomic(folder/'.registro.json',json.dumps({'id':sid,'pid':pid,'inicio_t':s['inicio_t'],'status':'activa','usability':{'participant':participant,'runs':[]}},ensure_ascii=False,allow_nan=False).encode())
        return {'pid':pid,'session_id':sid,'registered':True}

@router.get('/session')
def archived_session(request:Request,pid:str,session_id:str):
    guard(request)
    with LOCK:
        folder=directory(pid,session_id)
        return {'session':read_session(folder),'archive':manifest(folder)}

@router.get('/artifact')
def artifact(request:Request,pid:str,session_id:str,filename:str):
    guard(request)
    if not FILES.fullmatch(filename) and not re.fullmatch(r'video_(pantalla|heatmap)\.(webm|mp4)',filename):raise HTTPException(422,'Archivo no permitido.')
    with LOCK:
        path=safe(directory(pid,session_id)/filename)
        if not path.is_file():raise HTTPException(404,'Archivo no disponible.')
        return FileResponse(path,filename=filename,content_disposition_type='inline' if filename.startswith('video_') else 'attachment',headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'})

@router.post('/result')
async def correct_result(request:Request):
    guard(request,True)
    try:
        p=json.loads(await body(request,4096));pid=p['pid'];sid=p['session_id'];run_id=p['run_id'];result=p['resultado']
        if result not in ('lograda','no_lograda','abandonada','lograda_con_ayuda'):raise ValueError()
    except (ValueError,KeyError,TypeError):raise HTTPException(422,'Corrección inválida.')
    with LOCK:
        folder=directory(pid,sid);s=read_session(folder)
        if s.get('status')!='finalizada' or not any(r['id']==run_id for r in s['usability']['runs']):raise HTTPException(409,'No existe un intento finalizado para corregir.')
        # Append-only corrections: original JSON/CSV/video are never overwritten.
        revisions=safe(folder/'.resultados');revisions.mkdir(exist_ok=True)
        atomic(revisions/(str(time.time_ns())+'-'+uuid.uuid4().hex+'.json'),json.dumps({'run_id':run_id,'resultado':result,'origen':'correccion_moderador'}).encode())
        return {'session':read_session(folder),'archive':manifest(folder)}

@router.post('/summary')
def summary(request:Request):
    guard(request,True)
    from scripts.resumen_evaluacion import summarize
    with LOCK:
        ROOT.mkdir(parents=True,exist_ok=True);summarize(ROOT)
        return FileResponse(safe(ROOT/'resumen_por_tarea.csv'),filename='resumen_por_tarea.csv',media_type='text/csv',headers={'Cache-Control':'no-store'})

@router.get('/status')
def status(request:Request,pid:str,session_id:str):
    guard(request)
    with LOCK:return manifest(directory(pid,session_id))

@router.post('/save')
async def save(request:Request):
    guard(request,True)
    try:payload=json.loads(await body(request,MAX_ARTIFACT*2))
    except (ValueError,UnicodeDecodeError):raise HTTPException(422,'JSON inválido.')
    if not isinstance(payload,dict):raise HTTPException(422,'Objeto JSON requerido.')
    pid,sid,name=payload.get('pid'),payload.get('session_id'),payload.get('filename')
    identity(pid,sid)
    if not isinstance(name,str) or not FILES.fullmatch(name):raise HTTPException(422,'Nombre de archivo no permitido.')
    data=payload.get('data')
    try:
        if name=='sesion.json':
            if not isinstance(data,dict) or data.get('id')!=sid or data.get('pid')!=pid or data.get('status')!='finalizada' or not isinstance(data.get('usability'),dict):raise ValueError()
            content=json.dumps(data,ensure_ascii=False,allow_nan=False).encode()
        elif name.endswith('.png'):
            content=base64.b64decode(data,validate=True)
            if len(content)<24 or not content.startswith(b'\x89PNG\r\n\x1a\n') or content[12:16]!=b'IHDR':raise ValueError()
        else:
            if not isinstance(data,str):raise ValueError()
            content=data.encode('utf-8')
    except (ValueError,TypeError):raise HTTPException(422,'Datos del archivo inválidos.')
    if len(content)>MAX_ARTIFACT:raise HTTPException(413,'Archivo demasiado grande.')
    with LOCK:
        folder=directory(pid,sid,payload.get('confirm_repeat') is True,True)
        if name!='sesion.json' and not (folder/'sesion.json').exists():raise HTTPException(409,'Guarda primero sesion.json.')
        atomic(folder/name,content)
        return {**manifest(folder),'saved':name,'sha256':hashlib.sha256(content).hexdigest()}

@router.post('/video')
async def video(request:Request,pid:str,session_id:str,kind:str,ext:str,index:int=0,total:int=1,finalize:bool=False):
    guard(request,True);identity(pid,session_id)
    if kind not in ('pantalla','heatmap') or ext not in ('webm','mp4') or not 1<=total<=10000 or not 0<=index<total:raise HTTPException(422,'Parámetros de vídeo inválidos.')
    content=await body(request,MAX_CHUNK)
    with LOCK:
        folder=directory(pid,session_id)
        if not (folder/'sesion.json').exists():raise HTTPException(409,'Guarda primero sesion.json.')
        prefix=f'.video_{kind}.{ext}.{total}.';target=folder/f'video_{kind}.{ext}'
        receipt_path=safe(folder/f'.video_{kind}.{ext}.receipt.json')
        if target.exists() and receipt_path.exists():
            receipt=json.loads(receipt_path.read_text())
            if receipt['total']!=total:raise HTTPException(409,'El vídeo ya existe con otro número de fragmentos.')
            if not finalize and receipt['parts'][index]!=hashlib.sha256(content).hexdigest():raise HTTPException(409,'El vídeo ya existe con otros datos.')
            return {**manifest(folder),'saved':target.name,'sha256':receipt['sha256']}
        if not finalize:
            if not content:raise HTTPException(422,'Fragmento vacío.')
            part_path=folder/(prefix+str(index).zfill(5))
            if not part_path.exists() and sum(p.stat().st_size for p in folder.glob(f'.video_{kind}.{ext}.*') if p.is_file())+len(content)>MAX_VIDEO:raise HTTPException(413,'Se excede el tamaño permitido del vídeo.')
            atomic(part_path,content)
            return {'saved_part':index,'session_id':session_id}
        parts=[safe(folder/(prefix+str(i).zfill(5))) for i in range(total)]
        if not all(p.exists() for p in parts):raise HTTPException(409,'Faltan fragmentos de vídeo.')
        if sum(p.stat().st_size for p in parts)>MAX_VIDEO:raise HTTPException(413,'Vídeo demasiado grande.')
        header=parts[0].read_bytes()[:16]
        if ext=='webm' and not header.startswith(b'\x1aE\xdf\xa3') or ext=='mp4' and b'ftyp' not in header:raise HTTPException(422,'La cabecera no corresponde al formato de vídeo.')
        tmp=folder/('.'+target.name+'.'+uuid.uuid4().hex+'.tmp')
        try:
            digest=hashlib.sha256()
            with tmp.open('wb') as out:
                for p in parts:
                    block=p.read_bytes();out.write(block);digest.update(block)
            safe(target)
            if target.exists():
                old=hashlib.sha256()
                with target.open('rb') as source:
                    while block:=source.read(1024*1024):old.update(block)
                if old.digest()!=digest.digest():raise HTTPException(409,'El vídeo ya existe con otros datos.')
            else:tmp.replace(target)
        finally:tmp.unlink(missing_ok=True)
        receipt={'total':total,'parts':[hashlib.sha256(p.read_bytes()).hexdigest() for p in parts],'sha256':digest.hexdigest()}
        atomic(receipt_path,json.dumps(receipt).encode())
        for p in parts:p.unlink()
        return {**manifest(folder),'saved':target.name,'sha256':digest.hexdigest()}
