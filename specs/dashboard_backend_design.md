# Dashboard connecté à PostgreSQL

Implémentation locale du 30 octobre 2026, à partir des contrats de la PR documentation #1.

## Architecture retenue

React conserve son interface. Un client API typé et un état React remplacent le bootstrap SQLite et les tableaux fictifs mutables. Les listes sont lues jusqu'à leur dernière page, par patient et période. Les résumés viennent du serveur. Les créations et modifications sont persistées, puis les lectures sont actualisées. Les valeurs inconnues restent affichées comme non renseignées.

API FastAPI, SQL PostgreSQL paramétré avec psycopg, namespace `dashboard` indépendant des tables Vision. Migrations SQL versionnées avec checksum et verrou transactionnel. Tables patients, droits, objectifs, rendez-vous, observations, parcours, affectations, trajets, points, événements, lots, audit et checkpoints. L'adaptateur Vision lit l'API existante sans la modifier. Aucune inférence de collision évitée ni de confiance clinique depuis une détection.

Compose lance PostgreSQL, l'API et nginx/React. Un petit service d'initialisation génère le mot de passe PostgreSQL une seule fois dans un volume partagé, sans secret dans le code ni dans le navigateur. Le port web est lié à localhost par défaut. Le volume SQLite antérieur est conservé et monté en lecture seule pour reprise du jeu existant. Les migrations et le seed ne remplacent jamais une base déjà initialisée.

## Identité et validation

La démo explicite fournit une session professionnelle locale par cookie HttpOnly/SameSite et données fictives. Hors démo, elle est désactivée : les identités Bearer sont provisionnées par CLI, stockées hachées, avec droits patient explicites. Le fournisseur d'identité LOOKi définitif reste une intégration externe. Aucune clé Vision dans React. Les écritures par cookie requièrent une origine autorisée et un en-tête anti-CSRF. Les lots mobiles exigent une identité dispositif et une affectation datée.

JSON Schema 2020-12 partagé avec la documentation pour les entrées et tests des sorties. Validation serveur de toutes les références et dates, transactions atomiques, verrous pour concurrence, idempotence des créations/lots, audit et If-Match pour les modifications. Réponses problem+json, pas de trace interne. Bornes UTC [from,to), journées Europe/Paris. Pagination par snapshot persistant limité dans le temps et lié aux filtres/identités, sans décalage lors d'arrivées tardives.

## Recette

Tests PostgreSQL : auth et isolation patient, création/retry/conflit, concurrence/version, rollback de lots, GPS tardif et trous, doublons, projection/checkpoint, inconnus et dates DST. Tests React/adaptateurs et navigateur : chargement API, création et édition après rechargement, filtres/carte, erreurs, absence de fallback fictif. Compose : démarrage à froid, santé des trois services, persistance après redémarrage, sauvegarde/restauration sur base isolée. Aucun déploiement distant dans cette livraison.

## Retour arrière

Conserver les volumes et un dump PostgreSQL avant migration. Pour les versions suivantes, conserver les images de la version précédente, restaurer le dump vers une nouvelle base puis repointer l'API. Les anciens fichiers SQLite restent intacts ; les saisies PostgreSQL ne sont pas répliquées vers eux. Les copies partielles de `.local/before-postgres` sont des références techniques, pas un rollback complet du frontend. Voir le README backend pour sauvegarder et restaurer.
