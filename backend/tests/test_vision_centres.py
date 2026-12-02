import copy
import hashlib
import json
import threading
from datetime import timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from psycopg.types.json import Jsonb

from looki.api import app
from looki.auth import issue_token, new_principal
from looki.centres import import_context, validate_context
from looki.db import ROOT, connect, plain
from looki.projection import apply_watermark, bind_source, project, replay_quarantine, sync_once
from looki.validation import Problem, validate
from test_dashboard import (isolated_database, client, clinical, tracking_setup,
                            batch, bounds, end_record, point_record, send, start_record)


def assignment(s):
    with connect() as db:
        return db.execute('SELECT * FROM assignments WHERE vision_session_id=%s', (s['session'],)).fetchone()


def lio(s, eid, kind, request, **fields):
    return {'id': eid, 'session_id': s['session'], 'type': kind,
            'timestamp': plain(s['start'] + timedelta(seconds=90 + eid)),
            'payload': {'schema_version': 1, 'request_id': request, 'requested_at': plain(s['start'] + timedelta(seconds=5)),
                        'simulated': False, **fields}}


def watermark(s, latest, complete=True, final=True):
    return {'source_instance_id': s['instance'], 'session_id': s['session'], 'latest_event_id': latest,
            'final_event_id': latest if final else None, 'audio_transition_history_complete': complete}


@pytest.fixture
def connected(client, tracking_setup):
    s = tracking_setup
    # Each source has one durable identity; unrelated tests do not share its alias.
    s['instance'] = str(uuid4()); s['source'] = 'test-' + s['instance']
    with connect() as db:
        db.execute('UPDATE assignments SET source_instance_id=%s WHERE vision_session_id=%s', (s['source'], s['session']))
        bind_source(db, s['source'], s['instance'])
    data = batch(s, [start_record(s), point_record(s), end_record(s, sequence=1)])
    assert send(client, s, data).status_code == 201
    s['journey'] = data['journey_id']
    return s


def summary(client, s):
    return client.get(f'/api/v1/dashboard/patients/{s["patient"]}/summary', params=bounds(), headers=s['professional']).json()


def test_lio_lifecycle_counts_admission_once_and_keeps_playback_separate(client, connected):
    s = connected; rid = str(uuid4()); a = assignment(s)
    events = [lio(s, 1, 'question.accepted', rid), lio(s, 2, 'question.generation', rid, status='completed'),
              lio(s, 3, 'question.playback', rid, sequence=1, state='finished', measurement='estimated', position_ms=900)]
    with connect() as db:
        project(db, a, events); project(db, a, events)
        apply_watermark(db, a, watermark(s, 3))
        assert db.execute('SELECT count(*) n FROM lio_requests WHERE vision_session_id=%s', (s['session'],)).fetchone()['n'] == 1
    result = summary(client, s)
    assert result['requested_assistances'] == 1 and result['emitted_alerts'] == 0
    assert result['coverage_status'] == 'complete' and result['answer_persisted_count'] is None
    response = client.get(f'/api/v1/dashboard/journeys/{s["journey"]}/events', headers=s['professional']).json()
    validate('ActivityEventPage', response)
    assert {e['kind'] for e in response['data']} == {'assistance_requested','assistance_generation','assistance_playback'}
    assert next(e for e in response['data'] if e['kind']=='assistance_playback')['playback']['measurement']=='estimated'


@pytest.mark.parametrize('status', ['failed','cancelled','unavailable'])
def test_admitted_request_counts_when_generation_does_not_finish(client, connected, status):
    s = connected; rid = str(uuid4()); a = assignment(s)
    with connect() as db:
        project(db, a, [lio(s, 1, 'question.accepted', rid), lio(s, 2, 'question.generation', rid, status=status)])
        apply_watermark(db, a, watermark(s, 2))
    assert summary(client, s)['requested_assistances'] == 1


def test_historical_snapshot_and_late_replay_do_not_restore_old_playback(client, connected):
    s = connected; rid = str(uuid4()); a = assignment(s)
    old = {'sequence': 1,'state': 'playing','measurement': 'unavailable','position_ms': None}
    events = [lio(s, 1, 'question.accepted', rid), lio(s, 2, 'question.snapshot', rid, status='completed', playback=old),
              lio(s, 3, 'question.playback', rid, sequence=2, state='finished', measurement='measured', position_ms=1000)]
    with connect() as db:
        project(db, a, events); project(db, a, events[:2])
        apply_watermark(db, a, watermark(s, 3, complete=False))
        row = db.execute('SELECT * FROM lio_requests WHERE vision_session_id=%s', (s['session'],)).fetchone()
        assert row['playback']['sequence'] == 2 and row['generation_status'] == 'completed'
    assert summary(client, s)['requested_assistances'] is None


