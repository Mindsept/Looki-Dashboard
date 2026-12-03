from .db import now, plain
from .validation import PARIS

PATIENT_FIELDS = 'id,center_id,label,review_status,review_reason'
POINT_FIELDS = 'id,recorded_at,sequence,segment_id,latitude,longitude,accuracy_meters'
EVENT_FIELDS = "id,kind,occurred_at,received_at,source_instance_id,source_event_id,vision_session_id,request_id,simulated,description,distance_meters,distance_source,payload->>'status' AS generation_status,payload->'playback' AS playback"


def journeys(db, patient_id, start, end, context=None):
    return journeys_for(db, [patient_id], start, end, context)


def journeys_for(db, patient_ids, start, end, context=None):
    records = db.execute('''SELECT j.*,r.name AS route_name,
        ARRAY(SELECT coalesce(c.history_status,'unknown') FROM journey_sessions s JOIN assignments a ON a.vision_session_id=s.vision_session_id
            LEFT JOIN checkpoints c ON c.source_instance_id=a.source_instance_id AND c.vision_session_id=a.vision_session_id WHERE s.journey_id=j.id) AS vision_states,
        (SELECT count(*) FROM points p WHERE p.journey_id=j.id) AS point_count,
        events.*
      FROM journeys j LEFT JOIN routes r ON r.id=j.route_id
      CROSS JOIN LATERAL (
        SELECT count(*) AS event_count,
          count(*) FILTER (WHERE e.kind='alert_emitted') AS alert_event_count,
          count(*) FILTER (WHERE e.kind='assistance_requested' AND e.simulated IS NOT DISTINCT FROM (j.source_mode='simulated')) AS requests,
          count(*) FILTER (WHERE e.kind='alert_emitted' AND e.simulated IS NOT DISTINCT FROM (j.source_mode='simulated')) AS alerts,
          count(DISTINCT (e.vision_session_id,e.payload->>'source_event_id'))
            FILTER (WHERE e.kind='alert_playback' AND e.payload->>'state'='completed') AS played
        FROM activity_events e WHERE e.journey_id=j.id
      ) events
      WHERE j.patient_id=ANY(%s::uuid[]) AND j.started_at>=%s AND j.started_at<%s AND j.started_at<=now()
        AND (%s::text IS NULL OR j.context=%s) ORDER BY j.started_at DESC,j.id DESC''', (patient_ids,start,end,context,context)).fetchall()
    result = []
    for j in records:
        complete = j['ended_at'] is not None and j['last_point_sequence'] is not None and j['point_count']==j['last_point_sequence']
        sync = 'complete' if complete and j['vision_complete'] and j['requests_complete'] else 'partial'
        if j['last_point_sequence'] is None and j['point_count']==0:
            sync = 'unknown'
        result.append({
            **{key:j[key] for key in ('id','patient_id','started_at','ended_at','context','route_id','route_name','environment',
                'active_duration_seconds','distance_meters','distance_method','source_mode','event_count','alert_event_count')},
            'sync_status':sync,
            'vision_status': 'purged' if 'purged' in j['vision_states'] else 'source_mismatch' if 'source_mismatch' in j['vision_states'] else
                'complete' if j['vision_complete'] and j['requests_complete'] else 'unknown' if not j['vision_states'] or 'unknown' in j['vision_states'] else 'collecting',
            'requested_assistances': j['requests'] if j['requests_complete'] else None,
            'emitted_alerts':j['alerts'] if j['vision_complete'] else None,
            'played_alerts':j['played'] if j['played'] else None,
        })
    return result


def summary(db, patient_id, start, end, context=None):
    items = journeys(db,patient_id,start,end,context)
    daily = [j for j in items if j['context']=='daily']
    active = len({j['started_at'].astimezone(PARIS).date() for j in daily})
    days = (end.astimezone(PARIS).date()-start.astimezone(PARIS).date()).days
    def known_sum(key):
        values = [j[key] for j in items if j[key] is not None]
        return sum(values) if values and len(values)==len(items) else None
    incomplete = sum(j['sync_status']!='complete' for j in items)
    answers = db.execute('''SELECT count(*) AS n FROM activity_events e JOIN journeys j ON j.id=e.journey_id
        WHERE j.patient_id=%s AND j.started_at>=%s AND j.started_at<%s AND j.started_at<=now()
        AND (%s::text IS NULL OR j.context=%s) AND e.kind='answer_persisted'
        AND e.simulated IS NOT DISTINCT FROM (j.source_mode='simulated')''', (patient_id,start,end,context,context)).fetchone()['n']
    goals = db.execute("SELECT count(*) AS n FROM goals WHERE patient_id=%s AND status<>'achieved'", (patient_id,)).fetchone()['n']
    return plain({'patient_id':patient_id,'from':start,'to':end,'timezone':'Europe/Paris','as_of':now(),
        'coverage_status':'unknown' if not items else 'partial' if incomplete else 'complete',
        'included_journeys':len(items),'incomplete_journeys':incomplete,
        'daily_journeys':len(daily),'active_days':active,'weekly_active_days':active*7/days,
        'active_duration_seconds':known_sum('active_duration_seconds'),'distance_meters':known_sum('distance_meters'),
        'journeys_with_duration':sum(j['active_duration_seconds'] is not None for j in items),
        'journeys_with_distance':sum(j['distance_meters'] is not None for j in items),
        'requested_assistances':known_sum('requested_assistances'),'emitted_alerts':known_sum('emitted_alerts'),
        'answer_persisted_count':answers if answers else None,'ongoing_goals':goals})
