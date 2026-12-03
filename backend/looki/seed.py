import json
import os
import secrets
from datetime import timedelta
from pathlib import Path
from uuid import NAMESPACE_URL, uuid5

from psycopg.types.json import Jsonb
from .auth import demo_enabled
from .db import ROOT, connect, now, plain, set_setting, setting
from .demo_journeys import seed_demo_journeys
from .validation import instant


def stable(value):
    return uuid5(NAMESPACE_URL, f'https://looki.local/demo/{value}')


def enrich_demo(db):
    if setting(db, 'demo_journeys_seeded_v1'):
        return
    patients = db.execute("""SELECT p.id FROM patients p JOIN patient_grants g ON g.patient_id=p.id
        WHERE g.principal_id=%s AND p.center_id='demo-centre' AND p.source_mode='simulated' ORDER BY p.label,p.id""",
        (stable('professional'),)).fetchall()
    if patients:
        seed_demo_journeys(db, [row['id'] for row in patients], instant(setting(db, 'demo_reference_date')))
        set_setting(db, 'demo_journeys_seeded_v1', True)


def initialize():
    with connect() as db:
        db.execute('SELECT pg_advisory_xact_lock(476982)')
        if not setting(db, 'cursor_secret'):
            set_setting(db, 'cursor_secret', secrets.token_hex(32))
        if demo_enabled() and not db.execute("SELECT 1 FROM center_contexts WHERE center_id='demo-centre'").fetchone():
            from .centres import import_context
            import_context(db, json.loads((ROOT / 'contracts/vision/center-context.example.json').read_text(encoding='utf-8')))
        if not demo_enabled():
            return
        if setting(db, 'demo_seeded'):
            enrich_demo(db)
            return
        # Import the old named volume read-only when available. Never reset an existing database.
        if db.execute('SELECT id FROM patients LIMIT 1').fetchone():
            return
        legacy = Path(os.getenv('LOOKI_LEGACY_DB', '/legacy/looki.sqlite3'))
        if legacy.is_file():
            import sqlite3
            from legacy_sqlite import read_snapshot
            with sqlite3.connect(f'file:{legacy}?mode=ro', uri=True) as old:
                old.row_factory = sqlite3.Row
                seed = read_snapshot(old)
            offset = timedelta(0)
        else:
            seed = json.loads((ROOT / 'seed.json').read_text(encoding='utf-8'))
            # Shift only the initial fixture. Subsequent starts never alter user data or dates.
            offset = now() - instant(seed['referenceDate'])
        date = lambda value: instant(value) + offset
        author, device = stable('professional'), stable('device')
        for identifier, role in [(author,'clinician'),(device,'device')]:
            db.execute('INSERT INTO principals(id,center_id,role,name) VALUES(%s,%s,%s,%s)',
                       (identifier,'demo-centre',role,'Équipe de démonstration' if role=='clinician' else 'Dispositif fictif'))
        for p in seed['patients']:
            pid = stable(p['id'])
            db.execute('INSERT INTO patients(id,center_id,label,review_status,review_reason,source_mode) VALUES(%s,%s,%s,%s,%s,%s)',
                       (pid,'demo-centre',p['label'],p['status'],p.get('reviewAction'),'simulated'))
            db.execute('INSERT INTO patient_grants VALUES(%s,%s)', (author,pid))
            for index,g in enumerate(p['goals']):
                db.execute('INSERT INTO goals(id,patient_id,title,status,priority,note,author_id) VALUES(%s,%s,%s,%s,%s,%s,%s)',
                           (stable(g['id']),pid,g['title'],g['status'],index,g['observation'],author))
        for j in seed['journeys']:
            jid, pid, rid, sid = stable(j['id']), stable(j['patientId']), stable(j['routeId']), stable('vision-'+j['id'])
            start = date(j['date'])
            end = start + timedelta(minutes=j['durationMinutes'])
            db.execute('INSERT INTO routes(id,patient_id,name) VALUES(%s,%s,%s) ON CONFLICT DO NOTHING', (rid,pid,j['routeName']))
            db.execute('INSERT INTO assignments VALUES(%s,%s,%s,%s,%s,%s)', (sid,device,pid,'demo-fixture',start,end+timedelta(seconds=1)))
            db.execute('''INSERT INTO journeys(id,patient_id,device_id,started_at,ended_at,context,route_id,environment,
                active_duration_seconds,distance_meters,distance_method,source_mode,vision_complete,requests_complete)
                VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,'gps','simulated',true,true)''',
                (jid,pid,device,start,end,j['context'],rid,j['environment'],j['durationMinutes']*60,j['distanceKm']*1000))
            db.execute('INSERT INTO journey_sessions VALUES(%s,%s)', (jid,sid))
            # Explicit synthetic events explain the seeded counts; no invented GPS coordinates.
            for kind, count in [('alert_emitted',j['automaticAssistances']),('assistance_requested',j['requestedAssistances'])]:
                for i in range(count):
                    label = f"{j['id']}:{kind}:{i}"
                    template = j['events'][i % len(j['events'])] if j['events'] else None
                    description = template['description'] if template and kind=='alert_emitted' else 'Demande volontaire fictive'
                    db.execute('''INSERT INTO activity_events(id,journey_id,kind,occurred_at,source_instance_id,source_event_id,
                        vision_session_id,request_id,simulated,description,payload) VALUES(%s,%s,%s,%s,%s,%s,%s,%s,true,%s,%s)''',
                        (stable(label),jid,kind,start+timedelta(seconds=min(i*30,j['durationMinutes']*60)), 'demo-fixture',label,
                         sid,stable('request:'+label) if kind=='assistance_requested' else None,description,Jsonb({'category':template['category'] if template else 'other'})))
        for a in seed['sessions']:
            start = date(a['date'])
            db.execute('''INSERT INTO appointments(id,patient_id,scheduled_at,ended_at,status,objective,note,author_id)
                VALUES(%s,%s,%s,%s,%s,%s,%s,%s)''', (stable(a['id']),stable(a['patientId']),start,
                start+timedelta(hours=1) if a['status']=='completed' else None,a['status'],a['objective'],a['observation'],author))
        for o in seed['functionalObservations']:
            db.execute('''INSERT INTO observations(id,patient_id,appointment_id,observed_at,activity,completed,human_help,difficulty,
                confidence,patient_feedback,clinician_note,author_id) VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)''',
                (stable(o['id']),stable(o['patientId']),stable(o['sessionId']),date(o['date']),o['activity'],o['completed'],
                 o['humanHelp'],o['difficulty'],o['confidence'],o['patientFeedback'],o['clinicianNote'],author))
        set_setting(db,'demo_seeded',True)
        set_setting(db,'demo_reference_date',plain(date(seed['referenceDate'])))
        enrich_demo(db)
