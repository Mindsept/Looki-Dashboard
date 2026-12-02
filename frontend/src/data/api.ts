import type * as Api from './api-types'
import type { Patient, Journey, Session, FunctionalObservation, Goal } from './domain'

export interface Account { id:string;name:string;role:'clinician'|'reader';center_id:string;demo:boolean;reference_date:string;database:'postgresql' }
export class ApiError extends Error { status:number;code:string;constructor(status:number,code:string,message:string){super(message);this.status=status;this.code=code} }
let activeRequests=0
const requestQueue:Array<()=>void>=[]
export async function api<T>(path:string,options:RequestInit={}) : Promise<T> {
  // Bound work across all patients, and start the timeout after leaving the browser queue.
  await new Promise<void>(resolve=>{const start=()=>{activeRequests++;resolve()};if(activeRequests<4)start();else requestQueue.push(start)})
  try {
  options.signal?.throwIfAborted()
  const timeout=AbortSignal.timeout(10000)
  const response=await fetch(path,{...options,cache:'no-store',credentials:'same-origin',
    signal:options.signal?AbortSignal.any([options.signal,timeout]):timeout,
    headers:{'Content-Type':'application/json','X-Looki-CSRF':'1',...options.headers}})
  if(!response.ok){let problem:{code?:string;detail?:string}={};try{problem=await response.json()}catch{/* nginx may return HTML */}
    throw new ApiError(response.status,problem.code??'api_error',problem.detail??`Service indisponible (${response.status})`)}
  return await response.json() as T
  } finally { activeRequests--;requestQueue.shift()?.() }
}
export async function allPages<T>(path:string,params:Record<string,string>={},signal?:AbortSignal):Promise<T[]> {
  const result:T[]=[],seen=new Set<string>();let cursor:string|null=null
  do {
    const query:URLSearchParams=new URLSearchParams({...params,limit:'200',...(cursor?{cursor}:{})})
    const page:{data:T[];page:Api.Page}=await api<{data:T[];page:Api.Page}>(`${path}?${query}`,{signal})
    if(!Array.isArray(page.data)||!page.page||page.page.has_more!==(page.page.next_cursor!==null))throw new Error('Pagination API invalide')
    result.push(...page.data);cursor=page.page.next_cursor
    if(cursor){if(seen.has(cursor))throw new Error('Curseur de pagination répété');seen.add(cursor)}
  }while(cursor)
  return result
}
export const patientPath=(id:string)=>`/api/v1/dashboard/patients/${encodeURIComponent(id)}`
export const goalView=(g:Api.Goal):Goal=>({id:g.id,title:g.title,status:g.status,observation:g.note,version:g.version,priority:g.priority})
export const patientView=(p:Api.Patient,goals:Api.Goal[]):Patient=>({id:p.id,label:p.label,initials:p.label.split(' ').map(x=>x[0]).slice(0,2).join(''),status:p.review_status,reviewAction:p.review_reason??undefined,goals:goals.map(goalView)})
export const sessionView=(s:Api.Appointment):Session=>({id:s.id,patientId:s.patient_id,date:s.scheduled_at,endedAt:s.ended_at,objective:s.objective,observation:s.note,status:s.status,version:s.version})
export const observationView=(o:Api.Observation):FunctionalObservation=>({id:o.id,patientId:o.patient_id,sessionId:o.appointment_id,goalId:o.goal_id,journeyId:o.journey_id,date:o.observed_at,activity:o.activity,completed:o.completed,humanHelp:o.human_help,difficulty:o.difficulty,confidence:o.confidence,patientFeedback:o.patient_feedback,clinicianNote:o.clinician_note,version:o.version})
export const journeyView=(j:Api.Journey,events:Api.ActivityEvent[]):Journey=>({id:j.id,patientId:j.patient_id,date:j.started_at,context:j.context,routeId:j.route_id,routeName:j.route_name??'Parcours non renseigné',environment:j.environment,durationMinutes:j.active_duration_seconds===null?null:j.active_duration_seconds/60,distanceKm:j.distance_meters===null?null:j.distance_meters/1000,automaticAssistances:j.emitted_alerts,requestedAssistances:j.requested_assistances,location:j.route_name??'Position non renseignée',syncStatus:j.sync_status,sourceMode:j.source_mode,syncIssue:j.vision_status==='purged'?'Historique Vision indisponible après suppression à la source. Les totaux restent inconnus.':j.vision_status==='source_mismatch'?'La connexion à la source Vision doit être vérifiée. Les totaux restent inconnus.':undefined,
  events:events.map(e=>({id:e.id,category:e.kind==='alert_emitted'?'obstacle':'other',offsetMinutes:(Date.parse(e.occurred_at)-Date.parse(j.started_at))/60000,description:e.description??eventLabels[e.kind],voice:'',kind:e.kind,simulated:e.simulated}))})
export const eventLabels:Record<Api.ActivityEvent['kind'],string>={alert_emitted:'Alerte émise',answer_persisted:'Réponse persistée',assistance_requested:'Demande volontaire',alert_playback:'Lecture du clip d’alerte',assistance_generation:'Génération de la réponse',assistance_playback:'Lecture de la réponse Lio',quality:'Diagnostic de collecte'}
export async function createClinical<T>(patientId:string,collection:string,body:unknown,key:string) {
  return api<T>(`${patientPath(patientId)}/${collection}`,{method:'POST',headers:{'Idempotency-Key':key},body:JSON.stringify(body)})
}
export async function patchClinical<T>(patientId:string,collection:string,id:string,version:number,body:unknown) {
  return api<T>(`${patientPath(patientId)}/${collection}/${id}`,{method:'PATCH',headers:{'If-Match':`"${version}"`},body:JSON.stringify(body)})
}
