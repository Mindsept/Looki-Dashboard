import { DEMO_NOW, getAssistanceTrend } from './demo'
import type { Context, Journey } from './demo'

export interface FunctionalObservation {
  id: string
  patientId: string
  sessionId: string
  date: string
  activity: string
  routeId: string
  completed: boolean
  humanHelp: 'none' | 'verbal' | 'accompanied'
  difficulty: 'low' | 'moderate' | 'high'
  confidence: 'low' | 'moderate' | 'high'
  patientFeedback: string
  clinicianNote: string
}

export const humanHelpLabels: Record<
  FunctionalObservation['humanHelp'],
  string
> = {
  none: 'Sans aide humaine',
  verbal: 'Indication verbale',
  accompanied: 'Accompagnement',
}

export const difficultyLabels: Record<
  FunctionalObservation['difficulty'],
  string
> = {
  low: 'Faible',
  moderate: 'Modérée',
  high: 'Élevée',
}

export const confidenceLabels: Record<
  FunctionalObservation['confidence'],
  string
> = {
  low: 'Faible',
  moderate: 'Modérée',
  high: 'Élevée',
}

// These observations are fictional manual entries: task completion and human
// help are recorded by the clinician; difficulty and confidence are declared by
// the patient. Nothing is inferred from assistance counts or detected events.
export const functionalObservations: FunctionalObservation[] = [
  {
    id: 'o024-1',
    patientId: 'p024',
    sessionId: 's024-1',
    date: '2026-09-29T09:35:00+02:00',
    activity: 'Rejoindre l’accueil du centre depuis le parvis',
    routeId: 'p024-centre',
    completed: true,
    humanHelp: 'verbal',
    difficulty: 'moderate',
    confidence: 'moderate',
    patientFeedback:
      'J’ai retrouvé l’accueil après une indication sur le dernier virage.',
    clinicianNote:
      'Activité terminée; une indication verbale au dernier changement de direction. Objectif validé sur ce parcours.',
  },
  {
    id: 'o024-2',
    patientId: 'p024',
    sessionId: 's024-2',
    date: '2026-10-04T09:35:00+02:00',
    activity: 'Rejoindre l’épicerie du quartier',
    routeId: 'p024-epicerie',
    completed: true,
    humanHelp: 'none',
    difficulty: 'low',
    confidence: 'high',
    patientFeedback:
      'J’ai retrouvé l’entrée et je me suis senti à l’aise sur ce trajet.',
    clinicianNote:
      'Activité terminée sans intervention humaine pendant cet essai; résultat limité à ce trajet et à cette séance.',
  },
  {
    id: 'o031-1',
    patientId: 'p031',
    sessionId: 's031-1',
    date: '2026-09-24T10:40:00+02:00',
    activity: 'Aller au commerce de proximité',
    routeId: 'p031-commerce',
    completed: true,
    humanHelp: 'none',
    difficulty: 'low',
    confidence: 'high',
    patientFeedback:
      'Je connais ce trajet et je me sens en confiance pour rejoindre le commerce.',
    clinicianNote:
      'Activité terminée sur le parcours familier sans aide humaine pendant cet essai.',
  },
  {
    id: 'o031-2',
    patientId: 'p031',
    sessionId: 's031-2',
    date: '2026-10-05T10:35:00+02:00',
    activity: 'Trouver l’arrêt de bus pour revenir au centre',
    routeId: 'p031-bus',
    completed: false,
    humanHelp: 'accompanied',
    difficulty: 'high',
    confidence: 'low',
    patientFeedback:
      'J’ai préféré arrêter avant l’arrêt de bus; je n’étais pas sûr de la direction.',
    clinicianNote:
      'Activité interrompue à la demande de la personne. Le professionnel a accompagné le retour; nouvel essai à préparer.',
  },
  {
    id: 'o042-1',
    patientId: 'p042',
    sessionId: 's042-1',
    date: '2026-09-25T14:35:00+02:00',
    activity: 'Rejoindre l’accueil du centre',
    routeId: 'p042-centre',
    completed: true,
    humanHelp: 'none',
    difficulty: 'low',
    confidence: 'moderate',
    patientFeedback:
      'J’ai retrouvé l’accueil, mais j’ai pris le temps de vérifier l’entrée.',
    clinicianNote:
      'Activité terminée sans aide humaine. Objectif d’accès à l’accueil validé sur ce parcours familier.',
  },
  {
    id: 'o042-2',
    patientId: 'p042',
    sessionId: 's042-2',
    date: '2026-10-03T10:40:00+02:00',
    activity: 'Rejoindre les commerces de la place des Tilleuls',
    routeId: 'p042-commerces',
    completed: true,
    humanHelp: 'accompanied',
    difficulty: 'high',
    confidence: 'moderate',
    patientFeedback:
      'J’ai rejoint la place avec vous; les passages étaient difficiles à suivre.',
    clinicianNote:
      'Activité terminée avec accompagnement sur un parcours nouveau. Reprendre les situations décrites avant le prochain essai.',
  },
  {
    id: 'o057-1',
    patientId: 'p057',
    sessionId: 's057-1',
    date: '2026-09-27T11:30:00+02:00',
    activity: 'Aller de l’accueil à la salle d’activité',
    routeId: 'p057-salle',
    completed: true,
    humanHelp: 'accompanied',
    difficulty: 'moderate',
    confidence: 'moderate',
    patientFeedback: 'J’ai trouvé la salle avec votre présence à côté de moi.',
    clinicianNote:
      'Activité terminée avec accompagnement tout au long du couloir.',
  },
  {
    id: 'o057-2',
    patientId: 'p057',
    sessionId: 's057-2',
    date: '2026-10-06T09:30:00+02:00',
    activity: 'Rejoindre la salle d’activité par le trajet familier',
    routeId: 'p057-salle',
    completed: true,
    humanHelp: 'verbal',
    difficulty: 'moderate',
    confidence: 'low',
    patientFeedback:
      'J’ai moins demandé votre aide, mais je n’étais pas rassuré aujourd’hui.',
    clinicianNote:
      'Activité terminée avec une indication verbale. La confiance déclarée reste faible; échange à compléter.',
  },
  {
    id: 'o063-1',
    patientId: 'p063',
    sessionId: 's063-1',
    date: '2026-09-21T15:35:00+02:00',
    activity: 'Rejoindre la boulangerie du quartier',
    routeId: 'p063-boulangerie',
    completed: true,
    humanHelp: 'verbal',
    difficulty: 'moderate',
    confidence: 'moderate',
    patientFeedback:
      'Une indication m’a aidé à retrouver le dernier passage vers la boulangerie.',
    clinicianNote:
      'Activité terminée après une indication verbale; poursuivre le travail sur ce trajet.',
  },
  {
    id: 'o063-2',
    patientId: 'p063',
    sessionId: 's063-2',
    date: '2026-10-05T09:35:00+02:00',
    activity: 'Rejoindre l’accueil du centre depuis le parvis',
    routeId: 'p063-centre',
    completed: true,
    humanHelp: 'none',
    difficulty: 'low',
    confidence: 'high',
    patientFeedback:
      'J’ai retrouvé l’accueil sans hésitation pendant cet essai.',
    clinicianNote:
      'Activité terminée sans aide humaine; objectif validé par le professionnel sur ce parcours familier.',
  },
  {
    id: 'o078-1',
    patientId: 'p078',
    sessionId: 's078-1',
    date: '2026-09-20T10:30:00+02:00',
    activity: 'Rentrer au lieu de vie depuis le centre',
    routeId: 'p078-retour',
    completed: false,
    humanHelp: 'accompanied',
    difficulty: 'high',
    confidence: 'low',
    patientFeedback: 'Je ne souhaitais pas continuer le retour cette fois-ci.',
    clinicianNote:
      'Activité interrompue à la demande de la personne et retour accompagné par le professionnel.',
  },
  {
    id: 'o078-2',
    patientId: 'p078',
    sessionId: 's078-2',
    date: '2026-10-04T10:30:00+02:00',
    activity: 'Reprendre le retour au lieu de vie',
    routeId: 'p078-retour',
    completed: true,
    humanHelp: 'accompanied',
    difficulty: 'high',
    confidence: 'moderate',
    patientFeedback:
      'J’ai fait le retour avec vous; cela reste difficile et j’ai encore besoin d’être accompagné.',
    clinicianNote:
      'Activité terminée avec accompagnement. La difficulté déclarée reste élevée; ne pas conclure à une réalisation sans aide.',
  },
]

