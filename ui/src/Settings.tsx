import { useEffect, useState, type ReactNode } from 'react'
import type { Accent } from './bindings/Accent'
import type { DateFormat } from './bindings/DateFormat'
import type { Settings as Prefs } from './bindings/Settings'
import { t, type Key } from './i18n'
import Panel from './Panel'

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

  return (
    <>
      <Panel open={open} className="list-panel" title={t('settings')} onClose={onClose}>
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
      </Panel>

      <Panel open={detailOpen} className="detail-panel" title={selected && t(selected)} onClose={() => setSelected(null)}>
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
      </Panel>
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
