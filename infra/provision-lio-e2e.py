"""Fictitious Lio journal through real ingestion/projection, isolated Compose only."""
import json
import os
from datetime import timedelta
from uuid import uuid4

from looki.auth import new_principal
from looki.db import connect, now, plain
from looki.projection import apply_watermark, bind_source, project
from looki.seed import stable
from looki.tracking import ingest

if os.getenv('LOOKI_E2E_PROVISION') != 'isolated':
    raise SystemExit('Use an isolated Compose project and LOOKI_E2E_PROVISION=isolated.')
with connect() as db:
    patient=stable('p063')
    if not db.execute("SELECT 1 FROM patients WHERE id=%s AND source_mode='simulated'",(patient,)).fetchone():
        raise SystemExit('The fictitious seed patient is required.')
    device=new_principal(db,'demo-centre','device','Verification Lio')
    sid,jid,rid,request,source=uuid4(),uuid4(),uuid4(),uuid4(),uuid4()
    start=now()-timedelta(minutes=3)
    db.execute('INSERT INTO routes(id,patient_id,name) VALUES(%s,%s,%s)',(rid,patient,'Vérification Lio'))
    db.execute('INSERT INTO assignments VALUES(%s,%s,%s,%s,%s,NULL)',(sid,device,patient,str(source),start))
    bind_source(db,str(source),str(source))
    def record(kind,payload,seconds):
        return {'event_id':str(uuid4()),'type':kind,'occurred_at':plain(start+timedelta(seconds=seconds)),'payload':payload}
    ingest(db,{'id':device,'role':'device','center_id':'demo-centre'},
        {'schema_version':1,'batch_id':str(uuid4()),'journey_id':str(jid),'vision_session_id':str(sid),'records':[
            record('journey.started',{'context':'daily','route_id':str(rid),'environment':'familiar'},0),
            record('journey.ended',{'active_duration_seconds':60,'distance_meters':None,'distance_method':'unknown','last_point_sequence':0},60)]})
    a=db.execute('SELECT * FROM assignments WHERE vision_session_id=%s',(sid,)).fetchone()
    def event(eid,kind,**extra):
        return {'id':eid,'session_id':str(sid),'type':kind,'timestamp':plain(start+timedelta(seconds=65+eid)),
            'payload':{'schema_version':1,'request_id':str(request),'requested_at':plain(start+timedelta(seconds=5)),'simulated':True,**extra}}
    project(db,a,[event(1,'question.accepted'),event(2,'question.generation',status='completed'),
        event(3,'question.playback',sequence=1,state='finished',measurement='estimated',position_ms=900)])
    apply_watermark(db,a,{'source_instance_id':str(source),'session_id':str(sid),'latest_event_id':3,'final_event_id':3,'audio_transition_history_complete':True})
print(json.dumps({'patientId':str(patient),'journeyId':str(jid)}))