const DAY = 24 * 60 * 60 * 1000

export function getFunctionalHistory(
  patientId: string,
  days = 30,
): FunctionalObservation[] {
  const end = DEMO_NOW.getTime()
  const start = end - days * DAY
  return functionalObservations
    .filter((observation) => {
      const timestamp = new Date(observation.date).getTime()
      return (
        observation.patientId === patientId &&
        timestamp >= start &&
        timestamp <= end
      )
    })
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
}

export interface HabitMetrics {
  activeDays: number
  dailyJourneys: number
  weeklyFrequency: number
  totalMinutes: number
  averageMinutes: number
  familiarJourneys: number
  newJourneys: number
  uniqueRoutes: number
}

export function getHabitMetrics(records: Journey[], days = 30): HabitMetrics {
  const daily = records.filter((journey) => journey.context === 'daily')
  const calendarDate = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Paris',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
  const activeDays = new Set(
    daily.map((journey) => calendarDate.format(new Date(journey.date))),
  ).size
  const totalMinutes = daily.reduce(
    (sum, journey) => sum + journey.durationMinutes,
    0,
  )
  return {
    activeDays,
    dailyJourneys: daily.length,
    weeklyFrequency: days > 0 ? (activeDays * 7) / days : 0,
    totalMinutes,
    averageMinutes: daily.length > 0 ? totalMinutes / daily.length : 0,
    familiarJourneys: daily.filter(
      (journey) => journey.environment === 'familiar',
    ).length,
    newJourneys: daily.filter((journey) => journey.environment === 'new')
      .length,
    uniqueRoutes: new Set(daily.map((journey) => journey.routeId)).size,
  }
}

