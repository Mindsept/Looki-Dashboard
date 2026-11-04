import { useEffect, useRef, useState } from 'react'
import { importLibrary, setOptions } from '@googlemaps/js-api-loader'
import { allPages } from '../data/api'
import type { Point } from '../data/api-types'
import { formatDate } from '../data/domain'
import { googleMapsApiKey, googleMapId } from '../config'

export function PatientTraceMap({journeyId}:{journeyId:string}){
  const [points,setPoints]=useState<Point[]|null>(null),[error,setError]=useState(''),[mapError,setMapError]=useState('')
  const element=useRef<HTMLDivElement>(null)
  useEffect(()=>{
    const controller=new AbortController()
    allPages<Point>(`/api/v1/dashboard/journeys/${journeyId}/points`,{},controller.signal).then(setPoints).catch((e:Error)=>{if(!controller.signal.aborted)setError(e.message)})
    return()=>controller.abort()
  },[journeyId])
  useEffect(()=>{
    if(!points?.length||!googleMapsApiKey||!element.current)return
    let active=true;const lines:google.maps.Polyline[]=[]
    setOptions({key:googleMapsApiKey,v:'weekly',language:'fr',region:'FR'})
    importLibrary('maps').then(({Map,Polyline})=>{
      if(!active||!element.current)return
      const map=new Map(element.current,{center:{lat:points[0].latitude,lng:points[0].longitude},zoom:16,mapId:googleMapId||'DEMO_MAP_ID',streetViewControl:false,mapTypeControl:false})
      const bounds=new google.maps.LatLngBounds();let segment:Point[]=[]
      const flush=()=>{if(segment.length){lines.push(new Polyline({map,path:segment.map(p=>({lat:p.latitude,lng:p.longitude})),strokeColor:'#158474',strokeWeight:4}));segment=[]}}
      for(const point of points){
        const previous=segment.at(-1)
        // Conservative display rule v1: discard >50m accuracy; never bridge missing sequence/segment or >2min gap.
        if(point.accuracy_meters>50){flush();continue}
        if(previous&&(previous.segment_id!==point.segment_id||point.sequence!==previous.sequence+1||Date.parse(point.recorded_at)-Date.parse(previous.recorded_at)>120000))flush()
        segment.push(point);bounds.extend({lat:point.latitude,lng:point.longitude})
      }
      flush();if(!bounds.isEmpty())map.fitBounds(bounds,40)
    }).catch(()=>{if(active)setMapError('Le fond Google Maps est indisponible. Les points restent consultables ci-dessous.')})
    return()=>{active=false;lines.forEach(line=>line.setMap(null))}
  },[points])
  return <section className="drawer-section"><h3>Trace GPS enregistrée</h3>{error?<p role="alert">{error}</p>:points===null?<p role="status">Chargement de la trace…</p>:points.length===0?<p className="muted">Aucune coordonnée GPS collectée pour ce trajet.</p>:<>
    {googleMapsApiKey?<div ref={element} className="patient-trace-map" aria-label="Trace GPS du trajet"/>:<p className="muted">Fond cartographique indisponible : clé Google Maps non configurée.</p>}
    {mapError&&<p role="status">{mapError}</p>}<p>{points.length} points reçus. Les coupures et les points de précision supérieure à 50 m ne sont pas reliés.</p>
    <details><summary>Consulter les points enregistrés</summary><div className="table-wrap"><table className="data-table"><thead><tr><th>Heure</th><th>Latitude</th><th>Longitude</th><th>Précision</th></tr></thead><tbody>{points.map(p=><tr key={p.id}><td>{formatDate(p.recorded_at,{hour:'2-digit',minute:'2-digit',second:'2-digit'})}</td><td>{p.latitude.toFixed(5)}</td><td>{p.longitude.toFixed(5)}</td><td>{p.accuracy_meters} m</td></tr>)}</tbody></table></div></details></>}</section>
}
