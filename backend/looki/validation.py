import json
from datetime import datetime, timedelta, timezone
from uuid import UUID
from zoneinfo import ZoneInfo

from jsonschema import Draft202012Validator, FormatChecker
from .db import ROOT, plain

SPEC = json.loads((ROOT / 'contracts/dashboard.openapi.json').read_text(encoding='utf-8'))
PARIS = ZoneInfo('Europe/Paris')


class Problem(Exception):
    def __init__(self, status, code, detail):
        self.status, self.code, self.detail = status, code, detail


def fail(status, code, detail):
    raise Problem(status, code, detail)


def validate(schema, value):
    validator = Draft202012Validator({'$ref': f'#/components/schemas/{schema}', 'components': SPEC['components']}, format_checker=FormatChecker())
    errors = list(validator.iter_errors(plain(value)))
    if errors:
        error = errors[0]
        field = '.'.join(str(p) for p in error.absolute_path) or 'body'
        fail(422, 'validation_error', f'Champ invalide : {field}. Vérifiez le contrat {schema}.')
    return value


def uuid(value):
    try:
        return str(UUID(str(value)))
    except (ValueError, TypeError, AttributeError):
        fail(422, 'invalid_id', 'Identifiant UUID invalide.')


def instant(value):
    try:
        result = datetime.fromisoformat(str(value).replace('Z', '+00:00'))
        if result.tzinfo is None:
            raise ValueError()
        return result.astimezone(timezone.utc)
    except (ValueError, TypeError):
        fail(422, 'invalid_timestamp', 'Une date RFC3339 avec fuseau horaire est requise.')


def normalize(value):
    if isinstance(value, list):
        return [normalize(item) for item in value]
    if not isinstance(value, dict):
        return value
    return {key: plain(instant(item)) if key.endswith('_at') and item is not None else normalize(item)
            for key, item in value.items()}


def period(params, whole_days=False):
    if not params.get('from') or not params.get('to'):
        fail(400, 'period_required', 'Les bornes from et to sont obligatoires.')
    start, end = instant(params['from']), instant(params['to'])
    local_start, local_end = start.astimezone(PARIS), end.astimezone(PARIS)
    dates = (local_end.date() - local_start.date()).days + int(local_end.time().isoformat() != '00:00:00')
    if start >= end or dates > 31:
        fail(400, 'invalid_period', 'Période attendue : from < to, au plus 31 dates locales.')
    if whole_days and (local_start.time().isoformat() != '00:00:00' or local_end.time().isoformat() != '00:00:00'):
        fail(400, 'invalid_period', 'Le résumé attend des minuits Europe/Paris, fin exclusive.')
    return start, end


def validate_clinical(db, collection, patient_id, data):
    if collection == 'appointments':
        start = instant(data['scheduled_at'])
        end = instant(data['ended_at']) if data['ended_at'] else None
        if (end is not None and end < start) or (data['status'] == 'completed' and end is None):
            fail(422, 'invalid_appointment', 'Une séance terminée exige une fin postérieure au début.')
        if data['status'] == 'completed' and end > datetime.now(timezone.utc) + timedelta(minutes=5):
            fail(422, 'invalid_appointment', 'Une séance future ne peut pas être terminée.')
    if collection == 'observations':
        from psycopg import sql
        for field, table in [('appointment_id','appointments'),('goal_id','goals'),('journey_id','journeys')]:
            if data[field] is not None:
                row = db.execute(sql.SQL('SELECT id FROM {} WHERE id=%s AND patient_id=%s').format(sql.Identifier(table)), (data[field],patient_id)).fetchone()
                if not row:
                    fail(422, 'invalid_relation', f'{field} doit appartenir au même patient.')
        if instant(data['observed_at']) > datetime.now(timezone.utc) + timedelta(minutes=5):
            fail(422, 'invalid_observation', 'Une observation ne peut pas être datée dans le futur.')
