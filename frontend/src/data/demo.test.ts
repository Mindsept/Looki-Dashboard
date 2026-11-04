import { describe, expect, it } from 'vitest'
import {
  DEMO_NOW,
  formatDate,
  formatNumber,
  getAssistanceTrend,
  getCategoryDistribution,
  getLastSession,
  getMetrics,
  getNextSession,
  getPatient,
  getPatientJourneys,
  getPreparation,
  getWeeklyActivity,
  journeys,
  patients,
  relativeDate,
  sessions,
} from './demo'
import type { Journey } from './demo'

const DAY = 24 * 60 * 60 * 1000
const makeJourney = (
  id: string,
  timestamp: number,
  overrides: Partial<Journey> = {},
): Journey => ({
  id,
  patientId: 'p024',
  date: new Date(timestamp).toISOString(),
  context: 'daily',
  durationMinutes: 10,
  distanceKm: 0.1,
  automaticAssistances: 2,
  requestedAssistances: 1,
  events: [],
  location: 'Parcours fictif',
  routeId: 'test-route',
  routeName: 'Parcours fictif',
  environment: 'familiar',
  ...overrides,
})

describe('demo dataset integrity', () => {
  it('contains six distinct patients and complete linked records', () => {
    const ids = new Set(patients.map((patient) => patient.id))
    expect(ids.size).toBe(6)
    expect(
      patients.filter((patient) => patient.status === 'review'),
    ).toHaveLength(3)
    expect(new Set(journeys.map((journey) => journey.id)).size).toBe(
      journeys.length,
    )
    expect(new Set(sessions.map((session) => session.id)).size).toBe(
      sessions.length,
    )
    for (const patient of patients) {
      expect(patient.goals.length).toBeGreaterThanOrEqual(2)
      expect(patient.goals.length).toBeLessThanOrEqual(3)
      expect(
        journeys.filter((journey) => journey.patientId === patient.id).length,
      ).toBeGreaterThan(1)
      expect(getNextSession(patient.id)).toBeDefined()
      expect(getLastSession(patient.id)).toBeDefined()
    }
    for (const journey of journeys) {
      expect(ids.has(journey.patientId)).toBe(true)
      expect(new Date(journey.date).getTime()).toBeLessThanOrEqual(
        DEMO_NOW.getTime(),
      )
      expect(journey.automaticAssistances).toBeGreaterThanOrEqual(0)
      expect(journey.requestedAssistances).toBeGreaterThanOrEqual(0)
      expect(journey.distanceKm).toBeGreaterThan(0)
      expect(journey.events.length).toBeLessThanOrEqual(
        journey.automaticAssistances + journey.requestedAssistances,
      )
      const offsets = journey.events.map((event) => event.offsetMinutes)
      expect(offsets).toEqual([...offsets].sort((a, b) => a - b))
      for (const event of journey.events) {
        expect(event.offsetMinutes).toBeGreaterThanOrEqual(0)
        expect(event.offsetMinutes).toBeLessThanOrEqual(journey.durationMinutes)
        expect(event.voice.length).toBeGreaterThan(0)
        expect(event.description.length).toBeGreaterThan(0)
      }
    }
    for (const session of sessions)
      expect(ids.has(session.patientId)).toBe(true)
  })

  it('selects the closest upcoming and most recent completed sessions', () => {
    expect(getPatient('p024')?.label).toBe('Patient 024')
    expect(getPatient('missing')).toBeUndefined()
    expect(getLastSession('p024')?.id).toBe('s024-2')
    expect(getNextSession('p024')?.id).toBe('s024-3')
    expect(getLastSession('missing')).toBeUndefined()
    expect(getNextSession('missing')).toBeUndefined()
  })
})

