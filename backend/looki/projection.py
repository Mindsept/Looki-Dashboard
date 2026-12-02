"""Durable Vision journal adapter. Clinical identity comes only from assignments."""
import asyncio
import json
import logging
import math
import os
import urllib.error
import urllib.request
from pathlib import Path
from uuid import uuid4

from jsonschema import Draft202012Validator, FormatChecker
from psycopg.types.json import Jsonb

from .db import ROOT, connect
from .validation import Problem, fail, instant, uuid

KINDS = {'alert.proximity': 'alert_emitted', 'alert.possible_proximity': 'alert_emitted',
         'answer': 'answer_persisted', 'frame.analyzed': 'quality', 'frame.depth_analyzed': 'quality',
         'analysis.failed': 'quality', 'depth.failed': 'quality', 'session.state': 'quality'}
LIO_SCHEMA = json.loads((ROOT / 'contracts/vision/vision-bi-events.schema.json').read_text(encoding='utf-8'))
LIO_VALIDATOR = Draft202012Validator(LIO_SCHEMA, format_checker=FormatChecker())
GENERATION_LABELS = {'accepted': 'Demande admise', 'generating': 'Réponse en cours de génération',
                     'completed': 'Réponse générée', 'failed': 'Génération échouée',
                     'cancelled': 'Génération annulée', 'unavailable': 'Scène indisponible'}
PLAYBACK_LABELS = {'playing': 'Lecture de la réponse en cours', 'finished': 'Lecture de la réponse terminée',
                   'interrupted': 'Lecture de la réponse interrompue'}


def checkpoint(db, source, sid):
    db.execute('INSERT INTO checkpoints(source_instance_id,vision_session_id) VALUES(%s,%s) ON CONFLICT DO NOTHING', (source, sid))
    return db.execute('SELECT * FROM checkpoints WHERE source_instance_id=%s AND vision_session_id=%s FOR UPDATE', (source, sid)).fetchone()


def bind_source(db, source, instance):
    instance = uuid(instance)
    previous = db.execute('SELECT journal_instance_id FROM vision_sources WHERE source_instance_id=%s', (source,)).fetchone()
    if previous and str(previous['journal_instance_id']) != instance:
        fail(409, 'source_identity_changed', 'Utilisez une nouvelle source et réconciliez les affectations avant de reprendre.')
    db.execute('INSERT INTO vision_sources VALUES(%s,%s,now()) ON CONFLICT(source_instance_id) DO NOTHING', (source, instance))


def verify_watermark(db, assignment, value):
    source, sid = assignment['source_instance_id'], assignment['vision_session_id']
    if not isinstance(value, dict) or str(value.get('session_id')) != str(sid):
        fail(422, 'invalid_watermark', 'Le watermark doit correspondre à la session affectée.')
    instance = uuid(value.get('source_instance_id'))
    binding = db.execute('SELECT journal_instance_id FROM vision_sources WHERE source_instance_id=%s', (source,)).fetchone()
    if not binding and source == instance:
        bind_source(db, source, instance)
    elif not binding:
        fail(409, 'source_binding_required', 'Liez explicitement cet alias à l’UUID du journal avec vision-source.')
    elif str(binding['journal_instance_id']) != instance:
        fail(409, 'source_identity_changed', 'L’identité du journal a changé ; ne réutilisez pas son ancien curseur.')
    latest, final = value.get('latest_event_id'), value.get('final_event_id')
    if (type(latest) is not int or latest < 0 or
        (final is not None and (type(final) is not int or final != latest)) or
        type(value.get('audio_transition_history_complete')) is not bool):
        fail(422, 'invalid_watermark', 'Bornes et couverture du journal invalides.')
    previous = checkpoint(db, source, sid)
    if latest < previous['last_event_id'] or (previous['final_event_id'] is not None and final != previous['final_event_id']):
        fail(409, 'source_cursor_regressed', 'Le journal a reculé ou sa fin a changé ; vérifier une éventuelle restauration.')
    return value


