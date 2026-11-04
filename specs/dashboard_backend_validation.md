# Recette de l'intégration dashboard

Copie locale `EPITA/s8/IoT`, 30 octobre 2026. Aucun déploiement distant ni appareil physique utilisé. Les données de cette recette sont fictives.

## Vérifications réalisées

- Build TypeScript/Vite, ESLint et 22 tests frontend.
- 21 tests backend, dont 5 tests de reprise SQLite et 16 tests PostgreSQL : droits patient/centre, accès lecteur, protection des écritures, idempotence, version concurrente, références cliniques, snapshots paginés, rollback de lots, doublons, GPS tardif, nombres invalides/non finis, checkpoint et alertes traitées après la fin du trajet, bornes Europe/Paris et changement d'heure.
- 11 tests navigateur de navigation, recherche/filtres, six dossiers, période à deux poignées, chronologie, préparation de séance, clavier et présentation mobile/ordinateur.
- 4 tests navigateur connectés : objectif créé puis modifié et relu après rechargement, rendez-vous/observation persistés, lot GPS relu dans le dossier avec coordonnées et compteurs inconnus, erreur API et reprise sans secours fictif.
- Redémarrage de PostgreSQL et de l’API : objectif conservé en version 2, ainsi que les observations, rendez-vous, points et reçu de lot. Dump `pg_dump -Fc`, restauration vers une base temporaire distincte et comparaison des six comptes de tables ainsi que de l’objectif modifié : identiques. La base temporaire de restauration a ensuite été supprimée.
- Démarrage à froid avec volumes dédiés : PostgreSQL, API et nginx sains. Migrations appliquées automatiquement, 22 tables dans `dashboard`.

## Reproduire la recette d'écriture isolée

Prérequis : Node 22.13 ou supérieur compatible avec le lockfile, `npm --prefix frontend ci`, puis `npx playwright install chromium` depuis `frontend/`.

Les tests usuels `npm run test:e2e` n'activent pas les écritures. Les activer explicitement sur un autre projet Compose, qui crée ses propres volumes. Exemple PowerShell depuis la racine applicative :

```powershell
$env:LOOKI_FRONTEND_PORT = '18080'
docker compose -p looki-verification up -d --build --wait
New-Item -ItemType Directory -Force .local | Out-Null
Get-Content infra/provision-e2e.py -Raw | docker compose -p looki-verification exec -T -e LOOKI_E2E_PROVISION=isolated backend python - | Set-Content .local/tracking-e2e.json -Encoding utf8
$env:LOOKI_E2E_BASE_URL = 'http://127.0.0.1:18080'
$env:LOOKI_E2E_MUTATIONS = 'true'
$env:LOOKI_E2E_TRACKING_FIXTURE = (Resolve-Path .local/tracking-e2e.json).Path
npm --prefix frontend run test:e2e -- tests/demo.spec.ts
npm --prefix frontend run test:e2e -- tests/connected.spec.ts --workers=1
docker compose -p looki-verification down
Remove-Item Env:LOOKI_FRONTEND_PORT, Env:LOOKI_E2E_BASE_URL, Env:LOOKI_E2E_MUTATIONS, Env:LOOKI_E2E_TRACKING_FIXTURE
```

Le provisionnement exige le patient fictif du seed et produit un jeton dispositif valable une heure. Le fichier reste ignoré dans `.local/`. Les tests d'écriture ajoutent des dossiers de suivi fictifs ; aucune suppression de donnée utilisateur n'est exécutée. Les points GPS sont envoyés en HTTP au backend, stockés en PostgreSQL, puis relus par les routes utilisées par React. La projection Vision est testée avec des événements contrôlés, sans modèle IA ni service distant.

## Limites explicites

Le journal HTTP Vision n'exporte pas encore l'inventaire des nouvelles `audio_questions`. Les demandes et agrégats sans preuve de complétude restent inconnus. Le provisionnement professionnel/dispositif est local ; le SSO et l'appairage des appareils LOOKi sont une étape d'intégration distincte. Les cartes calculées Google servent à explorer un parcours ; elles ne deviennent pas une trace patient. Le tracé patient n'utilise que les points reçus, en séparant trous et segments.

Les sauvegardes et commandes de restauration figurent dans [le guide backend](../backend/README.md). `docker compose down` conserve les volumes ; `down -v` n'est pas une commande de redémarrage.

Note d’environnement : une répétition de la recette a rencontré `net::ERR_NO_BUFFER_SPACE` au chargement initial du test mobile sur Windows. La reprise de ce seul test, avec un worker, passe. Les dix autres tests de ce passage ont réussi ; un passage précédent des onze tests sur la stack isolée était entièrement vert. Les échecs initiaux de rafraîchissement ont motivé la limite de quatre requêtes simultanées et le rechargement du seul dossier modifié.
