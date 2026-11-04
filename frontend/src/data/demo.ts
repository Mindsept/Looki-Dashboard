export type Context = 'session' | 'daily'
export type Category = 'obstacle' | 'entrance' | 'landmark' | 'other'
export type GoalStatus = 'todo' | 'progress' | 'achieved'

export interface Goal {
  id: string
  title: string
  status: GoalStatus
  observation: string
}

export interface Patient {
  id: string
  label: string
  initials: string
  status: 'active' | 'review'
  reviewAction?: string
  goals: Goal[]
}

export interface JourneyEvent {
  id: string
  category: Category
  offsetMinutes: number
  description: string
  voice: string
  position?: string
}

export interface Journey {
  id: string
  patientId: string
  date: string
  context: Context
  routeId: string
  routeName: string
  environment: 'familiar' | 'new'
  durationMinutes: number
  distanceKm: number
  automaticAssistances: number
  requestedAssistances: number
  events: JourneyEvent[]
  location: string
}

export interface Session {
  id: string
  patientId: string
  date: string
  objective: string
  observation: string
  status: 'upcoming' | 'completed'
}

// A fixed reference keeps this illustrative dataset coherent on every demo day.
export const DEMO_NOW = new Date('2026-10-08T12:00:00+02:00')
const DAY = 24 * 60 * 60 * 1000
const locale = 'fr-FR'
const timeZone = 'Europe/Paris'

export const contextLabels: Record<Context, string> = {
  session: 'En séance',
  daily: 'Vie quotidienne',
}

export const categoryLabels: Record<Category, string> = {
  obstacle: 'Obstacles',
  entrance: 'Entrées et portes',
  landmark: 'Points de repère',
  other: 'Autres',
}

export const goalStatusLabels: Record<GoalStatus, string> = {
  todo: 'À travailler',
  progress: 'En progression',
  achieved: 'Atteint',
}

export const patients: Patient[] = [
  {
    id: 'p024',
    label: 'Patient 024',
    initials: '024',
    status: 'review',
    reviewAction: 'Séance à préparer',
    goals: [
      {
        id: 'g024-1',
        title: 'Rejoindre l’épicerie du quartier',
        status: 'progress',
        observation:
          'Reprendre le trajet, l’arrivée et le ressenti avec le professionnel.',
      },
      {
        id: 'g024-2',
        title: 'Rejoindre l’arrêt de bus des Jardins',
        status: 'todo',
        observation:
          'Prévoir un trajet accompagné puis faire décrire les difficultés rencontrées.',
      },
      {
        id: 'g024-3',
        title: 'Rejoindre l’accueil du centre depuis le parvis',
        status: 'achieved',
        observation:
          'Objectif validé par le professionnel lors de la séance du 29 septembre.',
      },
    ],
  },
  {
    id: 'p031',
    label: 'Patient 031',
    initials: '031',
    status: 'active',
    goals: [
      {
        id: 'g031-1',
        title: 'Aller au commerce de proximité',
        status: 'progress',
        observation:
          'Reprendre les étapes du trajet et les aides humaines nécessaires.',
      },
      {
        id: 'g031-2',
        title: 'Trouver l’arrêt de bus pour revenir au centre',
        status: 'todo',
        observation:
          'Reprendre le parcours interrompu lors de la dernière séance.',
      },
    ],
  },
  {
    id: 'p042',
    label: 'Patient 042',
    initials: '042',
    status: 'review',
    reviewAction: 'Parcours à reprendre',
    goals: [
      {
        id: 'g042-1',
        title: 'Rejoindre les commerces de la place des Tilleuls',
        status: 'progress',
        observation:
          'Comparer la difficulté déclarée et l’aide humaine pendant un prochain essai.',
      },
      {
        id: 'g042-2',
        title: 'Rentrer au domicile depuis la place',
        status: 'progress',
        observation:
          'Reprendre le retour au lieu connu et le ressenti à l’arrivée.',
      },
      {
        id: 'g042-3',
        title: 'Rejoindre l’accueil du centre',
        status: 'achieved',
        observation:
          'Objectif validé par le professionnel pendant la séance du 25 septembre.',
      },
    ],
  },
  {
    id: 'p057',
    label: 'Patient 057',
    initials: '057',
    status: 'review',
    reviewAction: 'Compte rendu à compléter',
    goals: [
      {
        id: 'g057-1',
        title: 'Aller de l’accueil à la salle d’activité',
        status: 'progress',
        observation: 'Compléter l’observation de la séance du 6 octobre.',
      },
      {
        id: 'g057-2',
        title: 'Rentrer au lieu de vie par le trajet familier',
        status: 'todo',
        observation:
          'Prévoir un essai accompagné et recueillir le ressenti à l’arrivée.',
      },
    ],
  },
  {
    id: 'p063',
    label: 'Patient 063',
    initials: '063',
    status: 'active',
    goals: [
      {
        id: 'g063-1',
        title: 'Rejoindre la boulangerie du quartier',
        status: 'progress',
        observation:
          'Faire décrire les étapes du trajet et la confiance ressentie.',
      },
      {
        id: 'g063-2',
        title: 'Rejoindre l’accueil du centre',
        status: 'achieved',
        observation: 'Objectif validé en séance le 5 octobre.',
      },
      {
        id: 'g063-3',
        title: 'Rejoindre l’arrêt de bus du quartier',
        status: 'todo',
        observation:
          'Préparer un trajet accompagné, puis noter l’aide apportée.',
      },
    ],
  },
  {
    id: 'p078',
    label: 'Patient 078',
    initials: '078',
    status: 'active',
    goals: [
      {
        id: 'g078-1',
        title: 'Rentrer au lieu de vie depuis le centre',
        status: 'progress',
        observation: 'Reprendre le trajet et décrire la difficulté au retour.',
      },
      {
        id: 'g078-2',
        title: 'Rejoindre le commerce de proximité',
        status: 'todo',
        observation:
          'Prévoir un premier parcours accompagné avec un retour sur la confiance déclarée.',
      },
    ],
  },
]

