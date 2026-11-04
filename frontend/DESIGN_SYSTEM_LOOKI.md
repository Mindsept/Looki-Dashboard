# Design system LOOKi — espace professionnel

Guide de reproduction de la direction artistique du frontend LOOKi. Il décrit l’interface présente dans `frontend/src` au 15 octobre 2026 et donne des extraits **JavaScript/React et CSS** utilisables sur un autre site. Le projet source est en TypeScript ; les exemples ci-dessous sont volontairement en JavaScript (`.jsx`).

## 1. Intention visuelle

LOOKi ressemble à un outil de suivi destiné à des soignants : calme, lisible, précis. La navigation bleu nuit ancre l’écran, le fond gris très clair sépare les zones de travail, et les surfaces blanches contiennent les informations. Le turquoise sert aux actions et aux états sélectionnés ; le vert pâle donne du contexte sans transformer les données en verdict clinique.

Principes à conserver :

- Une page = un titre clair, une phrase de contexte, puis des blocs d’information hiérarchisés.
- Des panneaux blancs à bordure fine, peu d’ombres, aucun dégradé décoratif.
- Des chiffres mis en valeur, toujours accompagnés de leur unité et de leur période.
- Des états explicites : vide, actif, à consulter, sélectionné.
- Des données de santé présentées comme des observations, sans score d’autonomie déduit automatiquement.

## 2. Fondations

| Usage | Valeur du front | Rôle |
| --- | --- | --- |
| Navigation | `#000a1b` | Sidebar bleu nuit |
| Fond de page | `#f7f9fb` | Canevas clair |
| Surface | `#ffffff` | Panneaux, cartes, topbar |
| Texte principal | `#142236` | Titres et chiffres |
| Texte secondaire | `#667386` | Descriptions et légendes |
| Bordure standard | `#e8edf1` | Séparation douce |
| Accent clair | `#68d1bc` | Bouton principal, marque, graphique |
| Accent foncé | `#167b70` | Liens et sélection dans la carte |
| Succès | `#ecf7f2` / `#2c7e60` | Statut « Actif » |
| À consulter | `#faf3e6` / `#8b651e` | Statut de revue |
| Rayon standard | `12px` | Panneaux et cartes |

La police est **DM Sans**, chargée localement via `@fontsource/dm-sans` en graisses 400, 500, 600 et 700. Le corps est à `14px` avec une hauteur de ligne de `1.5`. Les titres de page sont à `30px` sur ordinateur ; beaucoup de libellés secondaires du front sont à `10–12px`. Pour un autre produit, vérifiez la lisibilité de ces petits libellés avec son public.

Dans le point d’entrée React :

```jsx
import '@fontsource/dm-sans/400.css'
import '@fontsource/dm-sans/500.css'
import '@fontsource/dm-sans/600.css'
import '@fontsource/dm-sans/700.css'
import './styles.css'
```

Base CSS à copier dans `styles.css` :

```css
@layer reset, base, components, responsive;

@layer reset {
  *, *::before, *::after { box-sizing: border-box; }
  body, h1, h2, h3, p { margin: 0; }
  button, input, select { font: inherit; }
  button { cursor: pointer; }
  a { color: inherit; text-decoration: none; }
}

@layer base {
  :root {
    font-family: 'DM Sans', sans-serif;
    color: #142236;
    background: #f7f9fb;
    --navy: #000a1b;
    --turquoise: #68d1bc;
    --muted: #667386;
    --border: #e8edf1;
    --radius: 12px;
  }
  body { min-width: 320px; font-size: 14px; line-height: 1.5; }
  h1 { font-size: 30px; line-height: 1.25; letter-spacing: -.9px; font-weight: 600; }
  h2 { font-size: 16px; line-height: 1.35; font-weight: 600; }
  h3 { font-size: 14px; font-weight: 600; }
  :focus-visible { outline: 3px solid #259c86; outline-offset: 4px; }
}
```

## 3. Structure de page

