# Backend du dashboard LOOKi

FastAPI + PostgreSQL 17, namespace `dashboard`. Le navigateur passe par nginx, puis `/api/v1/dashboard/*`. Les anciens fichiers SQLite sont conservés ; `/api/bootstrap` n'est plus servi.

## Démarrage

Depuis la racine `Looki-Dashboard` :

```sh
docker compose up
```

Le premier lancement construit les images, initialise les secrets locaux et PostgreSQL, applique les migrations, importe le jeu fictif, puis démarre le front sur `http://localhost:8080`. Après modification des sources : `docker compose up --build`. La santé est disponible sur `/api/health`, le contrat sur `/api/v1/openapi.json` et Swagger sur `/api/docs`.

La base et l'API ne publient aucun port. Les volumes `looki_postgres` et `looki_secrets` survivent à `docker compose down`. Le mot de passe PostgreSQL est généré une seule fois dans le volume de secrets, monté uniquement par PostgreSQL et le backend. Aucun mot de passe n'est intégré aux images ou au frontend. Le déploiement fourni est local : port web lié à `127.0.0.1`.

## Tables et migrations

`migrations/001_dashboard.sql` crée patients, professionnels/dispositifs, droits patient, objectifs, rendez-vous, observations, parcours, affectations datées, trajets, rattachements aux sessions Vision, points GPS, événements, records de collecte, reçus de lots, idempotence, audit, checkpoints, quarantaine et snapshots de lecture. Les clés étrangères et index sont en PostgreSQL.

Les migrations sont transactionnelles, versionnées et protégées par un verrou PostgreSQL. Leur checksum est vérifié au démarrage : modifier une migration déjà appliquée arrête le démarrage ; ajouter une nouvelle migration pour faire évoluer le schéma.

Sur une base vide, le mode démo importe en lecture seule l’ancien `looki.sqlite3` s’il est disponible. Sinon, `seed.json` initialise les six dossiers fictifs, leurs séances et leurs observations. Une fois la démo initialisée, `looki/demo_journeys.py` ajoute un mois de trajets GPS synthétiques avec des demandes Lio, réponses d’exemple, lectures et alertes automatiques. Le lot est écrit en une transaction et son marqueur empêche une nouvelle insertion au redémarrage. Le même enrichissement s’applique aux volumes de démo déjà initialisés, en conservant la date de référence, les trajets et les saisies. Le générateur fonctionne hors ligne avec `LOOKI_DEMO_MODE=true`.

## Routes et conventions

| Méthode | Route sous `/api/v1` | Fonction |
| --- | --- | --- |
| GET | `/dashboard/session` | Identité, droits, mode démo et date de référence |
| GET | `/dashboard/patients` | Liste autorisée, `q`, `review_status`, pagination |
| GET | `/dashboard/patients/{id}` | Profil autorisé |
| GET / POST | `/dashboard/patients/{id}/goals` | Lecture / création d'objectifs |
| GET / POST | `/dashboard/patients/{id}/appointments` | Lecture / création de séances |
| GET / POST | `/dashboard/patients/{id}/observations` | Lecture / création d'observations |
| PATCH | `/dashboard/patients/{id}/{collection}/{resource_id}` | Modification de ces trois ressources |
| GET | `/dashboard/patients/{id}/journeys` | Trajets de la période et contexte |
| GET | `/dashboard/patients/{id}/summary` | Agrégats de toute la période |
| GET | `/dashboard/journeys/{id}/points` | Coordonnées mesurées, séquences, segments et précision |
| GET | `/dashboard/journeys/{id}/events` | Faits de suivi et provenance |
| POST | `/tracking/batches` | Collecte mobile atomique et idempotente |
| GET | `/centres/{center_id}/context` | Contexte 1.0, jeton serveur limité au centre |

Les corps sont validés par le JSON Schema OpenAPI partagé dans `contracts/dashboard.openapi.json`. Les règles métier valident également les références patient, dates et états. Erreurs `application/problem+json`. `Idempotency-Key: <UUID>` est obligatoire pour une création : 201 à la création, 200 au retry exact, 409 si le contenu change. Pour PATCH : `If-Match: "1"`, nouvelle version et ETag ; 428 si absent, 412 si périmé. L'audit conserve les valeurs précédentes et l'auteur.

Les listes temporelles exigent `from` inclusif et `to` exclusif, au maximum 31 dates locales. Les résumés exigent des minuits Europe/Paris, y compris aux changements d'heure. Collections `{data,page:{next_cursor,has_more}}`, limite 50 par défaut, 200 maximum. Le curseur signé référence un snapshot conservé 15 minutes, lié aux filtres, à l'identité et aux droits. Une arrivée tardive ne décale pas ses pages. Les snapshots expirés sont purgés lors d'une nouvelle lecture paginée.

Les listes de trajets incluent les nombres d’événements et d’émissions enregistrés. Le navigateur charge les événements détaillés et les points GPS à l’ouverture du trajet.