interface EventTemplate {
  category: Category
  description: string
  voice: string
  position?: string
}

const eventTemplates: EventTemplate[] = [
  {
    category: 'obstacle',
    description: 'Un mobilier bas est signalé sur le parcours.',
    voice: 'Mobilier bas devant vous, légèrement à droite.',
    position: 'Allée des Tilleuls, près du banc (lieu fictif)',
  },
  {
    category: 'entrance',
    description: 'L’entrée du bâtiment est repérée.',
    voice: 'Entrée du bâtiment à gauche, à environ trois mètres.',
    position: 'Parvis du centre, côté accueil (lieu fictif)',
  },
  {
    category: 'landmark',
    description: 'Un repère fixe est annoncé à une intersection.',
    voice: 'Le repère de la place se trouve sur votre gauche.',
    position: 'Place des Tilleuls, première intersection (lieu fictif)',
  },
  {
    category: 'obstacle',
    description: 'Un objet temporaire est détecté près du passage.',
    voice: 'Objet près du passage, devant vous à environ deux mètres.',
    position: 'Promenade des Jardins, entrée nord (lieu fictif)',
  },
  {
    category: 'other',
    description: 'Une description de l’environnement est demandée.',
    voice: 'Un espace ouvert devant vous, avec un passage sur la droite.',
  },
  {
    category: 'entrance',
    description: 'Une porte intérieure est repérée.',
    voice: 'Porte sur votre droite, à environ un mètre.',
    position: 'Centre, couloir de l’accueil (lieu fictif)',
  },
  {
    category: 'landmark',
    description: 'Le repère d’arrivée est retrouvé.',
    voice: 'Repère d’arrivée devant vous, près de l’accueil.',
    position: 'Centre, hall d’accueil (lieu fictif)',
  },
]

