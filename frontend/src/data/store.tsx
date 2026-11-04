/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { api, allPages, patientPath, patientView, journeyView, sessionView, observationView, type Account, ApiError } from './api'
import type * as Api from './api-types'
import { createSelectors, dateRange, dayKey, parisMidnight, shiftDay, type DataSet } from './domain'

const empty:DataSet={patients:[],journeys:[],sessions:[],functionalObservations:[]}
async function mapLimited<T,R>(items:T[],fn:(item:T)=>Promise<R>):Promise<R[]> {
  const result:R[]=new Array(items.length);let next=0
  await Promise.all(Array.from({length:Math.min(4,items.length)},async()=>{while(next<items.length){const i=next++;result[i]=await fn(items[i])}}))
  return result
}
async function loadPatient(patient:Api.Patient,reference:Date,signal:AbortSignal) {
  const range=dateRange(reference,31),today=dayKey(reference)
  const future={from:parisMidnight(shiftDay(today,1)),to:parisMidnight(shiftDay(today,32))}
  const base=patientPath(patient.id)
  const [goals,appointments,planned,observations,journeys,summary]=await Promise.all([
    allPages<Api.Goal>(base+'/goals',{},signal),allPages<Api.Appointment>(base+'/appointments',range,signal),
    allPages<Api.Appointment>(base+'/appointments',future,signal),allPages<Api.Observation>(base+'/observations',range,signal),
    allPages<Api.Journey>(base+'/journeys',range,signal),api<Api.Summary>(base+'/summary?'+new URLSearchParams(dateRange(reference,30)),{signal}),
  ])
  const records=await mapLimited(journeys,async j=>journeyView(j,await allPages<Api.ActivityEvent>(`/api/v1/dashboard/journeys/${j.id}/events`,{},signal)))
  return { patient:patientView(patient,goals),sessions:[...appointments,...planned].map(sessionView),observations:observations.map(observationView),journeys:records,summary }
}
async function load(signal:AbortSignal) {
  const health=await api<{demo:boolean}>('/api/health',{signal})
  if(health.demo)await api('/api/v1/auth/demo',{method:'POST',signal})
  const account=await api<Account>('/api/v1/dashboard/session',{signal})
  const reference=new Date(account.reference_date)
  const patients=await allPages<Api.Patient>('/api/v1/dashboard/patients',{},signal)
  const bundles=await mapLimited(patients,patient=>loadPatient(patient,reference,signal))
  const data:DataSet={patients:bundles.map(b=>b.patient),sessions:bundles.flatMap(b=>b.sessions),functionalObservations:bundles.flatMap(b=>b.observations),journeys:bundles.flatMap(b=>b.journeys)}
  return {account,reference,data,summaries:Object.fromEntries(bundles.map(b=>[b.patient.id,b.summary]))}
}
type Loaded=Awaited<ReturnType<typeof load>>
interface Store extends DataSet,ReturnType<typeof createSelectors> {
  account:Account|null;referenceDate:Date;summaries:Record<string,Api.Summary>;ready:boolean;refreshing:boolean;error:Error|null;refresh:()=>Promise<void>;refreshPatient:(id:string)=>Promise<void>
}
const Context=createContext<Store|null>(null)
export function LookiProvider({children}:{children:ReactNode}) {
  const [loaded,setLoaded]=useState<Loaded|null>(null),[error,setError]=useState<Error|null>(null),[refreshing,setRefreshing]=useState(false)
  const controller=useRef<AbortController|null>(null)
  const refresh=useCallback(async()=>{
    controller.current?.abort();const current=new AbortController();controller.current=current
    setRefreshing(true)
    try{const result=await load(current.signal);if(!current.signal.aborted){setLoaded(result);setError(null)}}
    catch(e){if(!current.signal.aborted){setError(e instanceof Error?e:new Error('Chargement impossible'));if(e instanceof ApiError&&e.status===401)setLoaded(null)}}
    finally{if(!current.signal.aborted)setRefreshing(false)}
  },[])
  const refreshPatient=useCallback(async(id:string)=>{
    if(!loaded)return
    controller.current?.abort();const current=new AbortController();controller.current=current
    setRefreshing(true)
    try {
      const patient=await api<Api.Patient>(patientPath(id),{signal:current.signal})
      const bundle=await loadPatient(patient,loaded.reference,current.signal)
      if(current.signal.aborted)return
      setLoaded(previous=>previous?{...previous,data:{
        patients:previous.data.patients.map(p=>p.id===id?bundle.patient:p),
        journeys:[...previous.data.journeys.filter(j=>j.patientId!==id),...bundle.journeys],
        sessions:[...previous.data.sessions.filter(s=>s.patientId!==id),...bundle.sessions],
        functionalObservations:[...previous.data.functionalObservations.filter(o=>o.patientId!==id),...bundle.observations],
      },summaries:{...previous.summaries,[id]:bundle.summary}}:previous)
      setError(null)
    } catch(e){if(!current.signal.aborted)setError(e instanceof Error?e:new Error('Actualisation impossible'))}
    finally{if(!current.signal.aborted)setRefreshing(false)}
  },[loaded])
  useEffect(()=>{
    const initial=setTimeout(()=>void refresh(),0)
    const timer=setInterval(()=>{if(document.visibilityState==='visible')void refresh()},60000)
    return ()=>{clearTimeout(initial);clearInterval(timer);controller.current?.abort()}
  },[refresh])
  const value=useMemo(()=>{
    const referenceDate=loaded?.reference??new Date(),data=loaded?.data??empty
    return {...data,...createSelectors(data,referenceDate),account:loaded?.account??null,referenceDate,summaries:loaded?.summaries??{},ready:!!loaded,refreshing,error,refresh,refreshPatient}
  },[loaded,refreshing,error,refresh,refreshPatient])
  return <Context.Provider value={value}>{children}</Context.Provider>
}
export function useLooki(){const store=useContext(Context);if(!store)throw new Error('LookiProvider absent');return store}

export function usePatientSummary(patientId:string,days:number,context:string) {
  const {referenceDate,ready,refreshing}=useLooki()
  const query=new URLSearchParams({...dateRange(referenceDate,days),...(context==='all'?{}:{context})}).toString()
  const key=patientId+'?'+query
  const [result,setResult]=useState<{key:string;data:Api.Summary|null;error:string|null}|null>(null)
  useEffect(()=>{
    if(!ready||!patientId)return
    const controller=new AbortController()
    api<Api.Summary>(`${patientPath(patientId)}/summary?${query}`,{signal:controller.signal})
      .then(data=>setResult({key,data,error:null}))
      .catch((e:Error)=>{if(!controller.signal.aborted)setResult({key,data:null,error:e.message})})
    return ()=>controller.abort()
  },[key,patientId,query,ready,refreshing])
  return result?.key===key?result:{key,data:null,error:null}
}
