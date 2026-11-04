import { useLooki } from '../data/store'
import { useMemo, useState } from 'react'
import { ArrowUpRight, Search, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { formatDate } from '../data/domain'

import {
  EmptyState,
  PageHeading,
  Panel,
  PatientAvatar,
  SegmentedControl,
  StatusBadge,
} from '../components/ui'

type PatientFilter = 'all' | 'active' | 'review'

export default function Patients() {
  const { getNextSession, getPatientJourneys, patients, relativeDate, getFunctionalHistory } = useLooki()

  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<PatientFilter>('all')
  const filteredPatients = useMemo(() => {
    const search = query.trim().toLocaleLowerCase('fr')
    return patients.filter((patient) => {
      const matchesQuery = `${patient.id} ${patient.label}`
        .toLocaleLowerCase('fr')
        .includes(search)
      return matchesQuery && (filter === 'all' || patient.status === filter)
    })
  }, [query, filter, patients])

  function clearFilters() {
    setQuery('')
    setFilter('all')
  }

  return (
    <div className="page-stack">
      <PageHeading
        eyebrow="Suivi du centre"
        title="Patients"
        description="Retrouvez les objectifs du quotidien, les dernières observations et les prochaines séances."
        action={
          <span className="count-label">{patients.length} patients suivis</span>
        }
      />

      <Panel className="patients-panel">
        <div className="table-toolbar">
          <div className="search-field">
            <Search size={18} aria-hidden="true" />
            <input
              aria-label="Recherche patients"
              placeholder="Rechercher un patient…"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            {query && (
              <button
                type="button"
                className="search-clear"
                onClick={() => setQuery('')}
                aria-label="Effacer la recherche"
              >
                <X size={16} aria-hidden="true" />
              </button>
            )}
          </div>
          <SegmentedControl
            label="Statut de suivi"
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'all', label: 'Tous' },
              { value: 'active', label: 'Actifs' },
              { value: 'review', label: 'À consulter' },
            ]}
          />
        </div>

        <div className="table-caption">
          <span>
            {filteredPatients.length}{' '}
            {filteredPatients.length > 1 ? 'patients' : 'patient'}
          </span>
          <span className="muted">Activité sur les 30 derniers jours</span>
        </div>

        {filteredPatients.length ? (
          <div
            className="table-wrap"
            tabIndex={0}
            role="region"
            aria-label="Tableau des patients"
          >
            <table className="data-table patients-table">
              <thead>
                <tr>
                  <th scope="col">Patient</th>
                  <th scope="col">Objectif prioritaire</th>
                  <th scope="col">Dernière observation</th>
                  <th scope="col">Dernier déplacement</th>
                  <th scope="col">Déplacements</th>
                  <th scope="col">Prochaine séance</th>
                  <th scope="col">Statut</th>
                  <th scope="col">
                    <span className="sr-only">Dossier</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredPatients.map((patient) => {
                  const patientJourneys = getPatientJourneys(patient.id)
                  const lastJourney = patientJourneys[0]
                  const nextSession = getNextSession(patient.id)
                  const priorityGoal =
                    patient.goals.find((goal) => goal.status !== 'achieved') ??
                    patient.goals[0]
                  const lastObservation = getFunctionalHistory(patient.id)[0]
                  return (
                    <tr key={patient.id}>
                      <td>
                        <Link
                          className="patient-cell"
                          to={`/patients/${patient.id}`}
                        >
                          <PatientAvatar patient={patient} small />
                          <span>
                            <strong>{patient.label}</strong>
                            <span className="table-subtext">
                              Dossier de suivi
                            </span>
                          </span>
                        </Link>
                      </td>
                      <td className="patient-focus">
                        {priorityGoal?.title ?? 'Aucun objectif renseigné'}
                      </td>
                      <td className="patient-observation">
                        {lastObservation ? (
                          <>
                            <span>{lastObservation.clinicianNote}</span>
                            <span className="table-subtext">
                              Séance du {formatDate(lastObservation.date)}
                            </span>
                          </>
                        ) : (
                          <span className="muted">
                            Aucune observation renseignée
                          </span>
                        )}
                      </td>
                      <td>
                        {lastJourney ? (
                          <>
                            <span>{relativeDate(lastJourney.date)}</span>
                            <span className="table-subtext">
                              {formatDate(lastJourney.date)}
                            </span>
                          </>
                        ) : (
                          <span className="muted">Aucun déplacement</span>
                        )}
                      </td>
                      <td>
                        <span className="table-number">
                          {patientJourneys.length}
                        </span>
                        <span className="table-unit"> trajets</span>
                      </td>
                      <td>
                        {nextSession ? (
                          <>
                            <span>
                              {formatDate(nextSession.date, {
                                day: 'numeric',
                                month: 'short',
                              })}
                            </span>
                            <span className="table-subtext">
                              {formatDate(nextSession.date, {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </>
                        ) : (
                          <span className="muted">Non programmée</span>
                        )}
                      </td>
                      <td>
                        <StatusBadge status={patient.status} />
                      </td>
                      <td>
                        <Link
                          className="text-link table-link"
                          to={`/patients/${patient.id}`}
                          aria-label={`Voir le dossier de ${patient.label}`}
                        >
                          Voir le dossier{' '}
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
            title="Aucun patient trouvé"
            description="Essayez un autre identifiant ou ajustez le statut de suivi."
            action={
              <button
                className="button button-secondary"
                type="button"
                onClick={clearFilters}
              >
                Réinitialiser les filtres
              </button>
            }
          />
        )}
      </Panel>
      <p className="page-footnote">
        Les dossiers affichés correspondent aux autorisations de votre compte.
      </p>
    </div>
  )
}
