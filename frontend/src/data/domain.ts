// View models and pure selectors. Fixture data stays in demo.ts for legacy unit tests only.
export type Context = 'session' | 'daily' | 'unknown'
export type Category = 'obstacle' | 'entrance' | 'landmark' | 'other'
export type GoalStatus = 'todo' | 'progress' | 'achieved'
export interface Goal { id: string; title: string; status: GoalStatus; observation: string; version: number; priority: number }
export interface Patient { id: string; label: string; initials: string; status: 'active'|'review'; reviewAction?: string; goals: Goal[] }
export interface JourneyEvent { id: string; category: Category; offsetMinutes: number; description: string; voice: string; position?: string; kind: string; simulated: boolean|null }
export interface Journey {
  id: string; patientId: string; date: string; context: Context; routeId: string|null; routeName: string;
  environment: 'familiar'|'new'|'unknown'; durationMinutes: number|null; distanceKm: number|null;
  automaticAssistances: number|null; requestedAssistances: number|null; events: JourneyEvent[]; location: string;
  syncStatus: 'complete'|'partial'|'unknown'; sourceMode: 'real'|'simulated'|'unknown'
  syncIssue?: string
}
export interface Session { id: string; patientId: string; date: string; endedAt: string|null; objective: string; observation: string; status: 'upcoming'|'completed'|'cancelled'; version: number }
export interface FunctionalObservation {
  id: string; patientId: string; sessionId: string; goalId: string|null; journeyId: string|null; date: string; activity: string;
  completed: boolean|null; humanHelp: 'none'|'verbal'|'accompanied'|'unknown'; difficulty: 'low'|'moderate'|'high'|'unknown';
  confidence: 'low'|'moderate'|'high'|'unknown'; patientFeedback: string; clinicianNote: string; version: number
}
export interface DataSet { patients: Patient[]; journeys: Journey[]; sessions: Session[]; functionalObservations: FunctionalObservation[] }
export const contextLabels: Record<Context,string> = { daily:'Vie quotidienne',session:'En séance',unknown:'Non renseigné' }
export const categoryLabels: Record<Category,string> = { obstacle:'Obstacle',entrance:'Entrée de bâtiment',landmark:'Point de repère',other:'Autre situation' }
export const goalStatusLabels: Record<GoalStatus,string> = { todo:'À travailler',progress:'En cours',achieved:'Atteint' }
export const humanHelpLabels = { none:'Sans aide humaine',verbal:'Indication verbale',accompanied:'Accompagnement',unknown:'Non renseigné' }
export const difficultyLabels = { low:'Faible',moderate:'Modérée',high:'Élevée',unknown:'Non renseignée' }
export const confidenceLabels = { low:'Faible',moderate:'Modérée',high:'Élevée',unknown:'Non renseignée' }
const DAY=86400000
export const dayKey=(date: Date|string) => new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(date))
export function formatDate(date: string|Date,options?: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',...(options??{day:'numeric',month:'short',year:'numeric'})}).format(new Date(date))
}
export function formatNumber(value: number|null,maxDecimals=1) {
  return value===null ? '—' : new Intl.NumberFormat('fr-FR',{maximumFractionDigits:maxDecimals}).format(value)
}
export function shiftDay(day: string,offset: number) { return new Date(Date.parse(day+'T12:00:00Z')+offset*DAY).toISOString().slice(0,10) }
export function parisMidnight(day: string) {
  const nominal=Date.parse(day+'T00:00:00Z')
  const hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Paris',hour:'2-digit',hourCycle:'h23'}).format(nominal))
  return new Date(nominal-hour*3600000).toISOString()
}
export function dateRange(reference: Date,days=30) {
  const today=dayKey(reference)
  return { from:parisMidnight(shiftDay(today,1-days)),to:parisMidnight(shiftDay(today,1)) }
}
export function within(value: string,from: string,to: string) { const date=Date.parse(value);return date>=Date.parse(from)&&date<Date.parse(to) }
export function sumKnown(values: (number|null)[]) { return values.some(v=>v===null) ? null : values.reduce<number>((a,v)=>a+(v??0),0) }
export function getMetrics(records: Journey[]) {
  return { journeys:records.length,distanceKm:sumKnown(records.map(j=>j.distanceKm)),
    durationMinutes:sumKnown(records.map(j=>j.durationMinutes)),events:records.reduce((n,j)=>n+j.events.length,0),
    automaticAssistances:sumKnown(records.map(j=>j.automaticAssistances)),requestedAssistances:sumKnown(records.map(j=>j.requestedAssistances)) }
}
export function getHabitMetrics(records: Journey[],days=30) {
  const daily=records.filter(j=>j.context==='daily'),activeDays=new Set(daily.map(j=>dayKey(j.date))).size
  const totalMinutes=sumKnown(daily.map(j=>j.durationMinutes))
  return { activeDays,dailyJourneys:daily.length,weeklyFrequency:activeDays*7/days,totalMinutes,
    averageMinutes:totalMinutes===null?null:daily.length?totalMinutes/daily.length:0,
    familiarJourneys:daily.filter(j=>j.environment==='familiar').length,newJourneys:daily.filter(j=>j.environment==='new').length,
    uniqueRoutes:new Set(daily.flatMap(j=>j.routeId?[j.routeId]:[])).size }
}
export function getRouteComparisons(records: Journey[]) {
  const groups=new Map<string,Journey[]>()
  for(const j of records) { if(!j.routeId||j.context==='unknown'||j.requestedAssistances===null)continue;const key=j.routeId+':'+j.context+':'+j.sourceMode;groups.set(key,[...(groups.get(key)??[]),j]) }
  return [...groups].map(([key,group])=>{
    const ordered=group.toSorted((a,b)=>a.date.localeCompare(b.date)),half=Math.floor(ordered.length/2)
    const average=(items:Journey[])=>{const sum=sumKnown(items.map(j=>j.requestedAssistances));return sum===null?null:sum/items.length}
    return { key,routeId:ordered[0].routeId,label:ordered[0].routeName,context:ordered[0].context,journeys:ordered.length,
      firstDate:ordered[0].date,lastDate:ordered.at(-1)!.date,previousRequests:half?average(ordered.slice(0,half)):null,recentRequests:half?average(ordered.slice(half)):null }
  })
}
export function getRequestedAssistanceTrend(records: Journey[],days: number,reference:Date) {
  const range=dateRange(reference,days),start=Date.parse(range.from),end=Date.parse(range.to),count=days<=7?days:6
  const bins=Array.from({length:count},(_,i)=>({label:formatDate(new Date(start+i*(end-start)/count),{day:'numeric',month:'short'}),assistances:0 as number|null}))
  for(const j of records) {
    if(!within(j.date,range.from,range.to))continue
    const i=Math.min(count-1,Math.floor((Date.parse(j.date)-start)/(end-start)*count))
    bins[i].assistances=bins[i].assistances===null||j.requestedAssistances===null?null:bins[i].assistances!+j.requestedAssistances
  }
  return bins
}
export function getCategoryDistribution(records:Journey[]) {
  const counts=new Map<Category,number>()
  for(const j of records)for(const e of j.events)if(e.kind==='alert_emitted')counts.set(e.category,(counts.get(e.category)??0)+1)
  return (Object.keys(categoryLabels) as Category[]).map(category=>({category,label:categoryLabels[category],count:counts.get(category)??0}))
}
export function createSelectors(data:DataSet,reference:Date) {
  const getPatient=(id:string)=>data.patients.find(p=>p.id===id)
  const getPatientJourneys=(id:string,days=30,context:'all'|Context='all')=>{
    const range=dateRange(reference,days)
    return data.journeys.filter(j=>j.patientId===id&&within(j.date,range.from,range.to)&&(context==='all'||j.context===context)).toSorted((a,b)=>b.date.localeCompare(a.date))
  }
  const getFunctionalHistory=(id:string,days=30)=>{
    const range=dateRange(reference,days)
    return data.functionalObservations.filter(o=>o.patientId===id&&within(o.date,range.from,range.to)).toSorted((a,b)=>b.date.localeCompare(a.date))
  }
  const getNextSession=(id:string)=>data.sessions.filter(s=>s.patientId===id&&s.status==='upcoming'&&Date.parse(s.date)>reference.getTime()).toSorted((a,b)=>a.date.localeCompare(b.date))[0]
  const getLastSession=(id:string)=>data.sessions.filter(s=>s.patientId===id&&s.status==='completed'&&Date.parse(s.date)<=reference.getTime()).toSorted((a,b)=>b.date.localeCompare(a.date))[0]
  const relativeDate=(value:string)=>{
    const delta=Math.round((Date.parse(dayKey(reference))-Date.parse(dayKey(value)))/DAY),time=formatDate(value,{hour:'2-digit',minute:'2-digit'})
    return delta===0?`Aujourd’hui à ${time}`:delta===1?`Hier à ${time}`:delta===-1?`Demain à ${time}`:formatDate(value)
  }
  const getWeeklyActivity=()=>{
    const range=dateRange(reference,28),start=Date.parse(range.from),end=Date.parse(range.to)
    const bins=Array.from({length:4},(_,i)=>({label:formatDate(new Date(start+i*(end-start)/4),{day:'numeric',month:'short'}),session:0,daily:0}))
    for(const j of data.journeys)if(j.context!=='unknown'&&within(j.date,range.from,range.to)){const i=Math.min(3,Math.floor((Date.parse(j.date)-start)/(end-start)*4));bins[i][j.context]++}
    return bins
  }
  const getPreparation=(id:string)=>{
    const lastSession=getLastSession(id),records=getPatientJourneys(id,31).filter(j=>!lastSession||Date.parse(j.date)>Date.parse(lastSession.date))
    const goals=getPatient(id)?.goals.filter(g=>g.status!=='achieved')??[]
    return { lastSession,metrics:getMetrics(records),goals,
      facts:[`${records.length} déplacements enregistrés dans la fenêtre chargée, après la dernière séance disponible.`,
        'La fenêtre consultée couvre au maximum les 31 derniers jours. Les données manquantes restent non renseignées.'],
      suggestions:goals.map(g=>g.observation||`Reprendre l’objectif : ${g.title}`) }
  }
  return {getPatient,getPatientJourneys,getFunctionalHistory,getNextSession,getLastSession,relativeDate,getWeeklyActivity,getPreparation}
}
