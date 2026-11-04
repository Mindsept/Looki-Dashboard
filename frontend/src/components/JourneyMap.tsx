import { useLooki } from '../data/store'
import { useState } from 'react'
import { ArrowUpRight, CalendarDays, MapPin, Route } from 'lucide-react'
import {
  contextLabels,
  formatDate,
  formatNumber,
  type Journey,
} from '../data/domain'
import { EmptyState } from './ui'
import { GoogleRouteMap } from './GoogleRouteMap'

const WINDOW_DAYS = 30

function dateAt(position: number, referenceDate: Date) {
  const referenceParts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Paris',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(referenceDate)
  const part = (name: string) => Number(referenceParts.find((item) => item.type === name)?.value)
  const referenceDay = Date.UTC(part('year'), part('month') - 1, part('day'))
  return new Date(referenceDay - (WINDOW_DAYS - position) * 86_400_000)
}

function parisDay(date: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Paris',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(date))
  const value = (name: string) => parts.find((item) => item.type === name)?.value ?? ''
  return `${value('year')}-${value('month')}-${value('day')}`
}

function dateLabel(date: Date) {
  return formatDate(date, { day: 'numeric', month: 'long', year: 'numeric' })
}

export function JourneyMap({ patientId, onOpenJourney }: {
  patientId: string
  onOpenJourney: (journey: Journey) => void
}) {
  const { getPatientJourneys, referenceDate, account } = useLooki()
  const [start, setStart] = useState(0)
  const [end, setEnd] = useState(WINDOW_DAYS)
  const fromKey = dateAt(start, referenceDate).toISOString().slice(0, 10)
  const toKey = dateAt(end, referenceDate).toISOString().slice(0, 10)
  const records = getPatientJourneys(patientId, WINDOW_DAYS + 1).filter((journey) => {
    const day = parisDay(journey.date)
    return day >= fromKey && day <= toKey
  })
  const mode = start === WINDOW_DAYS && end === WINDOW_DAYS
    ? 'today'
    : start === WINDOW_DAYS - 1 && end === WINDOW_DAYS - 1
      ? 'yesterday'
      : 'range'

  function setPreset(value: 'today' | 'yesterday' | 'range') {
    if (value === 'today') { setStart(WINDOW_DAYS); setEnd(WINDOW_DAYS) }
    if (value === 'yesterday') { setStart(WINDOW_DAYS - 1); setEnd(WINDOW_DAYS - 1) }
    if (value === 'range') { setStart(0); setEnd(WINDOW_DAYS) }
  }

  return (
    <section className="journey-map-panel" aria-labelledby="journey-map-title">
      <div className="journey-map-heading">
        <div>
          <span className="journey-map-kicker"><MapPin size={14} aria-hidden="true" /> Déplacements</span>
          <h2 id="journey-map-title">Carte des trajets</h2>
          <p>Explorez un itinéraire réel et consultez séparément les trajets enregistrés.</p>
        </div>
        <span className="journey-map-count"><Route size={15} aria-hidden="true" /> {records.length} {records.length > 1 ? 'trajets' : 'trajet'}</span>
      </div>

      <div className="journey-map-period">
        <div className="journey-map-presets" role="group" aria-label="Période de la carte">
          {([
            ['today', 'Aujourd’hui'],
            ['yesterday', 'Hier'],
            ['range', 'Période'],
          ] as const).map(([value, label]) => (
            <button key={value} type="button" className={mode === value ? 'is-active' : ''}
              aria-pressed={mode === value} onClick={() => setPreset(value)}>{label}</button>
          ))}
        </div>
        <div className="journey-map-date"><CalendarDays size={16} aria-hidden="true" />
          <span>{start === end ? dateLabel(dateAt(start, referenceDate)) : `Du ${dateLabel(dateAt(start, referenceDate))} au ${dateLabel(dateAt(end, referenceDate))}`}</span>
        </div>
        <div className={`journey-range ${start === end ? 'is-single-day' : ''}`}>
          <div className="journey-range-track" aria-hidden="true">
            <span style={{ left: `${start / WINDOW_DAYS * 100}%`, right: `${(WINDOW_DAYS - end) / WINDOW_DAYS * 100}%` }} />
          </div>
          <input aria-label="Début de période" type="range" min="0" max={WINDOW_DAYS} value={start}
            onChange={(event) => setStart(Math.min(Number(event.target.value), end))} />
          <input aria-label="Fin de période" type="range" min="0" max={WINDOW_DAYS} value={end}
            onChange={(event) => setEnd(Math.max(Number(event.target.value), start))} />
        </div>
        <div className="journey-range-labels"><span>Il y a 30 jours</span><span>Aujourd’hui · {formatDate(referenceDate, { day: 'numeric', month: 'short', year: 'numeric' })}</span></div>
      </div>

      <div className="journey-map-layout">
          <GoogleRouteMap />
          <div className="journey-map-list" aria-label="Trajets de la période">
            <div className="journey-map-list-title">Trajets enregistrés {account?.demo ? '· démo fictive' : ''} <span>{records.length}</span></div>
            <div className="journey-map-list-scroll">
              {records.length ? records.map((journey) => (
                <div key={journey.id} className="journey-map-item">
                  <button type="button" className="journey-map-select" onClick={() => onOpenJourney(journey)}>
                    <span className="journey-map-item-date">{formatDate(journey.date, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
                    <strong>{journey.routeName}</strong>
                    <span>{contextLabels[journey.context]} · {formatNumber(journey.distanceKm)} km · {formatNumber(journey.durationMinutes)} min</span>
                  </button>
                  <button type="button" className="journey-map-open" aria-label={`Voir le détail du trajet du ${formatDate(journey.date)}`}
                    onClick={() => onOpenJourney(journey)}><ArrowUpRight size={17} aria-hidden="true" /></button>
                </div>
              )) : <EmptyState title="Aucun trajet sur cette période" description="Déplacez les poignées ou choisissez Période pour voir les trajets enregistrés." />}
            </div>
          </div>
      </div>
      <p className="journey-map-disclaimer">L’itinéraire Google est calculé sur de vraies rues, mais ne représente pas un trajet effectué par le patient. Ouvrez un trajet pour consulter sa trace GPS lorsqu’elle a été collectée. Date de référence : {dateLabel(referenceDate)}.</p>
    </section>
  )
}
