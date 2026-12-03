"""Generate a dense, deterministic month of synthetic trips for the demo."""

from dataclasses import dataclass
from datetime import datetime, time, timedelta
from itertools import count
from math import cos, hypot, radians
from random import Random
from uuid import UUID, uuid5

from psycopg.types.json import Jsonb

from .validation import PARIS


SOURCE = 'demo-fixture'
# Public landmarks and hand-drawn paths for the demo. These are synthetic GPS traces.
ROUTES = (
    ('Boulangerie du Canal', ((48.8724, 2.3648), (48.8709, 2.3656), (48.8699, 2.3666), (48.8688, 2.3675), (48.8686, 2.3656))),
    ('Supermarché de République', ((48.8674, 2.3631), (48.8664, 2.3643), (48.8652, 2.3654), (48.8645, 2.3658), (48.8640, 2.3643))),
    ('Pharmacie de la Bastille', ((48.8558, 2.3616), (48.8550, 2.3644), (48.8542, 2.3675), (48.8532, 2.3692), (48.8523, 2.3699))),
    ('Marché d’Aligre', ((48.8468, 2.3735), (48.8477, 2.3748), (48.8486, 2.3761), (48.8500, 2.3772), (48.8505, 2.3784))),
    ('Arrêt de bus de Nation', ((48.8464, 2.3865), (48.8475, 2.3878), (48.8479, 2.3909), (48.8484, 2.3931), (48.8487, 2.3958))),
    ('Gare de Lyon', ((48.8532, 2.3692), (48.8514, 2.3708), (48.8503, 2.3721), (48.8478, 2.3736), (48.8448, 2.3737))),
    ('Entrée du centre Beaubourg', ((48.8566, 2.3522), (48.8578, 2.3516), (48.8594, 2.3507), (48.8602, 2.3518), (48.8606, 2.3525))),
    ('Bibliothèque de quartier', ((48.8612, 2.3411), (48.8623, 2.3437), (48.8631, 2.3461), (48.8643, 2.3484), (48.8652, 2.3496))),
    ('Square du Temple', ((48.8674, 2.3631), (48.8664, 2.3617), (48.8654, 2.3607), (48.8645, 2.3599), (48.8635, 2.3602))),
    ('Métro Place d’Italie', ((48.8275, 2.3552), (48.8286, 2.3556), (48.8304, 2.3562), (48.8318, 2.3566), (48.8330, 2.3563))),
    ('Parc de Bercy', ((48.8433, 2.3830), (48.8409, 2.3811), (48.8386, 2.3813), (48.8365, 2.3827), (48.8359, 2.3854))),
    ('Accueil du centre Montsouris', ((48.8252, 2.3310), (48.8246, 2.3338), (48.8239, 2.3369), (48.8225, 2.3381), (48.8220, 2.3391))),
)
QUESTIONS = (
    ('Où est l’entrée de ce magasin ?', 'L’entrée apparaît derrière la vitrine à droite.'),
    ('Est-ce la bonne boulangerie ?', 'L’enseigne visible sur la façade indique une boulangerie.'),
    ('Quel numéro est indiqué sur cette porte ?', 'Le numéro 24 est visible au-dessus de la poignée.'),
    ('Peux-tu me lire le panneau devant moi ?', 'Le panneau indique « Accueil – rez-de-chaussée ».'),
    ('Est-ce qu’il y a une marche devant la porte ?', 'Une petite marche est visible au seuil.'),
    ('Où se trouve la poignée ?', 'La poignée est à droite, à hauteur de la main.'),
    ('Quel est le nom de cette rue ?', 'La plaque indique « Rue du Faubourg du Temple ».'),
    ('Quel est le numéro de l’arrêt de bus ?', 'Le panneau indique les lignes 20 et 75.'),
    ('Le panneau indique quelle direction pour le métro ?', 'La flèche du panneau métro pointe vers la gauche.'),
    ('Est-ce une sortie ou une entrée ?', 'Le mot « Sortie » est affiché sur la porte vitrée.'),
    ('Est-ce que je suis devant la pharmacie ?', 'Une croix verte est visible au-dessus de la façade.'),
    ('Où est le passage piéton le plus proche ?', 'Des bandes blanches apparaissent légèrement à gauche.'),
    ('Y a-t-il une file devant le guichet ?', 'Deux personnes attendent devant le guichet vitré.'),
    ('Peux-tu me décrire ce que tu vois ?', 'Le trottoir longe une vitrine et tourne au niveau d’un poteau.'),
    ('Y a-t-il un banc près de moi ?', 'Un banc apparaît le long du mur à droite.'),
    ('Vois-tu une rampe près de l’escalier ?', 'Une rampe longe le côté gauche des marches.'),
    ('Cette porte semble-t-elle ouverte ?', 'Un battant est ouvert vers l’intérieur.'),
    ('Où est le bouton de l’ascenseur ?', 'Le bouton est visible sur le panneau à gauche de la porte.'),
    ('Peux-tu lire les horaires sur la vitrine ?', 'L’affiche indique « 9 h – 19 h ».'),
    ('Où est l’accueil dans ce hall ?', 'Le comptoir sous le panneau « Accueil » apparaît au fond.'),
    ('Est-ce qu’il y a des travaux sur le trottoir ?', 'Des barrières et un panneau de travaux sont visibles devant la façade.'),
    ('Quelle ligne est affichée sur l’écran ?', 'L’écran affiche la ligne 6 et la direction Nation.'),
    ('Trouves-tu la borne de validation ?', 'Une borne avec une zone de lecture apparaît près du portique.'),
    ('Le chemin continue-t-il derrière le portail ?', 'Une allée est visible de l’autre côté du portail.'),
)
ALERTS = (
    'Potelet détecté en bord de trottoir.', 'Trottinette détectée près de la façade.',
    'Barrière de travaux détectée.', 'Mobilier détecté sur le trottoir.',
    'Objet bas détecté à proximité.', 'Vélo stationné détecté.',
)
GENERATION_MESSAGES = {
    'failed': 'La génération de la réponse a échoué.',
    'unavailable': 'La scène n’était pas disponible pour traiter la demande.',
    'cancelled': 'La génération a été annulée.',
}


