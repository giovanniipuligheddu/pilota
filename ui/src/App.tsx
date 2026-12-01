import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { Choice } from './bindings/Choice'
import type { ClientMsg } from './bindings/ClientMsg'
import type { DateFormat } from './bindings/DateFormat'
import type { Guidance as Info } from './bindings/Guidance'
import type { Place } from './bindings/Place'
import type { Position } from './bindings/Position'
import type { Screen } from './bindings/Screen'
import type { ServerMsg } from './bindings/ServerMsg'
import type { Settings as Prefs } from './bindings/Settings'
import { lang, t } from './i18n'
import Dock, { type Popup } from './Dock'
import Guidance, { Preview } from './Guidance'
import Map from './Map'
import Search, { type Results } from './Search'
import Settings from './Settings'

// what the UI shows until the daemon sends the saved settings
const DEFAULTS: Prefs = { theme: 'Dark', clock_24h: true, date_format: 'Dmy', units: 'Metric' }

export default function App() {
  const [connected, setConnected] = useState(false)
  const [now, setNow] = useState<Date | null>(null)
  const [screen, setScreen] = useState<Screen>('Boot')
  const [settings, setSettings] = useState<Prefs>(DEFAULTS)
  const [temp, setTemp] = useState<number | null>(null)
  const [volume, setVolume] = useState(0)
  const [position, setPosition] = useState<Position | null>(null)
  const [mapKey, setMapKey] = useState<string | null>(null)
  const [results, setResults] = useState<Results | null>(null)
  const [line, setLine] = useState<[number, number][] | null>(null)
  const [guidance, setGuidance] = useState<Info | null>(null)
  // `at` restarts the preview's countdown bar with each new offer
  const [preview, setPreview] = useState<{ dest: Place | null; routes: Choice[]; at: number }>({ dest: null, routes: [], at: 0 })
  const [routeFailedAt, setRouteFailedAt] = useState(0)
  const [popup, setPopup] = useState<Popup | null>(null)
  const [overCamera, setOverCamera] = useState(false) // a popup was opened during reverse
  const socket = useRef<WebSocket | null>(null)

  const send = (msg: ClientMsg) => {
    if (socket.current?.readyState === WebSocket.OPEN) socket.current.send(JSON.stringify(msg))
  }

  useEffect(() => {
    let retry: number
    let closed = false

    const connect = () => {
      const ws = new WebSocket(`ws://${location.host}/ws`)
      socket.current = ws
      ws.onopen = () => setConnected(true)
      ws.onmessage = (e) => {
        const msg: ServerMsg = JSON.parse(e.data)
        if (msg.type === 'Clock') setNow(new Date(msg.unix_ms))
        if (msg.type === 'Screen') setScreen(msg.screen)
        if (msg.type === 'Settings') setSettings(msg.settings)
        if (msg.type === 'OutsideTemp') setTemp(msg.celsius)
        if (msg.type === 'Volume') setVolume(msg.level)
        if (msg.type === 'Position') setPosition(msg.position)
        if (msg.type === 'MapKey') setMapKey(msg.key)
        if (msg.type === 'SearchResults') setResults(msg)
        if (msg.type === 'Route') setLine(msg.line)
        if (msg.type === 'Guidance') setGuidance(msg.guidance)
        if (msg.type === 'Preview') setPreview({ dest: msg.dest, routes: msg.routes, at: Date.now() })
        if (msg.type === 'RouteFailed') setRouteFailedAt(Date.now())
      }
      ws.onclose = () => {
        setConnected(false)
        if (!closed) retry = window.setTimeout(connect, 1000)
      }
    }
    connect()

    // every touch goes to the daemon: it dismisses Welcome and keeps the system awake
    const touch = () => send({ type: 'Touch' })
    document.addEventListener('pointerdown', touch)

    return () => {
      closed = true
      clearTimeout(retry)
      document.removeEventListener('pointerdown', touch)
      if (socket.current) {
        socket.current.onclose = null // a socket we closed on purpose must not flip the status back
        socket.current.close()
      }
    }
  }, [])

  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme
  }, [settings.theme])

  const hour = (now ?? new Date()).getHours()
  const greeting = hour >= 5 && hour < 12 ? 'greetingMorning' : hour >= 12 && hour < 18 ? 'greetingAfternoon' : 'greetingEvening'

  const reverse = screen === 'Reverse'
  const home = screen === 'Home' || reverse // reverse shows the camera over Home, never its own screen
  if (!reverse && overCamera) setOverCamera(false) // each reverse starts with the camera on top

  // one popup at a time: tapping its icon again closes it, another icon swaps it.
  // In reverse the camera stays up; a popup opened meanwhile goes over it.
  const toggle = (p: Popup) => {
    if (p === 'navigation') return setPopup(null) // the map is always behind: this just uncovers it
    if (reverse && p === 'camera') return
    const hidden = reverse && !overCamera // what's open sits under the camera: a tap brings it up
    if (reverse) setOverCamera(true)
    setPopup(popup === p && !hidden ? null : p)
  }

  const status = (
    <div className={`status ${connected ? 'ok' : 'bad'}`} role="status" aria-label={t(connected ? 'connected' : 'disconnected')}>
      {!connected && t('disconnected')}
    </div>
  )

  return (
    <>
      {/* first, so the screens paint over it; Home shows it in its top bar instead */}
      {!home && status}
      {screen === 'Boot' && (
        <main className="boot">
          <div className="wordmark">PiLota</div>
          <div className="wordmark-rule" />
        </main>
      )}
      {screen === 'Welcome' && (
        <main className="welcome">
          <h1>{t(greeting)}</h1>
          <Clock now={now} h24={settings.clock_24h} />
          <p className="hint">{t('tapToContinue')}</p>
        </main>
      )}
      {home && (
        <main className="home">
          <header className="topbar">
            <span className="date">{now && formatDate(now, settings.date_format)}</span>
            <Clock now={now} h24={settings.clock_24h} />
            <span className="outside">
              {status}
              <span aria-label={t('outsideTemp')}>{temp === null ? '—°' : `${Math.round(temp)}°`.replace('-', '−')}</span>
            </span>
          </header>
          <section className="stage">
            {position && <Map mapKey={mapKey} position={position} line={line} preview={preview.routes} />}
            {mapKey && position && !line && !preview.routes.length && (
              <button className="where-to" onClick={() => toggle('search')}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <circle cx="10.5" cy="10.5" r="6" />
                  <path d="M15 15l5 5" />
                </svg>
                {t('whereTo')}
              </button>
            )}
            {preview.dest && preview.routes.length > 0 && (
              <Preview
                key={preview.at}
                dest={preview.dest}
                routes={preview.routes}
                units={settings.units}
                onPick={(i) => send({ type: 'PickRoute', i })}
                onCancel={() => send({ type: 'CancelNav' })}
              />
            )}
            {guidance && (
              <Guidance
                guidance={guidance}
                units={settings.units}
                now={now}
                h24={settings.clock_24h}
                // another pop-up rising from the dock pushes the card aside; the camera covers the whole stage anyway
                side={!popup || popup === 'camera' ? null : popup === 'settings' ? 'right' : 'left'}
                onCancel={() => send({ type: 'CancelNav' })}
              />
            )}
            {/* `now` ticks every second, so the note goes away on its own */}
            {now && now.getTime() - routeFailedAt < 5000 && <p className="gps-note">{t('routeFailed')}</p>}
          </section>
          <Search
            open={popup === 'search'}
            results={results}
            onSearch={(q) => send({ type: 'Search', q, lang })}
            onPick={(p) => {
              send({ type: 'Navigate', place: p, lang })
              setPopup(null)
            }}
            onClose={() => setPopup(null)}
          />
          <Settings
            open={popup === 'settings'}
            settings={settings}
            onChange={(s) => send({ type: 'SetSettings', settings: s })}
            mapKey={mapKey}
            onMapKey={(key) => send({ type: 'SetMapKey', key })}
            onClose={() => setPopup(null)}
          />
          <Dock
            popup={popup}
            reverse={reverse}
            overCamera={overCamera}
            toggle={toggle}
            close={() => setPopup(null)}
            volume={volume}
            setVolume={(level) => send({ type: 'SetVolume', level })}
          />
        </main>
      )}
    </>
  )
}

