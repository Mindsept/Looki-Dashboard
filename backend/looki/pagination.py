import hashlib
import hmac
from datetime import timedelta
from uuid import uuid4
from psycopg.types.json import Jsonb
from .db import digest, now, plain, setting
from .validation import fail, uuid


def paginate(db, actor, path, params, loader):
    try:
        limit = int(params.get('limit','50'))
    except ValueError:
        fail(400,'invalid_limit','limit doit être un entier entre 1 et 200.')
    if not 1 <= limit <= 200:
        fail(400,'invalid_limit','limit doit être compris entre 1 et 200.')
    filters = digest({'path':path, 'params':{k:v for k,v in params.items() if k!='cursor'},
                      'grants':actor['grants'], 'center':actor['center_id'], 'role':actor['role']})
    secret = setting(db,'cursor_secret').encode()
    sign = lambda text: hmac.new(secret,text.encode(),hashlib.sha256).hexdigest()
    if cursor := params.get('cursor'):
        try:
            sid, index, signature = cursor.split('.')
            if not hmac.compare_digest(sign(f'{sid}.{index}'), signature):
                raise ValueError()
            index = int(index)
            if index < 0:
                raise ValueError()
            uuid(sid)
        except (ValueError, AttributeError):
            fail(400,'invalid_cursor','Curseur invalide.')
        snapshot = db.execute('SELECT * FROM read_snapshots WHERE id=%s AND principal_id=%s', (sid,actor['id'])).fetchone()
        if not snapshot or snapshot['expires_at'] <= now():
            fail(400,'cursor_expired','La lecture a expiré. Recommencez à la première page.')
        if snapshot['filter_hash'] != filters:
            fail(400,'cursor_filters','Le curseur ne correspond pas aux filtres ou aux autorisations.')
        items = snapshot['items']
    else:
        sid, index, items = str(uuid4()), 0, plain(loader())
        db.execute('DELETE FROM read_snapshots WHERE expires_at<now()')
        if len(items) > limit:
            db.execute('INSERT INTO read_snapshots VALUES(%s,%s,%s,%s,%s)',
                       (sid,actor['id'],filters,Jsonb(items),now()+timedelta(minutes=15)))
    more = index+limit < len(items)
    token = f'{sid}.{index+limit}'
    return {'data':items[index:index+limit], 'page':{'has_more':more,'next_cursor':f'{token}.{sign(token)}' if more else None}}
