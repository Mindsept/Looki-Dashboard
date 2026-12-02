# Intégration Vision et contexte des centres — 2 décembre 2026

Contrats examinés : Looki--Vision `291955b8b589fd6fe6a5bf63e6b7c2e2fb8ba4d9`.

| Ressource | Relation et responsabilité |
| --- | --- |
| Contexte de centre | Un document version 1.0 par centre, lieux et graphe validés ; import par opérateur local, lecture par principal `centres_service` du même centre. |
| Source Vision | Alias local lié explicitement à l'UUID persistant du journal. Un changement d'identité ne réutilise jamais les checkpoints. |
| Checkpoint | Une session affectée, dernier ID traité, watermark et état de disponibilité ; projection et curseur dans la même transaction. |
| Demande Lio | Une admission par source/session/request_id ; génération et lecture séparées, aucune transition ne crée une nouvelle assistance. |
| Trajet | Faits rattachés au patient/dispositif autorisé et à l'instant de capture ou d'admission. Toutes ses sessions doivent être entièrement collectées avant un total complet. |

L'API `/api/v1/centres/{center_id}/context` retourne le contrat centres sans enveloppe. Elle ne contient aucune donnée patient. Les erreurs utilisent `application/problem+json`. Le rôle service ne donne aucun droit au dashboard, à la collecte ou à une session navigateur.

Les quatre événements `question.*` sont validés contre le schéma Vision copié à l'identique. La quarantaine peut être rejouée sans reculer le checkpoint. `session.state` et `depth.failed` sont des diagnostics. Les captures historiques sans provenance restent inconnues ; aucune mesure inconnue ne devient zéro. L'historique de transitions incomplet interdit un total d'assistance présenté comme exhaustif.

Évolution additive de l'OpenAPI dashboard vers 0.2.0 et migration SQL 002 : la migration 001 et les données existantes sont conservées. Les types d'événements ajoutés sont à consommer avec le frontend de la même livraison.
