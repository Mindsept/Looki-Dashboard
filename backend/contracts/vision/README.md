# Contrats consommés depuis Vision

Les trois fichiers sont copiés à l'identique depuis `Mindsept/Looki--Vision` ; `sources.json` indique le commit et les SHA-256. Ne pas modifier une copie sans examiner la nouvelle révision source et adapter ses consommateurs.

- `vision-bi-events.schema.json` valide les quatre types `question.*` avant projection.
- `center-context.schema.json` définit la réponse attendue par le provider REST centres de Vision. Le backend contrôle aussi version, identifiant, références du graphe, unicité et valeurs finies.
- `center-context.example.json` fournit uniquement le contexte du centre fictif, initialisé en mode démonstration sans écraser un contexte existant.

Le contrat propriétaire de la collecte est [vision-bi.md](https://github.com/Mindsept/Looki--Vision/blob/291955b8b589fd6fe6a5bf63e6b7c2e2fb8ba4d9/contracts/vision-bi.md). Les tests vérifient les empreintes des copies et les cas autorisés/refusés.
