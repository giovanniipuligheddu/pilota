import { useEffect, useRef, useState } from 'react'
import type { ClientMsg } from './bindings/ClientMsg'
import type { Screen } from './bindings/Screen'
import type { ServerMsg } from './bindings/ServerMsg'
import { lang, t } from './i18n'

export default function App() {
  const [connected, setConnected] = useState(false)
  const [now, setNow] = useState<Date | null>(null)
  const [screen, setScreen] = useState<Screen>('Boot')
  const socket = useRef<WebSocket | null>(null)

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
      }
      ws.onclose = () => {
        setConnected(false)
        if (!closed) retry = window.setTimeout(connect, 1000)
      }
    }
    connect()

    // every touch goes to the daemon: it dismisses Welcome and keeps the system awake
    const touch = () => {
      const msg: ClientMsg = { type: 'Touch' }
      if (socket.current?.readyState === WebSocket.OPEN) socket.current.send(JSON.stringify(msg))
    }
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

  const time = now?.toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' }) ?? '--:--'

  return (
    <>
      {screen === 'Boot' && (
        <main className="boot">
          <div className="wordmark">PiLota</div>
        </main>
      )}
      {screen === 'Welcome' && (
        <main>
          <h1>{t('greeting')}</h1>
          <div className="clock">{time}</div>
          <p className="hint">{t('tapToContinue')}</p>
        </main>
      )}
      {screen === 'Home' && (
        <main>
          <div className="clock">{time}</div>
        </main>
      )}
      {screen === 'Reverse' && (
        <main className="reverse">
          <div className="gear">R</div>
          <p>{t('rearCamera')}</p>
        </main>
      )}
      <div className={`status ${connected ? 'ok' : 'bad'}`} title={t(connected ? 'connected' : 'disconnected')}>
        {!connected && t('disconnected')}
      </div>
    </>
  )
}