Les compteurs indisponibles restent `null`, les réponses persistées historiques ne deviennent pas des demandes acceptées. Une fin GPS ne prouve pas que tous les événements Vision sont reçus. Le watermark Vision et la couverture de toutes les sessions déterminent la complétude. Un historique incomplet, une quarantaine ou une provenance inconnue conserve le compteur concerné à `null`.

## Accès local et provisionnement

`LOOKI_DEMO_MODE=true` est le défaut de Compose. Le front ouvre une session fictive locale via `POST /auth/demo`, cookie HttpOnly/SameSite et droits explicites sur les six dossiers. Les écritures par cookie exigent `X-Looki-CSRF: 1` et une origine autorisée. Le front n'utilise aucun secret serveur. `LOOKI_DEMO_MODE=false` désactive l'entrée de démonstration et le seed ; l'écran attend alors un jeton professionnel provisionné localement.

La CLI est une opération d'administration locale, sans route HTTP publique de création d'accès. Elle affiche le jeton une seule fois ; le stockage conserve son hash. Exemples avec identifiants retournés par les commandes précédentes :

```sh
docker compose exec backend python -m looki.cli principal --center mon-centre --role clinician --name "Professionnel"
docker compose exec backend python -m looki.cli patient --professional UUID_PROFESSIONNEL --label "Patient de test" --simulated
docker compose exec backend python -m looki.cli principal --center mon-centre --role device --name "Mobile de test"
docker compose exec backend python -m looki.cli route --patient UUID_PATIENT --name "Commerce du quartier"
docker compose exec backend python -m looki.cli assign --device UUID_DISPOSITIF --patient UUID_PATIENT --session UUID_SESSION_VISION --source vision-poc-1 --from 2026-10-30T08:00:00Z --to 2026-10-31T08:00:00Z
```

Le `UUID_SESSION_VISION` provient du backend Vision. Le lot mobile ne contient jamais de patient libre : le serveur le résout par l'affectation de son identité dispositif et de sa session. La CLI refuse les intervalles qui affecteraient un dispositif à deux patients. Les rôles `reader` ne peuvent pas écrire. Les dossiers inaccessibles répondent 404. L'authentification nominative/SSO LOOKi et la distribution des jetons restent une intégration externe ; cette livraison ne se présente pas comme un système de santé en production.

## Collecte et Vision

Le contrat mobile exige un début `journey.started`, des `position.recorded`, puis `journey.ended` ; `alert.playback` est corrélé à une alerte déjà synchronisée. Maximum 500 records, 512 Kio, 30 jours de retard et 5 minutes d'avance. Chaque record et lot porte un UUID stable. Validation et reçu sont dans la même transaction. Conflit de séquence ou de corps : 409 sans écriture partielle. Les points antérieurs à la fin peuvent arriver tard ; aucun point postérieur n'est accepté.

Le projecteur consomme le journal et les watermarks de `Looki--Vision` au commit `291955b8b589fd6fe6a5bf63e6b7c2e2fb8ba4d9`. Configurer **côté serveur seulement**, dans `backend/.env.local` ignoré :

```dotenv
LOOKI_VISION_URL=https://vision.example.invalid
LOOKI_VISION_SOURCE_ID=UUID_SOURCE_RETOURNE_PAR_VISION
LOOKI_VISION_TOKEN=JETON_OPERATEUR_A_RENSEIGNER_LOCALEMENT
```

Une alternative est `LOOKI_VISION_TOKEN_FILE` pointant vers un secret monté. Toutes les 15 secondes, le projecteur parcourt les sessions affectées à cette instance, vérifie leur centre, puis conserve projection et checkpoint atomiquement. Pour un essai manuel : `docker compose exec backend python -m looki.cli sync-vision`. En cas d'indisponibilité, il conserve le checkpoint et retente. Les types inconnus sont mis en quarantaine. Aucun appel IA n'est nécessaire à l'ingestion du dashboard.

Les admissions `question.accepted` créent une seule demande volontaire. `question.generation`, `question.playback` et `question.snapshot` conservent séparément génération et lecture ; une génération échouée reste une demande admise, une absence de lecture reste inconnue. Les états et la provenance sont exposés dans les événements du trajet. L'attribution utilise `requested_at`, même si la génération arrive après la fin du trajet. Les diagnostics `session.state` et `depth.failed` sont reconnus.

La migration `002_vision_centres.sql` ajoute les états Lio, le contexte des centres et les métadonnées de collecte sans modifier la migration 001. Les contrats Vision consommés sont copiés avec révision et SHA-256 dans `contracts/vision/`. La migration se lance automatiquement au démarrage.

### Mettre à niveau une connexion Vision existante

1. Vérifier le `source_instance_id` renvoyé par `GET /api/v1/sessions/{session_id}/events/watermark` avec le jeton opérateur de Vision. Une nouvelle connexion utilise cet UUID comme `LOOKI_VISION_SOURCE_ID` et dans ses affectations.
2. Pour un alias historique, lier explicitement son UUID, sans modifier les affectations ni leurs curseurs :

