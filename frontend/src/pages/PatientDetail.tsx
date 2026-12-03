import { allPages, eventLabels } from '../data/api'
import type { ActivityEvent } from '../data/api-types'
import { ClinicalActions, EditGoal, EditObservation } from '../components/ClinicalForms'
import { PatientTraceMap } from '../components/PatientTraceMap'
import { useLooki, usePatientSummary } from '../data/store'
import { useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft,
  ArrowUpRight,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  Clock3,
  Info,
  MapPin,
  MessageCircle,
  Route,
  Target,
  Triangle,
  Volume2,
  Waypoints,
} from 'lucide-react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { categoryLabels, contextLabels, formatDate, formatNumber, getCategoryDistribution, getMetrics, goalStatusLabels, type Context, type Journey } from '../data/domain'
import { confidenceLabels, difficultyLabels, getHabitMetrics, getRequestedAssistanceTrend, getRouteComparisons, humanHelpLabels, type FunctionalObservation } from '../data/domain'
import { AssistanceChart, EventDistribution } from '../components/Charts'
import { JourneyMap } from '../components/JourneyMap'
import {
  Drawer,
  EmptyState,
  MetricCard,
  PageHeading,
  Panel,
  PatientAvatar,
  SegmentedControl,
  StatusBadge,
} from '../components/ui'

const generationLabels = {
  accepted: 'Demande admise',
  generating: 'Réponse en cours de génération',
  completed: 'Réponse générée',
  failed: 'Génération échouée',
  cancelled: 'Génération annulée',
  unavailable: 'Scène indisponible',
}
const playbackLabels = { playing: 'Lecture démarrée', finished: 'Lecture terminée', interrupted: 'Lecture interrompue' }

function ObservationSummary({
  observation,
}: {
  observation: FunctionalObservation
}) {
  return (
    <div className="functional-observation">
      <div className="observation-heading">
        <h3>{observation.activity}</h3>
        <EditObservation observation={observation} />
        <time dateTime={observation.date}>{formatDate(observation.date)}</time>
      </div>
      <dl className="functional-values">
        <div>
          <dt>Réalisation de l’activité</dt>
          <dd>{observation.completed === null ? 'Non évaluée' : observation.completed ? 'Réalisée' : 'À poursuivre'}</dd>
        </div>
        <div>
          <dt>Aide humaine</dt>
          <dd>{humanHelpLabels[observation.humanHelp]}</dd>
        </div>
        <div>
          <dt>Difficulté déclarée</dt>
          <dd>{difficultyLabels[observation.difficulty]}</dd>
        </div>
        <div>
          <dt>Confiance exprimée</dt>
          <dd>{confidenceLabels[observation.confidence]}</dd>
        </div>
      </dl>
      <div className="observation-feedback-grid">
        <div className="patient-feedback">
          <span>Retour du patient</span>
          <p>« {observation.patientFeedback} »</p>
        </div>
        <div className="clinician-note">
          <span>Observation du soignant</span>
          <p>{observation.clinicianNote}</p>
        </div>
      </div>
      <p className="observation-source">
        Renseigné en séance à partir de l’observation du soignant et du retour
        du patient.
      </p>
    </div>
  )
}

