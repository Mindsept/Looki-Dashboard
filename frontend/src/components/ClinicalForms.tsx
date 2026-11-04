import { useRef, useState, type FormEvent } from 'react'
import { api, createClinical, patchClinical, ApiError } from '../data/api'
import { useLooki } from '../data/store'
import { Drawer } from './ui'
import type { Goal, FunctionalObservation, Session } from '../data/domain'

type Kind='goals'|'appointments'|'observations'
type Values=Record<string,string|number|boolean|null>
function localTime(iso:string){const date=new Date(iso);return new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16)}
const titles={goals:'Objectif',appointments:'Séance',observations:'Observation'}

export function Login(){
  const {refresh}=useLooki(),[token,setToken]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false)
  async function submit(event:FormEvent){event.preventDefault();setBusy(true);setError('');try{await api('/api/v1/auth/session',{method:'POST',body:JSON.stringify({token})});setToken('');await refresh()}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
  return <form className="clinical-form" onSubmit={e=>void submit(e)}><h1>Connexion au suivi</h1><p>Saisissez le jeton professionnel fourni par votre administrateur.</p><label>Jeton professionnel<input type="password" autoComplete="off" required value={token} onChange={e=>setToken(e.target.value)}/></label>{error&&<p role="alert">{error}</p>}<button className="button button-primary" disabled={busy}>Se connecter</button></form>
}

export function ClinicalActions({patientId}:{patientId:string}){
  const {account}=useLooki(),[kind,setKind]=useState<Kind|null>(null)
  if(account?.role!=='clinician')return null
  return <div className="clinical-actions"><button className="button button-secondary" onClick={()=>setKind('goals')}>Nouvel objectif</button><button className="button button-secondary" onClick={()=>setKind('appointments')}>Planifier une séance</button><button className="button button-primary" onClick={()=>setKind('observations')}>Ajouter une observation</button>{kind&&<ClinicalEditor key={kind} patientId={patientId} kind={kind} onClose={()=>setKind(null)}/>}</div>
}
export function EditGoal({patientId,goal}:{patientId:string;goal:Goal}){
  const {account}=useLooki(),[open,setOpen]=useState(false)
  if(account?.role!=='clinician')return null
  return <><button className="text-link" type="button" aria-label={`Modifier l’objectif ${goal.title}`} onClick={()=>setOpen(true)}>Modifier</button>{open&&<ClinicalEditor patientId={patientId} kind="goals" id={goal.id} version={goal.version} initial={{title:goal.title,status:goal.status,priority:goal.priority,note:goal.observation}} onClose={()=>setOpen(false)}/>}</>
}
export function EditObservation({observation:o}:{observation:FunctionalObservation}){
  const {account}=useLooki(),[open,setOpen]=useState(false)
  if(account?.role!=='clinician')return null
  return <><button className="text-link" type="button" onClick={()=>setOpen(true)}>Modifier l’observation</button>{open&&<ClinicalEditor patientId={o.patientId} kind="observations" id={o.id} version={o.version} initial={{appointment_id:o.sessionId,goal_id:o.goalId,journey_id:o.journeyId,observed_at:localTime(o.date),activity:o.activity,completed:o.completed,human_help:o.humanHelp,difficulty:o.difficulty,confidence:o.confidence,patient_feedback:o.patientFeedback,clinician_note:o.clinicianNote}} onClose={()=>setOpen(false)}/>}</>
}
export function EditAppointment({session:s}:{session:Session}){
  const {account}=useLooki(),[open,setOpen]=useState(false)
  if(account?.role!=='clinician')return null
  return <><button className="text-link" type="button" aria-label={`Modifier la séance ${s.objective}`} onClick={()=>setOpen(true)}>Modifier la séance</button>{open&&<ClinicalEditor patientId={s.patientId} kind="appointments" id={s.id} version={s.version} initial={{scheduled_at:localTime(s.date),ended_at:s.endedAt?localTime(s.endedAt):null,status:s.status,objective:s.objective,note:s.observation}} onClose={()=>setOpen(false)}/>}</>
}

