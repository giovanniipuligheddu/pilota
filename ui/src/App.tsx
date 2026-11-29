import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { ClientMsg } from './bindings/ClientMsg'
import type { Screen } from './bindings/Screen'
import type { ServerMsg } from './bindings/ServerMsg'
import type { Settings as Prefs } from './bindings/Settings'
import { lang, t } from './i18n'
import Settings from './Settings'

// what the UI shows until the daemon sends the saved settings
const DEFAULTS: Prefs = { accent: 'Amber', clock_24h: true }

export default function App() {
  const [connected, setConnected] = useState(false)
  const [now, setNow] = useState<Date | null>(null)
  const [screen, setScreen] = useState<Screen>('Boot')
  const [settings, setSettings] = useState<Prefs>(DEFAULTS)
  const [sheetOpen, setSheetOpen] = useState(false)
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

  return (
    <>
      {/* first, so the settings sheet paints over it */}
      <div className={`status ${connected ? 'ok' : 'bad'}`} role="status" aria-label={t(connected ? 'connected' : 'disconnected')}>
        {!connected && t('disconnected')}
      </div>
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
          <div className="face">
            <Clock now={now} h24={settings.clock_24h} />
            <p className="date">
              {now?.toLocaleDateString(lang, { weekday: 'long', day: 'numeric', month: 'long' }) ?? ' '}
            </p>
            <Seconds now={now} />
          </div>
          <nav className="rail">
            <button className="icon-button" aria-label={t('settings')} onClick={() => setSheetOpen(true)}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
                <circle cx="15" cy="7" r="2" />
                <circle cx="9" cy="17" r="2" />
              </svg>
            </button>
          </nav>
          <Settings
            open={sheetOpen}
            settings={settings}
            onChange={(s) => send({ type: 'SetSettings', settings: s })}
            onClose={() => setSheetOpen(false)}
          />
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

/** Big numerals; the separator takes the accent, and each character is a span so Welcome can stagger them. */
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

/** A hairline dial with 60 ticks, every fifth taller; the current second lights up in the accent. */
function Seconds({ now }: { now: Date | null }) {
  const s = now?.getSeconds() ?? -1
  return (
    <div className="dial" aria-hidden="true">
      {Array.from({ length: 60 }, (_, i) => (
        <span key={i} className={`${i % 5 ? '' : 'major'} ${i === s ? 'now' : ''}`} />
      ))}
    </div>
  )
}
