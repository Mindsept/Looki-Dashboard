"""Backend-only adapter for the published Vision journal; no client-provided clinical facts."""
import asyncio
import json
import logging
import os
import urllib.request
from pathlib import Path
from uuid import uuid4

from psycopg.types.json import Jsonb
from .db import connect, plain
from .validation import fail, instant, uuid

KINDS={'alert.proximity':'alert_emitted','alert.possible_proximity':'alert_emitted','answer':'answer_persisted',
       'frame.analyzed':'quality','frame.depth_analyzed':'quality','analysis.failed':'quality'}


def project(db, assignment, events):
    source,sid=assignment['source_instance_id'],assignment['vision_session_id']
    db.execute('INSERT INTO checkpoints(source_instance_id,vision_session_id) VALUES(%s,%s) ON CONFLICT DO NOTHING',(source,sid))
    checkpoint=db.execute('SELECT * FROM checkpoints WHERE source_instance_id=%s AND vision_session_id=%s FOR UPDATE',(source,sid)).fetchone()
    last=checkpoint['last_event_id']
    for event in events:
        if not isinstance(event.get('id'),int) or event['id']<1 or str(event.get('session_id'))!=str(sid):
            fail(422,'invalid_source','Événement Vision invalide ou provenant d’une autre session.')
        at,payload=instant(event['timestamp']),event.get('payload',{})
        association_at=instant(payload['captured_at']) if payload.get('captured_at') else at
        if association_at<assignment['valid_from'] or (assignment['valid_to'] and association_at>=assignment['valid_to']):
            reason='outside_assignment'
        else:
            reason='unknown_type' if event['type'] not in KINDS else None
        if reason:
            db.execute('INSERT INTO quarantine VALUES(%s,%s,%s,%s,%s) ON CONFLICT DO NOTHING',
                       (source,str(event['id']),sid,reason,Jsonb(event)))
        else:
            candidates=db.execute('''SELECT j.id FROM journeys j JOIN journey_sessions s ON s.journey_id=j.id
                WHERE s.vision_session_id=%s AND j.started_at<=%s AND (j.ended_at IS NULL OR j.ended_at>=%s)''',(sid,association_at,association_at)).fetchall()
            jid=candidates[0]['id'] if len(candidates)==1 else None
            rid=uuid(payload['request_id']) if payload.get('request_id') else None
            distance=payload.get('nearest_distance_m')
            if distance is not None and (not isinstance(distance,(int,float)) or distance<0):
                distance=None
            detections=payload.get('detections',[])
            distance_source=detections[0].get('distance_source') if detections and isinstance(detections[0],dict) else None
            meta={k:payload[k] for k in ('provider','captured_at','mode','sound_id','expires_at') if k in payload}
            meta['vision_type']=event['type']
            db.execute('''INSERT INTO activity_events(id,journey_id,kind,occurred_at,source_instance_id,source_event_id,
                vision_session_id,request_id,simulated,description,distance_meters,distance_source,payload)
                VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) ON CONFLICT DO NOTHING''',
                (uuid4(),jid,KINDS[event['type']],at,source,str(event['id']),sid,rid,payload.get('simulated'),
                 str(payload.get('text',''))[:2000] or None,distance,distance_source,Jsonb(meta)))
        last=max(last,event['id'])
    db.execute('UPDATE checkpoints SET last_event_id=%s,updated_at=now() WHERE source_instance_id=%s AND vision_session_id=%s',(last,source,sid))
    return last


def sync_once():
    base=os.getenv('LOOKI_VISION_URL','').rstrip('/')
    if not base:
        return 0
    source=os.environ['LOOKI_VISION_SOURCE_ID']
    token=Path(os.environ['LOOKI_VISION_TOKEN_FILE']).read_text().strip() if os.getenv('LOOKI_VISION_TOKEN_FILE') else os.environ['LOOKI_VISION_TOKEN']
    def get(path):
        req=urllib.request.Request(base+path,headers={'Authorization':'Bearer '+token})
        with urllib.request.urlopen(req,timeout=5) as result:
            return json.load(result)
    with connect() as db:
        assignments=db.execute('''SELECT a.*,p.center_id FROM assignments a JOIN patients p ON p.id=a.patient_id
            WHERE source_instance_id=%s ORDER BY vision_session_id''',(source,)).fetchall()
    count=0
    for assignment in assignments:
        sid=assignment['vision_session_id']
        remote=get(f'/api/v1/sessions/{sid}')
        if remote.get('center_id')!=assignment['center_id']:
            logging.error('Vision assignment center mismatch')
            continue
        with connect() as db:
            checkpoint=db.execute('SELECT last_event_id FROM checkpoints WHERE source_instance_id=%s AND vision_session_id=%s',(source,sid)).fetchone()
        after=checkpoint['last_event_id'] if checkpoint else 0
        events=get(f'/api/v1/sessions/{sid}/events?after={after}&limit=500')
        if not isinstance(events,list):
            fail(422,'invalid_source','Le journal Vision doit retourner une liste.')
        with connect() as db:
            project(db,assignment,events)
        count+=len(events)
    return count


async def poll_vision(stop):
    if not os.getenv('LOOKI_VISION_URL'):
        return
    while not stop.is_set():
        try:
            await asyncio.to_thread(sync_once)
        except Exception as error:
            # Never include upstream URLs with credentials or response bodies in logs.
            logging.warning('Vision synchronization unavailable: %s',type(error).__name__)
        try:
            await asyncio.wait_for(stop.wait(),timeout=15)
        except asyncio.TimeoutError:
            pass