// [day offset from the reference, context, minutes, km, automatic, requested]
type JourneySeed = [number, Context, number, number, number, number]
const journeySeeds: Record<string, JourneySeed[]> = {
  p024: [
    [0, 'daily', 27, 1.3, 5, 2],
    [2, 'daily', 32, 1.7, 6, 2],
    [4, 'session', 25, 0.8, 4, 1],
    [7, 'daily', 26, 1.3, 3, 2],
    [9, 'session', 26, 0.8, 5, 1],
    [15, 'daily', 31, 1.7, 4, 2],
    [22, 'session', 24, 0.7, 3, 1],
    [27, 'daily', 25, 1.2, 3, 1],
  ],
  p031: [
    [1, 'daily', 34, 1.8, 4, 1],
    [3, 'session', 27, 0.9, 3, 1],
    [6, 'daily', 23, 1.1, 3, 0],
    [10, 'daily', 33, 1.7, 4, 1],
    [14, 'session', 26, 0.8, 3, 1],
    [21, 'daily', 24, 1.1, 3, 1],
    [26, 'session', 25, 0.9, 2, 1],
  ],
  p042: [
    [0, 'daily', 36, 1.8, 7, 3],
    [1, 'daily', 27, 1.3, 5, 2],
    [5, 'session', 29, 1.0, 5, 2],
    [8, 'daily', 37, 1.9, 6, 2],
    [13, 'session', 28, 0.9, 4, 2],
    [20, 'daily', 28, 1.3, 4, 1],
    [25, 'session', 30, 1.0, 4, 1],
  ],
  p057: [
    [1, 'daily', 19, 0.7, 3, 1],
    [2, 'session', 25, 0.6, 4, 1],
    [5, 'daily', 20, 0.7, 3, 1],
    [11, 'session', 26, 0.6, 4, 1],
    [16, 'daily', 18, 0.7, 2, 1],
    [23, 'session', 24, 0.6, 3, 1],
  ],
  p063: [
    [1, 'daily', 30, 1.5, 4, 1],
    [3, 'session', 29, 1.1, 3, 1],
    [6, 'daily', 34, 1.8, 4, 2],
    [12, 'daily', 29, 1.5, 3, 1],
    [17, 'session', 28, 0.9, 3, 1],
    [24, 'daily', 33, 1.7, 3, 1],
  ],
  p078: [
    [2, 'daily', 19, 0.7, 3, 2],
    [4, 'session', 23, 0.6, 4, 2],
    [6, 'daily', 21, 0.8, 3, 1],
    [9, 'daily', 20, 0.7, 4, 2],
    [18, 'session', 22, 0.6, 3, 2],
    [26, 'daily', 22, 0.8, 3, 1],
  ],
}

interface DemoRoute {
  routeId: string
  routeName: string
  environment: Journey['environment']
}

// Route and familiarity are manually specified fictional context, never inferred
// from assistance counts, detections or how often a journey was recorded.
const patientRoutes: Record<
  string,
  { session: DemoRoute; daily: DemoRoute[] }
> = {
  p024: {
    session: {
      routeId: 'p024-centre',
      routeName: 'Parvis vers l’accueil du centre',
      environment: 'familiar',
    },
    daily: [
      {
        routeId: 'p024-epicerie',
        routeName: 'Lieu de vie vers l’épicerie',
        environment: 'familiar',
      },
      {
        routeId: 'p024-bus',
        routeName: 'Lieu de vie vers l’arrêt des Jardins',
        environment: 'new',
      },
    ],
  },
  p031: {
    session: {
      routeId: 'p031-centre',
      routeName: 'Accueil vers la salle d’activité',
      environment: 'familiar',
    },
    daily: [
      {
        routeId: 'p031-commerce',
        routeName: 'Lieu de vie vers le commerce de proximité',
        environment: 'familiar',
      },
      {
        routeId: 'p031-bus',
        routeName: 'Quartier vers l’arrêt de bus',
        environment: 'new',
      },
    ],
  },
  p042: {
    session: {
      routeId: 'p042-centre',
      routeName: 'Parvis vers l’accueil du centre',
      environment: 'familiar',
    },
    daily: [
      {
        routeId: 'p042-commerces',
        routeName: 'Lieu de vie vers les commerces de la place',
        environment: 'new',
      },
      {
        routeId: 'p042-retour',
        routeName: 'Place vers le lieu de vie',
        environment: 'familiar',
      },
    ],
  },
  p057: {
    session: {
      routeId: 'p057-salle',
      routeName: 'Accueil vers la salle d’activité',
      environment: 'familiar',
    },
    daily: [
      {
        routeId: 'p057-retour',
        routeName: 'Centre vers le lieu de vie',
        environment: 'familiar',
      },
    ],
  },
  p063: {
    session: {
      routeId: 'p063-centre',
      routeName: 'Parvis vers l’accueil du centre',
      environment: 'familiar',
    },
    daily: [
      {
        routeId: 'p063-boulangerie',
        routeName: 'Lieu de vie vers la boulangerie',
        environment: 'familiar',
      },
      {
        routeId: 'p063-bus',
        routeName: 'Lieu de vie vers l’arrêt de bus',
        environment: 'new',
      },
    ],
  },
  p078: {
    session: {
      routeId: 'p078-retour',
      routeName: 'Centre vers le lieu de vie',
      environment: 'familiar',
    },
    daily: [
      {
        routeId: 'p078-retour',
        routeName: 'Centre vers le lieu de vie',
        environment: 'familiar',
      },
      {
        routeId: 'p078-commerce',
        routeName: 'Lieu de vie vers le commerce de proximité',
        environment: 'new',
      },
    ],
  },
}