function JourneyDetails({
  journey,
  onClose,
}: {
  journey: Journey
  onClose: () => void
}) {
  const [events, setEvents] = useState<ActivityEvent[] | null>(null)
  const [eventsError, setEventsError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    allPages<ActivityEvent>(`/api/v1/dashboard/journeys/${journey.id}/events`, {}, controller.signal)
      .then(items => setEvents(items.toSorted((a, b) => Date.parse(a.occurred_at) - Date.parse(b.occurred_at))))
      .catch((error: Error) => { if (!controller.signal.aborted) setEventsError(error.message) })
    return () => controller.abort()
  }, [journey.id])

  return (
    <Drawer
      title="Détail du déplacement"
      subtitle={`${formatDate(journey.date, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })} · ${contextLabels[journey.context]}`}
      onClose={onClose}
    >
      <div className="drawer-location">
        <MapPin size={16} aria-hidden="true" />
        <span>{journey.location}</span>
      </div>
      <div className="drawer-summary-grid">
        <div>
          <span>Durée</span>
          <strong>
            {formatNumber(journey.durationMinutes)} <small>min</small>
          </strong>
        </div>
        <div>
          <span>Distance</span>
          <strong>
            {formatNumber(journey.distanceKm)} <small>km</small>
          </strong>
        </div>
        <div>
          <span>Événements</span>
          <strong>{events?.length ?? journey.eventCount}</strong>
        </div>
      </div>
      <section className="drawer-section">
        <div className="drawer-section-title">
          <Volume2 size={17} aria-hidden="true" />
          <h3>Demandes et alertes émises</h3>
        </div>
        <div className="assistance-breakdown">
          <div>
            <span>Signaux automatiques</span>
            <strong>{formatNumber(journey.automaticAssistances)}</strong>
          </div>
          <div>
            <span>Demandes volontaires du patient</span>
            <strong>{formatNumber(journey.requestedAssistances)}</strong>
          </div>
        </div>
        {journey.syncIssue && <p className="muted drawer-section-description" role="status">{journey.syncIssue}</p>}
      </section>
      <PatientTraceMap journeyId={journey.id} simulated={journey.sourceMode === 'simulated'} />
      <section className="drawer-section">
        <h3>Chronologie du trajet</h3>
        <p className="muted drawer-section-description">
          Les situations enregistrées, dans l’ordre du déplacement.
        </p>
        {eventsError ? <p role="alert">{eventsError}</p> : events === null ? (
          <p role="status">Chargement de la chronologie…</p>
        ) : events.length ? (
          <ol className="journey-timeline">
            {events.map((event) => {
              const isAlert = event.kind === 'alert_emitted'
              const EventIcon = isAlert ? Triangle : event.request_id ? MessageCircle : Waypoints
              const label = event.playback ? playbackLabels[event.playback.state]
                : event.generation_status ? generationLabels[event.generation_status]
                : isAlert ? categoryLabels.obstacle : eventLabels[event.kind]
              return (
                <li className="timeline-event" key={event.id}>
                  <span className="timeline-icon">
                    <EventIcon size={17} aria-hidden="true" />
                  </span>
                  <div className="timeline-content">
                    <div className="timeline-event-heading">
                      <strong>{label}{event.simulated === true ? ' · simulé' : event.simulated === null ? ' · source inconnue' : ''}</strong>
                      <time dateTime={event.occurred_at}>
                        {formatDate(event.occurred_at, {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </time>
                    </div>
                    {event.description && <p>{event.description}</p>}
                    {isAlert && <div className="voice-indication">
                      <Volume2 size={14} aria-hidden="true" />
                      <span>Émission enregistrée · lecture non déduite</span>
                    </div>}
                  </div>
                </li>
              )
            })}
          </ol>
        ) : (
          <EmptyState
            title="Aucun événement enregistré"
            description="Aucun événement synchronisé pour ce déplacement."
          />
        )}
      </section>
      <p className="drawer-disclaimer">
        <Info size={15} aria-hidden="true" />
        {journey.sourceMode === 'simulated' ? 'Trajet et événements simulés.' : 'Données de collecte du backend.'}
      </p>
    </Drawer>
  )
}

export default function PatientDetail() {
  const { getPatient, getPatientJourneys, getPreparation, relativeDate, getFunctionalHistory, referenceDate } = useLooki()

  const { id = '' } = useParams()
  const { hash } = useLocation()
  const [period, setPeriod] = useState<'7' | '30'>('30')
  const [context, setContext] = useState<'all' | Context>('all')
  const [selectedJourney, setSelectedJourney] = useState<Journey | null>(null)
  const [preparing, setPreparing] = useState(false)
  const serverSummary = usePatientSummary(id, Number(period), context)
  const patient = getPatient(id)
  const hasPatient = !!patient
  useEffect(() => {
    if (!hasPatient || !['#journey-map-title', '#objectifs', '#autonomie'].includes(hash)) return
    const frame = requestAnimationFrame(() => document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' }))
    return () => cancelAnimationFrame(frame)
  }, [hasPatient, id, hash])
  const filteredJourneys = useMemo(
    () => getPatientJourneys(id, Number(period), context),
    [id, period, context, getPatientJourneys],
  )
  const metrics = useMemo(
    () => getMetrics(filteredJourneys),
    [filteredJourneys],
  )
  const assistanceTrend = useMemo(
    () => getRequestedAssistanceTrend(filteredJourneys, Number(period), referenceDate),
    [filteredJourneys, period, referenceDate],
  )
  const distribution = useMemo(
    () => getCategoryDistribution(filteredJourneys),
    [filteredJourneys],
  )
  const habits = useMemo(
    () => getHabitMetrics(filteredJourneys, Number(period)),
    [filteredJourneys, period],
  )
  const functionalHistory = useMemo(
    () => getFunctionalHistory(id, Number(period)),
    [id, period, getFunctionalHistory],
  )
  const comparisons = useMemo(
    () =>
      getRouteComparisons(filteredJourneys).filter(
        (comparison) =>
          comparison.journeys >= 2 &&
          comparison.previousRequests !== null &&
          comparison.recentRequests !== null,
      ),
    [filteredJourneys],
  )

  if (!patient) {
    return (
      <EmptyState
        title="Dossier introuvable"
        description="Ce dossier est absent ou inaccessible avec vos autorisations."
        action={
          <Link className="button button-secondary" to="/patients">
            Retour aux patients
          </Link>
        }
      />
    )
  }

  const lastJourney = getPatientJourneys(id)[0]
  const preparation = getPreparation(id)
  const ongoingGoals = preparation.goals.filter(
    (goal) => goal.status !== 'achieved',
  )
  const latestObservation = functionalHistory[0]
  const preparationObservation = getFunctionalHistory(id)[0]

  return (
    <div className="page-stack">
      <Link className="back-link" to="/patients">
        <ArrowLeft size={16} aria-hidden="true" />
        Tous les patients
      </Link>
      <PageHeading
        eyebrow="Dossier patient"
        title={patient.label}
        description="Suivez les objectifs du quotidien et les observations de séance pour préparer l’accompagnement."
        action={
          <div className="patient-heading-actions">
            <Link to={`/assistant?patient=${id}`} className="button button-secondary">
              <MessageCircle size={17} aria-hidden="true" />
              Interroger ce dossier
            </Link>
            <button
            type="button"
            className="button button-primary"
            onClick={() => setPreparing(true)}
          >
            <CalendarDays size={17} aria-hidden="true" />
            Préparer la séance
            </button>
          </div>
        }
      />
      <div className="patient-status-line">
        <PatientAvatar patient={patient} small />
        <StatusBadge status={patient.status} />
        <span className="muted">
          Dernière activité :{' '}
          {lastJourney ? relativeDate(lastJourney.date) : 'aucune activité'}
        </span>
      </div>

      <JourneyMap patientId={id} onOpenJourney={setSelectedJourney} />

      <ClinicalActions patientId={patient.id} />
      <div className="detail-filters">
        <SegmentedControl
          label="Période du suivi"
          value={period}
          options={[
            { value: '7', label: '7 jours' },
            { value: '30', label: '30 jours' },
          ]}
          onChange={setPeriod}
        />
        <SegmentedControl
          label="Contexte"
          value={context}
          options={[
            { value: 'all', label: 'Tous' },
            { value: 'session', label: 'En séance' },
            { value: 'daily', label: 'Vie quotidienne' },
          ]}
          onChange={setContext}
        />
      </div>

      {serverSummary.error && <p role="alert" className="data-notice">{serverSummary.error}</p>}
      <p className="data-notice">{serverSummary.data?.coverage_status === 'complete' ? 'Collecte complète sur les trajets enregistrés.' : 'Collecte partielle ou inconnue : — indique une mesure non disponible.'}</p>
      <div className="metric-grid metric-grid-three">
        <MetricCard
          label="Déplacements"
          value={serverSummary.data?.included_journeys ?? (serverSummary.error ? '—' : '…')}
          detail={`Sur les ${period} derniers jours`}
          icon={Route}
        />
        <MetricCard
          label="Temps de déplacement"
          value={
            <>
              {formatNumber(serverSummary.data?.active_duration_seconds == null ? null : serverSummary.data.active_duration_seconds / 60, 0)} <small>min</small>
            </>
          }
          detail="Durée totale des trajets sélectionnés"
          icon={Clock3}
        />
        <MetricCard
          label="Jours actifs"
          value={serverSummary.data?.active_days ?? '—'}
          detail={`Vie quotidienne uniquement · sur ${period} jours`}
          icon={CalendarDays}
        />
      </div>

      <Panel
        id="objectifs"
        title="Objectifs de rééducation"
        description="Objectifs du quotidien définis et suivis manuellement par le soignant."
        action={<Target size={20} className="muted" aria-hidden="true" />}
        className="daily-goals-panel"
      >
        <ul className="goal-list">
          {patient.goals.map((goal) => (
            <li key={goal.id} className="goal-row">
              <div>
                <h3>{goal.title}</h3>
                <p>{goal.observation}</p>
              </div>
              <EditGoal patientId={patient.id} goal={goal} />
              <span className={`goal-badge goal-badge-${goal.status}`}>
                {goalStatusLabels[goal.status]}
              </span>
            </li>
          ))}
        </ul>
      </Panel>

      <Panel
        id="autonomie"
        title="Autonomie et confiance"
        description={`Observations de séance sur les ${period} derniers jours, indépendantes du filtre de contexte.`}
        className="functional-panel"
      >
        {latestObservation ? (
          <>
            <div className="observation-latest-label">
              Dernière observation sur la période
            </div>
            <ObservationSummary observation={latestObservation} />
            <div className="observation-history">
              <h3>Historique des observations</h3>
              {functionalHistory.map((observation) => (
                <details
                  className="observation-history-item"
                  key={observation.id}
                >
                  <summary>
                    <time dateTime={observation.date}>
                      {formatDate(observation.date)}
                    </time>
                    <span>{observation.activity}</span>
                    <span className="observation-completed">
                      {observation.completed === null ? 'Non évaluée' : observation.completed ? 'Réalisée' : 'À poursuivre'}
                    </span>
                    <ChevronDown size={16} aria-hidden="true" />
                  </summary>
                  <ObservationSummary observation={observation} />
                </details>
              ))}
            </div>
          </>
        ) : (
          <EmptyState
            title="Aucune observation sur cette période"
            description="Sélectionnez 30 jours pour consulter les observations des séances précédentes."
          />
        )}
      </Panel>

      <Panel
        title="Habitudes de déplacement"
        description={`Déplacements en vie quotidienne sur les ${period} derniers jours, dans le contexte sélectionné.`}
        className="habits-panel"
      >
        {habits.dailyJourneys ? (
          <>
            <dl className="habit-grid">
              <div>
                <dt>Temps en vie quotidienne</dt>
                <dd>
                  {formatNumber(habits.totalMinutes, 0)} <small>min</small>
                </dd>
                <span>
                  {formatNumber(habits.averageMinutes, 1)} min par trajet en
                  moyenne
                </span>
              </div>
              <div>
                <dt>Jours actifs</dt>
                <dd>
                  {habits.activeDays} <small>jours</small>
                </dd>
                <span>{habits.dailyJourneys} déplacements enregistrés</span>
              </div>
              <div>
                <dt>Fréquence observée</dt>
                <dd>
                  {formatNumber(habits.weeklyFrequency, 1)}{' '}
                  <small>jours / semaine</small>
                </dd>
                <span>Moyenne sur les {period} jours sélectionnés</span>
              </div>
              <div>
                <dt>Parcours distincts</dt>
                <dd>{habits.uniqueRoutes}</dd>
                <span>Environnements familiers ou nouveaux</span>
              </div>
            </dl>
            <div className="habit-environments">
              <span>
                <strong>{habits.familiarJourneys}</strong> trajets en
                environnement familier
              </span>
              <span>
                <strong>{habits.newJourneys}</strong> trajets en nouvel
                environnement
              </span>
            </div>
            <p className="habit-note">
              Ces habitudes servent de support à la discussion avec le patient
              pendant la séance.
            </p>
          </>
        ) : (
          <EmptyState
            title="Aucun déplacement en vie quotidienne"
            description="Sélectionnez le contexte Tous ou Vie quotidienne et ajustez la période pour consulter les habitudes."
          />
        )}
      </Panel>

      <Panel
        title="Demandes d’assistance sur parcours comparables"
        description="Moyenne des demandes volontaires par trajet, pour un même parcours et un même contexte."
        className="comparison-panel"
      >
        {comparisons.length ? (
          <div
            className="table-wrap"
            tabIndex={0}
            role="region"
            aria-label="Comparaison des demandes volontaires par parcours"
          >
            <table className="data-table comparison-table">
              <thead>
                <tr>
                  <th scope="col">Parcours</th>
                  <th scope="col">Contexte</th>
                  <th scope="col">Premiers trajets</th>
                  <th scope="col">Trajets récents</th>
                  <th scope="col">Déplacements</th>
                </tr>
              </thead>
              <tbody>
                {comparisons.map((comparison) => (
                  <tr key={comparison.key}>
                    <td>
                      <strong>{comparison.label}</strong>
                      <span className="table-subtext">
                        Du {formatDate(comparison.firstDate)} au{' '}
                        {formatDate(comparison.lastDate)}
                      </span>
                    </td>
                    <td>
                      <span
                        className={`context-badge context-badge-${comparison.context}`}
                      >
                        {contextLabels[comparison.context]}
                      </span>
                    </td>
                    <td>
                      <strong>
                        {formatNumber(comparison.previousRequests ?? 0, 1)}
                      </strong>
                      <span className="table-subtext">
                        demandes / trajet ·{' '}
                        {Math.floor(comparison.journeys / 2)} {Math.floor(comparison.journeys / 2) > 1 ? 'trajets' : 'trajet'}
                      </span>
                    </td>
                    <td>
                      <strong>
                        {formatNumber(comparison.recentRequests ?? 0, 1)}
                      </strong>
                      <span className="table-subtext">
                        demandes / trajet · {Math.ceil(comparison.journeys / 2)}{' '}
                        {Math.ceil(comparison.journeys / 2) > 1 ? 'trajets' : 'trajet'}
                      </span>
                    </td>
                    <td>{comparison.journeys}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            title="Pas encore de parcours comparable"
            description="Il faut au moins deux trajets sur un même parcours et dans un même contexte pour afficher cette comparaison."
          />
        )}
        <p className="comparison-note">
          Moins de demandes ne suffit pas à conclure à un gain d’autonomie.
          Cette comparaison est à discuter avec le patient.
        </p>
      </Panel>

      <Panel
        title="Demandes volontaires dans le temps"
        description={`Nombre de demandes d’assistance exprimées par le patient sur les ${period} derniers jours.`}
        className="requested-trend-panel"
      >
        {filteredJourneys.length ? (
          <AssistanceChart data={assistanceTrend} />
        ) : (
          <EmptyState
            title="Aucune demande à afficher"
            description="Aucun déplacement ne correspond aux filtres sélectionnés."
          />
        )}
      </Panel>

      <details className="events-section">
        <summary>
          <div>
            <h2>Événements et difficultés rencontrées</h2>
            <p>
              Informations complémentaires sur les situations détectées pendant
              les trajets.
            </p>
          </div>
          <ChevronDown size={20} aria-hidden="true" />
        </summary>
        <div className="events-section-content">
          <div className="grid-two patient-chart-grid">
            <Panel
              title="Situations détectées"
              description={`${metrics.events} événements enregistrés sur la période`}
            >
              {metrics.events ? (
                <EventDistribution data={distribution} />
              ) : (
                <EmptyState
                  title="Aucun événement à afficher"
                  description="Ajustez la période ou le contexte pour consulter les événements."
                />
              )}
            </Panel>
            <Panel
              title="Signaux et retours sur les trajets"
              description="Les signaux automatiques complètent les observations de séance."
            >
              <div className="event-context-summary">
                <Volume2 size={22} aria-hidden="true" />
                <strong>{formatNumber(metrics.automaticAssistances)}</strong>
                <span>alertes automatiques émises sur la période</span>
              </div>
              <p className="event-context-note">
                Les obstacles sont des détections ; leur nombre ne mesure pas
                des collisions évitées.
              </p>
              <p className="event-context-note">
                Les difficultés déclarées, l’aide humaine et la confiance sont
                renseignées dans les observations de séance ci-dessus.
              </p>
            </Panel>
          </div>
          <Panel
            title="Historique des déplacements"
            description="Explorez un trajet pour consulter ses événements et leur provenance."
            action={
              <span className="count-label">
                {filteredJourneys.length} trajets
              </span>
            }
            className="history-panel"
          >
            {filteredJourneys.length ? (
              <div
                className="table-wrap"
                tabIndex={0}
                role="region"
                aria-label="Historique des déplacements"
              >
                <table className="data-table journey-table">
                  <thead>
                    <tr>
                      <th scope="col">Date</th>
                      <th scope="col">Contexte</th>
                      <th scope="col">Durée</th>
                      <th scope="col">Distance</th>
                      <th scope="col">Événements</th>
                      <th scope="col">Demandées</th>
                      <th scope="col">Automatiques</th>
                      <th scope="col">
                        <span className="sr-only">Détail</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredJourneys.map((journey) => (
                      <tr key={journey.id}>
                        <td>
                          <strong className="table-date">
                            {formatDate(journey.date)}
                          </strong>
                          <span className="table-subtext">
                            {formatDate(journey.date, {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </td>
                        <td>
                          <span
                            className={`context-badge context-badge-${journey.context}`}
                          >
                            {contextLabels[journey.context]}
                          </span>
                        </td>
                        <td>
                          {formatNumber(journey.durationMinutes)}
                          <span className="table-unit"> min</span>
                        </td>
                        <td>
                          {formatNumber(journey.distanceKm)}
                          <span className="table-unit"> km</span>
                        </td>
                        <td>{journey.eventCount}</td>
                        <td>{formatNumber(journey.requestedAssistances)}</td>
                        <td>{formatNumber(journey.automaticAssistances)}</td>
                        <td>
                          <button
                            type="button"
                            className="text-link table-link"
                            onClick={() => setSelectedJourney(journey)}
                            aria-label={`Voir le déplacement du ${formatDate(journey.date)}`}
                          >
                            Voir le détail
                            <ArrowUpRight size={15} aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState
                title="Aucun déplacement sur cette période"
                description="Sélectionnez 30 jours ou un autre contexte pour retrouver les trajets du patient."
                action={
                  <button
                    type="button"
                    className="button button-secondary"
                    onClick={() => {
                      setPeriod('30')
                      setContext('all')
                    }}
                  >
                    Afficher tous les trajets
                  </button>
                }
              />
            )}
          </Panel>
        </div>
      </details>

      {selectedJourney && (
        <JourneyDetails
          key={selectedJourney.id}
          journey={selectedJourney}
          onClose={() => setSelectedJourney(null)}
        />
      )}

      {preparing && (
        <Drawer
          title="Préparer la séance"
          subtitle={patient.label}
          onClose={() => setPreparing(false)}
        >
          <div className="preparation-intro">
            <PatientAvatar patient={patient} />
            <div>
              <strong>{patient.label}</strong>
              <span>
                {preparation.lastSession
                  ? `Dernière séance le ${formatDate(preparation.lastSession.date)}`
                  : 'Aucune séance précédente'}
              </span>
            </div>
          </div>
          <section className="drawer-section">
            <div className="drawer-section-title">
              <Target size={17} aria-hidden="true" />
              <h3>Objectifs en cours</h3>
            </div>
            <ul className="preparation-goals">
              {ongoingGoals.map((goal) => (
                <li key={goal.id}>
                  <strong>{goal.title}</strong>
                  <span className={`goal-badge goal-badge-${goal.status}`}>
                    {goalStatusLabels[goal.status]}
                  </span>
                  <p>{goal.observation}</p>
                </li>
              ))}
            </ul>
            {!ongoingGoals.length && (
              <p className="muted">Les objectifs actuels sont tous atteints.</p>
            )}
          </section>
          <section className="drawer-section">
            <h3>Dernier retour de séance</h3>
            {preparationObservation ? (
              <ObservationSummary observation={preparationObservation} />
            ) : (
              <p className="muted">Aucune observation de séance renseignée.</p>
            )}
          </section>
          <section className="drawer-section preparation-activity">
            <h3>Activité depuis la dernière séance</h3>
            <div className="preparation-metrics">
              <div>
                <Route size={18} aria-hidden="true" />
                <strong>{preparation.metrics.journeys}</strong>
                <span>déplacements</span>
              </div>
              <div>
                <Volume2 size={18} aria-hidden="true" />
                <strong>{formatNumber(preparation.metrics.requestedAssistances)}</strong>
                <span>demandes volontaires</span>
              </div>
            </div>
            <p className="preparation-auto-signals">
              {formatNumber(preparation.metrics.automaticAssistances)} alertes émises
              automatiques enregistrées séparément.
            </p>
            <ul className="fact-list">
              {preparation.facts.map((fact) => (
                <li key={fact}>
                  <ChevronRight size={16} aria-hidden="true" />
                  <span>{fact}</span>
                </li>
              ))}
            </ul>
          </section>
          <section className="drawer-section discussion-section">
            <div className="drawer-section-title">
              <MessageCircle size={17} aria-hidden="true" />
              <h3>Pistes à aborder</h3>
            </div>
            <ol className="suggestions-list">
              {preparation.suggestions.map((suggestion) => (
                <li key={suggestion}>{suggestion}</li>
              ))}
            </ol>
          </section>
          <p className="drawer-disclaimer">
            <Info size={16} aria-hidden="true" />
            Synthèse illustrative à vérifier par le professionnel.
          </p>
        </Drawer>
      )}
    </div>
  )
}
