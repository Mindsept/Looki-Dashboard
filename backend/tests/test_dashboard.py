import json
import os
import re
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from uuid import uuid4

import psycopg
import pytest
from fastapi.testclient import TestClient
from psycopg import sql
from psycopg.types.json import Jsonb

from looki.api import app
from looki.auth import issue_token,new_principal
from looki.db import connect,now,plain,setting
from looki.projection import project
from looki.seed import initialize,stable
from looki.validation import PARIS,period,Problem,validate


@pytest.fixture(scope='session',autouse=True)
def isolated_database():
    if os.getenv('LOOKI_TEST_DATABASES')!='true':
        pytest.skip('Run using compose.test.yaml; creates an isolated temporary database.')
    original=os.environ.get('PGDATABASE','looki')
    name='looki_test_'+uuid4().hex
    with connect() as admin:
        admin.commit();admin.autocommit=True
        admin.execute(sql.SQL('CREATE DATABASE {}').format(sql.Identifier(name)))
    os.environ['PGDATABASE']=name
    yield
    os.environ['PGDATABASE']=original
    assert re.fullmatch(r'looki_test_[a-f0-9]{32}',name)
    with connect() as admin:
        admin.commit();admin.autocommit=True
        admin.execute(sql.SQL('DROP DATABASE {} WITH (FORCE)').format(sql.Identifier(name)))


@pytest.fixture(scope='session')
def client():
    with TestClient(app) as client:
        result=client.post('/api/v1/auth/demo',headers={'X-Looki-CSRF':'1'})
        assert result.status_code==200,result.text
        yield client


@pytest.fixture
def clinical(client):
    with connect() as db:
        actor=new_principal(db,'test-centre','clinician','Test professional')
        patient=uuid4()
        db.execute("INSERT INTO patients(id,center_id,label,review_status,source_mode) VALUES(%s,'test-centre','Test patient','active','real')",(patient,))
        db.execute('INSERT INTO patient_grants VALUES(%s,%s)',(actor,patient))
        token=issue_token(db,actor)
    return str(patient),{'Authorization':'Bearer '+token},actor


@pytest.fixture
def tracking_setup(clinical):
    pid,headers,actor=clinical
    with connect() as db:
        device=new_principal(db,'test-centre','device','Test device')
        sid=uuid4();start=now()-timedelta(minutes=20)
        db.execute('INSERT INTO assignments VALUES(%s,%s,%s,%s,%s,%s)',(sid,device,pid,'test-vision',start,None))
        token=issue_token(db,device)
    return {'patient':pid,'headers':{'Authorization':'Bearer '+token},'professional':headers,'device':device,'session':str(sid),'start':start+timedelta(minutes=1)}


def batch(setup,records,jid=None):
    return {'schema_version':1,'batch_id':str(uuid4()),'journey_id':jid or str(uuid4()),'vision_session_id':setup['session'],'records':records}


def record(setup,kind,payload,seconds=0):
    return {'event_id':str(uuid4()),'occurred_at':plain(setup['start']+timedelta(seconds=seconds)),'type':kind,'payload':payload}


def start_record(setup):
    return record(setup,'journey.started',{'context':'daily','route_id':None,'environment':'unknown'})


def point_record(setup,sequence=1,seconds=10):
    return record(setup,'position.recorded',{'sequence':sequence,'segment_id':'segment-a','latitude':48.85,'longitude':2.35,'accuracy_meters':5},seconds)


def end_record(setup,sequence=2,seconds=60):
    return record(setup,'journey.ended',{'active_duration_seconds':50,'distance_meters':None,'distance_method':'unknown','last_point_sequence':sequence},seconds)


def send(client,setup,data):
    return client.post('/api/v1/tracking/batches',headers=setup['headers'],json=data)


def bounds():
    local=now().astimezone(PARIS).replace(hour=0,minute=0,second=0,microsecond=0)
    return {'from':plain(local-timedelta(days=30)),'to':plain(local+timedelta(days=1))}


