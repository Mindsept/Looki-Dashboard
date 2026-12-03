import io
import json

from looki import assistant
from looki.db import connect
from looki.seed import stable
from looki.validation import validate
from test_dashboard import clinical, client, isolated_database, tracking_setup

BASE = '/api/v1/dashboard/assistant'


def question(**overrides):
    return {'model': 'gpt-6.2-sol', 'question': 'Compare les trajets et les séances par semaine.',
            'patient_id': str(stable('p024')), **overrides}


def test_assistant_builds_chart_from_postgres_and_links_to_own_patient(client, monkeypatch):
    monkeypatch.setenv('OPENAI_API_KEY', 'provider-fixture')
    calls = []

    def provider(model, name, instructions, schema, payload):
        calls.append((model, name, payload))
        if name == 'looki_plan':
            return {'dataset': 'journeys', 'subject': 'Dossier 1', 'days': 30,
                    'metrics': ['journeys', 'requested_assistances', 'finished_playbacks', 'completed_appointments'],
                    'group': 'week', 'chart': 'bar', 'context': 'all', 'route': '', 'include_details': False}
        assert payload['data']['rows']
        assert all(len(row['values']) == 4 for row in payload['data']['rows'])
        return {'answer': 'Voici les trajets et les séances terminées par semaine.'}

    monkeypatch.setattr(assistant, 'openai_json', provider)
    config = validate('AssistantConfig', client.get(BASE + '/config').json())
    assert config['available'] and config['default_model'] == 'gpt-6.2-sol'
    assert {model['id'] for model in config['models']} == {'gpt-6.2-sol', 'gpt-6-luna'}
    result = client.post(BASE + '/ask', json=question(model='gpt-6-luna'), headers={'X-Looki-CSRF': '1'})
    assert result.status_code == 200, result.text
    data = validate('AssistantAnswer', result.json())
    assert data['model'] == 'gpt-6-luna' and data['chart']['kind'] == 'bar'
    dossier = f'/patients/{stable("p024")}'
    assert {link['path'] for link in data['sources']} == {dossier, dossier + '#journey-map-title', '/seances'}
    assert {row['label'] for row in calls[0][2]['catalog']['patients']} == {'Patient 024'}
    assert all(call[0] == 'gpt-6-luna' for call in calls)
    assert str(stable('p024')) not in json.dumps(calls)
    assert data['facts'][0]['value'] == sum(row['values'][0] for row in data['chart']['rows'])
    with connect() as db:
        num = db.execute("""SELECT count(DISTINCT (e.source_instance_id, e.vision_session_id, e.request_id)) AS n
            FROM activity_events e JOIN journeys j ON j.id=e.journey_id
            WHERE j.patient_id=%s AND e.kind='assistance_playback' AND e.payload->'playback'->>'state'='finished'
            AND j.started_at >= (%s::date::timestamp AT TIME ZONE 'Europe/Paris')""",
            (stable('p024'), data['chart']['period']['from'])).fetchone()['n']
    assert data['facts'][2]['value'] == num > 0


def test_assistant_checks_credentials_and_patient_scope_before_calling_provider(client, clinical, tracking_setup, monkeypatch):
    monkeypatch.delenv('OPENAI_API_KEY', raising=False)
    assert not client.get(BASE + '/config').json()['available']
    demo_headers = {'X-Looki-CSRF': '1'}
    assert client.post(BASE + '/ask', json=question(), headers=demo_headers).status_code == 503
    monkeypatch.setenv('OPENAI_API_KEY', 'provider-fixture')
    assert client.post(BASE + '/ask', json=question(model='arbitrary-model'), headers=demo_headers).status_code == 422
    assert client.get(BASE + '/config', headers=tracking_setup['headers']).status_code == 403
    assert not client.get(BASE + '/config', headers=clinical[1]).json()['available']
    monkeypatch.setenv('LOOKI_ASSISTANT_ALLOW_REAL_DATA', 'true')

    def unexpected(*args):
        raise AssertionError('The provider must not receive an unauthorized chart request.')

    monkeypatch.setattr(assistant, 'openai_json', unexpected)
    assert client.post(BASE + '/ask', json=question(), headers=clinical[1]).status_code == 404


def test_responses_adapter_uses_strict_schema_and_disables_response_storage(monkeypatch):
    monkeypatch.setenv('OPENAI_API_KEY', 'provider-fixture')

    class OpenAI:
        def open(self, request, timeout):
            payload = json.loads(request.data)
            assert request.full_url == 'https://api.openai.com/v1/responses'
            assert request.headers['Authorization'] == 'Bearer provider-fixture'
            assert payload['model'] == 'gpt-6.2-sol'
            assert payload['store'] is False
            assert payload['text']['format']['strict'] is True
            assert json.loads(payload['input']) == {'facts': []}
            result = {'status': 'completed', 'output': [
                {'type': 'reasoning'},
                {'type': 'message', 'content': [{'type': 'output_text', 'text': '{"answer":"Voici les données."}'}]},
            ]}
            return io.BytesIO(json.dumps(result).encode())

    monkeypatch.setattr(assistant, 'build_opener', lambda *args: OpenAI())
    data = assistant.openai_json('gpt-6.2-sol', 'looki_answer', 'Instructions', assistant.ANSWER_SCHEMA, {'facts': []})
    assert data == {'answer': 'Voici les données.'}