function ClinicalEditor({patientId,kind,id,version,initial,onClose}:{patientId:string;kind:Kind;id?:string;version?:number;initial?:Values;onClose:()=>void}){
  const {sessions,patients,journeys,refreshPatient,referenceDate}=useLooki()
  const appointments=sessions.filter(s=>s.patientId===patientId),goals=patients.find(p=>p.id===patientId)?.goals??[]
  const [values,setValues]=useState<Values>(initial??(kind==='goals'?{title:'',status:'todo',priority:goals.length,note:''}:kind==='appointments'?{scheduled_at:localTime(new Date().toISOString()),ended_at:null,status:'upcoming',objective:'',note:''}:{appointment_id:appointments.find(s=>s.status==='completed')?.id??'',goal_id:null,journey_id:null,observed_at:localTime(referenceDate.toISOString()),activity:'',completed:null,human_help:'unknown',difficulty:'unknown',confidence:'unknown',patient_feedback:'',clinician_note:''}))
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[uncertain,setUncertain]=useState(false)
  const key=useRef(crypto.randomUUID()),sent=useRef<Values|null>(null)
  const change=(name:string,value:Values[string])=>setValues(current=>({...current,[name]:value}))
  const text=(name:string,label:string,required=false,long=false)=><label key={name}>{label}{long?<textarea maxLength={2000} rows={3} value={String(values[name]??'')} required={required} onChange={e=>change(name,e.target.value)}/>:<input maxLength={200} value={String(values[name]??'')} required={required} onChange={e=>change(name,e.target.value)}/>}</label>
  const select=(name:string,label:string,options:[string,string][],nullable=false)=><label key={name}>{label}<select required={!nullable} value={String(values[name]??'')} onChange={e=>change(name,e.target.value===''&&nullable?null:e.target.value)}>{options.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
  const date=(name:string,label:string,required=false)=><label key={name}>{label}<input type="datetime-local" value={String(values[name]??'')} required={required} onChange={e=>change(name,e.target.value||null)}/></label>
  async function submit(event:FormEvent){
    event.preventDefault();setBusy(true);setError('')
    const body={...values}
    for(const field of ['scheduled_at','ended_at','observed_at'])if(body[field])body[field]=new Date(String(body[field])).toISOString()
    if(kind==='appointments'&&body.status==='completed'&&(!body.ended_at||String(body.ended_at)<String(body.scheduled_at))){setError('Renseignez une fin de séance postérieure au début.');setBusy(false);return}
    if(!sent.current)sent.current=body
    try{
      if(id)await patchClinical(patientId,kind,id,version!,sent.current)
      else await createClinical(patientId,kind,sent.current,key.current)
      onClose();void refreshPatient(patientId)
    }catch(e){
      const err=e as Error;setError(err.message)
      if(!(err instanceof ApiError)||err.status>=500){setUncertain(true);setError('La réponse du serveur n’a pas été confirmée. Réessayez cette même saisie pour retrouver son résultat.')}
      else if(err.status===412){setUncertain(true);setError('Cette fiche a changé. Fermez ce formulaire, actualisez les données, puis reprenez la modification.')}
      else sent.current=null
    }finally{setBusy(false)}
  }
  return <Drawer onClose={()=>{if(!busy)onClose()}} title={`${id?'Modifier':'Ajouter'} · ${titles[kind]}`} subtitle="Saisie enregistrée dans le dossier du patient.">
    <form className="clinical-form" onSubmit={e=>void submit(e)}>
      <fieldset disabled={busy||uncertain}>
      {kind==='goals'?<>{text('title','Objectif',true)}{select('status','État',[['todo','À travailler'],['progress','En cours'],['achieved','Atteint']])}<label>Priorité<input type="number" min="0" step="1" required value={Number(values.priority)} onChange={e=>change('priority',Number(e.target.value))}/></label>{text('note','Observation du soignant',false,true)}</>:
      kind==='appointments'?<>{date('scheduled_at','Début de séance',true)}{date('ended_at','Fin réelle (si terminée)')}{select('status','État',[['upcoming','À venir'],['completed','Terminée'],['cancelled','Annulée']])}{text('objective','Objectif de séance',false,true)}{text('note','Note',false,true)}</>:
      <>{select('appointment_id','Séance associée',[['','Choisir une séance'],...appointments.map(s=>[s.id,`${s.objective} · ${new Date(s.date).toLocaleDateString('fr-FR')}`] as [string,string])])}{date('observed_at','Date de l’observation',true)}{text('activity','Activité observée',true)}
      {select('goal_id','Objectif associé',[['','Non renseigné'],...goals.map(g=>[g.id,g.title] as [string,string])],true)}
      {select('journey_id','Trajet associé',[['','Non renseigné'],...journeys.filter(j=>j.patientId===patientId).map(j=>[j.id,`${j.routeName} · ${new Date(j.date).toLocaleDateString('fr-FR')}`] as [string,string])],true)}
      <label>Réalisation de l’activité<select value={values.completed===null?'unknown':String(values.completed)} onChange={e=>change('completed',e.target.value==='unknown'?null:e.target.value==='true')}><option value="unknown">Non évaluée</option><option value="true">Réalisée</option><option value="false">À poursuivre</option></select></label>
      {select('human_help','Aide humaine',[['unknown','Non renseignée'],['none','Sans aide humaine'],['verbal','Indication verbale'],['accompanied','Accompagnement']])}
      {select('difficulty','Difficulté déclarée',[['unknown','Non renseignée'],['low','Faible'],['moderate','Modérée'],['high','Élevée']])}
      {select('confidence','Confiance exprimée',[['unknown','Non renseignée'],['low','Faible'],['moderate','Modérée'],['high','Élevée']])}
      {text('patient_feedback','Retour du patient',false,true)}{text('clinician_note','Observation du soignant',false,true)}</>}
      </fieldset>
      {error&&<p className="form-error" role="alert">{error}</p>}
      <p className="muted">Les heures de saisie utilisent le fuseau de votre navigateur.</p>
      <div className="clinical-actions"><button className="button button-primary" disabled={busy||error.startsWith('Cette fiche a changé')}>{busy?'Enregistrement…':uncertain?'Réessayer la même saisie':'Enregistrer'}</button><button className="button button-secondary" type="button" disabled={busy} onClick={onClose}>Fermer</button></div>
    </form>
  </Drawer>
}
