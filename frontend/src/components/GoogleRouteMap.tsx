import { useEffect, useRef, useState } from 'react'
import { importLibrary, setOptions } from '@googlemaps/js-api-loader'
import { ArrowUpRight, MapPin } from 'lucide-react'
import { googleMapId, googleMapsApiKey } from '../config'

type Coordinates = google.maps.LatLngLiteral
type Origin = { label: string; location: Coordinates }
type Category = 'bakery' | 'supermarket' | 'pharmacy'

const origins: Origin[] = [
  { label: 'Place de la République, Paris', location: { lat: 48.8674, lng: 2.3631 } },
  { label: 'Place de la Bastille, Paris', location: { lat: 48.8532, lng: 2.3692 } },
  { label: 'Hôtel de Ville, Paris', location: { lat: 48.8566, lng: 2.3522 } },
]

const categories: { value: Category; label: string }[] = [
  { value: 'bakery', label: 'Boulangerie' },
  { value: 'supermarket', label: 'Supermarché' },
  { value: 'pharmacy', label: 'Pharmacie' },
]

const apiKey = googleMapsApiKey
let librariesPromise: Promise<{
  Map: typeof google.maps.Map
  AdvancedMarkerElement: typeof google.maps.marker.AdvancedMarkerElement
  Place: typeof google.maps.places.Place
  Route: typeof google.maps.routes.Route
}> | null = null

function loadLibraries() {
  if (!apiKey) throw new Error('Clé Google Maps absente')
  if (!librariesPromise) {
    setOptions({ key: apiKey, v: 'weekly', language: 'fr', region: 'FR' })
    librariesPromise = Promise.all([
      importLibrary('maps'),
      importLibrary('marker'),
      importLibrary('places'),
      importLibrary('routes'),
    ]).then(([maps, marker, places, routes]) => ({
      Map: maps.Map,
      AdvancedMarkerElement: marker.AdvancedMarkerElement,
      Place: places.Place,
      Route: routes.Route,
    })).catch((error: unknown) => {
      librariesPromise = null
      throw error
    })
  }
  return librariesPromise
}

function googleDirectionsUrl(origin: Coordinates, place: google.maps.places.Place): string {
  const destination = place.location!
  const params = new URLSearchParams({
    api: '1',
    origin: `${origin.lat},${origin.lng}`,
    destination: `${destination.lat()},${destination.lng()}`,
    travelmode: 'walking',
  })
  if (place.id) params.set('destination_place_id', place.id)
  return `https://www.google.com/maps/dir/?${params}`
}

function googleSearchUrl(origin: Origin, category: Category): string {
  const label = categories.find((item) => item.value === category)?.label ?? 'Commerce'
  const params = new URLSearchParams({
    api: '1',
    query: `${label} près de ${origin.location.lat},${origin.location.lng}`,
  })
  return `https://www.google.com/maps/search/?${params}`
}