export const journeys: Journey[] = Object.entries(journeySeeds).flatMap(
  ([patientId, seeds], patientIndex) =>
    seeds.map(
      (
        [
          daysAgo,
          context,
          durationMinutes,
          distanceKm,
          automaticAssistances,
          requestedAssistances,
        ],
        index,
      ) => {
        const id = `j${patientId}-${index + 1}`
        const routes = patientRoutes[patientId]
        const dailyIndex = seeds
          .slice(0, index)
          .filter((seed) => seed[1] === 'daily').length
        const route =
          context === 'session'
            ? routes.session
            : routes.daily[dailyIndex % routes.daily.length]
        const date = new Date(
          DEMO_NOW.getTime() -
            daysAgo * DAY -
            (1 + patientIndex * 0.2) * 60 * 60 * 1000,
        )
        const eventCount = Math.min(
          3 + ((patientIndex + index) % 3),
          automaticAssistances + requestedAssistances,
        )
        const events: JourneyEvent[] = Array.from(
          { length: eventCount },
          (_, eventIndex) => {
            const template =
              eventTemplates[
                (patientIndex + index + eventIndex) % eventTemplates.length
              ]
            return {
              ...template,
              id: `${id}-e${eventIndex + 1}`,
              offsetMinutes: Math.round(
                ((eventIndex + 1) / (eventCount + 1)) * durationMinutes,
              ),
            }
          },
        )
        return {
          id,
          patientId,
          date: date.toISOString(),
          context,
          ...route,
          durationMinutes,
          distanceKm,
          automaticAssistances,
          requestedAssistances,
          events,
          location: `${route.routeName} (lieu fictif)`,
        }
      },
    ),
)

