import { useEffect, useMemo, useRef, useState } from 'react'
import { importLibrary, setOptions } from '@googlemaps/js-api-loader'
import { allPages } from '../data/api'
import type { Point } from '../data/api-types'
import { formatDate } from '../data/domain'
import { googleMapsApiKey, googleMapId } from '../config'

function connectedSegments(points: Point[]) {
  const segments: Point[][] = []
  let segment: Point[] = []
  function flush() {
    if (segment.length) segments.push(segment)
    segment = []
  }
  for (const point of points) {
    const previous = segment.at(-1)
    if (point.accuracy_meters > 50) {
      flush()
      continue
    }
    if (previous && (previous.segment_id !== point.segment_id || point.sequence !== previous.sequence + 1
      || Date.parse(point.recorded_at) - Date.parse(previous.recorded_at) > 120_000)) flush()
    segment.push(point)
  }
  flush()
  return segments
}

function TracePreview({ segments }: { segments: Point[][] }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (!ctx || !segments.length) return
    const origin = segments[0][0]
    const end = segments.at(-1)!.at(-1)!
    const width = ctx.canvas.width, height = ctx.canvas.height
    const longitudeScale = Math.cos(origin.latitude * Math.PI / 180)
    const xy = (point: Point) => [(point.longitude - origin.longitude) * longitudeScale, origin.latitude - point.latitude]
    let minX = 0, maxX = 0, minY = 0, maxY = 0
    for (const segment of segments) {
      for (const point of segment) {
        const [x, y] = xy(point)
        minX = Math.min(minX, x)
        maxX = Math.max(maxX, x)
        minY = Math.min(minY, y)
        maxY = Math.max(maxY, y)
      }
    }
    const scale = Math.min((width - 72) / Math.max(maxX - minX, 0.00001), (height - 72) / Math.max(maxY - minY, 0.00001))
    const position = (point: Point) => {
      const [x, y] = xy(point)
      return { x: width / 2 + (x - (minX + maxX) / 2) * scale, y: height / 2 + (y - (minY + maxY) / 2) * scale }
    }
    ctx.fillStyle = '#edf4f1'
    ctx.fillRect(0, 0, width, height)
    ctx.strokeStyle = '#d5e4de'
    ctx.lineWidth = 1
    ctx.beginPath()
    for (let x = 0; x < width; x += 32) { ctx.moveTo(x, 0); ctx.lineTo(x, height) }
    for (let y = 0; y < height; y += 32) { ctx.moveTo(0, y); ctx.lineTo(width, y) }
    ctx.stroke()
    ctx.lineWidth = 5
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    ctx.strokeStyle = '#158474'
    for (const segment of segments) {
      ctx.beginPath()
      segment.forEach((point, index) => {
        const { x, y } = position(point)
        if (index === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      })
      ctx.stroke()
    }
    for (const [point, color] of [[origin, '#158474'], [end, '#153231']] as const) {
      const { x, y } = position(point)
      ctx.beginPath()
      ctx.arc(x, y, 7, 0, Math.PI * 2)
      ctx.fillStyle = color
      ctx.fill()
    }
  }, [segments])
  return <canvas ref={canvas} className="patient-trace-preview" width={720} height={320}
    role="img" aria-label="Tracé GPS sans fond de carte" />
}

export function PatientTraceMap({ journeyId, simulated }: { journeyId: string; simulated: boolean }) {
  const [points, setPoints] = useState<Point[] | null>(null)
  const [error, setError] = useState('')
  const [mapError, setMapError] = useState(false)
  const element = useRef<HTMLDivElement>(null)
  const segments = useMemo(() => connectedSegments(points ?? []), [points])
  useEffect(() => {
    const controller = new AbortController()
    allPages<Point>(`/api/v1/dashboard/journeys/${journeyId}/points`, {}, controller.signal)
      .then(setPoints)
      .catch((e: Error) => { if (!controller.signal.aborted) setError(e.message) })
    return () => controller.abort()
  }, [journeyId])
  useEffect(() => {
    if (!segments.length || !googleMapsApiKey || !element.current) return
    let active = true
    const lines: google.maps.Polyline[] = []
    setOptions({ key: googleMapsApiKey, v: 'weekly', language: 'fr', region: 'FR' })
    importLibrary('maps').then(({ Map, Polyline }) => {
      if (!active || !element.current) return
      const first = segments[0][0]
      const map = new Map(element.current, { center: { lat: first.latitude, lng: first.longitude }, zoom: 16,
        mapId: googleMapId || 'DEMO_MAP_ID', streetViewControl: false, mapTypeControl: false })
      const bounds = new google.maps.LatLngBounds()
      for (const segment of segments) {
        const path = segment.map(p => ({ lat: p.latitude, lng: p.longitude }))
        path.forEach(position => bounds.extend(position))
        lines.push(new Polyline({ map, path, strokeColor: '#158474', strokeWeight: 4 }))
      }
      if (!bounds.isEmpty()) map.fitBounds(bounds, 40)
    }).catch(() => { if (active) setMapError(true) })
    return () => { active = false; lines.forEach(line => line.setMap(null)) }
  }, [segments])

  const showMap = googleMapsApiKey && !mapError
  return <section className="drawer-section">
    <h3>{simulated ? 'Trace GPS simulée' : 'Trace GPS enregistrée'}</h3>
    {error ? <p role="alert">{error}</p> : points === null ? <p role="status">Chargement de la trace…</p>
      : points.length === 0 ? <p className="muted">Aucune coordonnée GPS collectée pour ce trajet.</p>
      : <>
        {segments.length > 0 && (showMap
          ? <div ref={element} className="patient-trace-map" aria-label="Trace GPS du trajet" />
          : <TracePreview segments={segments} />)}
        {mapError && <p role="status">Fond Google Maps indisponible.</p>}
        <p>{points.length} points {simulated ? 'simulés' : 'reçus'}. Les coupures et les points de précision supérieure à 50 m ne sont pas reliés.</p>
        <details><summary>Consulter les points enregistrés</summary>
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Heure</th><th>Latitude</th><th>Longitude</th><th>Précision</th></tr></thead>
              <tbody>{points.map(p => <tr key={p.id}><td>{formatDate(p.recorded_at, { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</td>
                <td>{p.latitude.toFixed(5)}</td><td>{p.longitude.toFixed(5)}</td><td>{p.accuracy_meters} m</td></tr>)}</tbody>
            </table>
          </div>
        </details>
      </>}
  </section>
}
