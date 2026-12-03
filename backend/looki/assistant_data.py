"""Read-only dashboard data available to the assistant."""
from datetime import datetime, time, timedelta
from unicodedata import normalize

from .queries import journeys_for
from .validation import PARIS

METRICS = {
    'journeys': ('Trajets', 'trajets', 'journeys'),
    'distance': ('Distance', 'km', 'journeys'),
    'duration': ('Durée active', 'min', 'journeys'),
    'requested_assistances': ('Demandes Lio', 'demandes', 'journeys'),
    'generated_answers': ('Réponses Lio générées observées', 'réponses', 'journeys'),
    'finished_playbacks': ('Lectures Lio terminées observées', 'lectures', 'journeys'),
    'emitted_alerts': ('Alertes automatiques', 'alertes', 'journeys'),
    'goals': ('Objectifs', 'objectifs', 'goals'),
    'active_goals': ('Objectifs en cours ou à travailler', 'objectifs', 'goals'),
    'achieved_goals': ('Objectifs atteints', 'objectifs', 'goals'),
    'appointments': ('Séances planifiées', 'séances', 'appointments'),
    'completed_appointments': ('Séances terminées', 'séances', 'appointments'),
    'observations': ('Observations', 'observations', 'observations'),
    'independent_activities': ('Activités réalisées sans aide humaine', 'activités', 'observations'),
    'patients': ('Dossiers suivis', 'dossiers', 'patients'),
}
SECTIONS = {
    'home': ('Tableau de bord', '/'),
    'patients': ('Liste des patients', '/patients'),
    'journeys': ('Carte et historique des trajets', '/patients'),
    'goals': ('Objectifs de rééducation', '/patients'),
    'appointments': ('Séances et rendez-vous', '/seances'),
    'observations': ('Autonomie et confiance', '/patients'),
}
CONTEXT = {'daily': 'Vie quotidienne', 'session': 'En séance', 'unknown': 'Contexte non renseigné'}


def folded(text):
    return ''.join(char for char in normalize('NFKD', text.casefold()) if not '\u0300' <= char <= '\u036f')


def read_journeys(db, ids, start, end, plan, demo):
    context = plan['context'] if plan['context'] != 'all' else None
    records = journeys_for(db, ids, start, end, context)
    if plan['route']:
        needle = folded(plan['route'])
        records = [row for row in records if needle in folded(row['route_name'] or '')]
    lio = {}
    if records and {'generated_answers', 'finished_playbacks'} & set(plan['metrics']):
        lio = {row['journey_id']: row for row in db.execute("""SELECT journey_id,
            count(DISTINCT (source_instance_id,vision_session_id,request_id))
                FILTER (WHERE kind='assistance_generation' AND payload->>'status'='completed') AS generated_answers,
            count(DISTINCT (source_instance_id,vision_session_id,request_id))
                FILTER (WHERE kind='assistance_playback' AND payload->'playback'->>'state'='finished') AS finished_playbacks
            FROM activity_events e JOIN journeys j ON j.id=e.journey_id
            WHERE journey_id=ANY(%s::uuid[]) AND request_id IS NOT NULL
            AND e.simulated IS NOT DISTINCT FROM (j.source_mode='simulated')
            AND kind IN ('assistance_generation','assistance_playback')
            GROUP BY journey_id""", ([row['id'] for row in records],)).fetchall()}
    for row in records:
        counts = lio.get(row['id'], {})
        yield {
            'id': row['id'], 'patient': row['patient_id'], 'date': row['started_at'], 'context': CONTEXT[row['context']],
            'route': row['route_name'] if demo else str(row['route_id'] or ''),
            'values': {'journeys': 1, 'distance': None if row['distance_meters'] is None else row['distance_meters'] / 1000,
                       'duration': None if row['active_duration_seconds'] is None else row['active_duration_seconds'] / 60,
                       'requested_assistances': row['requested_assistances'], 'emitted_alerts': row['emitted_alerts'],
                       'generated_answers': counts.get('generated_answers', 0),
                       'finished_playbacks': counts.get('finished_playbacks', 0)},
        }