@dataclass(frozen=True)
class Journey:
    id: UUID
    session: UUID
    patient: UUID
    device: UUID
    route: UUID
    path: tuple[tuple[float, float], ...]
    distance: float
    start: datetime
    duration: int
    context: str
    environment: str

    @property
    def end(self):
        return self.start + timedelta(seconds=self.duration)

    @property
    def point_count(self):
        return self.duration // 4 + 1


def leg_lengths(path):
    return [hypot((b[0] - a[0]) * 111_132, (b[1] - a[1]) * 111_320 * cos(radians(a[0])))
            for a, b in zip(path, path[1:])]


def trip_plan(patients, reference):
    local = reference.astimezone(PARIS)
    trips = []
    routes = []
    devices = []
    for patient_index, patient in enumerate(patients):
        random = Random(patient.int)
        device = uuid5(patient, 'dense-demo-device')
        devices.append((device, 'demo-centre', 'device', f'Dispositif de démo {patient_index + 1:02d}'))
        route_indices = [(patient_index * 2 + i) % len(ROUTES) for i in range(8)]
        for index in route_indices:
            routes.append((uuid5(patient, f'dense-demo-route-{index}'), patient, ROUTES[index][0]))
        for days_ago in range(30, -1, -1):
            date = local.date() - timedelta(days=days_ago)
            for slot, hour in enumerate((8, 11, 14, 17)):
                index = random.choice(route_indices)
                path = ROUTES[index][1]
                distance = round(sum(leg_lengths(path)), 1)
                duration = max(360, round(distance / random.uniform(0.9, 1.35) / 60) * 60)
                start = datetime.combine(date, time(hour, random.randint(0, 45)), PARIS)
                if days_ago == 0 and slot == 0 and start + timedelta(seconds=duration) > local:
                    start = local - timedelta(seconds=duration + 30)
                if start.date() != date or start + timedelta(seconds=duration) > local:
                    continue
                jid = uuid5(patient, f'dense-demo-trip-{days_ago}-{slot}')
                trips.append(Journey(jid, uuid5(jid, 'vision'), patient, device,
                                     uuid5(patient, f'dense-demo-route-{index}'), path, distance, start,
                                     duration, 'session' if (days_ago + slot) % 7 == 0 else 'daily',
                                     random.choice(('familiar', 'familiar', 'new'))))
    return devices, routes, trips