def save_event(db, assignment, event, kind, description, metadata, request_id=None, distance=None, distance_source=None):
    db.execute('''INSERT INTO activity_events(id,kind,occurred_at,source_instance_id,source_event_id,
        vision_session_id,request_id,simulated,description,distance_meters,distance_source,payload)
        VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) ON CONFLICT DO NOTHING''',
        (uuid4(), kind, instant(event['timestamp']), assignment['source_instance_id'], str(event['id']),
         assignment['vision_session_id'], request_id, event['payload'].get('simulated'), description,
         distance, distance_source, Jsonb(metadata)))


def project_lio(db, assignment, event):
    if list(LIO_VALIDATOR.iter_errors(event)):
        fail(422, 'invalid_lio_event', 'Événement Lio non conforme au contrat version 1.')
    payload, kind = event['payload'], event['type']
    key = (assignment['source_instance_id'], assignment['vision_session_id'], uuid(payload['request_id']))
    requested_at = instant(payload['requested_at'])
    state = db.execute('SELECT * FROM lio_requests WHERE source_instance_id=%s AND vision_session_id=%s AND request_id=%s FOR UPDATE', key).fetchone()
    if state and (state['requested_at'] != requested_at or state['simulated'] != payload['simulated']):
        fail(422, 'request_conflict', 'L’identité ou la provenance de cette demande a changé.')
    if kind == 'question.accepted':
        db.execute('''INSERT INTO lio_requests(source_instance_id,vision_session_id,request_id,requested_at,simulated,admission_event_id)
            VALUES(%s,%s,%s,%s,%s,%s) ON CONFLICT DO NOTHING''', (*key, requested_at, payload['simulated'], event['id']))
        save_event(db, assignment, event, 'assistance_requested', 'Demande volontaire admise', payload, key[2])
        return
    if not state:
        fail(422, 'admission_missing', 'L’admission doit être collectée avant ses transitions ; rejouer la quarantaine.')
    if kind in ('question.generation', 'question.snapshot'):
        if event['id'] > state['generation_event_id']:
            db.execute('''UPDATE lio_requests SET generation_status=%s,generation_event_id=%s
                WHERE source_instance_id=%s AND vision_session_id=%s AND request_id=%s''', (payload['status'], event['id'], *key))
        save_event(db, assignment, event, 'assistance_generation', GENERATION_LABELS[payload['status']], payload, key[2])
    playback = payload if kind == 'question.playback' else payload.get('playback')
    if playback:
        playback = {k: playback[k] for k in ('sequence','state','measurement','position_ms')}
        previous = state['playback']
        if previous and playback['sequence'] == previous['sequence'] and playback != previous:
            fail(422, 'playback_conflict', 'La même séquence de lecture contient un autre état.')
        if not previous or playback['sequence'] > previous['sequence']:
            db.execute('''UPDATE lio_requests SET playback=%s,playback_event_id=%s
                WHERE source_instance_id=%s AND vision_session_id=%s AND request_id=%s''', (Jsonb(playback), event['id'], *key))
        save_event(db, assignment, event, 'assistance_playback', PLAYBACK_LABELS[playback['state']],
                   {'requested_at': payload['requested_at'], 'playback': playback}, key[2])


def project_one(db, assignment, event):
    kind, payload = event['type'], event['payload']
    at = instant(event['timestamp'])
    if not isinstance(payload, dict) or (payload.get('simulated') is not None and type(payload['simulated']) is not bool):
        fail(422, 'invalid_payload', 'Payload Vision invalide.')
    lio = kind.startswith('question.')
    association_at = instant(payload['requested_at']) if lio and payload.get('requested_at') else instant(payload['captured_at']) if payload.get('captured_at') else at
    if kind != 'session.state' and (association_at < assignment['valid_from'] or
        (assignment['valid_to'] and association_at >= assignment['valid_to'])):
        fail(422, 'outside_assignment', 'Événement hors de la période d’affectation.')
    if lio:
        project_lio(db, assignment, event)
    elif kind in KINDS:
        distance = payload.get('nearest_distance_m')
        if type(distance) not in (int, float) or not math.isfinite(distance) or distance < 0:
            distance = None
        detections = [d for d in payload.get('detections', []) if isinstance(d, dict)]
        nearest = next((d for d in detections if d.get('distance_m') == distance), None) if distance is not None else None
        source = nearest.get('distance_source') if nearest else None
        metadata = {k: payload[k] for k in ('provider','captured_at','mode','sound_id','expires_at') if k in payload}
        metadata['vision_type'] = kind
        save_event(db, assignment, event, KINDS[kind], str(payload.get('text') or kind)[:2000], metadata,
                   uuid(payload['request_id']) if payload.get('request_id') else None, distance, source)
    else:
        fail(422, 'unknown_type', 'Type Vision non pris en charge.')


