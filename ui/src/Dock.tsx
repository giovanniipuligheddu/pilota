import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { t } from './i18n'
import Panel from './Panel'

export const APPS = ['music', 'phone', 'navigation', 'camera', 'more'] as const
export type AppId = (typeof APPS)[number]
export type Popup = 'settings' | 'volume' | 'search' | AppId

type Props = {
  popup: Popup | null
  reverse: boolean
  overCamera: boolean
  toggle: (p: Popup) => void
  close: () => void
  volume: number
  setVolume: (level: number) => void
}

const clamp = (n: number) => Math.min(100, Math.max(0, n))

/** The footer: car (settings) on the left, apps in the centre, volume on the right; plus their panels. */
export default function Dock({ popup, reverse, overCamera, toggle, close, volume, setVolume }: Props) {
  // keep the last app's name while its panel slides away; the camera has its own panel
  const lastApp = useRef<AppId>('music')
  if (popup && popup !== 'camera' && (APPS as readonly string[]).includes(popup)) lastApp.current = popup as AppId
  const camera = popup === 'camera' || reverse
  const app = lastApp.current

  return (
    <>
      <Panel open={popup === app} className="app-panel" title={t(app)} onClose={close}>
        <p className="panel-note">{t('comingSoon')}</p>
      </Panel>
      <VolumePanel open={popup === 'volume'} volume={volume} setVolume={setVolume} onClose={close} />
      {/* last, so it paints over the panels open before reverse; in reverse it cannot be pulled down */}
      <Panel open={camera} className={`camera-panel ${overCamera ? 'under' : ''}`} title={null} fixed={reverse} onClose={close}>
        <div className="camera-feed">
          <p>{t('rearCamera')}</p>
        </div>
      </Panel>

      <footer className="dock">
        <button
          className={`car ${popup === 'settings' ? 'active' : ''}`}
          aria-label={t('vehicle')}
          aria-expanded={popup === 'settings'}
          onClick={() => toggle('settings')}
        >
          {/* a low sedan in profile, nose to the right */}
          <svg viewBox="0 0 40 20" aria-hidden="true">
            <path className="body" d="M3 13.5C3 11.5 4.5 10.5 7 10L12 9C14.5 6.5 17.5 5 21.5 5S29 6.5 31.5 9L35 10C36.5 10.4 37 11.5 37 13V15C37 15.8 36.4 16.3 35.6 16.3H4.4C3.6 16.3 3 15.8 3 15Z" />
            <path className="glass" d="M13.6 9.2C15.6 7.2 18 6.3 21.3 6.3S27 7.2 29 9L28 9.6H14.6Z" />
            <path className="pillar" d="M21.6 6.2V9.7" />
            <path className="lights" d="M32.8 11.2L36.2 11.9" />
            <circle className="tyre" cx="9.5" cy="16" r="2.8" />
            <circle className="body" cx="9.5" cy="16" r="1.8" />
            <circle className="tyre" cx="30.5" cy="16" r="2.8" />
            <circle className="body" cx="30.5" cy="16" r="1.8" />
          </svg>
        </button>

        <nav className="apps">
          {APPS.map((a) => (
            <IconButton key={a} label={t(a)} active={a === 'camera' ? camera : a === 'navigation' ? (!popup || popup === 'search') && !camera : popup === a} onClick={() => toggle(a)}>
              {APP_ICONS[a]}
            </IconButton>
          ))}
        </nav>

        <div className="volume">
          <IconButton small label={t('volumeDown')} onClick={() => setVolume(clamp(volume - 5))}>
            <path d="M14 6l-6 6 6 6" />
          </IconButton>
          <IconButton label={t('volume')} active={popup === 'volume'} onClick={() => toggle('volume')}>
            <Speaker level={volume} />
          </IconButton>
          <IconButton small label={t('volumeUp')} onClick={() => setVolume(clamp(volume + 5))}>
            <path d="M10 6l6 6-6 6" />
          </IconButton>
        </div>
      </footer>
    </>
  )
}

