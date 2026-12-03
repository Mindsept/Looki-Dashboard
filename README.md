# LOOKi · Dashboard professionnel

Application React, API FastAPI et PostgreSQL pour le suivi professionnel LOOKi. Le jeu initial est fictif.

[Documentation partagée](https://github.com/Mindsept/Looki---Documentation/tree/docs/dashboard-data-contracts/docs/05-dashboard) · [Contrats du dashboard](https://github.com/Mindsept/Looki---Documentation/tree/docs/dashboard-data-contracts/contracts/dashboard)

Ce dépôt contient le code applicatif. Le dossier `backend/contracts/` maintient le schéma exécutable consommé par le backend ; le dépôt documentaire en publie une copie attachée à un commit précis.

## Démarrer

### Avec Docker (recommandé pour une autre machine)

Installer Docker Desktop ou Docker Engine avec Docker Compose ≥ 2.24.0 (`env_file.required`), puis lancer depuis la racine du projet :

```sh
docker compose up
```

Ouvrir **http://localhost:8080**. Nginx/React appelle une API FastAPI connectée à **PostgreSQL 17**. Compose initialise les secrets locaux, attend la santé de PostgreSQL, applique les migrations et démarre l’API puis le frontend. Les saisies et données collectées persistent dans le volume `looki_postgres` ; les secrets de connexion dans `looki_secrets`. Après modification des sources, utiliser `docker compose up --build`.

Le dashboard charge ses données via les routes `/api/v1/dashboard/*`. On peut créer et modifier les objectifs, les séances et les observations, puis les retrouver après rechargement. `/api/v1/tracking/batches` collecte les trajets et les points GPS. [Tables, routes, accès, collecte, sauvegarde et tests](backend/README.md).

La carte Google est facultative. Si `frontend/.env.local` contient `VITE_GOOGLE_MAPS_API_KEY`, Compose la transmet au conteneur frontend au démarrage, sans inscrire la clé dans l'image. Sur une nouvelle machine, copier `frontend/.env.example` vers `frontend/.env.local` et renseigner sa propre clé de démonstration. Les autres écrans fonctionnent sans clé. `LOOKI_FRONTEND_PORT` permet de changer le port publié (par exemple `LOOKI_FRONTEND_PORT=8081 docker compose up --build`). Pour arrêter les conteneurs, utiliser `docker compose down` ; les données du volume restent disponibles au prochain démarrage.

### Développer le front avec le backend Docker

```sh
docker compose up -d
cd frontend
npm ci
npm run dev
```

Vite transmet `/api` au serveur Compose sur `http://127.0.0.1:8080`. Pour utiliser une API Python démarrée séparément, renseigner `LOOKI_API_PROXY=http://127.0.0.1:8001`. Le lancement Python nécessite les dépendances de `backend/requirements.txt` et une variable `DATABASE_URL` PostgreSQL ; voir [le guide backend](backend/README.md).

### Carte Google et itinéraires réels

La carte du dossier patient utilise Google Maps JavaScript, Places API (New) pour chercher des commerces, et Routes API pour calculer un itinéraire à pied. Pour ce prototype, Google propose une [clé de démonstration gratuite](https://developers.google.com/maps/documentation/javascript/demo-key), sans compte de facturation, compatible avec la carte, la classe Place et Compute Routes. Elle est limitée aux essais et soumise à un quota quotidien ; elle ne convient pas à la production. Après avoir personnellement accepté les conditions de Google et obtenu la clé, copier `frontend/.env.example` vers `frontend/.env.local`, renseigner `VITE_GOOGLE_MAPS_API_KEY`, puis redémarrer Vite.

Pour une mise en production, créer un projet Google Cloud avec facturation, activer les trois API et créer une clé **pour navigateur**, limitée aux API nécessaires et aux référents HTTP du front (par exemple `http://127.0.0.1:5173/*` et l’URL de déploiement). Cette clé est visible dans le navigateur par fonctionnement normal de l’API Google Maps : ne pas y placer une clé serveur non restreinte. `VITE_GOOGLE_MAP_ID` est facultatif pour la démo.

Sans clé, un état de configuration remplace la carte. Le point A peut être choisi parmi trois places parisiennes ou déplacé par clic sur la carte ; la destination peut être une boulangerie, un supermarché ou une pharmacie proche, puis un établissement précis dans les résultats. Ces recherches et calculs peuvent entraîner une facturation Google. Le parcours affiché est un **exemple réel sur les rues**, jamais un déplacement enregistré du patient.

## Écrans et interactions

- Tableau de bord : objectifs du quotidien au premier plan, habitudes de déplacement, dossiers à consulter, prochains rendez-vous et derniers échanges en séance.
- Patients : six identifiants fictifs, recherche, filtres de statut, objectif prioritaire et dernier point en séance.
- Dossier patient : objectifs, observations manuelles d’autonomie, aide humaine, confiance et difficulté déclarées, habitudes, comparaison des demandes volontaires sur des parcours identifiés. La carte Google montre séparément un itinéraire piéton réel d’exemple vers un commerce ; les événements détectés et la chronologie restent dans une rubrique secondaire dépliable.
- Séances : rendez-vous à venir, objectifs travaillés, aide humaine, ressenti et observations des séances terminées.
- Préparer la séance : objectifs en cours et dernière observation, puis activité depuis la séance précédente et pistes de discussion prédéfinies.

L’interface est en français, responsive et utilisable au clavier. Les panneaux retiennent le focus, se ferment avec Échap et rendent le focus au bouton d’ouverture. Les tableaux peuvent défiler horizontalement sur mobile. Les graphiques proposent également un tableau de données accessible.

## Assistant OpenAI

L’écran **Assistant** répond sur les dossiers accessibles et peut afficher un graphique en barres ou en courbe, avec les chiffres calculés par PostgreSQL et les liens vers les écrans source. Le sélecteur propose GPT‑6.2 Sol et GPT‑6 Luna. Depuis un dossier, **Interroger ce dossier** présélectionne le patient.

Renseigner `OPENAI_API_KEY` dans `backend/.env.local`, ignoré par Git, puis relancer le backend et le frontend pour appliquer la configuration :

```sh
docker compose up -d --force-recreate backend frontend
```

Le backend appelle l’API Responses. La clé reste côté serveur. Les réponses et l’historique de la conversation restent dans la page et ne sont pas enregistrés par LOOKi. Le projet OpenAI doit avoir accès au modèle choisi.

Exemples : « Fais un graphique des trajets et des séances terminées par semaine », « Compare les demandes Lio, réponses générées et lectures terminées par patient », « Quels objectifs restent à travailler et où puis-je les retrouver ? ». Les graphiques temporels couvrent jusqu’à 31 jours.

Le service est disponible pour les données fictives par défaut. Pour des données de suivi réelles, l’opérateur peut activer `LOOKI_ASSISTANT_ALLOW_REAL_DATA=true` après validation par le centre. Le modèle reçoit la question, des alias et les données de suivi sélectionnées, sans coordonnées GPS, identifiants internes, noms patients ni notes cliniques ajoutés par le backend. Les permissions du dashboard s’appliquent aux données et aux liens.

## Données et limites

En mode démo, PostgreSQL charge six patients, leurs séances et leurs observations fictives, puis plus de 700 déplacements sur les 31 jours affichés. Chaque nouveau trajet comprend une trace GPS synthétique et plusieurs demandes Lio, avec des exemples de réponses, d’échecs, de lectures terminées et de lectures interrompues. Ouvrir un trajet depuis le dossier patient pour voir la trace et les événements. Le tracé reste visible sans clé Google Maps.

Sur un ancien volume de démo, `docker compose up --build` ajoute ce lot une seule fois à la période de référence de la démo et conserve les saisies. Les dates restent stables aux redémarrages. Les anciennes données SQLite sont reprises en lecture seule lorsque le volume PostgreSQL est vide. En cas de panne API, le navigateur affiche une erreur.

Les modules `demo.ts` et `rehabilitation.ts` servent uniquement au seed et à ses tests. Les vues utilisent le client API, les agrégats serveur et les écritures persistées. Les demandes volontaires et alertes automatiques restent distinctes ; une donnée inconnue ne devient pas zéro.

Le mois glissant couvre 30 jours ; le graphique hebdomadaire couvre quatre tranches de sept jours. La période s’applique aux observations et aux déplacements ; le contexte filtre seulement les déplacements. La préparation concerne toujours l’activité depuis la dernière séance terminée, indépendamment de ces filtres.

L’autonomie est documentée par les observations du soignant sur une activité définie, avec l’aide humaine nécessaire. La difficulté et la confiance reflètent un retour fictif du patient recueilli en séance. Ces appréciations descriptives ne sont pas des échelles cliniques validées. Aucune progression clinique n’est déduite des compteurs des lunettes.

Les habitudes concernent les trajets en vie quotidienne : jours actifs, durée, fréquence et environnements renseignés comme familiers ou nouveaux. Une fréquence de sortie plus élevée ne prouve pas un gain d’autonomie. Les comparaisons regroupent un même parcours et un même contexte ; elles montrent les demandes volontaires moyennes par trajet entre la moitié ancienne et la moitié récente des enregistrements, avec leurs effectifs. Elles restent des éléments de discussion, sans conclusion clinique automatique. Les traces synthétiques et les itinéraires d’exemple calculés par Google sont présentés séparément.

Les obstacles sont des événements détectés. Leur nombre ne mesure ni des collisions ni des collisions évitées. Ce choix de conception place les activités quotidiennes et l’indépendance au premier plan, en cohérence avec les objectifs généraux de réadaptation décrits par le [National Eye Institute](https://www.nei.nih.gov/eye-health-information/vision-rehabilitation).

La démonstration locale ouvre un compte fictif explicitement identifié. Hors démo (`LOOKI_DEMO_MODE=false`), un jeton professionnel et des droits patient doivent être provisionnés par CLI. Les lots mobiles exigent une identité dispositif et une affectation datée. Le journal Vision peut être synchronisé après configuration serveur de son URL et de son jeton. Le journal Vision du 28 novembre est pris en charge : admissions Lio, génération, lecture et complétude. Les valeurs insuffisamment couvertes restent inconnues. Le contexte des centres est fourni par une route dédiée avec jeton serveur limité au centre. Aucun appareil physique ni déploiement cloud n'a été validé dans cette livraison. Voir [le guide backend](backend/README.md).

## Vérifier

Prérequis hors Docker : Node 22.13 ou supérieur compatible avec le lockfile. Depuis `frontend/` :

```powershell
npm run build
npm run lint
npm test
npx.cmd playwright install chromium
npm run test:e2e
```

Pour les tests d'intégration PostgreSQL, depuis la racine :

```sh
docker compose -f compose.yaml -f compose.test.yaml --profile tests build tests
docker compose -f compose.yaml -f compose.test.yaml --profile tests run --rm tests
```

Ils créent et détruisent uniquement une base de test dédiée. Playwright utilise le serveur Docker sur 8080, ou `LOOKI_E2E_BASE_URL`. `tests/demo.spec.ts` vérifie les lectures et l'interface ; `tests/connected.spec.ts` écrit des données fictives et doit tourner sur une stack isolée. [Recette et résultats](specs/dashboard_backend_validation.md). Build/lint ne nécessitent pas le backend.
