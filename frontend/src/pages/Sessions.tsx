import { EditAppointment } from '../components/ClinicalForms'
import { useLooki } from '../data/store'
import { ArrowUpRight, CalendarDays } from 'lucide-react'
import { Link } from 'react-router-dom'
import { formatDate } from '../data/domain'
import { confidenceLabels, difficultyLabels, humanHelpLabels } from '../data/domain'
import { EmptyState, PageHeading, Panel, PatientAvatar } from '../components/ui'

export default function Sessions() {
  const { getPatient, sessions, functionalObservations } = useLooki()

  const upcoming = sessions
    .filter((session) => session.status === 'upcoming')
    .sort((a, b) => a.date.localeCompare(b.date))
  const completed = sessions
    .filter((session) => session.status === 'completed')
    .sort((a, b) => b.date.localeCompare(a.date))

  return (
    <div className="page-stack">
      <PageHeading
        eyebrow="Accompagnement"
        title="Séances"
        description="Les prochains rendez-vous du centre et les observations des séances terminées."
        action={
          <span className="count-label">
            <CalendarDays size={16} aria-hidden="true" />
            {upcoming.length} séances à venir
          </span>
        }
      />

      <Panel
        title="À venir"
        description="Les prochaines séances de rééducation, dans l’ordre du planning."
        className="sessions-panel"
      >
        {upcoming.length ? (
          <ul className="session-list">
            {upcoming.map((session) => {
              const patient = getPatient(session.patientId)
              if (!patient) return null
              return (
                <li key={session.id} className="session-row">
                  <div className="session-date-tile" aria-hidden="true">
                    <strong>
                      {formatDate(session.date, { day: '2-digit' })}
                    </strong>
                    <span>{formatDate(session.date, { month: 'short' })}</span>
                  </div>
                  <div className="session-info">
                    <div className="session-patient">
                      <PatientAvatar patient={patient} small />
                      <strong>{patient.label}</strong>
                    </div>
                    <p>{session.objective}</p>
                    <EditAppointment session={session} />
                  </div>
                  <div className="session-time">
                    <span>
                      {formatDate(session.date, {
                        weekday: 'long',
                        day: 'numeric',
                        month: 'long',
                      })}
                    </span>
                    <strong>
                      {formatDate(session.date, {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </strong>
                  </div>
                  <Link
                    className="button button-secondary session-action"
                    to={`/patients/${patient.id}`}
                    aria-label={`Voir le dossier de ${patient.label}`}
                  >
                    Voir le dossier
                    <ArrowUpRight size={15} aria-hidden="true" />
                  </Link>
                </li>
              )
            })}
          </ul>
        ) : (
          <EmptyState
            title="Aucune séance à venir"
            description="Aucun rendez-vous n’est prévu sur la période consultée."
          />
        )}
      </Panel>

      <Panel
        title="Terminées"
        description="Les objectifs travaillés et les observations renseignées par le soignant."
        action={<span className="count-label">{completed.length} séances</span>}
        className="sessions-history-panel"
      >
        {completed.length ? (
          <div
            className="table-wrap"
            tabIndex={0}
            role="region"
            aria-label="Séances terminées"
          >
            <table className="data-table sessions-table">
              <thead>
                <tr>
                  <th scope="col">Patient</th>
                  <th scope="col">Date</th>
                  <th scope="col">Objectif de la séance</th>
                  <th scope="col">Aide humaine et ressenti</th>
                  <th scope="col">Observation du soignant</th>
                  <th scope="col">
                    <span className="sr-only">Dossier</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {completed.map((session) => {
                  const patient = getPatient(session.patientId)
                  const observation = functionalObservations.find(
                    (item) => item.sessionId === session.id,
                  )
                  if (!patient) return null
                  return (
                    <tr key={session.id}>
                      <td>
                        <Link
                          className="patient-cell"
                          to={`/patients/${patient.id}`}
                        >
                          <PatientAvatar patient={patient} small />
                          <strong>{patient.label}</strong>
                        </Link>
                      </td>
                      <td>
                        <span className="table-date">
                          {formatDate(session.date)}
                        </span>
                        <span className="table-subtext">
                          {formatDate(session.date, {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </td>
                      <td className="session-objective">{session.objective}<EditAppointment session={session} /></td>
                      <td className="session-functional">
                        {observation ? (
                          <>
                            <span>
                              {humanHelpLabels[observation.humanHelp]}
                            </span>
                            <span className="table-subtext">
                              Difficulté :{' '}
                              {difficultyLabels[observation.difficulty]}
                            </span>
                            <span className="table-subtext">
                              {confidenceLabels[observation.confidence]}
                            </span>
                          </>
                        ) : (
                          <span className="muted">Non renseigné</span>
                        )}
                      </td>
                      <td className="session-observation">
                        {observation?.clinicianNote ?? session.observation}
                      </td>
                      <td>
                        <Link
                          className="text-link table-link"
                          to={`/patients/${patient.id}`}
                          aria-label={`Voir le dossier de ${patient.label}`}
                        >
                          Dossier
                          <ArrowUpRight size={15} aria-hidden="true" />
                        </Link>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            title="Aucune séance terminée"
            description="Aucune observation de séance n’est disponible pour le moment."
          />
        )}
      </Panel>
      <p className="page-footnote">
        Rendez-vous et observations enregistrés en base. Ouvrez un dossier pour compléter le suivi.
      </p>
    </div>
  )
}