def test_quarantine_recovery_does_not_rewind_cursor_or_count_twice(client, connected):
    s = connected; rid = str(uuid4()); a = assignment(s)
    accepted = lio(s, 1, 'question.accepted', rid)
    generation = lio(s, 2, 'question.generation', rid, status='completed')
    with connect() as db:
        project(db, a, [generation])
        assert db.execute('SELECT reason FROM quarantine WHERE vision_session_id=%s', (s['session'],)).fetchone()['reason']=='admission_missing'
        # A previous release had already quarantined this valid admission and advanced the cursor.
        db.execute('INSERT INTO quarantine VALUES(%s,%s,%s,%s,%s)', (s['source'],'1',s['session'],'unknown_type',Jsonb(accepted)))
        replay_quarantine(db, a); replay_quarantine(db, a)
        apply_watermark(db, a, watermark(s, 2))
        assert db.execute('SELECT count(*) n FROM quarantine WHERE vision_session_id=%s', (s['session'],)).fetchone()['n']==0
        assert db.execute('SELECT last_event_id FROM checkpoints WHERE vision_session_id=%s', (s['session'],)).fetchone()['last_event_id']==2
    assert summary(client, s)['requested_assistances']==1


@pytest.mark.parametrize('alter', ['bad_schema','unknown_provenance','unknown_type','incomplete','still_active'])
def test_no_false_zero_or_complete_total(client, connected, alter):
    s = connected; event = lio(s, 1, 'question.accepted', str(uuid4())); a = assignment(s)
    if alter=='bad_schema': event['payload']['schema_version']=2
    if alter=='unknown_provenance': event['payload']['simulated']=None
    if alter=='unknown_type': event['type']='future.type'
    with connect() as db:
        project(db, a, [event])
        apply_watermark(db, a, watermark(s, 1, complete=alter!='incomplete', final=alter!='still_active'))
    assert summary(client, s)['requested_assistances'] is None


def test_all_sessions_and_pages_are_needed_before_completeness(client, connected):
    s = connected; a = assignment(s)
    sid2 = str(uuid4()); second = {**s, 'session':sid2}
    with connect() as db:
        db.execute('INSERT INTO assignments VALUES(%s,%s,%s,%s,%s,NULL)', (sid2,s['device'],s['patient'],s['source'],s['start']))
        db.execute('INSERT INTO journey_sessions VALUES(%s,%s)', (s['journey'],sid2))
        apply_watermark(db, a, watermark(s, 0))
    assert summary(client, s)['requested_assistances'] is None
    with connect() as db:
        a2=db.execute('SELECT * FROM assignments WHERE vision_session_id=%s',(sid2,)).fetchone()
        apply_watermark(db,a2,watermark(second,5))
    assert summary(client,s)['requested_assistances'] is None
    with connect() as db:
        project(db,a2,[{'id':5,'session_id':sid2,'type':'session.state','timestamp':plain(s['start']),'payload':{}}])
    assert summary(client,s)['requested_assistances']==0


def test_event_arrives_before_mobile_and_uses_admission_time(client, tracking_setup):
    s=tracking_setup; a=assignment(s); rid=str(uuid4())
    with connect() as db:
        project(db,a,[lio(s,1,'question.accepted',rid),lio(s,2,'question.generation',rid,status='completed')])
    data=batch(s,[start_record(s),point_record(s),end_record(s,sequence=1)])
    assert send(client,s,data).status_code==201
    with connect() as db:
        rows=db.execute('SELECT journey_id FROM activity_events WHERE vision_session_id=%s',(s['session'],)).fetchall()
        assert len(rows)==2 and all(str(row['journey_id'])==data['journey_id'] for row in rows)


