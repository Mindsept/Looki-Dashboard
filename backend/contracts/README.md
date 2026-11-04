# Schéma exécutable du dashboard

`dashboard.openapi.json` est le schéma OpenAPI 3.1 maintenu par ce dépôt. `looki.validation` utilise ses JSON Schema pour valider les corps ; `tests/test_dashboard.py` valide les réponses et règles métier. Il est conçu explicitement et n’est pas un export automatique de `app.openapi()` : les routes de session locale et de santé sont décrites dans le README backend.

Modifier ce fichier et ses consommateurs ensemble, exécuter les tests, puis publier un commit. Dans `Mindsept/Looki---Documentation`, copier ses octets à l’identique vers `contracts/dashboard/openapi.json`, mettre à jour la révision et l’empreinte du catalogue `contracts/sources.json`, puis exécuter `python scripts/validate_docs.py --source-root dashboard=CHEMIN_DU_CHECKOUT`. Les pages Markdown et les exemples métier sont maintenus dans `contracts/dashboard/` du dépôt documentaire.

Les contrats de perception/mobile/audio appartiennent à `Mindsept/Looki--Vision/contracts/`. Ils ne sont pas générés par ce backend de suivi.