def test_read_contract_and_health(client):
    assert client.get('/api/health').json()['database']=='postgresql'
    result=client.get('/api/v1/dashboard/patients').json()
    validate('PatientPage',result)
    assert len(result['data'])==6
    pid=result['data'][0]['id'];base=f'/api/v1/dashboard/patients/{pid}'
    for collection,schema in [('goals','GoalPage'),('appointments','AppointmentPage'),('observations','ObservationPage'),('journeys','JourneyPage')]:
        data=client.get(base+'/'+collection,params=bounds()).json();validate(schema,data)
    validate('Summary',client.get(base+'/summary',params=bounds()).json())
    journey=client.get(base+'/journeys',params=bounds()).json()['data'][0]
    for collection,schema in [('points','PointPage'),('events','ActivityEventPage')]:
        validate(schema,client.get(f'/api/v1/dashboard/journeys/{journey["id"]}/{collection}').json())
    assert client.get('/api/bootstrap').status_code==404


def test_demo_seed_provides_gps_and_lio_without_duplicating_on_startup(client):
    pid = stable('p024')
    params = {'limit': 200, **bounds()}
    journeys = client.get(f'/api/v1/dashboard/patients/{pid}/journeys', params=params).json()['data']
    assert len(journeys) >= 120
    journey = next(j for j in journeys if j['sync_status'] == 'complete')
    path = f'/api/v1/dashboard/journeys/{journey["id"]}'
    points = client.get(path + '/points', params={'limit': 30}).json()
    assert points['page']['has_more']
    assert [point['sequence'] for point in points['data']] == list(range(1, 31))
    events = client.get(path + '/events').json()['data']
    assert len(events) == journey['event_count']
    admissions = {e['request_id'] for e in events if e['kind'] == 'assistance_requested'}
    assert len(admissions) == journey['requested_assistances'] >= 2
    assert all(e['simulated'] is True and e['request_id'] in admissions for e in events if e['kind'].startswith('assistance_'))
    assert all(e['description'].startswith('« ') for e in events if e['kind'] == 'assistance_requested')

    initialize()
    assert client.get(f'/api/v1/dashboard/patients/{pid}/journeys', params=params).json()['data'] == journeys


def test_auth_roles_and_patient_scope(client,clinical):
    pid,headers,_=clinical
    with TestClient(app) as anonymous:
        assert anonymous.get('/api/v1/dashboard/patients').status_code==401
    assert client.get(f'/api/v1/dashboard/patients/{pid}').status_code==404
    assert client.get(f'/api/v1/dashboard/patients/{pid}',headers=headers).status_code==200
    with connect() as db:
        reader=new_principal(db,'test-centre','reader','Reader')
        db.execute('INSERT INTO patient_grants VALUES(%s,%s)',(reader,pid))
        token=issue_token(db,reader)
    result=client.post(f'/api/v1/dashboard/patients/{pid}/goals',headers={'Authorization':'Bearer '+token,'Idempotency-Key':str(uuid4())},json={'title':'No','status':'todo','priority':0,'note':''})
    assert result.status_code==403
    assert client.post('/api/v1/auth/demo',headers={'X-Looki-CSRF':'1','Origin':'https://untrusted.example'}).status_code==403


def test_clinical_idempotence_concurrency_audit(client,clinical):
    pid,headers,_=clinical;path=f'/api/v1/dashboard/patients/{pid}/goals'
    headers={**headers,'Idempotency-Key':str(uuid4())}
    body={'title':'Aller au commerce','status':'todo','priority':0,'note':''}
    first=client.post(path,headers=headers,json=body)
    assert first.status_code==201,first.text
    validate('Goal',first.json())
    retry=client.post(path,headers=headers,json=body)
    assert retry.status_code==200 and retry.json()==first.json()
    assert client.post(path,headers=headers,json={**body,'title':'Changed'}).status_code==409
    path+='/'+first.json()['id']
    assert client.patch(path,headers=headers,json={'status':'progress'}).status_code==428
    def update(status):
        return client.patch(path,headers={**headers,'If-Match':'"1"'},json={'status':status})
    with ThreadPoolExecutor(2) as executor:
        results=list(executor.map(update,['progress','achieved']))
    assert sorted(r.status_code for r in results)==[200,412]
    saved=next(r for r in results if r.status_code==200)
    assert saved.headers['etag']=='"2"'
    with connect() as db:
        audit=db.execute('SELECT * FROM audit WHERE resource_id=%s ORDER BY id',(first.json()['id'],)).fetchall()
        assert len(audit)==2 and audit[1]['before_value']['status']=='todo'
    initialize()
    assert client.get(path.rsplit('/',1)[0],headers=headers).json()['data'][0]['version']==2


