"""Operator-maintained centre descriptions; no patient or session information."""
import json
import math
import re

from jsonschema import Draft202012Validator, FormatChecker
from psycopg.types.json import Jsonb

from .db import ROOT
from .validation import fail, instant

SCHEMA = json.loads((ROOT / 'contracts/vision/center-context.schema.json').read_text(encoding='utf-8'))
VALIDATOR = Draft202012Validator(SCHEMA, format_checker=FormatChecker())


def validate_context(document):
    if list(VALIDATOR.iter_errors(document)):
        fail(422, 'invalid_center_context', 'Le contexte doit respecter le schéma centres version 1.0.')
    if document['schema_version'] != '1.0' or not re.fullmatch(r'[A-Za-z0-9_-]{1,100}', document['center_id']):
        fail(422, 'invalid_center_context', 'Version 1.0 et identifiant de centre valide requis.')
    instant(document['updated_at'])
    places = {p['id'] for p in document['places']}
    nodes = {n['id'] for n in document['graph']['nodes']}
    if len(places) != len(document['places']) or len(nodes) != len(document['graph']['nodes']):
        fail(422, 'invalid_center_graph', 'Les identifiants de lieux et de nœuds doivent être uniques.')
    if any(n['place_id'] not in places for n in document['graph']['nodes']) or any(
        e['from'] not in nodes or e['to'] not in nodes or not math.isfinite(e['distance_m'])
        for e in document['graph']['edges']
    ):
        fail(422, 'invalid_center_graph', 'Les références du graphe et les distances doivent être valides.')
    # Keep only the public contract fields, even if a source includes extra metadata.
    return {key: document[key] for key in ('schema_version','center_id','name','updated_at')} | {
        'places': [{key: p.get(key, '') for key in ('id','name','description')} for p in document['places']],
        'graph': {
            'nodes': [{'id': n['id'], 'place_id': n['place_id']} for n in document['graph']['nodes']],
            'edges': [{key: e[key] for key in ('from','to','distance_m')} | {'accessible': e.get('accessible', True)}
                      for e in document['graph']['edges']],
        },
    }


def import_context(db, document):
    document = validate_context(document)
    db.execute('''INSERT INTO center_contexts(center_id,document) VALUES(%s,%s)
        ON CONFLICT(center_id) DO UPDATE SET document=excluded.document,imported_at=now()''',
        (document['center_id'], Jsonb(document)))
    return document['center_id']


def read_context(db, actor, center_id):
    if actor['role'] != 'centres_service':
        fail(403, 'center_service_required', 'Un jeton serveur dédié au contexte du centre est requis.')
    if actor['center_id'] != center_id:
        fail(404, 'center_not_found', 'Centre introuvable.')
    row = db.execute('SELECT document FROM center_contexts WHERE center_id=%s', (center_id,)).fetchone()
    if not row:
        fail(404, 'center_not_found', 'Centre introuvable.')
    return row['document']