def reconcile_journeys(db, sid):
    db.execute('''WITH matches AS (
        SELECT e.id, array_agg(j.id) FILTER (WHERE j.id IS NOT NULL) AS ids
        FROM activity_events e JOIN assignments a ON a.vision_session_id=e.vision_session_id AND a.source_instance_id=e.source_instance_id
        LEFT JOIN journey_sessions s ON s.vision_session_id=a.vision_session_id
        LEFT JOIN journeys j ON j.id=s.journey_id AND j.patient_id=a.patient_id AND j.device_id=a.device_id
          AND coalesce((e.payload->>'requested_at')::timestamptz,(e.payload->>'captured_at')::timestamptz,e.occurred_at)>=j.started_at
          AND (j.ended_at IS NULL OR coalesce((e.payload->>'requested_at')::timestamptz,(e.payload->>'captured_at')::timestamptz,e.occurred_at)<=j.ended_at)
        WHERE e.vision_session_id=%s GROUP BY e.id)
        UPDATE activity_events e SET journey_id=CASE WHEN cardinality(m.ids)=1 THEN m.ids[1] ELSE NULL END
        FROM matches m WHERE e.id=m.id''', (sid,))
    db.execute('''WITH coverage AS (
        SELECT s.journey_id,
          bool_and(coalesce(c.history_status='available' AND c.final_event_id IS NOT NULL AND c.last_event_id>=c.final_event_id,false)
            AND NOT EXISTS (SELECT 1 FROM quarantine q WHERE q.source_instance_id=a.source_instance_id AND q.vision_session_id=a.vision_session_id)) AS complete,
          bool_and(coalesce(c.audio_transition_history_complete,false)) AS audio_complete
        FROM journey_sessions s JOIN assignments a ON a.vision_session_id=s.vision_session_id
        LEFT JOIN checkpoints c ON c.source_instance_id=a.source_instance_id AND c.vision_session_id=a.vision_session_id
        WHERE s.journey_id IN (SELECT journey_id FROM journey_sessions WHERE vision_session_id=%s)
        GROUP BY s.journey_id HAVING bool_or(a.source_instance_id<>'demo-fixture'))
        UPDATE journeys j SET
          vision_complete=coalesce(v.complete,false) AND NOT EXISTS (SELECT 1 FROM activity_events e WHERE e.journey_id=j.id AND e.kind='alert_emitted' AND e.simulated IS NULL),
          requests_complete=coalesce(v.complete,false) AND v.audio_complete AND NOT EXISTS (SELECT 1 FROM activity_events e WHERE e.journey_id=j.id AND e.kind='assistance_requested' AND e.simulated IS NULL)
        FROM coverage v WHERE j.id=v.journey_id''', (sid,))


def project(db, assignment, events):
    source, sid = assignment['source_instance_id'], assignment['vision_session_id']
    previous = checkpoint(db, source, sid)
    last = previous['last_event_id']
    for event in events:
        if (not isinstance(event, dict) or type(event.get('id')) is not int or event['id'] < 1
            or str(event.get('session_id')) != str(sid) or not isinstance(event.get('type'), str)):
            fail(422, 'invalid_source', 'Événement Vision invalide ou provenant d’une autre session.')
        try:
            with db.transaction():
                project_one(db, assignment, event)
            db.execute('DELETE FROM quarantine WHERE source_instance_id=%s AND source_event_id=%s', (source, str(event['id'])))
        except (Problem, KeyError, TypeError, ValueError) as error:
            reason = error.code if isinstance(error, Problem) else 'invalid_payload'
            db.execute('''INSERT INTO quarantine VALUES(%s,%s,%s,%s,%s) ON CONFLICT(source_instance_id,source_event_id)
                DO UPDATE SET reason=excluded.reason''', (source, str(event['id']), sid, reason, Jsonb(event)))
        last = max(last, event['id'])
    db.execute('UPDATE checkpoints SET last_event_id=%s,updated_at=now() WHERE source_instance_id=%s AND vision_session_id=%s', (last, source, sid))
    reconcile_journeys(db, sid)
    return last


