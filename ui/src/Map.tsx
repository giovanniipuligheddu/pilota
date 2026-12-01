import { useEffect, useRef, useState } from 'react'
import { LngLatBounds, Map as MapLibre, Marker, setWorkerUrl, type GeoJSONSource } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
// Vite moves the library when bundling, so point it at its (self-contained) worker file explicitly
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import type { Choice } from './bindings/Choice'
import type { Position } from './bindings/Position'
import { t } from './i18n'

// TomTom's dark style made for driving; it follows the MapLibre style spec
const STYLE = 'https://api.tomtom.com/maps/orbis/assets/styles/0.*/style?apiVersion=1&map=basic_street-dark-driving'
const STREET_ZOOM = 16
setWorkerUrl(workerUrl)

// the style's own tile, font and icon URLs need the key too
const withKey = (url: string, key: string) =>
  url.startsWith('https://api.tomtom.com/') && !url.includes('key=') ? `${url}${url.includes('?') ? '&' : '?'}key=${key}` : url

const ROUTE = 'pilota-route' // the active route, or the fastest one on offer
const ALTS = 'pilota-alts' // the other routes on offer
type Line = [number, number][]
const routeData = (lines: Line[]) => ({
  type: 'FeatureCollection' as const,
  features: lines.map((coordinates) => ({ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates } })),
})
const shownRoute = (line: Line | null, preview: Choice[]) => routeData([line ?? preview[0]?.line].filter((l) => !!l))
const altRoutes = (preview: Choice[]) => routeData(preview.slice(1).map((c) => c.line))

type Props = { mapKey: string | null; position: Position; line: Line | null; preview: Choice[] }

/**
 * The full-stage map: TomTom tiles, the car marker, the route, and follow mode until the user pans away.
 * Following is north-up; while navigating it turns heading-up, tilted, zooming out as speed rises.
 * Routes on offer are framed whole, to the right of their card.
 */
export default function Map({ mapKey, position, line, preview }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<MapLibre | null>(null)
  const car = useRef<Marker | null>(null)
  const framed = useRef(false) // zoomed in on the car at least once
  const pos = useRef(position)
  pos.current = position
  const lineRef = useRef(line)
  lineRef.current = line
  const previewRef = useRef(preview)
  previewRef.current = preview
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
      // under the first labels, so street names stay readable on top of the route
      const labels = m.getStyle().layers.find((l) => l.type === 'symbol')?.id
      const color = (v: string) => getComputedStyle(m.getContainer()).getPropertyValue(v).trim()
      // alternatives first, so the blue route draws over them where they share a road
      for (const [id, data, colour] of [
        [ALTS, altRoutes(previewRef.current), color('--route-alt')],
        // --route is shared with the trip card's progress bar
        [ROUTE, shownRoute(lineRef.current, previewRef.current), color('--route')],
      ] as const) {
        m.addSource(id, { type: 'geojson', data })
        m.addLayer(
          { id, type: 'line', source: id, layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': colour, 'line-width': 8 } },
          labels,
        )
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
    m?.getSource<GeoJSONSource>(ROUTE)?.setData(shownRoute(line, preview))
    m?.getSource<GeoJSONSource>(ALTS)?.setData(altRoutes(preview))
    if (line || !preview.length || !m) {
      if (!line) framed.current = false // nothing on offer any more: street level again, not the preview's wide view
      return setFollow(true) // and back to the car
    }
    const bounds = new LngLatBounds()
    for (const c of preview) for (const p of c.line) bounds.extend(p)
    const pad = m.getContainer().clientHeight * 0.08
    const card = document.querySelector<HTMLElement>('.preview')?.offsetWidth ?? 0
    m.fitBounds(bounds, { padding: { top: pad, bottom: pad, left: card + pad * 2, right: pad }, bearing: 0, pitch: 0, duration: 900 })
    setFollow(false)
  }, [line, preview])

  useEffect(() => {
    const m = map.current
    if (!m || !car.current) return
    const { lat, lon, heading, fix } = position
    car.current.setLngLat([lon, lat])
    if (heading !== null) car.current.setRotation(heading)
    car.current.getElement().classList.toggle('nofix', !fix)
    if (!follow) return
    const nav = line !== null
    // the car sits below the centre, so more of the road ahead is visible, yet above the trip card
    const padding = { top: m.getContainer().clientHeight * 0.16, bottom: 0, left: 0, right: 0 }
    // navigating: 17 in town, out to 15 at 130 km/h
    const navZoom = 17 - Math.min(Math.max(position.speed_kmh - 30, 0), 100) / 50
    const zoom = nav ? navZoom : framed.current ? undefined : STREET_ZOOM
    framed.current ||= fix
    const bearing = nav ? (heading ?? m.getBearing()) : 0
    m.easeTo({ center: [lon, lat], zoom, padding, bearing, pitch: nav ? 50 : 0, duration: 900 })
  }, [position, follow, line])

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