def test_invalid_session_rolls_back_whole_page(client, connected):
    s=connected; a=assignment(s)
    valid=lio(s,1,'question.accepted',str(uuid4())); wrong=lio(s,2,'question.accepted',str(uuid4())); wrong['session_id']=str(uuid4())
    with pytest.raises(Problem), connect() as db:
        project(db,a,[valid,wrong])
    with connect() as db:
        assert db.execute('SELECT count(*) n FROM lio_requests WHERE vision_session_id=%s',(s['session'],)).fetchone()['n']==0


def test_diagnostics_and_nearest_distance_source(client, connected):
    s=connected; a=assignment(s)
    common={'session_id':s['session'],'timestamp':plain(s['start']+timedelta(seconds=5))}
    with connect() as db:
        project(db,a,[{**common,'id':1,'type':'depth.failed','payload':{}}, {**common,'id':2,'type':'session.state','payload':{}},
            {**common,'id':3,'type':'alert.proximity','payload':{'simulated':False,'nearest_distance_m':2,'detections':[{'distance_m':5,'distance_source':'other'},{'distance_m':2,'distance_source':'metric'}]}}])
        row=db.execute("SELECT distance_source FROM activity_events WHERE vision_session_id=%s AND kind='alert_emitted'",(s['session'],)).fetchone()
        assert row['distance_source']=='metric'
        assert not db.execute('SELECT 1 FROM quarantine WHERE vision_session_id=%s',(s['session'],)).fetchone()


@pytest.fixture
def vision_http(monkeypatch, connected):
    s=connected
    state={'events':[], 'watermark':watermark(s,0), 'status':200, 'center':'test-centre', 'paths':[]}
    class Handler(BaseHTTPRequestHandler):
        def log_message(self,*args): pass
        def do_GET(self):
            assert self.headers.get('Authorization')=='Bearer test-only'
            state['paths'].append(self.path)
            if self.path.endswith('/watermark'): body=state['watermark']
            elif '/events?' in self.path:
                after=int(parse_qs(urlparse(self.path).query)['after'][0]); body=[e for e in state['events'] if e['id']>after][:500]
            else: body={'id':s['session'],'center_id':state['center']}
            self.send_response(state['status']); self.send_header('Content-Type','application/json'); self.end_headers()
            self.wfile.write(json.dumps(body).encode())
    server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
    thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
    monkeypatch.setenv('LOOKI_VISION_URL',f'http://127.0.0.1:{server.server_port}')
    monkeypatch.setenv('LOOKI_VISION_SOURCE_ID',s['source']);monkeypatch.setenv('LOOKI_VISION_TOKEN','test-only')
    monkeypatch.delenv('LOOKI_VISION_TOKEN_FILE',raising=False)
    yield state
    server.shutdown();thread.join();server.server_close()


def test_http_sync_pagination_retry_purge_and_restart(client, connected, vision_http):
    s=connected; state=vision_http
    common={'session_id':s['session'],'type':'session.state','timestamp':plain(s['start']),'payload':{}}
    state['events']=[{**common,'id':i} for i in range(1,502)];state['watermark']=watermark(s,501)
    assert sync_once()==500 and summary(client,s)['requested_assistances'] is None
    assert sync_once()==1 and summary(client,s)['requested_assistances']==0
    assert sync_once()==0
    with TestClient(app) as restarted:
        assert summary(restarted,s)['requested_assistances']==0
    state['status']=410
    assert sync_once()==0 and summary(client,s)['requested_assistances'] is None
    with connect() as db:
        row=db.execute('SELECT * FROM checkpoints WHERE vision_session_id=%s',(s['session'],)).fetchone()
        assert row['last_event_id']==501 and row['history_status']=='purged'


@pytest.mark.parametrize('error',['identity','regression','wrong_center','network'])
def test_http_refuses_identity_drift_and_keeps_cursor_on_failure(client, connected, vision_http, error):
    s=connected; state=vision_http
    state['events']=[lio(s,1,'question.accepted',str(uuid4()))];state['watermark']=watermark(s,1)
    assert sync_once()==1
    if error=='identity': state['watermark']['source_instance_id']=str(uuid4())
    elif error=='regression': state['watermark']=watermark(s,0)
    elif error=='wrong_center': state['center']='another-center'
    else: state['status']=503
    assert sync_once()==0
    with connect() as db:
        row=db.execute('SELECT * FROM checkpoints WHERE vision_session_id=%s',(s['session'],)).fetchone()
        assert row['last_event_id']==1 and row['last_error']
    assert summary(client,s)['requested_assistances']==(1 if error=='network' else None)


