import { useEffect, useState } from 'react'
import type { ServerMsg } from './bindings/ServerMsg'
import { lang, t } from './i18n'

export default function App() {
  const [connected, setConnected] = useState(false)
  const [now, setNow] = useState<Date | null>(null)

  useEffect(() => {
    let ws: WebSocket
    let retry: number
    let closed = false

    const connect = () => {
      ws = new WebSocket(`ws://${location.host}/ws`)
      ws.onopen = () => setConnected(true)
      ws.onmessage = (e) => {
        const msg: ServerMsg = JSON.parse(e.data)
        if (msg.type === 'Clock') setNow(new Date(msg.unix_ms))
      }
      ws.onclose = () => {
        setConnected(false)
        if (!closed) retry = window.setTimeout(connect, 1000)
      }
    }
    connect()

    return () => {
      closed = true
      clearTimeout(retry)
      ws.onclose = null // a socket we closed on purpose must not flip the status back
      ws.close()
    }
  }, [])

  return (
    <main>
      <div className="clock">
        {now?.toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' }) ?? '--:--'}
      </div>
      <h1>{t('greeting')}</h1>
      <p className={connected ? 'ok' : 'bad'}>{t(connected ? 'connected' : 'disconnected')}</p>
    </main>
  )
}