```sh
docker compose exec backend python -m looki.cli vision-source --source vision-poc-1 --instance UUID_SOURCE_VISION
docker compose exec backend python -m looki.cli replay-vision --source vision-poc-1
docker compose exec backend python -m looki.cli sync-vision
docker compose exec backend python -m looki.cli vision-status --source vision-poc-1
```

La synchronisation rejoue aussi automatiquement la quarantaine à chaque passage réussi. Elle ne recule jamais un checkpoint ; une source changée ou restaurée en arrière exige une nouvelle identité et une réconciliation opérateur. Un `410` conserve les faits déjà importés et marque l'historique indisponible. Une panne réseau garde le curseur et les preuves de complétude déjà acquises. La CLI de statut expose l'erreur par session et le nombre d'événements restant en quarantaine.

Un total complet exige toutes les sessions liées : checkpoint au `final_event_id`, pas de quarantaine, provenance connue. Les demandes exigent en plus `audio_transition_history_complete=true`. Les migrations historiques de Vision qui indiquent `false` restent partielles. Les réponses historiques `answer` gardent leur compteur distinct. Les jetons Vision ne donnent aucun accès patient au dashboard.

## Contexte des centres

`GET /api/v1/centres/{center_id}/context` retourne le JSON version 1.0 attendu par Vision : lieux, nœuds, arêtes, distances et accessibilité. Aucune identité patient ou observation clinique n'est incluse. Le contexte est conservé dans PostgreSQL ; son import est une opération locale d'administration.

```sh
# Importer un JSON conforme sans l'incorporer à l'image.
docker compose exec -T backend python -m looki.cli centre-import --file /dev/stdin < centre.json
# Créer le jeton de lecture pour Vision ; conserver la valeur retournée dans son secret serveur.
docker compose exec backend python -m looki.cli principal --center mon-centre --role centres_service --name "Vision contexte"
```

PowerShell : remplacer la redirection d'entrée par `Get-Content centre.json -Raw | docker compose exec -T backend python -m looki.cli centre-import --file /dev/stdin`.

Le rôle `centres_service` lit uniquement son propre centre, avec Bearer obligatoire. Il ne peut ni ouvrir de session navigateur, ni accéder aux patients, ni écrire un lot GPS. Codes : 401 sans jeton valide, 403 pour un autre rôle, 404 pour un centre inconnu/inaccessible, 429 pour le quota, 503 si PostgreSQL est indisponible. Un import invalide est refusé avec 422 avant toute écriture (version, doublons, références et distances).

Côté **Vision**, configurer `LOOKI_CENTRES_PROVIDER=rest`, `LOOKI_CENTRES_BASE_URL` vers la racine du dashboard et `LOOKI_CENTRES_API_KEY` avec ce jeton dédié. Les paramètres restent dans les secrets serveur. Le mode démo initialise `demo-centre` ; il ne remplace jamais un contexte existant. Ce service décrit les lieux ; l'annuaire des personnes, l'appairage et le GPS physique restent des intégrations distinctes.

## Tests, sauvegarde et retour arrière

```sh
docker compose -f compose.yaml -f compose.test.yaml --profile tests build tests
docker compose -f compose.yaml -f compose.test.yaml --profile tests run --rm tests
cd frontend
npm test
npm run lint
npm run test:e2e
```

Les tests backend créent une base `looki_test_<UUID>` isolée et la suppriment à la fin, jamais la base utilisateur. Les tests navigateur de lecture utilisent le serveur déjà lancé sur 8080 ; `LOOKI_E2E_BASE_URL` permet un environnement d'essai séparé. Les tests `connected.spec.ts` écrivent des données fictives : les exécuter sur un projet Compose isolé, comme décrit dans `specs/dashboard_backend_validation.md`.

Sauvegarde portable PostgreSQL (les fichiers de sauvegarde contiennent des données privées et ne doivent pas être commités) :

```sh
docker compose exec -T db pg_dump -U looki -d looki -Fc -f /tmp/looki.dump
docker compose cp db:/tmp/looki.dump ./looki.dump
```

Restaurer dans **une nouvelle base vide**, avant de changer la configuration de l'API :

```sh
docker compose cp ./looki.dump db:/tmp/looki.dump
docker compose exec -T db createdb -U looki looki_restore
docker compose exec -T db pg_restore -U looki -d looki_restore --no-owner /tmp/looki.dump
```

Vérifier les comptes de lignes, droits, reçus et checkpoints avant bascule. Conserver également le volume de secrets pour redémarrer le même PostgreSQL. Pour un retour arrière applicatif futur : conserver les images de la version précédente et un dump avant migration, restaurer vers une autre base, puis repointer l'API et les images. L'ancienne base SQLite locale et son volume ne sont pas supprimés ; les écritures PostgreSQL ne sont pas répliquées vers SQLite. Ne pas utiliser `down -v` pour un simple redémarrage.

Sous proxy d'entreprise, une autorité de certification locale peut être fournie uniquement au build par le secret BuildKit `build_ca`. L'override `compose.override.yaml` et `.local/build-ca.pem` de cette machine sont ignorés et ne sont pas nécessaires sur une machine avec accès TLS standard. Les vérifications TLS ne sont pas désactivées dans les images.