def test_centres_database_scope_schema_and_no_patient_access(client):
    document=json.loads((ROOT/'contracts/vision/center-context.example.json').read_text(encoding='utf-8'))
    document['center_id']='test-center-'+uuid4().hex
    with connect() as db:
        center=import_context(db,document)
        actor=new_principal(db,center,'centres_service','Vision context reader')
        token=issue_token(db,actor)
    headers={'Authorization':'Bearer '+token};path=f'/api/v1/centres/{center}/context'
    result=client.get(path,headers=headers)
    assert result.status_code==200 and result.json()==document
    validate('CenterContext',result.json())
    assert result.headers['cache-control']=='no-store'
    assert client.get(path).status_code==403
    with TestClient(app) as anonymous:
        assert anonymous.get(path).status_code==401
    assert client.get('/api/v1/centres/demo-centre/context',headers=headers).status_code==404
    assert client.get('/api/v1/dashboard/patients',headers=headers).status_code==403
    assert client.post('/api/v1/auth/session',headers={'X-Looki-CSRF':'1'},json={'token':token}).status_code==401
    document['name']='Updated centre'
    with connect() as db: import_context(db,document)
    assert client.get(path,headers=headers).json()['name']=='Updated centre'


@pytest.mark.parametrize('invalid',['duplicate','missing_place','missing_node','negative','nonfinite','version','timestamp'])
def test_center_import_rejects_bad_graph(invalid):
    document=json.loads((ROOT/'contracts/vision/center-context.example.json').read_text(encoding='utf-8'))
    if invalid=='duplicate': document['places'].append(copy.deepcopy(document['places'][0]))
    elif invalid=='missing_place': document['graph']['nodes'][0]['place_id']='missing'
    elif invalid=='missing_node': document['graph']['edges'][0]['to']='missing'
    elif invalid=='negative': document['graph']['edges'][0]['distance_m']=-1
    elif invalid=='nonfinite': document['graph']['edges'][0]['distance_m']=float('nan')
    elif invalid=='version': document['schema_version']='2.0'
    else: document['updated_at']='yesterday'
    with pytest.raises(Problem): validate_context(document)


def test_source_contract_copies_are_pinned():
    root=ROOT/'contracts/vision'; manifest=json.loads((root/'sources.json').read_text())
    assert len(manifest['revision'])==40
    for file in manifest['files']:
        assert hashlib.sha256((root/file['copy_path']).read_bytes()).hexdigest()==file['sha256']


def test_upgrade_from_001_preserves_records_and_is_repeatable(client, monkeypatch, tmp_path):
    import os
    import shutil
    from psycopg import sql
    from looki import db as database
    name='looki_migration_'+uuid4().hex
    with connect() as admin:
        admin.commit(); admin.autocommit=True
        admin.execute(sql.SQL('CREATE DATABASE {}').format(sql.Identifier(name)))
    try:
        with monkeypatch.context() as patch:
            patch.setenv('PGDATABASE',name)
            migrations=tmp_path/'migrations';migrations.mkdir()
            shutil.copyfile(ROOT/'migrations/001_dashboard.sql',migrations/'001_dashboard.sql')
            patch.setattr(database,'ROOT',tmp_path)
            database.migrate()
            pid=uuid4()
            with connect() as db:
                db.execute("INSERT INTO patients(id,center_id,label,review_status,source_mode) VALUES(%s,'retained','Existing patient','active','real')",(pid,))
                old_checksum=db.execute("SELECT checksum FROM schema_migrations WHERE name='001_dashboard.sql'").fetchone()['checksum']
            shutil.copyfile(ROOT/'migrations/002_vision_centres.sql',migrations/'002_vision_centres.sql')
            database.migrate();database.migrate()
            with connect() as db:
                assert db.execute('SELECT label FROM patients WHERE id=%s',(pid,)).fetchone()['label']=='Existing patient'
                assert db.execute('SELECT count(*) n FROM schema_migrations').fetchone()['n']==2
                assert db.execute("SELECT checksum FROM schema_migrations WHERE name='001_dashboard.sql'").fetchone()['checksum']==old_checksum
    finally:
        assert os.environ['PGDATABASE']!=name
        with connect() as admin:
            admin.commit();admin.autocommit=True
            admin.execute(sql.SQL('DROP DATABASE {} WITH (FORCE)').format(sql.Identifier(name)))