export const sessions: Session[] = [
  {
    id: 's024-1',
    patientId: 'p024',
    date: '2026-09-29T09:00:00+02:00',
    status: 'completed',
    objective: 'Rejoindre l’accueil du centre depuis le parvis',
    observation:
      'Parcours réalisé avec une indication verbale; difficulté et confiance déclarées modérées.',
  },
  {
    id: 's024-2',
    patientId: 'p024',
    date: '2026-10-04T09:00:00+02:00',
    status: 'completed',
    objective: 'Rejoindre l’épicerie du quartier',
    observation:
      'Activité terminée sans aide humaine; la personne déclare une difficulté faible.',
  },
  {
    id: 's024-3',
    patientId: 'p024',
    date: '2026-10-09T09:30:00+02:00',
    status: 'upcoming',
    objective: 'Rejoindre l’arrêt de bus des Jardins',
    observation:
      'Noter l’aide humaine nécessaire et recueillir la confiance ressentie.',
  },
  {
    id: 's031-1',
    patientId: 'p031',
    date: '2026-09-24T10:00:00+02:00',
    status: 'completed',
    objective: 'Aller au commerce de proximité',
    observation:
      'Activité terminée sans aide humaine; confiance déclarée élevée sur ce trajet familier.',
  },
  {
    id: 's031-2',
    patientId: 'p031',
    date: '2026-10-05T10:00:00+02:00',
    status: 'completed',
    objective: 'Trouver l’arrêt de bus pour revenir au centre',
    observation:
      'Parcours interrompu avec accompagnement; difficulté élevée et confiance faible déclarées.',
  },
  {
    id: 's031-3',
    patientId: 'p031',
    date: '2026-10-12T10:00:00+02:00',
    status: 'upcoming',
    objective: 'Reprendre le trajet vers l’arrêt de bus',
    observation:
      'Échanger sur l’interruption précédente avant un nouvel essai accompagné.',
  },
  {
    id: 's042-1',
    patientId: 'p042',
    date: '2026-09-25T14:00:00+02:00',
    status: 'completed',
    objective: 'Rejoindre l’accueil du centre',
    observation:
      'Activité terminée sans aide humaine; confiance modérée déclarée, objectif validé sur ce trajet familier.',
  },
  {
    id: 's042-2',
    patientId: 'p042',
    date: '2026-10-03T10:00:00+02:00',
    status: 'completed',
    objective: 'Rejoindre les commerces de la place des Tilleuls',
    observation:
      'Activité terminée avec accompagnement; difficulté élevée déclarée sur ce parcours nouveau.',
  },
  {
    id: 's042-3',
    patientId: 'p042',
    date: '2026-10-09T14:00:00+02:00',
    status: 'upcoming',
    objective: 'Reprendre le trajet vers les commerces de la place',
    observation:
      'Comparer les aides humaines et recueillir le ressenti avant et après le trajet.',
  },
  {
    id: 's057-1',
    patientId: 'p057',
    date: '2026-09-27T11:00:00+02:00',
    status: 'completed',
    objective: 'Aller de l’accueil à la salle d’activité',
    observation:
      'Activité terminée avec accompagnement; difficulté et confiance modérées déclarées.',
  },
  {
    id: 's057-2',
    patientId: 'p057',
    date: '2026-10-06T09:00:00+02:00',
    status: 'completed',
    objective: 'Rejoindre la salle d’activité par le trajet familier',
    observation:
      'Activité terminée avec une indication verbale; confiance faible déclarée, échange à compléter.',
  },
  {
    id: 's057-3',
    patientId: 'p057',
    date: '2026-10-13T11:00:00+02:00',
    status: 'upcoming',
    objective: 'Rentrer au lieu de vie depuis le centre',
    observation:
      'Prévoir un essai accompagné puis noter la difficulté ressentie.',
  },
  {
    id: 's063-1',
    patientId: 'p063',
    date: '2026-09-21T15:00:00+02:00',
    status: 'completed',
    objective: 'Rejoindre la boulangerie du quartier',
    observation:
      'Activité terminée avec une indication verbale; difficulté modérée déclarée.',
  },
  {
    id: 's063-2',
    patientId: 'p063',
    date: '2026-10-05T09:00:00+02:00',
    status: 'completed',
    objective: 'Rejoindre l’accueil du centre depuis le parvis',
    observation:
      'Activité terminée sans aide humaine; confiance élevée déclarée, objectif validé par le professionnel.',
  },
  {
    id: 's063-3',
    patientId: 'p063',
    date: '2026-10-14T15:00:00+02:00',
    status: 'upcoming',
    objective: 'Rejoindre l’arrêt de bus du quartier',
    observation:
      'Prévoir un essai accompagné et recueillir les aides nécessaires et le ressenti.',
  },
  {
    id: 's078-1',
    patientId: 'p078',
    date: '2026-09-20T10:00:00+02:00',
    status: 'completed',
    objective: 'Rentrer au lieu de vie depuis le centre',
    observation:
      'Parcours interrompu avec accompagnement; difficulté élevée et confiance faible déclarées.',
  },
  {
    id: 's078-2',
    patientId: 'p078',
    date: '2026-10-04T10:00:00+02:00',
    status: 'completed',
    objective: 'Reprendre le retour au lieu de vie',
    observation:
      'Activité terminée avec accompagnement; confiance modérée déclarée, aide toujours nécessaire.',
  },
  {
    id: 's078-3',
    patientId: 'p078',
    date: '2026-10-15T10:30:00+02:00',
    status: 'upcoming',
    objective: 'Rejoindre le commerce de proximité',
    observation:
      'Prévoir un premier essai accompagné et échanger sur les demandes d’aide.',
  },
]

export function formatDate(
  date: string | Date,
  options?: Intl.DateTimeFormatOptions,
): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone,
    ...(options ?? { day: 'numeric', month: 'short', year: 'numeric' }),
  }).format(typeof date === 'string' ? new Date(date) : date)
}

export function formatNumber(value: number, maxDecimals = 1): string {
  return new Intl.NumberFormat(locale, {
    maximumFractionDigits: maxDecimals,
  }).format(value)
}

