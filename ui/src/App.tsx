import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { ClientMsg } from './bindings/ClientMsg'
import type { DateFormat } from './bindings/DateFormat'
import type { Screen } from './bindings/Screen'
import type { ServerMsg } from './bindings/ServerMsg'
import type { Settings as Prefs } from './bindings/Settings'
import { lang, t } from './i18n'
import Settings from './Settings'

// what the UI shows until the daemon sends the saved settings
const DEFAULTS: Prefs = { accent: 'Amber', clock_24h: true, date_format: 'Dmy' }

export default function App() {
  const [connected, setConnected] = useState(false)
  const [now, setNow] = useState<Date | null>(null)
  const [screen, setScreen] = useState<Screen>('Boot')
  const [settings, setSettings] = useState<Prefs>(DEFAULTS)
  const [temp, setTemp] = useState<number | null>(null)
  const [panelOpen, setPanelOpen] = useState(false)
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

  const status = (
    <div className={`status ${connected ? 'ok' : 'bad'}`} role="status" aria-label={t(connected ? 'connected' : 'disconnected')}>
      {!connected && t('disconnected')}
    </div>
  )

  return (
    <>
      {/* first, so the screens paint over it; Home shows it in its top bar instead */}
      {screen !== 'Home' && status}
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
      {screen === 'Home' && (
        <main className="home">
          <header className="topbar">
            <span className="date">{now && formatDate(now, settings.date_format)}</span>
            <Clock now={now} h24={settings.clock_24h} />
            <span className="outside">
              {status}
              <span aria-label={t('outsideTemp')}>{temp === null ? '—°' : `${Math.round(temp)}°`.replace('-', '−')}</span>
            </span>
          </header>
          <section className="stage" />
          <Settings
            open={panelOpen}
            settings={settings}
            onChange={(s) => send({ type: 'SetSettings', settings: s })}
            onClose={() => setPanelOpen(false)}
          />
          <footer className="dock">
            <button
              className={`car ${panelOpen ? 'active' : ''}`}
              aria-label={t('vehicle')}
              aria-expanded={panelOpen}
              onClick={() => setPanelOpen(!panelOpen)}
            >
              {/* the car seen from above, nose to the right */}
              <svg viewBox="0 0 64 28" aria-hidden="true">
                <path className="body" d="M10 3H46C56 3 62 8 62 14S56 25 46 25H10C5 25 2.5 21 2.5 14S5 3 10 3Z" />
                <path className="body" d="M35.5 3.2l2.4-1.8h1.8l-.8 1.8ZM35.5 24.8l2.4 1.8h1.8l-.8-1.8Z" />
                <path className="glass" d="M37 6C41 7 43 10 43.5 14S41 21 37 22L34 19.5C35 17.5 35.5 16 35.5 14S35 10.5 34 8.5Z" />
                <path className="glass" d="M15 7L18 8.5C17.3 10.5 17 12 17 14S17.3 17.5 18 19.5L15 21C13.5 19 13 17 13 14S13.5 9 15 7Z" />
                <path className="glass" d="M19.5 6.4H32.4L33.4 8C29 7.6 23 7.6 19 8.2ZM19.5 21.6H32.4L33.4 20C29 20.4 23 20.4 19 19.8Z" />
                <path className="lights" d="M55 6.2C58 7.6 60 9.4 60.8 11M55 21.8C58 20.4 60 18.6 60.8 17" />
              </svg>
            </button>
            <div className="apps" />
          </footer>
        </main>
      )}
      {screen === 'Reverse' && (
        <main className="reverse">
          <div className="gear">R</div>
          <p>{t('rearCamera')}</p>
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
