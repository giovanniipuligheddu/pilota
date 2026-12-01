import { useEffect, useRef, useState } from 'react'
import { Map as MapLibre, Marker, setWorkerUrl } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
// Vite moves the library when bundling, so point it at its (self-contained) worker file explicitly
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import type { Position } from './bindings/Position'
import { t } from './i18n'

// TomTom's dark style made for driving; it follows the MapLibre style spec
const STYLE = 'https://api.tomtom.com/maps/orbis/assets/styles/0.*/style?apiVersion=1&map=basic_street-dark-driving'
const STREET_ZOOM = 16
setWorkerUrl(workerUrl)

// the style's own tile, font and icon URLs need the key too
const withKey = (url: string, key: string) =>
  url.startsWith('https://api.tomtom.com/') && !url.includes('key=') ? `${url}${url.includes('?') ? '&' : '?'}key=${key}` : url

type Props = { mapKey: string | null; position: Position }

/** The full-stage map: TomTom tiles, the car marker, and follow mode until the user pans away. */
export default function Map({ mapKey, position }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<MapLibre | null>(null)
  const car = useRef<Marker | null>(null)
  const framed = useRef(false) // zoomed in on the car at least once
  const pos = useRef(position)
  pos.current = position
  const [follow, setFollow] = useState(true)

  useEffect(() => {
    if (!mapKey || !box.current) return
    const p = pos.current
    const known = p.lat !== 0 || p.lon !== 0 // never had a position: start from the whole world
    framed.current = known
    const m = new MapLibre({
      container: box.current,
      style: withKey(STYLE, mapKey),
      center: [p.lon, p.lat],
      zoom: known ? STREET_ZOOM : 1,
      attributionControl: { compact: true },
      transformRequest: (url) => ({ url: withKey(url, mapKey) }),
    })
    m.on('style.load', () => {
      // true black ground (open land and towns), like the rest of PiLota; roads and buildings stay as TomTom draws them
      for (const layer of m.getStyle().layers) {
        if (layer.type === 'background') m.setPaintProperty(layer.id, 'background-color', '#000')
        if (layer.type === 'fill' && layer['source-layer'] === 'built_up_areas') m.setPaintProperty(layer.id, 'fill-color', '#000')
      }
    })
    m.on('dragstart', () => setFollow(false))
    const el = document.createElement('div')
    el.className = 'puck'
    el.innerHTML =
      '<svg viewBox="0 0 48 48"><circle class="bezel" cx="24" cy="24" r="21"/><path class="needle" d="M24 12l9 22-9-5-9 5z"/></svg>'
    car.current = new Marker({ element: el, rotationAlignment: 'map' }).setLngLat([p.lon, p.lat]).addTo(m)
    map.current = m
    return () => {
      m.remove()
      map.current = car.current = null
    }
  }, [mapKey])

  useEffect(() => {
    const m = map.current
    if (!m || !car.current) return
    const { lat, lon, heading, fix } = position
    car.current.setLngLat([lon, lat])
    if (heading !== null) car.current.setRotation(heading)
    car.current.getElement().classList.toggle('nofix', !fix)
    if (!follow) return
    // the car sits below the centre, so more of the road ahead is visible
    const padding = { top: m.getContainer().clientHeight * 0.16, bottom: 0, left: 0, right: 0 }
    const zoom = framed.current ? undefined : STREET_ZOOM
    framed.current ||= fix
    m.easeTo({ center: [lon, lat], zoom, padding, duration: 900 })
  }, [position, follow])

  if (!mapKey) return <p className="map-note">{t('mapNoKey')}</p>

  return (
    <>
      <div ref={box} className="map" />
      {!position.fix && <p className="gps-note">{t('searchingGps')}</p>}
      {!follow && (
        <button className="recenter" aria-label={t('recenter')} onClick={() => setFollow(true)}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="3" />
            <path d="M12 2v4M12 18v4M2 12h4M18 12h4" />
          </svg>
        </button>
      )}
    </>
  )
}