export function relativeDate(date: string): string {
  const value = new Date(date)
  const calendarDate = (input: Date) =>
    new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(input)
  const today = new Date(`${calendarDate(DEMO_NOW)}T00:00:00Z`).getTime()
  const day = new Date(`${calendarDate(value)}T00:00:00Z`).getTime()
  const difference = Math.round((today - day) / DAY)
  const time = new Intl.DateTimeFormat(locale, {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
  }).format(value)
  if (difference === 0) return `Aujourd’hui à ${time}`
  if (difference === 1) return `Hier à ${time}`
  if (difference > 1 && difference < 7) return `Il y a ${difference} jours`
  if (difference === -1) return `Demain à ${time}`
  if (difference < -1 && difference > -7)
    return `Dans ${Math.abs(difference)} jours`
  return formatDate(date)
}

export function getPatient(id: string): Patient | undefined {
  return patients.find((patient) => patient.id === id)
}

export function getPatientJourneys(
  patientId: string,
  days = 30,
  context: 'all' | Context = 'all',
): Journey[] {
  const end = DEMO_NOW.getTime()
  const start = end - days * DAY
  return journeys
    .filter((journey) => {
      const timestamp = new Date(journey.date).getTime()
      return (
        journey.patientId === patientId &&
        timestamp >= start &&
        timestamp <= end &&
        (context === 'all' || journey.context === context)
      )
    })
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
}

export function getMetrics(records: Journey[]) {
  const result = records.reduce(
    (metrics, journey) => ({
      journeys: metrics.journeys + 1,
      distanceKm: metrics.distanceKm + journey.distanceKm,
      assistances:
        metrics.assistances +
        journey.automaticAssistances +
        journey.requestedAssistances,
      durationMinutes: metrics.durationMinutes + journey.durationMinutes,
      events: metrics.events + journey.events.length,
      automaticAssistances:
        metrics.automaticAssistances + journey.automaticAssistances,
      requestedAssistances:
        metrics.requestedAssistances + journey.requestedAssistances,
    }),
    {
      journeys: 0,
      distanceKm: 0,
      assistances: 0,
      durationMinutes: 0,
      events: 0,
      automaticAssistances: 0,
      requestedAssistances: 0,
    },
  )
  return { ...result, distanceKm: Math.round(result.distanceKm * 100) / 100 }
}

export function getNextSession(patientId: string): Session | undefined {
  return sessions
    .filter(
      (session) =>
        session.patientId === patientId &&
        session.status === 'upcoming' &&
        new Date(session.date).getTime() > DEMO_NOW.getTime(),
    )
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())[0]
}

export function getLastSession(patientId: string): Session | undefined {
  return sessions
    .filter(
      (session) =>
        session.patientId === patientId &&
        session.status === 'completed' &&
        new Date(session.date).getTime() <= DEMO_NOW.getTime(),
    )
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())[0]
}

export function getWeeklyActivity(): {
  label: string
  session: number
  daily: number
}[] {
  const end = DEMO_NOW.getTime()
  const start = end - 28 * DAY
  const bins = Array.from({ length: 4 }, (_, index) => ({
    label: formatDate(new Date(start + index * 7 * DAY), {
      day: 'numeric',
      month: 'short',
      year: undefined,
    }),
    session: 0,
    daily: 0,
  }))
  for (const journey of journeys) {
    const timestamp = new Date(journey.date).getTime()
    if (timestamp < start || timestamp > end) continue
    const index = Math.min(3, Math.floor((timestamp - start) / (7 * DAY)))
    bins[index][journey.context] += 1
  }
  return bins
}

export function getAssistanceTrend(
  records: Journey[],
  days: number,
): { label: string; assistances: number }[] {
  if (days <= 0) return []
  const binCount = days <= 7 ? Math.ceil(days) : 6
  const end = DEMO_NOW.getTime()
  const start = end - days * DAY
  const width = (days * DAY) / binCount
  const bins = Array.from({ length: binCount }, (_, index) => ({
    label: formatDate(new Date(start + index * width), {
      day: 'numeric',
      month: 'short',
      year: undefined,
    }),
    assistances: 0,
  }))
  for (const journey of records) {
    const timestamp = new Date(journey.date).getTime()
    if (timestamp < start || timestamp > end) continue
    const index = Math.min(
      binCount - 1,
      Math.floor((timestamp - start) / width),
    )
    bins[index].assistances +=
      journey.automaticAssistances + journey.requestedAssistances
  }
  return bins
}