Sur ordinateur, la sidebar fixe fait `242px`, la topbar `77px` de hauteur minimale et le contenu a `38px` de marge intérieure, avec une largeur maximale de `1540px`. Les grilles de statistiques ont des gouttières de `17px` ; les groupes de panneaux utilisent souvent `23px`. À `1200px`, la sidebar passe à `218px`, puis à `190px` sous `1020px`. Sous `760px`, elle devient un bandeau supérieur contenant une navigation horizontale.

Extrait React pour reproduire le squelette :

```jsx
import { NavLink, Outlet } from 'react-router-dom'
import { LayoutDashboard, Users, CalendarDays } from 'lucide-react'

const nav = [
  { to: '/', label: 'Tableau de bord', icon: LayoutDashboard, end: true },
  { to: '/patients', label: 'Patients', icon: Users },
  { to: '/seances', label: 'Séances', icon: CalendarDays },
]

export function AppShell() {
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Aller au contenu</a>
      <aside className="sidebar">
        <a className="brand" href="/">LOOK<span>i</span></a>
        <nav className="main-nav" aria-label="Navigation principale">
          {nav.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end}>
              <Icon size={19} strokeWidth={1.7} aria-hidden="true" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
      </aside>
      <div className="app-main">
        <header className="topbar">Espace professionnel</header>
        <main id="main-content" className="main-content" tabIndex={-1}>
          <Outlet />
        </main>
      </div>
    </div>
  )
}
```

```css
@layer components {
  .app-shell { display: flex; min-height: 100dvh; }
  .sidebar {
    position: fixed; inset: 0 auto 0 0; z-index: 20;
    display: flex; flex-direction: column;
    width: 242px; padding: 30px 18px 20px;
    background: var(--navy); color: white;
  }
  .brand { padding: 0 14px; font-size: 32px; font-weight: 700; letter-spacing: -1.8px; }
  .brand span { color: var(--turquoise); }
  .main-nav { display: flex; flex-direction: column; gap: 6px; margin-top: 45px; }
  .main-nav a {
    display: flex; align-items: center; gap: 12px;
    padding: 13px 14px; border-radius: 8px;
    color: #b0bdcd; font-size: 12px;
  }
  .main-nav a:hover { background: #172237; color: white; }
  .main-nav a.active { background: #142d33; color: var(--turquoise); }
  .app-main { flex: 1; min-width: 0; margin-left: 242px; }
  .topbar {
    display: flex; align-items: center; min-height: 77px;
    padding: 0 38px; border-bottom: 1px solid var(--border); background: white;
  }
  .main-content { max-width: 1540px; margin: 0 auto; padding: 36px 38px 0; }
  .skip-link { position: fixed; left: 12px; top: 12px; transform: translateY(-200%); z-index: 100; background: white; padding: 12px; }
  .skip-link:focus { transform: none; }
}

@layer responsive {
  @media (max-width: 1200px) {
    .sidebar { width: 218px; }
    .app-main { margin-left: 218px; }
    .main-content { padding: 30px 25px 0; }
  }
  @media (max-width: 1020px) {
    .sidebar { width: 190px; }
    .app-main { margin-left: 190px; }
  }
  @media (max-width: 760px) {
    .app-shell { display: block; }
    .sidebar { position: relative; width: 100%; padding: 16px 18px 12px; }
    .brand { font-size: 25px; padding: 0 2px; }
    .main-nav { flex-direction: row; margin-top: 18px; }
    .main-nav a { flex: 1; justify-content: center; padding: 10px 6px; font-size: 11px; }
    .app-main { margin-left: 0; }
    .topbar { min-height: 52px; padding: 0 20px; }
    .main-content { padding: 26px 20px 0; }
  }
}
```

## 4. Panneaux, métriques et boutons

La composition typique est : titre de page → trois ou quatre métriques → panneaux de suivi → tableaux ou graphiques. Les panneaux ont `23px` de padding, une bordure `#e8edf1` et un rayon `12px`. Les cartes de métrique ont `20px` de padding, un chiffre à `34px` et une petite icône sur fond vert pâle. Le bouton principal utilise le turquoise clair avec un texte vert foncé.

