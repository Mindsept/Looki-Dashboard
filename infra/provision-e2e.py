"""Run through stdin in the backend of a disposable, isolated Compose project."""
import json
import os
from datetime import timedelta
from uuid import uuid4
from looki.auth import issue_token,new_principal
from looki.db import connect,now
from looki.seed import stable

if os.getenv('LOOKI_E2E_PROVISION')!='isolated':
    raise SystemExit('Use an isolated Compose project and LOOKI_E2E_PROVISION=isolated.')
with connect() as db:
    patient=stable('p063')
    if not db.execute("SELECT id FROM patients WHERE id=%s AND source_mode='simulated'",(patient,)).fetchone():
        raise SystemExit('The fictitious seed patient is required.')
    device=new_principal(db,'demo-centre','device','Verification GPS')
    session=uuid4()
    db.execute('INSERT INTO assignments VALUES(%s,%s,%s,%s,%s,%s)',
               (session,device,patient,'verification',now()-timedelta(days=1),None))
    result={'patientId':str(patient),'sessionId':str(session),'token':issue_token(db,device,timedelta(hours=1))}
print(json.dumps(result))
