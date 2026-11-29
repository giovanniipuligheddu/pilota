import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import type { Accent } from './bindings/Accent'
import type { DateFormat } from './bindings/DateFormat'
import type { Settings as Prefs } from './bindings/Settings'
import { t, type Key } from './i18n'

const ACCENTS: Accent[] = ['Amber', 'Ice', 'Red', 'Sage', 'Cobalt']
const DATE_FORMATS: DateFormat[] = ['Dmy', 'Mdy', 'Ymd']

// every setting PiLota has or will have; `ready: false` rows are shown but can't be opened yet
const CATEGORIES: { id: Key; ready: boolean }[] = [
  { id: 'display', ready: true },
  { id: 'dateTime', ready: true },
  { id: 'profiles', ready: false },
  { id: 'bluetooth', ready: false },
  { id: 'language', ready: false },
  { id: 'units', ready: false },
  { id: 'brightness', ready: false },
  { id: 'audio', ready: false },
  { id: 'about', ready: false },
]

type Props = {
  open: boolean
  settings: Prefs
  onChange: (s: Prefs) => void
  onClose: () => void
}

/** Two floating panels above the dock: the list of settings, and the chosen one's options to its right. */
export default function Settings({ open, settings, onChange, onClose }: Props) {
  const [selected, setSelected] = useState<Key | null>(null)
  // start from the bare list each time; done on open so the detail keeps its content while sliding away
  useEffect(() => {
    if (open) setSelected(null)
  }, [open])
  const detailOpen = open && selected !== null

  const list = useSwipeDown(onClose)
  const detail = useSwipeDown(() => setSelected(null))

  return (
    <>
      <section
        className={`panel list-panel ${open ? 'open' : ''}`}
        inert={!open}
        aria-labelledby="settings-title"
        ref={list.ref}
        {...list.handlers}
      >
        <div className="grab" {...list.grab}>
          <span className="handle" />
          <h2 id="settings-title">{t('settings')}</h2>
        </div>
        <ul className="categories">
          {CATEGORIES.map((c) => (
            <li key={c.id}>
              <button
                disabled={!c.ready}
                aria-current={selected === c.id}
                onClick={() => setSelected(c.id)}
              >
                <span>{t(c.id)}</span>
                {c.ready ? (
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M9 6l6 6-6 6" />
                  </svg>
                ) : (
                  <small>{t('comingSoon')}</small>
                )}
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section
        className={`panel detail-panel ${detailOpen ? 'open' : ''}`}
        inert={!detailOpen}
        aria-labelledby="detail-title"
        ref={detail.ref}
        {...detail.handlers}
      >
        <div className="grab" {...detail.grab}>
          <span className="handle" />
          <h2 id="detail-title">{selected && t(selected)}</h2>
        </div>
        <div className="detail-body" key={selected ?? ''}>
          {selected === 'display' && (
            <Field label={t('accent')}>
              <div className="swatches" role="radiogroup" aria-label={t('accent')}>
                {ACCENTS.map((a) => (
                  <button
                    key={a}
                    role="radio"
                    aria-checked={settings.accent === a}
                    className="swatch"
                    data-accent={a}
                    onClick={() => onChange({ ...settings, accent: a })}
                  >
                    <span className="dot" />
                    {t(`accent${a}` as const)}
                  </button>
                ))}
              </div>
            </Field>
          )}
          {selected === 'dateTime' && (
            <>
              <Field label={t('clockFormat')}>
                <Segmented
                  label={t('clockFormat')}
                  options={[true, false]}
                  value={settings.clock_24h}
                  text={(h24) => t(h24 ? 'clock24h' : 'clock12h')}
                  onPick={(clock_24h) => onChange({ ...settings, clock_24h })}
                />
              </Field>
              <Field label={t('dateFormat')}>
                <Segmented
                  label={t('dateFormat')}
                  options={DATE_FORMATS}
                  value={settings.date_format}
                  text={(f) => t(`date${f}` as const)}
                  onPick={(date_format) => onChange({ ...settings, date_format })}
                />
              </Field>
            </>
          )}
        </div>
      </section>
    </>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="field">
      <span className="field-label">{label}</span>
      {children}
    </div>
  )
}

function Segmented<T>(props: {
  label: string
  options: T[]
  value: T
  text: (v: T) => string
  onPick: (v: T) => void
}) {
  return (
    <div className="segmented" role="radiogroup" aria-label={props.label}>
      {props.options.map((o) => (
        <button key={String(o)} role="radio" aria-checked={props.value === o} onClick={() => props.onPick(o)}>
          {props.text(o)}
        </button>
      ))}
    </div>
  )
}

/**
 * Pull a panel down to close it. The grab area (handle + title) starts the drag; the panel follows
 * the finger, and on release it closes if pulled past a quarter of its height or flicked down.
 */
function useSwipeDown(onClose: () => void) {
  const ref = useRef<HTMLElement>(null)
  const drag = useRef<{ id: number; y0: number; t0: number; dy: number } | null>(null)

  const end = (e: PointerEvent) => {
    const d = drag.current
    const el = ref.current
    if (!d || !el || d.id !== e.pointerId) return
    drag.current = null
    el.style.transition = ''
    el.style.transform = '' // the CSS transition then springs it back, or carries it away if closing
    const speed = d.dy / Math.max(1, e.timeStamp - d.t0) // px per ms
    if (d.dy > el.offsetHeight * 0.25 || (d.dy > 24 && speed > 0.5)) onClose()
  }

  return {
    ref,
    grab: {
      onPointerDown: (e: PointerEvent) => {
        drag.current = { id: e.pointerId, y0: e.clientY, t0: e.timeStamp, dy: 0 }
        ref.current?.setPointerCapture(e.pointerId)
        if (ref.current) ref.current.style.transition = 'none'
      },
    },
    handlers: {
      onPointerMove: (e: PointerEvent) => {
        const d = drag.current
        if (!d || d.id !== e.pointerId || !ref.current) return
        d.dy = Math.max(0, e.clientY - d.y0)
        ref.current.style.transform = `translateY(${d.dy}px)`
      },
      onPointerUp: end,
      onPointerCancel: end,
    },
  }
}