describe('period and context filters', () => {
  it('includes both rolling-period boundaries and excludes future or older records', () => {
    const now = DEMO_NOW.getTime()
    const fixtures = [
      makeJourney('test-start', now - 7 * DAY),
      makeJourney('test-before', now - 7 * DAY - 1),
      makeJourney('test-end', now),
      makeJourney('test-after', now + 1),
      makeJourney('test-session', now - DAY, { context: 'session' }),
      makeJourney('test-other', now - DAY, { patientId: 'p031' }),
    ]
    journeys.push(...fixtures)
    try {
      const records = getPatientJourneys('p024', 7)
      expect(records.map((journey) => journey.id)).toContain('test-start')
      expect(records.map((journey) => journey.id)).toContain('test-end')
      expect(records.map((journey) => journey.id)).not.toContain('test-before')
      expect(records.map((journey) => journey.id)).not.toContain('test-after')
      expect(records.map((journey) => journey.id)).not.toContain('test-other')
      expect(records[0].id).toBe('test-end')
      expect(
        getPatientJourneys('p024', 7, 'daily').every(
          (journey) => journey.context === 'daily',
        ),
      ).toBe(true)
      expect(
        getPatientJourneys('p024', 7, 'session').map((journey) => journey.id),
      ).toContain('test-session')
    } finally {
      journeys.splice(journeys.length - fixtures.length, fixtures.length)
    }
  })

  it('returns fewer records for seven days, preserves source order, and handles unknown patients', () => {
    const originalOrder = journeys.map((journey) => journey.id)
    for (const patient of patients) {
      expect(getPatientJourneys(patient.id, 7).length).toBeLessThan(
        getPatientJourneys(patient.id, 30).length,
      )
      const records = getPatientJourneys(patient.id)
      const dates = records.map((journey) => new Date(journey.date).getTime())
      expect(dates).toEqual([...dates].sort((a, b) => b - a))
    }
    expect(getPatientJourneys('missing')).toEqual([])
    expect(journeys.map((journey) => journey.id)).toEqual(originalOrder)
  })
})

describe('derived statistics', () => {
  it('aggregates distance, both types of assistance, duration, and event count', () => {
    const record = makeJourney('metrics-a', DEMO_NOW.getTime(), {
      events: [
        {
          id: 'e1',
          category: 'obstacle',
          offsetMinutes: 2,
          description: 'Objet fictif',
          voice: 'Objet devant vous.',
        },
      ],
    })
    const second = makeJourney('metrics-b', DEMO_NOW.getTime(), {
      distanceKm: 0.2,
      durationMinutes: 20,
      automaticAssistances: 3,
      requestedAssistances: 2,
    })
    expect(getMetrics([record, second])).toEqual({
      journeys: 2,
      distanceKm: 0.3,
      assistances: 8,
      durationMinutes: 30,
      events: 1,
      automaticAssistances: 5,
      requestedAssistances: 3,
    })
    expect(getMetrics([])).toEqual({
      journeys: 0,
      distanceKm: 0,
      assistances: 0,
      durationMinutes: 0,
      events: 0,
      automaticAssistances: 0,
      requestedAssistances: 0,
    })
  })

  it('assigns each in-period journey to exactly one weekly bin', () => {
    const activity = getWeeklyActivity()
    expect(activity).toHaveLength(4)
    const inPeriod = journeys.filter((journey) => {
      const timestamp = new Date(journey.date).getTime()
      return (
        timestamp >= DEMO_NOW.getTime() - 28 * DAY &&
        timestamp <= DEMO_NOW.getTime()
      )
    })
    expect(activity.reduce((sum, bin) => sum + bin.session, 0)).toBe(
      inPeriod.filter((journey) => journey.context === 'session').length,
    )
    expect(activity.reduce((sum, bin) => sum + bin.daily, 0)).toBe(
      inPeriod.filter((journey) => journey.context === 'daily').length,
    )
  })

  it('keeps assistance-bin totals consistent with the filtered journey metrics', () => {
    for (const days of [7, 30]) {
      const records = getPatientJourneys('p024', days)
      const trend = getAssistanceTrend(records, days)
      expect(trend).toHaveLength(days === 7 ? 7 : 6)
      expect(trend.reduce((sum, bin) => sum + bin.assistances, 0)).toBe(
        getMetrics(records).assistances,
      )
    }
    const now = DEMO_NOW.getTime()
    const trend = getAssistanceTrend(
      [
        makeJourney('start', now - 7 * DAY),
        makeJourney('before', now - 7 * DAY - 1),
        makeJourney('end', now),
        makeJourney('after', now + 1),
      ],
      7,
    )
    expect(trend[0].assistances).toBe(3)
    expect(trend[6].assistances).toBe(3)
    expect(trend.reduce((sum, bin) => sum + bin.assistances, 0)).toBe(6)
    expect(
      getAssistanceTrend([], 7).every((bin) => bin.assistances === 0),
    ).toBe(true)
    expect(getAssistanceTrend([], 0)).toEqual([])
  })

  it('retains all four event categories and their exact total', () => {
    const distribution = getCategoryDistribution(journeys)
    expect(distribution.map((item) => item.category)).toEqual([
      'obstacle',
      'entrance',
      'landmark',
      'other',
    ])
    expect(distribution.reduce((sum, item) => sum + item.count, 0)).toBe(
      getMetrics(journeys).events,
    )
    expect(getCategoryDistribution([]).every((item) => item.count === 0)).toBe(
      true,
    )
  })
})

