import type { Accent } from './bindings/Accent'
import type { Settings as Prefs } from './bindings/Settings'
import { t } from './i18n'

const ACCENTS: Accent[] = ['Amber', 'Ice', 'Red', 'Sage', 'Cobalt']

type Props = {
  open: boolean
  settings: Prefs
  onChange: (s: Prefs) => void
  onClose: () => void
}

/** Bottom sheet over Home. Stays mounted so it can slide both in and out. */
export default function Settings({ open, settings, onChange, onClose }: Props) {
  return (
    <div className={`sheet-layer ${open ? 'open' : ''}`} inert={!open}>
      <button className="backdrop" aria-label={t('close')} onClick={onClose} />
      <section className="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
        <header>
          <h2 id="sheet-title">{t('settings')}</h2>
          <button className="icon-button" aria-label={t('close')} onClick={onClose}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </header>

        <div className="row">
          <span className="row-label">{t('accent')}</span>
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
        </div>

        <div className="row">
          <span className="row-label">{t('clockFormat')}</span>
          <div className="segmented" role="radiogroup" aria-label={t('clockFormat')}>
            {[true, false].map((h24) => (
              <button
                key={String(h24)}
                role="radio"
                aria-checked={settings.clock_24h === h24}
                onClick={() => onChange({ ...settings, clock_24h: h24 })}
              >
                {t(h24 ? 'clock24h' : 'clock12h')}
              </button>
            ))}
          </div>
        </div>
      </section>
    </div>
  )
}
