import hashlib
import json
import os
from datetime import datetime, timezone
from pathlib import Path
from uuid import UUID

import psycopg
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

ROOT = Path(__file__).resolve().parent.parent


def now():
    return datetime.now(timezone.utc)


def encode(value):
    if isinstance(value, datetime):
        return value.astimezone(timezone.utc).isoformat().replace('+00:00', 'Z')
    if isinstance(value, UUID):
        return str(value)
    raise TypeError(type(value).__name__)


def plain(value):
    return json.loads(json.dumps(value, default=encode, allow_nan=False))


def digest(value):
    return hashlib.sha256(json.dumps(plain(value), sort_keys=True, separators=(',', ':'), allow_nan=False).encode()).hexdigest()


def connect():
    if url := os.getenv('DATABASE_URL'):
        db = psycopg.connect(url, row_factory=dict_row)
    else:
        password = Path(os.environ['POSTGRES_PASSWORD_FILE']).read_text().strip()
        db = psycopg.connect(host=os.getenv('PGHOST', 'db'), port=os.getenv('PGPORT', '5432'),
                             dbname=os.getenv('PGDATABASE', 'looki'), user=os.getenv('PGUSER', 'looki'),
                             password=password, row_factory=dict_row)
    db.execute('SET search_path TO dashboard, public')
    db.execute("SET TIME ZONE 'UTC'")
    db.execute("SET statement_timeout = '15s'")
    return db


def migrate():
    with connect() as db:
        db.execute('SELECT pg_advisory_xact_lock(476981)')
        db.execute('CREATE SCHEMA IF NOT EXISTS dashboard')
        db.execute('CREATE TABLE IF NOT EXISTS dashboard.schema_migrations (name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())')
        for file in sorted((ROOT / 'migrations').glob('*.sql')):
            checksum = hashlib.sha256(file.read_bytes()).hexdigest()
            previous = db.execute('SELECT checksum FROM dashboard.schema_migrations WHERE name=%s', (file.name,)).fetchone()
            if previous:
                if previous['checksum'] != checksum:
                    raise RuntimeError(f'Migration déjà appliquée modifiée : {file.name}')
                continue
            db.execute(file.read_text(encoding='utf-8'))
            db.execute('INSERT INTO dashboard.schema_migrations(name,checksum) VALUES(%s,%s)', (file.name, checksum))


def setting(db, key, default=None):
    row = db.execute('SELECT value FROM settings WHERE key=%s', (key,)).fetchone()
    return row['value'] if row else default


def set_setting(db, key, value):
    db.execute('INSERT INTO settings VALUES(%s,%s) ON CONFLICT(key) DO UPDATE SET value=excluded.value', (key, Jsonb(value)))