Composants React minimaux :

```jsx
export function Panel({ title, description, children }) {
  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <h2>{title}</h2>
          {description && <p className="panel-description">{description}</p>}
        </div>
      </div>
      {children}
    </section>
  )
}

export function MetricCard({ label, value, detail, icon: Icon }) {
  return (
    <div className="metric-card">
      <div className="metric-top">
        <span>{label}</span>
        <span className="metric-icon"><Icon size={18} strokeWidth={1.7} aria-hidden="true" /></span>
      </div>
      <div className="metric-value">{value}</div>
      {detail && <p className="metric-detail">{detail}</p>}
    </div>
  )
}
```

```css
@layer components {
  .panel, .metric-card { min-width: 0; background: white; border: 1px solid var(--border); border-radius: var(--radius); }
  .panel { padding: 23px; }
  .panel-header { display: flex; justify-content: space-between; gap: 12px; margin-bottom: 23px; }
  .panel-description { margin-top: 5px; color: var(--muted); font-size: 11px; }
  .metric-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 17px; margin-bottom: 25px; }
  .metric-card { padding: 20px; }
  .metric-top { display: flex; justify-content: space-between; align-items: center; gap: 10px; color: #536173; font-size: 11px; }
  .metric-icon { display: grid; place-items: center; width: 32px; height: 32px; border-radius: 8px; background: #edf8f4; color: #307b6b; }
  .metric-value { margin-top: 9px; color: #142236; font-size: 34px; line-height: 1.2; font-weight: 600; letter-spacing: -1px; font-variant-numeric: tabular-nums; }
  .metric-detail { margin-top: 9px; color: var(--muted); font-size: 10px; }
  .button { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 40px; padding: 10px 14px; border: 1px solid transparent; border-radius: 7px; font-size: 12px; font-weight: 500; }
  .button-primary { background: var(--turquoise); border-color: var(--turquoise); color: #052b26; }
  .button-primary:hover { background: #55c3ad; }
  .button-secondary { background: white; border-color: #dde5eb; color: #34465a; }
  .button-secondary:hover { background: #f2f7f8; }
}

@layer responsive {
  @media (max-width: 1020px) { .metric-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  @media (max-width: 760px) {
    .metric-grid { gap: 10px; }
    .metric-card { padding: 14px 12px; }
    .metric-value { font-size: 29px; }
    .panel { padding: 19px 17px; }
  }
}
```

## 5. Contrôles et états

Les filtres de type « Tous / En séance / Vie quotidienne » sont des boutons segmentés, avec un fond gris clair autour et un bouton blanc pour la sélection. Chaque bouton expose `aria-pressed`. Les statuts sont des libellés textuels, jamais une couleur seule.

```jsx
export function SegmentedControl({ label, value, options, onChange }) {
  return (
    <div className="segmented-control" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          type="button"
          key={option.value}
          className={value === option.value ? 'selected' : ''}
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

export function StatusBadge({ status }) {
  const active = status === 'active'
  return (
    <span className={`badge ${active ? 'badge-positive' : 'badge-review'}`}>
      <span className="status-dot" aria-hidden="true" />
      {active ? 'Actif' : 'À consulter'}
    </span>
  )
}
```

```css
@layer components {
  .segmented-control { display: inline-flex; gap: 3px; max-width: 100%; padding: 4px; border: 1px solid #e5eaef; border-radius: 8px; background: #f1f4f7; }
  .segmented-control button { min-height: 32px; padding: 7px 12px; border: 0; border-radius: 5px; background: transparent; color: #607084; font-size: 11px; white-space: nowrap; }
  .segmented-control button.selected { background: white; color: #213b51; box-shadow: 0 1px 4px #00142d12; }
  .badge { display: inline-flex; align-items: center; gap: 6px; padding: 4px 8px; border-radius: 5px; font-size: 10px; white-space: nowrap; }
  .badge-positive { background: #ecf7f2; color: #2c7e60; }
  .badge-review { background: #faf3e6; color: #8b651e; }
  .status-dot { width: 5px; height: 5px; border-radius: 50%; background: currentColor; }
}
```