def test_appointment_observation_invariants(client,clinical):
    pid,headers,_=clinical;base=f'/api/v1/dashboard/patients/{pid}'
    def create(kind,body):return client.post(base+'/'+kind,headers={**headers,'Idempotency-Key':str(uuid4())},json=body)
    start=plain(now()-timedelta(hours=1));end=plain(now()-timedelta(minutes=5))
    appointment={'scheduled_at':start,'ended_at':None,'status':'completed','objective':'Commerce','note':''}
    assert create('appointments',appointment).status_code==422
    result=create('appointments',{**appointment,'ended_at':end})
    assert result.status_code==201,result.text
    validate('Appointment',result.json())
    observation={'appointment_id':result.json()['id'],'goal_id':None,'journey_id':None,'observed_at':end,'activity':'Traverser la place',
                 'completed':None,'human_help':'unknown','difficulty':'unknown','confidence':'unknown','patient_feedback':'','clinician_note':''}
    result=create('observations',observation)
    assert result.status_code==201,result.text
    validate('Observation',result.json())
    assert create('observations',{**observation,'appointment_id':str(stable('s024-1'))}).status_code==422
    assert create('observations',{**observation,'confidence':'guessed'}).status_code==422


def test_snapshot_pagination_and_filter_binding(client,clinical):
    pid,headers,_=clinical;base=f'/api/v1/dashboard/patients/{pid}/goals'
    for title in ['A','B','C']:
        client.post(base,headers={**headers,'Idempotency-Key':str(uuid4())},json={'title':title,'status':'todo','priority':0,'note':''})
    first=client.get(base,params={'limit':1},headers=headers).json()
    cursor=first['page']['next_cursor'];assert cursor
    client.post(base,headers={**headers,'Idempotency-Key':str(uuid4())},json={'title':'Late','status':'todo','priority':0,'note':''})
    found=[first['data'][0]['id']]
    while cursor:
        page=client.get(base,params={'limit':1,'cursor':cursor},headers=headers).json()
        found.extend(r['id'] for r in page['data']);cursor=page['page']['next_cursor']
    assert len(found)==len(set(found))==3
    assert len(client.get(base,headers=headers).json()['data'])==4
    assert client.get(base,params={'limit':2,'cursor':first['page']['next_cursor']},headers=headers).status_code==400


def test_atomic_retry_conflict_and_late_gps(client,tracking_setup):
    s=tracking_setup;data=batch(s,[start_record(s),point_record(s),end_record(s)])
    first=send(client,s,data)
    assert first.status_code==201,first.text
    validate('BatchReceipt',first.json())
    assert send(client,s,data).json()==first.json()
    changed={**data,'records':data['records'][:1]}
    assert send(client,s,changed).status_code==409
    duplicate=batch(s,data['records'],data['journey_id'])
    ack=send(client,s,duplicate).json();assert ack['new_records']==0 and ack['duplicate_records']==3
    missing=batch(s,[point_record(s,2,20)],data['journey_id'])
    assert send(client,s,missing).status_code==201
    too_late=batch(s,[point_record(s,3,80)],data['journey_id'])
    assert send(client,s,too_late).status_code==422
    with connect() as db:
        assert db.execute('SELECT count(*) AS n FROM points WHERE journey_id=%s',(data['journey_id'],)).fetchone()['n']==2
    points=client.get(f'/api/v1/dashboard/journeys/{data["journey_id"]}/points',headers=s['professional']).json()
    assert [p['sequence'] for p in points['data']]==[1,2]
    summary=client.get(f'/api/v1/dashboard/patients/{s["patient"]}/summary',params=bounds(),headers=s['professional']).json()
    assert summary['distance_meters'] is None and summary['requested_assistances'] is None
    assert summary['coverage_status']=='partial'