export function getCategoryDistribution(
  records: Journey[],
): { category: Category; label: string; count: number }[] {
  const categories: Category[] = ['obstacle', 'entrance', 'landmark', 'other']
  const counts = new Map<Category, number>(
    categories.map((category) => [category, 0]),
  )
  for (const journey of records) {
    for (const event of journey.events)
      counts.set(event.category, (counts.get(event.category) ?? 0) + 1)
  }
  return categories.map((category) => ({
    category,
    label: categoryLabels[category],
    count: counts.get(category) ?? 0,
  }))
}

const preparationSuggestions: Record<string, string[]> = {
  p024: [
    'Reprendre le trajet vers l’épicerie et recueillir le ressenti à l’arrivée.',
    'Préparer un essai accompagné vers l’arrêt de bus des Jardins.',
    'Échanger sur les demandes volontaires et les aides humaines nécessaires.',
  ],
  p031: [
    'Échanger sur l’interruption du trajet vers l’arrêt de bus.',
    'Reprendre le parcours et noter les aides humaines nécessaires.',
  ],
  p042: [
    'Reprendre le trajet vers les commerces de la place avec le professionnel.',
    'Faire décrire la difficulté rencontrée et la confiance ressentie.',
    'Comparer les demandes sur ce même parcours en vie quotidienne.',
  ],
  p057: [
    'Compléter l’échange sur la confiance ressentie en séance.',
    'Préparer le retour au lieu de vie par le trajet familier.',
  ],
  p063: [
    'Reprendre le trajet familier vers la boulangerie.',
    'Préparer l’essai vers l’arrêt de bus et noter l’aide humaine apportée.',
  ],
  p078: [
    'Reprendre le retour au lieu de vie et échanger sur l’aide nécessaire.',
    'Préparer un premier trajet accompagné vers le commerce de proximité.',
  ],
}

export function getPreparation(patientId: string): {
  lastSession: Session | undefined
  metrics: ReturnType<typeof getMetrics>
  facts: string[]
  goals: Goal[]
  suggestions: string[]
} {
  const patient = getPatient(patientId)
  const lastSession = getLastSession(patientId)
  const start = lastSession ? new Date(lastSession.date).getTime() : -Infinity
  const records = journeys.filter((journey) => {
    const timestamp = new Date(journey.date).getTime()
    return (
      journey.patientId === patientId &&
      timestamp > start &&
      timestamp <= DEMO_NOW.getTime()
    )
  })
  const metrics = getMetrics(records)
  const dailyRecords = records.filter((journey) => journey.context === 'daily')
  const dailyCount = dailyRecords.length
  const calendarDate = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
  const activeDays = new Set(
    dailyRecords.map((journey) => calendarDate.format(new Date(journey.date))),
  ).size
  const familiarCount = dailyRecords.filter(
    (journey) => journey.environment === 'familiar',
  ).length
  const facts: string[] = []
  if (records.length === 0) {
    facts.push('Aucun déplacement enregistré depuis la dernière séance.')
  } else {
    facts.push(
      `${dailyCount} déplacement${dailyCount > 1 ? 's' : ''} en vie quotidienne et ${records.length - dailyCount} en séance depuis la dernière séance.`,
    )
    facts.push(
      `Les déplacements quotidiens sont répartis sur ${activeDays} jour${activeDays > 1 ? 's' : ''} : ${familiarCount} sur des parcours familiers et ${dailyCount - familiarCount} sur des parcours nouveaux renseignés.`,
    )
    facts.push(
      `${metrics.requestedAssistances} assistance${metrics.requestedAssistances > 1 ? 's' : ''} demandée${metrics.requestedAssistances > 1 ? 's' : ''} et ${metrics.automaticAssistances} assistance${metrics.automaticAssistances > 1 ? 's' : ''} automatique${metrics.automaticAssistances > 1 ? 's' : ''} enregistrées.`,
    )
  }
  return {
    lastSession,
    metrics,
    facts,
    goals: patient?.goals.filter((goal) => goal.status !== 'achieved') ?? [],
    suggestions: [...(preparationSuggestions[patientId] ?? [])],
  }
}