function IconButton(props: { label: string; active?: boolean; small?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      className={`icon ${props.active ? 'active' : ''} ${props.small ? 'small' : ''}`}
      aria-label={props.label}
      aria-expanded={props.active}
      onClick={props.onClick}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        {props.children}
      </svg>
    </button>
  )
}

// line icons on a 24-unit grid, drawn for PiLota
const APP_ICONS: Record<AppId, ReactNode> = {
  music: (
    <>
      <path d="M9 17.5V6l10-2v11.5" />
      <circle cx="6.5" cy="17.5" r="2.5" />
      <circle cx="16.5" cy="15.5" r="2.5" />
    </>
  ),
  phone: <path d="M6.6 3.5h2.6l1.4 4-2 1.4a12 12 0 0 0 6.5 6.5l1.4-2 4 1.4v2.6a2 2 0 0 1-2.2 2A17 17 0 0 1 4.6 5.7a2 2 0 0 1 2-2.2z" />,
  navigation: <path d="M12 3l7 18-7-4-7 4z" />,
  camera: (
    <>
      <path d="M3.5 8h3L8 5.5h8L17.5 8h3v11h-17z" />
      <circle cx="12" cy="13.5" r="3.5" />
    </>
  ),
  more: (
    <>
      <circle className="dot" cx="6" cy="12" r="1.4" />
      <circle className="dot" cx="12" cy="12" r="1.4" />
      <circle className="dot" cx="18" cy="12" r="1.4" />
    </>
  ),
}

/** Speaker with 0–3 waves by level; a cross when silent. */
function Speaker({ level }: { level: number }) {
  const waves = level === 0 ? 0 : level <= 33 ? 1 : level <= 66 ? 2 : 3
  return (
    <>
      <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
      {waves === 0 && <path d="M16 9.5l5 5M21 9.5l-5 5" />}
      {waves >= 1 && <path d="M15 9.5a3.5 3.5 0 0 1 0 5" />}
      {waves >= 2 && <path d="M17.5 7.5a6.5 6.5 0 0 1 0 9" />}
      {waves >= 3 && <path d="M20 5.5a9.5 9.5 0 0 1 0 13" />}
    </>
  )
}

/** Fine volume control: a slim track with a round thumb. Follows the finger at once, without waiting for the daemon. */
function VolumePanel(props: { open: boolean; volume: number; setVolume: (l: number) => void; onClose: () => void }) {
  const [drag, setDrag] = useState<number | null>(null)
  const bar = useRef<HTMLDivElement>(null)
  const shown = drag ?? props.volume

  const pick = (e: PointerEvent) => {
    const r = bar.current!.getBoundingClientRect()
    const level = clamp(Math.round(((e.clientX - r.left) / r.width) * 100))
    setDrag(level)
    if (level !== shown) props.setVolume(level)
  }
  const key = (e: KeyboardEvent) => {
    const step = { ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5 }[e.key]
    if (step) props.setVolume(clamp(props.volume + step))
  }

  return (
    <Panel open={props.open} className="volume-panel" title={null} onClose={props.onClose}>
      <div className="volume-body">
        <div
          ref={bar}
          className={`slider ${drag !== null ? 'dragging' : ''}`}
          role="slider"
          tabIndex={0}
          aria-label={t('volume')}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={shown}
          style={{ '--v': shown } as CSSProperties}
          onPointerDown={(e) => {
            bar.current!.setPointerCapture(e.pointerId)
            pick(e)
          }}
          onPointerMove={(e) => drag !== null && pick(e)}
          onPointerUp={() => setDrag(null)}
          onPointerCancel={() => setDrag(null)}
          onKeyDown={key}
        >
          <span className="track" />
          <span className="fill" />
          <span className="thumb" />
        </div>
      </div>
    </Panel>
  )
}
