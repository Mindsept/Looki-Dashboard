import asyncio
import json
import logging
import math
import os
import time
from contextlib import asynccontextmanager
from datetime import timedelta
from uuid import uuid4

import psycopg
from psycopg import sql
from psycopg.types.json import Jsonb
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.openapi.docs import get_swagger_ui_html
from starlette.concurrency import run_in_threadpool

from . import auth, queries
from .db import connect, digest, migrate, now, plain, setting
from .pagination import paginate
from .seed import initialize, stable
from .tracking import ingest
from .validation import Problem, SPEC, fail, normalize, period, uuid, validate, validate_clinical

COLLECTIONS = {'goals':'Goal','appointments':'Appointment','observations':'Observation'}
DATE_FIELDS = {'appointments':'scheduled_at','observations':'observed_at'}


@asynccontextmanager
async def lifespan(app):
    await run_in_threadpool(migrate)
    await run_in_threadpool(initialize)
    from .projection import poll_vision
    stop = asyncio.Event()
    task = asyncio.create_task(poll_vision(stop))
    yield
    stop.set()
    await task


app = FastAPI(title='LOOKi Dashboard',lifespan=lifespan,openapi_url=None,docs_url=None,redoc_url=None)


def response(payload, status=200, headers=None):
    return JSONResponse(plain(payload),status_code=status,headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',**(headers or {})})


@app.exception_handler(Problem)
async def problem_handler(request, error):
    return JSONResponse({'type':f'urn:looki:problem:{error.code}','title':error.code,'status':error.status,
        'code':error.code,'detail':error.detail},status_code=error.status,media_type='application/problem+json',
        headers={'Cache-Control':'no-store','Retry-After':'5'} if error.status in (429,503) else {'Cache-Control':'no-store'})


@app.exception_handler(RequestValidationError)
async def request_error(request,error):
    return await problem_handler(request,Problem(422,'validation_error','Paramètre de requête invalide.'))


@app.exception_handler(psycopg.Error)
async def database_error(request,error):
    logging.error('Database request failed: %s',type(error).__name__)
    status = 409 if isinstance(error,psycopg.IntegrityError) else 503
    return await problem_handler(request,Problem(status,'storage_conflict' if status==409 else 'storage_unavailable',
        'Conflit de données. Rechargez et réconciliez la saisie.' if status==409 else 'Stockage momentanément indisponible.'))


rates = {}


@app.middleware('http')
async def bounded_requests(request, call_next):
    bucket = int(time.monotonic()//60)
    address = request.client.host if request.client else 'unknown'
    credential=request.headers.get('authorization') or request.cookies.get('looki_session')
    key = (auth.token_hash(credential) if credential else address,bucket)
    if len(rates)>1000:
        for old in list(rates):
            if old[1] != bucket:
                rates.pop(old,None)
    rates[key] = rates.get(key,0)+1
    if rates[key]>1200 and request.url.path!='/api/health':
        return await problem_handler(request,Problem(429,'rate_limited','Trop de requêtes. Réessayez dans une minute.'))
    return await call_next(request)


async def body_json(request):
    if request.headers.get('content-type','').split(';')[0] != 'application/json':
        fail(400,'json_required','Content-Type application/json attendu.')
    data = bytearray()
    async for chunk in request.stream():
        data.extend(chunk)
        if len(data)>512*1024:
            fail(413,'batch_too_large','La requête dépasse 512 Kio.')
    try:
        def reject(value):
            raise ValueError(value)
        def finite(value):
            number=float(value)
            if not math.isfinite(number):
                raise ValueError('non-finite number')
            return number
        return json.loads(data,parse_constant=reject,parse_float=finite)
    except (ValueError,UnicodeDecodeError):
        fail(400,'invalid_json','Document JSON invalide.')


@app.get('/api/health')
def health():
    with connect() as db:
        db.execute('SELECT 1 FROM dashboard.schema_migrations LIMIT 1')
    return response({'status':'ok','database':'postgresql','demo':auth.demo_enabled()})


@app.get('/api/v1/openapi.json')
def openapi():
    return response(SPEC)


@app.get('/api/docs')
def docs():
    return get_swagger_ui_html(openapi_url='/api/v1/openapi.json',title='LOOKi · API dashboard')


@app.post('/api/v1/auth/demo')
def demo_login(request: Request):
    if not auth.demo_enabled():
        fail(404,'not_found','Route indisponible.')
    auth.check_browser_write(request)
    with connect() as db:
        try:
            actor=auth.identity(db,request)
            if actor['id']==stable('professional'):
                return response({'authenticated':True})
        except Problem as error:
            if error.status!=401:
                raise
        token = auth.issue_token(db,stable('professional'),timedelta(hours=8))
    result=response({'authenticated':True})
    result.set_cookie('looki_session',token,httponly=True,samesite='strict',max_age=28800,
                      secure=os.getenv('LOOKI_SECURE_COOKIE','false')=='true',path='/api')
    return result


@app.post('/api/v1/auth/session')
async def token_login(request: Request):
    auth.check_browser_write(request)
    data=await body_json(request)
    if not isinstance(data,dict) or set(data)!={'token'} or not isinstance(data['token'],str):
        fail(422,'invalid_token','Jeton professionnel attendu.')
    def check():
        with connect() as db:
            row=db.execute('''SELECT p.role FROM credentials c JOIN principals p ON p.id=c.principal_id
                WHERE c.token_hash=%s AND (c.expires_at IS NULL OR c.expires_at>now()) AND p.enabled''', (auth.token_hash(data['token']),)).fetchone()
            if not row or row['role'] not in ('clinician','reader'):
                fail(401,'invalid_token','Jeton professionnel invalide ou expiré.')
    await run_in_threadpool(check)
    result=response({'authenticated':True})
    result.set_cookie('looki_session',data['token'],httponly=True,samesite='strict',max_age=28800,
                      secure=os.getenv('LOOKI_SECURE_COOKIE','false')=='true',path='/api')
    return result


@app.get('/api/v1/dashboard/session')
def session(request: Request):
    with connect() as db:
        actor=auth.identity(db,request)
        if actor['role']=='device':
            fail(403,'professional_required','Accès professionnel requis.')
        is_demo=auth.demo_enabled() and actor['center_id']=='demo-centre'
        return response({'id':actor['id'],'name':actor['name'],'role':actor['role'],'center_id':actor['center_id'],
            'demo':is_demo,'reference_date':setting(db,'demo_reference_date') if is_demo else now(),'database':'postgresql'})


@app.get('/api/v1/centres/{center_id}/context')
def center_context(center_id: str, request: Request):
    from .centres import read_context
    with connect() as db:
        return response(read_context(db, auth.identity(db, request), center_id))


@app.get('/api/v1/dashboard/assistant/config')
def assistant_config(request: Request):
    from .assistant import configuration
    return response(configuration(request))


@app.post('/api/v1/dashboard/assistant/ask')
async def assistant_ask(request: Request):
    from .assistant import ask
    body = await body_json(request)
    return response(await run_in_threadpool(ask, request, body))


def clinical_write(db, actor, patient_id, collection, request, body, resource_id=None):
    auth.patient(db,actor,patient_id,write=True)
    schema=COLLECTIONS[collection]
    validate(schema+('Patch' if resource_id else 'Create'),body)
    data=normalize(body)
    if resource_id:
        version=request.headers.get('if-match')
        if version is None:
            fail(428,'version_required','If-Match est obligatoire pour modifier la ressource.')
        before=db.execute(sql.SQL('SELECT * FROM {} WHERE id=%s AND patient_id=%s FOR UPDATE').format(sql.Identifier(collection)),
                          (resource_id,patient_id)).fetchone()
        if not before:
            fail(404,'not_found','Ressource introuvable.')
        if version!=f'"{before["version"]}"':
            fail(412,'version_conflict','La ressource a été modifiée. Rechargez avant de réessayer.')
        merged={k:plain(before[k]) for k in SPEC['components']['schemas'][schema+'Create']['properties']}
        merged.update(data)
        validate_clinical(db,collection,patient_id,merged)
        fields=sql.SQL(',').join(sql.SQL('{}=%s').format(sql.Identifier(k)) for k in data)
        row=db.execute(sql.SQL('UPDATE {} SET {},version=version+1,updated_at=now() WHERE id=%s RETURNING *').format(
            sql.Identifier(collection),fields), [*data.values(),resource_id]).fetchone()
        db.execute('INSERT INTO audit(principal_id,resource_type,resource_id,action,before_value,after_value) VALUES(%s,%s,%s,%s,%s,%s)',
                   (actor['id'],collection,resource_id,'update',Jsonb(plain(before)),Jsonb(plain(row))))
        return row,200
    key=uuid(request.headers.get('idempotency-key'))
    db.execute('SELECT id FROM principals WHERE id=%s FOR UPDATE', (actor['id'],))
    previous=db.execute('SELECT * FROM idempotency WHERE principal_id=%s AND path=%s AND key=%s', (actor['id'],request.url.path,key)).fetchone()
    fingerprint=digest(data)
    if previous:
        if previous['body_hash']!=fingerprint:
            fail(409,'idempotency_conflict','La clé existe avec un autre contenu.')
        return previous['response'],200
    validate_clinical(db,collection,patient_id,data)
    values={'id':uuid4(),'patient_id':patient_id,'author_id':actor['id'],**data}
    row=db.execute(sql.SQL('INSERT INTO {} ({}) VALUES ({}) RETURNING *').format(sql.Identifier(collection),
        sql.SQL(',').join(map(sql.Identifier,values)),sql.SQL(',').join(sql.Placeholder() for _ in values)),list(values.values())).fetchone()
    db.execute('INSERT INTO idempotency(principal_id,path,key,body_hash,response) VALUES(%s,%s,%s,%s,%s)',
               (actor['id'],request.url.path,key,fingerprint,Jsonb(plain(row))))
    db.execute('INSERT INTO audit(principal_id,resource_type,resource_id,action,after_value) VALUES(%s,%s,%s,%s,%s)',
               (actor['id'],collection,row['id'],'create',Jsonb(plain(row))))
    return row,201


@app.get('/api/v1/dashboard/patients')
def patients(request: Request):
    with connect() as db:
        actor=auth.identity(db,request)
        if actor['role']=='device':
            fail(403,'professional_required','Accès professionnel requis.')
        params=dict(request.query_params)
        status=params.get('review_status')
        if status not in (None,'active','review'):
            fail(422,'invalid_status','Statut de suivi inconnu.')
        search=params.get('q','')
        if len(search)>200:
            fail(422,'invalid_query','Recherche trop longue.')
        def load():
            return db.execute('''SELECT p.id,p.center_id,p.label,p.review_status,p.review_reason FROM patients p
                JOIN patient_grants g ON g.patient_id=p.id WHERE g.principal_id=%s AND p.center_id=%s
                AND (%s::text IS NULL OR p.review_status=%s) AND position(lower(%s) in lower(p.label))>0 ORDER BY p.label,p.id''',
                (actor['id'],actor['center_id'],status,status,search)).fetchall()
        return response(paginate(db,actor,request.url.path,params,load))


@app.get('/api/v1/dashboard/patients/{patient_id}')
def patient_detail(patient_id: str,request: Request):
    with connect() as db:
        actor=auth.identity(db,request)
        p=auth.patient(db,actor,uuid(patient_id))
        return response({k:p[k] for k in queries.PATIENT_FIELDS.split(',')})


def collection_request(patient_id,collection,request,body=None,resource_id=None):
    patient_id=uuid(patient_id)
    with connect() as db:
        actor=auth.identity(db,request)
        auth.patient(db,actor,patient_id)
        params=dict(request.query_params)
        if request.method!='GET':
            if collection not in COLLECTIONS:
                fail(404,'not_found','Route inconnue.')
            result,status=clinical_write(db,actor,patient_id,collection,request,body,uuid(resource_id) if resource_id else None)
            return response(result,status,{'ETag':f'"{result["version"]}"'})
        if collection in ('journeys','summary'):
            start,end=period(params,whole_days=collection=='summary')
            context=params.get('context')
            if context not in (None,'daily','session','unknown'):
                fail(422,'invalid_context','Contexte inconnu.')
            if collection=='summary':
                return response(queries.summary(db,patient_id,start,end,context))
            return response(paginate(db,actor,request.url.path,params,lambda:queries.journeys(db,patient_id,start,end,context)))
        if collection not in COLLECTIONS:
            fail(404,'not_found','Route inconnue.')
        def load():
            if collection=='goals':
                return db.execute('SELECT * FROM goals WHERE patient_id=%s ORDER BY priority,id', (patient_id,)).fetchall()
            start,end=period(params)
            date_field=sql.Identifier(DATE_FIELDS[collection])
            return db.execute(sql.SQL('SELECT * FROM {} WHERE patient_id=%s AND {}>=%s AND {}<%s ORDER BY {} DESC,id DESC').format(
                sql.Identifier(collection),date_field,date_field,date_field), (patient_id,start,end)).fetchall()
        if collection in DATE_FIELDS:
            period(params)
        return response(paginate(db,actor,request.url.path,params,load))


@app.api_route('/api/v1/dashboard/patients/{patient_id}/{collection}',methods=['GET','POST'])
async def collection(patient_id: str,collection: str,request: Request):
    body=await body_json(request) if request.method=='POST' else None
    return await run_in_threadpool(collection_request,patient_id,collection,request,body)


@app.patch('/api/v1/dashboard/patients/{patient_id}/{collection}/{resource_id}')
async def update(patient_id: str,collection: str,resource_id: str,request: Request):
    body=await body_json(request)
    return await run_in_threadpool(collection_request,patient_id,collection,request,body,resource_id)


@app.get('/api/v1/dashboard/journeys/{journey_id}/{collection}')
def journey_details(journey_id: str,collection: str,request: Request):
    with connect() as db:
        actor=auth.identity(db,request)
        journey=db.execute('SELECT patient_id FROM journeys WHERE id=%s',(uuid(journey_id),)).fetchone()
        if not journey:
            fail(404,'not_found','Trajet introuvable.')
        auth.patient(db,actor,journey['patient_id'])
        if collection not in ('points','events'):
            fail(404,'not_found','Route inconnue.')
        def load():
            if collection=='points':
                return db.execute(f'SELECT {queries.POINT_FIELDS} FROM points WHERE journey_id=%s ORDER BY recorded_at,sequence,id', (journey_id,)).fetchall()
            return db.execute(f'SELECT {queries.EVENT_FIELDS} FROM activity_events WHERE journey_id=%s ORDER BY occurred_at DESC,id DESC', (journey_id,)).fetchall()
        return response(paginate(db,actor,request.url.path,dict(request.query_params),load))


@app.post('/api/v1/tracking/batches')
async def tracking(request: Request):
    body=await body_json(request)
    def write():
        with connect() as db:
            actor=auth.identity(db,request)
            result,status=ingest(db,actor,body)
        return response(result,status)
    return await run_in_threadpool(write)