Pour un état vide, utiliser un titre factuel et une action utile : « Aucun trajet sur cette période — Déplacez les poignées ou choisissez Période ». Les tableaux restent dans un conteneur avec `overflow-x: auto` sur mobile. Les panneaux modaux du front utilisent Radix Dialog pour gérer le clavier, Échap et le retour du focus au bouton d’ouverture.

## 6. Carte des trajets et période à deux poignées

La carte du dossier patient emploie un **plan SVG schématique** : fond vert-gris, rues blanches, noms de lieux discrets, tracés vert soutenu pour le parcours choisi et atténués pour les autres. La colonne de droite affiche les trajets de la période et permet d’en sélectionner un. Les positions ne sont pas des coordonnées GPS ; un autre site ne doit afficher un fond de carte géographique et une précision de trajet que s’il dispose de données réelles adaptées.

Le composant actuel propose « Aujourd’hui », « Hier », « Période » et deux `<input type="range">` superposés allant de `0` à `30`. Les bornes sont inclusives. La référence de la démo est le **8 octobre 2026**, pas la date système. Pour une application réelle, remplacez cette référence par la date métier appropriée et filtrez les trajets par **jour calendaire dans le fuseau voulu**, pas par simples blocs de 24 heures.

Extrait JavaScript autonome du comportement de période (les styles `.journey-range` figurent dans `src/styles.css`) :

```jsx
import { useState } from 'react'

const DAYS = 30

export function JourneyPeriod({ onChange }) {
  const [start, setStart] = useState(0)
  const [end, setEnd] = useState(DAYS)
  const mode = start === DAYS && end === DAYS
    ? 'today'
    : start === DAYS - 1 && end === DAYS - 1
      ? 'yesterday'
      : 'range'

  function update(nextStart, nextEnd) {
    setStart(nextStart)
    setEnd(nextEnd)
    onChange?.({ start: nextStart, end: nextEnd })
  }

  return (
    <div className="journey-map-period">
      <div className="journey-map-presets" role="group" aria-label="Période de la carte">
        {[
          ['today', 'Aujourd’hui', DAYS, DAYS],
          ['yesterday', 'Hier', DAYS - 1, DAYS - 1],
          ['range', 'Période', 0, DAYS],
        ].map(([key, label, first, last]) => (
          <button key={key} type="button" aria-pressed={mode === key}
            className={mode === key ? 'is-active' : ''}
            onClick={() => update(first, last)}>{label}</button>
        ))}
      </div>
      <div className={`journey-range ${start === end ? 'is-single-day' : ''}`}>
        <div className="journey-range-track" aria-hidden="true">
          <span style={{ left: `${start / DAYS * 100}%`, right: `${(DAYS - end) / DAYS * 100}%` }} />
        </div>
        <input aria-label="Début de période" type="range" min="0" max={DAYS} value={start}
          onChange={(event) => update(Math.min(Number(event.target.value), end), end)} />
        <input aria-label="Fin de période" type="range" min="0" max={DAYS} value={end}
          onChange={(event) => update(start, Math.max(Number(event.target.value), start))} />
      </div>
      <div className="journey-range-labels"><span>Il y a 30 jours</span><span>Aujourd’hui</span></div>
    </div>
  )
}
```

