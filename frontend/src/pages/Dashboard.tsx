import { useLooki } from '../data/store'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  CalendarDays,
  ChevronRight,
  Clock3,
  Footprints,
  Route,
  Target,
  Users,
} from 'lucide-react'
import { formatDate, goalStatusLabels } from '../data/domain'
import { confidenceLabels, getHabitMetrics, humanHelpLabels } from '../data/domain'
import { MetricCard, PageHeading, Panel, PatientAvatar } from '../components/ui'
import { ActivityChart } from '../components/Charts'

export default function Dashboard() {
  const { getNextSession, getPatient, getPatientJourneys, getWeeklyActivity, patients, relativeDate, sessions, getFunctionalHistory, summaries } = useLooki()

  const periodJourneys = patients.flatMap(p => getPatientJourneys(p.id, 30))
  const habits = getHabitMetrics(periodJourneys, 30)
  const ongoingGoals = patients.flatMap((patient) =>
    patient.goals.filter((goal) => goal.status !== 'achieved'),
  )
  const upcoming = sessions
    .filter((session) => session.status === 'upcoming')
    .sort((a, b) => a.date.localeCompare(b.date))
  const review = patients.filter((patient) => patient.status === 'review')
  const latestObservations = patients
    .flatMap((patient) => getFunctionalHistory(patient.id).slice(0, 1))
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 4)
  const next = upcoming[0]
  const nextPatient = next ? getPatient(next.patientId) : undefined

  return (
    <>
      <PageHeading
        eyebrow="ACCOMPAGNER LE QUOTIDIEN"
        title="Vue d’ensemble"
        description="Les objectifs de vos patients, leurs habitudes et les prochains échanges en séance."
        action={
          <span className="period-label">
            <CalendarDays size={16} aria-hidden="true" />
            30 derniers jours
          </span>
        }
      />
      <div className="metric-grid">
        <MetricCard
          label="Patients suivis"
          value={patients.length}
          detail={`${review.length} dossiers à consulter`}
          icon={Users}
        />
        <MetricCard
          label="Trajets au quotidien"
          value={Object.values(summaries).reduce((n,s) => n + (s.daily_journeys ?? 0), 0)}
          detail="Déplacements hors séance"
          icon={Footprints}
        />
        <MetricCard
          label="Temps au quotidien"
          value={
            <>
              {habits.totalMinutes === null ? '—' : Math.floor(habits.totalMinutes / 60)} <small>h</small>{' '}
              {habits.totalMinutes === null ? '—' : Math.round(habits.totalMinutes % 60)} <small>min</small>
            </>
          }
          detail="Durée des déplacements enregistrés"
          icon={Clock3}
        />
        <MetricCard
          label="Objectifs en cours"
          value={ongoingGoals.length}
          detail="Définis avec les patients"
          icon={Target}
        />
      </div>
      <div className="dashboard-upper">
        <Panel
          title="Les objectifs au cœur du suivi"
          description="Des activités concrètes à reprendre lors des prochaines séances"
          action={<span className="source-tag">Suivi du soignant</span>}
          className="center-goals-panel"
        >
          <div className="center-goal-list">
            {review.map((patient) => {
              const goal = patient.goals.find(
                (item) => item.status !== 'achieved',
              )
              if (!goal) return null
              return (
                <Link
                  className="center-goal"
                  to={`/patients/${patient.id}`}
                  key={patient.id}
                >
                  <PatientAvatar patient={patient} />
                  <div>
                    <span className="center-goal-patient">{patient.label}</span>
                    <strong>{goal.title}</strong>
                    <p>{goal.observation}</p>
                  </div>
                  <span className={`goal-badge goal-badge-${goal.status}`}>
                    {goalStatusLabels[goal.status]}
                  </span>
                  <ChevronRight size={16} aria-hidden="true" />
                </Link>
              )
            })}
          </div>
          <p className="section-note">
            Les progrès sont appréciés par le professionnel, avec le patient,
            dans les situations travaillées.
          </p>
        </Panel>
        <Panel
          title="Patients à consulter"
          description={`${review.length} dossiers pour votre prochain point`}
          action={<span className="count-badge">{review.length}</span>}
          className="review-panel"
        >
          <div className="review-list">
            {review.map((patient) => {
              const session = getNextSession(patient.id)
              return (
                <Link
                  className="review-patient"
                  to={`/patients/${patient.id}`}
                  key={patient.id}
                >
                  <div className="review-person">
                    <PatientAvatar patient={patient} />
                    <div>
                      <strong>{patient.label}</strong>
                      <span>{patient.reviewAction}</span>
                    </div>
                    <ChevronRight size={17} aria-hidden="true" />
                  </div>
                  <p>
                    <CalendarDays size={13} aria-hidden="true" />
                    {session
                      ? `Prochaine séance : ${formatDate(session.date, { day: 'numeric', month: 'short' })}`
                      : 'Aucune séance planifiée'}
                  </p>
                </Link>
              )
            })}
          </div>
          <Link className="panel-bottom-link" to="/patients">
            Consulter tous les patients
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </Panel>
      </div>
      <div className="dashboard-lower">
        <Panel
          title="Habitudes de déplacement"
          description="Fréquence des parcours enregistrés sur les quatre dernières semaines"
          action={<span className="subtle-label">28 derniers jours</span>}
          className="activity-chart-panel"
        >
          <ActivityChart data={getWeeklyActivity()} />
          <div className="chart-footnote">
            <Route size={15} aria-hidden="true" />
            <span>
              Une activité plus fréquente ne suffit pas à conclure à un gain
              d’autonomie.
            </span>
          </div>
        </Panel>
        <Panel
          title="Prochain rendez-vous"
          description={`${upcoming.length} séances à venir au centre`}
          className="next-session-panel"
        >
          {next && nextPatient && (
            <>
              <div className="appointment-date">
                <span>{formatDate(next.date, { day: '2-digit' })}</span>
                <div>
                  <strong>{formatDate(next.date, { weekday: 'long' })}</strong>
                  <span>
                    {formatDate(next.date, { month: 'long', year: 'numeric' })}
                  </span>
                </div>
                <span className="appointment-time">
                  <Clock3 size={14} aria-hidden="true" />
                  {formatDate(next.date, {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
              <div className="appointment-patient">
                <PatientAvatar patient={nextPatient} />
                <div>
                  <strong>{nextPatient.label}</strong>
                  <span>Séance de rééducation</span>
                </div>
              </div>
              <p className="appointment-objective">{next.objective}</p>
              <Link
                className="button button-secondary full-width"
                to={`/patients/${nextPatient.id}`}
              >
                Consulter le dossier
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </>
          )}
          <Link className="schedule-link text-link" to="/seances">
            Voir toutes les séances
            <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </Panel>
      </div>
      <Panel
        title="Derniers points en séance"
        description="Observations du soignant et retours recueillis auprès du patient"
        action={<span className="source-tag">Renseignés en séance</span>}
      >
        <div className="recent-list">
          {latestObservations.map((observation) => {
            const patient = getPatient(observation.patientId)!
            return (
              <Link
                className="recent-item clinical-recent-item"
                to={`/patients/${patient.id}`}
                key={observation.id}
              >
                <PatientAvatar patient={patient} />
                <div className="recent-main">
                  <strong>
                    {patient.label}
                    <span> · {observation.activity}</span>
                  </strong>
                  <p>
                    {humanHelpLabels[observation.humanHelp]} · Confiance :{' '}
                    {confidenceLabels[observation.confidence]}
                    <br />
                    {observation.clinicianNote}
                  </p>
                </div>
                <time dateTime={observation.date}>
                  {relativeDate(observation.date)}
                </time>
                <ChevronRight size={16} aria-hidden="true" />
              </Link>
            )
          })}
        </div>
      </Panel>
    </>
  )
}
