import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { ClientMsg } from './bindings/ClientMsg'
import type { DateFormat } from './bindings/DateFormat'
import type { Position } from './bindings/Position'
import type { Screen } from './bindings/Screen'
import type { ServerMsg } from './bindings/ServerMsg'
import type { Settings as Prefs } from './bindings/Settings'
import { lang, t } from './i18n'
import Dock, { type Popup } from './Dock'
import Map from './Map'
import Settings from './Settings'

// what the UI shows until the daemon sends the saved settings
const DEFAULTS: Prefs = { accent: 'Ice', clock_24h: true, date_format: 'Dmy', units: 'Metric' }

export default function App() {
  const [connected, setConnected] = useState(false)
  const [now, setNow] = useState<Date | null>(null)
  const [screen, setScreen] = useState<Screen>('Boot')
  const [settings, setSettings] = useState<Prefs>(DEFAULTS)
  const [temp, setTemp] = useState<number | null>(null)
  const [volume, setVolume] = useState(0)
  const [position, setPosition] = useState<Position | null>(null)
  const [mapKey, setMapKey] = useState<string | null>(null)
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
    document.documentElement.dataset.accent = settings.accent
  }, [settings.accent])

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
            {position && <Map mapKey={mapKey} position={position} />}
          </section>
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

/** Numerals with the separator in the accent; each character is a span so Welcome can stagger them. */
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