def points(trips):
    for trip in trips:
        random = Random(trip.id.int)
        legs = leg_lengths(trip.path)
        path_length = sum(legs)
        index, consumed = 0, 0.0
        split = random.random() < 0.10
        for sequence in range(1, trip.point_count + 1):
            travel = path_length * (sequence - 1) / (trip.point_count - 1)
            while index < len(legs) - 1 and travel > consumed + legs[index]:
                consumed += legs[index]
                index += 1
            start, end = trip.path[index:index + 2]
            fraction = (travel - consumed) / legs[index]
            lat, lng = (round(a + (b - a) * fraction + random.uniform(-0.000018, 0.000018), 6)
                        for a, b in zip(start, end))
            yield (uuid5(trip.id, f'gps-{sequence}'), trip.id, trip.start + timedelta(seconds=(sequence - 1) * 4),
                   sequence, 'b' if split and sequence > trip.point_count // 2 else 'a', lat, lng,
                   65 if split and sequence == trip.point_count // 2 else random.randint(4, 18))


def event_rows(trips):
    event_ids = count(1)
    events, requests = [], []
    for trip in trips:
        random = Random(trip.session.int)

        def append(kind, when, description, payload, request=None):
            event = next(event_ids)
            events.append((uuid5(trip.session, str(event)), trip.id, kind, when, SOURCE, str(event),
                           trip.session, request, True, description, Jsonb(payload)))
            return event

        samples = random.sample(QUESTIONS, random.randint(2, 8))
        for index, (question, answer) in enumerate(samples, 1):
            request_id = uuid5(trip.session, f'question-{index}')
            requested = trip.start + timedelta(seconds=trip.duration * index // (len(samples) + 1))
            admission = append('assistance_requested', requested, f'« {question} »', {}, request_id)
            status = random.choices(('completed', 'failed', 'unavailable', 'cancelled'), (82, 7, 6, 5))[0]
            generating = requested + timedelta(seconds=1)
            if status != 'unavailable':
                append('assistance_generation', generating, 'Réponse en cours de génération.', {'status': 'generating'}, request_id)
            generated = requested + timedelta(seconds=random.randint(3, 7))
            text = f'« {answer} »' if status == 'completed' else GENERATION_MESSAGES[status]
            generation = append('assistance_generation', generated, text, {'status': status}, request_id)
            playback_id, playback = 0, None
            if status == 'completed' and random.random() < 0.92:
                playing = generated + timedelta(seconds=1)
                append('assistance_playback', playing, 'Lecture signalée par l’iPhone simulé.',
                       {'playback': {'sequence': 1, 'state': 'playing', 'measurement': 'measured', 'position_ms': 0}}, request_id)
                finished = random.random() < 0.85
                position = random.randint(2100, 4500) if finished else random.randint(400, 1800)
                playback = {'sequence': 2, 'state': 'finished' if finished else 'interrupted',
                            'measurement': 'measured', 'position_ms': position}
                playback_id = append('assistance_playback', playing + timedelta(milliseconds=position),
                                     'Lecture terminée sur l’iPhone simulé.' if finished else 'Lecture interrompue sur l’iPhone simulé.',
                                     {'playback': playback}, request_id)
            requests.append((SOURCE, trip.session, request_id, requested, True, admission, status, generation,
                             Jsonb(playback) if playback else None, playback_id))

        for text in random.sample(ALERTS, random.randint(0, 4)):
            when = trip.start + timedelta(seconds=random.randrange(10, trip.duration))
            append('alert_emitted', when, text, {'vision_type': 'alert.proximity'})
    return events, requests


def insert_rows(db, statement, rows):
    with db.cursor().copy(statement) as writer:
        for row in rows:
            writer.write_row(row)


def seed_demo_journeys(db, patients, reference):
    devices, routes, trips = trip_plan(patients, reference)
    insert_rows(db, 'COPY principals (id, center_id, role, name) FROM STDIN', devices)
    insert_rows(db, 'COPY routes (id, patient_id, name) FROM STDIN', routes)
    insert_rows(db, 'COPY assignments (vision_session_id, device_id, patient_id, source_instance_id, valid_from, valid_to) FROM STDIN',
                ((t.session, t.device, t.patient, SOURCE, t.start, t.end + timedelta(seconds=1)) for t in trips))
    insert_rows(db, '''COPY journeys (id, patient_id, device_id, started_at, ended_at, context, route_id, environment,
                    active_duration_seconds, distance_meters, distance_method, last_point_sequence, source_mode,
                    vision_complete, requests_complete) FROM STDIN''',
                ((t.id, t.patient, t.device, t.start, t.end, t.context, t.route, t.environment, t.duration, t.distance, 'gps',
                  t.point_count, 'simulated', True, True) for t in trips))
    insert_rows(db, 'COPY journey_sessions (journey_id, vision_session_id) FROM STDIN', ((t.id, t.session) for t in trips))
    insert_rows(db, '''COPY points (id, journey_id, recorded_at, sequence, segment_id, latitude, longitude, accuracy_meters)
                    FROM STDIN''', points(trips))
    events, requests = event_rows(trips)
    insert_rows(db, '''COPY activity_events (id, journey_id, kind, occurred_at, source_instance_id, source_event_id,
                    vision_session_id, request_id, simulated, description, payload) FROM STDIN''', events)
    insert_rows(db, '''COPY lio_requests (source_instance_id, vision_session_id, request_id, requested_at, simulated,
                    admission_event_id, generation_status, generation_event_id, playback, playback_event_id) FROM STDIN''', requests)