export function GoogleRouteMap() {
  const mapElement = useRef<HTMLDivElement>(null)
  const map = useRef<google.maps.Map | null>(null)
  const [ready, setReady] = useState(false)
  const [origin, setOrigin] = useState<Origin>(origins[0])
  const [category, setCategory] = useState<Category>('bakery')
  const [places, setPlaces] = useState<google.maps.places.Place[]>([])
  const [placeIndex, setPlaceIndex] = useState(0)
  const [route, setRoute] = useState<google.maps.routes.Route | null>(null)
  const [state, setState] = useState<'loading' | 'searching' | 'routing' | 'ready' | 'empty' | 'error'>('loading')
  const [errorMessage, setErrorMessage] = useState('')
  const place = places[placeIndex]

  useEffect(() => {
    if (!apiKey || !mapElement.current) return
    let active = true
    let clickListener: google.maps.MapsEventListener | undefined
    loadLibraries().then(({ Map }) => {
      if (!active || !mapElement.current) return
      const instance = new Map(mapElement.current, {
        center: origins[0].location,
        zoom: 15,
        mapId: googleMapId || 'DEMO_MAP_ID',
        mapTypeControl: false,
        streetViewControl: false,
        fullscreenControl: true,
      })
      map.current = instance
      clickListener = instance.addListener('click', (event: google.maps.MapMouseEvent) => {
        if (!event.latLng) return
        setOrigin({ label: 'Point choisi sur la carte', location: event.latLng.toJSON() })
      })
      setReady(true)
    }).catch(() => {
      if (active) { setState('error'); setErrorMessage('Google Maps ne peut pas être chargé. Vérifiez la clé API, les API activées et la facturation.') }
    })
    return () => {
      active = false
      clickListener?.remove()
      map.current = null
    }
  }, [])

  useEffect(() => {
    if (!ready || !map.current) return
    let active = true
    let marker: google.maps.marker.AdvancedMarkerElement | undefined
    loadLibraries().then(({ AdvancedMarkerElement }) => {
      if (!active || !map.current) return
      marker = new AdvancedMarkerElement({ map: map.current, position: origin.location, title: 'Point A : départ' })
      map.current.panTo(origin.location)
    })
    return () => { active = false; if (marker) marker.map = null }
  }, [origin, ready])

  useEffect(() => {
    if (!ready) return
    let active = true
    loadLibraries().then(async ({ Place }) => {
      if (!active) return
      setPlaces([])
      setPlaceIndex(0)
      setRoute(null)
      setState('searching')
      const result = await Place.searchNearby({
        fields: ['id', 'displayName', 'location', 'formattedAddress'],
        locationRestriction: { center: origin.location, radius: 1800 },
        includedTypes: [category],
        maxResultCount: 8,
        rankPreference: 'DISTANCE',
        language: 'fr',
        region: 'FR',
      })
      if (!active) return
      const found = result.places.filter((item) => item.location)
      setPlaces(found)
      setState(found.length ? 'routing' : 'empty')
    }).catch(() => {
      if (active) { setState('error'); setErrorMessage('La recherche des commerces a échoué. Vérifiez que Places API (New) est activée.') }
    })
    return () => { active = false }
  }, [origin, category, ready])

  useEffect(() => {
    if (!ready || !place || !map.current) return
    let active = true
    let marker: google.maps.marker.AdvancedMarkerElement | undefined
    let polylines: google.maps.Polyline[] = []
    loadLibraries().then(async ({ Route, AdvancedMarkerElement }) => {
      if (!active) return
      setState('routing')
      const result = await Route.computeRoutes({
        origin: origin.location,
        destination: place,
        travelMode: 'WALKING',
        fields: ['path', 'distanceMeters', 'durationMillis'],
        language: 'fr',
      })
      if (!active || !map.current) return
      const found = result.routes?.[0]
      if (!found) { setState('empty'); return }
      polylines = found.createPolylines({ polylineOptions: { strokeColor: '#0b806b', strokeWeight: 6 } })
      polylines.forEach((line) => line.setMap(map.current))
      marker = new AdvancedMarkerElement({ map: map.current, position: place.location, title: `Destination : ${place.displayName ?? 'commerce'}` })
      const bounds = new google.maps.LatLngBounds()
      found.path?.forEach((point) => bounds.extend(point))
      if (!bounds.isEmpty()) map.current.fitBounds(bounds, 52)
      setRoute(found)
      setState('ready')
    }).catch(() => {
      if (active) { setState('error'); setErrorMessage('Le calcul de l’itinéraire a échoué. Vérifiez que Routes API est activée.') }
    })
    return () => {
      active = false
      if (marker) marker.map = null
      polylines.forEach((line) => line.setMap(null))
    }
  }, [origin, place, ready])

  return (
    <div className="google-route-demo">
      <div className="google-route-heading">
        <span className="journey-map-kicker"><MapPin size={14} aria-hidden="true" /> Itinéraire sur rues réelles</span>
        <strong>Point A → commerce</strong>
        <p>Exemple calculé en direct, indépendant des déplacements du patient.</p>
      </div>
      <div className="google-route-controls">
        <label>Point A
          <select value={origins.findIndex((item) => item.label === origin.label)} onChange={(event) => {
            const chosen = origins[Number(event.target.value)]
            if (chosen) setOrigin(chosen)
          }}>
            {origins.map((item, index) => <option key={item.label} value={index}>{item.label}</option>)}
            {origin.label === 'Point choisi sur la carte' && <option value={-1}>Point choisi sur la carte</option>}
          </select>
        </label>
        <label>Type de destination
          <select value={category} onChange={(event) => setCategory(event.target.value as Category)}>
            {categories.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
        </label>
        {places.length > 0 && <label>Commerce
          <select value={placeIndex} onChange={(event) => setPlaceIndex(Number(event.target.value))}>
            {places.map((item, index) => <option key={item.id ?? index} value={index}>{item.displayName ?? `Commerce ${index + 1}`}</option>)}
          </select>
        </label>}
      </div>
      <div className="journey-map-canvas google-route-canvas">
        {apiKey && <div ref={mapElement} className="google-route-map" role="img" aria-label="Carte Google Maps de l’itinéraire piéton" />}
        {!apiKey && <div className="google-route-message" role="status">
          <strong>Clé Google Maps requise</strong>
          <span>Une clé de démonstration gratuite suffit pour ce prototype. Ajoutez-la comme <code>VITE_GOOGLE_MAPS_API_KEY</code> dans <code>frontend/.env.local</code>.</span>
          <a href={googleSearchUrl(origin, category)} target="_blank" rel="noopener noreferrer">Explorer ces commerces dans Google Maps <ArrowUpRight size={14} aria-hidden="true" /></a>
        </div>}
        {apiKey && state === 'loading' && <div className="google-route-overlay" role="status">Chargement de Google Maps…</div>}
      </div>
      {apiKey && <div className="google-route-result" aria-live="polite">
        {state === 'ready' && place && route ? <>
          <div><strong>{place.displayName}</strong><span>{place.formattedAddress}</span></div>
          <p>{route.distanceMeters ? `${Math.round(route.distanceMeters)} m` : 'Distance indisponible'} · {route.durationMillis ? `${Math.ceil(route.durationMillis / 60_000)} min à pied` : 'Durée indisponible'}</p>
          <a href={googleDirectionsUrl(origin.location, place)} target="_blank" rel="noopener noreferrer">Ouvrir dans Google Maps <ArrowUpRight size={14} aria-hidden="true" /></a>
        </> : <p>{state === 'searching' ? 'Recherche des commerces proches…' : state === 'routing' ? 'Calcul du trajet piéton…' : state === 'empty' ? 'Aucun commerce ou itinéraire trouvé ici. Choisissez un autre départ ou type.' : state === 'error' ? errorMessage : ''}</p>}
      </div>}
      <p className="google-route-note">Cliquez sur la carte pour déplacer le point A. Le trajet calculé ne correspond pas à un déplacement enregistré du patient.</p>
    </div>
  )
}
