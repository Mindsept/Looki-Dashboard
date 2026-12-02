"""Trusted local provisioning, never exposed as an unauthenticated HTTP route."""
import argparse
import json
from pathlib import Path
from uuid import uuid4
from .auth import issue_token, new_principal
from .db import connect, plain
from .validation import fail, instant, uuid


def main():
    parser=argparse.ArgumentParser(description='Provisionnement local LOOKi')
    sub=parser.add_subparsers(dest='command',required=True)
    principal=sub.add_parser('principal')
    principal.add_argument('--center',required=True)
    principal.add_argument('--role',choices=['clinician','reader','device','centres_service'],required=True)
    principal.add_argument('--name',required=True)
    patient=sub.add_parser('patient')
    patient.add_argument('--professional',required=True)
    patient.add_argument('--label',required=True)
    patient.add_argument('--simulated',action='store_true')
    grant=sub.add_parser('grant')
    grant.add_argument('--professional',required=True)
    grant.add_argument('--patient',required=True)
    route=sub.add_parser('route')
    route.add_argument('--patient',required=True)
    route.add_argument('--name',required=True)
    assign=sub.add_parser('assign')
    assign.add_argument('--device',required=True)
    assign.add_argument('--patient',required=True)
    assign.add_argument('--session',required=True)
    assign.add_argument('--source',required=True)
    assign.add_argument('--from',dest='start',required=True)
    assign.add_argument('--to',dest='end')
    sub.add_parser('sync-vision')
    center=sub.add_parser('centre-import')
    center.add_argument('--file',required=True)
    source=sub.add_parser('vision-source')
    source.add_argument('--source',required=True)
    source.add_argument('--instance',required=True)
    for name in ('replay-vision','vision-status'):
        command=sub.add_parser(name)
        command.add_argument('--source',required=True)
    args=parser.parse_args()
    if args.command=='sync-vision':
        from .projection import sync_once
        print(json.dumps({'processed':sync_once()}))
        return
    with connect() as db:
        if args.command=='centre-import':
            from .centres import import_context
            result={'center_id':import_context(db,json.loads(Path(args.file).read_text(encoding='utf-8-sig')))}
        elif args.command=='vision-source':
            from .projection import bind_source
            bind_source(db,args.source,args.instance)
            result={'source':args.source,'journal_instance_id':uuid(args.instance)}
        elif args.command in ('replay-vision','vision-status'):
            if args.command=='replay-vision':
                from .projection import replay_quarantine
                for assignment in db.execute('SELECT * FROM assignments WHERE source_instance_id=%s ORDER BY vision_session_id',(args.source,)).fetchall():
                    replay_quarantine(db,assignment)
            result={'sessions':db.execute('''SELECT c.*, (SELECT count(*) FROM quarantine q WHERE q.source_instance_id=c.source_instance_id
                AND q.vision_session_id=c.vision_session_id) AS quarantined_events FROM checkpoints c
                WHERE source_instance_id=%s ORDER BY vision_session_id''',(args.source,)).fetchall()}
        elif args.command=='principal':
            identifier=new_principal(db,args.center,args.role,args.name)
            result={'id':identifier,'token':issue_token(db,identifier)}
        elif args.command in ('patient','grant'):
            professional=db.execute("SELECT * FROM principals WHERE id=%s AND role IN ('clinician','reader')",(uuid(args.professional),)).fetchone()
            if not professional:
                fail(422,'invalid_professional','Professionnel introuvable.')
            if args.command=='patient':
                identifier=uuid4()
                db.execute("INSERT INTO patients(id,center_id,label,review_status,source_mode) VALUES(%s,%s,%s,'active',%s)",
                           (identifier,professional['center_id'],args.label,'simulated' if args.simulated else 'real'))
            else:
                identifier=uuid(args.patient)
                if not db.execute('SELECT id FROM patients WHERE id=%s AND center_id=%s',(identifier,professional['center_id'])).fetchone():
                    fail(422,'invalid_patient','Patient du même centre requis.')
            db.execute('INSERT INTO patient_grants VALUES(%s,%s) ON CONFLICT DO NOTHING',(professional['id'],identifier))
            result={'patient_id':identifier}
        elif args.command=='route':
            identifier=uuid4()
            db.execute('INSERT INTO routes(id,patient_id,name) VALUES(%s,%s,%s)',(identifier,uuid(args.patient),args.name))
            result={'route_id':identifier}
        else:
            device=db.execute("SELECT * FROM principals WHERE id=%s AND role='device' FOR UPDATE",(uuid(args.device),)).fetchone()
            if not device or not db.execute('SELECT id FROM patients WHERE id=%s AND center_id=%s',(uuid(args.patient),device['center_id'])).fetchone():
                fail(422,'invalid_assignment','Patient et dispositif du même centre requis.')
            start,end=instant(args.start),instant(args.end) if args.end else None
            if end and end<=start:
                fail(422,'invalid_interval','Fin exclusive postérieure au début attendue.')
            overlap=db.execute('''SELECT 1 FROM assignments WHERE device_id=%s AND patient_id<>%s
                AND tstzrange(valid_from,valid_to,'[)') && tstzrange(%s,%s,'[)')''',(device['id'],args.patient,start,end)).fetchone()
            if overlap:
                fail(409,'assignment_overlap','Ce dispositif est déjà affecté à un autre patient sur cet intervalle.')
            db.execute('INSERT INTO assignments VALUES(%s,%s,%s,%s,%s,%s)',(uuid(args.session),device['id'],args.patient,args.source,start,end))
            result={'vision_session_id':args.session,'patient_id':args.patient}
    print(json.dumps(plain(result),ensure_ascii=False))


if __name__=='__main__':
    main()
