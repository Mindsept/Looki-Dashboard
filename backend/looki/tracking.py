from datetime import timedelta
from uuid import uuid4
from psycopg.types.json import Jsonb
from .db import digest, now, plain
from .validation import fail, instant, normalize, validate


def ingest(db, actor, body):
    if actor['role'] != 'device':
        fail(403,'device_required','La collecte exige une identitÃ© dispositif.')
    validate('TrackingBatch', body)
    body = normalize(body)
    device, bid, jid, sid = actor['id'], body['batch_id'], body['journey_id'], body['vision_session_id']
    # Serialize a device's retries and reconnects, including the first insert.
    db.execute('SELECT id FROM principals WHERE id=%s FOR UPDATE', (device,))
    fingerprint = digest(body)
    previous = db.execute('SELECT * FROM batch_receipts WHERE device_id=%s AND batch_id=%s', (device,bid)).fetchone()
    if previous:
        if previous['body_hash'] != fingerprint:
            fail(409,'batch_conflict','Ce lot existe avec un autre contenu.')
        return previous['receipt'], 200
    assignment = db.execute('''SELECT a.*,p.source_mode FROM assignments a JOIN patients p ON p.id=a.patient_id
        WHERE vision_session_id=%s AND device_id=%s AND p.center_id=%s''', (sid,device,actor['center_id'])).fetchone()
    if not assignment:
        fail(409,'assignment_required','Une affectation dispositif/session/patient est requise.')
    journey = db.execute('SELECT * FROM journeys WHERE id=%s FOR UPDATE', (jid,)).fetchone()
    if journey and (journey['device_id'] != device or journey['patient_id'] != assignment['patient_id']):
        fail(409,'journey_conflict','Le trajet ne correspond pas Ã  cette affectation.')
    added, duplicates = 0, 0
    for record in body['records']:
        at, eid, kind, payload = instant(record['occurred_at']),record['event_id'],record['type'],record['payload']
        previous_record = db.execute('SELECT * FROM tracking_records WHERE device_id=%s AND event_id=%s', (device,eid)).fetchone()
        if previous_record:
            if str(previous_record['journey_id']) != jid or str(previous_record['vision_session_id']) != sid or previous_record['body'] != record:
                fail(409,'event_conflict','Un Ã©vÃ©nement existe avec un autre contenu ou rattachement.')
            duplicates += 1
            continue
        if at < now()-timedelta(days=30) or at > now()+timedelta(minutes=5):
            fail(422,'clock_out_of_range','Date hors fenÃªtre : 30 jours de retard, 5 minutes dâ€™avance maximum.')
        if at < assignment['valid_from'] or (assignment['valid_to'] is not None and at >= assignment['valid_to']):
            fail(422,'assignment_interval','Ã‰vÃ©nement en dehors de lâ€™affectation autorisÃ©e.')
        if kind == 'journey.started':
            if journey:
                fail(409,'event_conflict','Le trajet possÃ¨de dÃ©jÃ  un dÃ©but. RÃ©utilisez son event_id initial.')
            if payload['route_id'] and not db.execute('SELECT id FROM routes WHERE id=%s AND patient_id=%s', (payload['route_id'],assignment['patient_id'])).fetchone():
                fail(422,'invalid_route','Parcours inconnu pour ce patient.')
            journey = db.execute('''INSERT INTO journeys(id,patient_id,device_id,started_at,context,route_id,environment,source_mode)
              VALUES(%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *''',
              (jid,assignment['patient_id'],device,at,payload['context'],payload['route_id'],payload['environment'],assignment['source_mode'])).fetchone()
        elif not journey:
            fail(409,'journey_not_started','Le dÃ©but du trajet doit Ãªtre acceptÃ© en premier.')
        if at < journey['started_at']:
            fail(422,'before_journey','Ã‰vÃ©nement antÃ©rieur au trajet.')
        if kind in ('position.recorded','journey.ended') and journey['ended_at'] and at > journey['ended_at']:
            fail(422,'after_journey','Position ou fin postÃ©rieure Ã  la fin connue du trajet.')
        if kind == 'position.recorded':
            if journey['last_point_sequence'] is not None and payload['sequence'] > journey['last_point_sequence']:
                fail(409,'sequence_conflict','La sÃ©quence dÃ©passe la derniÃ¨re position annoncÃ©e.')
            if db.execute('SELECT id FROM points WHERE journey_id=%s AND sequence=%s', (jid,payload['sequence'])).fetchone():
                fail(409,'sequence_conflict','Cette sÃ©quence GPS existe dÃ©jÃ  avec un autre Ã©vÃ©nement.')
            db.execute('''INSERT INTO points(id,journey_id,recorded_at,sequence,segment_id,latitude,longitude,accuracy_meters)
                VALUES(%s,%s,%s,%s,%s,%s,%s,%s)''',
                (eid,jid,at,payload['sequence'],payload['segment_id'],payload['latitude'],payload['longitude'],payload['accuracy_meters']))
        elif kind == 'journey.ended':
            if journey['ended_at']:
                fail(409,'event_conflict','Une fin existe dÃ©jÃ . RÃ©utilisez son event_id initial.')
            if payload['active_duration_seconds'] > (at-journey['started_at']).total_seconds():
                fail(422,'invalid_duration','La durÃ©e active dÃ©passe la durÃ©e du trajet.')
            if (payload['distance_method']=='unknown') != (payload['distance_meters'] is None):
                fail(422,'invalid_distance','La distance est nulle si sa mÃ©thode est inconnue, chiffrÃ©e si GPS.')
            conflicts = db.execute('SELECT id FROM points WHERE journey_id=%s AND (recorded_at>%s OR sequence>%s) LIMIT 1',
                                   (jid,at,payload['last_point_sequence'])).fetchone()
            if conflicts:
                fail(409,'end_conflict','Des positions dÃ©jÃ  reÃ§ues dÃ©passent la fin annoncÃ©e.')
            journey = db.execute('''UPDATE journeys SET ended_at=%s,active_duration_seconds=%s,distance_meters=%s,
                distance_method=%s,last_point_sequence=%s WHERE id=%s RETURNING *''',
                (at,payload['active_duration_seconds'],payload['distance_meters'],payload['distance_method'],payload['last_point_sequence'],jid)).fetchone()
        elif kind == 'alert.playback':
            alert = db.execute('''SELECT * FROM activity_events WHERE source_instance_id=%s AND source_event_id=%s
                AND vision_session_id=%s AND kind='alert_emitted' ''',
                (assignment['source_instance_id'],str(payload['source_event_id']),sid)).fetchone()
            if not alert or (alert['journey_id'] and str(alert['journey_id']) != jid):
                fail(409,'alert_not_available','Lâ€™alerte source doit Ãªtre synchronisÃ©e avant sa lecture.')
            if at < alert['occurred_at']:
                fail(422,'invalid_playback','La lecture prÃ©cÃ¨de lâ€™alerte.')
            conflict = db.execute('''SELECT id FROM activity_events WHERE journey_id=%s AND kind='alert_playback'
                AND vision_session_id=%s AND payload->>'source_event_id'=%s AND payload->>'sequence'=%s''',
                (jid,sid,str(payload['source_event_id']),str(payload['sequence']))).fetchone()
            if conflict:
                fail(409,'sequence_conflict','Une transition diffÃ©rente existe pour cette sÃ©quence audio.')
            db.execute('''INSERT INTO activity_events(id,journey_id,kind,occurred_at,source_instance_id,source_event_id,
                vision_session_id,simulated,description,payload) VALUES(%s,%s,'alert_playback',%s,%s,%s,%s,%s,%s,%s)''',
                (uuid4(),jid,at,'device:'+str(device),eid,sid,assignment['source_mode']=='simulated',payload['state'],Jsonb(payload)))
        db.execute('INSERT INTO tracking_records VALUES(%s,%s,%s,%s,%s)', (device,eid,jid,sid,Jsonb(record)))
        added += 1
    db.execute('INSERT INTO journey_sessions VALUES(%s,%s) ON CONFLICT DO NOTHING', (jid,sid))
    # A projection may arrive before the mobile batch. Attach only unambiguous in-interval facts.
    db.execute('''UPDATE activity_events e SET journey_id=%s WHERE e.journey_id IS NULL AND e.vision_session_id=%s
        AND coalesce((e.payload->>'captured_at')::timestamptz,e.occurred_at)>=%s AND (%s::timestamptz IS NULL OR coalesce((e.payload->>'captured_at')::timestamptz,e.occurred_at)<=%s::timestamptz)
        AND NOT EXISTS (SELECT 1 FROM journeys j JOIN journey_sessions s ON s.journey_id=j.id
          WHERE s.vision_session_id=e.vision_session_id AND j.id<>%s AND coalesce((e.payload->>'captured_at')::timestamptz,e.occurred_at)>=j.started_at
          AND (j.ended_at IS NULL OR coalesce((e.payload->>'captured_at')::timestamptz,e.occurred_at)<=j.ended_at))''',
        (jid,sid,journey['started_at'],journey['ended_at'],journey['ended_at'],jid))
    receipt = plain({'batch_id':bid,'journey_id':jid,'received_at':now(),'new_records':added,'duplicate_records':duplicates})
    db.execute('INSERT INTO batch_receipts VALUES(%s,%s,%s,%s)', (device,bid,fingerprint,Jsonb(receipt)))
    return receipt, 201
