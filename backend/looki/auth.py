import hashlib
import logging
import os
import secrets
from datetime import timedelta
from uuid import uuid4

from .db import now
from .validation import fail


def demo_enabled():
    return os.getenv('LOOKI_DEMO_MODE', 'false').lower() == 'true'


def token_hash(token):
    return hashlib.sha256(token.encode()).hexdigest()


def issue_token(db, principal_id, lifetime=None):
    token = secrets.token_urlsafe(40)
    expires = now() + lifetime if lifetime else None
    db.execute('INSERT INTO credentials(token_hash,principal_id,expires_at) VALUES(%s,%s,%s)',
               (token_hash(token), principal_id, expires))
    return token


def identity(db, request):
    header = request.headers.get('authorization', '')
    token = header.removeprefix('Bearer ') if header.startswith('Bearer ') else request.cookies.get('looki_session', '')
    row = db.execute('''SELECT p.* FROM credentials c JOIN principals p ON p.id=c.principal_id
      WHERE c.token_hash=%s AND (c.expires_at IS NULL OR c.expires_at>now()) AND p.enabled''', (token_hash(token),)).fetchone()
    if not row or (row['center_id']=='demo-centre' and not demo_enabled()):
        logging.info('Authentication rejected')
        fail(401, 'authentication_required', 'Connexion requise pour accéder au suivi.')
    if row['role'] == 'centres_service' and (
        not header.startswith('Bearer ') or request.method != 'GET'
        or not request.url.path.startswith('/api/v1/centres/')
    ):
        fail(403, 'service_scope', 'Ce jeton donne uniquement accès au contexte de son centre.')
    if row['role'] != 'device':
        row['grants'] = [str(r['patient_id']) for r in db.execute('''SELECT g.patient_id FROM patient_grants g
            JOIN patients p ON p.id=g.patient_id WHERE g.principal_id=%s AND p.center_id=%s ORDER BY g.patient_id''',
            (row['id'],row['center_id']))]
    else:
        row['grants'] = []
    if request.method not in ('GET','HEAD','OPTIONS') and not header.startswith('Bearer '):
        check_browser_write(request)
    return row


def check_browser_write(request):
    if request.headers.get('x-looki-csrf') != '1':
        fail(403, 'csrf_required', 'En-tête de protection de la requête absent.')
    origin = request.headers.get('origin')
    allowed = os.getenv('LOOKI_ALLOWED_ORIGINS', 'http://localhost:8080,http://127.0.0.1:8080,http://localhost:5173,http://127.0.0.1:5173').split(',')
    if origin and origin not in allowed:
        fail(403, 'origin_forbidden', 'Origine de la requête non autorisée.')


def patient(db, actor, patient_id, write=False):
    row = db.execute('''SELECT p.* FROM patients p JOIN patient_grants g ON g.patient_id=p.id
      WHERE p.id=%s AND p.center_id=%s AND g.principal_id=%s''', (patient_id,actor['center_id'],actor['id'])).fetchone()
    if not row:
        fail(404, 'not_found', 'Dossier introuvable.')
    if write and actor['role'] != 'clinician':
        fail(403, 'write_forbidden', 'Cette identité ne peut pas modifier le suivi clinique.')
    return row


def new_principal(db, center_id, role, name):
    identifier = uuid4()
    db.execute('INSERT INTO principals(id,center_id,role,name) VALUES(%s,%s,%s,%s)', (identifier,center_id,role,name))
    return identifier
