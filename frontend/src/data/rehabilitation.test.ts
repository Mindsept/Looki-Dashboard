import { describe, expect, it } from 'vitest'
import {
  DEMO_NOW,
  getPatientJourneys,
  journeys,
  patients,
  sessions,
} from './demo'
import type { Journey } from './demo'
import {
  functionalObservations,
  getFunctionalHistory,
  getHabitMetrics,
  getRequestedAssistanceTrend,
  getRouteComparisons,
} from './rehabilitation'
import type { FunctionalObservation } from './rehabilitation'

const DAY = 24 * 60 * 60 * 1000
const makeJourney = (
  id: string,
  date: string,
  overrides: Partial<Journey> = {},
): Journey => ({
  id,
  patientId: 'p024',
  date,
  context: 'daily',
  routeId: 'route-a',
  routeName: 'Commerce du quartier',
  environment: 'familiar',
  durationMinutes: 20,
  distanceKm: 1,
  automaticAssistances: 2,
  requestedAssistances: 1,
  events: [],
  location: 'Lieu fictif',
  ...overrides,
})

describe('manual fictional functional observations', () => {
  it('links two distinct observations per patient to completed sessions and known routes', () => {
    expect(functionalObservations).toHaveLength(12)
    expect(
      new Set(functionalObservations.map((observation) => observation.id)).size,
    ).toBe(12)
    for (const patient of patients) {
      const observations = functionalObservations.filter(
        (observation) => observation.patientId === patient.id,
      )
      expect(observations).toHaveLength(2)
      for (const observation of observations) {
        const session = sessions.find(
          (item) => item.id === observation.sessionId,
        )
        expect(session?.patientId).toBe(patient.id)
        expect(session?.status).toBe('completed')
        expect(new Date(observation.date).getTime()).toBeGreaterThanOrEqual(
          new Date(session!.date).getTime(),
        )
        expect(new Date(observation.date).getTime()).toBeLessThanOrEqual(
          DEMO_NOW.getTime(),
        )
        expect(
          journeys.some(
            (journey) =>
              journey.patientId === patient.id &&
              journey.routeId === observation.routeId,
          ),
        ).toBe(true)
        expect(observation.patientFeedback.length).toBeGreaterThan(0)
        expect(observation.clinicianNote.length).toBeGreaterThan(0)
      }
    }
  })

  it('retains interrupted activities and mixed declared outcomes rather than uniform progress', () => {
    const history = getFunctionalHistory('p031')
    expect(history[0].completed).toBe(false)
    expect(history[0].confidence).toBe('low')
    expect(history[1].confidence).toBe('high')
    expect(history[0].humanHelp).toBe('accompanied')
    const other = getFunctionalHistory('p057')
    expect(other[0].humanHelp).toBe('verbal')
    expect(other[1].humanHelp).toBe('accompanied')
    expect(other[0].confidence).toBe('low')
    expect(other[1].confidence).toBe('moderate')
  })

  it('filters manual records by patient and rolling dates, excludes future entries and preserves source order', () => {
    const now = DEMO_NOW.getTime()
    const base = functionalObservations.find(
      (observation) => observation.patientId === 'p024',
    )!
    const fixtures: FunctionalObservation[] = [
      {
        ...base,
        id: 'observation-boundary',
        date: new Date(now - 7 * DAY).toISOString(),
      },
      {
        ...base,
        id: 'observation-older',
        date: new Date(now - 7 * DAY - 1).toISOString(),
      },
      { ...base, id: 'observation-now', date: DEMO_NOW.toISOString() },
      {
        ...base,
        id: 'observation-future',
        date: new Date(now + 1).toISOString(),
      },
      {
        ...base,
        id: 'observation-other',
        patientId: 'p031',
        date: DEMO_NOW.toISOString(),
      },
    ]
    functionalObservations.push(...fixtures)
    try {
      const original = functionalObservations.map(
        (observation) => observation.id,
      )
      const history = getFunctionalHistory('p024', 7)
      expect(history.map((observation) => observation.id)).toContain(
        'observation-boundary',
      )
      expect(history[0].id).toBe('observation-now')
      expect(history.map((observation) => observation.id)).not.toContain(
        'observation-older',
      )
      expect(history.map((observation) => observation.id)).not.toContain(
        'observation-future',
      )
      expect(history.map((observation) => observation.id)).not.toContain(
        'observation-other',
      )
      expect(
        functionalObservations.map((observation) => observation.id),
      ).toEqual(original)
      expect(getFunctionalHistory('missing')).toEqual([])
    } finally {
      functionalObservations.splice(
        functionalObservations.length - fixtures.length,
        fixtures.length,
      )
    }
  })
})