```css
@layer components {
  .journey-map-period {
    display: grid;
    grid-template-columns: minmax(250px, 1fr) minmax(250px, 1.3fr);
    gap: 8px 30px;
    padding: 16px 19px 13px;
    border: 1px solid #e9eeea;
    border-radius: 10px;
    background: #f8faf8;
  }
  .journey-map-presets { display: inline-flex; gap: 4px; flex-wrap: wrap; }
  .journey-map-presets button { padding: 7px 12px; border: 1px solid transparent; border-radius: 6px; background: transparent; color: #59716f; }
  .journey-map-presets button.is-active { border-color: #cce5d9; background: #e8f5ee; color: #116b60; }
  .journey-range { position: relative; grid-column: 1 / -1; height: 30px; }
  .journey-range-track { position: absolute; top: 13px; left: 8px; right: 8px; height: 5px; border-radius: 10px; background: #dbe5df; }
  .journey-range-track span { position: absolute; height: 5px; border-radius: inherit; background: #37ad93; }
  .journey-range input[type="range"] { position: absolute; inset: 0; width: 100%; height: 30px; margin: 0; appearance: none; background: transparent; pointer-events: none; }
  .journey-range input[type="range"]:last-child { z-index: 2; }
  .journey-range.is-single-day input[type="range"]:first-of-type { z-index: 3; }
  .journey-range input[type="range"]::-webkit-slider-runnable-track { height: 5px; background: transparent; }
  .journey-range input[type="range"]::-webkit-slider-thumb { width: 19px; height: 19px; margin-top: -7px; border: 3px solid white; border-radius: 50%; background: #168a75; appearance: none; pointer-events: auto; }
  .journey-range input[type="range"]::-moz-range-track { height: 5px; background: transparent; }
  .journey-range input[type="range"]::-moz-range-thumb { width: 13px; height: 13px; border: 3px solid white; border-radius: 50%; background: #168a75; pointer-events: auto; }
  .journey-range-labels { display: flex; justify-content: space-between; grid-column: 1 / -1; color: #84948c; font-size: 10px; }
  .journey-map-layout { display: grid; grid-template-columns: minmax(0, 1.55fr) minmax(250px, 1fr); gap: 16px; }
  .journey-map-canvas { overflow: hidden; min-height: 342px; border: 1px solid #dce6df; border-radius: 10px; background: #eef3f0; }
  .map-route-selected { fill: none; stroke: #087f70; stroke-width: 8; stroke-linecap: round; stroke-linejoin: round; }
}

@layer responsive {
  @media (max-width: 1020px) { .journey-map-layout { grid-template-columns: minmax(0, 1fr); } }
  @media (max-width: 760px) { .journey-map-period { grid-template-columns: minmax(0, 1fr); padding: 12px; } }
}
```

Pour les graphiques, le front utilise **Recharts** avec une grille très légère (`#edf0f3`), des axes gris (`#657286`), un tracé vert (`#239b85`) et une surface vert pâle (`#eaf8f4`). Le graphique a un libellé accessible et un tableau de données sous un `<details>`.

## 7. Accessibilité et comportement

- Conserver le lien « Aller au contenu » et un `<main>` identifiable.
- Utiliser `aria-pressed` pour les filtres et un libellé distinct sur chaque poignée du curseur.
- Garder un contour de focus visible (`#259c86`, 3px) ; les icônes décoratives sont `aria-hidden`.
- Donner un état vide aux tableaux, graphiques et cartes, et un libellé textuel à tous les statuts.
- Prévoir `prefers-reduced-motion: reduce` pour annuler animations et transitions.
- Sur mobile, empiler les panneaux sous `760px` et garder les tableaux défilants horizontalement, sans débordement de page.

## 8. Fichiers source et adaptation

| Besoin | Fichier du projet LOOKi |
| --- | --- |
| Tous les styles et media queries exacts | [`src/styles.css`](src/styles.css) |
| Composants `Panel`, `MetricCard`, `SegmentedControl`, `Drawer` | [`src/components/ui.tsx`](src/components/ui.tsx) |
| Navigation et structure de page | [`src/App.tsx`](src/App.tsx) |
| Carte et filtre de période complets | [`src/components/JourneyMap.tsx`](src/components/JourneyMap.tsx) |
| Graphiques | [`src/components/Charts.tsx`](src/components/Charts.tsx) |
| Dépendances exactes | [`package.json`](package.json) |

Pour reprendre fidèlement la DA sur un autre site, copier d’abord la police, les variables et le squelette de page ; ensuite les panneaux, les boutons et les contrôles. Remplacer les textes et données de démonstration par ceux du nouveau produit, tout en conservant la même hiérarchie visuelle.