def read_clinical(db, ids, start, end, reference, dataset, demo):
    if dataset == 'goals':
        rows = db.execute("""SELECT patient_id, status, CASE WHEN %s THEN title END AS title
            FROM goals WHERE patient_id=ANY(%s::uuid[]) ORDER BY priority, id""", (demo, ids)).fetchall()
        return [
            {'patient': row['patient_id'], 'values': {'goals': 1, 'active_goals': int(row['status'] != 'achieved'),
              'achieved_goals': int(row['status'] == 'achieved')},
             'detail': {'statut': row['status'], **({'objectif': row['title'][:140]} if row['title'] else {})}}
            for row in rows
        ]
    if dataset == 'appointments':
        rows = db.execute("""SELECT patient_id, scheduled_at, status, CASE WHEN %s THEN objective END AS objective
            FROM appointments WHERE patient_id=ANY(%s::uuid[]) AND scheduled_at >= %s AND scheduled_at < %s
            ORDER BY scheduled_at, id""", (demo, ids, start, end + timedelta(days=30))).fetchall()
        return [
            {'patient': row['patient_id'], 'date': row['scheduled_at'], 'in_period': row['scheduled_at'] < end,
             'values': {'appointments': int(row['status'] != 'cancelled'), 'completed_appointments': int(row['status'] == 'completed')},
             'detail': {'séance': row['scheduled_at'].astimezone(PARIS).isoformat(timespec='minutes'), 'statut': row['status'],
                        **({'objectif': row['objective'][:140]} if row['objective'] else {})}}
            for row in sorted(rows, key=lambda row: (row['scheduled_at'] < reference, abs(row['scheduled_at'] - reference)))
        ]
    if dataset == 'observations':
        rows = db.execute("""SELECT patient_id, observed_at, completed, human_help, difficulty, confidence,
            CASE WHEN %s THEN activity END AS activity FROM observations WHERE patient_id=ANY(%s::uuid[])
            AND observed_at >= %s AND observed_at < %s AND observed_at <= %s ORDER BY observed_at DESC, id""",
            (demo, ids, start, end, reference)).fetchall()
        return [
            {'patient': row['patient_id'], 'date': row['observed_at'], 'values': {'observations': 1,
             'independent_activities': None if row['completed'] is None or row['human_help'] == 'unknown'
             else int(row['completed'] and row['human_help'] == 'none')},
             'detail': {'date': row['observed_at'].astimezone(PARIS).date().isoformat(),
                        **{key: row[key] for key in ('completed', 'human_help', 'difficulty', 'confidence')},
                        **({'activité': row['activity'][:140]} if row['activity'] else {})}}
            for row in rows
        ]
    return [{'patient': pid, 'values': {'patients': 1}} for pid in ids]


def totals(rows, metrics):
    result = []
    for metric in metrics:
        values = [row['values'][metric] for row in rows]
        empty_measurement = not values and metric in ('distance', 'duration')
        result.append(None if empty_measurement or None in values else round(sum(values), 2))
    return result


def group_rows(rows, group, labels, start, end):
    buckets = {}
    if group == 'total':
        return {'Total': rows}
    if group == 'patient':
        buckets = {label: [] for label in labels.values()}
    if group in ('day', 'week'):
        date = start.date()
        while date < end.date():
            key = date if group == 'day' else date - timedelta(days=date.weekday())
            buckets.setdefault(key.isoformat(), [])
            date += timedelta(days=1)
    route_aliases = {}
    for row in rows:
        if group in ('day', 'week'):
            date = row['date'].astimezone(PARIS).date()
            label = (date if group == 'day' else date - timedelta(days=date.weekday())).isoformat()
        elif group == 'patient':
            label = labels[row['patient']]
        elif group == 'route':
            route = row['route']
            label = 'Parcours non renseigné' if not route else route
            if route and len(route) == 36 and route.count('-') == 4:
                label = route_aliases.setdefault(route, f'Parcours {len(route_aliases) + 1}')
        else:
            label = row['context']
        buckets.setdefault(label, []).append(row)
    if group == 'route':
        return dict(sorted(buckets.items(), key=lambda item: (-len(item[1]), item[0])))
    return buckets


def collect(db, patients, plan, reference, demo):
    dataset, metrics, group = plan['dataset'], plan['metrics'], plan['group']
    if dataset == 'home':
        return {'rows': [], 'details': [], 'totals': [], 'period': None, 'truncated': False}
    labels = {row['id']: row['alias'] for row in patients}
    today = reference.astimezone(PARIS).date()
    start = datetime.combine(today - timedelta(days=plan['days'] - 1), time.min, PARIS)
    end = datetime.combine(today + timedelta(days=1), time.min, PARIS)
    ids = list(labels)
    if dataset == 'journeys':
        rows = list(read_journeys(db, ids, start, end, plan, demo))
        details = []
        if demo and rows and plan['include_details']:
            events = db.execute("""SELECT j.patient_id, e.occurred_at, e.description
                FROM activity_events e JOIN journeys j ON j.id=e.journey_id
                WHERE e.journey_id=ANY(%s::uuid[]) AND e.kind='assistance_requested' AND e.simulated=true
                AND e.description IS NOT NULL ORDER BY e.occurred_at DESC, e.id LIMIT 18""",
                ([row['id'] for row in rows],)).fetchall()
            details = [{'dossier': labels[e['patient_id']], 'date': e['occurred_at'].astimezone(PARIS).isoformat(timespec='minutes'),
                        'demande Lio fictive': e['description'][:160]} for e in events]
    else:
        rows = read_clinical(db, ids, start, end, reference, dataset, demo and plan['include_details'])
        details = [{'dossier': labels[row['patient']], **row['detail']} for row in rows
                   if plan['include_details'] and 'detail' in row]
    in_period = [row for row in rows if row.get('in_period', True)]
    buckets = group_rows(in_period, group, labels, start, end)
    return {
        'rows': [{'label': label, 'values': totals(items, metrics)} for label, items in list(buckets.items())[:31]],
        'totals': totals(in_period, metrics), 'details': details[:18],
        'period': None if dataset in ('goals', 'patients') else {'from': start.date().isoformat(), 'to': today.isoformat()},
        'truncated': len(buckets) > 31 or len(details) > 18,
    }