export interface RouteComparison {
  key: string
  routeId: string
  label: string
  context: Context
  journeys: number
  firstDate: string
  lastDate: string
  previousRequests: number | null
  recentRequests: number | null
  automaticAssistances: number
  totalRequested: number
}

export function getRouteComparisons(records: Journey[]): RouteComparison[] {
  const groups = new Map<string, Journey[]>()
  for (const journey of records) {
    const key = `${journey.routeId}:${journey.context}`
    const group = groups.get(key) ?? []
    group.push(journey)
    groups.set(key, group)
  }
  const averageRequests = (group: Journey[]) =>
    group.reduce((sum, journey) => sum + journey.requestedAssistances, 0) /
    group.length
  return [...groups.entries()]
    .map(([key, group]) => {
      const ordered = [...group].sort(
        (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
      )
      const half = Math.floor(ordered.length / 2)
      return {
        key,
        routeId: ordered[0].routeId,
        label: ordered[0].routeName,
        context: ordered[0].context,
        journeys: ordered.length,
        firstDate: ordered[0].date,
        lastDate: ordered[ordered.length - 1].date,
        previousRequests:
          ordered.length >= 2 ? averageRequests(ordered.slice(0, half)) : null,
        recentRequests:
          ordered.length >= 2 ? averageRequests(ordered.slice(half)) : null,
        automaticAssistances: ordered.reduce(
          (sum, journey) => sum + journey.automaticAssistances,
          0,
        ),
        totalRequested: ordered.reduce(
          (sum, journey) => sum + journey.requestedAssistances,
          0,
        ),
      }
    })
    .sort(
      (a, b) => new Date(b.lastDate).getTime() - new Date(a.lastDate).getTime(),
    )
}

export function getRequestedAssistanceTrend(
  records: Journey[],
  days: number,
): { label: string; assistances: number }[] {
  // Preserve the existing period bins while counting only voluntary requests.
  return getAssistanceTrend(
    records.map((journey) => ({ ...journey, automaticAssistances: 0 })),
    days,
  )
}