def test_batch_rollback_and_assignment_scope(client,tracking_setup):
    s=tracking_setup;data=batch(s,[start_record(s),point_record(s),point_record(s)])
    assert send(client,s,data).status_code==409
    with connect() as db:
        assert db.execute('SELECT id FROM journeys WHERE id=%s',(data['journey_id'],)).fetchone() is None
        assert db.execute('SELECT * FROM batch_receipts WHERE batch_id=%s',(data['batch_id'],)).fetchone() is None
    data=batch(s,[point_record(s)])
    assert send(client,s,data).status_code==409
    data=batch(s,[start_record(s)]);data['vision_session_id']=str(uuid4())
    assert send(client,s,data).json()['code']=='assignment_required'


@pytest.mark.parametrize('alter', ['latitude','future','extra_patient','negative_duration','nan','overflow'])
def test_invalid_tracking_values(client,tracking_setup,alter):
    s=tracking_setup;data=batch(s,[start_record(s),point_record(s),end_record(s)])
    if alter=='latitude':data['records'][1]['payload']['latitude']=91
    if alter=='future':data['records'][0]['occurred_at']=plain(now()+timedelta(hours=1))
    if alter=='extra_patient':data['patient_id']=s['patient']
    if alter=='negative_duration':data['records'][2]['payload']['active_duration_seconds']=-1
    if alter in ('nan','overflow'):
        raw=json.dumps(data).replace('48.85','NaN' if alter=='nan' else '1e999')
        result=client.post('/api/v1/tracking/batches',headers={**s['headers'],'Content-Type':'application/json'},content=raw)
        assert result.status_code==400
    else:assert send(client,s,data).status_code==422


def test_projection_checkpoint_dedup_and_playback(client,tracking_setup):
    s=tracking_setup;data=batch(s,[start_record(s)])
    assert send(client,s,data).status_code==201
    def event(eid,kind,payload):return {'id':eid,'session_id':s['session'],'type':kind,'timestamp':plain(s['start']+timedelta(seconds=3)),'payload':payload}
    rid=str(uuid4())
    events=[event(2,'alert.proximity',{'text':'Obstacle proche','simulated':False}),event(7,'answer',{'request_id':rid,'text':'RÃ©ponse','simulated':False}),event(12,'future.type',{})]
    with connect() as db:
        assignment=db.execute('SELECT * FROM assignments WHERE vision_session_id=%s',(s['session'],)).fetchone()
        assert project(db,assignment,events)==12
        project(db,assignment,events)
    with connect() as db:
        assert db.execute('SELECT count(*) AS n FROM activity_events WHERE vision_session_id=%s',(s['session'],)).fetchone()['n']==2
        assert db.execute('SELECT count(*) AS n FROM quarantine WHERE vision_session_id=%s',(s['session'],)).fetchone()['n']==1
    playback=batch(s,[record(s,'alert.playback',{'source_event_id':2,'state':'completed','sequence':1},5)],data['journey_id'])
    assert send(client,s,playback).status_code==201
    assert send(client,s,playback).status_code==200
    summary=client.get(f'/api/v1/dashboard/patients/{s["patient"]}/summary',params=bounds(),headers=s['professional']).json()
    assert summary['answer_persisted_count']==1 and summary['requested_assistances'] is None


def test_period_dst_exclusive_and_whole_days():
    start,end=period({'from':'2026-10-24T22:00:00Z','to':'2026-10-25T23:00:00Z'},True)
    assert (end-start).total_seconds()==25*3600
    with pytest.raises(Problem):period({'from':'2026-10-24T23:00:00Z','to':'2026-10-25T23:00:00Z'},True)
    with pytest.raises(Problem):period({'from':'2026-09-01T00:00:00Z','to':'2026-10-25T23:00:00Z'})


def test_late_vision_processing_uses_capture_time(client,tracking_setup):
    s=tracking_setup;data=batch(s,[start_record(s),point_record(s),end_record(s)])
    assert send(client,s,data).status_code==201
    event={'id':1,'session_id':s['session'],'type':'alert.proximity',
           'timestamp':plain(s['start']+timedelta(seconds=90)),
           'payload':{'text':'Retard de traitement','captured_at':plain(s['start']+timedelta(seconds=20)),'simulated':False}}
    with connect() as db:
        assignment=db.execute('SELECT * FROM assignments WHERE vision_session_id=%s',(s['session'],)).fetchone()
        project(db,assignment,[event])
        linked=db.execute('SELECT journey_id FROM activity_events WHERE vision_session_id=%s',(s['session'],)).fetchone()
        assert str(linked['journey_id'])==data['journey_id']