/** Numerals and separator, each character a span so Welcome can stagger them. */
function Clock({ now, h24 }: { now: Date | null; h24: boolean }) {
  const parts = now
    ? new Intl.DateTimeFormat(lang, { hour: h24 ? '2-digit' : 'numeric', minute: '2-digit', hour12: !h24 }).formatToParts(now)
    : [{ type: 'hour', value: '--' }, { type: 'literal', value: ':' }, { type: 'minute', value: '--' }]
  let i = 0
  return (
    <time className="clock">
      {parts.map((p) =>
        p.type === 'dayPeriod' ? (
          <span key="period" className="period">{p.value}</span>
        ) : p.type === 'literal' ? (
          p.value.trim() && <span key={`s${i}`} className="sep ch" style={{ '--i': i++ } as CSSProperties}>{p.value}</span>
        ) : (
          [...p.value].map((c) => <span key={i} className="ch" style={{ '--i': i++ } as CSSProperties}>{c}</span>)
        ),
      )}
    </time>
  )
}

const pad = (n: number) => String(n).padStart(2, '0')

function formatDate(d: Date, f: DateFormat) {
  const [dd, mm, yyyy] = [pad(d.getDate()), pad(d.getMonth() + 1), String(d.getFullYear())]
  if (f === 'Mdy') return `${mm}/${dd}/${yyyy}`
  if (f === 'Ymd') return `${yyyy}-${mm}-${dd}`
  return `${dd}/${mm}/${yyyy}`
}
