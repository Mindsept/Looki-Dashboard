import { lazy, Suspense, useEffect } from 'react'
import { Link, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import {
  CalendarDays,
  ChevronRight,
  Glasses,
  LayoutDashboard,
  MessageSquareText,
  ShieldCheck,
  Users,
} from 'lucide-react'
import { formatDate } from './data/domain'
import { useLooki } from './data/store'
import { Login } from './components/ClinicalForms'
import { EmptyState } from './components/ui'

const Dashboard = lazy(() => import('./pages/Dashboard'))
const Patients = lazy(() => import('./pages/Patients'))
const PatientDetail = lazy(() => import('./pages/PatientDetail'))
const Sessions = lazy(() => import('./pages/Sessions'))
const Assistant = lazy(() => import('./pages/Assistant'))

function App() {
  const { patients, referenceDate, ready, error, refresh, account, refreshing } = useLooki()
  const dataState = ready ? 'ready' : error ? 'error' : 'loading'
  const location = useLocation()
  const section = location.pathname.startsWith('/patients')
    ? 'Patients'
    : location.pathname.startsWith('/seances')
      ? 'Séances'
      : location.pathname.startsWith('/assistant') ? 'Assistant' : 'Tableau de bord'
  useEffect(() => {
    document.title = `${section} | LOOKi Professionnels`
    document.getElementById('main-content')?.focus({ preventScroll: true })
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [location.pathname, section])


  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Aller au contenu
      </a>
      <aside className="sidebar">
        <Link className="brand" to="/" aria-label="LOOKi, accueil">
          <span className="brand-name">
            LOOK<span className="brand-i">i</span>
            <Glasses size={22} strokeWidth={1.6} aria-hidden="true" />
          </span>
          <span className="brand-subtitle">ESPACE PROFESSIONNEL</span>
        </Link>
        <div className="workspace">
          <span className="workspace-mark">CR</span>
          <div>
            <strong>Centre de rééducation</strong>
            <span>Espace de suivi LOOKi</span>
          </div>
        </div>
        <p className="nav-label">VOTRE ESPACE</p>
        <nav className="main-nav" aria-label="Navigation principale">
          <NavLink to="/" end>
            <LayoutDashboard size={19} strokeWidth={1.7} aria-hidden="true" />
            <span>Tableau de bord</span>
          </NavLink>
          <NavLink to="/patients">
            <Users size={19} strokeWidth={1.7} aria-hidden="true" />
            <span>Patients</span>
            <span className="nav-count">{dataState === 'ready' ? patients.length : '—'}</span>
          </NavLink>
          <NavLink to="/seances">
            <CalendarDays size={19} strokeWidth={1.7} aria-hidden="true" />
            <span>Séances</span>
          </NavLink>
          <NavLink to="/assistant">
            <MessageSquareText size={19} strokeWidth={1.7} aria-hidden="true" />
            <span>Assistant</span>
          </NavLink>
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-note">
            <ShieldCheck size={20} aria-hidden="true" />
            <p>
              Un regard sur les parcours.
              <br />
              <span>Du temps pour accompagner.</span>
            </p>
          </div>
          <div className="professional">
            <span className="professional-avatar">EQ</span>
            <div>
              <strong>{account?.name ?? 'Équipe de rééducation'}</strong>
              <span>{account?.role === 'reader' ? 'Accès en lecture' : 'Accès professionnel'}</span>
            </div>
          </div>
        </div>
      </aside>
      <div className="app-main">
        <header className="topbar">
          <div className="breadcrumbs">
            <span>Espace professionnel</span>
            <ChevronRight size={13} aria-hidden="true" />
            <strong>{section}</strong>
          </div>
          <div className="topbar-right">
            <span className="demo-indicator">
              <span />
              {account?.demo ? 'Données de démonstration' : 'Suivi connecté'}
            </span>
            <span className="topbar-date">
              {formatDate(referenceDate, {
                day: 'numeric',
                month: 'long',
                year: 'numeric',
              })}
            </span>
          </div>
        </header>
        <main id="main-content" tabIndex={-1} className="main-content">
          {ready && error && <p role="alert" className="data-notice">Actualisation impossible : {error.message}</p>}
          {ready && <button type="button" className="text-link refresh-data" onClick={() => void refresh()} disabled={refreshing}>{refreshing ? 'Actualisation…' : 'Actualiser les données'}</button>}
          {dataState === 'loading' ? (
            <div className="loading-state" role="status">Chargement des données du suivi…</div>
          ) : dataState === 'error' ? (
            <div className="backend-error" role="alert">
              {error && 'status' in error && error.status === 401 ? <Login /> : <>
              <h1>Service de suivi indisponible</h1>
              <p>Impossible de charger les dossiers depuis le serveur. Vérifiez qu’il est démarré, puis réessayez.</p>
              <button className="button button-primary" type="button" onClick={() => {
                void refresh()
              }}>Réessayer</button></>}
            </div>
          ) : <Suspense
            fallback={
              <div className="loading-state" role="status">
                Chargement de votre espace…
              </div>
            }
          >
            <Routes>
              <Route path="/" element={<Dashboard />} />
              <Route path="/patients" element={<Patients />} />
              <Route path="/patients/:id" element={<PatientDetail />} />
              <Route path="/seances" element={<Sessions />} />
              <Route path="/assistant" element={<Assistant />} />
              <Route
                path="*"
                element={
                  <EmptyState
                    title="Page introuvable"
                    description="Retrouvez les dossiers et séances depuis votre tableau de bord."
                    action={
                      <Link to="/" className="button button-primary">
                        Retour au tableau de bord
                      </Link>
                    }
                  />
                }
              />
            </Routes>
          </Suspense>}
          <footer className="main-footer">
            <span>LOOKi · Accompagner les parcours, au quotidien.</span>
            <span>{account?.demo ? 'Démo fictive · Référence au ' : 'Suivi · Date du '} {formatDate(referenceDate, { day: 'numeric', month: 'long', year: 'numeric' })}</span>
          </footer>
        </main>
      </div>
    </div>
  )
}

export default App