def replay_quarantine(db, assignment):
    pending = db.execute('''SELECT payload FROM quarantine WHERE source_instance_id=%s AND vision_session_id=%s
        ORDER BY source_event_id::bigint''', (assignment['source_instance_id'], assignment['vision_session_id'])).fetchall()
    if pending:
        project(db, assignment, [row['payload'] for row in pending])
    return len(pending)


def apply_watermark(db, assignment, value):
    value = verify_watermark(db, assignment, value)
    db.execute('''UPDATE checkpoints SET latest_event_id=%s,final_event_id=%s,audio_transition_history_complete=%s,
        history_status='available',watermark_at=now(),last_error=NULL WHERE source_instance_id=%s AND vision_session_id=%s''',
        (value['latest_event_id'], value['final_event_id'], value['audio_transition_history_complete'],
         assignment['source_instance_id'], assignment['vision_session_id']))
    reconcile_journeys(db, assignment['vision_session_id'])


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def sync_once():
    base = os.getenv('LOOKI_VISION_URL', '').rstrip('/')
    if not base:
        return 0
    source = os.environ['LOOKI_VISION_SOURCE_ID']
    token = Path(os.environ['LOOKI_VISION_TOKEN_FILE']).read_text().strip() if os.getenv('LOOKI_VISION_TOKEN_FILE') else os.environ['LOOKI_VISION_TOKEN']
    opener = urllib.request.build_opener(NoRedirect())
    def get(path):
        request = urllib.request.Request(base + path, headers={'Authorization': 'Bearer ' + token})
        with opener.open(request, timeout=5) as result:
            return json.load(result)
    with connect() as db:
        assignments = db.execute('''SELECT a.*,p.center_id FROM assignments a JOIN patients p ON p.id=a.patient_id
            WHERE source_instance_id=%s ORDER BY vision_session_id''', (source,)).fetchall()
    count = 0
    for assignment in assignments:
        sid = assignment['vision_session_id']
        try:
            with connect() as db:
                previous = checkpoint(db, source, sid)
                remote = get(f'/api/v1/sessions/{sid}')
                if remote.get('center_id') != assignment['center_id'] or str(remote.get('id')) != str(sid):
                    fail(422, 'source_scope_mismatch', 'Session ou centre Vision différent de l’affectation.')
                verify_watermark(db, assignment, get(f'/api/v1/sessions/{sid}/events/watermark'))
                events = get(f'/api/v1/sessions/{sid}/events?after={previous["last_event_id"]}&limit=500')
                if not isinstance(events, list):
                    fail(422, 'invalid_source', 'Le journal Vision doit retourner une liste.')
                project(db, assignment, events)
                replay_quarantine(db, assignment)
                apply_watermark(db, assignment, get(f'/api/v1/sessions/{sid}/events/watermark'))
                count += len(events)
        except (Problem, urllib.error.URLError, TimeoutError, ValueError) as error:
            code = error.code if isinstance(error, Problem) else 'event_history_purged' if isinstance(error, urllib.error.HTTPError) and error.code == 410 else 'vision_unavailable'
            with connect() as db:
                checkpoint(db, source, sid)
                state = 'purged' if code == 'event_history_purged' else 'source_mismatch' if code in ('source_identity_changed','source_cursor_regressed','source_scope_mismatch') else None
                db.execute('''UPDATE checkpoints SET last_error=%s,history_status=coalesce(%s,history_status)
                    WHERE source_instance_id=%s AND vision_session_id=%s''', (code, state, source, sid))
                reconcile_journeys(db, sid)
            logging.warning('Vision synchronization deferred: %s', code)
    return count


async def poll_vision(stop):
    if not os.getenv('LOOKI_VISION_URL'):
        return
    while not stop.is_set():
        try:
            await asyncio.to_thread(sync_once)
        except Exception as error:
            logging.warning('Vision synchronization unavailable: %s', type(error).__name__)
        try:
            await asyncio.wait_for(stop.wait(), timeout=15)
        except asyncio.TimeoutError:
            pass
