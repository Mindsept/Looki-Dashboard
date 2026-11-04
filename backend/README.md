# Backend du dashboard LOOKi

FastAPI + PostgreSQL 17, namespace `dashboard`. Le navigateur passe par nginx, puis `/api/v1/dashboard/*`. Les anciens fichiers SQLite sont conservés ; `/api/bootstrap` n'est plus servi.

## Démarrage

Depuis la racine `IoT` :

```sh
docker compose up
```

Le premier lancement construit les images, initialise les secrets locaux et PostgreSQL, applique les migrations, importe le jeu fictif, puis démarre le front sur `http://localhost:8080`. Après modification des sources : `docker compose up --build`. La santé est disponible sur `/api/health`, le contrat sur `/api/v1/openapi.json` et Swagger sur `/api/docs`.

La base et l'API ne publient aucun port. Les volumes `looki_postgres` et `looki_secrets` survivent à `docker compose down`. Le mot de passe PostgreSQL est généré une seule fois dans le volume de secrets, monté uniquement par PostgreSQL et le backend. Aucun mot de passe n'est intégré aux images ou au frontend. Le déploiement fourni est local : port web lié à `127.0.0.1`.

## Tables et migrations

`migrations/001_dashboard.sql` crée patients, professionnels/dispositifs, droits patient, objectifs, rendez-vous, observations, parcours, affectations datées, trajets, rattachements aux sessions Vision, points GPS, événements, records de collecte, reçus de lots, idempotence, audit, checkpoints, quarantaine et snapshots de lecture. Les clés étrangères et index sont en PostgreSQL.

Les migrations sont transactionnelles, versionnées et protégées par un verrou PostgreSQL. Leur checksum est vérifié au démarrage : modifier une migration déjà appliquée arrête le démarrage ; ajouter une nouvelle migration pour faire évoluer le schéma.

Le seed ne s'exécute que sur une base vide en mode démo. Si l'ancien volume `looki_data` contient `looki.sqlite3`, ses dossiers sont importés en lecture seule avec UUID déterministes. Sinon, `seed.json` fournit 6 patients, 40 trajets, 18 rendez-vous et 12 observations fictifs, décalés à la date du premier lancement. Un redémarrage ne décale pas les dates et n'écrase aucune saisie. Les événements simulés du seed expliquent les compteurs, mais aucun GPS n'est inventé.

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

Les corps sont validés par le JSON Schema OpenAPI partagé dans `contracts/dashboard.openapi.json`. Les règles métier valident également les références patient, dates et états. Erreurs `application/problem+json`. `Idempotency-Key: <UUID>` est obligatoire pour une création : 201 à la création, 200 au retry exact, 409 si le contenu change. Pour PATCH : `If-Match: "1"`, nouvelle version et ETag ; 428 si absent, 412 si périmé. L'audit conserve les valeurs précédentes et l'auteur.

Les listes temporelles exigent `from` inclusif et `to` exclusif, au maximum 31 dates locales. Les résumés exigent des minuits Europe/Paris, y compris aux changements d'heure. Collections `{data,page:{next_cursor,has_more}}`, limite 50 par défaut, 200 maximum. Le curseur signé référence un snapshot conservé 15 minutes, lié aux filtres, à l'identité et aux droits. Une arrivée tardive ne décale pas ses pages. Les snapshots expirés sont purgés lors d'une nouvelle lecture paginée.

Les compteurs indisponibles restent `null`, les réponses persistées historiques ne deviennent pas des demandes acceptées. Une fin GPS ne prouve pas que tous les événements Vision sont reçus. La v1 Vision n'offrant aucun watermark de fin de traitement, les trajets connectés restent partiels et les compteurs non prouvés restent inconnus.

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

Le projecteur optionnel lit le journal HTTP actuel de `Looki--Vision` (`ba05c33` et `51f7e39`). Configurer **côté serveur seulement**, dans `backend/.env.local` ignoré :

```dotenv
LOOKI_VISION_URL=https://vision.example.invalid
LOOKI_VISION_SOURCE_ID=vision-poc-1
LOOKI_VISION_TOKEN=JETON_OPERATEUR_A_RENSEIGNER_LOCALEMENT
```

Une alternative est `LOOKI_VISION_TOKEN_FILE` pointant vers un secret monté. Toutes les 15 secondes, le projecteur parcourt les sessions affectées à cette instance, vérifie leur centre, puis conserve projection et checkpoint atomiquement. Pour un essai manuel : `docker compose exec backend python -m looki.cli sync-vision`. En cas d'indisponibilité, il conserve le checkpoint et retente. Les types inconnus sont mis en quarantaine. Aucun appel IA n'est nécessaire à l'ingestion du dashboard.

**Limite identifiée dans Vision `51f7e39` :** les nouvelles questions audio sont persistées dans `audio_questions`, mais ne sont pas exposées comme liste ni comme transitions dans `/events`. Le projecteur ne peut donc pas inventer leur inventaire. Il projette les alertes et les réponses historiques `answer` ; la projection des nouvelles demandes acceptées attend un journal/export backend. Les jetons techniques mobile/Pi de Vision ne donnent pas automatiquement accès aux dossiers professionnels ni à la collecte dashboard : le provisionnement de suivi ci-dessus est distinct.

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