describe('daily movement habits', () => {
  it('counts only daily journeys and merges journeys on the same Paris calendar day', () => {
    const records = [
      makeJourney('day-one-a', '2026-10-01T22:30:00Z'),
      makeJourney('day-one-b', '2026-10-02T00:30:00Z', { durationMinutes: 40 }),
      makeJourney('day-two', '2026-10-03T08:00:00Z', {
        durationMinutes: 30,
        routeId: 'route-b',
        environment: 'new',
      }),
      makeJourney('session', '2026-10-04T08:00:00Z', {
        context: 'session',
        durationMinutes: 200,
        routeId: 'session-route',
      }),
    ]
    expect(getHabitMetrics(records, 7)).toEqual({
      activeDays: 2,
      dailyJourneys: 3,
      weeklyFrequency: 2,
      totalMinutes: 90,
      averageMinutes: 30,
      familiarJourneys: 2,
      newJourneys: 1,
      uniqueRoutes: 2,
    })
    expect(getHabitMetrics(records, 30).weeklyFrequency).toBeCloseTo(14 / 30)
  })

  it('returns neutral metrics for an empty daily sample, without dividing by zero', () => {
    const empty = {
      activeDays: 0,
      dailyJourneys: 0,
      weeklyFrequency: 0,
      totalMinutes: 0,
      averageMinutes: 0,
      familiarJourneys: 0,
      newJourneys: 0,
      uniqueRoutes: 0,
    }
    expect(getHabitMetrics([])).toEqual(empty)
    expect(
      getHabitMetrics([
        makeJourney('session', DEMO_NOW.toISOString(), { context: 'session' }),
      ]),
    ).toEqual(empty)
    expect(
      getHabitMetrics([makeJourney('daily', DEMO_NOW.toISOString())], 0)
        .weeklyFrequency,
    ).toBe(0)
  })
})

describe('descriptive comparisons on repeated routes', () => {
  it('provides repeated, similar routes in both contexts and a recent sample per group', () => {
    for (const patient of patients) {
      const records = getPatientJourneys(patient.id, 30)
      const groups = getRouteComparisons(records)
      expect(groups.length).toBeGreaterThanOrEqual(2)
      for (const group of groups) {
        expect(group.journeys).toBeGreaterThanOrEqual(2)
        expect(new Date(group.lastDate).getTime()).toBeGreaterThanOrEqual(
          DEMO_NOW.getTime() - 7 * DAY,
        )
        const sameRoute = records.filter(
          (journey) =>
            journey.routeId === group.routeId &&
            journey.context === group.context,
        )
        const distances = sameRoute.map((journey) => journey.distanceKm)
        const durations = sameRoute.map((journey) => journey.durationMinutes)
        expect(
          Math.max(...distances) / Math.min(...distances),
        ).toBeLessThanOrEqual(1.3)
        expect(
          Math.max(...durations) / Math.min(...durations),
        ).toBeLessThanOrEqual(1.3)
        expect(
          sameRoute.every((journey) => journey.routeName === group.label),
        ).toBe(true)
      }
    }
  })

  it('groups by route and context and compares requests per journey between chronological halves', () => {
    const now = DEMO_NOW.getTime()
    const date = (daysAgo: number) =>
      new Date(now - daysAgo * DAY).toISOString()
    const records = [
      makeJourney('recent-1', date(1), { requestedAssistances: 1 }),
      makeJourney('older-1', date(4), { requestedAssistances: 4 }),
      makeJourney('recent-2', date(0), { requestedAssistances: 2 }),
      makeJourney('older-2', date(3), { requestedAssistances: 2 }),
      makeJourney('recent-3', date(2), { requestedAssistances: 3 }),
      makeJourney('session-older', date(3), {
        context: 'session',
        requestedAssistances: 10,
      }),
      makeJourney('session-recent', date(1), {
        context: 'session',
        requestedAssistances: 12,
      }),
      makeJourney('unique', date(0), {
        routeId: 'unique-route',
        requestedAssistances: 5,
      }),
    ]
    const original = records.map((journey) => journey.id)
    const groups = getRouteComparisons(records)
    expect(groups).toHaveLength(3)
    const daily = groups.find((group) => group.key === 'route-a:daily')!
    expect(daily.journeys).toBe(5)
    expect(daily.firstDate).toBe(date(4))
    expect(daily.lastDate).toBe(date(0))
    expect(daily.previousRequests).toBe(3)
    expect(daily.recentRequests).toBe(2)
    expect(daily.automaticAssistances).toBe(10)
    expect(daily.totalRequested).toBe(12)
    const session = groups.find((group) => group.key === 'route-a:session')!
    expect(session.previousRequests).toBe(10)
    expect(session.recentRequests).toBe(12)
    const unique = groups.find((group) => group.routeId === 'unique-route')!
    expect(unique.previousRequests).toBeNull()
    expect(unique.recentRequests).toBeNull()
    expect(records.map((journey) => journey.id)).toEqual(original)
    expect(getRouteComparisons([])).toEqual([])
  })

  it('keeps the voluntary request trend separate from automatic assistances', () => {
    const records = [
      makeJourney('a', DEMO_NOW.toISOString(), {
        automaticAssistances: 100,
        requestedAssistances: 2,
      }),
      makeJourney('b', new Date(DEMO_NOW.getTime() - DAY).toISOString(), {
        automaticAssistances: 200,
        requestedAssistances: 3,
      }),
      makeJourney('old', new Date(DEMO_NOW.getTime() - 8 * DAY).toISOString(), {
        requestedAssistances: 100,
      }),
    ]
    const trend = getRequestedAssistanceTrend(records, 7)
    expect(trend).toHaveLength(7)
    expect(trend.reduce((sum, bin) => sum + bin.assistances, 0)).toBe(5)
    expect(records[0].automaticAssistances).toBe(100)
    expect(records[1].automaticAssistances).toBe(200)
  })
})