describe('local session preparation', () => {
  it('summarizes only journeys after the last completed session and before the demo reference', () => {
    const last = getLastSession('p024')!
    const timestamp = new Date(last.date).getTime()
    const fixtures = [
      makeJourney('prep-before', timestamp - 1, { automaticAssistances: 500 }),
      makeJourney('prep-exact', timestamp, { automaticAssistances: 500 }),
      makeJourney('prep-after', timestamp + 1, { automaticAssistances: 4 }),
      makeJourney('prep-future', DEMO_NOW.getTime() + 1, {
        automaticAssistances: 500,
      }),
    ]
    const expected = getMetrics(
      journeys.filter(
        (journey) =>
          journey.patientId === 'p024' &&
          new Date(journey.date).getTime() > timestamp,
      ),
    )
    journeys.push(...fixtures)
    try {
      const preparation = getPreparation('p024')
      expect(preparation.lastSession?.id).toBe(last.id)
      expect(preparation.metrics.journeys).toBe(expected.journeys + 1)
      expect(preparation.metrics.automaticAssistances).toBe(
        expected.automaticAssistances + 4,
      )
      expect(preparation.metrics.requestedAssistances).toBe(
        expected.requestedAssistances + 1,
      )
      expect(preparation.facts).toHaveLength(3)
      expect(
        preparation.goals.every((goal) => goal.status !== 'achieved'),
      ).toBe(true)
      expect(preparation.suggestions.length).toBeGreaterThanOrEqual(2)
    } finally {
      journeys.splice(journeys.length - fixtures.length, fixtures.length)
    }
  })

  it('handles an unknown patient without inventing facts or goals', () => {
    const preparation = getPreparation('missing')
    expect(preparation.lastSession).toBeUndefined()
    expect(preparation.metrics.journeys).toBe(0)
    expect(preparation.goals).toEqual([])
    expect(preparation.suggestions).toEqual([])
    expect(preparation.facts).toEqual([
      'Aucun déplacement enregistré depuis la dernière séance.',
    ])
  })
})

describe('French presentation helpers', () => {
  it('formats French numbers and dates with a stable Paris timezone', () => {
    expect(formatNumber(1.25, 2)).toBe('1,25')
    expect(
      formatDate('2026-10-08T23:30:00Z', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }),
    ).toBe('9 octobre 2026')
    expect(relativeDate('2026-10-08T09:00:00+02:00')).toBe(
      'Aujourd’hui à 09:00',
    )
    expect(relativeDate('2026-10-07T09:00:00+02:00')).toBe('Hier à 09:00')
    expect(relativeDate('2026-10-06T09:00:00+02:00')).toBe('Il y a 2 jours')
  })
})
